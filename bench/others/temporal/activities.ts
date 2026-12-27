import { issueRefund, lookupOrder, sendReply } from '../../src/agent/refund';
import { respond, type Msg } from '../../src/agent/scripted-model';

export type ToolResult = { toolName: string; value: unknown };
export type Step = { kind: 'text'; text: string } | { kind: 'tool'; id: string; toolName: string; input: Record<string, any> };

export async function askModel(message: string, results: ToolResult[]): Promise<Step> {
  const prompt: Msg[] = [
    { role: 'user', content: message },
    ...results.map((r) => ({ role: 'tool', content: [{ type: 'tool-result', toolName: r.toolName, output: { value: r.value } }] })),
  ];
  const { d, id } = await respond(prompt);
  return d.kind === 'text' ? d : { ...d, id };
}

export async function runTool(step: Extract<Step, { kind: 'tool' }>, threadId: string): Promise<unknown> {
  const call = { toolCallId: step.id, threadId };
  const { orderId, amountCents, message } = step.input;
  if (step.toolName === 'lookup_order') return lookupOrder(orderId, call);
  if (step.toolName === 'issue_refund') return issueRefund(orderId, amountCents, call);
  return sendReply(orderId, message, call);
}
