"""Does a CrewAI Flow repeat a method that had finished and been saved? Resume Means Resume (arXiv
2608.03836) measured that it does on 1.15.2, for checkpoints and for @persist. This asks again on the
installed version: three methods, SIGKILL in the third, resume in a new process, count the refunds.

    others/crewai/.venv/bin/python others/crewai/flow_check.py [runs]"""

import importlib.metadata
import json
import os
import signal
import subprocess
import sys
import tempfile
from pathlib import Path

if len(sys.argv) < 4:
    runs = int(sys.argv[1]) if len(sys.argv) > 1 else 20
    out = {"crewai": importlib.metadata.version("crewai"), "runs": runs}
    for mode in ("checkpoint", "persist"):
        counts, replies = [], 0
        for _ in range(runs):
            with tempfile.TemporaryDirectory() as folder:
                env = {**os.environ, "CREWAI_DISABLE_TELEMETRY": "true", "OTEL_SDK_DISABLED": "true", "CREWAI_STORAGE_DIR": folder}
                codes = [
                    subprocess.run([sys.executable, __file__, mode, folder, turn], env=env, capture_output=True, text=True)
                    for turn in ("first", "second")
                ]
                if codes[0].returncode != -signal.SIGKILL or codes[1].returncode != 0:
                    sys.exit(f"{mode}: {codes[0].returncode}, {codes[1].returncode}\n{codes[0].stderr}\n{codes[1].stderr}")
                effects = Path(folder, "effects").read_text().split()
                counts.append(effects.count("refund"))
                replies += effects.count("reply")
        out[mode] = {"refunded once": counts.count(1), "refunded twice": counts.count(2), "replies": replies}
    print(json.dumps(out))
    sys.exit()

mode, folder, turn = sys.argv[1:]

from crewai import CheckpointConfig  # noqa: E402
from crewai.flow.flow import Flow, listen, start  # noqa: E402
from crewai.flow.persistence import SQLiteFlowPersistence, persist  # noqa: E402

RUN_ID = "7d0f3f0a-6f0e-4d0e-9d53-3f1f0c1b2a10"


def effect(name: str) -> None:
    with open(f"{folder}/effects", "a") as f:
        f.write(name + "\n")


class Refund(Flow):
    @start()
    def look_up(self):
        effect("look_up")

    @listen(look_up)
    def refund(self):
        effect("refund")

    @listen(refund)
    def reply(self):
        if turn == "first":
            os.kill(os.getpid(), signal.SIGKILL)
        effect("reply")


if mode == "persist":
    persist(SQLiteFlowPersistence(f"{folder}/flows.db"))(Refund)().kickoff(inputs={"id": RUN_ID})
elif turn == "first":
    Refund(checkpoint=CheckpointConfig(location=f"{folder}/cp", on_events=["method_execution_finished"])).kickoff()
else:
    latest = max(Path(folder, "cp", "main").glob("*.json"), key=lambda f: f.stat().st_mtime_ns)
    Refund.from_checkpoint(CheckpointConfig(restore_from=str(latest))).kickoff()
