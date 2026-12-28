# CrewAI, Pydantic AI, the OpenAI Agents SDK and the Vercel AI SDK

Docs and packages read on 2026-12-27. Each setup is one file and follows the page named here. The refund code, the kill
points, the payment service and the scripted model are the ones the other frameworks use. The model runs as a local
server in OpenAI's format, so each framework calls it through its own client.

| Framework | Setup | Follows | What resumes a crashed run |
| --- | --- | --- | --- |
| CrewAI 1.15.56 (2026-12-27) | `bench/others/crewai/agent.py` | [Checkpointing](https://docs.crewai.com/en/concepts/checkpointing#how-to-guides), the Agent example with `llm_call_started` | Your code. `Agent.from_checkpoint()` restores a file you name. The setup keeps a list of unfinished runs, as LangGraph's does |
| Pydantic AI 2.84.0 (2026-12-23) with DBOS 3.9.0 | `bench/others/pydantic-ai/agent.py` | [DBOS Durability](https://pydantic.dev/docs/ai/harness/dbos/), with each side effect in a step | DBOS, when it launches |
| OpenAI Agents SDK for Python 0.24.0 with Temporal's integration 2.0.0 | `bench/others/openai-agents/agent.py` | [Temporal's page](https://docs.temporal.io/develop/python/integrations/openai-agents), one of the four integrations the SDK's docs [list](https://openai.github.io/openai-agents-python/running_agents/#durable-execution-integrations-and-human-in-the-loop) | The Temporal server |
| Vercel AI SDK 7.1.21 (2026-12-27) with Workflow SDK 5.13.2 | `bench/others/ai-sdk/workflows/refund.ts` | [WorkflowAgent](https://ai-sdk.dev/docs/agents/workflow-agent) and the [Postgres World](https://useworkflow.dev/worlds/postgres-production) | The Workflow SDK's queue in Postgres |

The Agents SDK is not the newest: 0.30.0 is out, and Temporal's integration accepts versions below 0.25.

## What it takes to refund once

The order key went in unchanged in all four: the same function in the tool, nothing added to the framework. It is not
this project's idea. The AI SDK's docs say a tool call id "deduplicates replays of the same tool call after a crash,
whereas a key derived from the business operation (for example, `refund:<ticketId>`) covers both crash replays and new
tool calls" ([tool approvals](https://ai-sdk.dev/docs/agents/tool-approvals#distributed-safety-and-idempotency)). Pydantic AI's page uses a
refund as its example, and says a forked workflow needs a key from its input.

| Framework | The key its docs suggest | Where that isn't enough here |
| --- | --- | --- |
| CrewAI | None on the pages read. A tool gets its arguments and nothing else, so a key from the tool call id can't be built | After a crash CrewAI tells the model the call "was interrupted before it finished and has no result. Call the tool again if you still need it." The model does, under a new id. Without a key from the order there is nothing to recognise the repeat by |
| Pydantic AI with DBOS | Workflow id, run step and tool call id | Older saved state, and a second message |
| Agents SDK with Temporal | Workflow run id and activity id, from Temporal's general docs. The integration doesn't hand the tool call id to the activity | A workflow reset, and a second message |
| AI SDK | The tool call id, or a key from the business operation. The Workflow SDK's docs use the [step id](https://useworkflow.dev/docs/foundations/idempotency) | The tool call id: older saved state, and a second message. The step id held after the older saved state, 20 of 20: the restarted run reaches the same step, and the step keeps its id although the model's answer is new. A second message is a new run with new ids |

## When the payment service is down

The order guard waits up to 14 seconds inside the tool. Whole runs that start with the service down for 8 and for 30
seconds, 20 each:

| Setup | Its own limit on a tool | Down for 8 s | Down for 30 s |
| --- | --- | --- | --- |
| Mastra, LangGraph, CrewAI, Pydantic AI with DBOS, AI SDK | None that cuts the wait short | Paid once, 20 of 20 on each | Not paid. The customer is told that a person will check, and the order is marked for one, 20 of 20 on each |
| Temporal, and the Agents SDK on Temporal | 3 s in this bench. Temporal makes you set one | Paid once, 20 of 20 on each | Paid once after about 32 s, 20 of 20 on each |

Temporal gives up on an attempt after its limit and starts another while the first one may still be waiting. In the 30 second runs
the refund tool started six times per run. The order key kept that to one refund, and the retries go on until the service is
back, so nothing was left for a person. With a limit on the number of attempts it would end like the others.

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
- **Agents SDK:** the paper saw a restored session not repeat a finished tool, and marks that as one observation. Sessions keep the conversation, and
  the SDK's docs don't offer them for crashes in the middle of a tool, so they weren't measured here.

## Smaller things found on the way

- CrewAI names checkpoint files by the second plus a random part. With several in one second, sorting by name can pick an
  older one. In a first version of the Flow check that repeated the refund in 6 of 20 runs. Pick the newest by
  file time.
- The Postgres World notices a dead worker after about 45 seconds with the setting its docs advise for more than one process.
  Unset, it takes about 8 minutes, or until the process restarts. A single process restarted 0.3 seconds after the kill, as here, took 30 to 49 seconds to go on.
