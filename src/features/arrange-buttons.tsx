// "Rearrange Dock Buttons" (Custom Buttons): every button of the dock gets a small tab with a grip line on the side
// away from the dock's screen edge. Drag a tab (or the button itself) along the dock: the button lifts and follows,
// and the others slide over to make room, like moving apps on a phone.
// The dock's real buttons are moved (by transform only); index.tsx redraws them in the new order after saving.
import { PointerEvent as RPointerEvent, ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { askOrEnd, ComeBack, edit, EditFrame, patchEdit, startEdit } from "./edit-mode";
import { FEATURES } from "./flags";
import { clamp, kit, screenOf, TOP, type DockLike } from "./kit";

export const ARRANGE_CSS = `
[data-ma-arrange]{pointer-events:none!important}
[data-ma-arrange]>.ma-btn{pointer-events:none!important}
[data-ma-arrange]>.ma-btn>.ma-bgl{opacity:1!important;background:rgb(74,82,97)}
[data-ma-arrange]>.ma-btn>.ma-hl{opacity:0!important}
[data-ma-arrange]>.ma-btn[data-lifted]{z-index:3}
[data-ma-arrange]>.ma-btn[data-lifted]>.ma-bgl{background:rgb(104,114,133);box-shadow:0 8px 22px rgba(0,0,0,.6)}
.ma-grip{position:absolute;touch-action:none;cursor:grab}
.ma-grip[data-lifted]{cursor:grabbing;z-index:2}
.ma-grip>span{position:absolute;box-sizing:border-box;display:flex;align-items:center;justify-content:center;background:rgb(74,82,97);transition:background .12s ease}
.ma-grip:hover>span{background:rgb(92,101,119)}
.ma-grip[data-lifted]>span{background:rgb(104,114,133)}
.ma-grip i{display:block;border-radius:9px;background:#fff;opacity:.85}
`;
const TAB = 20; // how far a tab stands out from the dock
const TAB_LONG = 30; // and its length along it (at most the button's)
const SLIDE = "transform .2s cubic-bezier(.2,.8,.2,1)";
const LIFT = 1.2; // a held button is this much bigger

type Item = { at: number; size: number; r: { left: number; top: number; w: number; h: number } }; // px on screen, from the dock's corner

// Room for the tabs and a margin: a dock too long for the screen is drawn smaller while it is rearranged.
export function arrangeScale(d: DockLike, win: Window, w: number, h: number): number {
  const { W, H } = screenOf(win);
  return Math.min(d.dockScale / 100, (W - 24) / w, (H - 24) / h);
}

export const ArrangeButtons = ({ doc, win }: { doc: Document; win: Window }) => {
  const e = edit.use()!;
  const docks = kit().docks();
  const index = docks.findIndex((d) => d.id === e.id);
  const d = docks[index];
  const v = d.dockVertical;
  const host = useRef<HTMLDivElement>(null);
  const items = useRef(new Map<string, Item>());
  const order = useRef(e.order);
  const drag = useRef<{ id: string; from: number; at: number } | null>(null); // `at`: where the held button is
  const [side, setSide] = useState<"up" | "down" | "left" | "right">(v ? "right" : "up");
  const [ready, setReady] = useState(0);
  const settle = useRef(0);

  const panel = () => doc.querySelector<HTMLElement>(`[data-ma-dock="${index}"]`);
  const btn = (id: string) => Array.from(panel()?.children ?? []).find((c) => c.getAttribute("data-ma-b") === id) as HTMLElement | undefined;
  const grip = (id: string) => Array.from(host.current?.children ?? []).find((c) => c.getAttribute("data-ma-grip") === id) as HTMLElement | undefined;
  const scale = () => {
    const p = panel();
    return p && p.offsetWidth ? p.getBoundingClientRect().width / p.offsetWidth : 1;
  };
  const p0 = () => {
    const r = panel()?.getBoundingClientRect();
    return { w: r?.width ?? 0, h: r?.height ?? 0 };
  };
  // where each button belongs when they stand in order `ids`
  const slots = (ids: string[]) => {
    const all = Array.from(items.current.values()).sort((a, b) => a.at - b.at);
    const gap = all.length > 1 ? all[1].at - all[0].at - all[0].size : 0;
    const out = new Map<string, number>();
    let at = all[0]?.at ?? 0;
    for (const id of ids) {
      out.set(id, at);
      at += (items.current.get(id)?.size ?? 0) + gap;
    }
    return out;
  };
  const show = (id: string, at: number, how: string, lifted: boolean) => {
    const it = items.current.get(id);
    const b = btn(id);
    const g = grip(id);
    if (!it || !b || !g) return;
    const off = at - it.at;
    const k = scale();
    const to = (n: number) => (v ? `translate(0,${n}px)` : `translate(${n}px,0)`);
    b.style.transition = how;
    b.style.transformOrigin = { up: "center bottom", down: "center top", left: "right center", right: "left center" }[side]; // grows toward its tab, never off the screen
    b.style.transform = `${to(off / k)}${lifted ? ` scale(${LIFT})` : ""}`;
    b.toggleAttribute("data-lifted", lifted);
    // the tab grows with its button, and stays against its edge
    const pr = p0();
    const grows = (v ? it.r.w : it.r.h) * (LIFT - 1);
    const edge = { up: it.r.top, left: it.r.left, down: pr.h - it.r.top - it.r.h, right: pr.w - it.r.left - it.r.w }[side]; // the backdrop's edge
    const push = Math.max(0, grows - edge) * (side === "up" || side === "left" ? -1 : 1);
    g.style.transition = how;
    g.style.transform = lifted ? `${to(off)} ${v ? `translate(${push}px,0)` : `translate(0,${push}px)`}` : to(off);
    g.toggleAttribute("data-lifted", lifted);
  };
  const layOut = (how: string) => {
    const s = slots(order.current);
    for (const id of order.current) if (drag.current?.id !== id) show(id, s.get(id) ?? 0, how, false);
  };

  // measure the dock as it stands (again when the window or the dock changes size)
  const measure = () => {
    const p = panel();
    const h = host.current;
    if (!p || !h) return;
    const pr = p.getBoundingClientRect();
    items.current.clear();
    const bs = Array.from(p.children).filter((c) => c.hasAttribute("data-ma-b")) as HTMLElement[];
    for (const b of bs) {
      b.style.transition = "none";
      b.style.transform = "";
    }
    for (const b of bs) {
      const r = b.getBoundingClientRect();
      items.current.set(b.getAttribute("data-ma-b")!, {
        at: v ? r.top - pr.top : r.left - pr.left, size: v ? r.height : r.width,
        r: { left: r.left - pr.left, top: r.top - pr.top, w: r.width, h: r.height },
      });
    }
    h.style.left = `${pr.left}px`;
    h.style.top = `${pr.top}px`;
    const { W, H } = screenOf(win);
    const need = TAB + 14;
    // away from the edge the dock is anchored to, unless there is no room there
    if (v) setSide(d.dockAnchor.endsWith("Left") ? (pr.right + need <= W ? "right" : "left") : pr.left >= need ? "left" : "right");
    else setSide(d.dockAnchor.startsWith("bottom") ? (pr.top >= need ? "up" : "down") : pr.bottom + need <= H ? "down" : "up");
    setReady((n) => n + 1);
  };
  useLayoutEffect(measure, [doc, index]);
  useLayoutEffect(() => layOut("none"), [ready]); // the tabs exist from here on
  useEffect(() => {
    // the dock may still move (rolling out, sliding back from Steam's menu): keep the tabs on it
    let raf = 0;
    let was = "";
    const look = () => {
      const r = panel()?.getBoundingClientRect();
      const now = r ? [r.left, r.top, r.width, r.height].map((n) => n.toFixed(1)).join() : "";
      if (was && now !== was && !drag.current) measure();
      was = now;
      raf = win.requestAnimationFrame(look);
    };
    raf = win.requestAnimationFrame(look);
    return () => {
      win.cancelAnimationFrame(raf);
      win.clearTimeout(settle.current);
    };
  }, [win, index]);
  // back to normal when it ends: the redrawn dock is already in the saved order
  useLayoutEffect(
    () => () => {
      for (const b of Array.from(panel()?.children ?? []) as HTMLElement[]) {
        b.style.transition = "";
        b.style.transform = "";
        b.style.transformOrigin = "";
        b.removeAttribute("data-lifted");
      }
    },
    []
  );

  const onDown = (id: string) => (ev: RPointerEvent<HTMLDivElement>) => {
    const it = items.current.get(id);
    if (ev.button !== 0 || drag.current || !it) return;
    ev.preventDefault();
    const at = slots(order.current).get(id) ?? it.at;
    drag.current = { id, from: (v ? ev.clientY : ev.clientX) - at, at };
    try {
      ev.currentTarget.setPointerCapture(ev.pointerId);
    } catch {
      /* the pointer has just gone */
    }
    show(id, at, "transform .12s ease", true);
  };
  const onMove = (ev: RPointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g) return;
    if (ev.pointerType !== "touch" && !(ev.buttons & 1)) {
      drop();
      return;
    }
    const it = items.current.get(g.id)!;
    const all = Array.from(items.current.values());
    const lo = Math.min(...all.map((x) => x.at));
    const hi = Math.max(...all.map((x) => x.at + x.size)) - it.size;
    g.at = clamp((v ? ev.clientY : ev.clientX) - g.from, lo, hi);
    show(g.id, g.at, "none", true);
    // the place it is nearest to
    const rest = order.current.filter((x) => x !== g.id);
    let best = order.current;
    let near = Infinity;
    for (let k = 0; k <= rest.length; k++) {
      const ids = [...rest.slice(0, k), g.id, ...rest.slice(k)];
      const far = Math.abs((slots(ids).get(g.id) ?? 0) - g.at);
      if (far < near - 0.5) {
        near = far;
        best = ids;
      }
    }
    if (best.join() !== order.current.join()) {
      order.current = best;
      layOut(SLIDE);
    }
  };
  const drop = () => {
    const g = drag.current;
    if (!g) return;
    drag.current = null;
    show(g.id, slots(order.current).get(g.id) ?? g.at, SLIDE, false);
    if (order.current.join() !== e.order.join()) patchEdit({ order: order.current });
  };

  const pr = panel()?.getBoundingClientRect();
  const low = pr ? (pr.top + pr.bottom) / 2 > screenOf(win).H / 2 : true;
  const flat = side === "up" || side === "down";
  const corner = { up: "8px 8px 0 0", down: "0 0 8px 8px", left: "8px 0 0 8px", right: "0 8px 8px 0" }[side];
  // with a backdrop the tabs stand on the capsule's edge, reaching back under to their button
  const pw = pr?.width ?? 0;
  const ph = pr?.height ?? 0;
  return (
    <EditFrame
      win={win}
      title={`Rearrange ${kit().dockName(index)}`}
      hint={`Drag a tab to move its button. Click anywhere else when you're done.`}
      low={low}
      save="Save Order"
      question="Save the New Button Order?"
      stay="Keep Rearranging"
      onOutside={askOrEnd}
    >
      <div ref={host} style={{ position: "fixed", width: 0, height: 0, zIndex: TOP, visibility: e.asking ? "hidden" : undefined }}>
        {e.order0.map((id, n) => {
          const it = items.current.get(id);
          if (!it) return null;
          const { left, top, w, h } = it.r;
          const out = { up: top, down: ph - top - h, left, right: pw - left - w }[side]; // from the button to the dock's edge
          const long = Math.min(TAB_LONG, flat ? w : h);
          // the grabbed area is the button and its tab together
          const area = flat
            ? { left, width: w, top: side === "up" ? -TAB : top, height: h + out + TAB }
            : { top, height: h, left: side === "left" ? -TAB : left, width: w + out + TAB };
          const tab = flat
            ? { left: (w - long) / 2, width: long, height: TAB, [side === "up" ? "top" : "bottom"]: 0 }
            : { top: (h - long) / 2, height: long, width: TAB, [side === "left" ? "left" : "right"]: 0 };
          return (
            <div key={id} data-ma-grip={id} className="ma-grip" aria-label={`Move button ${n + 1}`} style={area}
              onPointerDown={onDown(id)} onPointerMove={onMove} onPointerUp={drop} onPointerCancel={drop}>
              <span style={{ ...tab, borderRadius: corner }}>
                <i style={flat ? { width: 14, height: 3 } : { width: 3, height: 14 }} />
              </span>
            </div>
          );
        })}
      </div>
    </EditFrame>
  );
};

// The button in Custom Buttons (with fewer than two there is nothing to rearrange).
export function arrangeRow(d: DockLike): ReactNode {
  if (!FEATURES.arrangeButtons || d.customButtons.length < 2) return null;
  const { Row, Button } = kit().ui;
  return (
    <ComeBack mode="arrange" id={d.id}>
      <Row>
        <Button layout="below" description="Slide the buttons into order on the dock itself" onClick={() => startEdit("arrange", d.id)}>
          Rearrange Dock Buttons
        </Button>
      </Row>
    </ComeBack>
  );
}
