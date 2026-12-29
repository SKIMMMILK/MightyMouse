// Steam's own bottom bar (Menu, Select, Back...): where it is, and which of its buttons is under a point.
import { steamElementAt } from "./windows";

// ---- Steam's bottom bar comes first ----
// Steam's bottom bar holds its own buttons (confirm, back, the Steam menu...). A dock button placed over
// one of them gives way: it fades and lets the mouse through to Steam's button. The bar is found by its
// shape (full width, short, along the bottom edge) and its buttons as the clickable things inside it
// (a React click handler, or a pointer cursor), not by Steam's class names.
const CLICK_PROPS = ["onClick", "onMouseDown", "onMouseUp", "onPointerDown", "onPointerUp", "onActivate"];
function isClickable(win: Window, el: HTMLElement): boolean {
  const k = Object.keys(el).find((x) => x.startsWith("__reactProps"));
  const p = k ? ((el as unknown as Record<string, Record<string, unknown> | undefined>)[k] ?? null) : null;
  if (p && CLICK_PROPS.some((n) => typeof p[n] === "function")) return true;
  if (el.getAttribute("role") === "button") return true;
  try {
    return win.getComputedStyle(el).cursor === "pointer";
  } catch {
    return false;
  }
}
// Bar shape: at least 60% of the screen wide, at most 15% tall, touching the bottom edge.
const isBarShape = (r: DOMRect, W: number, H: number) => r.width >= W * 0.6 && r.height <= H * 0.15 && r.bottom >= H - 3;
// The rectangle of Steam's bottom bar, or null when there is none. Anything that wide always covers
// the screen's horizontal middle, so a look just above the bottom-centre normally finds it. In case
// that spot lets the mouse through (then the look sees past the bar), the given extra points (the
// middles of the dock's low buttons) are tried too.
export function steamBarRect(doc: Document, win: Window, extra: [number, number][]): DOMRect | null {
  const W = win.innerWidth;
  const H = win.innerHeight;
  for (const [x, y] of [[W / 2, H - 4] as [number, number], ...extra]) {
    for (let el = steamElementAt(doc, x, y), i = 0; el && el !== doc.body && i < 14; el = el.parentElement, i++) {
      const r = el.getBoundingClientRect();
      if (isBarShape(r, W, H)) return r;
    }
  }
  return null;
}
// The button of Steam's bottom bar under a point (looking through this plugin's own overlay), or null.
export function steamBarButtonAt(doc: Document, win: Window, x: number, y: number): HTMLElement | null {
  const W = win.innerWidth;
  const H = win.innerHeight;
  let button: HTMLElement | null = null;
  for (let el = steamElementAt(doc, x, y), i = 0; el && el !== doc.body && i < 14; el = el.parentElement, i++) {
    const r = el.getBoundingClientRect();
    if (isBarShape(r, W, H)) return button; // reached the bar
    if (!button && r.width < W * 0.5 && isClickable(win, el)) button = el;
  }
  return null; // not inside the bottom bar
}

// Diagnostics: the class names of what sits at the bottom centre of the screen (where Steam's
// keyboard appears), so its real class names can be read from the log after it was opened.
export function bottomStack(doc: Document, win: Window): string {
  try {
    return doc
      .elementsFromPoint(win.innerWidth / 2, win.innerHeight - 40)
      .filter((e) => !e.closest("[data-ma-root]"))
      .slice(0, 5)
      .map((e) => `${e.tagName}.${String((e as HTMLElement).className).slice(0, 60)}`)
      .join(" | ");
  } catch {
    return "?";
  }
}
