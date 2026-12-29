// Keeping the page where it was while the Quick Access Menu opens and closes.
// Opening or closing the menu with a controller (or Ctrl+2) goes through Steam's focus handling: the
// selected tile is remembered and put back, so the page stays where it was. A mouse click leaves
// nothing selected, so on close Steam falls back to the first item and slowly scrolls the page to the
// top. Two measures, both only around a QAM open/close made by our own buttons:
//  1. if nothing is selected when our button opens the menu, a visible item in the middle of the page
//     is selected first (without scrolling), so Steam has something to return to;
//  2. as a backup, the page's scroll positions are noted, and if a noted scroller is thrown back
//     toward the top (the page may even be rebuilt meanwhile) it is put back.
// What happens is written to the log ("scroll-guard ...") so it can be tuned.
import { logDebug } from "../core/backend";
import { qamOpen } from "./side-menus";

const scrollGuard = {
  snap: [] as { el: HTMLElement; top: number; key: string }[],
  openPhase: false, // our button opened the menu and it is not known to be closed yet
  closeUntil: 0, // after the menu closed: jumps are undone until this time
  timer: 0, // watches for the menu closing
  fix: 0, // repeated undo during the closing window
  bound: null as Document | null,
  logged: 0,
};
// How long after the menu closes a jump toward the top is undone. The jump comes at once; the
// window is kept short, and any wheel / key / click of the user's own ends it early, so a real
// scroll to the top by the user is never undone.
const GUARD_MS = 1500;
function endGuardOnInput(e: Event) {
  const t = e.target as Element | null;
  if (t && typeof t.closest === "function" && t.closest("[data-ma-root]")) return; // our own buttons
  if (Date.now() < scrollGuard.closeUntil) {
    scrollGuard.closeUntil = 0;
    scrollGuard.bound?.defaultView?.clearInterval(scrollGuard.fix);
    if (!scrollGuard.openPhase) endFreeze();
  }
}
// at most 60 guard lines per session
function logGuard(msg: string) {
  if (scrollGuard.logged++ < 60) logDebug(`scroll-guard ${msg}`).catch(() => {});
}

// Short description of an element for the log.
function elDesc(el: Element | null): string {
  if (!el) return "none";
  const c = String((el as HTMLElement).className || "").trim().split(/\s+/).slice(0, 2).join(".");
  return `${el.tagName.toLowerCase()}${c ? "." + c : ""}`;
}

// Every scrolled-down vertical scroller of the page right now (a few at most).
function snapScroll(doc: Document): { el: HTMLElement; top: number; key: string }[] {
  const out: { el: HTMLElement; top: number; key: string }[] = [];
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>("*"))) {
    if (el.scrollTop > 40 && el.clientHeight > 100) {
      const cls = String(el.className || "").trim().split(/\s+/).filter(Boolean);
      out.push({ el, top: el.scrollTop, key: cls.length ? `${el.tagName.toLowerCase()}.${cls.map((c) => c.replace(/([^\w-])/g, "\\$1")).join(".")}` : "" });
      if (out.length >= 12) break;
    }
  }
  return out;
}

// The scroller a noted entry stands for: the same element, or (if the page was rebuilt) the first
// element now matching its tag and classes.
function liveScroller(doc: Document, s: { el: HTMLElement; key: string }): HTMLElement | null {
  if (s.el.isConnected) return s.el;
  if (!s.key) return null;
  try {
    for (const el of Array.from(doc.querySelectorAll<HTMLElement>(s.key))) {
      if (el.clientHeight > 100) return el;
    }
  } catch {
    /* odd class name */
  }
  return null;
}

// Puts back every noted scroller that was thrown toward the top. `strict` = only a jump all the way up.
function undoJumps(doc: Document, strict: boolean) {
  for (const s of scrollGuard.snap) {
    const el = liveScroller(doc, s);
    if (!el) continue;
    const jumped = strict ? el.scrollTop < 5 && s.top > 120 : s.top - el.scrollTop > 150;
    if (!jumped) continue;
    logGuard(`restore (freeze missed it) ${elDesc(el)} ${Math.round(el.scrollTop)} -> ${Math.round(s.top)}${el === s.el ? "" : " (page was rebuilt)"}`);
    el.scrollTo({ top: s.top, behavior: "instant" as ScrollBehavior });
  }
}

// Capturing scroll listener: reacts at once to a throw-to-the-top while the guard is active.
function onGuardScroll(e: Event) {
  const g = scrollGuard;
  // The jump comes the instant the menu closes, before the 250 ms watcher would notice. So the
  // first scroll event after a close switches to the closing window right here.
  if (g.openPhase && !qamOpen().open) {
    g.openPhase = false;
    g.closeUntil = Date.now() + GUARD_MS;
    freeze.until = Math.min(freeze.until, g.closeUntil);
    g.bound?.defaultView?.clearInterval(g.timer);
    logGuard("menu closed (seen at the jump)");
  }
  const closing = Date.now() < g.closeUntil;
  if (!closing && !g.openPhase) return;
  const doc = g.bound;
  if (!doc) return;
  if (closing && g.logged < 20 && e.target instanceof HTMLElement && !g.snap.some((x) => x.el === e.target)) {
    logGuard(`scroll on a scroller that was not noted: ${elDesc(e.target)} top=${Math.round(e.target.scrollTop)}`);
  }
  undoJumps(doc, !closing);
}

// ---- freezing scroll positions (stops Steam's jump before it happens) ----
// While a freeze is on, the chosen scrollers cannot be moved by anything but the user's own input:
//  - Steam's "bring the selected item into view" (scrollIntoView, or focus() without preventScroll)
//    is skipped for items inside a frozen scroller;
//  - the scroller's own scrollTo / scrollBy / scroll calls lose the frozen direction, and (for up/down)
//    direct writes to scrollTop are ignored.
// Nothing is changed outside a freeze: the hooks pass everything straight through. They are removed
// again when the plugin unloads.
export const freeze = {
  until: 0,
  els: new Map<HTMLElement, "x" | "y">(),
  hooked: [] as { win: Window; siv: (this: Element, ...a: unknown[]) => void; focus: (this: HTMLElement, o?: FocusOptions) => void }[],
  timer: 0,
};
function freezeActive() {
  return Date.now() < freeze.until && freeze.els.size > 0;
}
// Is the element inside (or itself) a frozen scroller?
function insideFrozen(el: Element): boolean {
  for (const f of freeze.els.keys()) if (f.contains(el)) return true;
  return false;
}
// Installs the scrollIntoView / focus hooks in a Steam window (once).
function hookWindow(win: Window) {
  if (freeze.hooked.some((h) => h.win === win)) return;
  const W = win as unknown as { Element: typeof Element; HTMLElement: typeof HTMLElement };
  const siv = W.Element.prototype.scrollIntoView as (this: Element, ...a: unknown[]) => void;
  const focus = W.HTMLElement.prototype.focus as (this: HTMLElement, o?: FocusOptions) => void;
  W.Element.prototype.scrollIntoView = function (this: Element, ...a: unknown[]) {
    if (freezeActive() && insideFrozen(this)) return;
    return siv.apply(this, a);
  } as typeof Element.prototype.scrollIntoView;
  W.HTMLElement.prototype.focus = function (this: HTMLElement, o?: FocusOptions) {
    if (freezeActive() && insideFrozen(this)) return focus.call(this, { ...(o || {}), preventScroll: true });
    return focus.call(this, o);
  };
  freeze.hooked.push({ win, siv, focus });
}
// Removes the hooks (plugin unload).
export function unhookAll() {
  for (const h of freeze.hooked) {
    try {
      const W = h.win as unknown as { Element: typeof Element; HTMLElement: typeof HTMLElement };
      W.Element.prototype.scrollIntoView = h.siv as typeof Element.prototype.scrollIntoView;
      W.HTMLElement.prototype.focus = h.focus;
    } catch {
      /* window gone */
    }
  }
  freeze.hooked = [];
  unfreezeAll();
}
// Freezes one scroller in one direction.
function freezeEl(el: HTMLElement, axis: "x" | "y") {
  const win = el.ownerDocument.defaultView;
  if (!win) return;
  hookWindow(win);
  if (freeze.els.has(el)) {
    if (freeze.els.get(el) !== axis) freeze.els.set(el, "y"); // both asked: y wins (we never move x by these calls)
    return;
  }
  freeze.els.set(el, axis);
  const P = (win as unknown as { Element: typeof Element }).Element.prototype;
  const st = Object.getOwnPropertyDescriptor(P, "scrollTop");
  const active = () => freezeActive() && freeze.els.has(el);
  const ax = () => freeze.els.get(el);
  // keep only the direction that is not frozen
  const filter = (a: unknown[], rel: boolean): ScrollToOptions | null => {
    let o: ScrollToOptions;
    if (typeof a[0] === "object" && a[0]) o = { ...(a[0] as ScrollToOptions) };
    else o = { left: a[0] as number, top: a[1] as number };
    if (ax() === "y") delete o.top;
    else delete o.left;
    if (o.left === undefined && o.top === undefined) return null;
    void rel;
    return o;
  };
  const wrap = (name: "scrollTo" | "scroll" | "scrollBy") => {
    const orig = P[name] as (this: Element, o?: ScrollToOptions) => void;
    (el as unknown as Record<string, unknown>)[name] = (...a: unknown[]) => {
      if (!active()) return orig.apply(el, a as [ScrollToOptions]);
      const o = filter(a, name === "scrollBy");
      if (o) orig.call(el, o);
    };
  };
  wrap("scrollTo");
  wrap("scroll");
  wrap("scrollBy");
  if (axis === "y" && st?.get && st.set) {
    Object.defineProperty(el, "scrollTop", {
      configurable: true,
      get: () => st.get!.call(el),
      set: (v: number) => {
        if (!active() || ax() !== "y") st.set!.call(el, v);
      },
    });
  }
}
// Lifts every freeze: the element-level overrides are removed so the elements are untouched again.
function unfreezeAll() {
  for (const el of freeze.els.keys()) {
    const r = el as unknown as Record<string, unknown>;
    delete r.scrollTo;
    delete r.scroll;
    delete r.scrollBy;
    delete r.scrollTop;
  }
  freeze.els.clear();
  freeze.until = 0;
}
// Freezes the given scrollers for `ms` (extending a running freeze), then lifts it.
export function freezeFor(win: Window, items: [HTMLElement, "x" | "y"][], ms: number) {
  for (const [el, axis] of items) freezeEl(el, axis);
  freeze.until = Math.max(freeze.until, Date.now() + ms);
  win.clearTimeout(freeze.timer);
  freeze.timer = win.setTimeout(function check() {
    if (Date.now() >= freeze.until) unfreezeAll();
    else freeze.timer = win.setTimeout(check, freeze.until - Date.now() + 5);
  }, ms + 5);
}
// Ends any freeze now (the user's own wheel / key / click).
function endFreeze() {
  if (freeze.els.size) unfreezeAll();
}
// The scrollers that move a given element up/down: its scrollable ancestors and the page itself.
export function verticalScrollersOf(el: HTMLElement): HTMLElement[] {
  const win = el.ownerDocument.defaultView;
  const out: HTMLElement[] = [];
  if (!win) return out;
  for (let p = el.parentElement; p && p !== el.ownerDocument.body; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight + 20) {
      const oy = win.getComputedStyle(p).overflowY;
      if (oy === "auto" || oy === "scroll" || oy === "overlay") out.push(p);
    }
  }
  const se = el.ownerDocument.scrollingElement as HTMLElement | null;
  if (se && !out.includes(se)) out.push(se);
  return out;
}

// Called when our button (clock, dock, chord) opens or closes the menu: `closing` = it was open.
export function armScrollGuard(doc: Document | null, closing: boolean) {
  const win = doc?.defaultView;
  if (!doc || !win) return;
  const g = scrollGuard;
  try {
    if (g.bound !== doc) {
      doc.addEventListener("scroll", onGuardScroll, true);
      for (const t of ["wheel", "keydown", "mousedown"]) doc.addEventListener(t, endGuardOnInput, { capture: true, passive: true });
      g.bound = doc;
    }
    win.clearInterval(g.timer);
    win.clearInterval(g.fix);
    const startFix = () => {
      // The page may be scrolled back slowly, or rebuilt, a good while after the close: keep checking.
      const until = g.closeUntil;
      let ticks = 0;
      g.fix = win.setInterval(() => {
        if (Date.now() > until || ++ticks > 20) win.clearInterval(g.fix);
        else undoJumps(doc, false);
      }, 120);
    };
    if (closing) {
      if (!g.openPhase) g.snap = snapScroll(doc); // it was opened some other way: note the page now
      freezeFor(win, g.snap.map((x) => [x.el, "y"] as [HTMLElement, "x" | "y"]), 0);
      freeze.until = Date.now() + GUARD_MS; // (replaces the long freeze set when it opened)
      logGuard(`close by button: froze ${g.snap.length} scroller(s) ${g.snap.map((x) => `${elDesc(x.el)}@${Math.round(x.top)}`).join(" ")}`);
      g.openPhase = false;
      g.closeUntil = Date.now() + GUARD_MS;
      startFix();
      return;
    }
    g.snap = snapScroll(doc);
    g.openPhase = true;
    g.closeUntil = 0;
    // While the menu is open, and a moment after it closes, the page cannot be moved by Steam: when it
    // goes back to the remembered game it selects it without scrolling to it.
    freezeFor(win, g.snap.map((x) => [x.el, "y"] as [HTMLElement, "x" | "y"]), 600000);
    logGuard(`open by button: froze ${g.snap.length} scroller(s) ${g.snap.map((x) => `${elDesc(x.el)}@${Math.round(x.top)}`).join(" ")}`);
    // watch for the menu closing by any means (controller, Ctrl+2, Escape): then keep guarding a while
    const started = Date.now();
    let seenOpen = false;
    g.timer = win.setInterval(() => {
      const open = qamOpen().open;
      if (open) seenOpen = true;
      if ((!open && seenOpen) || (!seenOpen && Date.now() - started > 2000) || Date.now() - started > 600000) {
        win.clearInterval(g.timer);
        g.openPhase = false;
        g.closeUntil = Date.now() + GUARD_MS;
        freeze.until = Math.min(freeze.until, g.closeUntil);
        logGuard("menu closed");
        startFix();
      }
    }, 250);
  } catch (e) {
    logGuard(`error ${String(e)}`); // the guard is a nicety: never let it break opening the menu
  }
}
