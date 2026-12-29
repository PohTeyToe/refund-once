import { FRAMEWORKS, RUNS } from './model';

export function Method() {
  return (
    <div className="method">
      <h1>How it was tested</h1>
      <p className="lead">{RUNS.length.toLocaleString('en-US')} refunds, each killed at a chosen moment and started again. Then the payment service says how often it paid.</p>
      <div className="two">
        <section className="card">
          <h2>Real</h2>
          <ul><li>The seven frameworks</li><li>The crashes and restarts</li><li>Every count and time</li></ul>
        </section>
        <section className="card">
          <h2>Made up</h2>
          <ul><li>The shop and the money</li><li>The payment service, with Stripe’s rules for IDs</li><li>The AI, a script that always asks again</li></ul>
        </section>
      </div>
      <details>
        <summary>What the numbers don’t say</summary>
        <ul>
          <li>These crashes were chosen. They don’t show how often it happens to you, and a real AI might not ask again.</li>
          <li>The times depend on settings, such as how long a framework waits before it takes over. They are not a race.</li>
          <li>The AI and the payment service took a quarter of a second to answer. When both answered instantly, one ID per request also paid twice after a plain crash: 8 of 20 times on LangGraph, 20 of 20 on the Vercel AI SDK.</li>
          <li>CrewAI doesn’t give its tools an ID for the request, so that protection can’t be built there. Its saves are always from before the request, so its “old backup” runs repeat the plain crash.</li>
          <li>Partial refunds weren’t tested.</li>
        </ul>
      </details>
      <details>
        <summary>Versions, December 27 and 28, 2026</summary>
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
