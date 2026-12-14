# Refund Once

A crash test for a Mastra agent's side effects. A small refund agent built on Mastra 1.89.0, run on
Postgres and Redis Streams in two configs from the Mastra docs, with a process killed on purpose at
set points in every run. Code counts the refunds the mock payment service paid. Each case runs twice:
with no idempotency key (on purpose, to put a number on skipping the docs' advice) and with the
documented key plus a ledger. Built by Abdallah Safi ([github.com/PohTeyToe](https://github.com/PohTeyToe)).
Not affiliated with Mastra; self-hosted open source only, nothing on Mastra Platform.

Live: https://refund-once.vercel.app. The same agent (scripted model, no key, in-memory storage,
no kills) answers at https://refund-once-agent.vercel.app:

```bash
curl -N -X POST https://refund-once-agent.vercel.app/api/agents/refundAgent/stream \
  -H 'content-type: application/json' \
  -d '{"messages":[{"role":"user","content":"Hi, order A-1045 arrived damaged. Please refund it."}]}'
```

It streams `lookup_order`, `issue_refund` and `reply`, then the final text.

## The page

The first screen is a crash replay. Pick the setup (one process or split workers), what fails (the
API, a worker, or 150 ms of 503s), where it dies (K1, K2 or K3 on the track) and whether the
idempotency key plus ledger is on. The page then replays one real logged run for that case,
time-lapsed: payments, the SIGKILL, failed step requests, the Postgres snapshot rows, the restart and
how it ends. The run shown is the first one in the case with its most common ending, and the page
says how many runs ended that way (`data/replays.json`, built by `bench/harness/replays.ts` from the
logs in `data/raw/`; `tests/replay.test.ts` checks every replay ends as its run record says).

Below it, "Send your own refund request" posts the visitor's text to the deployed agent and lights the
same six steps from the stream. The scripted model reads the order id from the text. An unknown id,
or no id, gets a reply asking for the order number and no refund. The deployed copy also refuses a
second refund of an order it already paid, for as long as its function instance keeps its in-memory
store (`bench/src/agent/tools.ts`; the bench's store runs over HTTP and never takes that path).

## What it found (332 runs, 2026-12-12)

- **Not what the docs describe. K1 to K3, split workers, the API dies mid-step**, with
  `recovery.durableAgents: 'auto'` on. The docs say the failed step is delivered again, and that an
  API crash leaves the run `running` for `'auto'` to re-drive. Here the three delivery attempts all
  failed within 227 ms of the kill, the run failed, and its snapshot rows were gone within 357 ms,
  before the API was back (1.5 s at the earliest). 120 of 120 dropped, 80 of them after the refund
  was paid (the customer is never told). The cap is `WorkflowEventProcessor.MAX_DELIVERY_ATTEMPTS = 3`
  in core; the zero delay between attempts is the pubsub's consumer-group `nack()` (open issue
  #33137). Raising the pubsub's `maxDeliveryAttempts` to 20 changed nothing (20 of 20 dropped). Write-up: `findings/split-api-crash-drops-run.md`.
- **Known. K4** (API answers 503 for 150 ms): a run fails exactly when all three attempts land in the
  window (#33137).
- **Documented. K2, single process, and K2 with the split worker dying**: recovery or a reclaimed
  event re-runs `issue_refund` with the same tool call id, as the durable agents docs say
  ("Any tool call whose result isn't in that snapshot runs again."). With no key, 40 of 40 paid twice;
  with the documented key plus a ledger, 40 of 40 refunded once. The ledger answered first in every
  replay (20 reuse, 20 reconcile by key), so the key alone is not measured separately.

Details, timelines, the docs quotes and the triage against open issues are on the page and in
`findings/`.

## Layout

| Path | What |
| --- | --- |
| `src/`, `index.html` | The page: static Vite, React and TypeScript, reads `data/` |
| `data/` | Results, raw run logs, versions, findings. See `data/SOURCES.md` |
| `findings/` | Issue-ready write-ups (not filed upstream) |
| `bench/src/agent/` | The agent, its three tools, the scripted model, the guard's ledger, the kill hooks |
| `bench/src/mastra/` | The bench's Mastra config (single or split, picked by env) |
| `bench/src/vercel/` | The same agent with `VercelDeployer` (scripted model, no key, no database) |
| `bench/payments/` | The mock store and payment service |
| `bench/harness/` | The harness (`run.ts`), run attribution (`attribution.ts`), the analysis (`analyze.ts`), the replay picker (`replays.ts`, Node builtins only: `node bench/harness/replays.ts data`), a local server for the Vercel build |
| `bench/test/`, `tests/` | Tests: run attribution and the mock store (`cd bench && npm test`); the live agent stream reader and the crash replays checked against the run records (`npm test`) |
| `bench/docker-compose.yml`, `bench/scripts/` | Postgres and Redis per stack; `run-all.sh` runs all 16 stacks side by side, `rerun-api-crash.sh` the review-round rerun |

## Run the page

```bash
npm install
npm run build
npm run preview        # http://localhost:7000
```

`npm run dev` also serves on port 7000. The page makes no model calls. Its "Send to the live agent"
button calls `https://refund-once-agent.vercel.app` (set `VITE_AGENT_URL` to point it elsewhere).

## Run the bench

Needs Node 22.13+ and Docker with Compose.

```bash
cd bench
npm install
npm run build                        # mastra build + mastra worker build
docker compose up -d --wait          # Postgres on 7432, Redis on 7379
npx tsx harness/run.ts --config split --arm unguarded --points K0,K2W,K2 --n 3 --settle 10
npx tsx harness/analyze.ts runs ../data
```

`N=20 bash scripts/run-all.sh` runs the full set, each stack with its own Compose project.

## Deploy

- Page: a plain Vite build, `dist/`. No secrets, no server.
- Agent: `cd bench && npx mastra build --dir src/vercel` writes `.vercel/output` (Build Output API
  v3, Studio included). Deploy it prebuilt as its own Vercel project, `refund-once-agent`. It needs no
  environment variables. Checked locally with `npx tsx harness/serve-vercel-local.ts 7140`: the
  agent streams `lookup_order`, `issue_refund` and `reply`, and the page's button works against it
  cross-origin. Studio's static files were built but not opened.

## Real and mock

- Real: the Mastra packages, Postgres, Redis Streams, the processes, the kills, every log line and
  count.
- Mock: the store, its six orders and customers, the amounts, the payment service (`orders.json` is
  flagged `mock: true`, and the page says so). The payment mock allows a second full refund of the
  same order, which a real card processor would refuse. The model is scripted
  (`MockLanguageModelV2`), which takes provider variability out of the numbers.

## Cut from the brief, and why

- **Real-model runs (about 10 through Mastra's model router with Gemini).** Not done; every number
  uses the scripted model. The only model key available answered HTTP 402 (prepaid credits used up),
  and no new paid account was opened.
- **Postgres or Redis restarted mid-run (stretch).** Not run; the main set took the time.
- **A core branch for #25780 (stretch).** Not built. The page maps the userland guard onto the
  proposed policy instead.
- **Kill points as written for the split config.** The brief assumed the worker runs the tool. In
  the documented split setup (`MASTRA_STEP_EXECUTION_URL`) the API runs every agent step, so K1 to K3
  kill the API, and an extra point, "K2, worker", kills the worker that sent the step during the K2
  window. Both are reported.
- **Default timings.** `reclaimIdleMs` 8 s (default 60 s), `reclaimIntervalMs` 1 s, worker
  `leaseRenewIntervalMs` 2 s, so a run recovers in seconds. Listed on the page.
