import { FRAMEWORKS, RUNS } from './model';

const n = (x: number) => x.toLocaleString('en-US');

export function Method() {
  return (
    <div className="method">
      <h1>How it was tested</h1>
      <p className="lead">{n(RUNS.length)} refunds. {n(RUNS.filter((r) => r.steps.some((s) => s.step === 'crash')).length)} were killed at a chosen moment and started again. Then the payment service says how often it paid.</p>
      <div className="two">
        <section className="card">
          <h2>Real</h2>
          <ul><li>The seven frameworks</li><li>The crashes and restarts</li><li>Every count and time</li></ul>
        </section>
        <section className="card">
          <h2>Made up</h2>
          <ul><li>The shop and the money</li><li>The payment service. Its IDs work like Stripe’s</li><li>The AI, a script that always asks again</li></ul>
        </section>
      </div>
      <details>
        <summary>What the numbers don’t say</summary>
        <ul>
          <li>These crashes were chosen. They don’t show how often it happens to you, and a real AI might not ask again.</li>
          <li>The times depend on settings, such as how long a framework waits before it takes over. They are not a race.</li>
          <li>The AI and the payment service took a quarter of a second to answer. When both answered instantly, one ID per request also paid twice after a plain crash: 8 of 20 times on LangGraph, 20 of 20 on the Vercel AI SDK.</li>
          <li>Stripe itself refuses a second full refund of the same charge. This payment service doesn’t, like a payout or store credit.</li>
          <li>CrewAI doesn’t hand its tools an ID for the request, so that protection wasn’t built or tested there. Its “old backup” runs repeat the plain crash.</li>
          <li>The money bars add up the same refunds for each protection, on the six frameworks that were tested with all three.</li>
          <li>On Temporal and the OpenAI Agents SDK, “old backup restored” is a reset of the run to before the refund.</li>
          <li>Temporal, DBOS and the Workflow SDK have their own answer to a customer who asks twice. It wasn’t tested, and neither were partial refunds.</li>
        </ul>
      </details>
      <details>
        <summary>Versions, December 2026</summary>
        <ul>{FRAMEWORKS.map((f) => <li key={f.id}>{f.full}</li>)}</ul>
      </details>
      <p className="links">
        <a href="https://github.com/PohTeyToe/refund-once">Code and raw recordings</a>
        <a href="https://github.com/PohTeyToe/refund-once/blob/main/findings/what-the-tool-call-key-misses.md">What each framework says about IDs</a>
        <a href="https://github.com/PohTeyToe/refund-once/blob/main/findings/split-api-crash-drops-run.md">The refunds Mastra 1.89.0 lost, since fixed</a>
      </p>
      <p className="small">Built by <a href="https://github.com/PohTeyToe">Abdallah Safi</a>. Not affiliated with any of the frameworks.</p>
    </div>
  );
}
