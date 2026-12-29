import { FRAMEWORKS, RUNS } from './model';

export function Method() {
  return (
    <div className="method">
      <h1>How it was tested</h1>
      <p className="lead">A small agent looks up an order, refunds it and tells the customer. Its process is killed at a chosen moment, started again, and the payment service’s own records say how often it paid. {RUNS.length.toLocaleString('en-US')} runs on December 27 and 28, 2026.</p>
      <div className="two">
        <section>
          <h2>Real</h2>
          <ul>
            <li>The seven frameworks, set up the way their own docs say, with some waiting times shortened</li>
            <li>The crashes: the process is killed, not asked to stop</li>
            <li>The databases, the restarts, and every time and count shown</li>
          </ul>
        </section>
        <section>
          <h2>Made up</h2>
          <ul>
            <li>The shop, the customers, the orders and the money</li>
            <li>The payment service, which follows Stripe’s rules for keys</li>
            <li>The AI. It is a script that always asks for the refund again. A real one might not</li>
          </ul>
        </section>
      </div>
      <h2>Good to know</h2>
      <ul>
        <li>These are chosen accidents, not how often they happen. “20 of 20” means it happens every time the crash hits that moment.</li>
        <li>Recovery times depend on settings such as how long a framework waits before it takes over a dead worker. Don’t read them as a race.</li>
        <li>CrewAI doesn’t give its tools the ID of the AI’s request, so the request key wasn’t built there. Its saves are always from before the request, so its “old save” runs repeat the plain crash. The tables on GitHub leave those 20 out.</li>
        <li>The AI and the payment service each took a quarter of a second to answer.</li>
        <li>Partial refunds weren’t tested.</li>
      </ul>
      <h2>Versions</h2>
      <ul className="versions">{FRAMEWORKS.map((f) => <li key={f.id}>{f.full}</li>)}</ul>
      <p className="links">
        <a href="https://github.com/PohTeyToe/refund-once">Code, raw recordings and how to run it</a>
        <a href="https://github.com/PohTeyToe/refund-once/blob/main/findings/what-the-tool-call-key-misses.md">What each framework says about keys</a>
        <a href="https://github.com/PohTeyToe/refund-once/blob/main/findings/split-api-crash-drops-run.md">The lost refunds on Mastra 1.89.0, since fixed</a>
      </p>
      <p className="small">Built by <a href="https://github.com/PohTeyToe">Abdallah Safi</a>. Not affiliated with any of the frameworks.</p>
    </div>
  );
}
