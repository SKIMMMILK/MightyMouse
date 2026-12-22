// "Move Dock on Screen" (Dock Location): grab the dock and slide it. Its place stays measured from its own corner,
// which two crossing white lines mark, with thin guides running from there to the two screen edges. The numbers are
// the same Distance from ... Edge settings the sliders show. Arrow keys (or a controller's directions) nudge it.
import { PointerEvent as RPointerEvent, ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ComeBack, EditFrame, edit, patchEdit, startEdit } from "./edit-mode";
import { FEATURES } from "./flags";
import { clamp, kit, screenOf, TOP, type DockLike } from "./kit";

type R = { left: number; top: number; right: number; bottom: number };
const PADS = { along: 8, across: 5 }; // the backdrop reaches this far past the place the numbers describe

const dockBox = (doc: Document, index: number): R | null => {
  const el = doc.querySelector(`[data-ma-dock="${index}"]`);
  const r = (el?.closest("[data-ma-frame]") ?? el)?.getBoundingClientRect();
  return r && r.width > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
};

export const MoveDock = ({ doc, win }: { doc: Document; win: Window }) => {
  const e = edit.use()!;
  const docks = kit().docks();
  const index = docks.findIndex((d) => d.id === e.id);
  const d = docks[index];
  const right = d.dockAnchor.endsWith("Right");
  const bottom = d.dockAnchor.startsWith("bottom");
  const hover = d.dockMode === "hover";
  const [box, setBox] = useState<R | null>(null);
  const boxRef = useRef<R | null>(null);
  const [held, setHeld] = useState(false);
  const drag = useRef<{ px: number; py: number; from: { x: number; y: number }; reach: { minX: number; maxX: number; minY: number; maxY: number } } | null>(null);

  // the hover spot of a roll-out dock (that is what its numbers place), from the draft
  const spot = (): R => {
    const { W, H } = screenOf(win);
    const c = edit.get() ?? e;
    const left = right ? W - c.x - d.zoneW : c.x;
    const top = bottom ? H - c.y - d.zoneH : c.y;
    return { left, top, right: left + d.zoneW, bottom: top + d.zoneH };
  };
  // the lines and the grab area stay on the dock: measured in the same moment it is redrawn at a new place, and
  // frame by frame for whatever else moves it (rolling out, sliding back from Steam's menu)
  const seenAs = useRef("");
  const look = () => {
    const r = dockBox(doc, index);
    const now = r ? [r.left, r.top, r.right, r.bottom].map((n) => n.toFixed(1)).join() : "";
    if (now === seenAs.current) return;
    seenAs.current = now;
    boxRef.current = r;
    setBox(r);
  };
  useLayoutEffect(look);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      look();
      raf = win.requestAnimationFrame(loop);
    };
    loop();
    return () => win.cancelAnimationFrame(raf);
  }, [doc, win, index]);

  // how far it can go: until the part that is placed meets the far edge of the screen
  type Reach = { minX: number; maxX: number; minY: number; maxY: number };
  const limits = (): Reach => {
    const { W, H } = screenOf(win);
    const b = boxRef.current;
    if (hover) {
      // the spot stays on the screen, and so does the dock that rolls out of it
      const GAP = 4;
      const w = b && (d.rollDir === "left" || d.rollDir === "right") ? b.right - b.left + GAP : 0;
      const h = b && (d.rollDir === "up" || d.rollDir === "down") ? b.bottom - b.top + GAP : 0;
      const x = { near: (d.rollDir === "left") === !right ? w : 0, far: (d.rollDir === "left") === !right ? 0 : w };
      const y = { near: (d.rollDir === "up") === !bottom ? h : 0, far: (d.rollDir === "up") === !bottom ? 0 : h };
      const maxX = Math.max(0, Math.floor(W - d.zoneW - x.far));
      const maxY = Math.max(0, Math.floor(H - d.zoneH - y.far));
      return { minX: Math.min(maxX, Math.ceil(x.near)), maxX, minY: Math.min(maxY, Math.ceil(y.near)), maxY };
    }
    if (!b) return { minX: 0, maxX: e.x, minY: 0, maxY: e.y };
    const pad = d.dockBackdrop ? d.dockScale / 100 : 0;
    const padX = (d.dockVertical ? PADS.across : PADS.along) * pad;
    const padY = (d.dockVertical ? PADS.along : PADS.across) * pad;
    return {
      minX: 0, maxX: Math.max(0, Math.floor(W - (b.right - b.left) + padX)),
      minY: 0, maxY: Math.max(0, Math.floor(H - (b.bottom - b.top) + padY)),
    };
  };
  const within = (p: { x: number; y: number }, l: Reach) => ({ x: Math.round(clamp(p.x, l.minX, l.maxX)), y: Math.round(clamp(p.y, l.minY, l.maxY)) });
  const now = () => edit.get() ?? e;

  const onDown = (ev: RPointerEvent<HTMLDivElement>) => {
    if (ev.button !== 0 || drag.current) return;
    ev.preventDefault();
    const reach = limits();
    // a dock held back at the screen's edge starts from where it is drawn, not from its larger number
    drag.current = { px: ev.clientX, py: ev.clientY, from: within(now(), reach), reach };
    setHeld(true);
    try {
      ev.currentTarget.setPointerCapture(ev.pointerId);
    } catch {
      /* the pointer has just gone */
    }
  };
  const onMove = (ev: RPointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g) return;
    if (ev.pointerType !== "touch" && !(ev.buttons & 1)) {
      drop(); // let go outside the window
      return;
    }
    const dx = ev.clientX - g.px;
    const dy = ev.clientY - g.py;
    if (Math.abs(dx) + Math.abs(dy) < 1) return;
    patchEdit(within({ x: g.from.x + (right ? -dx : dx), y: g.from.y + (bottom ? -dy : dy) }, g.reach));
  };
  const drop = () => {
    drag.current = null;
    setHeld(false);
  };

  const { W, H } = screenOf(win);
  const placed = hover ? spot() : box; // what the numbers describe
  const mid = placed ? (placed.top + placed.bottom) / 2 : 0;
  // the bar stays where it is while the dock is held, so it does not jump about under the pointer
  const low = useRef(mid > H / 2);
  if (!held && placed) low.current = mid > H / 2;
  const grabs = [box, hover ? spot() : null].filter(Boolean) as R[];
  const GO = 4; // space between the dock and the lines
  const PAST = 18; // how far each line runs on past the corner
  const cx = placed ? clamp(right ? placed.right + GO : placed.left - GO, 1, W - 1) : 0;
  const cy = placed ? clamp(bottom ? placed.bottom + GO : placed.top - GO, 1, H - 1) : 0;
  const lineW = placed ? Math.max(56, placed.right - placed.left + GO * 2) + PAST : 0;
  const lineH = placed ? Math.max(56, placed.bottom - placed.top + GO * 2) + PAST : 0;
  const white = { position: "fixed" as const, zIndex: TOP, background: "#fff", borderRadius: 2, pointerEvents: "none" as const, boxShadow: "0 0 4px rgba(0,0,0,.6)" };
  const guide = "rgba(255,255,255,.5)";
  return (
    <EditFrame
      win={win}
      title={`Move ${kit().dockName(index)}`}
      hint={
        <>
          Drag the dock into place&ensp;&ensp;Side edge <span className="ma-num" data-ma-x="">{e.x}</span>&ensp;&ensp;{bottom ? "Bottom" : "Top"} edge{" "}
          <span className="ma-num" data-ma-y="">{e.y}</span>
        </>
      }
      low={low.current}
      save="Save Position"
      question="Save the New Dock Position?"
      stay="Keep Moving"
      onKey={(k, big) => {
        const n = big ? 10 : 1;
        const l = limits();
        const sx = (k === "right" ? n : k === "left" ? -n : 0) * (right ? -1 : 1);
        const sy = (k === "down" ? n : k === "up" ? -n : 0) * (bottom ? -1 : 1);
        const p = within(now(), l);
        patchEdit(within({ x: p.x + sx, y: p.y + sy }, l));
      }}
    >
      {placed && (
        <>
          {/* thin guides from the corner to the two edges it is measured from */}
          <div style={{ position: "fixed", zIndex: TOP - 1, pointerEvents: "none", top: cy - 0.5, height: 1, ...(right ? { left: cx, right: 0 } : { left: 0, width: cx }), background: `repeating-linear-gradient(to right,${guide} 0 4px,transparent 4px 9px)` }} />
          <div style={{ position: "fixed", zIndex: TOP - 1, pointerEvents: "none", left: cx - 0.5, width: 1, ...(bottom ? { top: cy, bottom: 0 } : { top: 0, height: cy }), background: `repeating-linear-gradient(to bottom,${guide} 0 4px,transparent 4px 9px)` }} />
          {/* the corner: two white lines crossing at the dock's own corner */}
          <div data-ma-axis="h" style={{ ...white, height: 2, top: cy - 1, width: lineW, left: right ? cx - lineW + PAST : cx - PAST }} />
          <div data-ma-axis="v" style={{ ...white, width: 2, left: cx - 1, height: lineH, top: bottom ? cy - lineH + PAST : cy - PAST }} />
        </>
      )}
      {!e.asking &&
        grabs.map((r, i) => (
          <div
            key={i}
            data-ma-grab={i ? "spot" : "dock"}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={drop}
            onPointerCancel={drop}
            style={{
              position: "fixed", zIndex: TOP, left: r.left - 6, top: r.top - 6, width: r.right - r.left + 12, height: r.bottom - r.top + 12,
              borderRadius: 12, cursor: held ? "grabbing" : "grab", touchAction: "none", transition: "background .15s ease",
              background: held ? "rgba(255,255,255,.14)" : "rgba(255,255,255,.07)",
              ...(i ? { boxShadow: "inset 0 0 0 1.5px rgba(255,255,255,.55)" } : {}),
            }}
          />
        ))}
    </EditFrame>
  );
};

// The button in Dock Location.
export function moveDockRow(d: DockLike): ReactNode {
  if (!FEATURES.moveDock) return null;
  const { Row, Button } = kit().ui;
  return (
    <ComeBack mode="move" id={d.id}>
      <Row>
        <Button layout="below" description="Grab the dock and slide it where you want it" onClick={() => startEdit("move", d.id)}>
          Move Dock on Screen
        </Button>
      </Row>
    </ComeBack>
  );
}
// How far the two distance sliders go: the whole screen (never less than they always did, so every saved place fits).
export function placeLimits(): { x: number; y: number } {
  const win = FEATURES.moveDock ? kit().mainWindow() : null;
  if (!win) return { x: 1000, y: 200 };
  const { W, H } = screenOf(win);
  return { x: Math.max(1000, Math.floor((W - 40) / 10) * 10), y: Math.max(200, Math.floor((H - 34) / 10) * 10) };
}
export const placeStep = () => (FEATURES.moveDock ? 1 : 5); // Distance from Side Edge: every place a drag can reach
