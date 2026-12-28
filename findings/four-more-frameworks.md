# CrewAI, Pydantic AI, the OpenAI Agents SDK and the Vercel AI SDK

Docs and packages read on 2026-12-27. Each setup is one file and follows the page named here. The refund code, the kill
points, the payment service and the scripted model are the ones the other frameworks use. The model runs as a local
server in OpenAI's format, so each framework calls it through its own client.

**The scripted model always asks for the refund again when it is asked again. A real one might not.** The runs show what each
framework lets happen then, not how often a real agent would do it.

| Framework | Setup | Follows | What resumes a crashed run |
| --- | --- | --- | --- |
| CrewAI 1.15.56 (2026-12-27) | `bench/others/crewai/agent.py` | [Checkpointing](https://docs.crewai.com/en/concepts/checkpointing#how-to-guides), the Agent example with `llm_call_started` | Your code. `Agent.from_checkpoint()` restores a file you name. The setup keeps a list of unfinished runs, as LangGraph's does |
| Pydantic AI 2.84.0 (2026-12-23) with DBOS 3.9.0 | `bench/others/pydantic-ai/agent.py` | [DBOS Durability](https://pydantic.dev/docs/ai/harness/dbos/), with each side effect in a step | DBOS, when it launches |
| OpenAI Agents SDK for Python 0.24.0 with Temporal's integration 2.0.0 | `bench/others/openai-agents/agent.py` | [Temporal's page](https://docs.temporal.io/develop/python/integrations/openai-agents), one of the four integrations the SDK's docs [list](https://github.com/openai/openai-agents-python/blob/v0.24.0/docs/running_agents.md#durable-execution-integrations-and-human-in-the-loop) at that version | The Temporal server |
| Vercel AI SDK 7.1.21 (2026-12-27) with Workflow SDK 5.13.2 | `bench/others/ai-sdk/workflows/refund.ts` | [WorkflowAgent](https://ai-sdk.dev/docs/agents/workflow-agent) and the [Postgres World](https://workflow-sdk.dev/worlds/postgres-production), "a complete reference implementation" by its [own page](https://workflow-sdk.dev/worlds/postgres), for people who don't use Vercel's hosting | The Workflow SDK's queue in Postgres |

The Agents SDK is not the newest: 0.30.0 is out, and Temporal's integration accepts versions below 0.25. DBOS and Temporal do the resuming
for Pydantic AI and the Agents SDK, so those rows say as much about them, and Temporal is behind two of the seven setups in the README.

Not the defaults: the Agents SDK's model calls and tools get 3 seconds each (the example on Temporal's page has 30 and 10), and a workflow
leaves a dead worker after 1 second instead of 10, so that a run recovers in seconds.

## What it takes to refund once

The order key went in unchanged in all four: the same function in the tool, nothing added to the framework. It is not
this project's idea. The AI SDK's docs say a tool call id "deduplicates replays of the same tool call after a crash,
whereas a key derived from the business operation (for example, `refund:<ticketId>`) covers both crash replays and new
tool calls" ([tool approvals](https://ai-sdk.dev/docs/agents/tool-approvals#distributed-safety-and-idempotency)). Pydantic AI's page uses a
refund as its example, and says a forked workflow needs a key from its input.

| Framework | The key its docs suggest | Where that isn't enough here |
| --- | --- | --- |
| CrewAI | None on the pages read. A tool gets its arguments and nothing else, so a key from the tool call id wasn't built. The id sits in the executor's internal messages, which a listener for the tool events can reach; not tried | The latest checkpoint is from before the model was asked for the refund. After a crash in the tool the model is asked again and never learns that a refund was tried. Without a key from the order there is nothing to recognise the repeat by |
| Pydantic AI with DBOS | Workflow id, run step and tool call id | Older saved state, and a second message. The runs used the order and the tool call id. That the page's own key would change too is inferred: both cases gave a new tool call id |
| Agents SDK on Temporal | Workflow run id and activity id, from Temporal's general docs. The SDK gives a tool its call id, but `activity_as_tool()` doesn't pass it on. A `@function_tool` in the workflow could read it and hand it to the activity. Using Temporal's ids was a choice made here | A workflow reset, and a second message. After the reset only the run id was new, the activity id was the same in 20 of 20, so a key from workflow id and activity id would have matched. That wasn't run |
| AI SDK | The tool call id, or a key from the business operation. The Workflow SDK's docs use the [step id](https://workflow-sdk.dev/docs/foundations/idempotency) | The tool call id: older saved state, and a second message. The step id held after the older saved state, 20 of 20: the restarted run reaches the same step, and the step keeps its id although the model's answer is new. A second message is a new run with new ids. The tool call id also failed when everything answered at once, see below |

## When everything answers at once

In the README's table the model and the payment service take 250 ms each. That gives a framework time to store the model's answer before
the refund is paid. With no delay, a crash right after the payment, 20 runs each:

| Setup | Key | Refunded twice |
| --- | --- | --- |
| AI SDK | Tool call id | **20 of 20** |
| AI SDK | Step id | 0 of 20 |
| AI SDK with `WORKFLOW_RUN_AHEAD_DEPTH=0` | Tool call id | 0 of 20 |
| AI SDK | Order | 0 of 20 |
| Pydantic AI with DBOS | Tool call id | 0 of 20 |
| Agents SDK on Temporal | Temporal's run and activity ids | 0 of 20 |
| Temporal | Tool call id | 0 of 20 |
| LangGraph, default durability | Tool call id | 8 of 20 |

The Workflow SDK hands a step's result to the workflow "before its write commits"
([`WORKFLOW_RUN_AHEAD_DEPTH`](https://workflow-sdk.dev/docs/configuration/runtime-tuning#workflow_run_ahead_depth), 10 by default). Here the crash came
27 to 86 ms after the model's answer, and the answer was lost every time. The restarted run asked the model again and got a new tool call id for the
same step. Mastra isn't in this table: its runs of 2026-12-26 had no delay either, and the id stayed the same in 80 of 80 crashes right after the payment. Real models and payment services are rarely that fast, so 250 ms is the fairer number and this is the edge. It is also why "once" in
the table for this key means "once at that speed".

## When the payment service is down

The order guard waits up to 14 seconds inside the tool. Whole runs that start with the service down for 8 and for 30
seconds, 20 each. They come from a [later run](https://github.com/PohTeyToe/refund-once/actions/runs/52198558041) at a later
commit than the README's table, with the same refund code:

| Setup | Its own limit on a tool | Down for 8 s | Down for 30 s |
| --- | --- | --- | --- |
| Mastra, LangGraph, CrewAI, Pydantic AI with DBOS, AI SDK | None that cuts the wait short | Paid once, 20 of 20 on each | Not paid. The customer is told that a person will check, and the order is marked for one, 20 of 20 on each |
| Temporal, and the Agents SDK on Temporal | 3 s in this bench. Temporal makes you set one | Paid once, 20 of 20 on each | Paid once after about 32 s, 20 of 20 on each |

The last line comes from two settings together: a limit of 3 s, shorter than the guard's 14 s, and Temporal's default of
retrying without an end. It gives up on an attempt after 3 s and starts another while the first one still waits. In the 30
second runs the refund tool started six times per run. In 38 of the 40 the sixth attempt paid. In the other two the fifth did, which Temporal had
already given up on, and the sixth found the refund in the ledger.

Other limits end otherwise. On the Agents SDK with the service down for 30 seconds, 3 runs each:

- **20 s per attempt:** like the other five. One attempt, not paid, the customer told that a person will check, 3 of 3.
- **3 s and at most three attempts:** the whole run failed after about 11 seconds, 3 of 3. Not paid, and the customer got no answer. The
  order was still marked for a person, because the abandoned attempts kept waiting in the worker.

## Next to Resume Means Resume

[That paper](https://arxiv.org/abs/2608.03836) tested CrewAI 1.15.2 and pydantic-graph 1.107.1 in July, and looked at the Agents SDK's sessions once. It
was there first and goes deeper. Where the two meet:

- **CrewAI's checkpoints: different now.** The paper found that a Flow restored from a checkpoint repeats a method that had
  finished. On 1.15.56 it didn't: 20 of 20 refunded once (`bench/others/crewai/flow_check.py`).
- **CrewAI's `@persist`: the same.** It still repeats the finished method, 20 of 20 refunded twice. Its docs promise saved state and say
  nothing about skipping, as the paper notes.
- **CrewAI's agents:** the paper tested Flows. This project tests an agent with tools, which has its own way to resume.
- **Pydantic AI:** the paper tested pydantic-graph's own persistence, which couldn't resume after a crash inside a node and is
  gone in 2.x. Its docs now point to durable engines, and with DBOS every run here resumed.
- **Agents SDK:** the paper restored a saved session after a finished tool call, once in a pilot and then in 40 live runs on two real
  models (section 6.5). The tool was never repeated, 0 of 40. Sessions keep the conversation, and the SDK's docs don't offer them for a crash in the
  middle of a tool, so they weren't measured here.

## Smaller things found on the way

- CrewAI names checkpoint files by the second plus a random part. With several in one second, sorting by name can pick an
  older one. In a first version of the Flow check that repeated the refund in 6 of 20 runs. Pick the newest by
  file time.
- The Postgres World notices a dead worker after about 45 seconds with the setting its docs advise for more than one process.
  Unset, it takes about 8 minutes, or until the process restarts. A single process restarted 0.3 seconds after the kill, as here, took 30 to 49 seconds to go on.
