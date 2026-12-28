import data from 'virtual:page-data';
import { answer, ASKS, called, ending } from './answers.ts';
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
const check = $<HTMLButtonElement>('#check'), rules = all('h1 > span');
let filmEnd: Film['last'] = null;
film.onDraw = (show) => {
  if (check.getAttribute('aria-checked') !== String(show.check)) {
    check.setAttribute('aria-checked', String(show.check));
    // The headline is the rule, and only the switch changes it. What happened this time is on the till.
    rules.forEach((rule, on) => (rule.hidden = !!on !== show.check));
  }
  if (show.last === filmEnd) return;
  filmEnd = show.last;
  if (filmEnd?.hand && filmEnd.crashed) heard(filmEnd.paid > 1 ? 'The cat got paid twice.' : 'The cat got paid once.');
};
check.addEventListener('click', () => {
  film.show.setCheck(!film.show.check, 'hand');
  touched();
  film.draw();
});

/* ---- the seven ---- */
const { robots } = data;
const row = new Row($('#real'), robots);
const asks = all<HTMLButtonElement>('#asks button'), accidents = all<HTMLButtonElement>('#accidents button');
const said = $('#answer');
row.onChange = () => {
  asks.forEach((e, i) => {
    e.setAttribute('aria-checked', String(ASKS[i] === row.ask));
    e.tabIndex = ASKS[i] === row.ask ? 0 : -1;
  });
  accidents.forEach((e, i) => e.setAttribute('aria-pressed', String(ACCIDENTS[i] === row.accident)));
  said.replaceChildren(); // nothing is said before it has happened
  $('#real .pause').hidden = !row.touring && !calm;
};
row.onEnd = (byHand) => {
  const [lead, how, rest] = answer(robots, row.ask, row.accident!);
  said.replaceChildren(lead, Object.assign(document.createElement('b'), { textContent: how }), rest);
  if (byHand) heard(lead + how + rest);
};
const go = (ask: number, accident: number) => {
  row.choose(ASKS[ask], ACCIDENTS[accident], true, calm);
  playing = row;
  touched();
  wake();
};
asks.forEach((b, i) => {
  b.addEventListener('click', () => go(i, Math.max(0, ACCIDENTS.indexOf(row.accident!))));
  b.addEventListener('keydown', (e) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const next = asks[(i + by + asks.length) % asks.length];
    next.focus();
    next.click();
  });
});
accidents.forEach((b, i) => b.addEventListener('click', () => go(ASKS.indexOf(row.ask), i)));

// The same, as a table, for whoever can't see the piles.
$('#all').append(
  ...[['Tool', ...SHOWN.flatMap((a) => [`${a.label}: crash right after paying`, `${a.label}: asked twice`])], ...robots.map((r) => [r.name, ...ASKS.flatMap((ask) => ACCIDENTS.map((accident) => {
    const its = ending(r, ask, accident);
    return its ? `${its[0]} of ${its[2]}` : 'not possible';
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
const moving = () => !document.hidden && !paused && !calm && !!playing && (playing === film || row.busy);
/** Sixty frames in a row that average below 40 a second: draw the film with fewer dots from now on. */
let slow = 0, counted = 0;
function keepUp(gap: number) {
  if (gap > 250 || playing !== film) return void (slow = counted = 0);
  slow += gap;
  if (++counted < 60) return;
  const lagging = slow / counted > 25;
  slow = counted = 0;
  if (!lagging || film.finest <= 1) return;
  film.finest = Math.max(1, film.finest * 0.75);
  film.layout();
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
    $('#real .pause').hidden = !row.touring;
    wake();
  });
less.addEventListener('change', () => {
  setCalm(less.matches);
  layout();
});
function layout() {
  film.layout();
  const L = film.show.L, [x, y] = [L.counter.x + 14, L.counter.y + 34];
  film.put(check, x, y, L.tall ? L.W - x - 6 : 420, L.floor - y);
  for (const e of all<HTMLCanvasElement>('#accidents canvas')) icon(e);
  row.layout(film.root.clientHeight);
}
document.fonts.load('600 40px Jost').then(() => {
  setCalm(calm);
  layout();
  if (calm) row.choose('unguarded', 'K2', false, true);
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
  `Paid twice, over all crashes and second requests: ${count(none.twice)} of ${count(none.runs)} agent runs with no key, ${count(key.twice)} of ${count(key.runs)} with a key per request (“did I already do this job?”), ${count(order.twice)} of ${count(order.runs)} with a key from the order (“was this toy already paid?”).` +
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
