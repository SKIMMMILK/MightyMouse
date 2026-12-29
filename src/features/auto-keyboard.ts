// Clicking a text field opens Steam's on-screen keyboard.
import { useSafeEffect } from "../core/safe-effect";
import { openOsk } from "../steam/keyboard";

const NO_OSK_TYPES = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"]);

// Mouse click on a text field -> open the on-screen keyboard, like pressing A on it.
export function useAutoOsk(doc: Document | null | undefined, enabled: boolean) {
  useSafeEffect(() => {
    const win = doc?.defaultView;
    if (!doc || !win || !enabled) return undefined;
    const onClick = (e: MouseEvent) => {
      const pt = (e as PointerEvent).pointerType;
      if (!e.isTrusted || pt === "touch" || pt === "pen") return; // our own taps and real touches are Steam's job
      const t = e.target as HTMLElement | null;
      const f = t?.closest?.("input, textarea, [contenteditable='true']") as HTMLElement | null;
      if (!f) return;
      if (f.tagName === "INPUT" && NO_OSK_TYPES.has((f as HTMLInputElement).type)) return;
      win.setTimeout(() => openOsk(f, "click"), 60);
    };
    doc.addEventListener("click", onClick, true);
    return () => doc.removeEventListener("click", onClick, true);
  }, [doc, enabled]);
}
