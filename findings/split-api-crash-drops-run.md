# Split workers: an API crash mid-step fails the evented agent run, and 'auto' recovery finds nothing

**Fixed since.** This describes 1.89.0. It shares its root cause with
[#33137](https://github.com/mastra-ai/mastra/issues/33137) (consumer-group `nack()` retries with
0 ms backoff), which another user opened on 2026-12-11 for a 50 to 150 ms API blip on a one-step
workflow. This is the crash case inside an agent run. I searched open and closed issues for it on
2026-12-12, found no separate match, and
[added it to #33137](https://github.com/mastra-ai/mastra/issues/33137#issuecomment-7686613287) on
2026-12-14, when a fix was already in review. The issue was closed that day:
[#33170](https://github.com/mastra-ai/mastra/pull/33170) waits between attempts, and
[#33264](https://github.com/mastra-ai/mastra/pull/33264) uses the pubsub's own attempt limit. Both are in
core 1.90.0 and redis-streams 0.11.0. On core 1.91.0 (2026-12-26) the same kills left 120 of 120 runs
finished, and the K2 kill now pays twice without an idempotency key (20 of 20): `data/1.91.0/`.

## What the docs say (tag `@mastra/core@1.89.0`)

Workers page, Crash recovery:

> When the API is unavailable, a failed step-execution request causes the event to be delivered again.

Workers page, Known limitations, "Runs stuck in "running" after API crash":

> A crash during workflow-step execution leaves the run in `running` status without an automatic
> retry. For durable agents, configure `recovery.durableAgents: 'auto'` so a server restart
> automatically re-drives orphaned runs.

## Versions

`@mastra/core` 1.89.0, `@mastra/redis-streams` 0.10.0, `@mastra/pg` 1.40.1, `@mastra/redis` 1.4.16,
`mastra` 1.43.0, Node 24.23.0, Postgres 16.16, Redis 7.4.12.

## Setup

The split setup from the Workers docs: API with `MASTRA_WORKERS=false`; two workers with
`MASTRA_WORKERS=orchestration` and `MASTRA_STEP_EXECUTION_URL` pointing at the API; `PostgresStore`,
`RedisStreamsPubSub`, `RedisServerCache`; `recovery.durableAgents: 'auto'` (set in
`bench/src/mastra/index.ts`). Agent with `durable: { executionEngine: 'evented' }` and memory. The API
is restarted 300 ms after it dies.

## What happens

1. The worker sends a step to the API. The API runs the model step, then `issue_refund`.
2. The API process gets SIGKILL: at the start of the tool (K1), right after the payment call answered
   200 (K2), or right before the reply tool (K3).
3. The worker's request fails (`ECONNRESET`). The consumer-group `nack()` delivers the event again with no delay, so the next
   two attempts hit a closed port (`ECONNREFUSED`). In all 120 runs the last attempt failed within
   227 ms of the kill.
4. After the third attempt `WorkflowEventProcessor` fails the run. Its cap is
   `WorkflowEventProcessor.MAX_DELIVERY_ATTEMPTS = 3`, a static in `@mastra/core`, not the pubsub's
   `maxDeliveryAttempts` (default 5). A variant run with `maxDeliveryAttempts: 20` dropped 20 of 20
   the same way.
5. The run's snapshot rows (`durable-agentic-loop`, and in most runs `durable-agentic-execution`, all
   `running` at the last poll before the kill) were deleted within 357 ms of the kill, in all 120 runs. The restarted API answered again
   1.5 s after the kill at the earliest, so boot recovery found no `running` row to re-drive. The API's
   log shows only its start line.

Result: 120 of 120 runs dropped (K1, K2 and K3, guarded and unguarded). At K2 and K3 the refund had
already been paid, so 80 customers were refunded and never told. The run is not left `running`, which
is what the Known limitations entry describes. Raw logs, including the API's own log and the polled
snapshot rows (`snapshot_state` events): `data/raw/split-*-K1`, `-K2`, `-K3` and
`data/raw/split-unguarded-variant-mda20` in this repo.

## Minimal repro

```bash
cd bench
npm install && npm run build
docker compose up -d --wait
npx tsx harness/run.ts --config split --arm unguarded --points K2 --n 3 --settle 10
```

Each run prints `dropped refunds=1 replies=0`. `runs/split-unguarded-K2/events.jsonl` shows the kill,
three failed step requests, the snapshot rows going from `running` to none, and `proc_ready` for the
API after that.

## Expected

Written on 2026-12-12, before the fix.

The docs describe two things that would each have saved these runs: the failed step is delivered
again once the API is back, or the run stays `running` so `recovery.durableAgents: 'auto'` re-drives
it on boot. The exponential backoff proposed in #33137 keeps the three attempts, so the last one lands
about 3 s after the first (1 s, then 2 s). The restarted API answered within 3 s of the kill in only 26 of
the 120 runs here; the slowest took 4.9 s. So the sturdier fix is the second one: when a step fails because the API
can't be reached, leave the run `running` instead of failing it.

Separately, once the run is retried, the tool step runs again. That is the documented at-least-once
replay (#25780 asks whether it should). The K2 replays in this bench carried the same tool call id
every time, so an idempotency key built from it, as the docs recommend, would hold.
