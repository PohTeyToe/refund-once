import { cell, findings, headline, results, versions } from './data';
import { Scoreboard } from './Scoreboard';
import { TimelineSection } from './Timeline';
import { TryIt } from './TryIt';
import { Setup } from './Setup';

const REPO = 'https://github.com/PohTeyToe/refund-once';

const issueLink = (n: string | null) =>
  n ? (
    <a href={findings.issues[n].url} target="_blank" rel="noreferrer">
      #{n}
    </a>
  ) : null;

function Headline() {
  const w = headline.splitWorkerDies;
  const s = headline.single;
  const a = headline.splitApiDies;
  return (
    <>
      <div className="headline">
        <div>
          <div className="h-label">Split workers. The worker dies at K2.</div>
          <div className="h-value red">
            {w.unguarded.paidTwice}/{w.unguarded.runs} paid twice
          </div>
          <div className="h-note">
            Guarded: <span className="green">{w.guarded.right}/{w.guarded.runs} refunded exactly once</span>
          </div>
        </div>
        <div>
          <div className="h-label">Single process dies at K2.</div>
          <div className="h-value red">
            {s.unguarded.paidTwice}/{s.unguarded.runs} paid twice
          </div>
          <div className="h-note">
            Guarded: <span className="green">{s.guarded.right}/{s.guarded.runs} refunded exactly once</span>
          </div>
        </div>
        <div>
          <div className="h-label">Split workers. The API dies at K2.</div>
          <div className="h-value red">
            {a.unguarded.refundedNotTold}/{a.unguarded.runs} paid, never told
          </div>
          <div className="h-note">
            Guarded: {a.guarded.refundedNotTold}/{a.guarded.runs} the same. The guard can't help when the run itself is gone.
          </div>
        </div>
      </div>
      <p className="headline-caption">
        K2 is the window after the payment service answered 200 and before the tool returned. Each number counts
        refunds in the mock payment service's log, checked by code. {results.meta.totalRuns} runs in all, on{' '}
        {results.meta.firstRunAt.slice(0, 10)}.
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
      {fewer} runs and {fewerOk} of those finished.
    </>
  );
}

function StatusLines() {
  const spanMax = Math.max(
    ...['K1', 'K2', 'K3'].map((p) => cell('split', 'unguarded', p)?.failedStepRequestSpanMsMax ?? 0),
  );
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
                <strong>{s.what.split('. ')[0]}.</strong> {s.what.split('. ').slice(1).join('. ')}
                {s.config === 'split' && s.point.startsWith('K1') ? (
                  <> The failed step requests in each run fell within {spanMax} ms at most.</>
                ) : null}
                {s.point === 'K4' ? <K4Counts /> : null}
              </div>
              <div className="where">
                Where: <code>{s.where}</code>. {s.issue ? <>Issue {issueLink(s.issue)} ({findings.issues[s.issue].state}). </> : null}
                {s.relation.replace(/\.?$/, '.')} Evidence:{' '}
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

function Ship() {
  const gw = cell('split', 'guarded', 'K2W')!;
  const gs = cell('single', 'guarded', 'K2')!;
  const guardedAll = results.cells.filter((c) => c.arm === 'guarded' && c.point !== 'K0');
  const count = (k: 'reuse' | 'reconciled' | 'unknown') => guardedAll.reduce((n, c) => n + c.guard[k], 0);
  const sameId = results.cells.reduce((n, c) => n + c.sameToolCallIdOnReplay, 0);
  const ranTwice = results.cells.reduce((n, c) => n + c.refundToolRanTwice, 0);
  const evidence = (e: string | null) => {
    if (e === 'reuse') return <>Used in {count('reuse')} guarded runs (split K2, worker dies: {gw.guard.reuse} of {gw.runs}).</>;
    if (e === 'reconciled') return <>Used in {count('reconciled')} guarded runs (single K2: {gs.guard.reconciled} of {gs.runs}).</>;
    if (e === 'unknown') return <>Never triggered ({count('unknown')} runs): the mock payment service never went down.</>;
    return <>Not exercised separately: lookup_order re-ran freely whenever a step replayed.</>;
  };
  return (
    <>
      <p className="prose">
        The guard is userland: a ledger row in Postgres keyed by order id and tool call id, written before the payment
        call, plus an idempotency key the mock payment service honours the way Stripe does. Here is how it maps onto
        the policy proposed in {issueLink('25780')}, and what the runs say about each branch.
      </p>
      <table className="policy">
        <thead>
          <tr>
            <th>#25780 proposes</th>
            <th>The guard in this bench</th>
            <th>What the runs say</th>
            <th>In the framework</th>
          </tr>
        </thead>
        <tbody>
          {findings.ship.map((r: any) => (
            <tr key={r.policy}>
              <td>
                <strong>{r.policy}</strong>
              </td>
              <td>{r.guard}</td>
              <td>{evidence(r.evidence)}</td>
              <td>{r.framework}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="prose" style={{ marginTop: 22 }}>
        The fact that makes a framework version workable: issue_refund started more than once in {ranTwice} runs, and
        in {sameId} of them every start carried the same tool call id. Mastra saves the model's response before it
        runs the tool, so the id survives both a process restart and a worker reclaim. A key built from it would not
        catch a re-run model step or a subagent's inner calls, which get new ids (the docs say so for subagents).
      </p>
      <p className="prose">
        The cost is real: an "outcome unknown" refund needs the model or a person to settle it. And no guard in the
        tool fixes the split-config API crash, because there the run is dropped before anyone can tell the customer.
        That one needs a retry backoff longer than a restart, which is {issueLink('33137')}'s fix taken one step
        further.
      </p>
    </>
  );
}

function Notes() {
  return (
    <ol className="notes">
      {findings.notes.map((n: any) => (
        <li key={n.title}>
          <strong>{n.title}.</strong> {n.body}{' '}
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
  return (
    <div className="prose">
      <p>
        <strong>Counts.</strong> 20 runs per kill point, per arm, per config, plus 3 runs with no kill per stack as a
        baseline. {m.totalRuns} runs in all between {m.firstRunAt.slice(11, 16)} and {m.lastRunAt.slice(11, 16)} UTC on{' '}
        {m.firstRunAt.slice(0, 10)}. Each run gets {m.deadlineSec} s to finish, then {m.settleSec.split} s more (
        {m.settleSec.single} s single) so a late duplicate still lands in its own run. Runs in a stack go one at a time;
        16 stacks ran side by side, each with its own Postgres and Redis, on one 16-core PC that peaked near a load
        average of 22. Recovery times are loose for that reason; the counts don't depend on them.
      </p>
      <p>
        <strong>Checks, by code.</strong> Finished means the agent saved its final message to Postgres within the
        deadline. Refunds are counted from the mock payment service's log. Recovery time is from the kill to the final
        message. Right means finished, refunded once and replied once.
      </p>
      <p>
        <strong>The model is scripted</strong> with <code>MockLanguageModelV2</code>, the pattern Mastra's own agent
        tests use: look up the order, issue the refund, reply. It decides from the prompt alone and makes a fresh random
        tool call id per response, like a real provider. Every failure here is the platform's, not the model's.
      </p>
      <p>
        <strong>Real-model runs: not done.</strong> The plan was about ten runs through Mastra's model router with
        Gemini. The only model key available to me answered every call with HTTP 402 (prepaid credits used up) on{' '}
        {m.firstRunAt.slice(0, 10)}, and I didn't open a new paid account for this. So the agent is only shown with the
        scripted model.
      </p>
      <p>
        <strong>What is mock.</strong> The store, its six orders and customers, the amounts and the payment service are
        made up. The payment service pays every request unless it has seen the idempotency key before. A real card
        processor would refuse a second full refund of the same charge; a payout or store credit API might not.
      </p>
      <p>
        <strong>Where it ran.</strong> Self-hosted open source only: Node 24 on the host, Postgres 16 and Redis 7 in
        Docker, on one Linux PC. Nothing ran on Mastra Platform, and this says nothing about it. No ClickHouse, Kubernetes, Google Cloud
        or Railway. Timings were lowered so runs recover in seconds (listed under the setup). Postgres or Redis
        restarts mid-run, a stretch goal, were not run.
      </p>
      <p>
        <strong>Code.</strong> The agent, the harness, the payment mock, the raw logs and the analysis are in the repo:{' '}
        <a href="https://github.com/PohTeyToe/refund-once">github.com/PohTeyToe/refund-once</a>. Packages:{' '}
        {versions.packages.map((p) => `${p.name} ${p.version}`).join(', ')}, checked {versions.checkedOn}.
      </p>
    </div>
  );
}

export function App() {
  return (
    <main className="page">
      <header>
        <h1>Refund Once</h1>
        <p className="subtitle">A crash test for a Mastra agent's side effects</p>
        <p className="byline">
          Built by Abdallah Safi, <a href="https://github.com/PohTeyToe">github.com/PohTeyToe</a>. Built on Mastra, the
          open-source framework, self-hosted.
        </p>
      </header>

      <div className="prose">
        <p>
          Mastra Workers went into beta on December 11, and the docs say delivery is at least once, so tools with side
          effects should be idempotent. An open issue ({issueLink('25780')}) asks the question under that: when a
          process dies in the middle of a tool call, should the tool run again? I wanted a number for it. So I built a
          small refund agent with Mastra, ran it on Postgres and Redis Streams with split workers, killed a process at
          set points in every run, and counted refunds. Then I added a guard and ran it all again.
        </p>
        <p>
          Start with the scoreboard, then open the K2 timeline, where a process dies after the payment went through but
          before the result was saved. The store, orders and payment service are made up, and the model is scripted so
          every failure is the platform's, not the model's. This is my own test of the open-source framework,
          self-hosted. Mastra didn't ask for it, and it says nothing about Mastra Platform.
        </p>
      </div>

      <Headline />

      <dl className="facts">
        <dt>Real</dt>
        <dd>Mastra 1.89.0 packages, Postgres, Redis Streams, the processes and the kills, every log line and count.</dd>
        <dt>Mock</dt>
        <dd>The store, orders, customers, amounts and payment service. The model is scripted.</dd>
        <dt>Not claimed</dt>
        <dd>
          Anything about Mastra Platform, managed workers, production traffic, or other frameworks. No real model ran in
          these numbers.
        </dd>
      </dl>
      <nav className="jump" aria-label="Sections">
        <a href="#scoreboard">Scoreboard</a>
        <a href="#timeline">K2 timeline</a>
        <a href="#status">Status lines</a>
        <a href="#ship">What I'd ship</a>
        <a href="#try">Call the deployed agent</a>
        <a href="#method">Method and limits</a>
      </nav>

      <section id="setup">
        <h2>
          <span className="num">01</span>The setup
        </h2>
        <Setup />
      </section>

      <section id="scoreboard">
        <h2>
          <span className="num">02</span>The scoreboard
        </h2>
        <p className="lede prose">
          Rows are kill points, columns are config by arm. Each dot is one run, in order.
        </p>
        <Scoreboard />
      </section>

      <section id="timeline">
        <h2>
          <span className="num">03</span>The K2 timeline
        </h2>
        <p className="lede prose">
          One real run of each, from the logs. Times are from the customer's message. Pick which process dies.
        </p>
        <TimelineSection />
      </section>

      <section id="status">
        <h2>
          <span className="num">04</span>Status lines
        </h2>
        <p className="lede prose">
          One line per failure class. Each was searched against open and closed issues on {findings.issuesCheckedOn}{' '}
          before calling it new. Nothing was filed upstream.
        </p>
        <StatusLines />
      </section>

      <section id="ship">
        <h2>
          <span className="num">05</span>What I'd ship
        </h2>
        <Ship />
      </section>

      <section id="try">
        <h2>
          <span className="num">06</span>Call the deployed agent
        </h2>
        <TryIt />
      </section>

      <section id="notes">
        <h2>
          <span className="num">07</span>Notes from building it
        </h2>
        <Notes />
      </section>

      <section id="method">
        <h2>
          <span className="num">08</span>Method and limits
        </h2>
        <Method />
      </section>

      <footer>
        Refund Once, by Abdallah Safi (<a href="https://github.com/PohTeyToe">github.com/PohTeyToe</a>). Not affiliated
        with Mastra. Data files: results.json, headline.json, timelines.json, findings.json.
      </footer>
    </main>
  );
}
