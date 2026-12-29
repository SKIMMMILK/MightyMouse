// Hides the arrows while the interface is used with a controller or keyboard. It has its own state and is made once
// per run of the effect in HoverArrows.
import { logDebug } from "../../core/backend";

// Keyboard or controller navigation hides the arrows until the mouse moves again.
export function createNavHider(doc: Document, ref: { readonly current: HTMLDivElement | null }, navHiddenRef: { current: boolean }, setNavHidden: (v: boolean) => void) {
  // ---- keyboard / controller navigation hides the arrows ----
  let lastPointer = Date.now();
  let lastXY = "";
  let navLogs = 0;
  const pointerActive = () => {
    lastPointer = Date.now();
    if (navHiddenRef.current) {
      navHiddenRef.current = false;
      setNavHidden(false);
    }
  };
  const navHide = (why: string) => {
    if (navHiddenRef.current) return;
    navHiddenRef.current = true;
    setNavHidden(true);
    if (navLogs++ < 5) logDebug(`arrows hidden by ${why} navigation`).catch(() => {});
  };
  const onKeyNav = (e: KeyboardEvent) => {
    if (!/^(Shift|Control|Alt|Meta)$/.test(e.key)) navHide("keyboard");
  };
  const onPadNav = () => navHide("controller"); // Steam's own gamepad button events
  const onFocusNav = (e: FocusEvent) => {
    // Focus moving from one element to another without the mouse having done anything for a second:
    // keyboard or controller. (A page that has just opened focuses its first tile with nothing focused
    // before it, which does not count.)
    const from = e.relatedTarget as Node | null;
    if (!from || !from.isConnected || from === doc.body) return;
    if (Date.now() - lastPointer < 1000 || ref.current?.contains(e.target as Node)) return;
    navHide("focus");
  };
  // Chromium also sends a mouse move when the page scrolls under a still mouse: only a real change of
  // position counts as the mouse being used
  const pointerMoved = (e: MouseEvent): boolean => {
    const xy = `${e.screenX},${e.screenY}`;
    if (xy === lastXY) return false;
    lastXY = xy;
    pointerActive();
    return true;
  };
  return { pointerActive, pointerMoved, onKeyNav, onPadNav, onFocusNav };
}
