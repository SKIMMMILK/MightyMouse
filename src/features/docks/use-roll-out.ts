// Roll-out docks: rolling out when the pointer reaches the hover spot, and back in when it leaves.
import { useRef, useState } from "react";
import { useSafeEffect } from "../../core/safe-effect";
import { current, dockCfg } from "../../core/settings";
import { layout, NO_DOCK } from "./layout";
import { PanelRef } from "./use-stays-usable";

// Docks just switched to roll-out in the panel: they show their roll-out once (see useDockRollOut's `hold`),
// after staying rolled in for ROLLOUT_PREVIEW_WAIT ms, so the roll-out is easy to see.
export const rollOutPreview = new Set<string>();
const ROLLOUT_PREVIEW_WAIT = 500;

// Roll-out ("hover") mode: open while the pointer is in the hot zone or on the dock, closed again
// rollDelay ms after it leaves. With a visible tab and "Roll Out Requires Click" (20j), only clicking the tab
// rolls it out (and clicking again rolls it back); it rolls back the same way, once the pointer has left the
// tab and the dock for rollDelay ms.
// Returns: open (rolled out), hold (true for a moment after switching to roll-out, so the dock is drawn rolled
// in first and its roll-out shows), and tabClick (for the tab's onClick).
export function useDockRollOut(doc: Document, win: Window | null, hover: boolean, index: number, panelRef: PanelRef) {
  const [open, setOpen] = useState(false);
  const [hold, setHold] = useState(false);
  const openRef = useRef(false);
  const timer = useRef(0);
  const setO = (v: boolean) => {
    openRef.current = v;
    setOpen(v);
  };
  // just switched to roll-out in the panel: drawn rolled in for a moment, then rolled out (the usual
  // transition), so it does not seem to jump to its new place
  useSafeEffect(() => {
    const id = current.docks[index]?.id;
    if (!win || !hover || !id || !rollOutPreview.has(id)) return undefined;
    rollOutPreview.delete(id);
    setHold(true);
    const t = win.setTimeout(() => {
      setHold(false);
      setO(true); // rolls back by the usual rule once the pointer moves away from the spot and the dock
    }, ROLLOUT_PREVIEW_WAIT);
    return () => {
      win.clearTimeout(t);
      setHold(false);
    };
  }, [hover, win, index]);
  // Hover mode: the hot zone is detected from pointer position (the zone itself
  // never captures clicks), and rolls back up after the pointer has been away a while.
  useSafeEffect(() => {
    if (!win || !hover) {
      openRef.current = false;
      setOpen(false);
      return;
    }
    const stop = () => {
      if (timer.current) {
        win.clearTimeout(timer.current);
        timer.current = 0;
      }
    };
    const onMove = (e: MouseEvent) => {
      const st = dockCfg(current, index) ?? NO_DOCK;
      const L = layout(st, win);
      const inZone =
        e.clientX >= L.zl - 4 && e.clientX <= L.zr + 4 && e.clientY >= L.zt - 4 && e.clientY <= L.zb + 4;
      const t = e.target as Node | null;
      const frame = panelRef.current?.closest("[data-ma-frame]") ?? panelRef.current; // [features] with a scrolling dock's arrows and trackbar
      const inPanel = !!t && !!frame && frame.contains(t);
      const byClick = st.tabShow && st.rollClick; // only a click on the tab rolls it out
      if (inPanel || (inZone && (openRef.current || !byClick))) {
        stop();
        if (!openRef.current) setO(true);
      } else if (openRef.current && !timer.current) {
        timer.current = win.setTimeout(() => {
          timer.current = 0;
          setO(false);
        }, st.rollDelay);
      }
    };
    doc.addEventListener("mousemove", onMove);
    return () => {
      doc.removeEventListener("mousemove", onMove);
      stop();
    };
  }, [doc, win, hover, index]);
  // the tab: with "Roll Out Requires Click" a click rolls out or back; otherwise it only rolls out
  const tabClick = () => {
    const st = dockCfg(current, index) ?? NO_DOCK;
    if (timer.current && win) {
      win.clearTimeout(timer.current);
      timer.current = 0;
    }
    setO(st.rollClick ? !openRef.current : true);
  };
  return { open, hold, tabClick };
}
