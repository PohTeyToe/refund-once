"""harness/caller.ts in Python: a process that runs issue_refund when told to, one JSON line at a time."""

import json
import sys
import threading

from refund import issue_refund


def call(n, orderId, amountCents, toolCallId):
    try:
        answer = issue_refund(orderId, amountCents, toolCallId, orderId)
    except Exception as e:
        answer = {"status": "error", "note": str(e)}
    print(json.dumps({"n": n, "answer": answer}), flush=True)


print('"ready"', flush=True)
for line in sys.stdin:
    threading.Thread(target=call, kwargs=json.loads(line), daemon=True).start()
