// Finding and scrolling Steam's sideways rows. Shared by the row arrows, middle-drag and the dock's scroll buttons.
// Steam's CSS class names are hashed and themes (CSS Loader) change the layout,
// so a game row is found by behaviour: a wide element with a meaningful amount of
// content off-screen, that is not page-sized (page-sized scrollers are game pages etc.).
import { logDebug } from "../../core/backend";
import { mainDocument } from "../../steam/internals";
import { steamElementAt } from "../../steam/windows";

// Scrolls the row the dock's ‹ › buttons scroll (the last used one, else the topmost visible one).
export function scrollRow(doc: Document | undefined, dir: -1 | 1) {
  const d = doc ?? mainDocument();
  const el = d ? pickScroller(d) : null;
  if (el) scrollEl(el, dir);
}

// A row must overflow by at least this much to count as scrollable...
const MIN_OVERFLOW_PX = 70; // rows that overflow by less than this are not "scrollable"
// ...or by this share of its own width, whichever is larger.
const MIN_OVERFLOW_FRAC = 0.08; // ...or by less than this share of their own width

// The row most recently used, preferred by the dock's scroll buttons.
let lastScroller: HTMLElement | null = null;
export function setLastScroller(el: HTMLElement | null) {
  lastScroller = el;
}

// Is `hit` (the element found at a point) part of the same row, so not something covering it?
export function related(el: HTMLElement, hit: Element): boolean {
  return el.contains(hit) || hit.contains(el) || !!el.parentElement?.contains(hit);
}

// A whole page (a game's landing page, say) is only a few huge panels side by side; a row of
// tiles, however large the UI is scaled, has more children than that, or smaller ones.
function looksLikePage(el: HTMLElement, W: number): boolean {
  let kids = Array.from(el.children) as HTMLElement[];
  for (let i = 0; i < 3 && kids.length === 1; i++) kids = Array.from(kids[0].children) as HTMLElement[];
  const widths: number[] = [];
  for (const k of kids) {
    const r = k.getBoundingClientRect();
    if (r.width > 20 && r.height > 20) widths.push(r.width);
  }
  return widths.length >= 1 && widths.length <= 3 && widths.every((w) => w >= W * 0.4);
}

// Caches looksLikePage() answers per element for a moment (the check reads layout).
const pageCache = new WeakMap<HTMLElement, { t: number; v: boolean }>();

// Is `el` a game row that should get arrows (or, when `loose`, be draggable)? Judged by behaviour,
// not class names (Steam's are hashed and themes change them): wide, not page-height, really overflowing
// sideways, overflow-x not 'visible', and not a page-like container (e.g. a game's landing page).
export function isScroller(win: Window, el: HTMLElement, loose = false): boolean {
  const W = win.innerWidth;
  const H = win.innerHeight;
  if (loose) {
    // for dragging: any reasonably wide, sideways-scrollable area
    if (el.clientWidth <= W * 0.3 || el.clientHeight < 40 || el.clientHeight >= H * 0.9) return false;
    if (el.scrollWidth - el.clientWidth < 40) return false;
    return win.getComputedStyle(el).overflowX !== "visible";
  }
  if (el.clientWidth <= W * 0.3) return false;
  if (el.clientHeight < 50 || el.clientHeight >= H * 0.8) return false;
  const overflow = el.scrollWidth - el.clientWidth;
  if (overflow < Math.max(MIN_OVERFLOW_PX, el.clientWidth * MIN_OVERFLOW_FRAC)) return false;
  if (win.getComputedStyle(el).overflowX === "visible") return false;
  // the structure hardly changes, so remember the answer for a second
  const now = Date.now();
  const c = pageCache.get(el);
  if (c && now - c.t < 1000) return !c.v;
  const page = looksLikePage(el, W);
  pageCache.set(el, { t: now, v: page });
  return !page;
}

// For tuning: say (once per element, a limited number of times) why a scrollable area got no arrows.
const rejectLogged = new WeakSet<HTMLElement>();
// Limits the 'no-arrows' tuning log to 40 lines per session.
export let rejectLogCount = 0;
// Tuning aid: logs once per element why a scrollable area got no arrows.
export function logReject(win: Window, el: HTMLElement) {
  if (rejectLogged.has(el) || rejectLogCount >= 40) return;
  rejectLogged.add(el);
  rejectLogCount++;
  logDebug(
    `no-arrows ${el.tagName}.${String(el.className).slice(0, 24)} client=${el.clientWidth}x${el.clientHeight} ` +
      `view=${win.innerWidth}x${win.innerHeight} overflow=${el.scrollWidth - el.clientWidth} kids=${el.children.length} ` +
      `page=${looksLikePage(el, win.innerWidth)}`
  ).catch(() => {});
}

// What the row is doing right now (our own drag / coasting, an arrow's smooth scroll), so the
// arrows and the drag can keep hold of a row even while Steam stops hit-testing it mid-animation.
export const rowActivity: { el: HTMLElement | null; until: number } = { el: null, until: 0 };
// Remember that this row is being moved by us (drag, momentum, arrow smooth-scroll) for `ms`.
// WHY: while a row animates Steam stops hit-testing it, and we must not forget it mid-slide.
export function markRowActive(el: HTMLElement, ms = 2500) {
  rowActivity.el = el;
  rowActivity.until = Date.now() + ms;
}
// The remembered active row if the point is over (or just beside) it, else null. See markRowActive.
export function activeRowAt(x: number, y: number): HTMLElement | null {
  const el = rowActivity.el;
  if (!el || Date.now() > rowActivity.until || !el.isConnected) return null;
  const r = el.getBoundingClientRect();
  // The sideways slack is for a mouse pushed all the way to the screen edge during a slide: the
  // row is often a few pixels short of the edge, and without the slack the arrows would be
  // dropped the moment the pointer left the row's box.
  const SLACK = 48;
  return x >= r.left - SLACK && x <= r.right + SLACK && y >= r.top && y <= r.bottom ? el : null;
}
// Stops a coasting middle-drag; replaced by the drag hook while it is mounted.
export let haltMomentum: () => void = () => {}; // set by the middle-drag hook: stops a coasting row
export function setHaltMomentum(stop: () => void) {
  haltMomentum = stop;
}

// Is the element really on screen right now (not removed, not covered by another page)?
export function isShown(doc: Document, el: HTMLElement): boolean {
  const win = doc.defaultView;
  if (!win || !el.isConnected || doc.visibilityState === "hidden") return false;
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0 || r.bottom <= 0 || r.top >= win.innerHeight) return false;
  const cx = Math.min(Math.max(r.left + r.width / 2, 0), win.innerWidth - 1);
  const cy = Math.min(Math.max(r.top + r.height / 2, 0), win.innerHeight - 1);
  const hit = steamElementAt(doc, cx, cy); // one of our docks over the row does not hide it
  return !!hit && related(el, hit);
}

// The row the dock's ‹ › buttons scroll: the last used one if still visible, else the topmost visible row.
function pickScroller(doc: Document): HTMLElement | null {
  const win = doc.defaultView;
  if (!win) return null;
  if (lastScroller && isShown(doc, lastScroller)) return lastScroller;
  let best: HTMLElement | null = null;
  let bestTop = Infinity;
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>("div"))) {
    if (!isScroller(win, el)) continue;
    const r = el.getBoundingClientRect();
    if (r.height < 100 || r.top >= bestTop || !isShown(doc, el)) continue;
    best = el;
    bestTop = r.top;
  }
  return best;
}

// Smooth-scrolls a row by three quarters of its visible width.
export function scrollEl(el: HTMLElement, dir: -1 | 1) {
  el.scrollBy({ left: dir * el.clientWidth * 0.75, behavior: "smooth" });
}

// The sideways-scrollable row under a point (looking through our own overlay), for the middle-drag.
export function rowAt(doc: Document, win: Window, x: number, y: number): HTMLElement | null {
  for (const hit of doc.elementsFromPoint(x, y)) {
    if (hit.closest("[data-ma-root]")) continue;
    let el: HTMLElement | null = hit as HTMLElement;
    while (el && el !== doc.body) {
      if (isScroller(win, el, true)) return el;
      el = el.parentElement;
    }
    return null;
  }
  return null;
}
