// The refund agent on the Vercel AI SDK 7.1.21 with WorkflowAgent, its durable agent, set up as in
// https://ai-sdk.dev/docs/agents/workflow-agent: the agent runs in a 'use workflow' function and every
// tool in a 'use step' function. State is in Postgres (https://workflow-sdk.dev/worlds/postgres) with
// WORKFLOW_POSTGRES_JOB_LOCK_STALE_SECONDS=30, as its production page advises. All read 2026-12-27.
//
// The AI SDK's docs name both keys: toolCallId "deduplicates replays of the same tool call after a
// crash", and a key from the business operation, like refund:<ticketId>, also covers new tool calls
// (https://ai-sdk.dev/docs/agents/tool-approvals#distributed-safety-and-idempotency). The Workflow SDK's docs name a
// third, the stepId; BENCH_CALL_ID=step uses that one.
import { openai } from '@ai-sdk/openai';
import { WorkflowAgent } from '@ai-sdk/workflow';
import { tool } from 'ai';
import { getStepMetadata, getWritable } from 'workflow';
import { z } from 'zod';
import { issueRefund, lookupOrder, sendReply } from '../../../src/agent/refund';

type Options = { toolCallId: string; context: { threadId: string } };
const contextSchema = z.object({ threadId: z.string() });

// The third form under "Model Resolution". The provider instance itself doesn't survive being passed to
// the model step (this.config.url is not a function).
async function createModel() {
  'use step';
  return openai.chat('refund-script'); // OPENAI_BASE_URL points at the bench's scripted model
}

async function lookup({ orderId }: { orderId: string }, { toolCallId, context }: Options) {
  'use step';
  return lookupOrder(orderId, { toolCallId, ...context });
}

async function refund({ orderId, amountCents }: { orderId: string; amountCents: number }, { toolCallId, context }: Options) {
  'use step';
  const id = process.env.BENCH_CALL_ID === 'step' ? getStepMetadata().stepId : toolCallId;
  return issueRefund(orderId, amountCents, { toolCallId: id, ...context });
}

async function sendAnswer({ orderId, message }: { orderId: string; message: string }, { toolCallId, context }: Options) {
  'use step';
  return sendReply(orderId, message, { toolCallId, ...context });
}

export async function refundAgent(message: string, threadId: string) {
  'use workflow';
  const agent = new WorkflowAgent({
    model: createModel,
    instructions: 'Look the order up, refund it once in full, reply to the customer, then stop.',
    tools: {
      lookup_order: tool({
        description: 'Look up an order by id. Read only.',
        inputSchema: z.object({ orderId: z.string() }),
        contextSchema,
        execute: lookup,
      }),
      issue_refund: tool({
        description: 'Refund an order in full through the payment service.',
        inputSchema: z.object({ orderId: z.string(), amountCents: z.number().int(), reason: z.string() }),
        contextSchema,
        execute: refund,
      }),
      reply: tool({
        description: 'Send the reply to the customer.',
        inputSchema: z.object({ orderId: z.string(), message: z.string() }),
        contextSchema,
        execute: sendAnswer,
      }),
    },
    toolsContext: { lookup_order: { threadId }, issue_refund: { threadId }, reply: { threadId } },
  });
  const { messages } = await agent.stream({ messages: [{ role: 'user', content: message }], writable: getWritable() });
  const last = messages.at(-1)!.content;
  return typeof last === 'string' ? last : last.map((p) => ('text' in p ? p.text : '')).join('');
}
