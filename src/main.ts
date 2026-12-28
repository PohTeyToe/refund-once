import data from 'virtual:page-data';
import { answer, called, ending } from './answers.ts';
import { type Check, type Layout, type Point, TALL, WIDE } from './counter.ts';
import { Film } from './film.ts';
import { SHOWN, total } from './page-data.ts';
import { CHECKS, type Result, Seven, TALL_SEVEN, WIDE_SEVEN } from './seven.ts';
import { Stage, threePictures } from './stage.ts';
import { Towers } from './towers.ts';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const all = <T extends HTMLElement>(sel: string) => [...document.querySelectorAll<T>(sel)];
const less = matchMedia('(prefers-reduced-motion: reduce)');
let calm = less.matches, paused = false;
/** Read out by a screen reader, once: only what somebody's own hand brought about. */
const heard = (text: string) => ($('#heard').textContent = text);

/* ---- the film ---- */
const newFilm = (L: Layout, before?: Film) => {
  const film = new Film(L);
  if (before) film.check = before.check;
  return film;
};
const film = new Stage($('#film'), WIDE, TALL, newFilm);
const check = $<HTMLButtonElement>('#check'), word = $('#word');
let filmEnd: Film['last'] = null;
film.onDraw = (show) => {
  if (check.getAttribute('aria-checked') !== String(show.check === 'order')) check.setAttribute('aria-checked', String(show.check === 'order'));
  if (word.textContent !== `${show.word}.`) word.textContent = `${show.word}.`;
  if (show.last === filmEnd) return;
  filmEnd = show.last;
  if (filmEnd?.hand && filmEnd.crashed) heard(filmEnd.paid > 1 ? 'The cat got paid twice.' : 'The cat got paid once.');
};
check.addEventListener('click', () => {
  film.show.setCheck(film.show.check !== 'order', 'hand');
  touched();
  film.draw();
});

/* ---- the seven ---- */
const robots = data.robots;
const lacks = (tool: number, c: Check) => !ending(robots[tool], c, 'K2');
/** On the apron: "Pydantic AI", not "Pydantic AI with DBOS". */
const short = (name: string) => name.split(/ (?:with|on) /)[0];
const seven = new Stage($('#seven'), WIDE_SEVEN, TALL_SEVEN, (L, before?: Seven) => {
  const show = new Seven(L, robots.map((r) => short(r.name)), lacks);
  if (before) {
    show.check = before.check;
    show.choose(before.tool);
    show.lastHand = before.alone ? -99 : 0;
  }
  return show;
});
const tools = all<HTMLButtonElement>('#tools button'), checks = all<HTMLButtonElement>('#checks button');
const towers = new Towers($('#towers'), tools);
/** Already read out when it was chosen. */
let known = '';
let told: Result | null = null, point: Point = 'K2', shown = '';
const pick = (group: HTMLElement[], n: number) => group.forEach((e, i) => {
  e.setAttribute('aria-checked', String(i === n));
  e.tabIndex = i === n ? 0 : -1;
});
/** The towers and the marks follow whoever changed something, the robot included. */
const mark = (show: Seven) => {
  if (show.last !== told) {
    told = show.last!;
    if (told.point !== 'many' && told.point !== 'cannot') point = told.point;
    const text = say(told);
    if (told.hand && text !== known) heard(text);
    known = '';
  }
  const now = `${show.tool} ${show.coming} ${show.check} ${point}`;
  if (now === shown) return;
  shown = now;
  $('#who').textContent = show.name;
  pick(tools, show.coming);
  pick(checks, CHECKS.indexOf(show.check));
  towers.set(robots.map((r) => {
    const its = ending(r, show.check, point);
    return its && [its[0], its[2]];
  }), show.coming, calm);
  wake();
};
seven.onDraw = mark;
function say(result: Pick<Result, 'tool' | 'check' | 'point'>) {
  const [lead, how, rest] = answer(robots, result);
  $('#answer').replaceChildren(lead, Object.assign(document.createElement('b'), { textContent: how }), rest);
  return lead + how + rest;
}
robots.forEach((r, i) => {
  tools[i].querySelector('span')!.textContent = r.name;
  tools[i].addEventListener('click', () => {
    act(() => seven.show.choose(i));
    already();
  });
});
checks.forEach((b, i) =>
  b.addEventListener('click', () => {
    act(() => seven.show.setCheck(CHECKS[i]));
    already();
  }),
);
/** What was measured for a choice is known at once; the counter then shows it happening. */
function already() {
  const { coming: tool, check } = seven.show;
  const text = say({ tool, check, point: lacks(tool, check) ? 'cannot' : point });
  if (!calm) heard((known = text));
}
$('#again').addEventListener('click', () => {
  if (calm) stillEvent = 'again';
  act(() => seven.show.bringBack());
});
for (const group of [tools, checks])
  group.forEach((b, i) =>
    b.addEventListener('keydown', (e) => {
      const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!by) return;
      e.preventDefault();
      const next = group[(i + by + group.length) % group.length];
      next.focus();
      next.click();
    }),
  );
let stillEvent: 'plug' | 'again' = 'plug';
function act(change: () => void) {
  change();
  taken(seven)();
  if (calm) stillRound();
  else mark(seven.show); // what was chosen is marked at once, the counter follows in the next frame
}
/** Without motion: the round is played out unseen, and only its end is drawn. */
function stillRound() {
  const show = seven.show, before = show.last, hand = show.handled;
  const until = (done: () => boolean) => {
    for (let i = 0; i < 40 * 120 && !done(); i++) show.step(1 / 120);
  };
  if (show.cannot) until(() => show.last !== before);
  else {
    if (stillEvent === 'again') {
      until(() => !show.leaving && show.t > 1);
      show.bringBack();
    } else {
      until(() => !show.leaving && show.R.phase === 'danger' && show.R.writing && !show.fly.length);
      show.cut('hand');
    }
    until(() => show.last !== before);
  }
  if (show.last) show.last.hand = hand;
  seven.draw();
}
say({ tool: 0, check: 'nothing', point });

// The same, as a table, for whoever can't see the towers.
$('#all').append(
  ...[['Tool', ...SHOWN.flatMap((a) => [`${a.label}: crash right after paying`, `${a.label}: asked twice`])], ...robots.map((r) => [r.name, ...CHECKS.flatMap((c) => (['K2', 'DUP'] as const).map((p) => {
    const its = ending(r, c, p);
    return its ? `${its[0]} of ${its[2]}` : 'not possible';
  }))])].map((cells, row) => {
    const tr = document.createElement('tr');
    tr.append(...cells.map((text, i) => Object.assign(document.createElement(row && i ? 'td' : 'th'), { textContent: text, scope: row ? 'row' : 'col' })));
    return tr;
  }),
);

/* ---- what moves, and when ---- */
const pauses = all<HTMLButtonElement>('.pause');
let running = 0, last = 0;
/** One counter at a time: the one that fills the view, or the one a hand is on. */
let playing: typeof film | typeof seven | null = null;
const moving = () => !document.hidden && ((!paused && !calm && playing) || (towers.seen && towers.busy && (paused || playing !== film)));
/** Twenty-four frames in a row that average below 40 a second: draw with fewer dots from now on. */
let slow = 0, seenFrames = 0;
function keepUp(gap: number) {
  if (gap > 250) return;
  slow += gap;
  if (++seenFrames < 24) return;
  const lagging = slow / seenFrames > 25;
  slow = seenFrames = 0;
  if (!lagging || !playing || playing.finest <= 1) return;
  film.finest = seven.finest = Math.max(1, playing.finest * 0.75);
  counters();
}
function frame(now: number) {
  keepUp(now - last);
  const dt = (now - last) / 1000;
  last = now;
  const on = !paused && !calm ? playing : null, money = towers.seen && towers.busy && on !== film;
  if (on) {
    on.step(dt);
    on.draw();
  }
  if (money) towers.step(dt);
  running = moving() ? requestAnimationFrame(frame) : 0;
}
function wake() {
  if (running || !moving()) return;
  last = performance.now();
  running = requestAnimationFrame(frame);
}
function pause(on: boolean) {
  paused = on;
  for (const b of pauses) b.textContent = calm ? 'Play the film' : on ? 'Play' : 'Pause';
  wake();
}
/** A hand on something also ends a pause. */
const touched = () => paused && pause(false);
const taken = (stage: typeof film | typeof seven) => () => {
  playing = stage;
  touched();
  wake();
};
film.onHand = taken(film);
seven.onHand = taken(seven);
function setCalm(on: boolean) {
  calm = on;
  document.body.classList.toggle('calm', on);
  film.calm = seven.calm = on;
  film.still = on ? threePictures(newFilm, WIDE, TALL) : null;
  pause(false);
}
for (const b of pauses)
  b.addEventListener('click', () => {
    if (!calm) return pause(!paused);
    setCalm(false);
    layout();
    wake();
  });
less.addEventListener('change', () => {
  setCalm(less.matches);
  layout();
});
// In a calm page the plug works too: it is always pulled at the moment that counts.
$('#seven .plug').addEventListener('click', () => {
  if (!calm) return;
  stillEvent = 'plug';
  act(() => seven.show.choose(seven.show.tool));
});

function counters() {
  film.layout();
  const L = film.show.L, [x, y] = [L.counter.x + 14, L.counter.y + 34];
  film.put(check, x, y, L.tall ? L.W - x - 6 : 420, L.floor - y);
  seven.layout();
  const S = seven.show.L, front = S.counter.x + 14;
  if (S.tall) seven.put($('#checks'), front, S.counter.y + 28, S.W - front - 6, S.counter.bottom - S.counter.y - 32);
  else seven.put($('#checks'), S.press[0][0] + 26, S.counter.y + 34, 620, S.counter.bottom - S.counter.y - 40);
  seven.put($('#again'), S.tall ? 14 : S.cat - 150, S.floor + (S.tall ? 26 : 24));
}
function layout() {
  counters();
  towers.layout();
}
document.fonts.load('600 40px Jost').then(() => {
  setCalm(calm);
  layout();
  if (calm) stillRound();
  const eye = new IntersectionObserver((seen) => {
    for (const { target, isIntersecting, intersectionRatio, rootBounds, intersectionRect } of seen)
      if (target.id === 'towers') towers.seen = isIntersecting;
      else (target === film.root ? film : seven).seen = intersectionRatio > 0.4 || (!!rootBounds && intersectionRect.height > rootBounds.height * 0.5);
    playing = film.seen ? film : seven.seen ? seven : null;
    wake();
  }, { threshold: [0, 0.2, 0.41, 0.6, 0.8] });
  for (const e of [film.root, seven.root, $('#towers')]) eye.observe(e);
  // Not every resize is one: a phone's address bar sliding away changes nothing here.
  const size = () => `${innerWidth} ${devicePixelRatio} ${film.root.clientHeight} ${seven.root.clientHeight} ${$('#towers').clientHeight}`;
  let was = size();
  const resized = () => {
    if (size() === was) return;
    layout();
    was = size();
  };
  new ResizeObserver(resized).observe(document.body);
  addEventListener('resize', resized);
});
document.addEventListener('visibilitychange', wake);

/* ---- for programmers: closed at first, opened by its own link (#programmers) ---- */
const list = (words: string[]) => new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(words);
const count = (n: number) => n.toLocaleString('en');
const [none, key, order] = SHOWN.map((a) => total(data.heaps, a.id));
const of = (id: string) => `${data.runs[id].filter((n) => n > 1).length} of ${data.runs[id].length}`;
const lack = robots.filter((r) => !r.arms.key).map((r) => called(r.name));
$('#counts').textContent =
  `Paid twice, over all crashes and second requests: ${count(none.twice)} of ${count(none.runs)} agent runs with no key, ${count(key.twice)} of ${count(key.runs)} with a key per request (the job number), ${count(order.twice)} of ${count(order.runs)} with a key from the order (the number on the tag).` +
  (lack.length ? ` The key per request can’t be built in ${list(lack)}.` : '');
$('#limits').textContent =
  `Every run had one crash or one second request, so nothing here says how often two crashes pay. After a restart from an older save, ${of('key|OLD')} paid twice with a key per request, ${of('order|OLD')} with the order’s. ` +
  `When the model and the payment service answer at once, the key per request also paid twice after a plain crash: ${list(data.instant.map((v) => `in ${v.twice} of ${v.runs} runs on ${called(v.framework)}`))}. ` +
  `With the payment service down, the refund code by itself left ${data.down.forAPerson} of ${data.down.orders} orders for a person.`;
$('#makers').textContent = list(robots.map((r) => called(r.name)));
const fold = $<HTMLDetailsElement>('#programmers');
const unfold = () => {
  if (location.hash !== '#programmers') return;
  fold.open = true;
  fold.scrollIntoView();
};
addEventListener('hashchange', unfold);
unfold();
const copy = $('#copy');
copy.addEventListener('click', async () => {
  const code = $('#programmers code');
  try {
    await navigator.clipboard.writeText(code.textContent!);
    copy.textContent = 'Copied';
  } catch {
    // No clipboard here: leave the code selected, ready to copy by hand.
    getSelection()!.selectAllChildren(code);
    copy.textContent = 'Selected';
  }
  setTimeout(() => (copy.textContent = 'Copy'), 1800);
});
