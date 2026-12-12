import { cell, findings, fmtSec, headline, results, versions } from './data';
import { Scoreboard } from './Scoreboard';
import { TimelineSection } from './Timeline';
import { TryIt } from './TryIt';
import { Setup } from './Setup';

const REPO = 'https://github.com/PohTeyToe/refund-once';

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
          <div className="h-note">Already reported: open issue {issueLink('33137')}. The same three attempts with no delay between them.</div>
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
        payment service's log and from Postgres, checked by code. {results.meta.totalRuns} runs in all on{' '}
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

const KIND: Record<string, string> = {
  new: 'Not what the docs describe',
  known: 'Known issue',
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
                Where: <code>{s.where}</code>. {s.issue ? <>Issue {issueLink(s.issue)} ({findings.issues[s.issue].state}). </> : null}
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
  const a = headline.apiCrash;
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
        The guard starts from Mastra's own advice. The durable agents page has a refund tool that sends the tool call
        id to Stripe as the idempotency key (
        <a href={findings.docs.idempotencyKey.url} target="_blank" rel="noreferrer">
          Use the tool call ID as an idempotency key
        </a>
        ). This bench does the same with the mock payment service and adds a ledger row in Postgres, keyed by order id
        and tool call id, written before the payment call. The first row is the docs' advice and the second is close to
        it. The last two are policies {issueLink('25780')} proposes and the docs don't cover yet; the bench builds them
        in userland, and the runs exercise one of them.
      </p>
      <table className="policy">
        <thead>
          <tr>
            <th>Policy</th>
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
        No guard inside the tool fixes the split-setup API crash, because the run is gone before anyone can tell the
        customer. The backoff proposed in {issueLink('33137')} (1 s, 2 s, 4 s) would have covered every restart here:
        the slowest answered again {fmtSec(a.apiReadyAfterKillMsMax / 1000)} after the kill. A restart slower than
        the whole backoff would still lose the run. What would cover both: when a step fails because the API can't be
        reached, leave the run <code>running</code> instead of failing it, so <code>recovery.durableAgents: 'auto'</code>{' '}
        re-drives it on the next boot. That is what the Workers page's known limitations section already describes.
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
  return (
    <div className="prose">
      <p>
        <strong>Counts.</strong> 20 runs per kill point, per arm, per config. Each config and arm also got 3 runs with
        no kill as a baseline, 12 in all. {m.totalRuns} runs between {m.firstRunAt.slice(11, 16)} and{' '}
        {m.lastRunAt.slice(11, 16)} UTC on {m.firstRunAt.slice(0, 10)}. Each run gets {m.deadlineSec} s to finish, then{' '}
        {m.settleSec.split} s more ({m.settleSec.single} s single) so a late duplicate still lands in its own run. Runs in
        a stack go one at a time; stacks ran side by side, each with its own Postgres and Redis, on one 16-core PC whose
        load average sat between about 19 and 28. Recovery times are loose for that reason; the counts don't depend on
        them.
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
          Mastra's durable agent docs are plain about recovery: <q>{findings.docs.replaySnapshot.quote}</q> They also
          give the fix, a refund tool that sends the tool call id to Stripe as the idempotency key. I wanted two things:
          a number for what skipping that advice costs, and a check of the split worker setup, where the docs say a
          failed step is delivered again and <code>recovery.durableAgents: 'auto'</code> re-drives an orphaned run. So I
          built a small refund agent with Mastra, ran it on Postgres and Redis Streams, killed a process at set points in
          every run, and counted refunds. Each case ran twice: once with no idempotency key, on purpose, and once with
          the documented key plus a ledger.
        </p>
        <p>
          The replay numbers are what the docs predict. What they don't predict is the API crash in the split setup: the
          run failed and its state was deleted before the API came back, so <code>'auto'</code> had nothing to recover.
          That is the result worth reading first. The store, orders and payment service are made up, and the model is
          scripted. This is my own test of the open-source framework, self-hosted. Mastra didn't ask for it, and it says
          nothing about Mastra Platform.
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
        <a href="#status">What broke</a>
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
          <span className="num">04</span>What broke, and what the docs say
        </h2>
        <p className="lede prose">
          One line per case, with the docs' own words next to it. Issues were searched, open and closed, on{' '}
          {findings.issuesCheckedOn}. Nothing was filed upstream.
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
