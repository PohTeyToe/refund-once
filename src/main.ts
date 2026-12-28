import data from 'virtual:page-data';
import { answer, ASKS, called, ending, short } from './answers.ts';
import { type Layout, TALL, WIDE } from './counter.ts';
import { icon } from './draw.ts';
import { Film } from './film.ts';
import { ACCIDENTS, SHOWN, total } from './page-data.ts';
import { Row } from './row.ts';
import { Stage, threePictures } from './stage.ts';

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
const check = $<HTMLButtonElement>('#check'), rules = all('h1 > span'), limit = $('#limit');
let filmEnd: Film['last'] = null;
film.onDraw = (show) => {
  if (check.getAttribute('aria-checked') !== String(show.check)) check.setAttribute('aria-checked', String(show.check));
  // The headline is the rule, and only the switch changes it. What happened this time is on the till.
  if (rules[0].hidden !== show.rule) rules.forEach((rule, on) => (rule.hidden = !!on !== show.rule));
  if (limit.ariaHidden !== String(!show.beyond)) limit.ariaHidden = String(!show.beyond);
  if (show.last === filmEnd) return;
  filmEnd = show.last;
  if (!filmEnd?.hand || !filmEnd.crashes) return;
  heard(`The cat got paid ${filmEnd.notes > 2 ? 'again and again' : filmEnd.notes > 1 ? 'twice' : 'once'}.${filmEnd.crashes > 1 ? ` ${limit.textContent}` : ''}`);
};
check.addEventListener('click', () => {
  film.show.setCheck(!film.show.check, 'hand');
  film.onHand(); // it plays on, also when the page is scrolled halfway past it
  film.draw();
});

/* ---- the seven ---- */
const { robots } = data;
const row = new Row($('#real'), robots);
const asks = all<HTMLButtonElement>('#asks button'), events = all('#events li');
function sentence(...what: [(typeof ASKS)[number], (typeof ACCIDENTS)[number]]): Node[] {
  const [lead, how, rest] = answer(robots, ...what);
  return [document.createTextNode(lead), Object.assign(document.createElement('b'), { textContent: how }), document.createTextNode(rest)];
}
row.onChange = () => {
  asks.forEach((e, i) => {
    e.setAttribute('aria-checked', String(ASKS[i] === row.ask));
    e.tabIndex = ASKS[i] === row.ask ? 0 : -1;
  });
  for (const e of events) {
    e.className = '';
    e.querySelector('p')!.replaceChildren();
  }
};
row.onBegin = (n) => events.forEach((e, i) => (e.className = i < n ? 'over' : i === n ? 'now' : ''));
// Nothing is said before it has happened.
row.onEnd = (n, byHand) => {
  const told = sentence(row.ask!, ACCIDENTS[n]);
  events[n].querySelector('p')!.replaceChildren(...told);
  if (byHand) heard(told.map((e) => e.textContent).join(''));
};
asks.forEach((b, i) => {
  b.addEventListener('click', () => {
    row.choose(ASKS[i], true, calm);
    playing = row;
    touched();
    wake();
  });
  b.addEventListener('keydown', (e) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const next = asks[(i + by + asks.length) % asks.length];
    next.focus();
    next.click();
  });
});

const sentences = ACCIDENTS.map((a) => ASKS.map((ask) => sentence(ask, a)));

// The same, as a table, for whoever can't see the piles.
$('#all').append(
  ...[['Tool', ...SHOWN.flatMap((a) => [`${a.label}: crash right after paying`, `${a.label}: asked twice`])], ...robots.map((r) => [r.name, ...ASKS.flatMap((ask) => ACCIDENTS.map((accident) => {
    const its = ending(r, ask, accident);
    return its ? `${its[0]} of ${its[2]}` : 'not tested';
  }))])].map((cells, line) => {
    const tr = document.createElement('tr');
    tr.append(...cells.map((text, i) => Object.assign(document.createElement(line && i ? 'td' : 'th'), { textContent: text, scope: line ? 'row' : 'col' })));
    return tr;
  }),
);

/* ---- what moves, and when ---- */
const pauses = all<HTMLButtonElement>('.pause');
let running = 0, last = 0;
/** One of the two at a time: the one that fills the view, or the one a hand is on. */
let playing: typeof film | Row | null = null;
const moving = () => !document.hidden && !paused && !calm && !!playing;
/** Twelve frames in a row that come late: from now on there are fewer dots to paint. Below one to a pixel, which can be
 *  seen, only where it doesn't reach 30 frames a second otherwise. */
let slow = 0, counted = -2;
function keepUp(gap: number) {
  if (gap > 1000 || playing !== film) return void (slow = 0, counted = -2);
  if (++counted <= 0) return; // the first ones are still busy with what has just changed
  slow += gap;
  if (counted < 12) return;
  const late = slow / counted, fewer = film.dots > 1 ? 1 : 0.75;
  slow = 0;
  counted = -2;
  if (late < (film.dots > 1 ? 25 : 33) || film.dots <= fewer) return;
  film.finest = row.finest = fewer;
  film.layout(); // the seven keep what they have until their size changes
}
function frame(now: number) {
  keepUp(now - last);
  const dt = (now - last) / 1000;
  last = now;
  playing?.step(dt);
  if (playing === film) film.draw();
  running = moving() ? requestAnimationFrame(frame) : 0;
}
function wake() {
  if (running || !moving()) return;
  last = performance.now();
  running = requestAnimationFrame(frame);
}
function pause(on: boolean) {
  paused = on;
  for (const b of pauses) b.textContent = calm ? (film.root.contains(b) ? 'Play the film' : 'Play') : on ? 'Play' : 'Pause';
  wake();
}
/** A hand on something also ends a pause. */
const touched = () => paused && pause(false);
film.onHand = () => {
  playing = film;
  touched();
  wake();
};
function setCalm(on: boolean) {
  calm = on;
  document.body.classList.toggle('calm', on);
  film.calm = on;
  film.still = on ? threePictures(newFilm, WIDE, TALL) : null;
  pause(false);
}
for (const b of pauses)
  b.addEventListener('click', () => {
    if (!calm) return pause(!paused);
    setCalm(false);
    layout();
    if (film.root.contains(b)) film.root.scrollIntoView();
    else row.tour();
    wake();
  });
less.addEventListener('change', () => {
  setCalm(less.matches);
  layout();
});
function layout() {
  film.layout();
  const L = film.show.L, [x, y] = [L.counter.x + 14, L.counter.y + 34];
  const [lx, ly, lw] = L.limit;
  film.put(limit, lx, ly, lw);
  film.put(check, x, y, L.tall ? L.W - x - 6 : 420, L.floor - y);
  for (const e of all<HTMLCanvasElement>('#events canvas')) icon(e);
  row.layout(Math.min(film.root.clientHeight, innerHeight), sentences);
}
document.fonts.load('600 40px Jost').then(() => {
  setCalm(calm);
  layout();
  if (calm) row.choose('unguarded', false, true);
  const eye = new IntersectionObserver((seen) => {
    for (const { target, intersectionRatio, rootBounds, intersectionRect } of seen)
      (target === film.root ? film : row).seen = intersectionRatio > 0.6 || (!!rootBounds && intersectionRect.height > rootBounds.height * 0.6);
    playing = film.seen ? film : row.seen ? row : null;
    wake();
  }, { threshold: [0, 0.2, 0.4, 0.61, 0.8] });
  for (const e of [film.root, $('#real')]) eye.observe(e);
  // Not every resize is one: a phone's address bar sliding away changes nothing here.
  const size = () => `${innerWidth} ${devicePixelRatio} ${film.root.clientHeight} ${$('#real').clientHeight}`;
  let was = size();
  const resized = () => {
    if (size() === was) return;
    layout();
    was = size();
  };
  new ResizeObserver(() => requestAnimationFrame(resized)).observe(document.body);
  addEventListener('resize', resized);
});
document.addEventListener('visibilitychange', wake);

/* ---- for programmers: closed at first, opened by its own link (#programmers) ---- */
const list = (words: string[]) => new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(words);
const count = (n: number) => n.toLocaleString('en');
const [none, key, order] = SHOWN.map((a) => total(data.heaps, a.id));
const of = (id: string) => `${data.runs[id].filter((n) => n > 1).length} of ${data.runs[id].length}`;
$('#counts').textContent =
  `Paid twice, over all crashes and second requests: ${count(none.twice)} of ${count(none.runs)} runs with no key, ${count(key.twice)} of ${count(key.runs)} with a key from the tool call (the visit’s number), ${count(order.twice)} of ${count(order.runs)} with a key from the order (the toy).`;
$('#limits').textContent =
  `One crash or one second request per run. The visit’s number is the id of the tool call. It also failed after a restart from an older save, which gives the same visit a new one, ${of('key|OLD')}, and after a plain crash when everything answers at once: ${list(data.instant.map((v) => `${v.twice} of ${v.runs} on ${called(short(v.framework))}`))}.`;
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
