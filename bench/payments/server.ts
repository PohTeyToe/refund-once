// Mock store and payment service for the bench. Never killed. Logs every refund and
// reply call (order id, amount, Mastra tool call id, idempotency key) to JSONL.
//
// Each record's runTag comes from the request itself (the x-bench-run header, which the
// tools fill from the run's memory thread), so a late replay of an earlier run is logged
// against that run. activeRunTag is the run the harness started last, kept as a
// cross-check: the two differ only for a request that arrived after its run ended.
import { appendFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { createStore, KeyError } from '../src/agent/store';

const port = Number(process.env.STORE_PORT ?? 7101);
const dir = process.env.BENCH_CTRL_DIR!;
// How long the service takes to pay: harness/run.ts --latency sets it at the start, harness/cases.ts as it goes.
let slowMs = Number(process.env.BENCH_LATENCY_MS ?? 0);
// How wrong the service's clock is. Only harness/cases.ts moves it.
let clockOffsetMs = 0;
// What is wrong with the service: 'down' refuses every request with a 503, 'mute' does what it is asked
// and drops the connection instead of answering. Only harness/cases.ts sets it.
let fault: 'down' | 'mute' | null = null;
const store = createStore(() => Date.now() + clockOffsetMs);
let activeRunTag = 'none';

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
  const runTag = (req.headers['x-bench-run'] as string) || 'none';
  try {
    if (req.method === 'POST' && url.pathname === '/_bench/run') {
      activeRunTag = (await body(req)).runTag;
      return send(200, { activeRunTag });
    }
    if (req.method === 'POST' && url.pathname === '/_bench/clock') {
      clockOffsetMs = (await body(req)).offsetMs;
      return send(200, { clockOffsetMs });
    }
    if (req.method === 'POST' && url.pathname === '/_bench/slow') {
      slowMs = (await body(req)).ms;
      return send(200, { slowMs });
    }
    if (req.method === 'POST' && url.pathname === '/_bench/fault') {
      fault = (await body(req)).fault;
      return send(200, { fault });
    }
    if (fault === 'down' && url.pathname === '/refunds') return send(503, { error: 'down' });
    if (req.method === 'GET' && url.pathname.startsWith('/orders/')) {
      return send(200, { order: store.getOrder(url.pathname.split('/')[2]) });
    }
    if (req.method === 'POST' && url.pathname === '/refunds') {
      const b = await body(req);
      const key = (req.headers['idempotency-key'] as string) || null;
      // x-bench-slow: the service takes this long to move the money, whether or not the caller waits.
      const request = { orderId: b.orderId, amountCents: b.amountCents, toolCallId: b.toolCallId, idempotencyKey: key, runTag };
      try {
        const { answer, record } = await store.refundSlowly(request, Number(req.headers['x-bench-slow'] ?? slowMs));
        log('payments.jsonl', { ...record, activeRunTag });
        return fault === 'mute' ? req.socket.destroy() : send(200, answer);
      } catch (e) {
        if (!(e instanceof KeyError)) throw e;
        log('payments.jsonl', { t: Date.now(), refundId: null, ...request, outcome: 'refused', status: e.status, activeRunTag });
        return send(e.status, { error: e.message });
      }
    }
    if (req.method === 'GET' && url.pathname === '/refunds') {
      const order = url.searchParams.get('order');
      return send(200, { refund: order ? store.findByOrder(order) : store.findByKey(url.searchParams.get('key') ?? '') });
    }
    if (req.method === 'POST' && url.pathname === '/replies') {
      const b = await body(req);
      const rec = { t: Date.now(), runTag, activeRunTag, ...b };
      store.reply(rec);
      log('replies.jsonl', rec);
      return send(200, { ok: true });
    }
    send(404, { error: 'not found' });
  } catch (e) {
    send(500, { error: String(e) });
  }
}).listen(port, () => console.log(`mock store on ${port}`));
