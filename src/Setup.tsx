import { byRelease, versions } from './data';

const rerun = byRelease['1.91.0'];

export function Setup() {
  return (
    <>
      <p className="lede prose">
        Two configs from the Mastra docs. <strong>Single process:</strong> one Node process, default engine,{' '}
        <code>PostgresStore</code>, and <code>recovery.durableAgents: 'auto'</code> so a restart re-drives the run.{' '}
        <strong>Split workers</strong>, drawn below: the API with <code>MASTRA_WORKERS=false</code>, two workers with{' '}
        <code>MASTRA_WORKERS=orchestration</code> and <code>MASTRA_STEP_EXECUTION_URL</code>, as in the docs' Docker
        Compose example, evented engine, the same <code>PostgresStore</code> and the same{' '}
        <code>recovery.durableAgents: 'auto'</code>. A harness restarts any killed process after 300 ms, like a restart
        policy would.
      </p>

      <div className="flow" aria-label="Split config diagram">
        <div className="node wide">
          <div className="n-title">Customer message</div>
          <div className="n-sub">harness, POST /api/agents/refundAgent/stream</div>
        </div>
        <div className="arrow">↓</div>
        <div className="node wide api">
          <div className="n-title">API process</div>
          <div className="n-sub">MASTRA_WORKERS=false. Runs every agent step: the model call and the tools.</div>
          <ol className="path">
            <li>model asks for issue_refund</li>
            <li>
              <span className="k">K1</span>issue_refund starts
            </li>
            <li>payment service answers 200</li>
            <li>
              <span className="k">K2</span>tool returns, result saved
            </li>
            <li>
              <span className="k">K3</span>model asks for reply
            </li>
            <li>reply sent, final message</li>
          </ol>
        </div>
        <div className="arrow">
          ↑ <span className="mono small">POST /api/workflows/:id/runs/:runId/steps/execute</span>{' '}
          <span className="k">K4</span>
          <span className="small">503 for 150 ms</span>
        </div>
        <div className="row2">
          <div className="node">
            <div className="n-title">Worker 1</div>
            <div className="n-sub">MASTRA_WORKERS=orchestration</div>
          </div>
          <div className="node">
            <div className="n-title">Worker 2</div>
            <div className="n-sub">MASTRA_WORKERS=orchestration</div>
          </div>
        </div>
        <div className="arrow small">
          <span className="k">K2, worker</span> the worker that sent the step dies while the API is in the K2 window
        </div>
        <div className="row3">
          <div className="node">
            <div className="n-title">Redis Streams</div>
            <div className="n-sub">RedisStreamsPubSub, RedisServerCache</div>
          </div>
          <div className="node">
            <div className="n-title">Postgres</div>
            <div className="n-sub">PostgresStore, memory, the guard's ledger</div>
          </div>
          <div className="node mock">
            <div className="n-title">Mock payment service</div>
            <div className="n-sub">made up, logs every call</div>
          </div>
        </div>
      </div>

      <h3>Versions and timings</h3>
      <div className="versions">
        {versions.packages.map((p) => (
          <span key={p.name}>
            {p.name} {p.version}
          </span>
        ))}
        <br />
        <span>Rerun of {rerun.date}:</span>{' '}
        {Object.entries(rerun.results.meta.packages as Record<string, string>).map(([name, version]) => (
          <span key={name}>
            {name} {version}
          </span>
        ))}
        <br />
        {versions.runtime.map((p) => (
          <span key={p.name}>
            {p.name} {p.version}
          </span>
        ))}
        <br />
        {versions.timings.map((t) => (
          <span key={t.name}>
            {t.name}={String(t.value)} (default {String(t.default)})
          </span>
        ))}
      </div>
    </>
  );
}
