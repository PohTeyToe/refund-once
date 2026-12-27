import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { issueRefund as refund, lookupOrder as lookup, sendReply, type Call, type RefundResult } from './refund';
import { createStore } from './store';

// With STORE_URL set (the bench) the tools call the mock store over HTTP, so its log survives every
// kill. Without it (the Vercel deploy) they use the same mock in memory, with no kill points.
const local = process.env.STORE_URL ? null : createStore();

const callOf = (ctx: { agent?: { toolCallId?: string; threadId?: string } } | undefined): Call => ({
  toolCallId: ctx?.agent?.toolCallId ?? null,
  threadId: ctx?.agent?.threadId,
});

export const lookupOrder = createTool({
  id: 'lookup_order',
  description: 'Look up an order by id. Read only.',
  inputSchema: z.object({ orderId: z.string() }),
  execute: async ({ orderId }, ctx) => {
    if (!local) return lookup(orderId, callOf(ctx));
    const order = local.getOrder(orderId);
    return order ? { found: true, ...order } : { found: false, orderId };
  },
});

export const issueRefund = createTool({
  id: 'issue_refund',
  description: 'Refund an order in full through the payment service.',
  inputSchema: z.object({ orderId: z.string(), amountCents: z.number().int(), reason: z.string() }),
  execute: async ({ orderId, amountCents }, ctx): Promise<RefundResult> => {
    if (!local) return refund(orderId, amountCents, callOf(ctx));
    // The deployed copy refuses a second refund of an order it has already paid, for as long as the
    // function instance keeps its memory. Check and pay happen in one synchronous step, so two
    // concurrent requests can't both pay.
    const earlier = local.findByOrder(orderId);
    const r = earlier ?? local.refund({ orderId, amountCents, toolCallId: callOf(ctx).toolCallId, idempotencyKey: null });
    return { status: earlier ? 'already_refunded' : 'refunded', refundId: r.refundId, amountCents: r.amountCents };
  },
});

export const reply = createTool({
  id: 'reply',
  description: 'Send the reply to the customer.',
  inputSchema: z.object({ orderId: z.string(), message: z.string() }),
  execute: async ({ orderId, message }, ctx) => {
    if (!local) return sendReply(orderId, message, callOf(ctx));
    local.reply({ orderId, message, toolCallId: callOf(ctx).toolCallId });
    return { sent: true };
  },
});

export const mockLog = () => local;
