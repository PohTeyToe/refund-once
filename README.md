# Refund Once

A crash test for a Mastra agent's side effects. A small refund agent built on Mastra 1.89.0, run on
Postgres and Redis Streams in two configs from the Mastra docs, with a process killed on purpose at
set points in every run. Code counts the refunds the mock payment service paid. Then the same runs
with a userland guard. Built by Abdallah Safi ([github.com/PohTeyToe](https://github.com/PohTeyToe)).
Not affiliated with Mastra; self-hosted open source only, nothing on Mastra Platform.

## What it found (332 runs, 2026-12-12)

- **K2, single process** (dies after the payment answered 200, before the tool returned): recovery
  replays `issue_refund` with the same tool call id. 20 of 20 runs paid twice unguarded; 20 of 20
  refunded once guarded.
- **K2, split workers, the worker dies**: the API had already run the tool; the reclaimed event made
  it run again. 20 of 20 paid twice unguarded; 20 of 20 once guarded.
- **K1 to K3, split workers, the API dies**: the workers retry the step back to back while the API
  restarts, then the run fails with nothing left to recover. 120 of 120 dropped, 80 of them after
  the refund was paid (the customer is never told). Same root cause as open issue #33137.
- **K4** (API answers 503 for 150 ms): a run fails exactly when all three retries land in the window.

Details, timelines and the triage against open issues are on the page and in `findings/`.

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
| `bench/harness/` | The harness (`run.ts`), the analysis (`analyze.ts`), a local server for the Vercel build |
| `bench/docker-compose.yml`, `bench/scripts/run-all.sh` | Postgres and Redis per stack; runs all 16 stacks side by side |

## Run the page

```bash
npm install
npm run build
npm run preview        # http://localhost:7000
```

`npm run dev` also serves on port 7000. The page makes no model calls. Its "call the deployed agent"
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
  flagged `mock: true`, and the page says so). The model is scripted (`MockLanguageModelV2`), so
  every failure is the platform's.

## Cut from the brief, and why

- **Real-model runs (about 10 through Mastra's model router with Gemini).** The only model key
  available answered HTTP 402 (prepaid credits used up). No new paid account was opened. The page
  says so.
- **Postgres or Redis restarted mid-run (stretch).** Not run; the main set took the time.
- **A core branch for #25780 (stretch).** Not built. The page maps the userland guard onto the
  proposed policy instead.
- **Kill points as written for the split config.** The brief assumed the worker runs the tool. In
  the documented split setup (`MASTRA_STEP_EXECUTION_URL`) the API runs every agent step, so K1 to K3
  kill the API, and an extra point, "K2, worker", kills the worker that sent the step during the K2
  window. Both are reported.
- **Default timings.** `reclaimIdleMs` 8 s (default 60 s), `reclaimIntervalMs` 1 s, worker
  `leaseRenewIntervalMs` 2 s, so a run recovers in seconds. Listed on the page.
