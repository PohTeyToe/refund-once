"""harness/caller.ts in Python: a process that runs issue_refund when told to, one JSON line at a time."""

import json
import os
import sys
import threading
import time

offset = int(os.environ.get("CLOCK_OFFSET_MS", "0")) / 1000
if offset:
    real = time.time
    time.time = lambda: real() + offset

from refund import issue_refund  # noqa: E402


def call(n, orderId, amountCents, toolCallId):
    try:
        answer = issue_refund(orderId, amountCents, toolCallId, orderId)
    except Exception as e:
        answer = {"status": "error", "note": str(e)}
    print(json.dumps({"n": n, "answer": answer}), flush=True)


print('"ready"', flush=True)
for line in sys.stdin:
    threading.Thread(target=call, kwargs=json.loads(line), daemon=True).start()
