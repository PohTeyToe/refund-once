"""The refund agent on the OpenAI Agents SDK for Python with Temporal, one of the four durable
integrations its docs list (https://openai.github.io/openai-agents-python/running_agents/#temporal), set up
as in https://docs.temporal.io/develop/python/integrations/openai-agents (both read 2026-12-27).
temporalio-openai-agents 2.0.0 accepts openai-agents below 0.25, so this is 0.24.0, not the newest 0.30.0.

Every model call and tool is a Temporal activity. The SDK does give a tool its call id
(ToolContext.tool_call_id), but activity_as_tool() doesn't pass it on to the activity. A @function_tool in
the workflow could read it and hand it over. The `key` guards here use what Temporal's docs recommend
instead, the workflow run id plus the activity id
(https://docs.temporal.io/activity-definition#idempotency)."""

import asyncio
import json
import os
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.client import Client, WorkflowExecutionStatus
from temporalio.common import RetryPolicy
from temporalio.service import RPCError, RPCStatusCode
from temporalio.worker import Worker

with workflow.unsafe.imports_passed_through():
    from agents import Agent, OpenAIProvider, Runner
    from refund import issue_refund as refund
    from refund import lookup_order as lookup
    from kill_points import log_event
    from refund import send_reply
    from temporalio.openai_agents import ModelActivityParameters, OpenAIAgentsPlugin
    from temporalio.openai_agents.workflow import activity_as_tool

# How long the server waits before it gives a dead worker's activity to the next one, as in ../temporal.
# The docs' example uses 10 s for a tool, and by default Temporal retries without an end.
TIMEOUT = timedelta(seconds=3)
RETRY = RetryPolicy(initial_interval=timedelta(milliseconds=500))
# Other limits for the refund tools, for the outage runs: scripts/run-frameworks.sh, point LIMITS.
TOOL_TIMEOUT = timedelta(seconds=int(os.environ.get("BENCH_TOOL_TIMEOUT_SEC", "3")))
TOOL_RETRY = RetryPolicy(
    initial_interval=timedelta(milliseconds=500), maximum_attempts=int(os.environ.get("BENCH_TOOL_ATTEMPTS", "0"))
)
QUEUE = "refunds"


def call() -> tuple[str, str]:
    info = activity.info()
    return f"{info.workflow_run_id}:{info.activity_id}", info.workflow_id


@activity.defn
async def lookup_order(orderId: str) -> str:
    """Look up an order by id. Read only."""
    return json.dumps(await asyncio.to_thread(lookup, orderId, call()[0]))


@activity.defn
async def issue_refund(orderId: str, amountCents: int, reason: str) -> str:
    """Refund an order in full through the payment service."""
    return json.dumps(await asyncio.to_thread(refund, orderId, amountCents, *call()))


@activity.defn
async def reply(orderId: str, message: str) -> str:
    """Send the reply to the customer."""
    return json.dumps(await asyncio.to_thread(send_reply, orderId, message, *call()))


TOOLS = [lookup_order, issue_refund, reply]


@workflow.defn
class RefundAgent:
    @workflow.run
    async def run(self, message: str) -> str:
        agent = Agent(
            name="Refund agent",
            instructions="Look the order up, refund it once in full, reply to the customer, then stop.",
            model="refund-script",  # OPENAI_BASE_URL points at the bench's scripted model
            tools=[activity_as_tool(t, start_to_close_timeout=TOOL_TIMEOUT, retry_policy=TOOL_RETRY) for t in TOOLS],
        )
        return (await Runner.run(agent, input=message)).final_output


client: Client
worker: Worker
failed: set[str] = set()


async def boot() -> None:
    global client, worker
    plugin = OpenAIAgentsPlugin(
        model_params=ModelActivityParameters(start_to_close_timeout=TIMEOUT, retry_policy=RETRY),
        model_provider=OpenAIProvider(use_responses=False),  # the scripted model speaks Chat Completions
    )
    client = await Client.connect(os.environ["TEMPORAL_ADDRESS"], plugins=[plugin])
    worker = Worker(
        client,
        task_queue=QUEUE,
        workflows=[RefundAgent],
        activities=TOOLS,
        sticky_queue_schedule_to_start_timeout=timedelta(seconds=1),  # default 10 s, lowered as in ../temporal
    )
    asyncio.get_running_loop().create_task(worker.run())


async def run(thread: str, message: str) -> None:
    await client.start_workflow(RefundAgent.run, message, id=thread, task_queue=QUEUE)


async def final(thread: str) -> str | None:
    handle = client.get_workflow_handle_for(RefundAgent.run, thread)
    try:
        status = (await handle.describe()).status
    except RPCError as e:
        if e.status == RPCStatusCode.NOT_FOUND:
            return None  # asked before the workflow started
        raise
    if status == WorkflowExecutionStatus.FAILED and thread not in failed:
        failed.add(thread)
        log_event("workflow_failed", thread=thread)
    return await handle.result() if status == WorkflowExecutionStatus.COMPLETED else None
