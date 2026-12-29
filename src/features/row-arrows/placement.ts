// Row arrows: how big they are and where they go.
import { logDebug } from "../../core/backend";
import { current } from "../../core/settings";
import { steamElementAt } from "../../steam/windows";
import { related } from "../rows/scrollers";
import { gameRows } from "../rows/box-art";

// The part of a vertical strip (at column x, from y0 to y1) where the row is really
// the topmost thing. Where the tab bar or a menu covers the row, that part is cut off,
// so arrows never poke out over elements the row has scrolled underneath.
function visibleBand(
  doc: Document,
  el: HTMLElement,
  x: number,
  y0: number,
  y1: number,
  H: number
): [number, number] | null {
  const ok = (y: number) => {
    const yy = Math.min(Math.max(y, 0), H - 1);
    const hit = steamElementAt(doc, x, yy); // looks through our own arrows and docks (a dock may lie over an arrow)
    return !!hit && related(el, hit);
  };
  let a = y0;
  while (a < y1 && !ok(a + 1)) a += 4;
  let b = y1;
  while (b > a && !ok(b - 1)) b -= 4;
  return b - a >= 16 ? [a, b] : null;
}

// Row-arrow geometry and timing constants (pixels / milliseconds).
export const ARROW_W = 30;
const ARROW_MIN_H = 84;
const ARROW_MAX_H = 320;
const ARROW_FIT = 1.0; // arrow height as a share of the row's visible height
const ARROW_FIXED_H = 108; // "Fixed Button Size": the height of the arrows on the achievement row
export const DEADBAND = 60; // vertical wobble of the row (e.g. a hovered tile lifting) smaller than this is ignored
export const END_HIDE_MS = 500; // an arrow lingers this long after the row reaches its end

// Where a row's two arrows go: the vertical band of each (cut short where something covers the row)
// and the x of each. Used for the hovered row and, with "Arrows on All Rows Always Visible", for every
// other row on screen, so both get exactly the same arrows.
type RowBase = { top: number; bottom: number; art: [number, number] | null };
export function arrowPlacement(doc: Document, win: Window, t: HTMLElement, sr: DOMRect, base: RowBase) {
  const W = win.innerWidth;
  const H = win.innerHeight;
  // Height and position come from the box art (stable while tiles bounce and captions pop up
  // under them); a row without pictures uses its whole box
  const vTop = Math.max(base.art ? base.top + base.art[0] : base.top, 0);
  const vBot = Math.min(base.art ? base.top + base.art[1] : base.bottom, H);
  // Settings: "Fixed Button Size" gives every row the same arrow; the Game Row sliders move and
  // resize the arrows on rows that follow box art (the main game row).
  const game = !!base.art && gameRows.has(t);
  let h = Math.min(Math.max((vBot - vTop) * ARROW_FIT, ARROW_MIN_H), ARROW_MAX_H);
  if (current.arrowFixed) h = ARROW_FIXED_H;
  else if (game) h = Math.max(40, (h * current.gameArrowHeight) / 100);
  const c = (vTop + vBot) / 2 - (game ? current.gameArrowOffset : 0); // slider right (+) = up
  const d0 = Math.max(c - h / 2, 0);
  const d1 = Math.min(c + h / 2, H);
  const gap = current.arrowFlush ? 0 : 6;
  const edgeL = Math.max(sr.left, 0);
  const edgeR = Math.min(sr.right, W);
  // Flush setting: a row that stops a little short of the screen edge (most rows other than the
  // main game row sit inside some margin) still gets its arrow against the screen edge, as a tab.
  const snap = W * 0.25;
  const lx = current.arrowFlush && edgeL <= snap ? 0 : edgeL + gap;
  const rx = current.arrowFlush && W - edgeR <= snap ? W - ARROW_W : edgeR - gap - ARROW_W;
  // Check what covers the row a little way *inside* the row (the very edge can be padding that
  // belongs to another element), measured from the row's own edge, not from the arrow, which may
  // sit outside the row.
  const l = d1 > d0 ? visibleBand(doc, t, edgeL + gap + ARROW_W + 40, d0, d1, H) : null;
  const r = d1 > d0 ? visibleBand(doc, t, edgeR - gap - ARROW_W - 40, d0, d1, H) : null;
  return { vw: W, l, r, lx, rx };
}
// Keeps an arrow where it was when the new band differs by less than 24 px (a hovered tile
// overlapping the arrow), unless the row really moved.
export function steadyBand(cand: [number, number] | null, old: [number, number] | null, fresh: boolean) {
  if (!cand || !old || fresh) return cand;
  return Math.abs(cand[0] - old[0]) < 24 && Math.abs(cand[1] - old[1]) < 24 ? old : cand;
}
// A lasting number for each row element (the React key of its arrows, so an arrow is not redrawn
// when its row changes from "shown because always visible" to "hovered" or back).
const rowIds = new WeakMap<HTMLElement, number>();
let nextRowId = 1;
export function rowKey(el: HTMLElement): number {
  let k = rowIds.get(el);
  if (!k) rowIds.set(el, (k = nextRowId++));
  return k;
}

// Tuning log for the arrows' placement: one line per newly measured row, at most 30 per session.
let arrowLogCount = 0;
export function logArrow(msg: string) {
  if (arrowLogCount++ < 30) logDebug(`arrow-row ${msg}`).catch(() => {});
}

// What the row arrows currently show: the vertical band and x of each arrow, and whether each is
// fading in (on) or out. Compared as JSON so React only re-renders when something really changed.
export type View = {
  vw: number; // width of the Steam window
  l: [number, number] | null;
  r: [number, number] | null;
  lOn: boolean; // false = fading out (nothing left to scroll that way)
  rOn: boolean;
  lx: number;
  rx: number;
};
