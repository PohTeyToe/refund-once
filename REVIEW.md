# Review log

## Round 1, 2026-12-12

Two reviewers: one read the page as QA, hiring manager and privacy check; one read the code and
data (it confirmed all 332 run counts, recovery summaries and timelines against the raw records).
Their main point, made separately: the page blamed the platform for behaviour the docs already warn
about. The page is rewritten around what the docs don't say.

| # | Finding | What changed | How it's checked |
| --- | --- | --- | --- |
| O1 | Two of three red headline numbers were documented at-least-once replay; the "saves the model's response" line was the docs' own sentence presented as a finding | Intro now quotes the docs ("Any tool call whose result isn't in that snapshot runs again.") and says the unguarded arm skips the documented key on purpose. Headline leads with the split API crash; the replay number is labelled "Documented". Each status line is tagged Not in the docs / Known issue / Documented / Expected, with the docs' words next to it, copied from the `@mastra/core@1.89.0` tag. What I'd ship names the docs section and marks which rows come from the docs, which are close to them, and which are #25780 proposals built here | Quotes checked word for word against `durable-agents.mdx` and `workers.mdx` at the tag |
| O2 | Every link to the repo and the agent 404s before deploy | Kept: they go live at the deploy step. The agent URL is now shown as text, not a link (its root may not serve a page). Full list in the hand-off | Deploy step clicks each one |
| O3 | "Studio is deployed with it" was never verified | Cut from the page. README still says Studio's files were built but not opened | Page text |
| O4 | The API-crash result is the real gap; check that 'auto' was on and quote the docs | 'auto' was on (`bench/src/mastra/index.ts`). Reran the six API-crash stacks with the run's snapshot rows polled every 100 ms and the API's log kept: 120 of 120 dropped again; the run's rows were deleted within 357 ms of the kill, before the API answered (1.5 s at the earliest, 4.9 s at the latest), in all 120. The 3-attempt cap is `WorkflowEventProcessor.MAX_DELIVERY_ATTEMPTS = 3`, a static in core. Both doc lines quoted next to the result, which now leads | `data/raw/split-*-K{1,2,3}` (`snapshot_state`, `proc_ready` events), `headline.json` |
| O5 | "What I'd ship" and the write-up disagreed on #33137's backoff | Both now say the same: the proposed 1 s, 2 s, 4 s backoff would have covered every restart measured (slowest 4.9 s); a slower restart would still lose the run, so the sturdier fix is to leave the run `running` for 'auto' | Page and `findings/split-api-crash-drops-run.md` |
| O6 | Only worker logs kept; mention `maxDeliveryAttempts` | API log kept for every rerun stack (it prints only start and shutdown lines at info). Ran a 20-run variant with the pubsub's `maxDeliveryAttempts: 20`: 20 of 20 dropped, because the processor's own cap of 3 fails the run first. Said on the page instead of suggesting the knob | `data/raw/split-unguarded-variant-mda20` |
| O7 | "3 runs with no kill per stack" was wrong | Now: 3 per config and arm, 12 in all | Method text |
| O8 | The HTTP 402 line read as an excuse | Method says "Real-model runs: not done. Every number uses the scripted model." The 402 detail stays in the README's cut list | Page text |
| O9 | Cite the clearer docs line in the notes | Note quotes "Another worker reclaims the step and runs the tool again." and says what this setup does instead | Page text |
| O10 | 160 fired-*.json files tracked | They held the kill marker (62 bytes each, not empty), redundant with `events.jsonl`. Dropped from `data/raw`; the hook now deletes the marker after claiming it | `git ls-files data/raw` has none |
| C1 | "Every failure is the platform's" overstated it | Replaced: the scripted model takes provider variability out; paid twice is documented replay meeting a tool with no key and a mock that allows a second refund; the dropped runs are the part the docs don't describe. Same in README | Page and README text |
| C2 | Payment attribution used the store's mutable "current run" | Tools now send the run (its memory thread id) with every payment and reply, and the store logs that. Counting uses `harness/attribution.ts`: a record belongs to the run whose own tools started its tool call id, for that run's order. Re-verified every existing log with this rule: 358 runs, 358 payments, 186 replies, 0 orphans, 0 mislabelled, 0 counts changed. `analyze.ts` now fails if any count would change | `bench/test/attribution.test.ts`: the store test fails on the old `server.ts` (tags the replay with the later run) and passes now; two unit tests cover a late replay and an orphan |
| C3 | Try it marked any clean end of stream as done | Stream reading moved to `src/agentStream.ts`: done only on a finish event with a normal reason; error or abort events, finish with reason error, and a stream that just stops all show as errors | `tests/agentStream.test.ts` (5 cases, including the reviewer's 200-with-error and empty-stream cases); in the browser with a mocked 200 error stream and an empty stream, and the real local agent build |

Nothing dismissed.

Numbers that changed on the page: the first screen now shows 120/120 runs lost in the API crash (80
never told), 30/40 lost to the 150 ms blip, and 40/40 paid twice with no key against 40/40 once with
the documented key plus a ledger. The three old numbers were 20/20 paid twice (worker dies), 20/20
paid twice (single process), 80/120 never told. The failed-attempt span went from "within 86 ms"
(first-to-last failed request) to "within 227 ms of the kill" (rerun, measured from the kill). Run
totals unchanged: 332.

Tests: `npm test` (site, 5 pass), `cd bench && npm test` (3 pass), bench `tsc` clean, fresh
`npm run build`. Clicked at 1440 and 390 wide: first screen, status lines, the API-dies timeline,
What I'd ship, Try it (success against the local agent build, plus the two error cases), notes and
method. 390 px page width 390, no console errors.
