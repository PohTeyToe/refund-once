"""The three things the agent can do, and the four guards, in Python. A port of src/agent/refund.ts, which
explains each guard. harness/cases.ts --python holds this file to the same results as the original."""

import json
import os
import threading
import time
from urllib.parse import quote

import psycopg
from kill_points import http, kill_point, log_event

STORE = os.environ.get("STORE_URL")
ARM = os.environ.get("BENCH_ARM", "unguarded")


class StoreError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def _store(method: str, path: str, body=None, headers=None):
    status, answer = http(method, STORE + path, body, headers)
    if status != 200:
        raise StoreError(status, f"store {method} {path}: {status}")
    return answer


def _sql(query: str, *args):
    with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as db:
        cur = db.execute(query, args)
        return cur.fetchall() if cur.description else []


def _pay(order_id: str, cents: int, call_id: str, thread: str, key: str | None):
    def send(extra=None):
        headers = {"x-bench-run": thread, **({"idempotency-key": key} if key else {}), **(extra or {})}
        return _store("POST", "/refunds", {"orderId": order_id, "amountCents": cents, "toolCallId": call_id}, headers)

    def send_and_wait():
        threading.Thread(target=send, args=[{"x-bench-slow": "400"}], daemon=True).start()
        time.sleep(0.1)

    at = {"orderId": order_id, "toolCallId": call_id}
    kill_point("KP", send_and_wait, **at)
    r = send()
    log_event("payment_ok", **at, refundId=r["refundId"], **({"key": key} if key else {}))
    kill_point("K2", **at, refundId=r["refundId"])
    kill_point("OLD", **at, refundId=r["refundId"])
    return r


def _find(by: str, value: str):
    return _store("GET", f"/refunds?{by}={quote(value, safe='')}")["refund"]


def _paid(r: dict) -> dict:
    return {"status": "refunded", "refundId": r["refundId"], "amountCents": r["amountCents"]}


def _returned(r: dict, call_id: str) -> dict:
    log_event("tool_return", tool="issue_refund", toolCallId=call_id, refundId=r["refundId"])
    return _paid(r)


def _unknown(note: str) -> dict:
    return {"status": "unknown", "note": f"{note} Do not retry; a person must check."}


def lookup_order(order_id: str, call_id: str) -> dict:
    log_event("tool_start", tool="lookup_order", toolCallId=call_id, orderId=order_id)
    order = _store("GET", f"/orders/{order_id}")["order"]
    return {"found": True, **order} if order else {"found": False, "orderId": order_id}


def issue_refund(order_id: str, cents: int, call_id: str, thread: str) -> dict:
    log_event("tool_start", tool="issue_refund", toolCallId=call_id, orderId=order_id, arm=ARM)
    kill_point("K1", orderId=order_id, toolCallId=call_id)
    if ARM == "order":
        return _refund_order(order_id, cents, call_id, thread)
    if ARM == "guarded":
        return _refund_call(order_id, cents, call_id, thread)
    key = f"refund:{order_id}:{call_id}" if ARM == "key" else None
    return _returned(_pay(order_id, cents, call_id, thread, key), call_id)


def _refund_call(order_id: str, cents: int, call_id: str, thread: str) -> dict:
    """The tool call key plus a ledger row per tool call."""
    key = f"refund:{order_id}:{call_id}"

    def done(result):
        _sql(
            "update refund_ledger set state = 'done', result = %s, done_at = now() where order_id = %s and tool_call_id = %s",
            json.dumps(result), order_id, call_id,
        )

    fresh = _sql(
        "insert into refund_ledger (order_id, tool_call_id, idem_key, amount_cents, state) values (%s, %s, %s, %s, 'started') "
        "on conflict do nothing returning state",
        order_id, call_id, key, cents,
    )
    if not fresh:
        state, result = _sql("select state, result from refund_ledger where order_id = %s and tool_call_id = %s", order_id, call_id)[0]
        if state == "done":
            log_event("guard_reuse", orderId=order_id, toolCallId=call_id, refundId=result["refundId"])
            return result
        try:
            found = _find("key", key)
        except Exception:
            log_event("guard_unknown", orderId=order_id, toolCallId=call_id)
            return _unknown("Refund outcome unknown. Payment service unreachable.")
        if found:
            done(_paid(found))
            log_event("guard_reconciled", orderId=order_id, toolCallId=call_id, refundId=found["refundId"])
            return _paid(found)
        log_event("guard_retry_same_key", orderId=order_id, toolCallId=call_id)
    r = _pay(order_id, cents, call_id, thread, key)
    done(_paid(r))
    return _returned(r, call_id)


# About 14 seconds in all, enough for a restart of the payment service.
WAITS = [0, 0.25, 0.5, 1, 2, 2, 2, 2, 2, 2]


def _may_pass(e: Exception) -> bool:
    """409: an earlier attempt is still running. 429 and 5xx: ask later. No status: no answer came."""
    return not isinstance(e, StoreError) or e.status >= 500 or e.status in (409, 429)


def _refund_order(order_id: str, cents: int, call_id: str, thread: str) -> dict:
    """One refund per order, whoever asks and however often."""
    _sql(
        "insert into refund_by_order (order_id, tool_call_id, amount_cents, state) values (%s, %s, %s, 'started') on conflict do nothing",
        order_id, call_id, cents,
    )
    first_call, first_cents, state, result = _sql(
        "select tool_call_id, amount_cents, state, result from refund_by_order where order_id = %s", order_id
    )[0]

    def known(r, how):
        log_event(how, orderId=order_id, toolCallId=call_id, refundId=r["refundId"])
        return {**_paid(r), "status": "refunded" if first_call == call_id else "already_refunded"}

    def hand_over(note):
        log_event("guard_unknown", orderId=order_id, toolCallId=call_id, note=note)
        _sql("update refund_by_order set needs_person = %s where order_id = %s", note, order_id)
        return _unknown(note)

    if first_cents != cents:
        return hand_over(f"A refund of {first_cents} cents was already started for this order, not {cents}.")
    if state == "done":
        return known(result, "guard_reuse")
    why = ""
    for wait in WAITS:
        time.sleep(wait)
        try:
            # Ask by order first. It finds the refund when this database lost its row, when the key has
            # expired and when the service paid but its answer never came.
            found = _find("order", order_id)
            refund = found or _pay(order_id, cents, call_id, thread, f"refund:{order_id}")
        except Exception as e:
            why = str(e)
            log_event("guard_wait", orderId=order_id, toolCallId=call_id, why=why)
            if _may_pass(e):
                continue
            break
        if refund["amountCents"] != cents:
            return hand_over(f"This order was already refunded {refund['amountCents']} cents, not {cents}.")
        # The money has moved, whatever happens to the ledger now. A row left at `started` makes the next
        # call ask the payment service, which finds this refund.
        try:
            saved = json.dumps({"refundId": refund["refundId"], "amountCents": refund["amountCents"]})
            _sql("update refund_by_order set state = 'done', result = %s, needs_person = null where order_id = %s", saved, order_id)
        except psycopg.Error as e:
            log_event("ledger_late", orderId=order_id, toolCallId=call_id, why=str(e))
        return known(found, "guard_reconciled") if found else _returned(refund, call_id)
    return hand_over(f"The payment service did not confirm a refund ({why}).")


def send_reply(order_id: str, message: str, call_id: str, thread: str) -> dict:
    log_event("tool_start", tool="reply", toolCallId=call_id, orderId=order_id)
    _store("POST", "/replies", {"orderId": order_id, "message": message, "toolCallId": call_id}, {"x-bench-run": thread})
    kill_point("KR", orderId=order_id, toolCallId=call_id)
    return {"sent": True}
