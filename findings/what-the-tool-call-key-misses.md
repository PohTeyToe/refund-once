# What a key made from the tool call id misses, and how other tools handle it

Docs and packages read on 2026-12-27. The runs are in `data/frameworks/`. CrewAI, Pydantic AI, the OpenAI Agents SDK and
the Vercel AI SDK have their own page: `four-more-frameworks.md`.

The first version of this project ended at "the documented key plus a ledger refunds once". That was true of
the crashes it ran. The key in question is `refund:<order>:<tool call id>`. It recognises a repeat of the
same tool call and nothing else. These get past it, and past the ledger, whose rows use the same id:

- **The run restarts from older saved state.** A database restored from a backup, a failover to a
  replica that was behind, or a workflow reset by hand. The model is asked again and gives its refund a
  new tool call id, so a new key.
- **The customer asks twice.** Two messages are two runs with two tool call ids.
- **The key is older than 24 hours.** Stripe can drop it by then and treats the request as new.
- **On LangGraph and the Vercel AI SDK, a crash before the model's answer is stored**, when the refund answers faster than the save.

A key made from the order covers all four, if the refund code also asks the payment service about the
order before it pays. That is the `order` guard in `bench/src/agent/refund.ts`.

The first version of that guard had its own hole. When the payment service answered with an error it told the
agent that a person must check, and told no person. With the service down for 3 seconds, 20 of 20 refunds were never
paid, while a plain retry would have paid each once. It now waits, asks again, and marks the order in its ledger if it has to
give up. `bench/harness/cases.ts` runs that case and three more like it.

What it needs from the outside:

- **A key from the thing being paid for.** Here one order has one refund. With partial refunds, payouts or credits the key
  has to come from a return or claim, and that record has to be created once. If the agent creates it, a repeat creates
  a second one and the problem is back.
- **A payment service that shows a refund as soon as it is made.** A search that lags behind would miss it, and only the key would
  be left, for as long as the service keeps it.
- **No error saved under the order's key.** Stripe v1 replays a saved 500 for as long as it keeps the key, so asking again under
  the same key gets the same answer. The guard then pays nothing and leaves the order for a person.
- **Someone who reads the list.** A row marked for a person is a refund the customer is waiting for.

## Earlier work

Sajjad Khan measured crash and resume behaviour across five agent frameworks in
[Resume Means Resume](https://arxiv.org/abs/2608.03836) (August 4, 2026; I read v3 of August 8): LangGraph 1.2.9,
CrewAI 1.15.2, LlamaIndex Workflows, pydantic-graph 1.107.1 and AutoGen AgentChat 0.7.5. It goes much further than this project: a formal
contract, a model checker, real SIGKILLs and concurrent resumes. Its harness has no LLM in it either. It found that LangGraph re-runs
work it had already recorded after a SIGKILL, and it reported a gap in LangGraph's `sync` durability, where
the finished work and the next checkpoint are written in no fixed order.

That paper is about what the framework promises. It leaves the key at the payment service outside its contract ("the
contract governs the plane, not the payment processor"). This page is about that key: with a repeat certain
to come sooner or later, which key recognises it. The two sets of numbers aren't
comparable: other versions, half a year apart, and for LangGraph the Python package there and the JavaScript one here.

## What each tool says

| Tool and version | What runs again after a crash | What its docs give you as a key | What that leaves open |
| --- | --- | --- | --- |
| Mastra core 1.91.0 (2026-12-18) | Any tool call whose result isn't in the last snapshot | The tool call id plus the payment id | The docs [warn](https://mastra.ai/docs/harness/durable-agents#use-the-tool-call-id-as-an-idempotency-key) that Stripe can remove a key after 24 hours and that a restarted subagent gets new tool call ids. They were already there at 1.89.0, and this project didn't repeat them |
| LangGraph.js 1.8.2 (2026-12-22) | The step that was running. With the default `async` durability, perhaps the one before it too | None on the checkpointer page | [Durability modes](https://docs.langchain.com/oss/javascript/langgraph/checkpointers#durability-modes): "there is a small risk that LangGraph does not write checkpoints if the process crashes during execution". The page says `sync` can lose recent checkpoints as well, and the paper above found a gap in it. The crash tested here, right after the payment, didn't hit one |
| Temporal TypeScript SDK 1.28.0 (2026-12-09) | An activity whose completion never reached the server | [Workflow run id plus activity id](https://docs.temporal.io/activity-definition#idempotency) | [A reset](https://docs.temporal.io/workflow-execution/event#reset) starts a new execution from a point in the history, so a key with the run id in it changes. That is my reading of the two pages. The published runs use the tool call id as the key. In a small try with the documented key, not in the data files, a reset and a second message each paid twice in 3 of 3 runs, and a crash during or after the payment paid once |
| Inngest 4.28.1 (2026-12-18), docs only, not run | A step whose result wasn't recorded | "[a stable operation key](https://www.inngest.com/docs/guides/handling-idempotency)" of your own | Event ids and function keys stop a duplicate run for 24 hours. They don't cover a step that runs again |

So the lesson holds on current versions of all of them: a crash between the payment and the saved
result runs the payment again, and only a key the payment service recognises stops it. No tool here
claims otherwise. The choice of key is where they differ, and where this project was too narrow.

## Stripe's rules, and what the mock does with them

From [Idempotent requests](https://docs.stripe.com/api/idempotent_requests),
[Low-level errors](https://docs.stripe.com/error-low-level#idempotency) and
[API v2](https://docs.stripe.com/api-v2-overview#idempotency):

| Rule | The mock payment service |
| --- | --- |
| v1 returns the first response for a repeated key | Same |
| v1 removes keys once they are at least 24 hours old; the request then counts as new. v2 keeps 30 days | Drops them at 24 hours |
| The same key with other parameters is an error | 400 |
| The same key while the first request is running is a conflict | 409 |
| v1 also replays a saved 500 | Not modelled. A 500 from Stripe means "unknown", so ask before paying again |
| [Refunds can't add up to more than the charge](https://docs.stripe.com/refunds) | Not modelled, on purpose: the mock pays a second full refund |

The last row matters when reading the numbers. Stripe itself would refuse a second **full** refund of one
charge. A second partial refund within what is left of the charge, a payout or a store credit has no such stop.
Until 2026-12-27 the mock kept keys forever and ignored changed amounts. No run on 1.89.0 or 1.91.0
depended on either.
