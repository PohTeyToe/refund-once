import type { ReactNode } from 'react';

const line = (d: ReactNode) => () => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const solid = (d: string) => () => <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true"><path d={d} /></svg>;

export const Asks = line(<path d="M4 5h16v11H11l-5 4v-4H4z" />);
export const Tells = line(<><path d="M4 5h16v11H11l-5 4v-4H4z" /><path d="m9 10.5 2.2 2.2 4.3-4.2" /></>);
export const Bill = line(<><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.6" /></>);
export const Restarts = line(<><path d="M20 12a8 8 0 1 1-2.5-5.8" /><path d="M20 3v4.5h-4.5" /></>);
export const OldSave = line(<><path d="M4 12a8 8 0 1 0 2.5-5.8" /><path d="M4 3v4.5h4.5M12 8v4.5l3 1.5" /></>);
export const Bolt = solid('M13.5 2 5 13.5h5.5L9.5 22 19 10h-6z');
export const Replay = line(<><path d="M4 12a8 8 0 1 0 2.5-5.8" /><path d="M4 3v4.5h4.5" /></>);
export const Bank = line(<path d="M4 9.500 12 4l8 5.500zM6 10v7M10 10v7M14 10v7M18 10v7M4 20h16" />);
