// Our buttons' names are shown in a small box drawn by the overlay itself, not with the browser's own
// "title" tooltip: that one is a separate little window on Linux, which Steam's screen (gamescope) has to
// fit in above everything else when it appears. Ours is a plain element in the overlay, styled like Steam's.
import { FC, useEffect, useLayoutEffect, useRef, useState } from "react";

const TIP_DELAY = 500; // ms the pointer rests on a button before its name shows
type TipSide = "below" | "above" | "left" | "right";
type Tip = { text: string; r: DOMRect; side: TipSide };
const TipBox: FC<Tip & { win: Window }> = ({ text, r, side, win }) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const W = win.visualViewport?.width || win.innerWidth;
    const H = win.visualViewport?.height || win.innerHeight;
    const sideways = side === "left" || side === "right";
    let x = sideways ? (side === "right" ? r.right + 8 : r.left - 8 - w) : r.left + r.width / 2 - w / 2;
    let y = sideways ? r.top + r.height / 2 - h / 2 : side === "below" ? r.bottom + 8 : r.top - 8 - h;
    x = Math.min(Math.max(x, 4), W - w - 4);
    y = Math.min(Math.max(y, 4), H - h - 4);
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
    el.style.visibility = "visible";
  }, [text, r, side, win]);
  return (
    <div
      ref={ref}
      data-ma-tip=""
      style={{
        position: "fixed",
        left: 0,
        top: 0,
        visibility: "hidden",
        pointerEvents: "none",
        zIndex: 2147483647,
        padding: "5px 9px",
        borderRadius: 4,
        background: "rgba(35,38,46,.96)",
        color: "#dcdedf",
        fontSize: 13,
        lineHeight: "16px",
        whiteSpace: "nowrap",
        boxShadow: "0 2px 8px rgba(0,0,0,.5)",
      }}
    >
      {text}
    </div>
  );
};
// tip.bind(text, side) goes on a button (spread into its props); tip.el is drawn next to it (outside anything
// moved by a transform, which would shift a fixed box). side "auto": below or above, whichever half of the
// screen the button is in (or beside it, toward the middle, for buttons in a column).
export function useTip(win: Window | null) {
  const [tip, setTip] = useState<Tip | null>(null);
  const timer = useRef(0);
  useEffect(() => () => win?.clearTimeout(timer.current), [win]);
  const hide = () => {
    win?.clearTimeout(timer.current);
    setTip(null);
  };
  const bind = (text: string, side: TipSide | "auto" | "beside") => ({
    "aria-label": text,
    onMouseEnter: (e: { currentTarget: HTMLElement }) => {
      const el = e.currentTarget;
      if (!win) return;
      win.clearTimeout(timer.current);
      timer.current = win.setTimeout(() => {
        if (!el.isConnected) return;
        const r = el.getBoundingClientRect();
        const s: TipSide =
          side === "auto"
            ? r.top + r.height / 2 < win.innerHeight / 2 ? "below" : "above"
            : side === "beside"
              ? r.left + r.width / 2 < win.innerWidth / 2 ? "right" : "left"
              : side;
        setTip({ text, r, side: s });
      }, TIP_DELAY);
    },
    onMouseLeave: hide,
  });
  return { bind, hide, el: tip && win ? <TipBox {...tip} win={win} /> : null };
}
