// Dock Scrolling: a dock of a set length whose buttons scroll inside it, with an optional arrow at each end and an
// optional trackbar along it. Dock.tsx draws the buttons as always and hands them over; this only places them.
//   <div data-ma-frame>                    the dock's box: its place, size, backdrop and roll-out come from Dock.tsx
//     trackbar, then (or after)
//     arrow | <div data-ma-dock> buttons | arrow     (the same element as an ordinary dock's, holding only buttons)
// Ways to scroll: mouse wheel, arrows (click: a screenful, hold: keeps going), middle-mouse drag, a finger, the
// trackbar (click or slide). A button hardly in view (data-ma-off) takes no clicks.
import {
  Children, cloneElement, CSSProperties, isValidElement, PointerEvent as RPointerEvent, ReactElement, ReactNode, useEffect,
  useLayoutEffect, useRef,
} from "react";
import { FEATURES } from "./flags";
import { clamp, kit, makeStore, screenOf, type DockLike } from "./kit";
import { SCROLL_DEFAULTS, SCROLL_MIN, type ScrollCfg } from "../../core/scroll-config";
import { ARROW, centreOn, fadeEnds, makeStrip, pageFrom, placeOf, seen, TRACK, trackBits, trackRatio, type Strip } from "./scroll-math";
import { ScrollMotion } from "./scroll-motion";

export const SCROLL_CSS = `
[data-ma-dock][data-ma-scroll]>.ma-btn{position:absolute;left:0;top:0;margin:0}
[data-ma-dock]>.ma-btn[data-ma-off]{pointer-events:none!important}
.ma-scroll-arrow{flex:none;display:flex;align-items:center;justify-content:center;transition:opacity .2s ease}
.ma-scroll-arrow[data-end]{opacity:.28;cursor:default}
.ma-scroll-arrow[data-end]>.ma-hl{opacity:0!important}
.ma-scroll-arrow svg{transition:transform .15s ease}
.ma-scroll-arrow:not([data-end]):hover svg{transform:scale(1.2)}
.ma-track{position:relative;flex:none;touch-action:none;cursor:pointer}
.ma-track i{position:absolute;border-radius:99px;background:#fff;pointer-events:none;box-shadow:0 0 2px rgba(0,0,0,.55);
  transition:transform .15s ease,opacity .15s ease}
.ma-track i[data-line]{opacity:.38}
.ma-track:hover i[data-line],.ma-track[data-held] i[data-line]{opacity:.6}
.ma-track:hover i[data-dash],.ma-track[data-held] i[data-dash]{transform:var(--ma-grow)}
.ma-shelf{position:absolute;pointer-events:none;z-index:1}
`;

export const isScrolling = (d: DockLike) => FEATURES.scrollDock && d.dockScroll;

export type ScrollBox = { w: number; h: number; view: number; cross: number; strip: Strip; arrows: boolean; track: boolean };
// The size of a scrolling dock's content (without the backdrop's padding), in the dock's own px (before Dock Size).
export function scrollBox(
  d: DockLike,
  win: Window,
  g: { widths: number[]; wide: number; bH: number; gap: number; pad: number; px: (v: number) => number }
): ScrollBox {
  const { W, H } = screenOf(win);
  const v = d.dockVertical;
  const room = (v ? H : W) / (d.dockScale / 100) - 2 * g.pad;
  const length = g.px(clamp(d.scrollLength, SCROLL_MIN, Math.max(SCROLL_MIN, room)));
  const sizes = v ? g.widths.map(() => g.bH) : g.widths;
  const whole = sizes.reduce((a, x) => a + x, 0) + Math.max(0, sizes.length - 1) * g.gap;
  const needs = whole > length + 0.5; // everything fits: nothing to scroll, so no arrows or trackbar either
  const arrows = needs && d.scrollArrows;
  const track = needs && d.scrollTrack !== "none";
  const view = arrows ? length - 2 * (g.px(ARROW) + g.gap) : length;
  const cross = v ? g.wide : g.bH;
  const thick = cross + (track ? g.px(TRACK) : 0);
  return {
    w: v ? thick : length, h: v ? length : thick, view, cross, arrows, track,
    strip: makeStrip(sizes, g.gap, view, d.scrollLoop, d.scrollEdge === "fade"),
  };
}

// The dock whose Dock Scrolling settings the pointer (or controller) is in: its extent is shown on screen.
const measuring = makeStore<string | null>(null);
export const ScrollSettingsArea = ({ id, children }: { id: string; children?: ReactNode }) => {
  useEffect(() => () => measuring.set(null), []);
  const on = () => measuring.set(id);
  const off = () => measuring.set(null);
  return <div onMouseEnter={on} onMouseLeave={off} onFocus={on} onBlur={off}>{children}</div>;
};

const offsets = new Map<string, number>(); // where each dock is scrolled to, kept while it is redrawn or rolled in

export const ScrollFrame = ({ dock, box, win, style, panelRef, panelProps, gap, reveal, onMove, px, children }: {
  dock: DockLike;
  box: ScrollBox;
  win: Window;
  style: CSSProperties; // the dock's own style, for the box around everything
  panelRef: { current: HTMLDivElement | null };
  panelProps: Record<string, unknown>;
  gap: number;
  reveal: string | null; // a button being worked on in the settings: scrolled into view
  onMove: () => void; // the buttons start to move (their tooltip goes)
  px: (v: number) => number;
  children?: ReactNode;
}) => {
  const v = dock.dockVertical;
  const { strip } = box;
  const frame = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const motion = useRef<ScrollMotion | null>(null);
  const trackLen = v ? box.h : box.w;
  const trackLenRef = useRef(trackLen);
  trackLenRef.current = trackLen;
  const noted = useRef(onMove);
  noted.current = onMove;
  const scrolls = strip.max > 0;
  const measured = measuring.use() === dock.id;

  // draws one moment: every button's place, the ends' fades, the arrows and the trackbar
  const paint = (offset: number, moving: boolean) => {
    const panel = panelRef.current;
    if (!panel) return;
    const s = motion.current?.strip ?? strip;
    offsets.set(dock.id, offset);
    const ends = fadeEnds(s, offset);
    const btns = Array.from(panel.children).filter((c) => c.tagName === "BUTTON") as HTMLElement[];
    btns.forEach((b, k) => {
      const i = k % s.sizes.length;
      const p = placeOf(s, i, Math.floor(k / s.sizes.length), offset);
      const vis = seen(s, p, s.sizes[i], ends);
      const at = moving ? p : px(p);
      b.style.transform = v ? `translate3d(0,${at}px,0)` : `translate3d(${at}px,0,0)`;
      b.style.visibility = p + s.sizes[i] <= 0 || p >= s.view ? "hidden" : "";
      b.toggleAttribute("data-ma-off", vis < 0.5);
    });
    if (s.fade) {
      const side = v ? "to bottom" : "to right";
      const [a, z] = ends;
      const m = `linear-gradient(${side},transparent 0,rgba(0,0,0,.35) ${a * 0.45}px,#000 ${a}px,#000 calc(100% - ${z}px),rgba(0,0,0,.35) calc(100% - ${z * 0.45}px),transparent 100%)`;
      panel.style.setProperty("mask-image", m);
      panel.style.setProperty("-webkit-mask-image", m);
    } else {
      panel.style.removeProperty("mask-image");
      panel.style.removeProperty("-webkit-mask-image");
    }
    const f = frame.current;
    if (!f) return;
    const more = [s.loop ? 99 : offset, s.loop ? 99 : s.max - offset];
    f.querySelectorAll<HTMLElement>(".ma-shelf").forEach((e, k) => (e.style.opacity = String(clamp(more[k] / 14, 0, 1))));
    f.querySelectorAll<HTMLElement>(".ma-scroll-arrow").forEach((e, k) => e.toggleAttribute("data-end", more[k] < 1));
    const t = track.current;
    if (t) {
      const bits = trackBits(s, offset, trackLenRef.current);
      const put = (sel: string, list: [number, number][]) =>
        t.querySelectorAll<HTMLElement>(sel).forEach((e, k) => {
          const b = list[k];
          e.style.display = b ? "" : "none";
          if (!b) return;
          e.style[v ? "top" : "left"] = `${b[0].toFixed(2)}px`;
          e.style[v ? "height" : "width"] = `${b[1].toFixed(2)}px`;
        });
      put("[data-line]", bits.line);
      put("[data-dash]", bits.dash);
    }
  };
  const paintRef = useRef(paint);
  paintRef.current = paint;

  // before the first picture, and whenever anything about the dock changes
  useLayoutEffect(() => {
    if (!motion.current) motion.current = new ScrollMotion(win, strip, offsets.get(dock.id) ?? (strip.loop ? -strip.fade : 0), (o, m) => paintRef.current(o, m));
    motion.current.setStrip(strip);
  });
  useEffect(() => () => motion.current?.stop(), []);

  // the button being worked on in the settings comes into view
  useEffect(() => {
    if (!reveal || !scrolls) return undefined;
    const i = dock.customButtons.findIndex((b) => b.id === reveal);
    const m = motion.current;
    if (i >= 0 && m) m.glideTo(centreOn(m.strip, i, m.offset));
    return undefined;
  }, [reveal, scrolls]);

  // the wheel (either way it turns, whichever way the dock runs), and dragging with the middle button or a finger
  useEffect(() => {
    const el = frame.current;
    if (!el || !scrolls) return undefined;
    const m = () => motion.current!;
    const along = (e: PointerEvent) => (v ? e.clientY : e.clientX) / (dock.dockScale / 100);
    let from: { id: number; at: number } | null = null; // pressed, perhaps a drag
    let dragging = false;
    let quietUntil = 0; // no click right after a drag
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      noted.current();
      m().glideTo(m().heading + d * (e.deltaMode === 1 ? 30 : 0.8));
    };
    const onDown = (e: PointerEvent) => {
      if (from || !(e.pointerType === "touch" ? e.button === 0 : e.button === 1)) return;
      if ((e.target as Element).closest(".ma-track,.ma-scroll-arrow")) return;
      from = { id: e.pointerId, at: along(e) };
      dragging = false;
      m().stop(); // catching a coasting dock stops it
      m().jumpTo(m().offset);
    };
    const onMovePtr = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      if (e.pointerType !== "touch" && !(e.buttons & 4)) {
        onUp(e); // let go outside the window
        return;
      }
      const d = along(e) - from.at;
      if (!dragging) {
        if (Math.abs(d) < 6) return; // a plain press
        dragging = true;
        from.at += Math.sign(d) * 6; // starts from here, without a jump
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* the pointer has just gone */
        }
        noted.current();
        m().grab();
      }
      m().dragTo(along(e) - from.at, e.timeStamp);
    };
    const onUp = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      from = null;
      if (!dragging) {
        m().glideTo(m().offset); // back inside if it was caught past an end
        return;
      }
      dragging = false;
      quietUntil = Date.now() + 300;
      m().release(e.timeStamp);
    };
    const noAutoScroll = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      if (Date.now() >= quietUntil) return;
      e.preventDefault();
      e.stopPropagation();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMovePtr);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("mousedown", noAutoScroll);
    el.addEventListener("click", onClick, true);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMovePtr);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("mousedown", noAutoScroll);
      el.removeEventListener("click", onClick, true);
    };
  }, [scrolls, v, dock.dockScale]);

  // ---- the arrows: a click goes on by a screenful, holding keeps going ----
  const held = useRef({ timer: 0, on: false });
  const stopHold = () => {
    win.clearTimeout(held.current.timer);
    motion.current?.letGo();
  };
  useEffect(() => () => win.clearTimeout(held.current.timer), []);
  const mouse = (style.pointerEvents === "none" && dock.dockMode === "hover" ? "none" : "auto") as CSSProperties["pointerEvents"];
  const arrow = (dir: -1 | 1) => (
    <button
      className="ma-btn ma-scroll-arrow"
      aria-label={dir < 0 ? "Scroll dock back" : "Scroll dock forward"}
      style={{ width: v ? "100%" : px(ARROW), height: v ? px(ARROW) : undefined, pointerEvents: mouse }}
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        held.current.on = false;
        if (e.button !== 0) return;
        win.clearTimeout(held.current.timer);
        held.current.timer = win.setTimeout(() => {
          held.current.on = true;
          motion.current?.hold(dir);
        }, 350);
      }}
      onPointerUp={stopHold}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      onClick={() => {
        const m = motion.current;
        if (held.current.on || !m) {
          held.current.on = false;
          return;
        }
        m.glideTo(pageFrom(m.strip, m.heading, dir));
      }}
    >
      <span className="ma-bgl" />
      <span className="ma-hl" />
      <span className="ma-in">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={v ? (dir < 0 ? "M5 15l7-7 7 7" : "M5 9l7 7 7-7") : dir < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
        </svg>
      </span>
    </button>
  );

  // ---- the trackbar: grab the dash and slide it, or press anywhere on the line to go there ----
  const grip = useRef<{ at: number; offset: number } | null>(null);
  const onTrack = (e: RPointerEvent<HTMLDivElement>) => {
    const m = motion.current;
    const t = track.current;
    if (!m || !t || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const r = t.getBoundingClientRect();
    const k = dock.dockScale / 100;
    const at = (v ? e.clientY - r.top : e.clientX - r.left) / k;
    const s = m.strip;
    const bits = trackBits(s, m.offset, trackLen);
    const onDash = bits.dash.some(([a, n]) => at >= a - 5 && at <= a + n + 5);
    let offset = m.offset;
    if (!onDash) {
      // the dash comes to the pointer, and can be slid on from there
      const from = at - bits.size / 2;
      const goal = s.loop ? (from / trackLen) * s.period : from * trackRatio(s, trackLen, bits.size);
      offset = s.loop ? goal + Math.round((m.offset - goal) / s.period) * s.period : clamp(goal, 0, s.max);
      m.glideTo(offset);
    } else m.stop();
    grip.current = { at, offset };
    t.setAttribute("data-held", "");
    noted.current();
    try {
      t.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer has just gone */
    }
  };
  const onTrackMove = (e: RPointerEvent<HTMLDivElement>) => {
    const m = motion.current;
    const t = track.current;
    const g = grip.current;
    if (!m || !t || !g) return;
    if (!(e.buttons & 1)) {
      endTrack();
      return;
    }
    const r = t.getBoundingClientRect();
    const at = (v ? e.clientY - r.top : e.clientX - r.left) / (dock.dockScale / 100);
    if (Math.abs(at - g.at) < 1) return;
    const size = trackBits(m.strip, m.offset, trackLen).size;
    m.jumpTo(g.offset + (at - g.at) * trackRatio(m.strip, trackLen, size));
  };
  const endTrack = () => {
    grip.current = null;
    track.current?.removeAttribute("data-held");
    const m = motion.current;
    if (m) m.glideTo(m.heading); // settles on whole pixels
  };
  const thick = px(TRACK);
  const line = (kind: "line" | "dash", size: number) =>
    [0, 1].map((k) => (
      <i key={kind + k} {...{ [`data-${kind}`]: "" }} style={v ? { left: (thick - size) / 2, width: size } : { top: (thick - size) / 2, height: size }} />
    ));
  const bar = box.track && (
    <div
      ref={track}
      className="ma-track"
      data-ma-track=""
      style={{ [v ? "width" : "height"]: thick, [v ? "height" : "width"]: "100%", pointerEvents: mouse, "--ma-grow": v ? "scaleX(1.5)" : "scaleY(1.5)" } as CSSProperties}
      onPointerDown={onTrack}
      onPointerMove={onTrackMove}
      onPointerUp={endTrack}
      onPointerCancel={endTrack}
      onMouseDown={(e) => e.preventDefault()}
    >
      {line("line", 1.5)}
      {line("dash", 3)}
    </div>
  );

  // the buttons as given, laid over one another at the start; paint() moves each to its place
  const items = Children.toArray(children).filter(isValidElement) as ReactElement<{ style?: CSSProperties }>[];
  const across = (size: number) => (dock.dockAlign === "center" ? (box.cross - size) / 2 : dock.dockAlign === "end" ? box.cross - size : 0);
  const placed = Array.from({ length: strip.copies }, (_, c) =>
    items.map((b, i) =>
      cloneElement(b, {
        key: `${dock.customButtons[i]?.id ?? i}~${c}`,
        style: { ...b.props.style, left: v ? px(across(Number(b.props.style?.width) || 0)) : 0 },
      } as { style?: CSSProperties })
    )
  );
  const shelf = (end: 0 | 1) => (
    <span
      className="ma-shelf"
      style={{
        ...(v ? { left: 0, right: 0, height: 9, [end ? "bottom" : "top"]: 0 } : { top: 0, bottom: 0, width: 9, [end ? "right" : "left"]: 0 }),
        background: `linear-gradient(${v ? (end ? "to top" : "to bottom") : end ? "to left" : "to right"},rgba(0,0,0,.5),transparent)`,
      }}
    />
  );
  const shelves = scrolls && dock.scrollEdge === "shelf";
  const outline: CSSProperties = measured && !dock.dockBackdrop
    ? { background: "rgba(120,170,255,.14)", boxShadow: "0 0 0 1px rgba(160,200,255,.55)", borderRadius: 8 }
    : {};
  return (
    <div
      ref={frame}
      data-ma-frame=""
      style={{ ...style, ...outline, flexDirection: v ? "row" : "column", alignItems: "stretch", gap: 0, pointerEvents: "none" }}
    >
      {dock.scrollTrack === "before" && bar}
      <div style={{ display: "flex", flexDirection: v ? "column" : "row", gap }} {...{ "data-stroke": dock.dockStroke ? "1" : undefined }}>
        {box.arrows && arrow(-1)}
        <div
          {...panelProps}
          ref={panelRef}
          data-ma-scroll=""
          data-catch="1"
          style={{
            position: "relative", flex: "none", width: v ? box.cross : box.view, height: v ? box.view : box.cross,
            clipPath: "inset(0 round 6px)", visibility: style.visibility, pointerEvents: mouse, touchAction: "none",
          }}
        >
          {placed}
          {shelves && shelf(0)}
          {shelves && shelf(1)}
        </div>
        {box.arrows && arrow(1)}
      </div>
      {dock.scrollTrack === "after" && bar}
    </div>
  );
};

// The settings (Dock Scrolling, in a dock's settings). A function, not a component, so the panel sees its rows and
// can turn off the last one's divider like in any other group.
export function scrollSettings(d: DockLike, upd: (p: Partial<ScrollCfg>) => void): ReactNode {
  const { Row, Toggle, Dropdown, Slider } = kit().ui;
  const v = d.dockVertical;
  const win = kit().mainWindow();
  const { W, H } = win ? screenOf(win) : { W: 1280, H: 800 };
  const longest = Math.max(400, Math.floor((v ? H : W) / (d.dockScale / 100) / 10) * 10);
  return (
    <>
      <Row>
        <Toggle
          label="Scrolling Dock"
          description="Give the dock a set length and scroll through its buttons inside it"
          checked={d.dockScroll}
          onChange={(on: boolean) => upd({ dockScroll: on })}
        />
      </Row>
      {d.dockScroll && (
        <>
          <Row>
            <Slider
              tick={SCROLL_DEFAULTS.scrollLength}
              label="Dock Length"
              description="The dock's area is shown on screen while you adjust it"
              value={d.scrollLength}
              min={SCROLL_MIN}
              max={longest}
              step={10}
              showValue
              onChange={(n: number) => upd({ scrollLength: n })}
            />
          </Row>
          <Row>
            <Dropdown
              label="When You Reach the End"
              rgOptions={[
                { data: false, label: "Stop (Fixed Start and End)" },
                { data: true, label: "Loop Back Around (Carousel)" },
              ]}
              selectedOption={d.scrollLoop}
              onChange={(o: { data: boolean }) => upd({ scrollLoop: o.data })}
            />
          </Row>
          <Row>
            <Dropdown
              label="Dock Edges"
              rgOptions={[
                { data: "fade", label: "Buttons Fade Out" },
                { data: "shelf", label: "Buttons Slide Under" },
              ]}
              selectedOption={d.scrollEdge}
              onChange={(o: { data: DockLike["scrollEdge"] }) => upd({ scrollEdge: o.data })}
            />
          </Row>
          <Row>
            <Toggle
              label="Scroll Arrows"
              description="Click to move along, hold to keep going"
              checked={d.scrollArrows}
              onChange={(on: boolean) => upd({ scrollArrows: on })}
            />
          </Row>
          <Row>
            <Dropdown
              label="Trackbar"
              rgOptions={[
                { data: "none", label: "None" },
                { data: "before", label: v ? "Left of the Buttons" : "Above the Buttons" },
                { data: "after", label: v ? "Right of the Buttons" : "Below the Buttons" },
              ]}
              selectedOption={d.scrollTrack}
              onChange={(o: { data: DockLike["scrollTrack"] }) => upd({ scrollTrack: o.data })}
            />
          </Row>
        </>
      )}
    </>
  );
}
