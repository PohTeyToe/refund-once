"""The refund agent on Pydantic AI 2.84.0 with DBOS 3.9.0, set up as in
https://pydantic.dev/docs/ai/harness/dbos/ (read 2026-12-27): DBOSDurability on the agent, agent.run()
inside a DBOS workflow, and each tool's side effect in a DBOS step ("Tools with Side Effects").
DBOS keeps its state in Postgres and resumes unfinished workflows by itself when it launches.

That page uses a refund as its example too, with the workflow id, run step and tool call id as the key.
The `key` guard here uses the tool call id and the order, as in the other frameworks. Both change when
the model is asked again."""

import asyncio
import os

from dbos import DBOS, SetWorkflowID
from pydantic_ai import Agent, RunContext
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai_harness.dbos import DBOSDurability
from refund import issue_refund as refund
from refund import lookup_order as lookup
from refund import send_reply

DBOS(config={"name": "refund_agent", "system_database_url": os.environ["DATABASE_URL"]})

agent = Agent(
    OpenAIChatModel("refund-script"),  # OPENAI_BASE_URL points at the bench's scripted model
    name="refunds",
    instructions="Look the order up, refund it once in full, reply to the customer, then stop.",
    capabilities=[DBOSDurability()],
)


@DBOS.step()
async def refund_step(order_id: str, cents: int, call_id: str, thread: str) -> dict:
    return await asyncio.to_thread(refund, order_id, cents, call_id, thread)


@DBOS.step()
async def reply_step(order_id: str, message: str, call_id: str, thread: str) -> dict:
    return await asyncio.to_thread(send_reply, order_id, message, call_id, thread)


@DBOS.step()
async def lookup_step(order_id: str, call_id: str) -> dict:
    return await asyncio.to_thread(lookup, order_id, call_id)


@agent.tool
async def lookup_order(ctx: RunContext, orderId: str) -> dict:
    """Look up an order by id. Read only."""
    return await lookup_step(orderId, ctx.tool_call_id)


@agent.tool
async def issue_refund(ctx: RunContext, orderId: str, amountCents: int, reason: str) -> dict:
    """Refund an order in full through the payment service."""
    return await refund_step(orderId, amountCents, ctx.tool_call_id, DBOS.workflow_id)


@agent.tool
async def reply(ctx: RunContext, orderId: str, message: str) -> dict:
    """Send the reply to the customer."""
    return await reply_step(orderId, message, ctx.tool_call_id, DBOS.workflow_id)


@DBOS.workflow()
async def refund_run(message: str) -> str:
    return (await agent.run(message)).output


async def boot() -> None:
    DBOS.launch()


async def run(thread: str, message: str) -> None:
    with SetWorkflowID(thread):
        await DBOS.start_workflow_async(refund_run, message)


async def final(thread: str) -> str | None:
    status = await DBOS.get_workflow_status_async(thread)
    if status is None or status.status != "SUCCESS":
        return None
    return await (await DBOS.retrieve_workflow_async(thread)).get_result()
