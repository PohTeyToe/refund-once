import { byRelease, cell, findings, type Cell } from './data';

// The same kills on both releases, one line per case. "No key" on 1.89.0 stands for both arms
// there: the lost runs were lost with the key too.
const ROWS = [
  { config: 'split', point: 'K2', what: 'Split workers. The API dies right after the payment.' },
  { config: 'split', point: 'K1', what: 'Split workers. The API dies as the refund tool starts.' },
  { config: 'split', point: 'K3', what: 'Split workers. The API dies before the reply.' },
  { config: 'split', point: 'KM', what: "Split workers. The API dies before the model's answer is saved." },
  { config: 'split', point: 'K4', what: 'Split workers. The API answers 503 for 150 ms.' },
  { config: 'split', point: 'K2W', what: 'Split workers. A worker dies right after the payment.' },
  { config: 'single', point: 'K2', what: 'One process. It dies right after the payment.' },
] as const;

function Ending({ c }: { c: Cell | undefined }) {
  if (!c) return <span className="na">Not run</span>;
  const lost = c.runs - c.finished;
  if (lost > 0)
    return (
      <>
        <b className="red">
          {lost}/{c.runs}
        </b>{' '}
        lost{c.refundedNotTold ? `, ${c.refundedNotTold} after the refund` : ''}
      </>
    );
  if (c.paidTwice > 0)
    return (
      <>
        <b className="red">
          {c.paidTwice}/{c.runs}
        </b>{' '}
        refunded twice
      </>
    );
  return (
    <>
      <b className="green">
        {c.right}/{c.runs}
      </b>{' '}
      refunded once
    </>
  );
}

const Ext = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
);

function Upstream() {
  const { reported, fixes } = findings.upstream;
  const issue = findings.issues['33137'];
  return (
    <>
      Another user opened <Ext href={issue.url}>#33137</Ext> on {issue.opened} for a short API outage. I{' '}
      <Ext href={reported.url}>added the crash case there</Ext> on {reported.on}, when a fix was already in review. Mastra closed the
      issue the same day: <Ext href={fixes[0].url}>#{fixes[0].pr}</Ext> {fixes[0].what}, and <Ext href={fixes[1].url}>#{fixes[1].pr}</Ext>{' '}
      {fixes[1].what}. Both shipped in {findings.upstream.shippedIn}.
    </>
  );
}

export function Compare() {
  const now = byRelease['1.91.0'];
  const old = byRelease['1.89.0'];
  const all = (point: string) => now.results.cells.filter((c) => c.point === point);
  const sum = (cs: Cell[], f: (c: Cell) => number) => cs.reduce((n, c) => n + f(c), 0);
  const [km, k1] = [all('KM'), all('K1')];
  const asked = sum(km, (c) => c.askedAgainWithNewId ?? 0);
  const cols = [
    { label: '1.89.0, no key', release: '1.89.0', arm: 'unguarded' },
    { label: '1.91.0, no key', release: '1.91.0', arm: 'unguarded' },
    { label: '1.91.0, key + ledger', release: '1.91.0', arm: 'guarded' },
  ] as const;
  return (
    <>
      <p className="lede prose">
        <Upstream />
      </p>
      <p className="prose">
        I ran the same kills again on @mastra/core 1.91.0 with redis-streams {now.results.meta.packages['@mastra/redis-streams']}, 20 runs per
        case ({old.date} against {now.date}).
      </p>
      <table className="board compare">
        <thead>
          <tr>
            <th>What fails</th>
            {cols.map((c) => (
              <th key={c.label} className="cfg">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.config + r.point}>
              <th scope="row">
                <span className="kpill">{r.point === 'K2W' ? 'K2, worker' : r.point}</span>
                <span className="kdesc">{r.what}</span>
              </th>
              {cols.map((c) => (
                <td key={c.label}>
                  <span className="cell-label">{c.label}</span>
                  <span>
                    <Ending c={cell(r.config, c.arm, r.point, c.release)} />
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="prose">
        <strong>The fix makes the guard matter more.</strong> A lost run couldn't pay again. A run that comes back repeats any tool whose
        result wasn't saved, which is what the docs say it will do. In these seven cases the key plus ledger held;{' '}
        <a href="#guards">in others it doesn't</a>. The three 1.89.0 cases where the API dies were lost with the key too.
      </p>
      <p className="prose">
        <strong>What if the kill lands before the model's answer is saved?</strong> That's KM, added for this rerun. No tool has run, so
        nothing is paid. The model is asked again and gives the refund a new tool call id ({asked} of {sum(km, (c) => c.runs)} runs), and{' '}
        {sum(km, (c) => c.right)} of {sum(km, (c) => c.runs)} refunded once. A new id means a new key, but nothing was ever sent under the
        old one: Mastra saves the answer before it runs a tool, and at K1, the first moment the tool runs, the replay kept its id in{' '}
        {sum(k1, (c) => c.sameToolCallIdOnReplay)} of {sum(k1, (c) => c.runs)} runs. That holds as long as the run restarts from its latest saved state; <a href="#guards">from an older one</a> it paid twice. A real model could also answer differently the second
        time. The scripted one can't.
      </p>
    </>
  );
}
