import { Agent } from '@mastra/core/agent';
import { Memory } from '@mastra/memory';
import { scriptedModel } from './scripted-model';
import { issueRefund, lookupOrder, reply } from './tools';

export const INSTRUCTIONS = `You are the support agent for a small online kitchenware store.
When a customer asks for a refund: call lookup_order with their order id, then call issue_refund
once for the full amount, then call reply once with a short message to the customer, then stop.
If issue_refund returns status "unknown", do not call it again; tell the customer a person will check.`;

type Engine = 'default' | 'evented' | false;

export function createRefundAgent(opts: { engine: Engine; memory: boolean }) {
  // REFUND_MODEL picks a real model through Mastra's model router (the labelled real-model
  // runs). Unset, the agent uses the scripted model.
  const model = process.env.REFUND_MODEL || scriptedModel();
  return new Agent({
    id: 'refund-agent',
    name: 'Refund agent',
    instructions: INSTRUCTIONS,
    model,
    tools: { lookup_order: lookupOrder, issue_refund: issueRefund, reply },
    ...(opts.memory ? { memory: new Memory({ options: { lastMessages: 20 } }) } : {}),
    ...(opts.engine ? { durable: { executionEngine: opts.engine, maxSteps: 8 } } : {}),
  });
}
