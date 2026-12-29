// One row arrow: how it looks, fades, and scrolls while it is held.
import { CSSProperties, FC, useRef, useState } from "react";
import { useSafeEffect } from "../../core/safe-effect";
import { ARROW_W } from "./placement";

// Holding an arrow: after HOLD_MS the row scrolls continuously at HOLD_SPEED (a share of the row's
// visible width per second), easing in over HOLD_RAMP_S and out over HOLD_STOP_S after release.
const HOLD_MS = 300;

// One arrow: fades in when it appears, fades out when there is nothing left to scroll that
// way, and grows + turns more opaque while the mouse is on it.
export const FadeArrow: FC<{
  side: "l" | "r";
  left: number;
  vw: number;
  band: [number, number];
  on: boolean;
  shade: "dark" | "light";
  intensity: number;
  flat: boolean; // flush setting: outer corners squared, so the arrow looks like a tab on the row / screen edge
  onPress: () => void;
  onHold: () => void; // the button has been held down for HOLD_MS: start scrolling continuously
}> = ({ side, left, vw, band, on, shade, intensity, flat, onPress, onHold }) => {
  // A press longer than HOLD_MS becomes a hold (continuous scroll); the click that follows the
  // release of a hold is then ignored. Releasing a hold is caught by the row hook (window mouseup),
  // because the arrow may have faded out under the pointer by then.
  const holdTimer = useRef(0);
  const held = useRef(false);
  const [vis, setVis] = useState(false);
  useSafeEffect(() => {
    const t = window.setTimeout(() => setVis(true), 30);
    return () => window.clearTimeout(t);
  }, []);
  const k = intensity / 100;
  const dark = shade === "dark";
  const a = dark ? 0.2 + 0.7 * k : 0.12 + 0.5 * k;
  const hv = Math.min(dark ? 0.95 : 0.9, a + 0.3);
  const rgb = dark ? "0,0,0" : "255,255,255";
  const vars = {
    "--ra-bg": `rgba(${rgb},${a.toFixed(2)})`,
    "--ra-hv": `rgba(${rgb},${hv.toFixed(2)})`,
  } as unknown as CSSProperties;
  const show = on && vis;
  // Near a screen edge the clickable area is stretched out to the very edge of the screen,
  // so a click with the mouse pushed all the way over still hits the arrow.
  const SNAP = 24;
  let hitLeft = left;
  let hitW = ARROW_W;
  // Flush setting, or touching the screen edge: the outer corners are squared off so the arrow looks
  // like a tab attached to the side of the row / screen; inner corners stay round.
  const atEdge = flat || (side === "l" ? left <= 2 : left + ARROW_W >= vw - 2);
  if (side === "l" && left < SNAP) {
    hitLeft = 0;
    hitW = left + ARROW_W;
  } else if (side === "r" && vw - (left + ARROW_W) < SNAP) {
    hitW = vw - left;
  }
  return (
    <button
      className={`ma-ra ma-ra-${side}${atEdge ? " ma-ra-edge" : ""}`}
      style={{
        ...vars,
        left: hitLeft,
        top: band[0],
        width: hitW,
        height: band[1] - band[0],
        opacity: show ? 1 : 0,
        pointerEvents: show ? "auto" : "none",
      }}
      onMouseDown={(e) => {
        e.preventDefault();
        if (e.button !== 0) return;
        held.current = false;
        const w = e.currentTarget.ownerDocument.defaultView;
        if (!w) return;
        w.clearTimeout(holdTimer.current);
        holdTimer.current = w.setTimeout(() => {
          held.current = true;
          onHold();
        }, HOLD_MS);
      }}
      onMouseUp={(e) => e.currentTarget.ownerDocument.defaultView?.clearTimeout(holdTimer.current)}
      onMouseLeave={(e) => e.currentTarget.ownerDocument.defaultView?.clearTimeout(holdTimer.current)}
      onClick={() => {
        if (held.current) held.current = false; // the end of a hold, not a click
        else onPress();
      }}
    >
      <span className="ma-ra-vis" style={{ width: ARROW_W }}>
        <span>{side === "l" ? "‹" : "›"}</span>
      </span>
    </button>
  );
};
