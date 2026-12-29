// Steam's on-screen keyboard: opening it, and knowing whether it is up.
// Neither a steam:// link nor a virtual controller's Steam+X made the keyboard appear, so this asks
// Steam's own UI for it, trying several routes in turn and stopping as soon as Steam reports the
// keyboard is showing. What it finds and tries is written to the plugin log so it can be refined.
import { Router } from "@decky/ui";
import { logDebug } from "../core/backend";
import { callIf, fiberProps, protoNames, Rec } from "./internals";
import { bottomStack } from "./bottom-bar";

// Steam's keyboard manager object, wherever this Steam build keeps it
// Steam's "keyboard is showing" value. On current Steam (seen in a real log) it is not a plain
// true/false but a small observable object holding the value, so the value is unwrapped here.
// Returns null when it cannot be read; the object's shape is logged once ("osk flag shape").
let flagShapeLogged = false;
export function kbFlag(vkm: Rec | null | undefined): boolean | null {
  if (!vkm) return null;
  let v: unknown;
  try {
    v = vkm.IsShowingVirtualKeyboard;
  } catch {
    return null;
  }
  if (typeof v === "boolean") return v;
  if (v && typeof v === "object") {
    const o = v as Rec;
    for (const k of ["Value", "value", "m_value", "m_bValue", "m_currentValue", "current"]) {
      try {
        if (typeof o[k] === "boolean") return o[k] as boolean;
      } catch {
        /* next */
      }
    }
    for (const k of ["get", "GetValue", "Get"]) {
      try {
        if (typeof o[k] === "function") {
          const g = (o[k] as () => unknown).call(o);
          if (typeof g === "boolean") return g;
        }
      } catch {
        /* next */
      }
    }
    if (!flagShapeLogged) {
      flagShapeLogged = true;
      logDebug(`osk flag shape: ${protoNames(o).slice(0, 40).join(",")}`).catch(() => {});
    }
  }
  return null;
}

export function findVkm(w: Window | null): { vkm: Rec; where: string } | null {
  const inst = (Router as unknown as {
    WindowStore?: { GamepadUIMainWindowInstance?: { BrowserWindow?: Window; VirtualKeyboardManager?: unknown } };
  } | undefined)?.WindowStore?.GamepadUIMainWindowInstance;
  const tries: [string, unknown][] = [
    ["field window", w ? (w as unknown as Rec).VirtualKeyboardManager : undefined],
    ["plugin window", (window as unknown as Rec).VirtualKeyboardManager],
    ["main instance", inst?.VirtualKeyboardManager],
    ["main window", inst?.BrowserWindow ? (inst.BrowserWindow as unknown as Rec).VirtualKeyboardManager : undefined],
  ];
  for (const [where, v] of tries) {
    if (v && typeof v === "object") return { vkm: v as Rec, where };
  }
  return null;
}

// The same handler Steam runs when A is pressed on a focused field
function activateViaProps(chain: Rec[], el: HTMLElement) {
  const evt = {
    type: "vgp_onok",
    detail: { button: 1, source: 1 },
    target: el,
    currentTarget: el,
    stopPropagation() {},
    preventDefault() {},
  };
  for (const name of ["onOKButton", "onActivate"]) {
    for (const p of chain) {
      if (typeof p[name] === "function") {
        (p[name] as (e: unknown) => void)(evt);
        return;
      }
    }
  }
}

// A tap with a finger, which Steam already turns into "show the keyboard"
function touchTap(el: HTMLElement) {
  const w = el.ownerDocument.defaultView as unknown as (Window & { PointerEvent: typeof PointerEvent }) | null;
  if (!w) return;
  const r = el.getBoundingClientRect();
  const init: PointerEventInit = {
    bubbles: true,
    cancelable: true,
    composed: true,
    pointerType: "touch",
    pointerId: 91,
    isPrimary: true,
    clientX: r.left + r.width / 2,
    clientY: r.top + r.height / 2,
  };
  for (const t of ["pointerdown", "pointerup", "click"]) el.dispatchEvent(new w.PointerEvent(t, init));
}

// Asks Steam to show its on-screen keyboard, trying routes in turn until Steam reports it is showing:
// 1) keyboard manager SetActiveVirtualKeyboardTarget + ShowVirtualKeyboard, 2) ShowVirtualKeyboard(el),
// 3) the field's own React onOKButton/onActivate (what pressing A does), 4) a synthetic touch tap.
// WHY a ladder: Steam's internals differ between versions, and steam:// URLs and a virtual gamepad were
// both tried and did not work. The attempt is logged ("osk ...") so a future Steam change can be diagnosed.
// Only one attempt at a time, and the route that worked last time is tried first next time.
// WHY: if Steam's "keyboard is showing" flag reacts slowly, moving on to the next route too early
// opened the keyboard several times (several clicks of the keyboard sound, the Enter key label
// flickering between "Search" and "Enter").
let oskBusy = false;
let oskGoodStep = "";
const OSK_STEP_WAIT_MS = 500; // time Steam gets to show the keyboard before the next route is tried

export function openOsk(el: HTMLElement | null, why: string) {
  if (oskBusy) return;
  const doc = el?.ownerDocument ?? null;
  const win = doc?.defaultView ?? null;
  const found = findVkm(win);
  const vkm = found ? found.vkm : null;
  const flagUp = () => kbFlag(vkm) === true;
  // "showing" = Steam's flag, or a keyboard visible in the page
  const showing = () => flagUp() || (!!doc && !!win && !!keyboardInDom(doc, win));
  if (showing()) return;

  const chain = el ? fiberProps(el) : [];
  const names = new Set<string>();
  chain.forEach((p) =>
    Object.keys(p).forEach((k) => {
      if (typeof p[k] === "function" || k === "virtualKeyboardProps") names.add(k);
    })
  );
  const methods = vkm
    ? protoNames(vkm).filter((k) => {
        try {
          return typeof vkm[k] === "function";
        } catch {
          return false;
        }
      })
    : [];

  let steps: [string, () => void][] = [];
  if (vkm) {
    steps.push([
      "vkm.target+show",
      () => {
        callIf(vkm, "SetActiveVirtualKeyboardTarget", el);
        callIf(vkm, "ShowVirtualKeyboard");
      },
    ]);
    steps.push(["vkm.show(el)", () => void callIf(vkm, "ShowVirtualKeyboard", el)]);
  }
  if (el) {
    steps.push(["props.activate", () => activateViaProps(chain, el)]);
    steps.push(["touch tap", () => touchTap(el)]);
  }
  // the route that worked last time goes first
  const good = steps.find((st) => st[0] === oskGoodStep);
  if (good) steps = [good, ...steps.filter((st) => st !== good)];

  const tried: string[] = [];
  let i = 0;
  oskBusy = true;
  const finish = () => {
    oskBusy = false;
    if (showing() && tried.length) oskGoodStep = tried[tried.length - 1];
    logDebug(
      `osk why=${why} vkm=${found ? found.where : "none"} methods=[${methods.join(",")}] ` +
        `props=[${Array.from(names).join(",")}] tried=[${tried.join(",")}] flag=${flagUp()} showing=${showing()} ` +
        `bottom=[${doc && win ? bottomStack(doc, win) : ""}]`
    ).catch(() => {});
  };
  const next = () => {
    if ((i > 0 && showing()) || i >= steps.length) {
      finish();
      return;
    }
    const [name, fn] = steps[i++];
    tried.push(name);
    try {
      fn();
    } catch {
      tried.push(`${name}!error`);
    }
    window.setTimeout(next, OSK_STEP_WAIT_MS);
  };
  next();
}

// Dock button: puts the keyboard away if it is up, otherwise opens it for the focused field.
// Putting it away tries every keyboard-manager method whose name says hide / close / dismiss, one
// at a time, until Steam reports the keyboard gone; finally it lets go of the text field's focus.
// What was tried is logged ("osk hide ...").
export function toggleOsk(doc: Document) {
  const a = doc.activeElement as HTMLElement | null;
  const el = a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable) ? a : null;
  const win = doc.defaultView;
  const found = findVkm(win);
  const vkm = found?.vkm ?? null;
  // "up" = Steam's flag says so, or the keyboard is visible in the page
  const up = () => kbFlag(vkm) === true || (!!win && !!keyboardInDom(doc, win));
  if (up()) {
    // Steam's keyboard manager (methods seen in a real log) has SetVirtualKeyboardHidden and
    // SetVirtualKeyboardDone; those are tried one at a time, then letting go of the text field.
    const steps: [string, () => void][] = [
      ["SetVirtualKeyboardHidden()", () => void callIf(vkm, "SetVirtualKeyboardHidden")],
      ["SetVirtualKeyboardHidden(true)", () => void callIf(vkm, "SetVirtualKeyboardHidden", true)],
      ["SetVirtualKeyboardDone()", () => void callIf(vkm, "SetVirtualKeyboardDone")],
      ["blur", () => (doc.activeElement as HTMLElement | null)?.blur?.()],
    ];
    const tried: string[] = [];
    let i = 0;
    const next = () => {
      if ((i > 0 && !up()) || i >= steps.length) {
        logDebug(`osk hide tried=[${tried.join(",")}] still-showing=${up()}`).catch(() => {});
        return;
      }
      const [n, fn] = steps[i++];
      tried.push(n);
      try {
        fn();
      } catch {
        tried.push(`${n}!error`);
      }
      window.setTimeout(next, 350);
    };
    next();
    return;
  }
  openOsk(el, "dock");
}

// The on-screen rectangle of Steam's keyboard in this document, or null if none is visible.
// Two ways, because Steam's class names are hashed and only partly readable:
//  1. an element whose class mentions the virtual keyboard;
//  2. probing a few points along the bottom of the screen (where the keyboard appears) and
//     looking for any element there, or a near ancestor, whose class mentions "keyboard".
export function keyboardInDom(doc: Document, win: Window): DOMRect | null {
  const ok = (el: HTMLElement | null): DOMRect | null => {
    if (!el || el.closest("[data-ma-root]")) return null;
    const r = el.getBoundingClientRect();
    if (r.height < 60 || r.width < 120 || r.bottom <= 0 || r.top >= win.innerHeight) return null;
    const cs = win.getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && parseFloat(cs.opacity) > 0.1 ? r : null;
  };
  const W = win.innerWidth;
  const H = win.innerHeight;
  // Steam's keyboard as seen in a real log: a "Layout_qwerty" (or other layout) element holding
  // "Row_1".."Row_5" key rows. The rectangle used is the largest ancestor that is still only
  // keyboard-sized (its top below the upper quarter of the screen), so it includes the panel the
  // keys sit on.
  for (const lay of Array.from(doc.querySelectorAll<HTMLElement>('[class*="Layout_"]'))) {
    if (!lay.querySelector('[class*="Row_"]')) continue;
    const base = ok(lay);
    if (!base) continue;
    let best = base;
    let el = lay.parentElement;
    for (let d = 0; el && d < 5; d++, el = el.parentElement) {
      const r = el.getBoundingClientRect();
      if (r.top < H * 0.25 || r.width > W + 2 || r.height < base.height) break;
      best = r;
    }
    return best;
  }
  const direct = ok(doc.querySelector<HTMLElement>('[class*="irtualkeyboard" i], [class*="irtualKeyboard"]'));
  if (direct) return direct;
  for (const [fx, y] of [
    [0.5, H - 40],
    [0.3, H - 90],
    [0.7, H - 90],
  ] as [number, number][]) {
    for (const hit of doc.elementsFromPoint(W * fx, y).slice(0, 6)) {
      let el: HTMLElement | null = hit as HTMLElement;
      let best: HTMLElement | null = null;
      for (let d = 0; el && d < 8; d++, el = el.parentElement) {
        if (/keyboard/i.test(String(el.className))) best = el; // keep climbing: the outermost one wins
      }
      const r = ok(best);
      // a keyboard is wide and sits on the bottom edge; anything else is not it
      if (r && r.bottom >= H - 4 && r.width >= W * 0.4) return r;
    }
  }
  return null;
}

// Calls `f` the moment Steam's "keyboard is showing" value changes, when that value can be followed (it is an
// observable object on current Steam). Returns how to stop, or null when it cannot (then only polling tells).
export function followKbFlag(vkm: Rec | undefined, f: () => void): (() => void) | null {
  try {
    const v = vkm?.IsShowingVirtualKeyboard as Rec | undefined;
    if (!v || typeof v !== "object" || typeof v.Subscribe !== "function") return null;
    const sub = (v.Subscribe as (cb: () => void) => unknown).call(v, f);
    return () => {
      if (typeof sub === "function") (sub as () => void)();
      else callIf(sub, "Unsubscribe");
    };
  } catch {
    return null;
  }
}
