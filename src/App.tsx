import { useEffect, useState } from 'react';
import { Fix } from './Fix';
import { Method } from './Method';
import { Results } from './Results';
import { Runs } from './Runs';

const VIEWS = [
  { hash: '#/', name: 'Results', title: 'Refund Once: will your AI agent refund a customer twice?', view: Results },
  { hash: '#/runs', name: 'All runs', title: 'All runs · Refund Once', view: Runs },
  { hash: '#/fix', name: 'The fix', title: 'The fix · Refund Once', view: Fix },
  { hash: '#/method', name: 'How it was tested', title: 'How it was tested · Refund Once', view: Method },
];
const current = () => VIEWS.find((v) => v.hash === window.location.hash.split('?')[0]) ?? VIEWS[0];

export function App() {
  const [at, setAt] = useState(current), [visit, setVisit] = useState(0);
  useEffect(() => {
    // A new visit starts the view again, so it reads its part of the address.
    const go = () => { setAt(current()); setVisit((v) => v + 1); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, []);
  useEffect(() => { document.title = at.title; }, [at]);
  return (
    <>
      <header className="top">
        <a className="brand" href="#/">Refund Once</a>
        <nav aria-label="Pages">
          {VIEWS.map((v) => <a key={v.hash} href={v.hash} aria-current={v === at ? 'page' : undefined}>{v.name}</a>)}
        </nav>
        <a className="code" href="https://github.com/PohTeyToe/refund-once">Code on GitHub</a>
      </header>
      <main><at.view key={visit} /></main>
    </>
  );
}
