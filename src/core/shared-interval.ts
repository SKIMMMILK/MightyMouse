// Timers shared by everything that polls at the same pace, and a hook that follows the window's size.
import { useState } from "react";
import { useSafeEffect } from "./safe-effect";
import { logDebug } from "./backend";

// One timer per window and period shared by every dock (D2): four docks used to run four of each of their
// timers (0.1 s menu-follow, 0.5 s bottom-bar check, 1 s probe); now each period is a single timer that calls
// every dock's check in turn, and stops when the last dock lets go.
const sharedTimers = new Map<string, { win: Window; id: number; fns: Set<() => void> }>();
export function sharedInterval(win: Window, ms: number, fn: () => void): () => void {
  let key = "";
  for (const [k, v] of sharedTimers) if (v.win === win && k.endsWith(`|${ms}`)) key = k;
  if (!key) {
    key = `${sharedTimers.size}-${Date.now()}|${ms}`;
    const fns = new Set<() => void>();
    const id = win.setInterval(() => fns.forEach((f) => f()), ms);
    sharedTimers.set(key, { win, id, fns });
  }
  const t = sharedTimers.get(key)!;
  t.fns.add(fn);
  return () => {
    t.fns.delete(fn);
    if (t.fns.size === 0) {
      win.clearInterval(t.id);
      sharedTimers.delete(key);
    }
  };
}

// Redraws the dock when its window's size or scale changes (a game's Steam window starts small and grows; a screen
// is plugged in). Without this a dock measured from the right or bottom edge stayed where the old size put it. The
// slow check is for a change that comes without a resize event.
export function useWindowSize(win: Window | null) {
  const [, redraw] = useState(0);
  useSafeEffect(() => {
    if (!win) return undefined;
    const now = () => `${win.visualViewport?.width || win.innerWidth}x${win.visualViewport?.height || win.innerHeight}@${win.devicePixelRatio}`;
    let was = now();
    redraw((n) => n + 1); // it may have changed between drawing and here
    const check = () => {
      const size = now();
      if (size === was) return;
      logDebug(`dock: window size ${was} -> ${size}`).catch(() => {});
      was = size;
      redraw((n) => n + 1);
    };
    const vv = win.visualViewport;
    win.addEventListener("resize", check);
    vv?.addEventListener("resize", check);
    const stop = sharedInterval(win, 500, check);
    return () => {
      win.removeEventListener("resize", check);
      vv?.removeEventListener("resize", check);
      stop();
    };
  }, [win]);
}
