// Middle-mouse drag: slide a row like a finger on a touch screen. Also: letting go of Steam's selection when the
// wheel scrolls.
// A plain middle click is left alone (Steam uses it to highlight a tile without opening it).
// Only once the mouse actually moves with the button held does the row start to slide, and from
// then on the release is swallowed so it can't highlight or open anything.
import { oursAt } from "../experimental";
import { useSafeEffect } from "../../core/safe-effect";
import { freeze, freezeFor, verticalScrollersOf } from "../../steam/scroll-guard";
import { activeRowAt, markRowActive, rowAt, setHaltMomentum } from "./scrollers";

// Middle-mouse drag slides a row like a finger (with momentum). A plain middle click is passed
// through untouched; dragging starts after ~10 px, and its release is swallowed so nothing is opened.
const DRAG_START_PX = 10;

// Steam keeps its selected (focused) item in view: scroll the library with the wheel so that the
// selected game leaves the screen and Steam jerks the page back to it, again and again. When the
// wheel scrolls up or down, this lets go of the selection if it sits inside the area being scrolled
// (a middle or right click selects again as usual). Text fields are left alone. At most every 250 ms,
// and only on wheel events, so it costs nothing otherwise.
export function useWheelRelease(doc: Document | null) {
  useSafeEffect(() => {
    const win = doc?.defaultView;
    if (!doc || !win) return undefined;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.shiftKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // sideways: handled by the row arrows
      if (Date.now() - last < 250) return;
      const a = doc.activeElement as HTMLElement | null;
      if (!a || a === doc.body || a.closest("[data-ma-root]")) return;
      if (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable) return;
      // only when the selection is inside something that scrolls up/down under the pointer
      const hit = doc.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      let el: HTMLElement | null = hit;
      let scroller: HTMLElement | null = null;
      while (el && el !== doc.body) {
        if (el.scrollHeight > el.clientHeight + 20) {
          const oy = win.getComputedStyle(el).overflowY;
          if (oy === "auto" || oy === "scroll" || oy === "overlay") {
            scroller = el;
            break;
          }
        }
        el = el.parentElement;
      }
      if (!scroller || !scroller.contains(a)) return;
      last = Date.now();
      a.blur();
    };
    win.addEventListener("wheel", onWheel, { capture: true, passive: true });
    return () => win.removeEventListener("wheel", onWheel, { capture: true } as EventListenerOptions);
  }, [doc]);
}

export function useMiddleDrag(doc: Document | null, enabled: boolean) {
  useSafeEffect(() => {
    const win = doc?.defaultView;
    if (!doc || !win || !enabled) return undefined;
    let cand: HTMLElement | null = null; // row under a middle press that has not moved yet
    let row: HTMLElement | null = null; // row being dragged
    let pressing = false;
    let startX = 0;
    let startLeft = 0;
    let swallowUntil = 0;
    let raf = 0;
    let styled: { el: HTMLElement; snap: string; behavior: string } | null = null;
    const samples: { t: number; x: number }[] = [];

    const swallow = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };
    const unstyle = () => {
      if (styled) {
        styled.el.style.scrollSnapType = styled.snap;
        styled.el.style.scrollBehavior = styled.behavior;
        styled = null;
      }
    };
    const stopMomentum = () => {
      if (raf) win.cancelAnimationFrame(raf);
      raf = 0;
      if (!row) unstyle();
    };
    setHaltMomentum(stopMomentum);

    const startDrag = (el: HTMLElement) => {
      row = el;
      styled = { el, snap: el.style.scrollSnapType, behavior: el.style.scrollBehavior };
      el.style.scrollSnapType = "none"; // snapping and smooth scrolling would fight the drag
      el.style.scrollBehavior = "auto";
      const a = doc.activeElement as HTMLElement | null;
      if (a && a !== doc.body && el.contains(a)) a.blur(); // a highlight would be left behind as the row moves
    };
    const finish = () => {
      const r = row;
      if (pressing) freeze.until = Math.min(freeze.until, Date.now() + 250); // lift the press freeze shortly after release
      pressing = false;
      cand = null;
      row = null;
      if (!r) return;
      swallowUntil = Date.now() + 350;
      // coast a little after release, like a flicked finger
      let vel = 0;
      if (samples.length >= 2) {
        const first = samples[0];
        const last = samples[samples.length - 1];
        if (last.t - first.t > 0 && win.performance.now() - last.t < 100) {
          vel = (-(last.x - first.x) / (last.t - first.t)) * 16;
        }
      }
      if (Math.abs(vel) < 2) {
        unstyle();
        return;
      }
      const step = () => {
        const before = r.scrollLeft;
        r.scrollLeft = before + vel;
        vel *= 0.94;
        markRowActive(r, 1500);
        if (Math.abs(vel) > 0.5 && r.scrollLeft !== before) raf = win.requestAnimationFrame(step);
        else {
          raf = 0;
          unstyle();
        }
      };
      raf = win.requestAnimationFrame(step);
    };

    const onDown = (e: Event) => {
      const m = e as MouseEvent;
      if (oursAt(e.target)) return; // [features] a scrolling dock or an editor takes this drag itself
      if (m.button !== 1 || pressing) return; // (a press arrives as pointerdown and then mousedown)
      // look through whatever Steam puts over a row mid-animation, and remember the row we moved last
      const el = rowAt(doc, win, m.clientX, m.clientY) ?? activeRowAt(m.clientX, m.clientY);
      stopMomentum(); // grabbing a coasting row stops it
      if (!el) return;
      pressing = true;
      cand = el;
      // Steam selects the pressed tile and pulls it fully into view, which jerked the page and the
      // row. While the button is held the page cannot be moved up/down and Steam cannot move the
      // row: only our drag moves it (like Shift + wheel).
      if (e.type === "pointerdown" || !freeze.els.has(el)) {
        freezeFor(win, [...verticalScrollersOf(el).map((v) => [v, "y"] as [HTMLElement, "x" | "y"]), [el, "x"]], 60000);
      }
      startX = m.clientX;
      startLeft = el.scrollLeft;
      samples.length = 0;
      markRowActive(el);
    };
    const onMove = (e: MouseEvent) => {
      if (!pressing) return;
      if ((e.buttons & 4) === 0) {
        finish();
        return;
      }
      const dx = e.clientX - startX;
      if (!row) {
        // 10 px (was 5): a hand-held click often wobbles a few pixels, and a "drag" swallows the
        // release, which stopped plain middle clicks from highlighting a tile.
        if (Math.abs(dx) < DRAG_START_PX || !cand) return;
        startDrag(cand);
      }
      if (!row) return;
      row.scrollLeft = startLeft - dx;
      markRowActive(row);
      samples.push({ t: e.timeStamp, x: e.clientX });
      if (samples.length > 6) samples.shift();
    };
    const onUp = (e: Event) => {
      const m = e as MouseEvent;
      if (m.button !== 1) return;
      const swallowed = !!row || Date.now() < swallowUntil;
      if (swallowed) swallow(e); // after a drag, the release must do nothing
      if (pressing && (e.type === "pointerup" || e.type === "mouseup")) finish();
    };

    const down = ["pointerdown", "mousedown"];
    const up = ["pointerup", "mouseup", "auxclick", "click"];
    down.forEach((t) => win.addEventListener(t, onDown, true));
    up.forEach((t) => win.addEventListener(t, onUp, true));
    win.addEventListener("pointermove", onMove, true);
    win.addEventListener("mousemove", onMove, true);
    return () => {
      down.forEach((t) => win.removeEventListener(t, onDown, true));
      up.forEach((t) => win.removeEventListener(t, onUp, true));
      win.removeEventListener("pointermove", onMove, true);
      win.removeEventListener("mousemove", onMove, true);
      setHaltMomentum(() => {});
      row = null;
      stopMomentum();
      unstyle();
    };
  }, [doc, enabled]);
}
