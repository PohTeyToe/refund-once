// What the page says about a round at the seven's counter: always the measured result for that tool, that check and
// that moment, never what the drawing happens to do. No DOM, so the tests can read every sentence.
import type { Check, Point } from './counter.ts';
import type { Ending, Robot } from './page-data.ts';
import type { Result } from './seven.ts';

/** What a robot checks, and the guard in data/ that it stands for. */
export const GUARD: Record<Check, string> = { nothing: 'unguarded', job: 'key', order: 'order' };

const WHEN: Record<Exclude<Point, 'DUP'>, string> = {
  KM: 'while it was still reading',
  K1: 'as it reached for the money',
  KP: 'with the money on its way',
  K2: 'right after paying',
  K3: 'after noting it down',
  KR: 'when it was all done',
};
const NUMBERS = ['none', 'one', 'two', 'three', 'four', 'five', 'six'];
/** "the Vercel AI SDK", but "LangGraph". */
export const called = (name: string) => (name.includes('SDK') ? `the ${name}` : name);
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

export const ending = (robot: Robot, check: Check, point: Point): Ending | null => robot.arms[GUARD[check]]?.[point] ?? null;

/** The sentence in three pieces, the middle one being how it ended. */
export function answer(robots: Robot[], { tool, check, point }: Pick<Result, 'tool' | 'check' | 'point'>): [string, string, string] {
  const name = called(robots[tool].name);
  if (point === 'many') return ['Two things went wrong in that one. ', 'Not measured:', ' every real run had only one.'];
  const its = point === 'cannot' ? null : ending(robots[tool], check, point);
  if (point === 'cannot' || !its) return [`${capital(name)} `, 'can’t do that:', ' its tools never learn the job’s number.'];
  const [twice, once, runs] = its;
  const how = twice ? `paid twice, ${twice} of ${runs} times.` : `paid once, ${once} of ${runs} times.`;
  const like = robots.filter((r, i) => i !== tool && ending(r, check, point)?.join() === its.join()).length;
  const others = like === 0 ? '' : like === robots.length - 1 ? ` So did the other ${NUMBERS[like]}.` : ` So did ${NUMBERS[like]} other${like > 1 ? 's' : ''}.`;
  return [`${point === 'DUP' ? 'Handed the same toy again' : `Unplugged ${WHEN[point]}`}, ${name} `, how, others];
}
