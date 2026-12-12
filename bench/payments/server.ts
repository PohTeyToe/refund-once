// Mock store and payment service for the bench. Never killed. Logs every refund and
// reply call (order id, amount, Mastra tool call id, idempotency key) to JSONL,
// tagged with the run the harness says is current.
import { appendFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { createStore } from '../src/agent/store';

const port = Number(process.env.STORE_PORT ?? 7101);
const dir = process.env.BENCH_CTRL_DIR!;
const store = createStore();
let runTag = 'none';

const log = (file: string, rec: unknown) => appendFileSync(join(dir, file), JSON.stringify(rec) + '\n');

async function body(req: import('node:http').IncomingMessage): Promise<any> {
  let s = '';
  for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
}

createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://x');
  const send = (code: number, obj: unknown) => {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(obj));
  };
  try {
    if (req.method === 'POST' && url.pathname === '/_bench/run') {
      runTag = (await body(req)).runTag;
      return send(200, { runTag });
    }
    if (req.method === 'GET' && url.pathname.startsWith('/orders/')) {
      return send(200, { order: store.getOrder(url.pathname.split('/')[2]) });
    }
    if (req.method === 'POST' && url.pathname === '/refunds') {
      const b = await body(req);
      const key = (req.headers['idempotency-key'] as string) || null;
      const before = store.refunds.length;
      store.refund({ orderId: b.orderId, amountCents: b.amountCents, toolCallId: b.toolCallId, idempotencyKey: key, runTag });
      const rec = store.refunds[before];
      log('payments.jsonl', rec);
      return send(200, rec.outcome === 'paid' ? rec : store.findByKey(key!));
    }
    if (req.method === 'GET' && url.pathname === '/refunds') {
      return send(200, { refund: store.findByKey(url.searchParams.get('key') ?? '') });
    }
    if (req.method === 'POST' && url.pathname === '/replies') {
      const b = await body(req);
      const rec = { t: Date.now(), runTag, ...b };
      store.reply(rec);
      log('replies.jsonl', rec);
      return send(200, { ok: true });
    }
    send(404, { error: 'not found' });
  } catch (e) {
    send(500, { error: String(e) });
  }
}).listen(port, () => console.log(`mock store on ${port}`));
