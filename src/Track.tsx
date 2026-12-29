import { STEPS, type StepId, type StepState } from './replay';

export type Receipt = { label: string; bad: boolean };
export type Socket = { id: string; at: number; label: string; active: boolean; disabled: boolean };

const Bolt = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <path d="M9.2 1 3.5 9h3.6L6 15l6.5-8.6H8.7L9.2 1Z" fill="currentColor" />
  </svg>
);

/** The agent's six steps in a row. Kill sockets sit on the borders between steps. */
export function Track({
  steps,
  receipts,
  sockets = [],
  onSocket,
  blip = null,
  killFired = false,
  guard = null,
}: {
  steps: Record<StepId, StepState>;
  receipts: Receipt[];
  sockets?: Socket[];
  onSocket?: (id: string) => void;
  blip?: { at: number; on: boolean } | null;
  killFired?: boolean;
  guard?: 'reuse' | 'reconciled' | null;
}) {
  const lastOn = STEPS.reduce((n, s, i) => (steps[s.id] !== 'idle' ? i : n), -1);
  return (
    <div className="track">
      <div className="rail" aria-hidden="true">
        <div className="rail-fill" style={{ transform: `scaleX(${Math.max(lastOn, 0) / (STEPS.length - 1)})` }} />
      </div>
      <ol className="steps">
        {STEPS.map((s) => (
          <li key={s.id} className={`step ${steps[s.id]}`}>
            <span className="pin" aria-hidden="true">
              {steps[s.id] === 'again' ? '×2' : null}
            </span>
            <span className="step-label">{s.label}</span>
            <span className="visually-hidden">: {steps[s.id] === 'idle' ? 'not reached' : steps[s.id] === 'again' ? 'ran again' : steps[s.id] === 'bad' ? 'failed' : 'done'}</span>
            {s.id === 'paid' && receipts.length > 0 && (
              <span className="receipts">
                {receipts.map((r, i) => (
                  <span key={i} className={`receipt${r.bad ? ' bad' : ''}`}>
                    {r.label}
                  </span>
                ))}
              </span>
            )}
            {s.id === 'returned' && guard && <span className="receipts"><span className="receipt ok">ledger</span></span>}
          </li>
        ))}
      </ol>
      {sockets.map((k) => (
        <button
          key={k.id}
          className={`socket${k.active ? ' active' : ''}${k.active && killFired ? ' fired' : ''}`}
          style={{ left: `${(k.at / STEPS.length) * 100}%` }}
          aria-pressed={k.active}
          aria-label={`${k.id}: ${k.label}`}
          title={k.label}
          disabled={k.disabled}
          onClick={() => onSocket?.(k.id)}
        >
          <Bolt />
          <span>{k.id}</span>
        </button>
      ))}
      {blip && (
        <span className={`socket blip${blip.on ? ' fired' : ''}`} style={{ left: `${(blip.at / STEPS.length) * 100}%` }} aria-hidden="true">
          <span>503</span>
        </span>
      )}
    </div>
  );
}
