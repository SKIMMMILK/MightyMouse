// Keeps a dock on top and clickable whatever Steam opens around it.
import { useRef, useState } from "react";
import { editing, oursAt } from "../experimental";
import { useSafeEffect } from "../../core/safe-effect";
import { logDebug } from "../../core/backend";
import { current, dockCfg } from "../../core/settings";
import { sharedInterval } from "../../core/shared-interval";
import { describeEl, otherSteamWindows, promoteToTopLayer } from "../../steam/windows";
import { openSideMenu, QAM_SIDE_MENU, STEAM_MENU_CLEARANCE } from "../../steam/side-menus";
import { NO_DOCK } from "./layout";

export type PanelRef = { readonly current: HTMLDivElement | null };

// Returns how far (px) the dock is moved right to clear Steam's open left-hand menu.
export function useDockStaysUsable(doc: Document, win: Window | null, enabled: boolean, index: number, panelRef: PanelRef): number {
  const [menuShift, setMenuShift] = useState(0);
  const shiftRef = useRef(0);
  // ---- keeping the dock usable when one of Steam's own panels is in front of it --------------
  // SYMPTOM (seen on the Legion Go): where the dock overlaps the left-hand "Steam" menu panel the
  // buttons are drawn on top but get no hover and ignore clicks (the right-hand Quick Access panel
  // is fine). The cause could not be seen from outside Steam, so several independent defences are
  // stacked, and what is going on is written to the log ("dock ..." lines) for the next round:
  //  1. TOP LAYER (see promoteToTopLayer): the overlay lives in the browser's top layer, which is
  //     painted AND hit-tested above every normal element whatever its z-index. This is the
  //     likeliest cure for a transparent panel/backdrop sitting in front of us. If something else
  //     is in front of the dock anyway (probed below), the overlay is re-promoted to the top.
  //  2. NO INERT: if Steam marks our overlay "inert" (which blocks hover and clicks while leaving
  //     it visible), the attribute is removed again.
  //  3. OWN HIT-TESTING: window-level listeners compare the pointer with each button's rectangle
  //     and, if the page would not deliver the event to the button, light the button up and turn
  //     the click into button.click(). The same listeners are attached to Steam's other windows
  //     (a panel in its own window) using screen coordinates instead of window coordinates.
  useSafeEffect(() => {
    if (!win || !enabled) return undefined; // nothing runs while the dock is switched off
    let hot: HTMLElement | null = null;
    let reassertedAt = 0;
    let inertLogged = false;
    let coveredLogs = 0;
    let blockedLogged = false;
    const setHot = (b: HTMLElement | null) => {
      if (hot === b) return;
      hot?.removeAttribute("data-hot");
      hot = b;
      hot?.setAttribute("data-hot", "1");
    };
    // The dock button under the pointer, but only when the event is not already going to it.
    const buttonAt = (e: MouseEvent): HTMLElement | null => {
      const panel = panelRef.current;
      if (!panel || panel.style.visibility === "hidden") return null;
      if (editing() || oursAt(e.target)) return null; // [features] our own surfaces get the mouse themselves
      const t = e.target as Node | null;
      const sameWin = !!t && t.ownerDocument === doc;
      if (sameWin && panel.contains(t)) return null; // normal path: the browser handles it
      // pointer position in this window's coordinates (from screen coordinates when the event
      // came from another window)
      const x = sameWin ? e.clientX : e.screenX - win.screenX;
      const y = sameWin ? e.clientY : e.screenY - win.screenY;
      for (const b of Array.from(panel.children) as HTMLElement[]) {
        if (b.tagName !== "BUTTON" || b.hasAttribute("data-yield")) continue; // giving way to Steam's bar
        if (b.hasAttribute("data-ma-off")) continue; // [features] scrolled out of view
        const r = b.getBoundingClientRect();
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
          return b;
        }
      }
      return null;
    };
    const onMove = (e: MouseEvent) => {
      const b = buttonAt(e);
      if (b && !blockedLogged) {
        // the pointer is over a dock button but the mouse goes to something else: name it, once
        blockedLogged = true;
        const r = b.getBoundingClientRect();
        logDebug(`dock ${index + 1}: blocked by ${describeEl(e.target as Element | null)} in ${(e.target as Node | null)?.ownerDocument === doc ? "this window" : "another Steam window"}; button at ${r.left},${r.top} (${r.width}x${r.height}), devicePixelRatio ${win.devicePixelRatio}`).catch(() => {});
      }
      setHot(b);
    };
    // presses and releases over a blocked button must not reach the panel underneath
    // (it would treat them as "click outside" and close itself)
    const swallow = (e: MouseEvent) => {
      if (e.button !== 0 || !e.isTrusted || !buttonAt(e)) return;
      e.stopPropagation();
      e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || !e.isTrusted) return;
      const b = buttonAt(e);
      if (!b) return;
      e.stopPropagation();
      e.preventDefault();
      b.click(); // runs the button's own React onClick
    };
    const EV_SWALLOW = ["mousedown", "mouseup", "pointerdown", "pointerup"];
    const attach = (w: Window) => {
      w.addEventListener("mousemove", onMove, true);
      EV_SWALLOW.forEach((t) => w.addEventListener(t, swallow as EventListener, true));
      w.addEventListener("click", onClick, true);
      return () => {
        try {
          w.removeEventListener("mousemove", onMove, true);
          EV_SWALLOW.forEach((t) => w.removeEventListener(t, swallow as EventListener, true));
          w.removeEventListener("click", onClick, true);
        } catch {
          /* the window is already gone */
        }
      };
    };
    const detachers = new Map<Window, () => void>();
    detachers.set(win, attach(win));

    // Steam's other windows (best effort: Steam keeps them in its popup manager)
    let windowsLogged = -1; // window count last logged
    const syncWindows = () => {
      const found = otherSteamWindows(win);
      for (const [w, off] of Array.from(detachers)) {
        if (w !== win && !found.includes(w)) {
          off();
          detachers.delete(w);
        }
      }
      for (const w of found) if (!detachers.has(w)) detachers.set(w, attach(w));
      if (found.length !== windowsLogged) {
        windowsLogged = found.length;
        const titles = found.map((w) => {
          try {
            return w.document.title || "?";
          } catch {
            return "?";
          }
        });
        logDebug(`dock: ${found.length} other Steam window(s) watched [${titles.join(", ")}]`).catch(() => {});
      }
    };
    syncWindows();

    // 4. MOVE ASIDE (the fallback that works whatever Steam does): while Steam's left-hand menu is
    //    open, a left-corner dock slides right until it clears the menu, and slides back when the
    //    menu closes. A real log showed that the menu takes the mouse input in that area without
    //    any of it reaching this window, so defences 1-3 above cannot see it.
    let lastSide: number | null | undefined;
    const followMenu = () => {
      const side = openSideMenu();
      if (side !== lastSide) {
        lastSide = side;
        logDebug(`dock: side menu = ${String(side)}`).catch(() => {});
      }
      const leftMenu = side !== null && side !== 0 && side !== QAM_SIDE_MENU;
      // Measured on a Legion Go: with "Distance to Side Edge" at STEAM_MENU_CLEARANCE the dock clears
      // Steam's menu at any resolution or aspect ratio (Steam scales the menu with the UI, as it does
      // the dock). So the dock is moved as if the setting were that, and not at all if it is more.
      let want = 0;
      const dc = dockCfg(current, index) ?? NO_DOCK;
      if (leftMenu && /left/i.test(dc.dockAnchor)) want = Math.max(0, STEAM_MENU_CLEARANCE - dc.dockX);
      if (want !== shiftRef.current) {
        shiftRef.current = want;
        setMenuShift(want);
      }
    };

    // Every second: undo "inert", and check that nothing foreign is on top of the first button.
    const probe = () => {
      const panel = panelRef.current;
      if (!panel) return;
      const root = panel.closest("[data-ma-root]") as HTMLElement | null;
      if (root?.hasAttribute("inert")) {
        root.removeAttribute("inert");
        if (!inertLogged) {
          inertLogged = true;
          logDebug("dock: Steam marked the overlay inert; removed it").catch(() => {});
        }
      }
      if (panel.style.visibility === "hidden") return;
      const b = panel.querySelector("button:not([data-ma-off])"); // [features] not one scrolled out of view
      if (!b || !root || editing()) return;
      const r = b.getBoundingClientRect();
      const top = doc.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)[0];
      if (top && !root.contains(top)) {
        // A full-screen cover (Steam's screen saver, a loading screen) is left alone: re-promoting
        // under it is pointless, and it kept the overlay busy while Steam sat idle. It must really cover
        // the whole screen: Steam's page area between its top and bottom bars once went above the overlay
        // and, at 80 % or more of the screen, was taken for such a cover, so the docks stayed behind it.
        const tr = top.getBoundingClientRect();
        const fullScreen = tr.width >= win.innerWidth - 2 && tr.height >= win.innerHeight - 2;
        if (!fullScreen && Date.now() - reassertedAt > 3000) {
          reassertedAt = Date.now();
          if (coveredLogs++ < 5) logDebug(`dock ${index + 1}: covered by ${describeEl(top)}; put back on top`).catch(() => {});
          promoteToTopLayer(root); // put the overlay back on top of whatever just went to the top layer
        }
      }
    };
    // Timers (kept cheap): following Steam's menu only reads one number, so it runs often to start
    // the slide promptly; the window list and the "is something on top of us" probe run rarely.
    // (shared with the other docks, see sharedInterval)
    const stopMenu = sharedInterval(win, 100, followMenu);
    let ticks = 0;
    const stopProbe = sharedInterval(win, 1000, () => {
      if (ticks++ % 2 === 0) syncWindows(); // every 2 s
      probe();
    });
    return () => {
      stopMenu();
      stopProbe();
      detachers.forEach((off) => off());
      detachers.clear();
      setHot(null);
    };
  }, [win, doc, enabled, index]);
  return menuShift;
}
