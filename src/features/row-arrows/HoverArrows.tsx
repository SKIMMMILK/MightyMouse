// The row arrows: one long effect that follows the pointer and decides which row gets arrows.
import { FC, ReactNode, useRef, useState } from "react";
import { useSafeEffect } from "../../core/safe-effect";
import { current, useSettings } from "../../core/settings";
import {
  activeRowAt, haltMomentum, isScroller, isShown, logReject, markRowActive, rejectLogCount, rowActivity, scrollEl,
  setLastScroller,
} from "../rows/scrollers";
import { artBand, artNote, rememberedArt } from "../rows/box-art";
import { arrowPlacement, DEADBAND, END_HIDE_MS, logArrow, rowKey, steadyBand, View } from "./placement";
import { FadeArrow } from "./FadeArrow";
import { createAllRows } from "./all-rows";
import { createNavHider } from "./nav-hider";

// Scrolling while an arrow is held down (see HOLD_MS in FadeArrow.tsx).
const HOLD_SPEED = 0.85;
const HOLD_RAMP_S = 0.15;
const HOLD_STOP_S = 0.2;

// The ‹ › arrows that appear at the ends of whichever game row the mouse is over.
// Flow: mouse move -> find the row under the pointer (findAt) -> adopt it -> measure() places the arrows.
// Many details exist to prevent flicker: DEADBAND (ignore a hovered tile lifting), keeping the previous
// position mid-animation, END_HIDE_MS (fade at row ends) and the grace period after clicks/drags.
export const HoverArrows: FC<{ doc: Document }> = ({ doc }) => {
  const s = useSettings();
  const arrowsOn = s.navAll && s.arrows; // the Mouse Navigation section switch and the arrows' own
  const ref = useRef<HTMLDivElement>(null);
  const tRef = useRef<HTMLElement | null>(null);
  const ptr = useRef<{ x: number; y: number } | null>(null);
  const graceUntil = useRef(0);
  const lastKey = useRef("");
  const lastView = useRef<View | null>(null);
  const lastLeft = useRef(0);
  const lastArtKey = useRef("");
  const lastVScroll = useRef(0);
  const settle = useRef({ adoptAt: 0, left: NaN, until: 0, timer: 0 });
  const suppressUntil = useRef(0);
  const rowV = useRef<{ top: number; bottom: number; art: [number, number] | null; artAt: number } | null>(null);
  // When each arrow's direction ran out of content (null = still has content, 0 = was already at the end)
  const endSince = useRef<{ l: number | null; r: number | null }>({ l: null, r: null });
  const [view, setView] = useState<View | null>(null);
  // "Arrows on All Rows Always Visible": the arrows of every other row on screen
  const [extras, setExtras] = useState<{ el: HTMLElement; v: View }[]>([]);
  // Keyboard or controller navigation hides all arrows until the mouse really moves again, so
  // the arrows never sit over tiles that are being navigated without the mouse.
  const [navHidden, setNavHidden] = useState(false);
  const navHiddenRef = useRef(false);

  useSafeEffect(() => {
    const win = doc.defaultView;
    if (!win || !arrowsOn) {
      tRef.current = null;
      lastKey.current = "";
      setView(null);
      setExtras([]);
      return undefined;
    }
    let raf = 0;
    let raf2 = 0;

    let lastMeasureAt = 0;
    let lastFindAt = 0;

    const allRows = createAllRows(doc, win, { tRef, suppressUntil, lastVScroll, rowV, lastView }, setExtras);
    const { update: updateExtras, handOver, state: extraState } = allRows;
    const { pointerActive, pointerMoved, onKeyNav, onPadNav, onFocusNav } = createNavHider(doc, ref, navHiddenRef, setNavHidden);
    const measure = () => {
      const t = tRef.current;
      if (!t) return;
      lastMeasureAt = Date.now();
      const W = win.innerWidth;
      const sr = t.getBoundingClientRect();
      const now = Date.now();
      const visible = (can: boolean, k: "l" | "r") => {
        if (can) {
          endSince.current[k] = null;
          return true;
        }
        const since = endSince.current[k];
        if (since === null) {
          endSince.current[k] = now; // just hit the end: linger briefly, then hide
          return true;
        }
        return now - since < END_HIDE_MS;
      };
      let showL = visible(t.scrollLeft > 4, "l");
      let showR = visible(t.scrollLeft < t.scrollWidth - t.clientWidth - 4, "r");
      // A page that has just opened slides into place: while a newly found row's left edge is still
      // moving, the arrows stay hidden (they would shiver sideways), and appear once it has stopped.
      const st = settle.current;
      if (now - st.adoptAt < 1500) {
        // first look at a new row: wait one short beat, so a row that is still sliding is caught
        if (Number.isNaN(st.left)) st.until = now + 80;
        else if (Math.abs(sr.left - st.left) > 1) st.until = now + 120;
        st.left = sr.left;
        if (now < st.until) {
          showL = false;
          showR = false;
          win.clearTimeout(st.timer);
          st.timer = win.setTimeout(() => measure(), 60);
        }
      }

      const commit = (v: View) => {
        lastView.current = v;
        const key = JSON.stringify(v);
        if (key !== lastKey.current) {
          lastKey.current = key;
          setView(v);
        }
      };

      // The arrows are placed from the row's own box, but that box wobbles when a tile is hovered
      // (it lifts / grows). So the position is only re-taken when the row really moved: a vertical
      // page scroll, or a jump bigger than DEADBAND.
      const vscroll = now - lastVScroll.current < 300;
      const scrolling =
        now < Math.max(graceUntil.current, rowActivity.until) || Math.abs(t.scrollLeft - lastLeft.current) > 0.5;
      lastLeft.current = t.scrollLeft;
      const prev = lastView.current;
      let base = rowV.current;
      const moved =
        !base || Math.abs(sr.top - base.top) > DEADBAND || Math.abs(sr.bottom - base.bottom) > DEADBAND;
      if (!base || vscroll || moved) {
        // the picture offsets are re-read only when the row is new or really moved; during a plain
        // page scroll the old offsets still hold (and re-reading them every frame would be costly)
        const reread = !base || (moved && !vscroll);
        base = {
          top: sr.top,
          bottom: sr.bottom,
          art: reread ? rememberedArt(t, sr, artBand(win, t)) : base?.art ?? null,
          artAt: reread ? now : base?.artAt ?? now,
        };
        rowV.current = base;
      } else if (scrolling && prev) {
        // mid scroll animation Steam shuffles layers: keep the previous position until it settles
        commit({ ...prev, lOn: showL, rOn: showR });
        return;
      }

      // Pictures that had not loaded when the row was first measured: look again, at most once a second
      if (!base.art && now - base.artAt > 1000 && !scrolling) {
        base.art = rememberedArt(t, sr, artBand(win, t));
        base.artAt = now;
        if (base.art) base.top = sr.top;
      }
      // Height and position come from the box art (stable while tiles bounce and captions pop up
      // under them); a row without pictures uses its whole box
      // When the picture band is first found, or changes, the arrow takes it at once (the smoothing
      // below must not hold on to an earlier position measured from the whole row box).
      const artKey =
        (base.art ? `${Math.round(base.art[0])},${Math.round(base.art[1])}` : "none") +
        `|${current.arrowFixed}|${current.gameArrowOffset}|${current.gameArrowHeight}`;
      const artChanged = artKey !== lastArtKey.current;
      if (artChanged) {
        lastArtKey.current = artKey;
        logArrow(
          `art=${artKey} (${artNote}) rowTop=${Math.round(sr.top)} rowH=${Math.round(sr.height)} ` +
            `rowX=${Math.round(sr.left)}..${Math.round(sr.right)} W=${W}`
        );
      }
      const g = arrowPlacement(doc, win, t, sr, base);
      const fresh = vscroll || moved || artChanged;
      commit({
        vw: g.vw,
        l: steadyBand(g.l, prev ? prev.l : null, fresh),
        r: steadyBand(g.r, prev ? prev.r : null, fresh),
        lOn: showL,
        rOn: showR,
        lx: g.lx,
        rx: g.rx,
      });
    };
    const clear = () => {
      handOver(tRef.current);
      tRef.current = null;
      lastKey.current = "";
      lastView.current = null;
      rowV.current = null;
      lastArtKey.current = "";
      setView(null);
      updateExtras();
    };
    const adopt = (el: HTMLElement) => {
      if (Date.now() < suppressUntil.current) return; // a page is opening: stay hidden
      const same = tRef.current === el;
      if (!same) {
        handOver(tRef.current);
        lastView.current = null;
        rowV.current = null;
        lastArtKey.current = "";
        settle.current.adoptAt = Date.now();
        settle.current.left = NaN;
        settle.current.until = 0;
        // New row: an arrow for a direction that has nothing in it never appears
        endSince.current = {
          l: el.scrollLeft > 4 ? null : 0,
          r: el.scrollLeft < el.scrollWidth - el.clientWidth - 4 ? null : 0,
        };
        // A row that already shows its arrows (always visible): take them over as they are, with
        // no settling pause, so they do not blink when the mouse arrives.
        const ex = extraState.get(el);
        if (current.arrowsAll && ex?.view) {
          lastView.current = ex.view;
          rowV.current = { top: ex.top, bottom: ex.bottom, art: ex.art, artAt: ex.artAt };
          settle.current.adoptAt = 0;
        }
      }
      tRef.current = el;
      setLastScroller(el);
      // measure() reads layout and probes the page several times; if this row was measured a
      // moment ago (the mouse is just wandering over the same row) there is nothing new to learn.
      if (!same || Date.now() - lastMeasureAt > 120) measure();
      if (!same) updateExtras();
    };
    // Finds the row under a point, looking *through* our own arrows.
    const findAt = (x: number, y: number): HTMLElement | null => {
      for (const hit of doc.elementsFromPoint(x, y)) {
        if (ref.current?.contains(hit)) continue;
        let el: HTMLElement | null = hit as HTMLElement;
        while (el && el !== doc.body) {
          if (isScroller(win, el)) return el;
          if (rejectLogCount < 40 && isScroller(win, el, true)) logReject(win, el);
          el = el.parentElement;
        }
        return null; // the topmost non-arrow element decides
      }
      return null;
    };

    // Is the point on one of our arrow buttons, or in the gap between an arrow and the row it belongs
    // to (a flush arrow sits at the screen edge, which can be some way outside an inset row)?
    const overArrow = (x: number, y: number) => {
      const rowR = tRef.current?.getBoundingClientRect();
      for (const b of Array.from(ref.current?.querySelectorAll("button") ?? [])) {
        const r = b.getBoundingClientRect();
        let l = r.left;
        let rt = r.right;
        if (rowR) {
          if (r.right <= rowR.left) rt = Math.max(rt, rowR.left);
          else if (r.left >= rowR.right) l = Math.min(l, rowR.right);
        }
        if (x >= l && x <= rt && y >= r.top && y <= r.bottom) return true;
      }
      return false;
    };

    const onMove = (e: MouseEvent) => {
      pointerMoved(e); // a real move (not a page scroll under a still mouse) shows hidden arrows again
      ptr.current = { x: e.clientX, y: e.clientY };
      // The pointer is on one of our own arrows: that counts as being on the row. (A flush arrow can
      // sit outside the row's box, at the screen edge; looking through it to the page behind would
      // drop the row, and the arrow would vanish just as it is clicked.)
      if (tRef.current && e.target instanceof Node && ref.current?.contains(e.target)) return;
      if (raf) return;
      raf = win.requestAnimationFrame(() => {
        raf = 0;
        const p = ptr.current;
        if (!p) return;
        if (tRef.current && overArrow(p.x, p.y)) return; // see above: our own arrow counts as the row
        // PERFORMANCE: working out which row is under the pointer is the costly part (it probes
        // the page and reads styles up the element tree). While the pointer stays inside the row
        // already adopted, that answer cannot have changed, so it is only re-checked ten times a
        // second instead of on every frame. Leaving the row triggers the full check immediately.
        const cur = tRef.current;
        if (cur && cur.isConnected && Date.now() - lastFindAt < 100) {
          const r = cur.getBoundingClientRect();
          if (p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom) return;
        }
        lastFindAt = Date.now();
        // while a row is animating Steam may stop hit-testing it, so fall back to the row we know about
        const el = findAt(p.x, p.y) ?? activeRowAt(p.x, p.y);
        if (el) adopt(el);
        else if (Date.now() >= Math.max(graceUntil.current, rowActivity.until)) clear();
      });
    };
    // Any scroll (page or row) re-clips the arrows straight away.
    const onScroll = (e: Event) => {
      // the page scrolled, not a row
      if (e.target !== tRef.current && !extraState.has(e.target as HTMLElement)) lastVScroll.current = Date.now();
      if (raf2 || (!tRef.current && !current.arrowsAll)) return;
      raf2 = win.requestAnimationFrame(() => {
        raf2 = 0;
        measure();
        updateExtras();
      });
    };
    // Keeps arrows glued to the row, and drops them when the page changes.
    const timer = win.setInterval(() => {
      updateExtras();
      const t = tRef.current;
      if (!t) return;
      const grace = Date.now() < Math.max(graceUntil.current, rowActivity.until);
      if (!t.isConnected || (!grace && !isShown(doc, t))) {
        const p = ptr.current;
        const el = p ? findAt(p.x, p.y) ?? activeRowAt(p.x, p.y) : null;
        if (el) adopt(el);
        else clear();
      } else {
        measure();
      }
    }, 300);
    const onVis = () => {
      if (doc.visibilityState === "hidden") clear();
    };
    // Clicking anything but our arrows (e.g. a game, which opens its page) hides them at once
    const onDown = (e: MouseEvent) => {
      pointerActive();
      if (e.button !== 0) return; // only a normal click can open a page; middle / right presses (drags) keep the arrows
      if (ref.current?.contains(e.target as Node)) return;
      suppressUntil.current = Date.now() + 900;
      clear();
    };

    // Shift + wheel (or a sideways wheel) scrolls the row too: same focus-ring clean-up
    const onWheel = (e: WheelEvent) => {
      pointerActive();
      if (!e.shiftKey && Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      const t = tRef.current;
      const a = doc.activeElement as HTMLElement | null;
      if (t && a && a !== doc.body && t.contains(a)) a.blur();
    };

    // The pointer "leaving" the window. On a desktop (KDE) the last few pixels at a screen edge can
    // report a leave even though the mouse is only pressed against the edge, which made the arrows
    // vanish there. So a leave next to an edge only hides the arrows if the mouse does not come
    // back within 1.5 s; a leave anywhere else hides them at once.
    let leaveTimer = 0;
    const onLeave = (e: MouseEvent) => {
      const E = 12;
      const nearEdge =
        e.clientX <= E || e.clientY <= E || e.clientX >= win.innerWidth - E || e.clientY >= win.innerHeight - E;
      if (!nearEdge) {
        clear();
        return;
      }
      win.clearTimeout(leaveTimer);
      leaveTimer = win.setTimeout(clear, 1500);
    };
    const onEnter = () => win.clearTimeout(leaveTimer);

    doc.addEventListener("mousemove", onMove);
    doc.addEventListener("mousemove", onEnter);
    doc.documentElement.addEventListener("mouseenter", onEnter);
    doc.addEventListener("mousedown", onDown, true);
    doc.addEventListener("wheel", onWheel, { capture: true, passive: true });
    doc.addEventListener("scroll", onScroll, true);
    doc.documentElement.addEventListener("mouseleave", onLeave);
    doc.addEventListener("visibilitychange", onVis);
    doc.addEventListener("keydown", onKeyNav, true);
    doc.addEventListener("vgp_onbuttondown", onPadNav, true);
    doc.addEventListener("focusin", onFocusNav, true);
    return () => {
      doc.removeEventListener("keydown", onKeyNav, true);
      doc.removeEventListener("vgp_onbuttondown", onPadNav, true);
      doc.removeEventListener("focusin", onFocusNav, true);
      doc.removeEventListener("mousemove", onMove);
      doc.removeEventListener("mousemove", onEnter);
      doc.removeEventListener("mousedown", onDown, true);
      doc.removeEventListener("wheel", onWheel, true);
      doc.removeEventListener("scroll", onScroll, true);
      doc.documentElement.removeEventListener("mouseleave", onLeave);
      doc.documentElement.removeEventListener("mouseenter", onEnter);
      win.clearTimeout(leaveTimer);
      doc.removeEventListener("visibilitychange", onVis);
      win.clearInterval(timer);
      if (raf) win.cancelAnimationFrame(raf);
      if (raf2) win.cancelAnimationFrame(raf2);
    };
  }, [arrowsOn, doc]);

  // Continuous scroll while an arrow is held (see HOLD_MS). The row is moved directly, frame by
  // frame, the same way a flicked middle-drag coasts (snapping and smooth scrolling switched off
  // meanwhile, put back afterwards).
  const holdRef = useRef<{ raf: number; release: boolean } | null>(null);
  const hold = (dir: -1 | 1, row?: HTMLElement) => {
    const t = row ?? tRef.current;
    const hovered = t === tRef.current;
    const win = t?.ownerDocument.defaultView;
    if (!t || !win) return;
    haltMomentum();
    if (holdRef.current) win.cancelAnimationFrame(holdRef.current.raf);
    const a = t.ownerDocument.activeElement as HTMLElement | null;
    if (a && a !== t.ownerDocument.body && t.contains(a)) a.blur();
    const saved = { snap: t.style.scrollSnapType, behavior: t.style.scrollBehavior };
    t.style.scrollSnapType = "none";
    t.style.scrollBehavior = "auto";
    t.scrollTo({ left: t.scrollLeft, behavior: "instant" as ScrollBehavior }); // stop any smooth scroll
    const speed = Math.max(t.clientWidth * HOLD_SPEED, 400); // px per second
    const st = { raf: 0, release: false };
    holdRef.current = st;
    let pos = t.scrollLeft;
    let v = 0;
    let last = win.performance.now();
    const doc = t.ownerDocument;
    const letGo = () => {
      st.release = true;
    };
    win.addEventListener("mouseup", letGo, true);
    win.addEventListener("blur", letGo);
    const end = () => {
      win.removeEventListener("mouseup", letGo, true);
      win.removeEventListener("blur", letGo);
      t.style.scrollSnapType = saved.snap;
      t.style.scrollBehavior = saved.behavior;
      if (holdRef.current === st) holdRef.current = null;
    };
    const step = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!t.isConnected || doc.visibilityState === "hidden") return end();
      if (st.release) v = Math.max(0, v - (speed / HOLD_STOP_S) * dt);
      else v = Math.min(speed, v + (speed / HOLD_RAMP_S) * dt);
      const max = t.scrollWidth - t.clientWidth;
      pos = Math.min(Math.max(pos + dir * v * dt, 0), max);
      t.scrollLeft = pos;
      if (hovered) graceUntil.current = Date.now() + 1500;
      markRowActive(t, 1500);
      const atEnd = dir < 0 ? pos <= 0 : pos >= max;
      if ((st.release && v <= 0) || atEnd) return end();
      st.raf = win.requestAnimationFrame(step);
    };
    st.raf = win.requestAnimationFrame(step);
  };

  const press = (dir: -1 | 1, row?: HTMLElement) => {
    const t = row ?? tRef.current;
    if (!t) return;
    if (t === tRef.current) graceUntil.current = Date.now() + 2000;
    haltMomentum(); // a row still coasting from a drag would otherwise overwrite the arrow's scroll
    setLastScroller(t);
    markRowActive(t, 2000);
    // A keyboard / gamepad focus ring on a tile in this row would stay put while the row moves
    // away from under it, so let go of that focus first (as clicking empty space would).
    const a = t.ownerDocument.activeElement as HTMLElement | null;
    if (a && a !== t.ownerDocument.body && t.contains(a)) a.blur();
    scrollEl(t, dir);
  };

  // Every arrow is keyed by its row, so a row's arrows stay the same buttons (no redraw, no blink)
  // when the row changes between hovered and always-visible.
  const arrowEls: ReactNode[] = [];
  const addArrows = (el: HTMLElement, v: View, row?: HTMLElement) => {
    const k = rowKey(el);
    for (const side of ["l", "r"] as const) {
      const band = v[side];
      if (!band) continue;
      const dir = side === "l" ? -1 : 1;
      arrowEls.push(
        <FadeArrow
          key={`${k}${side}`}
          side={side}
          left={side === "l" ? v.lx : v.rx}
          vw={v.vw}
          band={band}
          on={(side === "l" ? v.lOn : v.rOn) && !navHidden}
          shade={s.arrowShade}
          intensity={s.arrowIntensity}
          flat={s.arrowFlush}
          onPress={() => press(dir, row)}
          onHold={() => hold(dir, row)}
        />
      );
    }
  };
  if (arrowsOn) {
    for (const x of extras) if (x.el !== tRef.current) addArrows(x.el, x.v, x.el);
    if (view && tRef.current) addArrows(tRef.current, view);
  }

  return (
    <div
      ref={ref}
      style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 2147483646 }}
    >
      {arrowEls}
    </div>
  );
};
