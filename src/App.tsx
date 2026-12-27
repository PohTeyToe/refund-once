import { apiReadyAfterKillMs, byRelease, cell, findings, fmtSec, headline, results, versions } from './data';
import { Scoreboard } from './Scoreboard';
import { TimelineSection } from './Timeline';
import { LiveAgent } from './LiveAgent';
import { Hero } from './Hero';
import { Setup } from './Setup';
import { Compare } from './Compare';
import { Guards } from './Guards';

const REPO = 'https://github.com/PohTeyToe/refund-once';
const RUN = `git clone https://github.com/PohTeyToe/refund-once
cd refund-once/bench
npm install
docker compose up -d --wait postgres
npx tsx harness/cases.ts`;

// Text in data files marks code with backticks, as in the docs it quotes.
const ticks = (text: string) => text.split('`').map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part));

const issueLink = (n: string | null) =>
  n ? (
    <a href={findings.issues[n].url} target="_blank" rel="noreferrer">
      #{n}
    </a>
  ) : null;

function Headline() {
  const a = headline.apiCrash;
  const r = headline.replay;
  const k4 = ['unguarded', 'guarded'].map((arm) => cell('split', arm, 'K4')!);
  const k4Runs = k4.reduce((n, c) => n + c.runs, 0);
  const k4Lost = k4Runs - k4.reduce((n, c) => n + c.finished, 0);
  return (
    <>
      <div className="headline">
        <div>
          <div className="h-label">Split workers. The API dies mid-step, recovery set to 'auto'.</div>
          <div className="h-value red">
            {a.runs - a.finished}/{a.runs} runs lost
          </div>
          <div className="h-note">
            {a.refundedNotTold} refunded and never told. The run's state was deleted before the API came back in{' '}
            {a.rowsGoneBeforeApiReady} of {a.withSnapshotPolling}.
          </div>
        </div>
        <div>
          <div className="h-label">Split workers. The API answers 503 for 150 ms.</div>
          <div className="h-value red">
            {k4Lost}/{k4Runs} runs lost
          </div>
          <div className="h-note">Already reported when I found it: {issueLink('33137')}. The same three attempts with no delay between them. 40 of 40 when repeated on
            other machines.</div>
        </div>
        <div>
          <div className="h-label">Documented replay at K2, with no idempotency key on purpose.</div>
          <div className="h-value red">
            {r.unguarded.paidTwice}/{r.unguarded.runs} paid twice
          </div>
          <div className="h-note">
            With the documented key plus a ledger:{' '}
            <span className="green">
              {r.guarded.right}/{r.guarded.runs} refunded exactly once
            </span>
            .
          </div>
        </div>
      </div>
      <p className="headline-caption">
        K2 is the window after the payment service answered 200 and before the tool returned. Counts come from the mock
        payment service's log and from Postgres, checked by code. {results.meta.totalRuns} runs in all on
        Mastra 1.89.0, {results.meta.firstRunAt.slice(0, 10)}.
      </p>
    </>
  );
}

function K4Counts() {
  const cs = ['unguarded', 'guarded'].map((arm) => cell('split', arm, 'K4')!);
  const all3 = cs.reduce((n, c) => n + c.blip.allThree503, 0);
  const all3Dropped = cs.reduce((n, c) => n + c.blip.allThree503Dropped, 0);
  const fewer = cs.reduce((n, c) => n + c.blip.fewer503, 0);
  const fewerOk = cs.reduce((n, c) => n + c.blip.fewer503Finished, 0);
  return (
    <>
      {' '}
      Across both arms: all three attempts got a 503 in {all3} runs and {all3Dropped} of those failed; fewer did in{' '}
      {fewer} runs and {fewerOk} of those finished. How often all three land depends on the machine: repeated on GitHub's machines on
      2026-12-27, all 40 runs did, and all 40 were lost.
    </>
  );
}

const KIND: Record<string, string> = {
  new: 'Not what the docs describe',
  known: 'Known issue, since fixed',
  documented: 'Documented',
  expected: 'Expected',
};

function DocQuote({ id }: { id: string }) {
  const d = findings.docs[id];
  return (
    <li>
      <q>{ticks(d.quote)}</q>{' '}
      <a href={d.url} target="_blank" rel="noreferrer">
        {d.page}
      </a>
    </li>
  );
}

function CrashNumbers() {
  const a = headline.apiCrash;
  const v = results.variants[0];
  return (
    <>
      {' '}
      In the {a.withSnapshotPolling} runs, the last attempt failed within {a.lastFailAfterKillMsMax} ms of the kill,
      the run's snapshot rows were gone within {a.rowsGoneAfterKillMsMax} ms, and the restarted API answered after{' '}
      {fmtSec(a.apiReadyAfterKillMsMin / 1000)} at the earliest.
      {v ? (
        <>
          {' '}
          Raising the pubsub's <code>maxDeliveryAttempts</code> from 5 to 20 changed nothing ({v.finished} of {v.runs}{' '}
          finished): the cap that fails the run is the processor's, not the pubsub's.
        </>
      ) : null}
    </>
  );
}

function StatusLines() {
  return (
    <ul className="status">
      {findings.statusLines.map((s: any) => {
        const bad = /twice|dropped|failed/i.test(s.what.split('.')[0]);
        return (
          <li key={s.point + s.config}>
            <span className="kpill">{s.point === 'K2W' ? 'K2, worker' : s.point}</span>
            <div>
              <div className="verdict">
                <span className={`tag ${bad ? 'red' : 'green'}`}>{s.config}</span>
                <span className={`kind kind-${s.kind}`}>{KIND[s.kind]}</span>
                <br />
                <strong>{s.what.split('. ')[0]}.</strong> {s.what.split('. ').slice(1).join('. ')}
                {s.kind === 'new' ? <CrashNumbers /> : null}
                {s.point === 'K4' ? <K4Counts /> : null}
              </div>
              {s.docs.length > 0 && (
                <ul className="docq">
                  {s.docs.map((id: string) => (
                    <DocQuote key={id} id={id} />
                  ))}
                </ul>
              )}
              <div className="where">
                Where: <code>{s.where}</code>. {s.issue ? <>Issue {issueLink(s.issue)} ({findings.issues[s.issue].state} when checked on {findings.statesCheckedOn}). </> : null}
                {s.relation ? `${s.relation.replace(/\.?$/, '.')} ` : null}Evidence:{' '}
                {s.evidence.map((p: string, i: number) => (
                  <span key={p}>
                    {i > 0 && ', '}
                    <a className="mono" href={`${REPO}/tree/main/${p}`}>
                      {p.replace('data/raw/', '')}
                    </a>
                  </span>
                ))}
                .
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const SOURCE: Record<string, string> = {
  docs: 'From the docs',
  'near-docs': 'Close to the docs',
  issue: 'Proposed in #25780, built here',
};

function Ship() {
  const gw = cell('split', 'guarded', 'K2W')!;
  const gs = cell('single', 'guarded', 'K2')!;
  const guardedAll = results.cells.filter((c) => c.arm === 'guarded' && c.point !== 'K0');
  const count = (k: 'reuse' | 'reconciled' | 'unknown' | 'replayedByKey') => guardedAll.reduce((n, c) => n + c.guard[k], 0);
  const sameId = results.cells.reduce((n, c) => n + c.sameToolCallIdOnReplay, 0);
  const ranTwice = results.cells.reduce((n, c) => n + c.refundToolRanTwice, 0);
  // Backoff doubles from 1 s: three attempts span 3 s, the five in 1.90.0 and later span 15 s.
  const ready = apiReadyAfterKillMs;
  const inBackoff = ready.filter((ms) => ms <= 3000).length;
  const slowest = byRelease['1.91.0'].headline.apiCrash.apiReadyAfterKillMsMax;
  const evidence = (e: string) => {
    if (e === 'replayed')
      return (
        <>
          A repeated key reached the payment service in {count('replayedByKey')} runs: the ledger answered first every
          time. Every replay carried the first call's tool call id ({sameId} of {ranTwice} runs where the tool ran
          again), so the key would have matched.
        </>
      );
    if (e === 'reuse') return <>Used in {count('reuse')} guarded runs (split K2, worker dies: {gw.guard.reuse} of {gw.runs}).</>;
    if (e === 'reconciled') return <>Used in {count('reconciled')} guarded runs (single K2: {gs.guard.reconciled} of {gs.runs}).</>;
    return <>Never triggered ({count('unknown')} runs): the mock payment service never went down.</>;
  };
  return (
    <>
      <p className="prose">
        <strong>For a refund I'd ship the order key</strong>, from <a href="#guards">the first section</a>: it held in every case there, and the
        guard described here didn't. What follows is the guard the Mastra runs used, and what those runs say about it.
      </p>
      <p className="prose">
        That guard starts from Mastra's own advice. The durable agents page has a refund tool that sends the tool call
        id to Stripe as the idempotency key (
        <a href={findings.docs.idempotencyKey.url} target="_blank" rel="noreferrer">
          Use the tool call ID as an idempotency key
        </a>
        ). This bench does the same with the mock payment service and adds a ledger row in Postgres, keyed by order id
        and tool call id, written before the payment call. The first row is the docs' advice and the second is close to
        it. The last two are policies {issueLink('25780')} proposes and the docs don't cover yet; the bench builds them
        in userland, and the runs exercise one of them. Mastra's page also warns about two of this key's gaps: Stripe can drop it after 24 hours, and a
        subagent that starts over gets new tool call ids.
      </p>
      <table className="policy">
        <thead>
          <tr>
            <th>Policy</th>
            <th>The guard in this bench</th>
            <th>What the 1.89.0 runs say</th>
            <th>In the framework</th>
          </tr>
        </thead>
        <tbody>
          {findings.ship.map((r: any) => (
            <tr key={r.policy}>
              <td>
                <strong>{r.policy}</strong>
                <div className="small muted">{SOURCE[r.source]}</div>
              </td>
              <td>{r.guard}</td>
              <td>{evidence(r.evidence)}</td>
              <td>{r.framework}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="prose" style={{ marginTop: 22 }}>
        No guard inside the tool could fix the split-setup API crash on 1.89.0: the run was gone before anyone could
        tell the customer. Since the fix, the defaults wait 1 s, 2 s, 4 s and 8 s between five attempts, about 15 s in
        all, and the slowest restart in the rerun took {fmtSec(slowest / 1000)}. Three attempts with the same waits would have
        covered about 3 s, and in the 1.89.0 runs only {inBackoff} of {ready.length} restarts were that
        quick. An API that stays down past 15 s was not tested. For that, I'd leave the run <code>running</code> instead
        of failing it, so <code>recovery.durableAgents: 'auto'</code> re-drives it on the next boot, as the Workers page
        describes.
      </p>
    </>
  );
}

function Notes() {
  return (
    <ol className="notes">
      {findings.notes.map((n: any) => (
        <li key={n.title}>
          <strong>{n.title}.</strong> {ticks(n.body)}{' '}
          <span className="mono small">
            {n.version}. {n.filed}.
          </span>
        </li>
      ))}
    </ol>
  );
}

function Method() {
  const m = results.meta;
  const ac = m.attributionCheck;
  const n = byRelease['1.91.0'].results.meta;
  return (
    <div className="prose">
      <p>
        <strong>Counts, 1.89.0.</strong> 20 runs per kill point, per arm, per config. Each config and arm also got 3 runs with
        no kill as a baseline, 12 in all. {m.totalRuns} runs between {m.firstRunAt.slice(11, 16)} and{' '}
        {m.lastRunAt.slice(11, 16)} UTC on {m.firstRunAt.slice(0, 10)}. Each run gets {m.deadlineSec} s to finish, then{' '}
        {m.settleSec.split} s more ({m.settleSec.single} s single) so a late duplicate still lands in its own run. Runs in
        a stack go one at a time; stacks ran side by side, each with its own Postgres and Redis, on one 16-core PC whose
        load average sat between about 19 and 28. Recovery times are loose for that reason; the counts don't depend on
        them.
      </p>
      <p>
        <strong>Counts, 1.91.0.</strong> The same harness, timings and counts, plus the KM kill point: {n.totalRuns} runs on{' '}
        {n.firstRunAt.slice(0, 10)} between {n.firstRunAt.slice(11, 16)} and {n.lastRunAt.slice(11, 16)} UTC, 12 stacks side by side at a
        load average under 9 on a 16-thread PC. The Mastra packages are the only dependencies that changed. {n.attributionCheck.payments}{' '}
        payments and {n.attributionCheck.replies} replies were checked the same way: {n.attributionCheck.orphans} belonged to no run and{' '}
        {n.attributionCheck.mislabelled} carried another run's tag. The sections below the comparison are about 1.89.0 unless they say
        otherwise.
      </p>
      <p>
        <strong>Checks, by code.</strong> Finished means the agent saved its final message to Postgres within the
        deadline. Refunds are counted from the mock payment service's log. A payment or reply counts for a run only if
        that run's own tools started its tool call id, for that run's order. All {ac.runs} runs (capture and variant runs
        included), {ac.payments} payments
        and {ac.replies} replies were checked this way: {ac.orphans} belonged to no run, {ac.mislabelled} carried another
        run's tag, and {ac.countChanges} counts changed. Recovery time is from the kill to the final message. Right means
        finished, refunded once and replied once.
      </p>
      <p>
        <strong>The model is scripted</strong> with <code>MockLanguageModelV2</code>, the pattern Mastra's own agent
        tests use: look up the order, issue the refund, reply. It decides from the prompt alone and makes a fresh random
        tool call id per response, like a real provider. That takes provider variability out of the numbers. It doesn't
        make every failure a bug: the paid-twice runs are the documented at-least-once replay meeting a tool with no
        key, and a payment mock that allows a second full refund. The dropped runs are the part the docs don't
        describe.
      </p>
      <p>
        <strong>Real-model runs: not done.</strong> Every number uses the scripted model.
      </p>
      <p>
        <strong>What is mock.</strong> The store, its six orders and customers, the amounts and the payment service are
        made up. The payment service pays every request unless it has seen the idempotency key before. A real card
        processor would refuse a second full refund of the same charge; a payout or store credit API might not.
      </p>
      <p>
        <strong>Changed after seeing results.</strong> The kill point that kills a worker (K2, worker) was added
        once trial runs showed the API, not the worker, runs every step. After review, three more: the split runs where
        the API dies (K1, K2, K3, both arms, {cell('split', 'unguarded', 'K2')!.runs * 6} runs) were run again on{' '}
        {m.lastRunAt.slice(0, 10)} with the API's own log kept, the run's snapshot rows polled every 100 ms, and each
        payment tagged with the run that sent it; the counts matched the first round. One variant run raised{' '}
        <code>maxDeliveryAttempts</code> to 20. And this page was rewritten to separate what the docs already say from
        what they don't.
      </p>
      <p>
        <strong>Where it ran.</strong> Self-hosted open source only: Node 24 on the host, Postgres 16 and Redis 7 in
        Docker, on one Linux PC. Nothing ran on Mastra Platform, and this says nothing about it. No ClickHouse,
        Kubernetes, Google Cloud or Railway. Timings were lowered so runs recover in seconds (listed under the setup).
        Postgres or Redis restarts mid-run, a stretch goal, were not run. Docs quotes are from the{' '}
        <code>{findings.docsTag}</code> tag of the Mastra repo.
      </p>
      <p>
        <strong>Code.</strong> The agent, the harness, the payment mock, the raw logs and the analysis are in the repo:{' '}
        <a href={REPO}>github.com/PohTeyToe/refund-once</a>. Packages:{' '}
        {versions.packages.map((p) => `${p.name} ${p.version}`).join(', ')}, checked {versions.checkedOn}. GitHub
        Actions runs the tests, the bench type check and the page build on every push (<a href={`${REPO}/actions`}>CI</a>).
      </p>
    </div>
  );
}

function Calls() {
  const r = headline.replay;
  const a = headline.apiCrash;
  const v = results.variants[0];
  return (
    <ol className="calls">
      <li>
        <strong>No key on purpose.</strong> Every case ran once without the idempotency key the docs recommend, to put
        a number on skipping it: {r.unguarded.paidTwice} of {r.unguarded.runs} paid twice at K2, against{' '}
        {r.guarded.right} of {r.guarded.runs} refunded once with the key plus a ledger.
      </li>
      <li>
        <strong>Kill the API, not only the worker.</strong> Trial runs showed the API runs every agent step, so I added
        the API as a kill target. That is where the new failure was.
      </li>
      <li>
        <strong>Prove the state was gone, not stuck.</strong> The docs say an API crash leaves the run{' '}
        <code>running</code>. I reran all {a.withSnapshotPolling} API-crash runs polling Postgres every 100 ms: the rows
        were deleted within {a.rowsGoneAfterKillMsMax} ms in {a.rowsGoneBeforeApiReady} of {a.withSnapshotPolling}.
      </li>
      {v ? (
        <li>
          <strong>Find whose cap it is.</strong> I raised the pubsub's <code>maxDeliveryAttempts</code> to 20:{' '}
          {v.finished} of {v.runs} finished. The three-attempt cap is{' '}
          <a href="https://github.com/mastra-ai/mastra/blob/%40mastra/core%401.89.0/packages/core/src/workflows/evented/workflow-event-processor/index.ts#L311" target="_blank" rel="noreferrer">
            <code>WorkflowEventProcessor.MAX_DELIVERY_ATTEMPTS</code>
          </a>
          , in core.
        </li>
      ) : null}
      <li>
        <strong>No new issue.</strong> It shares the zero-delay retry with {issueLink('33137')}, which another user had
        already opened, so I added the crash case there with a repro.
      </li>
    </ol>
  );
}

export function App() {
  return (
    <>
      <header className="topbar">
        <span className="brand">
          <strong>Refund Once</strong> <span className="muted">a crash test for a Mastra agent, by Abdallah Safi</span>
        </span>
        <nav aria-label="Sections">
          <a href="#guards">What holds</a>
          <a href="#run">Run it</a>
          <a href="#live">Live agent</a>
          <a href="#scoreboard">All runs</a>
          <a href={REPO}>Code</a>
        </nav>
      </header>
      <main className="page">
        <Hero />

        <section id="guards">
          <h2>
            <span className="num">01</span>What stops the second refund, and what doesn't
          </h2>
          <Guards />
        </section>

        <section id="run">
          <h2>
            <span className="num">02</span>Run it yourself
          </h2>
          <p className="lede prose">
            Node 22.13 or later and Docker. No accounts, no keys, no model calls. The last line kills real processes and prints how many
            refunds each guard let through. It takes about a minute.
          </p>
          <pre className="run">
            <code>{RUN}</code>
          </pre>
          <p className="prose">
            The agent runs on Mastra, LangGraph and Temporal are in the <a href={`${REPO}#run-the-bench`}>README</a>.
          </p>
        </section>

        <section id="fixed">
          <h2>
            <span className="num">03</span>Mastra before and after the fix
          </h2>
          <Compare />
        </section>

        <section id="live">
          <h2>
            <span className="num">04</span>Send your own refund request
          </h2>
          <p className="lede prose">
            The same agent, deployed with Mastra's <code>VercelDeployer</code>. Your text goes to it as the customer's
            message and the steps light up as the stream comes back. No kills run there.
          </p>
          <LiveAgent />
        </section>

        <section id="calls">
          <h2>
            <span className="num">05</span>Calls I made
          </h2>
          <Calls />
        </section>

        <section id="scoreboard">
          <h2>
            <span className="num">06</span>Every run, dot by dot
          </h2>
          <p className="lede prose">
            Rows are kill points, columns are config by arm. Each dot is one run, in order. Counts come from the mock
            payment service's log and from Postgres, checked by code.
          </p>
          <Scoreboard />
        </section>

        <section id="status">
          <h2>
            <span className="num">07</span>What broke on 1.89.0, and what the docs say
          </h2>
          <Headline />
          <p className="lede prose">
            One line per case, with the docs' own words next to it. Issues were searched, open and closed, on{' '}
            {findings.issuesCheckedOn}. The crash case has been fixed since: <a href="#fixed">before and after</a>.
          </p>
          <StatusLines />
        </section>

        <section id="ship">
          <h2>
            <span className="num">08</span>What I'd ship
          </h2>
          <Ship />
        </section>

        <section id="timeline">
          <h2>
            <span className="num">09</span>The K2 logs on 1.89.0, side by side
          </h2>
          <p className="lede prose">
            One real run of each, from the logs. Times are from the customer's message. Pick which process dies.
          </p>
          <TimelineSection />
        </section>

        <section id="setup">
          <h2>
            <span className="num">10</span>The setup
          </h2>
          <Setup />
        </section>

        <section id="notes">
          <h2>
            <span className="num">11</span>Notes from building it
          </h2>
          <Notes />
        </section>

        <section id="method">
          <h2>
            <span className="num">12</span>Method and limits
          </h2>
          <Method />
        </section>

        <footer>
          Refund Once, by Abdallah Safi (<a href="https://github.com/PohTeyToe">github.com/PohTeyToe</a>). My own test
          of the open-source framework, self-hosted. Mastra didn't ask for it, it says nothing about Mastra Platform, and
          it is not affiliated with Mastra. Data files: data/ for 1.89.0, data/1.91.0/ for the rerun, data/frameworks/
          for the three frameworks and the guard cases.
        </footer>
      </main>
    </>
  );
}
