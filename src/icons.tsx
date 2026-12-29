import type { ReactNode } from 'react';

const line = (d: ReactNode) => () => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const solid = (d: string) => () => <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true"><path d={d} /></svg>;

export const Asks = line(<path d="M4 5h16v11H11l-5 4v-4H4z" />);
export const Tells = line(<><path d="M4 5h16v11H11l-5 4v-4H4z" /><path d="m9 10.5 2.2 2.2 4.3-4.2" /></>);
export const Decides = line(<><rect x="5" y="8" width="14" height="11" rx="2" /><path d="M12 8V4M9.5 12.5v2M14.5 12.5v2M2 12v3M22 12v3" /></>);
export const Bill = line(<><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.6" /></>);
export const Saves = line(<><path d="M5 4h11l3 3v13H5z" /><path d="M9 4v5h6V4M9 20v-6h6v6" /></>);
export const Restarts = line(<><path d="M20 12a8 8 0 1 1-2.5-5.8" /><path d="M20 3v4.5h-4.5" /></>);
export const OldSave = line(<><path d="M4 12a8 8 0 1 0 2.5-5.8" /><path d="M4 3v4.5h4.5M12 8v4.5l3 1.5" /></>);
export const Bolt = solid('M13.5 2 5 13.5h5.5L9.5 22 19 10h-6z');
export const Pause = solid('M7 5h3.500v14H7zM13.500 5H17v14h-3.500z');
export const Play = solid('M8 5v14l11-7z');
