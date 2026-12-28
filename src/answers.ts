// What the page says about the seven: always the measured results for that question and that accident, never what
// the drawing happens to do. No DOM, so the tests can read every sentence.
import type { Accident, Ending, Robot } from './page-data.ts';

/** What a robot asks itself before it pays, in the order of the buttons, and the guard in data/ it stands for. */
export const ASKS = ['unguarded', 'key', 'order'] as const;
export type Ask = (typeof ASKS)[number];

const NUMBERS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];
/** "the Vercel AI SDK", but "LangGraph". */
export const called = (name: string) => (name.includes('SDK') ? `the ${name}` : name);
/** "Pydantic AI", not "Pydantic AI with DBOS". */
export const short = (name: string) => name.split(/ (?:with|on) /)[0];

export const ending = (robot: Robot, ask: Ask, accident: Accident): Ending | null => robot.arms[ask]?.[accident] ?? null;

/** The sentence in three pieces, the middle one being how it ended. */
export function answer(robots: Robot[], ask: Ask, accident: Accident): [string, string, string] {
  const able = robots.filter((r) => ending(r, ask, accident)), lacks = robots.filter((r) => !able.includes(r));
  const how = (r: Robot) => {
    const [twice, once, runs] = ending(r, ask, accident)!;
    return twice === runs ? ['paid twice', ` in ${twice} of ${runs} tests`] : once === runs ? ['paid once', ` in ${once} of ${runs} tests`] : ['paid twice', ` in ${twice} of ${runs} tests`];
  };
  // Those that ended like most of them first, then whoever didn't.
  const same = (r: Robot) => able.filter((o) => how(o).join() === how(r).join()).length;
  const most = [...able].sort((a, b) => same(b) - same(a))[0], [ended, counted] = how(most), n = same(most);
  const lead = accident === 'K2' ? 'Unplugged right after paying, ' : ask === 'key' ? 'The same toy again is a new job, so ' : 'Handed the same toy again, ';
  return [
    `${lead}${n === robots.length ? 'all ' : ''}${NUMBERS[n]} `,
    ended,
    `${counted} each.` +
      able.filter((r) => how(r).join() !== how(most).join()).map((r) => ` ${short(r.name)} ${how(r).join('')}.`).join('') +
      lacks.map((r) => ` ${short(r.name)} can’t ask that.`).join(''),
  ];
}
