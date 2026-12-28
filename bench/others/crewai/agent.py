"""The refund agent on CrewAI 1.15.56, set up as in
https://docs.crewai.com/en/concepts/checkpointing#how-to-guides ("Checkpoint a Crew, Flow, or Agent",
the Agent tab), read 2026-12-27: `llm_call_started` "writes a checkpoint before each LLM call, after
every earlier tool result has been recorded", and a crashed run continues from the latest file.

CrewAI doesn't find crashed runs by itself, so the jobs table below does: a row before the run starts,
and on boot every row without an end is restored. The latest file is always from before the last model
call, so after a crash inside a tool the model is asked again and never learns that the tool had started.

A CrewAI tool gets its arguments and nothing else, so it can't read its tool call id. The two guards
that need the id can't be built here; the id made up below only names the call in the bench's log."""

import asyncio
import contextvars
import json
import os
import tempfile
import uuid
from pathlib import Path

import psycopg
from crewai import LLM, Agent, CheckpointConfig
from crewai.tools import tool
from refund import issue_refund as refund
from refund import lookup_order as lookup
from refund import send_reply

STATE = Path(tempfile.gettempdir()) / "refund-once-crewai" / Path(os.environ["BENCH_CTRL_DIR"]).name
thread_id = contextvars.ContextVar("thread_id")


def call_id() -> str:
    return f"crew_{uuid.uuid4().hex[:12]}"


@tool("lookup_order")
def lookup_order(orderId: str) -> str:
    """Look up an order by id. Read only."""
    return json.dumps(lookup(orderId, call_id()))


@tool("issue_refund")
def issue_refund(orderId: str, amountCents: int, reason: str) -> str:
    """Refund an order in full through the payment service."""
    return json.dumps(refund(orderId, amountCents, call_id(), thread_id.get()))


@tool("reply")
def reply(orderId: str, message: str) -> str:
    """Send the reply to the customer."""
    return json.dumps(send_reply(orderId, message, call_id(), thread_id.get()))


def new_agent(folder: Path) -> Agent:
    return Agent(
        role="Support agent",
        goal="Refund damaged orders: look the order up, refund it once in full, reply to the customer, then stop.",
        backstory="You work for a small online kitchenware store.",
        llm=LLM(model="openai/refund-script", base_url=os.environ["OPENAI_BASE_URL"]),  # the bench's scripted model
        tools=[lookup_order, issue_refund, reply],
        checkpoint=CheckpointConfig(location=str(folder), on_events=["llm_call_started"]),
    )


def work(thread: str, message: str) -> None:
    thread_id.set(thread)
    folder = STATE / thread
    # By file time: the names only carry whole seconds, so sorting them can put an older one last.
    latest = max((folder / "main").glob("*.json"), key=lambda f: f.stat().st_mtime_ns, default=None)
    agent = Agent.from_checkpoint(CheckpointConfig(restore_from=str(latest))) if latest else new_agent(folder)
    result = agent.kickoff(messages=[{"role": "user", "content": message}])
    sql("update jobs set final_text = %s where thread = %s", result.raw, thread)


def sql(query: str, *args):
    with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as db:
        cur = db.execute(query, args)
        return cur.fetchall() if cur.description else []


async def boot() -> None:
    sql("create table if not exists jobs (thread text primary key, message text not null, final_text text)")
    for thread, message in sql("select thread, message from jobs where final_text is null"):
        asyncio.get_running_loop().run_in_executor(None, contextvars.copy_context().run, work, thread, message)


async def run(thread: str, message: str) -> None:
    sql("insert into jobs (thread, message) values (%s, %s)", thread, message)
    await asyncio.to_thread(work, thread, message)


async def final(thread: str) -> str | None:
    rows = sql("select final_text from jobs where thread = %s", thread)
    return rows[0][0] if rows else None
