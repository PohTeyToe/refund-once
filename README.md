# Refund Once

[![A black cat sits on two banknotes at a refund counter, holding the plug it has just pulled. Behind the counter a robot hangs its head in the dark, and the till says: Paid twice.](public/share.png)](https://refund-once.vercel.app)

An AI agent pays a refund, then its process crashes. When it comes back, does the customer get paid
twice? This project kills a small refund agent on purpose at six points around the payment and the
reply, restarts it, and counts what a mock payment service paid out. Built by Abdallah Safi ([github.com/PohTeyToe](https://github.com/PohTeyToe)).

What it shows:

- **Without an idempotency key, a crash right after the payment refunds twice.** Mastra, LangGraph, Temporal, CrewAI,
  Pydantic AI with DBOS, the OpenAI Agents SDK on Temporal and the Vercel AI SDK all did it, 140 of 140 runs.
- **A key made from the model's tool call id stops that, but not everything.** It still refunds twice when the run
  restarts from older saved state, when the customer asks twice, when the key has expired, and on LangGraph and the AI SDK when
  everything answers at once.
- **A key made from the order, plus asking the payment service first, never paid twice in any case tested here.**
  When the payment service stayed down it paid nothing and left the order for a person.
- **Mastra 1.89.0 lost the run instead** when the API of a split setup died: 120 of 120, 80 of them after the
  refund. Fixed upstream in 1.90.0; on 1.91.0 all 120 finished.

Everything is made up and local: the store, the orders, the payment service and a scripted model. No keys, no accounts,
no model calls. Not affiliated with the makers of any framework here.

## Try it

Needs Node 22.13+ and Docker with Compose.

```bash
git clone https://github.com/PohTeyToe/refund-once
cd refund-once/bench
npm install
docker compose up -d --wait postgres
npx tsx harness/cases.ts             # kills real processes, prints refunds per guard, under a minute
```

## What stops the second refund, and what doesn't

Whole agent runs, 20 per framework and cell, on Mastra (one process), LangGraph, Temporal, CrewAI, Pydantic AI with DBOS,
the OpenAI Agents SDK on Temporal and the Vercel AI SDK (2026-12-28), each set up as its own docs say, with some timeouts shortened. Counts are the
seven added up. **The model is scripted and always asks for the refund again when it is asked again. A real one might not.** The model and the payment service each took 250 ms to answer. Run on GitHub's machines
with `.github/workflows/measure.yml` ([this run](https://github.com/PohTeyToe/refund-once/actions/runs/52192099625)); versions, machines and load are in `data/frameworks/results.json`.

| What goes wrong | No key | Key from the tool call id | The same key, plus a ledger | Key from the order |
| --- | --- | --- | --- | --- |
| Dies before the model's answer is saved | 140/140 once | 120/120 once (not tested on CrewAI) | 120/120 once (not tested on CrewAI) | 140/140 once |
| Dies as the refund tool starts | 140/140 once | 120/120 once (not tested on CrewAI) | 120/120 once (not tested on CrewAI) | 140/140 once |
| Dies while the payment service is still working on the refund | **140/140 twice** | 120/120 once (not tested on CrewAI) | 120/120 once (not tested on CrewAI) | 140/140 once |
| Dies right after the payment | **140/140 twice** | 120/120 once (not tested on CrewAI) | 120/120 once (not tested on CrewAI) | 140/140 once |
| Dies after the refund is saved, before the reply | 140/140 once | 120/120 once (not tested on CrewAI) | 120/120 once (not tested on CrewAI) | 140/140 once |
| Dies right after the reply is sent | 140/140 once | 120/120 once (not tested on CrewAI) | 120/120 once (not tested on CrewAI) | 140/140 once |
| Dies right after the payment, then restarts from state saved before the model's answer | **120/120 twice** (on CrewAI the same as right after the payment) | **120/120 twice** (not tested on CrewAI) | **120/120 twice** (not tested on CrewAI) | 120/120 once (on CrewAI the same as right after the payment) |
| No crash: the customer sends the same message twice | **140/140 twice** | **120/120 twice** (not tested on CrewAI) | **120/120 twice** (not tested on CrewAI) | 140/140 once |

The refund code alone, with no model at all, 20 orders per cell, in real processes against Postgres:

| What goes wrong | No key | Key from the tool call id | The same key, plus a ledger | Key from the order |
| --- | --- | --- | --- | --- |
| Two workers run the same tool call at the same moment | **20/20 twice** | 20/20 once | 20/20 once | 20/20 once |
| The payment service is slow: the worker dies waiting, and the retry comes before the first request is paid | **20/20 twice** | 20/20 once | 20/20 once | 20/20 once |
| The same tool call comes back with another amount | **20/20 twice** | 20/20 once | 20/20 once | 20/20 once |
| The worker dies after the payment and the retry comes 25 hours later, when the key has expired | **20/20 twice** | **20/20 twice** | **20/20 twice** | 20/20 once |
| The payment service pays, but its answer gets lost and the tool call is run again | **20/20 twice** | 20/20 once | 20/20 once | 20/20 once |
| The payment service is down for 3 seconds | 20/20 once | 20/20 once | 20/20 once | 20/20 once |
| The payment service stays down | 20/20 not paid | 20/20 not paid | 20/20 not paid | 20/20 not paid, left for a person |
| The database fails between the payment and the ledger update | 20/20 once | 20/20 once | 20/20 once | 20/20 once |

- "Once" counts payments. With a key from the tool call id, the repeat got an error in the first two rows, because the first
  request was still running, and the agent has to handle that. The order key waits and returns the refund.
- Where the payment service or the database fails, a tool call that ended in an error is run once more, as a framework
  would.
- With another amount, the tool call key got an error, its ledger returned the first refund without a word about the
  change, and the order key left the order for a person.
- All frameworks ran the same four guards, not the ones they suggest themselves. Three of the engines document their own answer to a second
  message, an id for the run made from the order: Temporal's [workflow id](https://docs.temporal.io/workflow-execution/workflowid-runid#workflow-id-reuse-policy),
  DBOS's [workflow id](https://docs.dbos.dev/python/tutorials/workflow-tutorial#workflow-ids-and-idempotency) and the Workflow SDK's
  [start token](https://workflow-sdk.dev/docs/foundations/idempotency#run-idempotency). Temporal and the Workflow SDK refuse a second run only while the
  first is still going, unless told otherwise. None of the three is tested here.
- To restart from older state, the ones that keep it in Postgres get a copy of the database back, the ledgers included. On the
  two that use Temporal an operator's reset takes its place, and their ledgers stay as they were. CrewAI isn't in that row: every crash
  inside one of its tools already restarts from before the model's answer, so its 20 runs per guard repeat the row for a crash right after the
  payment. They ended the same way and stay in the data files.
- CrewAI 1.15.56 doesn't give a tool its tool call id: it isn't in the arguments, the hook context or the fields of the tool events. So two of the
  guards weren't built or tested there. The id does sit in the internal messages of the executor, which a listener for those events can reach; that way
  wasn't tried. An Agents SDK tool does learn it, but Temporal's
  `activity_as_tool()` doesn't pass it on to the activity that pays. The key there is made of Temporal's run and activity ids instead, a
  choice made here. Each setup, its docs page and what is different about it:
  `findings/four-more-frameworks.md`.
- **Key from the tool call id** is the advice in Mastra's docs. **Plus a ledger** adds a Postgres row per tool call, the
  guard published here first. **Key from the order** has one ledger row and one key per order, and asks the
  payment service about the order before it pays (`refundOrder` in `bench/src/agent/refund.ts`). It waits out an outage of
  up to 14 seconds. If the service still can't say, or the amounts differ, it pays nothing more, notes why in the order's
  ledger row and tells the agent that a person will check.
- **It shows a principle, not a drop-in.** The key has to come from the thing being paid for, not from the agent's run.
  Here that is the order, because this store refunds an order in full, once. With partial refunds it is the return, and
  something before the agent has to create that return exactly once. The lookup only helps if the payment service shows a
  refund as soon as it is made: a search that lags behind doesn't. A refund that failed later would have to count as none.
- Only the refund is guarded, not the reply. When the process died right after the reply, the customer got the reply twice in 520 of 520
  runs, on every guard.
- **LangGraph and the Vercel AI SDK start the refund before the model's answer is safely stored.** At 250 ms per answer that never
  showed. With a model and a payment service that answer at once, the crash beats the save: the model was asked again, gave a new tool call
  id, and the tool call key paid twice after a crash right after the payment, in 8 of 20 runs on LangGraph (other sets: 10 of 20 and 10 of 10) and in
  20 of 20 on the AI SDK. With LangGraph's `durability: 'sync'`, the Workflow SDK's `WORKFLOW_RUN_AHEAD_DEPTH=0` or its step id as the key it was 0 of 20
  each, and with the order key 0 of 20 on both. Temporal, Pydantic AI with DBOS and the Agents SDK on Temporal paid once in 20 of 20 each with their
  tool call key.

Crash behaviour across agent frameworks had been measured before, in more depth: Sajjad Khan's
[Resume Means Resume](https://arxiv.org/abs/2608.03836) (August 4, 2026) covers LangGraph, CrewAI, LlamaIndex, pydantic-graph and
AutoGen. This project looks at the narrower question of the payment key. That paper, and what Mastra, LangGraph, Temporal,
Inngest and Stripe say about it, with links and versions: `findings/what-the-tool-call-key-misses.md`.

To repeat both tables on GitHub's machines, open the Actions tab of your fork, pick Measure and press Run workflow
(`.github/workflows/measure.yml`).

## Links

Live: https://refund-once.vercel.app. The same agent (scripted model, no key, in-memory storage,
no kills) answers at https://refund-once-agent.vercel.app:

```bash
curl -N -X POST https://refund-once-agent.vercel.app/api/agents/refundAgent/stream \
  -H 'content-type: application/json' \
  -d '{"messages":[{"role":"user","content":"Hi, order A-1045 arrived damaged. Please refund it."}]}'
```

It streams `lookup_order`, `issue_refund` and `reply`, then the final text.

## The page

A cat brings a toy back to a refund counter. The robot pays, then writes it on its list. Pull its plug in between and it wakes up, finds
nothing written and pays again. Every part of the picture stands for something in the tests:

| In the picture | In the tests |
| --- | --- |
| The robot | The agent, and the process that is killed |
| Its list | The saved progress of the run |
| The till, which remembers even in the dark | The payment service |
| The number on the toy's tag | The order |
| The number of the visit, a new one every time the cat comes | The tool call id |
| “Did I already pay in this visit?” | The key from the tool call id |
| “Did I already pay for this toy?” | The key from the order, asking the payment service first |
| Bringing the same toy again | The customer sending the same message twice |

1. **The film** plays by itself and goes differently each round. The plug, the switch and the cat can be touched at any time; after six quiet
   seconds it goes on. By itself it never shows more than was measured: one crash a round. Whoever pulls the plug a second time in the
   same round is told that this wasn't measured.
2. **The seven** stand in a row with a cat each. Choose what they ask themselves before they pay, and all seven go through the two accidents,
   one after the other: unplugged right after paying, then the same toy again. Each cat sits on one banknote for every run in which its robot
   paid twice (20 runs per accident). Until somebody chooses, they go through the three questions by themselves. CrewAI doesn't give
   its tools the tool call id, so that question wasn't tested there: its stall is closed, with no pile and no count. A screen reader also gets a table.
3. **For programmers**, folded (`#programmers` opens it): the exact counts, what is limited, the restart from older saved state, the crash with
   instant answers, and the fix in a few lines. The code is the idea only: `refundOrder` in `bench/src/agent/refund.ts` also keeps a ledger row,
   compares the amounts and waits out an outage before it leaves the order for a person.

Not on the page, but in the tables above: the key that expires after 24 hours, and the guard with a ledger, which ended like the plain key
wherever agents ran.

The counts come from `data/frameworks/` when the page is built (`src/page-data.ts`), and the sentences from the counts (`src/answers.ts`).
`tests/counter.test.ts` pulls the film's plug at every twentieth of a second and fails if the cat ever walks off with another number of
payments than was measured at that crash point. The movement is drawn, not timed. A framework listed in `CONFIGS` in `src/guards.ts` joins the page once its runs are in
`data/frameworks/`; the row is laid out for seven.

People who ask their system for less motion get the same story as three pictures, and the seven answer without moving.

The live agent above isn't used by the page. It also refuses a second refund of an order it already paid, for as long as its function
instance keeps its in-memory store (`bench/src/agent/tools.ts`). The bench's store runs over HTTP and never takes that path. In that agent the
scripted model reads the order id from the text. An unknown id, or no id, gets a reply asking for the order number and no refund.

## Mastra 1.89.0: the run was lost (332 runs, 2026-12-12)

Two configs from the Mastra docs, one process and split workers, on Postgres and Redis Streams. Each case ran without a key
(on purpose, to put a number on skipping the docs' advice) and with the documented key plus a ledger.

- **Not what the docs describe. K1 to K3, split workers, the API dies mid-step**, with
  `recovery.durableAgents: 'auto'` on. The docs say the failed step is delivered again, and that an
  API crash leaves the run `running` for `'auto'` to re-drive. Here the three delivery attempts all
  failed within 227 ms of the kill, the run failed, and its snapshot rows were gone within 357 ms,
  before the API was back (1.5 s at the earliest). 120 of 120 dropped, 80 of them after the refund
  was paid (the customer is never told). The cap is `WorkflowEventProcessor.MAX_DELIVERY_ATTEMPTS = 3`
  in core; the zero delay between attempts is the pubsub's consumer-group `nack()`
  ([#33137](https://github.com/mastra-ai/mastra/issues/33137)). Raising the pubsub's `maxDeliveryAttempts` to 20 changed nothing (20 of 20 dropped). Write-up: `findings/split-api-crash-drops-run.md`.
- **Known, since fixed. K4** (API answers 503 for 150 ms): a run fails exactly when all three attempts land in the
  window (#33137).
  How often depends on the machine: 30 of 40 here, 40 of 40 when repeated on GitHub's machines on 2026-12-27.
- **Documented. K2, single process, and K2 with the split worker dying**: recovery or a reclaimed
  event re-runs `issue_refund` with the same tool call id, as the durable agents docs say
  ("Any tool call whose result isn't in that snapshot runs again."). With no key, 40 of 40 paid twice;
  with the documented key plus a ledger, 40 of 40 refunded once. The ledger answered first in every
  replay (20 reuse, 20 reconcile by key), so these runs don't measure the key alone. The runs of
  2026-12-27 above do.

Details and the docs quotes are in `findings/`, and the timelines and the triage against open issues in `data/timelines.json` and
`data/findings.json`.

## Reported, and fixed since

Another user opened [#33137](https://github.com/mastra-ai/mastra/issues/33137) on 2026-12-11 for a short
API outage. I [added the crash case there](https://github.com/mastra-ai/mastra/issues/33137#issuecomment-7686613287)
on 2026-12-14, when a fix was already in review. Mastra closed the issue the same day.
[#33170](https://github.com/mastra-ai/mastra/pull/33170) waits between attempts, and
[#33264](https://github.com/mastra-ai/mastra/pull/33264) replaces the fixed limit of three with the
pubsub's own. Both shipped in core 1.90.0 and redis-streams 0.11.0.

## Mastra 1.91.0: the run comes back (412 runs, 2026-12-26)

The same harness and counts on core 1.91.0 and redis-streams 0.11.1, 20 runs per case:

| Kill | 1.89.0, no key | 1.91.0, no key | 1.91.0, key + ledger |
| --- | --- | --- | --- |
| Split, API dies right after the payment (K2) | 20/20 lost, 20 after the refund | **20/20 refunded twice** | 20/20 refunded once |
| Split, API dies as the refund tool starts (K1) | 20/20 lost | 20/20 refunded once | 20/20 refunded once |
| Split, API dies before the reply (K3) | 20/20 lost, 20 after the refund | 20/20 refunded once | 20/20 refunded once |
| Split, API dies before the model's answer is saved (KM) | not run | 20/20 refunded once | 20/20 refunded once |
| Split, API answers 503 for 150 ms (K4) | 19/20 lost, 19 after the refund | 20/20 refunded once | 20/20 refunded once |
| Split, a worker dies right after the payment | **20/20 refunded twice** | **20/20 refunded twice** | 20/20 refunded once |
| One process, dies right after the payment (K2) | **20/20 refunded twice** | **20/20 refunded twice** | 20/20 refunded once |

- **An API crash no longer loses the run**, if the API is back within about 15 seconds. 120 of 120 finished.
- **So the refund can now be paid twice.** A lost run couldn't pay again. A run that comes back repeats any
  tool whose result wasn't saved, as the docs say. In these cases the key and ledger kept it to one. They don't
  in others: see the tables above.
- **KM, new here: the process dies before the model's answer is saved.** No tool has run, so nothing is
  paid. The model is asked again and gives the refund a new tool call id (80 of 80 runs), and 80 of 80
  refunded once.
- Not tested: an API that stays down longer than that, which is what the five attempts cover.

Both sets were repeated from the published code on GitHub's machines on 2026-12-27. Every cell came out the same except K4 on
1.89.0, described above: `data/rerun-2026-12-27.json`.

## Layout

| Path | What |
| --- | --- |
| `src/`, `index.html`, `public/` | The page: plain TypeScript on canvas, built with Vite. `counter.ts` is what happens at a counter, `film.ts` the rounds at the top, `row.ts` the seven, `answers.ts` what is said about them, `draw.ts` the drawing, piece by piece, `stage.ts` puts a counter on the page and paints again only what has changed and `main.ts` ties it together |
| `data/` | Results, raw run logs, versions, findings for 1.89.0. See `data/SOURCES.md` |
| `data/1.91.0/` | The same files for the rerun |
| `data/frameworks/` | The runs on the seven frameworks with four guards, and `cases.json` |
| `data/rerun-2026-12-27.json` | The published 1.89.0 and 1.91.0 counts next to a rerun of the same code |
| `findings/` | Write-ups: what the tool call key misses, CrewAI, Pydantic AI, the Agents SDK and the AI SDK, the API crash (reported on #33137, fixed since) and a build failure (not filed) |
| `bench/src/agent/` | The agent, its three tools, the scripted model, the guards (`refund.ts`) and their ledgers, the kill hooks |
| `bench/others/` | The same agent on the other six frameworks, one folder and lock file each; `python/` has the refund code and kill points in Python |
| `bench/src/mastra/` | The bench's Mastra config (single or split, picked by env) |
| `bench/src/vercel/` | The same agent with `VercelDeployer` (scripted model, no key, no database) |
| `bench/payments/` | The mock store and payment service |
| `bench/harness/` | The harness (`run.ts`), the cases for the refund code alone (`cases.ts`), run attribution (`attribution.ts`), the analysis (`analyze.ts`; `publish.ts` stops it replacing a bigger set), the replay picker (`replays.ts`, Node builtins only: `node bench/harness/replays.ts data`), a local server for the Vercel build |
| `bench/test/`, `tests/` | Tests: run attribution, the mock store and its key rules (`cd bench && npm test`); this README's tables and the page's numbers against `data/` (`npm test`), and every story on the page in a real browser (`npm run check:page`) |
| `bench/releases/1.91.0/` | The package versions of the rerun |
| `bench/docker-compose.yml`, `bench/scripts/` | Postgres and Redis per stack; `run-all.sh` runs all 20 stacks, `rerun-api-crash.sh` the review-round rerun, `run-frameworks.sh` the seven frameworks |

## Run the page

```bash
npm install
npm run build
npm run preview        # http://localhost:7000
```

`npm run dev` also serves on port 7000. The page makes no calls at all.
`npm run build && npm run check:page` plays it in Chrome; `BROWSER=firefox` or `webkit` uses Playwright's.

## Run the bench

Needs Node 22.13+ and Docker with Compose.

```bash
cd bench
npm install
npm run build                        # mastra build + mastra worker build
docker compose up -d --wait          # Postgres on 7432, Redis on 7379
npx tsx harness/run.ts --config split --arm unguarded --points K0,K2W,K2 --n 3 --settle 10
npx tsx harness/analyze.ts           # prints the counts, writes runs/analysis/
```

That is 1.89.0. For the rerun's versions, before `npm install`:
`cp releases/1.91.0/package*.json .`

The analysis goes to `runs/analysis/` unless you name another folder. It never replaces a set that has
more runs or is from another release, so a short run can't touch `data/`.

`N=20 bash scripts/run-all.sh` runs the full Mastra set, 412 runs, each stack with its own Compose project (`JOBS=3` for a machine
with less room). The 332 published for 1.89.0 are that set without KM, which was added later.

The other frameworks (`langgraph`, `temporal`, `crewai`, `pydantic-ai`, `openai-agents`, `ai-sdk`) run on the same harness. The Python
ones need [uv](https://docs.astral.sh/uv/). Temporal's server is its dev server, from Temporal's own Docker image.

```bash
bash others/setup.sh crewai
docker compose --profile temporal up -d --wait
npx tsx harness/run.ts --config crewai --arm unguarded --points K2,OLD --n 3 --latency 250 --fresh-orders
npx tsx harness/run.ts --config crewai --arm order --points K2,OLD --n 3 --latency 250 --fresh-orders
```

`--arm` is `unguarded`, `key`, `guarded` (key plus ledger) or `order`. `--points` takes KM, K1, KP, K2, K3, KR, OLD and DUP, described in the
table above in that order. `bash scripts/run-frameworks.sh` runs all of it, which takes hours on one machine; for its Mastra
stacks, install and build the 1.91.0 packages first. CI runs the cases and the order key on each framework at every kill point
on each push. What it takes to add a framework is at the top of `bench/others/stacks.ts`.

## Deploy

- Page: a plain Vite build, `dist/`. No secrets, no server.
- Agent: `cd bench && npx mastra build --dir src/vercel` writes `.vercel/output` (Build Output API
  v3, Studio included). Deploy it prebuilt as its own Vercel project, `refund-once-agent`. It needs no
  environment variables. Checked locally with `npx tsx harness/serve-vercel-local.ts 7140`: the
  agent streams `lookup_order`, `issue_refund` and `reply`. Studio's static files were built but not opened.

## Real and mock

- Real: the Mastra packages, Postgres, Redis Streams, the processes, the kills, every log line and
  count.
- Mock: the store, its six orders and customers, the amounts, the payment service (`orders.json` is
  flagged `mock: true`, and the page says so). The payment mock allows a second full refund of the
  same order. Stripe would refuse that for one charge, but not a second partial refund, a payout or a store credit.
  Its idempotency keys follow Stripe's rules: forgotten after 24 hours, refused with another amount, 409 while the first request runs. The model is scripted
  (`MockLanguageModelV2`), which takes provider variability out of the numbers.

## Not tested

- A real model. Every number uses the scripted one, which always repeats a refund it is asked for again.
- Postgres or Redis restarting in the middle of a run.
- A payment service that answers wrongly, or shows its refunds late.
- Temporal's usual timeouts. An activity gets 3 s here, for both setups that use it (the Agents SDK page's example has 10 s for a tool and 30 s for the
  model), and a dead worker's workflow is handed over after 1 s (default 10 s).
- Mastra's default timings. `reclaimIdleMs` is 8 s here (default 60 s), `reclaimIntervalMs` 1 s and the worker's
  `leaseRenewIntervalMs` 2 s, so that a run recovers in seconds.
