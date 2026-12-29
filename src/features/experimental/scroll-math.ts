// The scrolling dock's arithmetic, apart from anything drawn (checked on its own by dev/test-rig/x3-math.js).
// Everything is measured along the dock: right in a row, down in a column. `offset` = how far it is scrolled.
export const ARROW = 26; // length of an end arrow
export const TRACK = 14; // thickness of the trackbar's strip (all of it can be grabbed; the line itself is thin)
export const mod = (a: number, n: number) => ((a % n) + n) % n;

export type Strip = {
  sizes: number[]; // each button's length
  starts: number[]; // where each begins
  gap: number;
  total: number; // all of them with the gaps between
  view: number; // length of the part that shows
  loop: boolean;
  period: number; // loop: after this much the same picture comes round again
  copies: number; // loop: how many times the buttons are drawn, so a short list still fills the view
  max: number; // start-and-end: the furthest offset
  fade: number; // length of the fade at each end (0: none)
};
export function makeStrip(sizes: number[], gap: number, view: number, loop: boolean, fade: boolean): Strip {
  const starts: number[] = [];
  let at = 0;
  for (const s of sizes) {
    starts.push(at);
    at += s + gap;
  }
  const total = Math.max(0, at - gap);
  const scrolls = total > view + 0.5;
  const period = at || 1;
  const biggest = Math.max(0, ...sizes);
  const looping = loop && scrolls;
  return {
    sizes, starts, gap, total, view, loop: looping, period,
    copies: looping ? Math.max(1, Math.ceil((view + biggest + gap) / period)) : 1,
    max: Math.max(0, total - view),
    fade: fade && scrolls ? Math.min(34, view * 0.2) : 0,
  };
}
// Where copy `c` of button `i` is drawn.
export function placeOf(s: Strip, i: number, c: number, offset: number): number {
  if (!s.loop) return s.starts[i] - offset;
  const biggest = Math.max(...s.sizes);
  return mod(s.starts[i] + c * s.period - offset + biggest, s.copies * s.period) - biggest;
}
// How much of a button at `p` can be seen (0-1); the darker half of a fade does not count as seen.
export function seen(s: Strip, p: number, size: number, ends: [number, number]): number {
  const lo = ends[0] / 2;
  const hi = s.view - ends[1] / 2;
  return Math.max(0, Math.min(p + size, hi) - Math.max(p, lo)) / Math.min(size, hi - lo);
}
// The fade at each end now: with a start and an end there is none where nothing more is hidden.
export function fadeEnds(s: Strip, offset: number): [number, number] {
  if (s.loop) return [s.fade, s.fade];
  return [Math.max(0, Math.min(s.fade, offset)), Math.max(0, Math.min(s.fade, s.max - offset))];
}
export const bound = (s: Strip, offset: number) => (s.loop ? offset : Math.max(0, Math.min(s.max, offset)));
// An arrow's click: on by about a screenful, so that the first button that did not fully show comes right after
// the end it moves toward (clear of the fade).
export function pageFrom(s: Strip, offset: number, dir: -1 | 1): number {
  const lead = s.fade;
  const base = s.loop ? Math.floor(offset / s.period) : 0;
  const rounds = s.loop ? [-2, -1, 0, 1, 2, 3].map((r) => (base + r) * s.period) : [0];
  let target = offset + dir * s.view * 0.7;
  if (dir > 0) {
    let best = Infinity;
    for (const r of rounds) s.starts.forEach((x, i) => {
      if (r + x + s.sizes[i] > offset + s.view - lead / 2 + 1 && r + x - lead > offset + 1) best = Math.min(best, r + x - lead);
    });
    if (best < offset + s.view * 1.2) target = best;
  } else {
    let best = -Infinity;
    for (const r of rounds) s.starts.forEach((x, i) => {
      const t = r + x + s.sizes[i] - s.view + lead;
      if (r + x < offset + lead / 2 - 1 && t < offset - 1) best = Math.max(best, t);
    });
    if (best > offset - s.view * 1.2) target = best;
  }
  if (!s.loop) {
    // nearly at an end: all the way, rather than stopping a few px short of it
    const near = Math.min(12, s.view * 0.1);
    if (dir < 0 && target < near) target = 0;
    if (dir > 0 && target > s.max - near) target = s.max;
  }
  return bound(s, target);
}
// The offset that shows button `i` in the middle (looping: the nearest way round).
export function centreOn(s: Strip, i: number, offset: number): number {
  const t = s.starts[i] + s.sizes[i] / 2 - s.view / 2;
  if (!s.loop) return bound(s, t);
  return t + Math.round((offset - t) / s.period) * s.period;
}
// The trackbar: pieces [from, length] of the dash (where you are) and of the thin line on either side of it, which
// stops short of the dash. Looping, the dash runs off one end and in at the other.
export type TrackBits = { dash: [number, number][]; line: [number, number][]; size: number };
export function trackBits(s: Strip, offset: number, length: number): TrackBits {
  const AIR = 6;
  const size = Math.max(12, Math.min(length * 0.35, (s.view / (s.loop ? s.period : s.total)) * length));
  const clean = (l: [number, number][]) => l.filter(([, n]) => n > 1);
  if (!s.loop) {
    const at = (s.max ? Math.max(0, Math.min(1, offset / s.max)) : 0) * (length - size);
    return { size, dash: [[at, size]], line: clean([[0, at - AIR], [at + size + AIR, length - at - size - AIR]]) };
  }
  const at = (mod(offset, s.period) / s.period) * length;
  const over = at + size - length;
  if (over > 0) return { size, dash: clean([[at, size - over], [0, over]]), line: clean([[over + AIR, at - over - 2 * AIR]]) };
  return { size, dash: [[at, size]], line: clean([[0, at - AIR], [at + size + AIR, length - at - size - AIR]]) };
}
// How far the buttons move for each px the dash is dragged.
export const trackRatio = (s: Strip, length: number, size: number) => (s.loop ? s.period / length : s.max / Math.max(1, length - size));
