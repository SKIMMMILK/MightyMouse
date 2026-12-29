// Hiding things while Steam's on-screen keyboard is up.
// WHY: the keyboard must always win over our buttons (they would sit on top of its keys).
// HOW: the keyboard counts as "up" when Steam's own flag says so (kbFlag) or a keyboard is visible
// in the page (keyboardInDom). While it is up the row arrows are hidden, and the dock is hidden only
// if it overlaps the keyboard (so it stays usable, e.g. to put the keyboard away). The clock button
// stays. If the flag says "up" but the keyboard's position is unknown, the dock hides to be safe.
// Each change is written to the plugin log ("overlay kb ...").
// (A third signal, "we just opened it and the text field still has focus", was removed: it kept the
// dock hidden after the keyboard had closed, until something else was clicked.)
// IN A GAME (22a): Steam gives every running game a window of its own ("SP Overlay: ..."), drawn over the game,
// with its own copy of our docks, its own keyboard manager and its own menus. When the keyboard is needed in the
// game that whole window is shown, docks included, though they cannot be used. So in a game's window, while the
// keyboard is up and neither the Steam menu nor Quick Access is open, every dock hides. Big Picture's own window
// (also while a game is still loading) always keeps the usual rule: hidden only where the keyboard covers it.
// A real log showed the main window's keyboard flag stays false for a game's keyboard, so there every Steam
// window's flag is read, and the page is always scanned too.
import { useState } from "react";
import { useSafeEffect } from "../core/safe-effect";
import { logDebug } from "../core/backend";
import { MAX_DOCKS } from "../core/settings";
import { Rec, steamPath } from "../steam/internals";
import { findVkm, followKbFlag, kbFlag, keyboardInDom } from "../steam/keyboard";
import { instanceWindow, isGameWindow, runningGameId, steamInstances } from "../steam/windows";
import { sideMenuFor } from "../steam/side-menus";
import { lastDockRects } from "../features/docks/layout";

// For the log: what each Steam window says about its keyboard and menu.
function instanceNotes(): string {
  return steamInstances()
    .map((x) => {
      try {
        const w = instanceWindow(x) as Window | undefined;
        return `${w?.document?.title || "?"}:kb=${String(kbFlag(x.VirtualKeyboardManager as Rec | undefined))},menu=${String((x.MenuStore as Rec | undefined)?.m_eOpenSideMenu)}`;
      } catch {
        return "?";
      }
    })
    .join("; ");
}
const KB_GONE_WAIT = 700; // ms: after a game's keyboard goes, Steam's window still shows while it fades away

// Returns whether the keyboard is up (hides the row arrows) and whether the dock must hide.
export function useOverlayHidden(doc: Document | null): { hidden: boolean; dockHidden: boolean[] } {
  const [state, setState] = useState({ hidden: false, dockHidden: [false, false, false, false] });
  useSafeEffect(() => {
    const win = doc?.defaultView;
    if (!doc || !win) return undefined;
    let kbSince = 0;
    let was = "";
    let n = 0;
    let domRect: DOMRect | null = null;

    let notes = "";
    let notesLeft = 40;
    let overGameUntil = 0; // a game's window: keep the docks away until then, though the keyboard has just gone
    let busy = false;
    const followed = new Map<unknown, () => void>(); // keyboard managers whose flag is followed

    const tick = () => {
      if (busy) return;
      busy = true;
      try {
        look();
      } finally {
        busy = false;
      }
    };
    const look = () => {
      const inGame = isGameWindow(win);
      // in a game's window a change of any Steam window's flag is acted on at once, before the window is drawn
      if (inGame)
        for (const x of steamInstances()) {
          const v = x.VirtualKeyboardManager as Rec | undefined;
          if (!v || followed.has(v)) continue;
          const stop = followKbFlag(v, tick);
          followed.set(v, stop ?? (() => {}));
          logDebug(`game window: keyboard flag ${stop ? "followed" : "polled"}`).catch(() => {});
        }
      let flag = kbFlag(findVkm(win)?.vkm);
      if (inGame && flag !== true && steamInstances().some((x) => kbFlag(x.VirtualKeyboardManager as Rec | undefined) === true)) flag = true;
      // The page scan runs twice a second normally, but on every (faster) tick while the keyboard
      // is up, so the dock comes back as soon as the keyboard is put away.
      // When Steam's flag can be read and says "no keyboard", the scan is skipped altogether
      // (it only adds the keyboard's position, needed while it is up).
      if (flag === false && !inGame) domRect = null;
      else if (was.startsWith("true") || n++ % 2 === 0) domRect = keyboardInDom(doc, win);
      let kb = flag === true || !!domRect;
      // give up after 3 minutes in case a signal ever sticks
      if (kb) {
        if (!kbSince) kbSince = Date.now();
        if (Date.now() - kbSince > 180000) kb = false;
      } else {
        kbSince = 0;
      }
      // in a game's window with no Steam menu open: the keyboard alone is showing over the game, so no dock
      const menu = inGame && (kb || Date.now() < overGameUntil) ? sideMenuFor(win) : 0;
      if (kb && inGame && !menu) overGameUntil = Date.now() + KB_GONE_WAIT;
      // (just gone counts too, or the docks would flash up while Steam's window fades; a Steam menu ends the wait)
      const kbOverGame = inGame && !menu && Date.now() < overGameUntil;
      const root = doc.querySelector<HTMLElement>("[data-ma-root]");
      if (root) root.style.opacity = kbOverGame ? "0" : ""; // at once; the docks themselves go with the next redraw
      if (inGame && notesLeft > 0) {
        const now = `dom=${!!domRect} ${instanceNotes()}`;
        if (now !== notes) {
          notes = now;
          notesLeft--;
          logDebug(`game window: ${now}`).catch(() => {});
        }
      }
      // each dock: remember where it is while on screen; hidden while the keyboard covers it
      const dockHidden: boolean[] = [];
      for (let i = 0; i < MAX_DOCKS; i++) {
        const dEl = doc.querySelector<HTMLElement>(`[data-ma-dock="${i}"]`);
        if (dEl && dEl.style.visibility !== "hidden") {
          const r = dEl.getBoundingClientRect();
          if (r.width > 0) lastDockRects[i] = r;
        }
        let h = kb || kbOverGame;
        const d = lastDockRects[i];
        if (kb && domRect && d && !kbOverGame) {
          const k = domRect;
          const M = 8;
          h = !(d.right + M < k.left || d.left - M > k.right || d.bottom + M < k.top || d.top - M > k.bottom);
        }
        dockHidden.push(h);
      }
      const key = `${kb}/${dockHidden.join(",")}`;
      if (key !== was) {
        was = key;
        logDebug(
          `overlay kb ${kb ? "up" : "gone"} dockHidden=${dockHidden} flag=${String(flag)} dom=${!!domRect}` +
            (kb ? ` game=${runningGameId()} gameWindow=${inGame} menu=${menu} overGame=${kbOverGame} page=${steamPath()}` : "")
        ).catch(() => {});
      }
      setState((p) =>
        p.hidden === kb && p.dockHidden.join() === dockHidden.join() ? p : { hidden: kb, dockHidden }
      );
    };
    // 250 ms normally, 100 ms while the keyboard is up and in a game's window (so docks go before they are noticed)
    let timer = 0;
    const loop = () => {
      tick();
      timer = win.setTimeout(loop, was.startsWith("true") || isGameWindow(win) ? 100 : 250);
    };
    loop();
    doc.addEventListener("visibilitychange", tick); // a game's window being shown or put away
    return () => {
      win.clearTimeout(timer);
      doc.removeEventListener("visibilitychange", tick);
      followed.forEach((stop) => {
        try {
          stop();
        } catch {
          /* already gone */
        }
      });
    };
  }, [doc]);
  return state;
}
