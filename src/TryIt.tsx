import { useState } from 'react';

// The same agent, deployed on its own with Mastra's VercelDeployer: scripted model, no key,
// in-memory storage, the mock payment service in process. Nothing here calls a real model.
// VITE_AGENT_URL points it at a local copy of the deploy build (bench/harness/serve-vercel-local.ts).
export const AGENT_URL: string = import.meta.env.VITE_AGENT_URL ?? 'https://refund-once-agent.vercel.app';
const ORDER = 'A-1045';

type Step = { kind: string; tool?: string; detail: string };

export function TryIt() {
  const [steps, setSteps] = useState<Step[]>([]);
  const [state, setState] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');

  async function run() {
    setSteps([]);
    setError('');
    setState('running');
    try {
      const res = await fetch(`${AGENT_URL}/api/agents/refundAgent/stream`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: `Hi, order ${ORDER} arrived damaged. Please refund it.` }] }),
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split('\n\n');
        buf = parts.pop() ?? '';
        for (const p of parts) {
          const line = p.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          let chunk: any;
          try {
            chunk = JSON.parse(line.slice(6));
          } catch {
            continue;
          }
          if (chunk.type === 'tool-call')
            setSteps((s) => [...s, { kind: 'call', tool: chunk.payload.toolName, detail: JSON.stringify(chunk.payload.args) }]);
          if (chunk.type === 'tool-result')
            setSteps((s) => [...s, { kind: 'result', tool: chunk.payload.toolName, detail: JSON.stringify(chunk.payload.result) }]);
          if (chunk.type === 'text-delta') setSteps((s) => [...s, { kind: 'text', detail: chunk.payload.text }]);
        }
      }
      setState('done');
    } catch (e) {
      setError(String((e as Error).message ?? e));
      setState('error');
    }
  }

  return (
    <div className="try">
      <p className="prose">
        The same agent, deployed with Mastra's <code>VercelDeployer</code>: scripted model, no key, in-memory storage,
        the mock payment service inside the function. No kills run there. Press the button to send a refund request for
        made-up order {ORDER} and watch <code>issue_refund</code> fire. Studio is deployed with it at{' '}
        <a href={AGENT_URL}>{AGENT_URL.replace('https://', '')}</a>.
      </p>
      <p>
        <button onClick={run} disabled={state === 'running'}>
          {state === 'running' ? 'Running…' : 'Send the refund request'}
        </button>
      </p>
      {steps.length > 0 && (
        <ol className="tl">
          {steps.map((s, i) => (
            <li key={i} className={s.tool === 'issue_refund' && s.kind === 'result' ? 'ok' : undefined}>
              <span className="ts">{s.kind}</span>
              <span className="what">
                {s.tool && <code>{s.tool} </code>}
                <span className="id">{s.detail}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      {state === 'error' && (
        <p className="red">
          The deployed agent did not answer ({error}). The numbers above don't depend on it. With curl:
        </p>
      )}
      <pre className="logblock">{`curl -N -X POST ${AGENT_URL}/api/agents/refundAgent/stream \\
  -H 'content-type: application/json' \\
  -d '{"messages":[{"role":"user","content":"Hi, order ${ORDER} arrived damaged. Please refund it."}]}'`}</pre>
    </div>
  );
}
