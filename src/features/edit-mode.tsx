// On-screen editing, shared by "Move Dock on Screen" and "Rearrange Dock Buttons": the panel closes, the screen dims
// behind the dock being edited, a small bar says what to do, and nothing reaches Steam until editing ends.
// Changes are a draft: the real dock shows them at once (see draftOf), but they are saved only on Save.
// Leaving any other way (Esc, a controller's B, the mouse's Back button, and for rearranging a click beside the
// dock) asks first when something was changed.
import { CSSProperties, ReactNode, useEffect, useRef, useState } from "react";
import { FEATURES } from "./flags";
import { kit, makeStore, screenOf, TOP, type DockLike } from "./kit";

export type Edit = {
  mode: "move" | "arrange";
  id: string; // the dock
  asking: boolean; // "Save ...?" is open
  since: number;
  x: number; y: number; x0: number; y0: number; // move: the draft place, and where it began
  order: string[]; order0: string[]; // arrange: the draft order (button ids), and the first one
};
export const edit = makeStore<Edit | null>(null);
export const editing = () => edit.get() !== null;
export const patchEdit = (p: Partial<Edit>) => {
  const e = edit.get();
  if (e) edit.set({ ...e, ...p });
};
const indexOf = (id: string) => kit().docks().findIndex((d) => d.id === id);
const changed = (e: Edit) => (e.mode === "move" ? e.x !== e.x0 || e.y !== e.y0 : e.order.join() !== e.order0.join());

export function startEdit(mode: Edit["mode"], id: string) {
  const d = kit().docks()[indexOf(id)];
  if (!d || editing()) return;
  const order = d.customButtons.map((b) => b.id);
  kit().leavePanel();
  kit().log(`edit ${mode}: start ${d.dockAnchor} ${d.dockX},${d.dockY}`);
  edit.set({ mode, id, asking: false, since: Date.now(), x: d.dockX, y: d.dockY, x0: d.dockX, y0: d.dockY, order, order0: order });
}
export function endEdit(save: boolean) {
  const e = edit.get();
  if (!e) return;
  const i = indexOf(e.id);
  if (save && i >= 0 && changed(e)) {
    if (e.mode === "move") kit().saveDock(i, { dockX: e.x, dockY: e.y });
    else {
      // the buttons as they are now, in the new order (any added meanwhile stay last)
      const at = (b: { id: string }) => (e.order.indexOf(b.id) + 1 || 1e6);
      kit().saveDock(i, { customButtons: [...kit().docks()[i].customButtons].sort((a, b) => at(a) - at(b)) });
    }
  }
  kit().log(`edit ${e.mode}: ${save && changed(e) ? "saved" : "left"} ${e.mode === "move" ? `${e.x},${e.y}` : e.order.join(" ")}`);
  edit.set(null);
  if (i < 0) return; // the dock was removed meanwhile
  cameFrom = { key: `${e.mode}:${e.id}`, until: Date.now() + 5000 };
  kit().backToPanel();
}
// Around the panel button that starts an editor: when the panel comes back afterwards, it is scrolled to that button.
let cameFrom: { key: string; until: number } | null = null;
export const ComeBack = ({ mode, id, children }: { mode: Edit["mode"]; id: string; children?: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (cameFrom?.key !== `${mode}:${id}` || Date.now() > cameFrom.until) return undefined;
    cameFrom = null;
    // once as soon as the panel is there, and once more when it has finished opening
    const show = () => ref.current?.scrollIntoView({ block: "center" });
    const timers = [window.setTimeout(show, 80), window.setTimeout(show, 450)];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);
  return <div ref={ref}>{children}</div>;
};
// Leaving without having said whether to save.
export function askOrEnd() {
  const e = edit.get();
  if (!e) return;
  if (changed(e)) patchEdit({ asking: true });
  else endEdit(false);
}

// ---- for index.tsx's Dock ----
// The dock with the draft place in it, while it is being moved.
export function draftOf<T extends DockLike>(d: T, e: Edit | null): T {
  return e && e.mode === "move" && e.id === d.id ? { ...d, dockX: e.x, dockY: e.y } : d;
}
// The edited dock is drawn above the dimmed screen, every other dock under it.
export const dockLayer = (id: string, e: Edit | null) => (!e || e.id === id ? TOP : TOP - 2);
// Always-visible docks never leave the screen (a place set on a bigger screen, or a dock that has grown).
export function onScreen(d: DockLike, win: Window, w: number, h: number): { x: number; y: number } {
  if (!FEATURES.moveDock) return { x: d.dockX, y: d.dockY };
  const { W, H } = screenOf(win);
  return { x: Math.min(d.dockX, Math.max(0, W - w)), y: Math.min(d.dockY, Math.max(0, H - h)) };
}
// Does the mouse belong to one of our own surfaces here (so the plugin's other mouse helpers stay out of it)?
export const oursAt = (t: EventTarget | null) =>
  editing() || (!!t && typeof (t as Element).closest === "function" && !!(t as Element).closest("[data-ma-frame],[data-ma-edit]"));

export const EDIT_CSS = `
@keyframes ma-in{from{opacity:0}to{opacity:1}}
@keyframes ma-rise{from{opacity:0;transform:translate(-50%,10px)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes ma-pop{from{opacity:0;transform:translate(-50%,-50%) scale(.96)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
.ma-scrim{position:fixed;inset:0;background:rgba(6,8,12,.58);animation:ma-in .18s ease;touch-action:none}
.ma-sheet{position:fixed;left:50%;color:#fff;background:#23262e;border-radius:10px;box-sizing:border-box;
  box-shadow:0 0 0 1px rgba(255,255,255,.09),0 12px 40px rgba(0,0,0,.55);font-size:14px;line-height:20px;user-select:none}
.ma-bar{transform:translate(-50%,0);display:flex;align-items:center;gap:18px;padding:12px 12px 12px 18px;
  animation:ma-rise .22s cubic-bezier(.2,.8,.2,1);white-space:nowrap;max-width:calc(100% - 24px)}
.ma-ask{top:50%;transform:translate(-50%,-50%);width:min(420px,calc(100% - 32px));padding:22px 22px 18px;
  animation:ma-pop .16s cubic-bezier(.2,.8,.2,1)}
.ma-sheet b{display:block;font-size:16px;line-height:22px;font-weight:700}
.ma-sheet small{display:block;font-size:13px;line-height:18px;color:#b8bcbf}
.ma-act{appearance:none;border:none;border-radius:4px;min-height:36px;padding:0 16px;font:inherit;font-weight:500;color:#fff;
  background:#3d4450;cursor:pointer;white-space:nowrap;transition:background .12s ease}
.ma-act:hover{background:#5b6371}
.ma-act[data-main]{background:#1a73d9}
.ma-act[data-main]:hover{background:#2f8bf5}
.ma-act[data-at]{box-shadow:0 0 0 2px #23262e,0 0 0 4px #fff}
.ma-num{display:inline-block;min-width:3.2ch;text-align:right;font-variant-numeric:tabular-nums;color:#fff;font-weight:600}
`;

type Key = "back" | "ok" | "left" | "right" | "up" | "down";
const KEYS: Record<string, Key> = {
  Escape: "back", BrowserBack: "back", GoBack: "back", Enter: "ok", NumpadEnter: "ok",
  ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
};
// Steam passes a controller on to its pages as "vgp_..." events carrying a button number.
const PAD: Record<number, Key> = { 1: "ok", 2: "back", 9: "up", 10: "down", 11: "left", 12: "right" };
let padLogged = 0;

// Keyboard, controller and the mouse's Back button while editing. They are kept from Steam.
function useEditKeys(win: Window, onKey: (k: Key, big: boolean) => void) {
  const f = useRef(onKey);
  f.current = onKey;
  useEffect(() => {
    let last = { k: "" as string, t: 0, type: "" };
    const kill = (e: Event) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const send = (k: Key, type: string, big: boolean) => {
      const now = Date.now();
      // one press can arrive in two forms (a key and a controller event, or two controller events)
      if (last.k === k && last.type !== type && now - last.t < 120) return;
      last = { k, t: now, type };
      if (now - (edit.get()?.since ?? 0) < 250) return; // the press that opened this
      f.current(k, big);
    };
    const key = (e: KeyboardEvent) => {
      const k = KEYS[e.key] ?? KEYS[e.code];
      if (!k) return;
      kill(e);
      if (e.type === "keydown" && !(e.repeat && (k === "ok" || k === "back"))) send(k, "key", e.shiftKey);
    };
    const pad = (e: Event) => {
      const n = (e as CustomEvent<{ button?: number }>).detail?.button;
      const k: Key | undefined = e.type === "vgp_oncancel" ? "back" : e.type === "vgp_onok" ? "ok" : PAD[n ?? -1];
      if (padLogged++ < 6) kit().log(`edit: controller ${e.type} ${String(n)} -> ${k ?? "ignored"}`);
      if (!k) return;
      kill(e);
      send(k, e.type, false);
    };
    const mouseBack = (e: MouseEvent) => {
      if (e.button !== 3) return;
      kill(e);
      if (e.type === "mouseup") send("back", "mouse", false);
    };
    const pads = ["vgp_onbuttondown", "vgp_ondirection", "vgp_oncancel", "vgp_onok"];
    const mice = ["mousedown", "mouseup", "auxclick"];
    win.addEventListener("keydown", key, true);
    win.addEventListener("keyup", key, true);
    pads.forEach((t) => win.addEventListener(t, pad, true));
    mice.forEach((t) => win.addEventListener(t, mouseBack as EventListener, true));
    return () => {
      win.removeEventListener("keydown", key, true);
      win.removeEventListener("keyup", key, true);
      pads.forEach((t) => win.removeEventListener(t, pad, true));
      mice.forEach((t) => win.removeEventListener(t, mouseBack as EventListener, true));
    };
  }, [win]);
}

// The question on leaving. Mouse, touch, keyboard and controller can all answer it.
const Ask = ({ win, title, stay }: { win: Window; title: string; stay: string }) => {
  const [at, setAt] = useState(-1); // the answer chosen with keys; none is marked until they are used
  const back = () => patchEdit({ asking: false });
  const acts = [
    { text: "Save", run: () => endEdit(true), main: true },
    { text: "Don't Save", run: () => endEdit(false) },
    { text: stay, run: back },
  ];
  useEditKeys(win, (k) => {
    if (k === "back") back();
    else if (k === "ok") acts[Math.max(0, at)].run();
    else setAt((n) => (n < 0 ? 0 : (n + (k === "right" || k === "down" ? 1 : 2)) % 3));
  });
  return (
    <>
      <div className="ma-scrim" style={{ zIndex: TOP }} onPointerDown={(e) => e.preventDefault()} />
      <div className="ma-sheet ma-ask" role="alertdialog" aria-label={title} style={{ zIndex: TOP }}>
        <b>{title}</b>
        <small style={{ marginTop: 6 }}>Your changes have not been saved yet.</small>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 20 }}>
          {acts.map((a, i) => (
            <button key={a.text} className="ma-act" data-main={a.main ? "" : undefined} data-at={at === i ? "" : undefined}
              style={{ flex: "1 1 auto" }} onMouseDown={(e) => e.preventDefault()} onClick={a.run}>
              {a.text}
            </button>
          ))}
        </div>
      </div>
    </>
  );
};

// What both editors share: the dimmed screen, the bar, the question. `low`: the dock is in the lower half of the
// screen, so the bar goes to the upper half (it never covers the dock).
export const EditFrame = ({ win, title, hint, low, save, question, stay, onOutside, onKey, children }: {
  win: Window; title: string; hint: ReactNode; low: boolean; save: string; question: string; stay: string;
  onOutside?: () => void;
  onKey?: (k: Key, big: boolean) => void;
  children?: ReactNode;
}) => {
  const e = edit.use();
  const asking = !!e?.asking;
  const bar: CSSProperties = low ? { top: "22%" } : { bottom: "22%" };
  return (
    <div data-ma-edit="" onContextMenu={(ev) => ev.preventDefault()}>
      <div className="ma-scrim" style={{ zIndex: TOP - 1 }} onMouseDown={(ev) => ev.preventDefault()}
        onClick={() => onOutside?.()} />
      {children}
      {!asking && (
        <div className="ma-sheet ma-bar" style={{ ...bar, zIndex: TOP }} role="dialog" aria-label={title}>
          <div style={{ overflow: "hidden" }}>
            <b>{title}</b>
            <small>{hint}</small>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="ma-act" onMouseDown={(ev) => ev.preventDefault()} onClick={() => endEdit(false)}>Cancel</button>
            <button className="ma-act" data-main="" onMouseDown={(ev) => ev.preventDefault()} onClick={() => endEdit(true)}>{save}</button>
          </div>
          <EditKeys win={win} onKey={(k, big) => (k === "back" ? askOrEnd() : k === "ok" ? endEdit(true) : onKey?.(k, big))} />
        </div>
      )}
      {asking && <Ask win={win} title={question} stay={stay} />}
    </div>
  );
};
const EditKeys = ({ win, onKey }: { win: Window; onKey: (k: Key, big: boolean) => void }) => {
  useEditKeys(win, onKey);
  return null;
};
