// Which of Steam's side menus (Steam menu on the left, Quick Access on the right) is open.
import { Router } from "@decky/ui";
import { Rec } from "./internals";
import { instanceWindow, steamInstances } from "./windows";

// Steam's internal id of the Quick Access side menu.
export const QAM_SIDE_MENU = 2; // SideMenu.QuickAccess
// "Distance to Side Edge" at which a left-corner dock clears Steam's open left-hand menu (measured on a
// Legion Go: 220 clears it, 240 leaves the whole first button clickable).
export const STEAM_MENU_CLEARANCE = 240;

// Is the Quick Access Menu open right now? Steam offers no documented way to ask, so two probes:
//  1. Steam's menu store, if it exposes which side menu is open (value 2 = Quick Access);
//  2. the panel itself: an element whose class mentions "QuickAccessMenu" that is really on screen
//     (when closed it is either removed or parked off the right edge).
// Which probe answered is logged with each click ("qam toggle ...") so a wrong guess can be fixed.
export function qamOpen(): { open: boolean; via: string } {
  try {
    const ms = (Router as unknown as {
      WindowStore?: { GamepadUIMainWindowInstance?: { MenuStore?: Rec } };
    }).WindowStore?.GamepadUIMainWindowInstance?.MenuStore;
    if (ms) {
      for (const k of ["m_eOpenSideMenu", "m_eOpenMenu", "OpenSideMenu", "eOpenSideMenu"]) {
        const v = ms[k];
        if (typeof v === "number") return { open: v === QAM_SIDE_MENU, via: `store.${k}=${v}` };
      }
    }
  } catch {
    /* fall through to the page probe */
  }
  try {
    const win = (Router as unknown as {
      WindowStore?: { GamepadUIMainWindowInstance?: { BrowserWindow?: Window } };
    }).WindowStore?.GamepadUIMainWindowInstance?.BrowserWindow;
    const doc = win?.document;
    if (doc && win) {
      for (const el of Array.from(doc.querySelectorAll<HTMLElement>('[class*="uickAccessMenu"]'))) {
        const r = el.getBoundingClientRect();
        const cs = win.getComputedStyle(el);
        if (r.width > 150 && r.left < win.innerWidth - 80 && r.right > win.innerWidth * 0.5 && cs.visibility !== "hidden" && parseFloat(cs.opacity) > 0.1) {
          return { open: true, via: "page" };
        }
      }
      return { open: false, via: "page" };
    }
  } catch {
    /* unknown */
  }
  return { open: false, via: "unknown" };
}

// Which of Steam's side menus is open according to Steam's menu store: 0 none, 1 the left-hand
// Steam menu, 2 Quick Access (QAM_SIDE_MENU). null if Steam does not tell.
export function openSideMenu(): number | null {
  try {
    const ms = (Router as unknown as {
      WindowStore?: { GamepadUIMainWindowInstance?: { MenuStore?: Rec } };
    }).WindowStore?.GamepadUIMainWindowInstance?.MenuStore;
    const v = ms?.m_eOpenSideMenu;
    return typeof v === "number" ? v : null;
  } catch {
    return null;
  }
}
// Which side menu is open in this window (0 none): its own menu store, else the main one's.
export function sideMenuFor(win: Window): number {
  for (const inst of steamInstances()) {
    if (instanceWindow(inst) !== win) continue;
    const v = (inst.MenuStore as Rec | undefined)?.m_eOpenSideMenu;
    if (typeof v === "number" && v) return v;
  }
  return openSideMenu() ?? 0;
}
