// "Arrows on All Rows Always Visible": arrows on every row on screen. It has its own state and is made once per run
// of the effect in HoverArrows.
import { current } from "../../core/settings";
import { isScroller, isShown, rowActivity } from "../rows/scrollers";
import { artBand, rememberedArt } from "../rows/box-art";
import { arrowPlacement, DEADBAND, rowKey, steadyBand, View } from "./placement";

// Many details exist to prevent flicker: DEADBAND (ignore a hovered tile lifting), keeping the previous
// position mid-animation, END_HIDE_MS (fade at row ends) and the grace period after clicks/drags.
// HoverArrows (below) is one long effect that follows the pointer; these two parts have their own state
// and are made once per run of it.
type ArrowRefs = {
  tRef: { current: HTMLElement | null };
  suppressUntil: { current: number };
  lastVScroll: { current: number };
  rowV: { current: { top: number; bottom: number; art: [number, number] | null; artAt: number } | null };
  lastView: { current: View | null };
};
// "Arrows on All Rows Always Visible": update() redraws the other rows' arrows (setExtras), handOver() keeps the
// arrows of the row the pointer leaves, state holds what is known about each row.
export function createAllRows(doc: Document, win: Window, k: ArrowRefs, setExtras: (x: { el: HTMLElement; v: View }[]) => void) {
  const { tRef, suppressUntil, lastVScroll, rowV, lastView } = k;
  // ---- "Arrows on All Rows Always Visible" ----
  // Every other row on screen gets the same arrows the hovered row gets (same size and position
  // rules, see arrowPlacement), kept up to date by the 300 ms timer and by scrolling. The hovered
  // row itself is still handled by measure() below, exactly as without this setting.
  type ExtraState = { top: number; bottom: number; art: [number, number] | null; artAt: number; left: number; view: View | null; checkedAt?: number };
  // D3: a row that has not moved, scrolled or been scrolled past is fully re-checked (is it covered, where its
  // arrows go) only about once a second instead of every 0.3 s; in between its arrows just stay. The price:
  // a menu sliding over such a row can take up to a second to hide its arrows.
  const RECHECK_STILL_MS = 900;
  const extraState = new Map<HTMLElement, ExtraState>();
  let rowList: HTMLElement[] = [];
  let lastRowScan = 0;
  let extrasKey = "";
  // The rows on screen that would get arrows when hovered (looked for at most once a second).
  const scanRows = (): HTMLElement[] => {
    const H = win.innerHeight;
    const found: HTMLElement[] = [];
    for (const el of Array.from(doc.querySelectorAll<HTMLElement>("div"))) {
      if (!isScroller(win, el)) continue;
      const r = el.getBoundingClientRect();
      if (r.bottom <= 0 || r.top >= H || el.closest("[data-ma-root]")) continue;
      found.push(el);
      if (found.length >= 12) break;
    }
    return found;
  };
  const updateExtras = () => {
    const now = Date.now();
    if (!current.arrowsAll || doc.visibilityState === "hidden" || now < suppressUntil.current) {
      if (!current.arrowsAll) {
        extraState.clear();
        rowList = [];
      }
      if (extrasKey) {
        extrasKey = "";
        setExtras([]);
      }
      return;
    }
    if (now - lastRowScan > 1000) {
      lastRowScan = now;
      rowList = scanRows();
    }
    const vscroll = now - lastVScroll.current < 300;
    const out: { el: HTMLElement; v: View }[] = [];
    for (const el of rowList) {
      if (el === tRef.current) continue;
      const still = extraState.get(el);
      if (still?.view && still.checkedAt && now - still.checkedAt < RECHECK_STILL_MS && !vscroll && el.isConnected) {
        const q = el.getBoundingClientRect();
        const quiet =
          Math.abs(q.top - still.top) <= DEADBAND &&
          Math.abs(q.bottom - still.bottom) <= DEADBAND &&
          Math.abs(el.scrollLeft - still.left) <= 0.5 &&
          !(rowActivity.el === el && now < rowActivity.until);
        if (quiet) {
          if (still.view.l || still.view.r) out.push({ el, v: still.view });
          continue;
        }
      }
      if (!el.isConnected || !isShown(doc, el)) {
        extraState.delete(el);
        continue;
      }
      const sr = el.getBoundingClientRect();
      const old = extraState.get(el);
      const moved = !old || Math.abs(sr.top - old.top) > DEADBAND || Math.abs(sr.bottom - old.bottom) > DEADBAND;
      // mid scroll animation Steam shuffles layers: keep the arrows where they were until it settles
      const scrolling =
        !!old && (Math.abs(el.scrollLeft - old.left) > 0.5 || (rowActivity.el === el && now < rowActivity.until));
      let st: ExtraState;
      if (!old || moved || vscroll) {
        const reread = !old || (moved && !vscroll);
        st = {
          top: sr.top,
          bottom: sr.bottom,
          art: reread || !old ? rememberedArt(el, sr, artBand(win, el)) : old.art,
          artAt: reread || !old ? now : old.artAt,
          left: el.scrollLeft,
          view: old?.view ?? null,
        };
        extraState.set(el, st);
      } else {
        st = old;
        if (!st.art && now - st.artAt > 1000 && !scrolling) {
          st.art = rememberedArt(el, sr, artBand(win, el));
          st.artAt = now;
          if (st.art) st.top = sr.top;
        }
      }
      st.left = el.scrollLeft;
      const lOn = el.scrollLeft > 4;
      const rOn = el.scrollLeft < el.scrollWidth - el.clientWidth - 4;
      let v: View;
      if (scrolling && st.view && !moved && !vscroll) v = { ...st.view, lOn, rOn };
      else {
        const g = arrowPlacement(doc, win, el, sr, st);
        const fresh = moved || vscroll;
        v = {
          vw: g.vw,
          l: steadyBand(g.l, st.view?.l ?? null, fresh),
          r: steadyBand(g.r, st.view?.r ?? null, fresh),
          lOn,
          rOn,
          lx: g.lx,
          rx: g.rx,
        };
      }
      st.view = v;
      st.checkedAt = now;
      if (v.l || v.r) out.push({ el, v });
    }
    const key = JSON.stringify(out.map((o) => [rowKey(o.el), o.v]));
    if (key !== extrasKey) {
      extrasKey = key;
      setExtras(out);
    }
  };
  // The row the mouse leaves keeps its arrows exactly where they were (no jump, no fade).
  const handOver = (el: HTMLElement | null) => {
    if (!el || !current.arrowsAll || !rowV.current || !lastView.current) return;
    extraState.set(el, { ...rowV.current, left: el.scrollLeft, view: lastView.current });
  };
  return { update: updateExtras, handOver, state: extraState };
}
