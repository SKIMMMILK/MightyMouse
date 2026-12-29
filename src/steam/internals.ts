// Small helpers for Steam's private objects, used all over this folder and by the features.
// Best effort: Steam can change any of this, so nothing here may throw.
import { callable, toaster } from "@decky/api";
import { Navigation, Router } from "@decky/ui";

type Nav = Record<string, ((...a: unknown[]) => void) | undefined>;
export const nav = () => Navigation as unknown as Nav;
export const go = (path: string) => () => nav().Navigate?.(path);
export const qamTab = (tab: number) => () => nav().OpenQuickAccessMenu?.(tab);
export const QAM_TABS: Record<string, number> = { "q-notif": 0, "q-settings": 4, "q-perf": 5, "q-music": 7, "q-help": 6, "q-decky": 999 };
// The React fiber of a DOM node (Steam's UI is React; the fiber holds the key Steam gave the element).
export function fiberOf(el: Element): { key?: unknown; return?: unknown } | null {
  const k = Object.keys(el).find((x) => x.startsWith("__reactFiber"));
  return k ? ((el as unknown as Record<string, unknown>)[k] as { key?: unknown; return?: unknown }) : null;
}
// A short Steam notification (used by the dock's screen reader, magnifier and audio buttons).
export function toast(title: string, body: string) {
  try {
    toaster.toast({ title, body, duration: 2500 });
  } catch {
    /* no toaster: the log still has it */
  }
}
// A settings message with one true/false field, encoded the way Steam expects it (protobuf, base64).
export function settingBool(field: number, on: boolean): string {
  const bytes: number[] = [];
  let tag = field * 8; // field number + wire type 0 (a number)
  while (tag > 0x7f) {
    bytes.push((tag & 0x7f) | 0x80);
    tag = Math.floor(tag / 128);
  }
  bytes.push(tag, on ? 1 : 0);
  return btoa(String.fromCharCode(...bytes));
}
export const isGameMode = callable<[], boolean>("is_game_mode");

// Steam's main window document, or null if Steam's window store cannot be reached.
export function mainDocument(): Document | null {
  try {
    return (
      (Router as unknown as {
        WindowStore?: { GamepadUIMainWindowInstance?: { BrowserWindow?: Window } };
      }).WindowStore?.GamepadUIMainWindowInstance?.BrowserWindow?.document ?? null
    );
  } catch {
    return null;
  }
}

// Shorthand for 'an object with unknown contents' (Steam's internals are untyped).
export type Rec = Record<string, unknown>;

// Calls obj[name](...args) if it is a function; never throws. Returns whether it was called.
export function callIf(obj: unknown, name: string, ...args: unknown[]): boolean {
  try {
    const f = (obj as Rec | null)?.[name];
    if (typeof f === "function") {
      (f as (...a: unknown[]) => unknown).apply(obj, args);
      return true;
    }
  } catch (e) {
    console.warn("[MightyMouse]", name, "failed", e);
  }
  return false;
}

// All property names of an object including inherited ones (for the diagnostic log).
export function protoNames(o: Rec): string[] {
  const out = new Set<string>(Object.keys(o));
  let p = Object.getPrototypeOf(o);
  for (let i = 0; p && p !== Object.prototype && i < 4; i++) {
    Object.getOwnPropertyNames(p).forEach((n) => out.add(n));
    p = Object.getPrototypeOf(p);
  }
  return Array.from(out);
}

// React props of an element and its ancestors (Steam's text fields keep their handlers there)
export function fiberProps(el: HTMLElement): Rec[] {
  const out: Rec[] = [];
  const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"));
  let f = key ? ((el as unknown as Rec)[key] as { memoizedProps?: Rec; return?: unknown } | null) : null;
  for (let i = 0; f && i < 25; i++) {
    if (f.memoizedProps) out.push(f.memoizedProps);
    f = (f.return as typeof f) ?? null;
  }
  return out;
}

// Steam's in-app route. window.location doesn't always follow it, so ask Steam's router too.
export function currentPath(win: Window): string {
  const parts: string[] = [];
  try {
    parts.push(win.location.pathname, win.location.hash);
  } catch {
    /* ignore */
  }
  try {
    const h = (Router as unknown as {
      WindowStore?: { GamepadUIMainWindowInstance?: { m_history?: { location?: { pathname?: string } } } };
    }).WindowStore?.GamepadUIMainWindowInstance?.m_history;
    parts.push(h?.location?.pathname ?? "");
  } catch {
    /* ignore */
  }
  return parts.join(" ");
}
// Steam's current page in its main window (for the log).
export function steamPath(): string {
  try {
    return (
      (Router as unknown as {
        WindowStore?: { GamepadUIMainWindowInstance?: { m_history?: { location?: { pathname?: string } } } };
      }).WindowStore?.GamepadUIMainWindowInstance?.m_history?.location?.pathname ?? ""
    );
  } catch {
    return "";
  }
}
