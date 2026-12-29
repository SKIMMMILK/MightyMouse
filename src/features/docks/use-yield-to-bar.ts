// A dock over Steam's bottom bar gives way to the bar's own buttons.
import { useSafeEffect } from "../../core/safe-effect";
import { logDebug } from "../../core/backend";
import { sharedInterval } from "../../core/shared-interval";
import { steamBarButtonAt, steamBarRect } from "../../steam/bottom-bar";
import { PanelRef } from "./use-stays-usable";

export function useYieldToSteamBar(doc: Document, win: Window | null, enabled: boolean, index: number, panelRef: PanelRef) {
  // Buttons over one of Steam's bottom-bar buttons give way (see steamBarButtonAt), checked twice a
  // second, as Steam's bar changes from page to page. What gives way to what is logged when it changes.
  useSafeEffect(() => {
    if (!win || !enabled) return undefined;
    let last = "";
    const POINTS = [[0.5, 0.5], [0.15, 0.2], [0.85, 0.2], [0.15, 0.8], [0.85, 0.8]];
    const check = () => {
      const panel = panelRef.current;
      if (!panel) return;
      const H = win.innerHeight;
      const hidden = panel.style.visibility === "hidden";
      const notes: string[] = [];
      // Only buttons in the bottom fifth can meet the bar. The bar is looked for once per check (and
      // only when such a button is showing), then only points inside it are examined.
      const buttons = Array.from(panel.children).filter((c) => c.tagName === "BUTTON") as HTMLElement[];
      const rects = buttons.map((b) => b.getBoundingClientRect());
      const low = rects.filter((r) => !hidden && r.width > 0 && r.bottom >= H * 0.8 && !buttons[rects.indexOf(r)].hasAttribute("data-ma-off")); // [features] (scrolled out of view)
      const bar = low.length ? steamBarRect(doc, win, low.map((r) => [r.left + r.width / 2, r.top + r.height / 2])) : null;
      buttons.forEach((b, i) => {
        const r = rects[i];
        let over: HTMLElement | null = null;
        if (bar && low.includes(r)) {
          for (const [fx, fy] of POINTS) {
            const x = r.left + r.width * fx;
            const y = r.top + r.height * fy;
            if (x < bar.left || x > bar.right || y < bar.top || y > bar.bottom) continue;
            over = steamBarButtonAt(doc, win, x, y);
            if (over) break;
          }
        }
        if (over) {
          if (!b.hasAttribute("data-yield")) b.setAttribute("data-yield", "1");
          notes.push(`${i + 1}:"${(over.textContent ?? "").trim().slice(0, 24)}"`);
        } else if (b.hasAttribute("data-yield")) b.removeAttribute("data-yield");
      });
      const key = notes.join(" ");
      panel.toggleAttribute("data-giving", key !== ""); // a backdrop then lets the mouse through too (CSS)
      if (key !== last) {
        last = key;
        logDebug(`dock ${index + 1}: buttons giving way to Steam's bottom bar: ${key || "none"}`).catch(() => {});
      }
    };
    check();
    const stop = sharedInterval(win, 500, check);
    return () => {
      stop();
      panelRef.current?.querySelectorAll("[data-yield]").forEach((e) => e.removeAttribute("data-yield"));
    };
  }, [win, doc, enabled, index]);
}
