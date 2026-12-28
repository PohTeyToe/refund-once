"""Puts a CrewAI run back to the checkpoint from before the model was asked for the refund: the second of
the run's model calls, after the one that asked for the lookup. With `llm_call_started` that is already the
latest one when the process dies in the refund tool, so there is nothing newer to delete and OLD is the
same run as K2. src/guards.ts leaves it out of the older-state row."""

import os
import sys
import tempfile
from pathlib import Path

folder = Path(tempfile.gettempdir()) / "refund-once-crewai" / Path(os.environ["BENCH_CTRL_DIR"]).name / sys.argv[1] / "main"
for newer in sorted(folder.glob("*.json"), key=lambda f: f.stat().st_mtime_ns)[2:]:
    newer.unlink()
