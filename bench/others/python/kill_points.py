"""The bench's hooks in Python. The same files and the same rules as src/agent/hooks.ts: one shared event
log, and a kill point that fires at most once per run, claimed by an atomic rename."""

import json
import os
import signal
import time
import urllib.error
import urllib.request

CTRL_DIR = os.environ.get("BENCH_CTRL_DIR")
ROLE = os.environ.get("BENCH_ROLE", "local")


def log_event(ev: str, **data) -> None:
    if not CTRL_DIR:
        return
    line = json.dumps({"t": int(time.time() * 1000), "pid": os.getpid(), "role": ROLE, "ev": ev, **data})
    with open(f"{CTRL_DIR}/events.jsonl", "a") as f:
        f.write(line + "\n")


def _claim(point: str) -> dict | None:
    if not CTRL_DIR:
        return None
    try:
        with open(f"{CTRL_DIR}/armed.json") as f:
            armed = json.load(f)
        if armed["kill"] != point:
            return None
        fired = f"{CTRL_DIR}/fired-{armed['runTag']}.json"
        os.rename(f"{CTRL_DIR}/armed.json", fired)  # the rename is the claim: one process wins it
        os.remove(fired)
        return armed
    except (FileNotFoundError, json.JSONDecodeError):
        return None


def kill_point(point: str, before=None, **data) -> None:
    """Die here, by SIGKILL, if this point is armed for the current run."""
    armed = _claim(point)
    if armed is None:
        return
    if before:
        before()
    log_event("kill", point=point, runTag=armed["runTag"], target="self", **data)
    os.kill(os.getpid(), signal.SIGKILL)


def http(method: str, url: str, body=None, headers: dict | None = None):
    """Returns (status, parsed answer). Raises an OSError when nothing answers within 10 seconds."""
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data, {"content-type": "application/json", **(headers or {})}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10) as res:
            return res.status, json.loads(res.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null")
