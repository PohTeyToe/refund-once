# Split workers: an API crash mid-step drops the evented agent run, after the tool's side effect

Not filed upstream. It shares its root cause with open issue
[#33137](https://github.com/mastra-ai/mastra/issues/33137) (consumer-group `nack()` retries with
0 ms backoff), which reports a 50 to 150 ms API blip on a one-step workflow. This is the crash case
inside an agent run, written so it could go on #33137 as a comment. Searched open and closed issues on
2026-12-12 for the crash case; no separate match.

## Versions

`@mastra/core` 1.89.0, `@mastra/redis-streams` 0.10.0, `@mastra/pg` 1.40.1, `@mastra/redis` 1.4.16,
`mastra` 1.43.0, Node 24.23.0, Postgres 16.16, Redis 7.4.12.

## Setup

The split setup from the Workers docs: API with `MASTRA_WORKERS=false`; two workers with
`MASTRA_WORKERS=orchestration` and `MASTRA_STEP_EXECUTION_URL` pointing at the API; `PostgresStore`,
`RedisStreamsPubSub`, `RedisServerCache`; `recovery.durableAgents: 'auto'`. Agent with
`durable: { executionEngine: 'evented' }` and memory. The API is restarted 300 ms after it dies.

## What happens

1. The worker sends a step to the API. The API runs the model step, then `issue_refund`.
2. The API process gets SIGKILL: at the start of the tool (K1), right after the payment call answered
   200 (K2), or right before the reply tool (K3).
3. The worker's request fails (`ECONNRESET`). The event is nacked and redelivered with no delay, so
   the next two attempts hit a closed port (`ECONNREFUSED`). In the 120 runs of this case, every set of
   failed attempts fell within 86 ms. The API was listening again about 300 ms plus boot time later.
4. After the third attempt the run fails. No snapshot row is left, nothing recovers it, and the agent
   never saves a final message. Boot recovery on the restarted API does not pick it up.

Result: 120 of 120 runs dropped (K1, K2 and K3, guarded and unguarded). At K2 and K3 the refund had
already been paid, so 80 customers were refunded and never told. Raw logs:
`data/raw/split-*-K1`, `-K2`, `-K3` in this repo.

## Minimal repro

```bash
cd bench
npm install && npm run build
docker compose up -d --wait
npx tsx harness/run.ts --config split --arm unguarded --points K2 --n 3 --settle 10
```

Each run prints `dropped refunds=1 replies=0`. `runs/split-unguarded-K2/events.jsonl` shows the
kill, three failed step requests within milliseconds, and the API back about 300 ms later.

## Expected

A step whose execution request failed at the transport level, while the API restarts, is retried
after the API is back, or handed to `recovery.durableAgents` instead of failing the run. Exponential
backoff as proposed in #33137 (1 s, 2 s, 4 s) would likely cover a restart this fast; a slower boot
would still need the run to stay recoverable rather than failed.

Separately, once the run is retried, the tool step runs again. That is the #25780 question, and the
K2 replay in this bench shows the same tool call id, so an idempotency key built from it would hold.
