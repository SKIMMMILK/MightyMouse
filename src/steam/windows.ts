// Steam's windows (Big Picture, the one over a running game) and the browser's top layer our overlay sits in.
import { Router } from "@decky/ui";
import { Rec } from "./internals";

// Puts the overlay into the browser's TOP LAYER (the Popover API; Chromium 114+). Things in the top
// layer are drawn and hit-tested above all normal elements regardless of z-index, so no Steam panel
// can sit in front of our buttons. Calling it again moves the overlay back above anything that
// entered the top layer after it. Where the API is missing nothing happens (z-index still applies).
export function promoteToTopLayer(el: HTMLElement | null) {
  if (!el) return;
  try {
    if (!el.hasAttribute("popover")) el.setAttribute("popover", "manual");
    const e = el as HTMLElement & { showPopover?: () => void; hidePopover?: () => void };
    if (typeof e.showPopover !== "function") return;
    if (el.matches(":popover-open")) e.hidePopover?.();
    e.showPopover();
  } catch {
    /* unsupported or refused: fall back to plain z-index */
  }
}

// Steam's other windows (menus, overlays...), found through Steam's popup manager. Every shape the
// manager is known to take is tried; anything unexpected is skipped.
export function otherSteamWindows(main: Window): Window[] {
  const out: Window[] = [];
  const add = (w: unknown) => {
    try {
      const x = w as Window | undefined;
      if (x && x !== main && x !== window && typeof x.addEventListener === "function" && !x.closed && !out.includes(x)) {
        out.push(x);
      }
    } catch {
      /* cross-origin or closed */
    }
  };
  // Steam's list of its UI windows
  try {
    const ws = (Router as unknown as { WindowStore?: Rec }).WindowStore;
    const list = (ws?.SteamUIWindows ?? []) as Rec[];
    for (const w of list) add(w?.BrowserWindow ?? w?.m_BrowserWindow);
  } catch {
    /* ignore */
  }
  // every window that has a gamepad-navigation tree (menus use these)
  try {
    const fnc = (window as unknown as Rec).FocusNavController as Rec | undefined;
    const ctxs = ((fnc?.m_rgAllContexts as Rec[]) ?? [fnc?.m_ActiveContext]).filter(Boolean) as Rec[];
    for (const c of ctxs) {
      for (const t of ((c.m_rgGamepadNavigationTrees as Rec[]) ?? [])) {
        const root = t?.m_Root as Rec | undefined;
        const el = (root?.m_element ?? root?.Element) as Element | undefined;
        add(el?.ownerDocument?.defaultView);
      }
    }
  } catch {
    /* ignore */
  }
  try {
    const pm = (window as unknown as Rec).g_PopupManager as Rec | undefined;
    let list: unknown[] = [];
    if (typeof pm?.GetPopups === "function") list = (pm.GetPopups as () => unknown[])();
    else if (pm?.m_mapPopups instanceof Map) list = Array.from((pm.m_mapPopups as Map<unknown, unknown>).values());
    for (const p of list) {
      const r = p as Rec | undefined;
      add(r?.window ?? r?.m_popup ?? r?.m_window ?? r);
    }
  } catch {
    /* ignore */
  }
  return out;
}
// A short name for an element in the log: tag, first two classes, and its size.
export function describeEl(el: Element | null): string {
  if (!el) return "nothing";
  const cls = typeof el.className === "string" ? el.className.split(/\s+/).filter(Boolean).slice(0, 2).join(".") : "";
  const r = el.getBoundingClientRect();
  return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""} (${Math.round(r.width)}x${Math.round(r.height)})`;
}
// The topmost element under a point that is not part of this plugin's overlay.
export function steamElementAt(doc: Document, x: number, y: number): HTMLElement | null {
  for (const el of doc.elementsFromPoint(x, y)) {
    if (!(el as HTMLElement).closest?.("[data-ma-root]")) return el as HTMLElement;
  }
  return null;
}

// Every Steam window instance: Big Picture's and the running games' overlay windows.
export function steamInstances(): Rec[] {
  const out: Rec[] = [];
  try {
    const ws = (Router as unknown as { WindowStore?: Rec }).WindowStore;
    for (const v of [ws?.GamepadUIMainWindowInstance, ws?.SteamUIWindows, ws?.OverlayWindows]) {
      const list = v && typeof (v as Rec)[Symbol.iterator as unknown as string] === "function" ? Array.from(v as Iterable<Rec>) : [v as Rec];
      for (const x of list) if (x && typeof x === "object" && !out.includes(x)) out.push(x);
    }
  } catch {
    /* whatever was found */
  }
  return out;
}
export function instanceWindow(inst: Rec): unknown {
  try {
    return inst.BrowserWindow ?? inst.m_BrowserWindow;
  } catch {
    return undefined;
  }
}
// Is this the window Steam draws over a running game (not Big Picture's own)?
export function isGameWindow(win: Window): boolean {
  try {
    if (/^SP Overlay/i.test(win.document.title)) return true;
    const ws = (Router as unknown as { WindowStore?: Rec }).WindowStore;
    const list = ws?.OverlayWindows as Iterable<Rec> | undefined;
    return !!list && Array.from(list).some((x) => instanceWindow(x) === win);
  } catch {
    return false;
  }
}

// The app id of the game that is running (0 if none), as Steam's own stores say.
export function runningGameId(): number {
  try {
    const r = (Router as unknown as { MainRunningApp?: { appid?: number | string } }).MainRunningApp;
    const id = Number(r?.appid ?? 0);
    if (id) return id;
  } catch {
    /* next */
  }
  try {
    const st = (window as unknown as { SteamUIStore?: { MainRunningAppID?: number | string } }).SteamUIStore;
    return Number(st?.MainRunningAppID ?? 0) || 0;
  } catch {
    return 0;
  }
}
