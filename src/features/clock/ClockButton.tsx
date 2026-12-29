// An invisible button over the top-bar clock (found by its text, so it follows any
// CSS Loader layout). Lights up on hover like the other top-bar items.
import { FC, useRef, useState } from "react";
import { useSafeEffect } from "../../core/safe-effect";
import { useSettings } from "../../core/settings";
import { toggleQam } from "../../steam/quick-access";
import { useTip } from "../../ui/tooltips";

// Matches a clock text such as 7:05 or 12:34 PM.
const TIME_RE = /^\d{1,2}:\d{2}(\s?[AaPp]\.?[Mm]\.?)?$/;

// Finds Steam's top-bar clock by its text, so it works with any CSS Loader layout.
function findClock(doc: Document, win: Window): HTMLElement | null {
  let best: HTMLElement | null = null;
  let bestArea = Infinity;
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>("div,span"))) {
    if (el.childElementCount > 2) continue;
    const txt = el.textContent ?? "";
    if (txt.length < 4 || txt.length > 9 || !TIME_RE.test(txt.trim())) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || r.top > 80 || r.left < win.innerWidth * 0.5) continue;
    if (r.width * r.height < bestArea) {
      best = el;
      bestArea = r.width * r.height;
    }
  }
  return best;
}

// Position, size and corner radius of the clock's top-bar item.
type Box = { left: number; top: number; width: number; height: number; radius: string };

// The clock's own top-bar item (not just its text), so the hover highlight has the same
// size, position and corner shape as the wifi / battery buttons next to it.
function clockItem(el: HTMLElement): { box: HTMLElement; radius: string } {
  const win = el.ownerDocument.defaultView;
  let a: HTMLElement = el;
  while (a.parentElement && a.parentElement.tagName !== "BODY") {
    const p: HTMLElement = a.parentElement;
    if (p.children.length >= 3) {
      const ar = a.getBoundingClientRect();
      const row = (Array.from(p.children) as HTMLElement[]).filter((x) => {
        const r = x.getBoundingClientRect();
        return r.width > 0 && Math.abs(r.top - ar.top) < 8 && Math.abs(r.height - ar.height) < 8;
      });
      if (ar.height >= 26 && row.length >= 3) {
        const other = row.find((x) => x !== a) ?? a;
        return { box: a, radius: win?.getComputedStyle(other).borderRadius ?? "0px" };
      }
    }
    a = p;
  }
  return { box: el, radius: "0px" };
}

// Transparent button over the top-bar clock that opens Quick Access, with a hover highlight matching the neighbouring buttons.
export const ClockButton: FC<{ doc: Document }> = ({ doc }) => {
  const s = useSettings();
  const [box, setBox] = useState<Box | null>(null);
  const elRef = useRef<HTMLElement | null>(null);
  const keyRef = useRef("");
  const itemCache = useRef<{ el: HTMLElement; t: number; box: HTMLElement; radius: string } | null>(null);
  const tip = useTip(doc.defaultView);

  useSafeEffect(() => {
    const win = doc.defaultView;
    if (!win || !s.clockButton) {
      elRef.current = null;
      keyRef.current = "";
      setBox(null);
      return undefined;
    }
    let lastScan = 0;
    let scanDelay = 2000; // looks for the clock this often, backing off while it can't be found
    const tick = () => {
      let el = elRef.current;
      if (!el || !el.isConnected || !TIME_RE.test((el.textContent ?? "").trim())) {
        el = null;
        elRef.current = null;
        if (Date.now() - lastScan > scanDelay) {
          lastScan = Date.now();
          el = findClock(doc, win);
          elRef.current = el;
          scanDelay = el ? 2000 : Math.min(scanDelay * 2, 15000);
        }
      }
      let next: Box | null = null;
      if (el) {
        const r = el.getBoundingClientRect();
        // Only active while the clock is really visible (not covered by a menu)
        const hit = doc.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).find(
          (h) => !h.closest("[data-ma]")
        );
        if (r.width > 0 && hit && (el.contains(hit) || hit.contains(el))) {
          // clockItem() walks up the tree and reads several rectangles and a computed style, so its
          // answer is reused for 5 s (the top-bar layout only changes when a theme or Steam updates).
          const cached = itemCache.current;
          let item: { box: HTMLElement; radius: string };
          if (cached && cached.el === el && cached.box.isConnected && Date.now() - cached.t < 5000) {
            item = cached;
          } else {
            item = clockItem(el);
            itemCache.current = { el, t: Date.now(), ...item };
          }
          const ir = item.box.getBoundingClientRect();
          next = { left: ir.left, top: ir.top, width: ir.width, height: ir.height, radius: item.radius };
        }
      }
      const key = JSON.stringify(next);
      if (key !== keyRef.current) {
        keyRef.current = key;
        setBox(next);
      }
    };
    tick();
    // once a second: the top bar rarely moves, and the hover highlight is pure CSS (no timer needed)
    const timer = win.setInterval(tick, 1000);
    return () => win.clearInterval(timer);
  }, [s.clockButton, doc]);

  if (!s.clockButton || !box) return null;
  return (
    <>
      <button
        data-ma="1"
        className="ma-clock"
        data-nohover={s.clockHover ? undefined : ""}
        {...tip.bind("Quick Access Menu", "below")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          tip.hide();
          toggleQam(e.currentTarget.ownerDocument);
        }}
        style={{
          position: "fixed",
          left: box.left,
          top: box.top,
          width: box.width,
          height: box.height,
          borderRadius: box.radius,
          zIndex: 2147483645,
        }}
      />
      {tip.el}
    </>
  );
};
