// Mighty Mouse - frontend (runs inside Steam's UI through Decky Loader).
//
// PURPOSE: let the Steam / Big Picture interface be used with a mouse alone (accessibility).
// OVERVIEW (ARCHITECTURE.md has the reasoning behind each decision, a map of every feature with how to
// remove it, and the list of Steam / Decky internals used here):
//   - Overlay      : drawn into Steam's main window <body>; holds the row arrows (hovered row, or every
//                    row), up to four docks, the clock button and the Accessibility-page shortcut.
//                    Hides what the on-screen keyboard would cover.
//   - Content      : the settings panel in the Quick Access menu (DockSettings for each dock).
//   - Hooks        : useMiddleDrag (touch-style sliding), useAutoOsk (click a text field -> keyboard),
//                    useWheelRelease, useOverlayHidden.
//   - Steam helpers: openQam, openOsk, toggleScreenReader... call Steam's private UI objects, best
//                    effort, never throw.
// The file is split into sections marked "// ---------- name ----------", in the order of the code map
// in ARCHITECTURE.md. The backend (main.py) reads the mouse buttons for chords, presses keys, stores
// settings, switches audio output and watches Steam's web browser for text-field clicks.
// Everything here must tolerate Steam changing.
import { addEventListener, definePlugin, removeEventListener, routerHook } from "@decky/api";
import {
  ButtonItem, DialogButton, DropdownItem, Focusable, Navigation, PanelSection, PanelSectionRow, SliderField,
  staticClasses, TextField, ToggleField,
} from "@decky/ui";
import * as DeckyUI from "@decky/ui";
import {
  Children, cloneElement, ComponentProps, createContext, createElement, FC, Fragment, isValidElement, ReactElement,
  ReactNode, useContext, useLayoutEffect, useRef, useState,
} from "react";
import { createPortal } from "react-dom";
import { useSafeEffect } from "./core/safe-effect";
import { makeSignal, useSignal } from "./core/signals";
import { BUILD } from "./core/build";
import { getPluginName, logDebug, saveLog } from "./core/backend";
import {
  Anchor, ChordAction, current, CustomButton, DEFAULTS, DOCK_DEFAULTS, DOCK_NAME_MAX, dockCfg, DockCfg, dockLabel,
  getSettings, MAX_CUSTOM_BUTTONS, MAX_DOCKS, NEW_DOCK_STEP, pluginName, resetSettingsCall, ROLLOUT_BUTTON_OPACITY,
  setCurrent, setPluginName, Settings, settingsSignal, SIDE_EDGE_DEFAULT, TOP_BOTTOM_DEFAULT, update, updateDock,
  useSettings,
} from "./core/settings";
import { codeToKey, comboLabel, MODS, PRESETS } from "./core/keys";
import { currentPath, mainDocument, Rec, steamPath } from "./steam/internals";
import { openPluginPanel, openQam, toggleQam } from "./steam/quick-access";
import { armScrollGuard, unhookAll } from "./steam/scroll-guard";
import { findVkm, followKbFlag, kbFlag, keyboardInDom, openOsk } from "./steam/keyboard";
import { instanceWindow, isGameWindow, promoteToTopLayer, runningGameId, steamInstances } from "./steam/windows";
import { MightyIcon } from "./steam/icons";
import { qamOpen, sideMenuFor } from "./steam/side-menus";
import { useTip } from "./ui/tooltips";
import { Boundary } from "./ui/Boundary";
import { useMiddleDrag, useWheelRelease } from "./features/rows/middle-drag";
import { HoverArrows } from "./features/row-arrows/HoverArrows";
import { SHORTCUTS } from "./features/docks/shortcuts";
import {
  DEFAULT_DOCK_TEMPLATE, DOCK_TEMPLATES, DockTemplate, freeDockY, newDock, newId,
} from "./features/docks/new-dock";
import { CSS } from "./features/docks/styles";
import { docksShown, lastDockRects, NO_DOCK } from "./features/docks/layout";
import { rollOutPreview } from "./features/docks/use-roll-out";
import { breatheDockSoon, peekDockSoon, setBreathe } from "./features/docks/highlight";
import { Dock } from "./features/docks/Dock";

// "Copy an Existing Dock": an exact copy of dock `index`, 40 further from its top/bottom edge (and 40 more
// while another dock sits exactly there), named after it with (1), (2)...
function copyDock(index: number) {
  const src = dockCfg(current, index);
  if (!src || current.docks.length >= MAX_DOCKS) return;
  const names = new Set(current.docks.map((d, i) => dockLabel(d, i)));
  const base = dockLabel(src, index).replace(/\s\(\d+\)$/, "");
  let n = 1;
  while (names.has(`${base} (${n})`)) n++;
  const suffix = ` (${n})`;
  const d: DockCfg = {
    ...src,
    id: newId().slice(0, 6),
    dockName: base.slice(0, DOCK_NAME_MAX - suffix.length).trimEnd() + suffix,
    dockY: freeDockY(src.dockAnchor, src.dockX, Math.min(src.dockY + NEW_DOCK_STEP, 200)),
    customButtons: src.customButtons.map((b) => ({ ...b, id: newId() })).slice(0, MAX_CUSTOM_BUTTONS),
  };
  openNewDock(d.id);
  update({ docks: [...current.docks, d] });
}

// A new dock's section opens, and (one dock section open at a time) every other dock section shuts.
function openNewDock(id: string) {
  collapseAll((k) => current.docks.some((x) => k === `dock-${x.id}`));
  openGroups.add(`dock-${id}`);
}
// Opens Steam's own pop-up menu of the templates, under the title "Suggested Templates", led by "Copy an
// Existing Dock" (which opens a second menu listing the docks). False if this Steam / Decky version does
// not offer that menu (the caller then lists everything in the panel instead).
const COPY_DOCK_TITLE = "Copy an Existing Dock";
function popupMenu(target: EventTarget | undefined, title: string, items: { label: string; run: () => void }[]): boolean {
  const ui = DeckyUI as unknown as {
    showContextMenu?: (children: ReactNode, parent?: EventTarget) => unknown;
    Menu?: unknown;
    MenuItem?: unknown;
  };
  if (typeof ui.showContextMenu !== "function" || !ui.Menu || !ui.MenuItem) return false;
  try {
    const Menu = ui.Menu as FC<{ label: string; children?: ReactNode }>;
    const MenuItem = ui.MenuItem as FC<{ onSelected?: () => void; children?: ReactNode }>;
    ui.showContextMenu(
      <Menu label={title}>
        {items.map((it) => (
          <MenuItem key={it.label} onSelected={it.run}>
            {it.label}
          </MenuItem>
        ))}
      </Menu>,
      target ?? window
    );
    return true;
  } catch (e) {
    logDebug(`menu "${title}" failed: ${String(e)}`).catch(() => {});
    return false;
  }
}
// Every dock by its shown name, for "Copy an Existing Dock".
const dockChoices = () => current.docks.map((d, i) => ({ index: i, label: dockLabel(d, i) }));
// After a template is chosen: "Location", the four corners (in the Dock Corner list's order).
const LOCATION_TITLE = "Location";
const CORNERS: { data: Anchor; label: string }[] = [
  { data: "topLeft", label: "Top Left" },
  { data: "topRight", label: "Top Right" },
  { data: "bottomLeft", label: "Bottom Left" },
  { data: "bottomRight", label: "Bottom Right" },
];
// Opens a second menu a moment after the first one closes on selection.
const thenMenu = (target: EventTarget | undefined, title: string, items: { label: string; run: () => void }[]) => () =>
  window.setTimeout(() => popupMenu(target, title, items), 80);
function showTemplateMenu(target?: EventTarget): boolean {
  return popupMenu(target, "Suggested Templates", [
    {
      label: COPY_DOCK_TITLE, // copies keep their own place (40 further from the edge), so no Location step
      run: thenMenu(target, "Copy Which Dock?", dockChoices().map((c) => ({ label: c.label, run: () => copyDock(c.index) }))),
    },
    ...DOCK_TEMPLATES.map((t) => ({
      label: t.title,
      run: thenMenu(target, LOCATION_TITLE, CORNERS.map((c) => ({ label: c.label, run: () => addDock(t, c.data) }))),
    })),
  ]);
}
// Adds a dock made from a template in a corner, with its settings opened straight away.
function addDock(t: DockTemplate, corner: Anchor) {
  if (current.docks.length >= MAX_DOCKS) return;
  const d = { ...newDock(corner), ...t.look };
  if (t.look?.dockMode === "hover") d.rollDir = corner.startsWith("top") ? "down" : "up";
  // a second "Main Dock" would be confusing: the Default Dock template's dock is called Default Dock then
  const taken = current.docks.some((x, i) => dockLabel(x, i) === t.name);
  d.dockName = t === DEFAULT_DOCK_TEMPLATE && taken ? "Default Dock" : t.name;
  d.customButtons = t.buttons.map((x) => ({
    id: Math.random().toString(36).slice(2, 10),
    label: "",
    keys: Array.isArray(x) ? x : [],
    ...(Array.isArray(x) ? {} : { action: x }),
  }));
  openNewDock(d.id);
  update({ docks: [...current.docks, d] });
}

// ---------- dropdown layout ----------
// Steam's dropdown row puts the label on the left and the chosen option on the right, which cuts
// long option names off in the narrow Quick Access panel. This wrapper puts the dropdown BELOW its
// label at full width instead, and is used for every dropdown in the panel. The layout props are
// passed through an untyped call so that, should a Steam/Decky version lack one, it is simply
// ignored instead of breaking the build.
const BelowDropdown: FC<ComponentProps<typeof DropdownItem>> = (props) =>
  createElement(DropdownItem as unknown as FC<Record<string, unknown>>, {
    ...(props as unknown as Record<string, unknown>),
    layout: "below",
    childrenContainerWidth: "max",
  });

const NO_OSK_TYPES = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"]);

// Mouse click on a text field -> open the on-screen keyboard, like pressing A on it.
function useAutoOsk(doc: Document | null | undefined, enabled: boolean) {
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

// ---------- clock button ----------
// An invisible button over the top-bar clock (found by its text, so it follows any
// CSS Loader layout). Lights up on hover like the other top-bar items.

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
const ClockButton: FC<{ doc: Document }> = ({ doc }) => {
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

// ---------- Steam Accessibility page shortcut ----------
// Steam gives plugins no clean way to add rows to its own settings pages, so on the
// Accessibility page a clearly labelled button floats near the bottom right instead.

// Title shown at the top of the plugin's panel (follows the name in plugin.json).
const PluginTitle: FC = () => {
  useSettings(); // re-render when the plugin name arrives
  return <div className={staticClasses.Title}>{pluginName}</div>;
};

// Button shown on Steam's Accessibility settings page that opens this plugin's panel.
const AccessibilityShortcut: FC<{ doc: Document }> = ({ doc }) => {
  const s = useSettings();
  const [on, setOn] = useState(false);
  useSafeEffect(() => {
    const win = doc.defaultView;
    if (!win || !s.accessEntry) {
      setOn(false);
      return undefined;
    }
    let n = 0;
    const tick = () => {
      const path = currentPath(win);
      let found = /accessibility/i.test(path);
      // Fallback when the route isn't readable: the page heading in the right-hand pane
      // (the left-hand menu also says "Accessibility", so it has to be past the menu).
      if (!found && n++ % 6 === 0 && (path.trim() === "" || /settings|system/i.test(path))) {
        // XPath lets the browser find the text natively instead of looping over every element.
        const snap = doc.evaluate(
          "//*[self::div or self::span or self::h1 or self::h2][not(*)][translate(normalize-space(.),'ACCEIBILTY','acceibilty')='accessibility']",
          doc,
          null,
          7, // XPathResult.ORDERED_NODE_SNAPSHOT_TYPE
          null
        );
        for (let k = 0; k < snap.snapshotLength; k++) {
          const el = snap.snapshotItem(k) as HTMLElement;
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.left > win.innerWidth * 0.28 && r.top < 200) {
            found = true;
            break;
          }
        }
        if (!found) setOn(false);
      }
      if (found) setOn(true);
    };
    tick();
    const timer = win.setInterval(tick, 500);
    return () => win.clearInterval(timer);
  }, [doc, s.accessEntry]);

  if (!s.accessEntry || !on) return null;
  return (
    <button
      data-ma="1"
      className="ma-access"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => openPluginPanel()}
      style={{ position: "fixed", right: 28, bottom: 72, zIndex: 2147483640 }}
    >
      ⚙  {pluginName} Plugin Settings
    </button>
  );
};
// For the log: what each Steam window says about its keyboard and menu.
function instanceNotes(): string {
  return steamInstances()
    .map((x) => {
      try {
        const w = instanceWindow(x) as Window | undefined;
        return `${w?.document?.title || "?"}:kb=${String(kbFlag(x.VirtualKeyboardManager as Rec | undefined))},menu=${String((x.MenuStore as Rec | undefined)?.m_eOpenSideMenu)}`;
      } catch {
        return "?";
      }
    })
    .join("; ");
}
const KB_GONE_WAIT = 700; // ms: after a game's keyboard goes, Steam's window still shows while it fades away

// Returns whether the keyboard is up (hides the row arrows) and whether the dock must hide.
function useOverlayHidden(doc: Document | null): { hidden: boolean; dockHidden: boolean[] } {
  const [state, setState] = useState({ hidden: false, dockHidden: [false, false, false, false] });
  useSafeEffect(() => {
    const win = doc?.defaultView;
    if (!doc || !win) return undefined;
    let kbSince = 0;
    let was = "";
    let n = 0;
    let domRect: DOMRect | null = null;

    let notes = "";
    let notesLeft = 40;
    let overGameUntil = 0; // a game's window: keep the docks away until then, though the keyboard has just gone
    let busy = false;
    const followed = new Map<unknown, () => void>(); // keyboard managers whose flag is followed

    const tick = () => {
      if (busy) return;
      busy = true;
      try {
        look();
      } finally {
        busy = false;
      }
    };
    const look = () => {
      const inGame = isGameWindow(win);
      // in a game's window a change of any Steam window's flag is acted on at once, before the window is drawn
      if (inGame)
        for (const x of steamInstances()) {
          const v = x.VirtualKeyboardManager as Rec | undefined;
          if (!v || followed.has(v)) continue;
          const stop = followKbFlag(v, tick);
          followed.set(v, stop ?? (() => {}));
          logDebug(`game window: keyboard flag ${stop ? "followed" : "polled"}`).catch(() => {});
        }
      let flag = kbFlag(findVkm(win)?.vkm);
      if (inGame && flag !== true && steamInstances().some((x) => kbFlag(x.VirtualKeyboardManager as Rec | undefined) === true)) flag = true;
      // The page scan runs twice a second normally, but on every (faster) tick while the keyboard
      // is up, so the dock comes back as soon as the keyboard is put away.
      // When Steam's flag can be read and says "no keyboard", the scan is skipped altogether
      // (it only adds the keyboard's position, needed while it is up).
      if (flag === false && !inGame) domRect = null;
      else if (was.startsWith("true") || n++ % 2 === 0) domRect = keyboardInDom(doc, win);
      let kb = flag === true || !!domRect;
      // give up after 3 minutes in case a signal ever sticks
      if (kb) {
        if (!kbSince) kbSince = Date.now();
        if (Date.now() - kbSince > 180000) kb = false;
      } else {
        kbSince = 0;
      }
      // in a game's window with no Steam menu open: the keyboard alone is showing over the game, so no dock
      const menu = inGame && (kb || Date.now() < overGameUntil) ? sideMenuFor(win) : 0;
      if (kb && inGame && !menu) overGameUntil = Date.now() + KB_GONE_WAIT;
      // (just gone counts too, or the docks would flash up while Steam's window fades; a Steam menu ends the wait)
      const kbOverGame = inGame && !menu && Date.now() < overGameUntil;
      const root = doc.querySelector<HTMLElement>("[data-ma-root]");
      if (root) root.style.opacity = kbOverGame ? "0" : ""; // at once; the docks themselves go with the next redraw
      if (inGame && notesLeft > 0) {
        const now = `dom=${!!domRect} ${instanceNotes()}`;
        if (now !== notes) {
          notes = now;
          notesLeft--;
          logDebug(`game window: ${now}`).catch(() => {});
        }
      }
      // each dock: remember where it is while on screen; hidden while the keyboard covers it
      const dockHidden: boolean[] = [];
      for (let i = 0; i < MAX_DOCKS; i++) {
        const dEl = doc.querySelector<HTMLElement>(`[data-ma-dock="${i}"]`);
        if (dEl && dEl.style.visibility !== "hidden") {
          const r = dEl.getBoundingClientRect();
          if (r.width > 0) lastDockRects[i] = r;
        }
        let h = kb || kbOverGame;
        const d = lastDockRects[i];
        if (kb && domRect && d && !kbOverGame) {
          const k = domRect;
          const M = 8;
          h = !(d.right + M < k.left || d.left - M > k.right || d.bottom + M < k.top || d.top - M > k.bottom);
        }
        dockHidden.push(h);
      }
      const key = `${kb}/${dockHidden.join(",")}`;
      if (key !== was) {
        was = key;
        logDebug(
          `overlay kb ${kb ? "up" : "gone"} dockHidden=${dockHidden} flag=${String(flag)} dom=${!!domRect}` +
            (kb ? ` game=${runningGameId()} gameWindow=${inGame} menu=${menu} overGame=${kbOverGame} page=${steamPath()}` : "")
        ).catch(() => {});
      }
      setState((p) =>
        p.hidden === kb && p.dockHidden.join() === dockHidden.join() ? p : { hidden: kb, dockHidden }
      );
    };
    // 250 ms normally, 100 ms while the keyboard is up and in a game's window (so docks go before they are noticed)
    let timer = 0;
    const loop = () => {
      tick();
      timer = win.setTimeout(loop, was.startsWith("true") || isGameWindow(win) ? 100 : 250);
    };
    loop();
    doc.addEventListener("visibilitychange", tick); // a game's window being shown or put away
    return () => {
      win.clearTimeout(timer);
      doc.removeEventListener("visibilitychange", tick);
      followed.forEach((stop) => {
        try {
          stop();
        } catch {
          /* already gone */
        }
      });
    };
  }, [doc]);
  return state;
}

// Rendered into the main window's <body> so it sits above the top bar,
// whatever CSS Loader theme is active.
const Overlay: FC = () => {
  const s = useSettings();
  const anchor = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<Document | null>(null);
  useAutoOsk(doc, s.autoOsk);
  useMiddleDrag(doc, s.navAll && s.middleDrag);
  useWheelRelease(doc); // always on: a fix for Steam's snap-back, not an option
  const { hidden, dockHidden } = useOverlayHidden(doc);
  useSafeEffect(() => {
    setDoc(anchor.current?.ownerDocument ?? null);
    logDebug(`frontend build ${BUILD}`).catch(() => {});
  }, []);
  // Move the whole overlay into the browser's top layer once it exists (see promoteToTopLayer)
  useSafeEffect(() => {
    const root = rootRef.current;
    if (!doc || !root) return undefined;
    promoteToTopLayer(root);
    return () => {
      try {
        (root as HTMLElement & { hidePopover?: () => void }).hidePopover?.();
      } catch {
        /* already gone */
      }
    };
  }, [doc]);
  return (
    <>
      <div ref={anchor} style={{ display: "none" }} />
      {doc &&
        createPortal(
          <div data-ma-root="1" ref={rootRef}>
            <style>{CSS}</style>
            <ClockButton doc={doc} />
            <AccessibilityShortcut doc={doc} />
            {!hidden && <HoverArrows doc={doc} />}
            {s.docks.map((d, i) => (dockHidden[i] ? null : <Dock key={`dock-${d.id}`} doc={doc} index={i} />))}
          </div>,
          doc.body
        )}
    </>
  );
};

// ---------- settings panel (inside the QAM) ----------

// Captures the next key (or combo) pressed on a physical keyboard while `listening` is true.
function useKeyListen(
  anchor: { current: HTMLElement | null },
  listening: boolean,
  onDone: (keys: string[]) => void
) {
  const cb = useRef(onDone);
  cb.current = onDone;
  useSafeEffect(() => {
    if (!listening) return undefined;
    const doc = anchor.current?.ownerDocument;
    if (!doc) return undefined;
    let pending: string | null = null;
    const finish = (keys: string[]) => cb.current(keys);
    const down = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const k = codeToKey(e.code);
      if (!k) return;
      if (MODS.has(k)) {
        pending = k; // a modifier on its own is accepted when released
        return;
      }
      const mods: string[] = [];
      if (e.ctrlKey) mods.push("LEFTCTRL");
      if (e.altKey) mods.push("LEFTALT");
      if (e.shiftKey) mods.push("LEFTSHIFT");
      if (e.metaKey) mods.push("LEFTMETA");
      finish([...mods, k]);
    };
    const up = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (pending) finish([pending]);
    };
    doc.addEventListener("keydown", down, true);
    doc.addEventListener("keyup", up, true);
    return () => {
      doc.removeEventListener("keydown", down, true);
      doc.removeEventListener("keyup", up, true);
    };
  }, [listening, anchor]);
}

// One chord: which mouse buttons, and a dropdown for what holding them does.
const CHORD_ACTIONS = [
  { data: "menu", label: "Steam Menu" },
  { data: "qam", label: "Quick Access" },
  { data: "esc", label: "Escape" },
  { data: "custom", label: "Custom Keys (Listen)..." },
  { data: "empty", label: "Empty" },
];

// One mouse-chord setting: a dropdown of actions plus, for custom keys, a listen button.
const ChordRow: FC<{
  label: string;
  action: ChordAction;
  keys: string[];
  onChange: (action: ChordAction, keys: string[]) => void;
}> = ({ label, action, keys, onChange }) => {
  const [listening, setListening] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  useKeyListen(anchor, listening, (k) => {
    setListening(false);
    onChange("custom", k);
  });
  return (
    <>
      <PanelSectionRow>
        <div ref={anchor} style={{ display: "none" }} />
        <BelowDropdown
          label={label}
          rgOptions={CHORD_ACTIONS}
          selectedOption={action}
          onChange={(o) => {
            const a = o.data as ChordAction;
            onChange(a, keys);
            setListening(a === "custom"); // choosing Custom starts listening straight away
          }}
        />
      </PanelSectionRow>
      {action === "custom" && (
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={() => setListening((l) => !l)}>
            {listening
              ? "Press the Keys Now… (Click to Cancel)"
              : keys.length
                ? `Keys: ${comboLabel(keys)}  ·  Listen for New`
                : "Listen for Keys"}
          </ButtonItem>
        </PanelSectionRow>
      )}
    </>
  );
};

// The "Custom Button N" title of one custom button, with ▲ ▼ buttons at the right edge that move it
// one place earlier or later in the dock (no confirmation). While the pointer (or controller focus)
// is on an arrow, the title shows what that arrow does.
const CustomButtonHeader: FC<{ n: number; count: number; onMove: (dir: -1 | 1) => void }> = ({ n, count, onMove }) => {
  const arrow = (dir: -1 | 1) => {
    const label = dir < 0 ? "Move Custom Button up the row" : "Move Custom Button down the row";
    const off = dir < 0 ? n === 1 : n === count;
    return (
      <DialogButton
        {...({ title: label } as {})}
        aria-label={label}
        onClick={() => {
          if (!off) onMove(dir);
        }}
        style={{
          minWidth: 0, minHeight: 0, width: 32, height: 24, padding: 0,
          display: "flex", alignItems: "center", justifyContent: "center", opacity: off ? 0.3 : 1,
        }}
      >
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
          <path d={dir < 0 ? "M4 16l8-8 8 8z" : "M4 8l8 8 8-8z"} fill="currentColor" />
        </svg>
      </DialogButton>
    );
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, paddingTop: 6, minHeight: 24 }}>
      <div style={{ flex: "1 1 auto", fontSize: 13, fontWeight: 600, opacity: 0.75, whiteSpace: "nowrap" }}>
        Custom Button {n}
      </div>
      {count > 1 && (
        // One group for controller / keyboard navigation: up/down steps onto ▲ (then on to the next
        // row), left/right moves between ▲ and ▼.
        <Focusable
          flow-children="horizontal"
          {...({ navEntryPreferPosition: 0 } as {})}
          style={{ display: "flex", gap: 6 }}
        >
          {arrow(-1)}
          {arrow(1)}
        </Focusable>
      )}
    </div>
  );
};

// The custom button waiting for its keys to be pressed. Kept outside the component because choosing
// "Custom Keys" closes the Action list window and Steam then rebuilds the panel; the rebuilt row picks
// the request up and keeps listening. Expires after 30 s so a forgotten request cannot linger.
let listenFor: { id: string; until: number } | null = null;
const wantsListen = (id: string) => !!listenFor && listenFor.id === id && Date.now() < listenFor.until;

// The custom button whose settings should be scrolled back into view after the panel is rebuilt.
let returnTo: string | null = null;
// One editable custom button: label, action (Steam shortcut or listened keys), remove.
// The "Action" list of a custom button (also the menu "Add a Custom Button" opens): Custom Keys, the key
// presets (with the audio output switch among the media keys), then Steam's shortcuts.
const actionOptions = (): { data: string; label: string }[] => [
  { data: "custom", label: "Custom Keys (Listen)…" },
  ...PRESETS.flatMap((p) => [
    { data: p.id, label: p.label },
    ...(p.id === "prev" ? [{ data: "sc:audio-out", label: "Cycle Audio Source" }] : []),
  ]),
  ...SHORTCUTS.filter((x) => x.id !== "audio-out").map((x) => ({ data: `sc:${x.id}`, label: x.option })),
];
// A new custom button doing the chosen action ("custom": waits for keys to be pressed, see listenFor).
function newCustomButton(choice: string): CustomButton {
  const id = Math.random().toString(36).slice(2, 8);
  returnTo = id; // its settings are brought into view once the panel shows it
  if (choice.startsWith("sc:")) return { id, label: "", keys: [], action: choice.slice(3) };
  const p = PRESETS.find((x) => x.id === choice);
  if (p) return { id, label: "", keys: p.keys };
  listenFor = { id, until: Date.now() + 30000 };
  return { id, label: "", keys: [], custom: true };
}

const KeyRow: FC<{
  b: CustomButton;
  onChange: (b: CustomButton) => void;
  onRemove: () => void;
}> = ({ b, onChange, onRemove }) => {
  const [listening, setListeningState] = useState(() => wantsListen(b.id));
  const setListening = (f: boolean | ((l: boolean) => boolean)) =>
    setListeningState((l) => {
      const n = typeof f === "function" ? f(l) : f;
      listenFor = n ? { id: b.id, until: Date.now() + 30000 } : null;
      return n;
    });
  const anchor = useRef<HTMLDivElement>(null);
  const latest = useRef(b);
  latest.current = b;
  const actionRow = useRef<HTMLDivElement>(null);
  // After choosing an action the panel is rebuilt: bring this button's settings back into view.
  useSafeEffect(() => {
    if (returnTo !== b.id) return undefined;
    returnTo = null;
    const t = window.setTimeout(() => {
      const el = actionRow.current;
      if (!el) return;
      el.scrollIntoView({ block: "center" });
      const f = el.querySelector<HTMLElement>("button, [tabindex]");
      f?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(t);
  }, []);

  // "Listen for input": the next key (or combo) pressed on a physical keyboard is captured.
  useKeyListen(anchor, listening, (keys) => {
    setListening(false);
    onChange({ ...latest.current, action: undefined, custom: true, keys });
  });

  const presetId =
    b.action && SHORTCUTS.some((x) => x.id === b.action)
      ? `sc:${b.action}`
      : b.custom
        ? "custom"
        : PRESETS.find((p) => p.keys.join("+") === b.keys.join("+"))?.id ?? "custom";
  // Rows inside one custom button sit together without dividers; only the last (Remove) keeps one.
  const noSep = { bottomSeparator: "none" } as {};
  return (
    <>
      <PanelSectionRow>
        <div ref={anchor} style={{ display: "none" }} />
        <div ref={actionRow}>
        <BelowDropdown
          {...noSep}
          label="Action"
          rgOptions={actionOptions()}
          selectedOption={presetId}
          onChange={(o) => {
            const d = String(o.data);
            returnTo = b.id;
            if (d.startsWith("sc:")) {
              setListening(false);
              onChange({ ...b, action: d.slice(3), custom: false });
              return;
            }
            const p = PRESETS.find((x) => x.id === d);
            if (p) {
              setListening(false);
              onChange({ ...b, action: undefined, custom: false, keys: p.keys });
              return;
            }
            // Custom Keys: show the Keys row and wait for a key press (this survives the panel rebuild)
            onChange({ ...b, action: undefined, custom: true });
            setListening(true);
          }}
        />
        </div>
      </PanelSectionRow>
      {presetId === "custom" && (
        <PanelSectionRow>
          <ButtonItem {...noSep} layout="below" onClick={() => setListening((l) => !l)}>
            {listening ? "Press the Keys Now… (Click to Cancel)" : `Keys: ${comboLabel(b.keys)}  •  Click to Change`}
          </ButtonItem>
        </PanelSectionRow>
      )}
      <PanelSectionRow>
        <TextField
          {...noSep}
          label="Button Text (Optional)"
          value={b.label}
          onChange={(e) => onChange({ ...b, label: e.target.value })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <div style={{ display: "flex", justifyContent: "flex-end", paddingBottom: 10, borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
          <DialogButton
            onClick={onRemove}
            style={{ width: "auto", minWidth: 0, paddingLeft: 16, paddingRight: 16, display: "flex", alignItems: "center", gap: 8 }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" aria-hidden="true" style={{ flex: "none" }}>
              <circle cx="12" cy="12" r="9" />
              <path d="M9 9l6 6M15 9l-6 6" />
            </svg>
            Remove This Button
          </DialogButton>
        </div>
      </PanelSectionRow>
    </>
  );
};

// A collapsible group that slides open (content is removed from the tree when closed,
// so gamepad focus can't land on hidden rows).
// A slider with a "Default" mark, so a usual spot can be found again without eyeballing it (Steam also
// offers its reset-to-default action for it). Steam spaces its marks evenly from the lowest to the
// highest value, so they are laid out at the widest even spacing that lands on the default. With
// allTicks the tick marks and the "Default" label show; otherwise Steam's own option turns the tick
// marks off (with 51 of them, the one under the default could not be lined up) and the label is left
// empty (its text could not be lined up either), keeping the marker above and the reset to default.
function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}
const TickSlider: FC<ComponentProps<typeof SliderField> & { tick: number; allTicks?: boolean; bottomSeparator?: string }> = ({
  tick,
  allTicks,
  ...props
}) => {
  const min = props.min ?? 0;
  const max = props.max ?? 100;
  const spacing = gcd(tick - min, max - min) || max - min || 1;
  return (
    <SliderField
      {...props}
      {...({
        notchCount: Math.round((max - min) / spacing) + 1,
        notchTicksVisible: !!allTicks,
        notchLabels: [{ notchIndex: Math.round((tick - min) / spacing), label: allTicks ? "Default" : "", value: tick }],
        resetValue: tick,
      } as {})}
    />
  );
};

// Which collapsible groups are open. Kept for the session (until Big Picture / the plugin restarts),
// so leaving the panel and coming back finds every group as it was left. After a restart every
// section and subsection starts closed.
const openGroups = new Set<string>();
// Collapsing from a button: every group whose id matches shuts (all of them for "Collapse All
// Sections"), including ones not on screen right now. Groups inside keep their own open / shut state.
type KeyMatch = (key: string) => boolean;
const collapseListeners = new Set<(match: KeyMatch) => void>();
function collapseAll(match: KeyMatch = () => true) {
  for (const k of Array.from(openGroups)) if (match(k)) openGroups.delete(k);
  collapseListeners.forEach((f) => f(match));
}
// Groups open on screen right now, by id (a group inside a shut group is not on screen), so each
// "Collapse ..." button is only offered while there is something for it to collapse.
const openNow = new Map<object, string>();
const openNowSignal = makeSignal();
const openNowChanged = () => openNowSignal.notify();
const useAnyOpen = (match: KeyMatch = () => true): boolean =>
  useSignal(openNowSignal, () => Array.from(openNow.values()).some((k) => match(k)));
// Every "Collapse ..." button: its text between two up arrows (the arrow the section bars use).
const upMark = (
  <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none" }}>
    <path d="M4 16l8-8 8 8z" fill="currentColor" />
  </svg>
);
const CloserButton: FC<{ label: string; onClick: () => void; bottomSeparator?: string }> = ({ label, onClick, bottomSeparator }) => (
  <PanelSectionRow>
    <ButtonItem layout="below" onClick={() => onClick()} {...(bottomSeparator ? ({ bottomSeparator } as {}) : {})}>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
        {upMark}
        {label}
        {upMark}
      </span>
    </ButtonItem>
  </PanelSectionRow>
);
const CollapseAllButton: FC = () => (useAnyOpen() ? <CloserButton label="Collapse All Sections" onClick={() => collapseAll()} /> : null);
// While things above `el` shrink (siblings closing) for `ms`, the panel moves up naturally, but `el` never goes
// higher than two of its own heights below the top of its scrolling area: there it stops (its scrolling container is
// scrolled back by the rest). So a group opened under a long open one ends with its bar near the top, with the bar
// above it (or a bit of what is above) still in view.
// exact: put the bar at that spot even when it is lower down (used after something inside its group shrinks).
function stopAtTop(el: HTMLElement | null, ms: number, exact = false) {
  const w = el?.ownerDocument.defaultView;
  if (!el || !w) return;
  let sc: HTMLElement | null = el.parentElement;
  while (sc && !(/(auto|scroll)/.test(w.getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement;
  const page = el.ownerDocument.scrollingElement as HTMLElement | null;
  const scroller = sc ?? page;
  if (!scroller) return;
  const end = Date.now() + ms;
  let stopped = false; // the user scrolling in the meantime wins
  const stop = () => {
    stopped = true;
  };
  const evs = ["wheel", "touchstart", "keydown"];
  for (const ev of evs) scroller.addEventListener(ev, stop, { once: true, passive: true });
  w.setTimeout(() => evs.forEach((ev) => scroller.removeEventListener(ev, stop)), ms + 50);
  const step = () => {
    if (stopped) return;
    const r = el.getBoundingClientRect();
    const top = (scroller === page ? 0 : scroller.getBoundingClientRect().top) + 2 * r.height;
    const over = top - r.top; // how far the bar is above its stopping point
    if (over > 0.5 || (exact && over < -0.5)) scroller.scrollTop -= over;
    if (Date.now() < end) w.requestAnimationFrame(step);
  };
  w.requestAnimationFrame(step);
}
// Lets something inside a group bring the group's bar to near the top of the panel (e.g. after hiding part of it).
const ToBarCtx = createContext<() => void>(() => {});
// Lets something inside a group shut that group (e.g. "Collapse this Custom Buttons List").
const CollapseCtx = createContext<() => void>(() => {});
// Lets something anywhere inside a main section shut the whole section (back to its title, bar near the top).
const SectionCloseCtx = createContext<() => void>(() => {});
// The ids of the groups a group sits inside (outermost first), so shutting a group can shut every group in it.
const GroupPathCtx = createContext<string[]>([]);
const groupParents = new Map<string, string[]>();
const CollapseGroupButton: FC<{ label: string; bottomSeparator?: string }> = ({ label, bottomSeparator }) => {
  const close = useContext(CollapseCtx);
  return <CloserButton label={label} onClick={close} bottomSeparator={bottomSeparator} />;
};

// A main section offers SectionCloseCtx to everything in it; other groups pass on the one they are in.
const MaybeSectionClose: FC<{ header: boolean; close: () => void; children: ReactNode }> = ({ header, close, children }) =>
  header ? <SectionCloseCtx.Provider value={close}>{children}</SectionCloseCtx.Provider> : <>{children}</>;
// Shuts the whole main section it is in, back to the section's title (its bar near the top of the panel).
const SectionCloserButton: FC<{ label: string; bottomSeparator?: string; before?: () => void }> = ({ label, bottomSeparator, before }) => {
  const close = useContext(SectionCloseCtx);
  return (
    <CloserButton
      label={label}
      bottomSeparator={bottomSeparator}
      onClick={() => {
        before?.();
        close();
      }}
    />
  );
};

// "Add ..." buttons: a plus in a circle before the text (like Remove This Dock's cross in a circle).
const WithPlus: FC<{ children: ReactNode }> = ({ children }) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" aria-hidden="true" style={{ flex: "none" }}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v8M8 12h8" />
    </svg>
    {children}
  </span>
);

// ---- dividers, by position ----
// Rows inside a group are separated by Steam's own lines. The last row of a group never draws its own
// line: a group's closing line comes from the group (see endLine), and groups nested in another group
// have none. So whatever is last in a group, in any order, there is never a double line or a gap.
// The last row is found in the group's content as written (through fragments, rows and plain boxes)
// and its line turned off; anything that is itself a group closes itself.
const LINE_OWNERS = new Set<unknown>([ToggleField, SliderField, ButtonItem, DropdownItem, TextField]);
function withoutLastLine(node: ReactNode): ReactNode {
  const items = Children.toArray(node);
  for (let i = items.length - 1; i >= 0; i--) {
    const el = items[i];
    if (!isValidElement(el)) continue; // nothing drawn (false, null) or plain text
    const type = el.type as unknown;
    if (LINE_OWNERS.has(type) || [BelowDropdown, CollapseGroupButton, TickSlider, AdvToggle, SectionCloserButton].includes(type as never)) {
      items[i] = cloneElement(el as ReactElement<{ bottomSeparator?: string }>, { bottomSeparator: "none" });
    } else if (type === Fragment || type === PanelSectionRow || typeof type === "string") {
      const kids = (el.props as { children?: ReactNode }).children;
      if (kids !== undefined && kids !== null) items[i] = cloneElement(el, undefined, withoutLastLine(kids));
    }
    // a nested group (Collapsible) or another component: leaves its own lines as they are
    return items;
  }
  return items;
}
// nested: a subsection inside a subsection (Dock Location, Dock Appearance, Custom Buttons): a slimmer bar
// with no dividers between them while shut; open, a line closes it off.
// endLine: the group draws its own divider: under the bar while shut, and below everything in it while
// open, sliding down as it opens (see "dividers, by position" above).
// onHover: called while the pointer (or controller focus) is on the bar.
// description (top-level sections only): one sentence in small text between Steam's section title and the
// bar, always shown.
// closes: ids of sibling groups that shut when this one opens (only one of them open at a time).
// master (top-level sections only): the section's on/off switch, drawn with the title (which the section then
// draws itself, instead of Steam's PanelSection title). Off: only the title, switch and description stay; the
// bar and everything inside are not shown, and every setting inside keeps its value for when it is back on.
// A section with nothing inside but its switch has no bar.
// roomAfter: while the group is open, a clear space (OPEN_ROOM) before whatever follows it, like the one after an
// open main section. Nested groups always have it.
const OPEN_ROOM = 31; // px, from an open group's closing line to the next bar or button
// The top of the highest thing really drawn in `el` (its buttons and innermost parts), leaving out padding.
function drawnTop(el: Element): number | null {
  let edge: number | null = null;
  for (const e of [el, ...Array.from(el.querySelectorAll("*"))]) {
    if ((e.tagName !== "BUTTON" && e.children.length) || e.hasAttribute("data-ma-room")) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (edge === null || r.top < edge) edge = r.top;
  }
  return edge;
}
const Collapsible: FC<{
  roomAfter?: boolean;
  master?: { on: boolean; set: (on: boolean) => void };
  title: string;
  id?: string;
  header?: boolean;
  description?: string;
  closes?: string[];
  nested?: boolean;
  endLine?: boolean;
  onHover?: (on: boolean) => void;
  children?: ReactNode;
}> = ({ title, id, header, master, description, closes, nested, endLine, roomAfter, onHover, children }) => {
  const key = id ?? title;
  const parents = useContext(GroupPathCtx);
  groupParents.set(key, parents);
  // the same array while nothing changes, so the groups inside are not redrawn for nothing
  const pathRef = useRef<string[]>([]);
  if (pathRef.current.length !== parents.length + 1 || pathRef.current[parents.length] !== key || parents.some((x, i) => pathRef.current[i] !== x))
    pathRef.current = [...parents, key];
  const myPath = pathRef.current;
  // decided once, when the group first appears; shown closed -> forget any earlier open state
  const [wasOpen] = useState(() => openGroups.has(key)); // kept until Steam / the plugin restarts
  const [open, setOpenState] = useState(wasOpen);
  const me = useRef({}).current; // this group, in openNow while open on screen
  useSafeEffect(() => {
    if (!open) return undefined;
    openNow.set(me, key);
    openNowChanged();
    return () => {
      openNow.delete(me);
      openNowChanged();
    };
  }, [open]);
  // Shutting a group (its bar, a "Collapse ..." button or "Collapse All ...") also shuts the groups inside it
  // (drawn inside it: see GroupPathCtx; or with ids starting with this one's and a dash: a dock's Dock Location,
  // Dock Appearance and Custom Buttons), so it opens again tidy. Session choices such as Advanced Appearance
  // Settings are left as they are.
  const openBefore = useRef(open);
  useSafeEffect(() => {
    if (openBefore.current && !open) collapseAll((k) => k.startsWith(`${key}-`) || !!groupParents.get(k)?.includes(key));
    openBefore.current = open;
    return undefined;
  }, [open]);
  useSafeEffect(() => {
    const shut = (match: KeyMatch) => {
      if (match(key)) setOpenState(false);
    };
    collapseListeners.add(shut);
    return () => {
      collapseListeners.delete(shut);
    };
  }, []);
  const [mounted, setMounted] = useState(wasOpen);
  const [shown, setShown] = useState(wasOpen);
  const setOpen = (f: (o: boolean) => boolean) =>
    setOpenState((o) => {
      const n = f(o);
      if (n) openGroups.add(key);
      else openGroups.delete(key);
      if (n && !o && closes?.length) {
        window.setTimeout(() => {
          stopAtTop(rowRef.current ?? barRef.current, 600); // the siblings close (0.3 s): the panel moves up, this bar stops near the top
          collapseAll((k) => closes.includes(k));
        }, 0);
      }
      return n;
    });
  useSafeEffect(() => {
    if (open) {
      setMounted(true);
      const t = window.setTimeout(() => setShown(true), 20);
      return () => window.clearTimeout(t);
    }
    setShown(false);
    const t = window.setTimeout(() => setMounted(false), 320);
    return () => window.clearTimeout(t);
  }, [open]);
  // Top-level sections (header): Steam's own section title (drawn by the PanelSection around this group)
  // is followed by a slim full-width bar with an arrow that opens and closes the section (the pattern
  // CSS Loader uses for theme options). Equal space above and below the bar; a thin line closes off a
  // shut section, an open one ends with its own last row's line.
  const barRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<HTMLDivElement>(null); // extra space after an expanded section (see below)
  const rowRef = useRef<HTMLDivElement>(null); // the bar of a nested or plain group (see stopAtTop)
  // Steam's normal gap between sections looks too big under a row of shut sections. The real spacing
  // is measured on screen and the next section pulled up, so the space after this section's line
  // matches the space between its title and its bar (whatever sizes Steam and CSS themes use).
  // While the section is expanded that space is about 2.4 times as big, so the next title stands clear of its last setting.
  const hasBody = Children.toArray(children).length > 0;
  const barShown = !master || (master.on && hasBody);
  useLayoutEffect(() => {
    if (!header) return undefined;
    const tighten = () => {
      try {
        const bar = barRef.current;
        const end = endRef.current;
        if (!bar || !end) return;
        end.style.marginBottom = "0px";
        const doc = bar.ownerDocument;
        const textBox = (el: Element | null) => {
          if (!el || !(el.textContent ?? "").trim()) return null;
          const r = doc.createRange();
          r.selectNodeContents(el);
          return r.getBoundingClientRect();
        };
        // the text just above the bar: the description if there is one, otherwise this section's title (Steam's)
        // (the description's text itself, not its box, whose padding is part of the gap)
        let above = bar.previousElementSibling;
        if (above?.hasAttribute("data-ma-desc")) above = above.querySelector("[data-ma-desc-text]");
        const t = textBox(above);
        // (switched off there is no bar, only its line, at the same distance: spaced like a shut section)
        const barTop = bar.firstElementChild ? bar.firstElementChild.getBoundingClientRect().top : bar.getBoundingClientRect().bottom - 1;
        const target = t ? Math.max(4, barTop - t.bottom) : 12;
        let root: HTMLElement | null = bar.parentElement;
        for (let i = 0; root && !root.nextElementSibling && i < 3; i++) root = root.parentElement;
        const next = root?.nextElementSibling ?? null;
        if (!next) return;
        const leaf = Array.from(next.querySelectorAll("*")).find((e) => e.children.length === 0 && (e.textContent ?? "").trim());
        const nt = textBox(leaf ?? next);
        if (!nt) return;
        const room = roomRef.current;
        const gap = nt.top - end.getBoundingClientRect().bottom - (room?.getBoundingClientRect().height ?? 0);
        if (gap > target + 1) end.style.marginBottom = `${-(gap - target)}px`;
        if (room) room.style.height = open && barShown ? `${Math.min(gap, target) * 1.4}px` : "0px"; // eases, like the section
      } catch {
        /* spacing is cosmetic */
      }
    };
    tighten();
    const w = barRef.current?.ownerDocument.defaultView;
    const t1 = w?.setTimeout(tighten, 120);
    const t2 = w?.setTimeout(tighten, 400);
    return () => {
      if (t1) w?.clearTimeout(t1);
      if (t2) w?.clearTimeout(t2);
    };
  }, [header, open, mounted, barShown]);
  // Docks and the groups inside them (roomAfter, nested): what already lies between the open group's end and the next
  // thing is measured, and the rest up to OPEN_ROOM added. Measured so that it is also right while the group slides.
  const bodyRef = useRef<HTMLDivElement>(null); // the sliding box around the group's rows
  const lineRef = useRef<HTMLDivElement>(null); // the closing line (endLine)
  const spaced = !header && (!!nested || !!roomAfter);
  useLayoutEffect(() => {
    const room = roomRef.current;
    if (!spaced || !room) return undefined;
    if (!open || !mounted) {
      room.style.height = "0px";
      return undefined;
    }
    const measure = () => {
      try {
        let at: Element | null = room;
        for (let i = 0; at && !at.nextElementSibling && i < 3; i++) at = at.parentElement;
        const next = at?.nextElementSibling;
        const top = next && drawnTop(next);
        if (top === null || top === undefined) return;
        // the closing line: a dock's lies under its sliding box; a nested group's is the last thing inside it
        const from = (nested ? bodyRef : lineRef).current?.getBoundingClientRect().bottom;
        if (from === undefined) return;
        const already = top - from - room.getBoundingClientRect().height;
        room.style.height = `${Math.max(0, OPEN_ROOM - already)}px`; // eases, like the group
      } catch {
        /* spacing is cosmetic */
      }
    };
    measure();
    const w = room.ownerDocument.defaultView;
    const timers = [120, 400].map((ms) => w?.setTimeout(measure, ms));
    return () => timers.forEach((t) => w?.clearTimeout(t));
  });
  const headerRow = header ? (
    <>
      {master && (
        <Focusable style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <SectionTitle text={title} />
          <SectionSwitch on={master.on} set={master.set} title={title} />
        </Focusable>
      )}
      {description && (
        // always shown, open or shut; close under the title, like a subtitle, then the usual gap down to the
        // bar (with the bar's own 6 px padding), which the space after a shut section's line copies (tighten)
        <div data-ma-desc="" style={{ fontSize: 12, lineHeight: "16px", color: "#8b929a", paddingTop: master ? 4 : 0, paddingBottom: 5 }}>
          <span data-ma-desc-text="">{description}</span>
        </div>
      )}
      {!barShown ? (
        // switched off (or nothing inside): just the line that closes off a shut section
        <div ref={barRef} style={{ paddingTop: 6, borderBottom: "1px solid rgba(255,255,255,0.08)" }} />
      ) : (
      <div ref={barRef} style={{ paddingTop: 6, paddingBottom: 6, borderBottom: open ? "none" : "1px solid rgba(255,255,255,0.08)" }}>
        <DialogButton
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? `Hide ${title}` : `Show ${title}`}
          style={{ minWidth: 0, minHeight: 0, width: "100%", height: 16, padding: 0, lineHeight: "16px", display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
            <path d={open ? "M4 16l8-8 8 8z" : "M4 8l8 8 8-8z"} fill="currentColor" />
          </svg>
        </DialogButton>
      </div>
      )}
    </>
  ) : null;
  const arrowMark = (
    <span
      style={{
        display: "inline-block",
        marginRight: 10,
        transition: "transform .25s ease",
        transform: open ? "rotate(90deg)" : "rotate(0deg)",
      }}
    >
      ▸
    </span>
  );
  const nestedRow = nested ? (
    <div ref={rowRef} style={{ padding: "3px 0" }}>
      <DialogButton
        onClick={() => setOpen((o) => !o)}
        style={{ width: "100%", minWidth: 0, minHeight: 0, padding: "5px 12px", lineHeight: "20px" }}
      >
        {arrowMark}
        {title}
      </DialogButton>
    </div>
  ) : null;
  return (
    <>
      {headerRow ?? nestedRow ?? (
      <div
        ref={rowRef}
        onMouseEnter={onHover && (() => onHover(true))}
        onMouseLeave={onHover && (() => onHover(false))}
        onFocus={onHover && (() => onHover(true))}
        onBlur={onHover && (() => onHover(false))}
      >
      <PanelSectionRow>
        {/* Steam's divider under the bar only while the group is shut: open, the bar runs straight into
            its own settings. (Passed untyped, so a version without the option just ignores it.) */}
        <ButtonItem
          layout="below"
          {...({ bottomSeparator: open || endLine ? "none" : "standard" } as {})}
          onClick={() => setOpen((o) => !o)}
        >
          <span
            style={{
              display: "inline-block",
              marginRight: 10,
              transition: "transform .25s ease",
              transform: open ? "rotate(90deg)" : "rotate(0deg)",
            }}
          >
            ▸
          </span>
          {title}
        </ButtonItem>
      </PanelSectionRow>
      </div>
      )}
      {mounted && barShown && (
        <div
          ref={bodyRef}
          style={{
            display: "grid",
            gridTemplateRows: shown ? "1fr" : "0fr",
            opacity: shown ? 1 : 0,
            transition: "grid-template-rows .3s ease, opacity .3s ease",
          }}
        >
          <div style={{ overflow: "hidden", minHeight: 0 }}>
            {/* a "Collapse ..." button at the bottom shuts the group and brings its bar back down to near the
                top of the panel if it is above that (off screen), like opening a group does */}
            <CollapseCtx.Provider
              value={() => {
                setOpen(() => false);
                stopAtTop(rowRef.current ?? barRef.current, 600);
              }}
            >
              <ToBarCtx.Provider value={() => stopAtTop(rowRef.current ?? barRef.current, 600, true)}>
              <GroupPathCtx.Provider value={myPath}>
              <MaybeSectionClose header={!!header} close={() => {
                setOpen(() => false);
                stopAtTop(barRef.current, 600);
              }}>
              {header ? (
                // with endLine the section draws its closing line itself and the last row's own line goes
                // (Steam drew one there on some devices and not on others)
                <div style={{ paddingLeft: 8 }}>{endLine ? withoutLastLine(children) : children}</div>
              ) : nested ? (
                // closed off by a line while open (23d), so the next group's bar reads as a new group; it slides
                // and fades with the group. The last row's own line goes, so there is always exactly one
                <div>
                  {withoutLastLine(children)}
                  <div data-ma-groupline="" style={{ height: 1, background: "rgba(255,255,255,0.1)", marginTop: 6 }} />
                </div>
              ) : (
                withoutLastLine(children)
              )}
              </MaybeSectionClose>
              </GroupPathCtx.Provider>
              </ToBarCtx.Provider>
            </CollapseCtx.Provider>
          </div>
        </div>
      )}
      {endLine && (!header || (mounted && barShown)) && (
        <div
          ref={lineRef}
          style={{
            height: 1,
            background: "rgba(255,255,255,0.1)",
            marginTop: mounted ? 6 : 0,
            marginBottom: 2,
            transition: "margin-top .3s ease",
          }}
        />
      )}
      {header && <div ref={endRef} />}
      {(header || spaced) && <div ref={roomRef} data-ma-room="" style={{ height: 0, transition: "height .3s ease" }} />}
    </>
  );
};

// The main sections: opening one shuts the others.
const SECTION_IDS = ["sec:Clock", "sec:Enhanced UI Navigation", "sec:In-Game Steam Menu", "sec:On-Screen Keyboard", "sec:Dock"];
// A main section's title, drawn by the section itself (to have its switch beside it). Steam's title class alone
// does not give the look outside Steam's own section, so the look of Steam's real section title (the Help
// section's) is copied: size, weight, capitals, colour; bold white capitals if there is none to copy.
const SectionTitle: FC<{ text: string }> = ({ text }) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const w = el?.ownerDocument.defaultView;
    if (!el || !w || !SECTION_TITLE_CLASS) return;
    const real = Array.from(el.ownerDocument.getElementsByClassName(SECTION_TITLE_CLASS)).find((e) => !e.hasAttribute("data-ma-title"));
    if (!real) return;
    const cs = w.getComputedStyle(real);
    for (const k of ["fontSize", "fontWeight", "fontFamily", "letterSpacing", "textTransform", "color", "lineHeight"] as const) {
      if (cs[k]) el.style[k] = cs[k];
    }
  });
  return (
    <div
      ref={ref}
      data-ma-title=""
      className={SECTION_TITLE_CLASS}
      style={{ flex: 1, minWidth: 0, fontWeight: 700, textTransform: "uppercase", color: "#fff" }}
    >
      {text}
    </div>
  );
};
// A top-level section's on/off switch (Steam's own switch, as in its settings; a plain On / Off button if this
// Steam / Decky version does not offer it).
const SECTION_TITLE_CLASS = ((staticClasses as unknown as Record<string, string>).PanelSectionTitle ?? "") as string;
const SectionSwitch: FC<{ on: boolean; set: (on: boolean) => void; title: string }> = ({ on, set, title }) => {
  const Toggle = (DeckyUI as unknown as { Toggle?: FC<{ value: boolean; onChange?: (v: boolean) => void }> }).Toggle;
  if (Toggle) return <Toggle value={on} onChange={(v) => set(v)} />;
  return (
    <DialogButton
      aria-label={`${title}: ${on ? "on" : "off"}`}
      onClick={() => set(!on)}
      style={{ minWidth: 0, width: 56, padding: "2px 8px" }}
    >
      {on ? "On" : "Off"}
    </DialogButton>
  );
};

// The plugin's settings panel (shown in the Quick Access menu), section by section.
// "Advanced Appearance Settings" / "Hide Advanced Appearance Settings" at the bottom of Dock Appearance ("Hide All
// ..." while the Rollout Advanced Settings show too: it hides both, and is the only way to hide those). Hiding
// brings Dock Appearance's bar to near the top of the panel, so the whole (now shorter) group is in view.
const AdvToggle: FC<{ adv: boolean; all?: boolean; onToggle: (on: boolean) => void; bottomSeparator?: string }> = ({ adv, all, onToggle, bottomSeparator }) => {
  const toBar = useContext(ToBarCtx);
  return (
    <ButtonItem
      layout="below"
      {...({ bottomSeparator } as {})}
      onClick={() => {
        onToggle(!adv);
        if (adv) toBar();
      }}
    >
      {adv ? (
        // hiding works like the "Collapse ..." buttons, so it wears their up arrows
        <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
          {upMark}
          {all ? "Hide All Advanced Appearance Settings" : "Hide Advanced Appearance Settings"}
          {upMark}
        </span>
      ) : (
        "Advanced Appearance Settings"
      )}
    </ButtonItem>
  );
};

// ---------- one dock's settings ----------
// The settings of dock number `index` (every dock has the same options; its buttons are its custom buttons).
// Docks whose "Advanced Appearance Settings" are shown (by settings-id prefix), for the session.
const advancedShown = new Set<string>();
// Docks whose "Rollout Advanced Settings" are shown (same idea), for the session.
const rolloutShown = new Set<string>();
const DockSettings: FC<{ index: number }> = ({ index }) => {
  const s = dockCfg(useSettings(), index) ?? NO_DOCK;
  const upd = (patch: Partial<DockCfg>) => updateDock(index, patch);
  const cur = () => dockCfg(current, index) ?? NO_DOCK;
  const hover = s.dockMode === "hover";
  // While a custom button is being moved with its arrows, its settings section (and the others) stay
  // where they were, so it can be moved several places in a row; the sections are put in the new order
  // when the pointer / focus leaves that section, or the panel closes.
  const [frozenOrder, setFrozenOrder] = useState<string[] | null>(null);
  const idp = `dock-${s.id}-`;
  const peekKey = s.id;
  // "Advanced Appearance Settings" shown for this dock: remembered until Steam / the plugin restarts
  const [adv, setAdvState] = useState(() => advancedShown.has(idp));
  // "Rollout Advanced Settings" shown (inside the advanced view; hiding the advanced view hides it too)
  const [rollAdv, setRollAdvState] = useState(() => rolloutShown.has(idp));
  const setRollAdv = (on: boolean) => {
    if (on) rolloutShown.add(idp);
    else rolloutShown.delete(idp);
    setRollAdvState(on);
  };
  const setAdv = (on: boolean) => {
    if (on) advancedShown.add(idp);
    else {
      advancedShown.delete(idp);
      setRollAdv(false);
    }
    setAdvState(on);
  };
  // "Add a Custom Button" without Steam's pop-up menu: the Action choices listed in the panel
  const [pickingAction, setPickingAction] = useState(false);
  // removing a whole dock asks for a second click (within 4 s)
  const [confirmRemove, setConfirmRemove] = useState(false);
  useSafeEffect(() => {
    if (!confirmRemove) return undefined;
    const t = window.setTimeout(() => setConfirmRemove(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmRemove]);
  // Working anywhere in this dock's settings makes the whole dock breathe on screen, so it is clear which dock is
  // being changed; inside Custom Buttons the button being worked on breathes instead (see its rows).
  const breatheFor = (t: EventTarget | null) =>
    breatheDockSoon(t instanceof Element && t.closest("[data-ma-custom-group]") ? null : `dock:${s.id}`);
  return (
    // pointer or controller focus anywhere in this dock's settings: a roll-out dock stays rolled out
    <div
      onMouseEnter={() => peekDockSoon(peekKey)}
      onMouseLeave={() => {
        peekDockSoon(null);
        breatheDockSoon(null);
      }}
      onMouseOver={(e) => breatheFor(e.target)}
      onFocus={(e) => {
        peekDockSoon(peekKey);
        breatheFor(e.target);
      }}
      onBlur={(e) => {
        peekDockSoon(null);
        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) breatheDockSoon(null);
      }}
    >
        <PanelSectionRow>
          <ToggleField
            label="Show this Dock"
            description="On-screen buttons you can click with the mouse that join the taskbar"
            checked={s.dockEnabled}
            onChange={(v) => upd({ dockEnabled: v })}
          />
        </PanelSectionRow>
        {s.dockEnabled && (
          <>
              {/* the dock's name, then its three groups (no wrapper group around them) */}
              <PanelSectionRow>
                <TextField
                  label="Rename Dock"
                  value={s.dockName}
                  onChange={(e) => upd({ dockName: e.target.value.slice(0, DOCK_NAME_MAX) })}
                />
              </PanelSectionRow>
              <Collapsible title="Dock Location" id={`${idp}loc`} nested closes={[`${idp}app`, `${idp}custom`]}>
                <PanelSectionRow>
                  <BelowDropdown
                    label={hover ? "Hover Spot Corner" : "Dock Corner"}
                    rgOptions={CORNERS}
                    selectedOption={s.dockAnchor}
                    onChange={(o) => upd({ dockAnchor: o.data })}
                  />
                </PanelSectionRow>
                <PanelSectionRow>
                  <TickSlider
                    tick={SIDE_EDGE_DEFAULT[s.dockAnchor] ?? 240}
                    label="Distance from Side Edge"
                    value={s.dockX}
                    min={0}
                    max={1000}
                    step={5}
                    showValue
                    onChange={(v) => upd({ dockX: v })}
                  />
                </PanelSectionRow>
                <PanelSectionRow>
                  <TickSlider
                    tick={TOP_BOTTOM_DEFAULT[s.dockAnchor] ?? 5}
                    label={
                      // on one line this long name left the number room for one digit ("1...")
                      <>
                        Distance from
                        <br />
                        Top/Bottom Edge
                      </>
                    }
                    value={s.dockY}
                    min={0}
                    max={200}
                    step={1}
                    showValue
                    onChange={(v) => upd({ dockY: v })}
                  />
                </PanelSectionRow>
              </Collapsible>
              {/* Simple view (20k): Button Tint, Button Opacity, Apply a Stroke Around Buttons, Dock Backdrop and its
                  Backdrop Tint. "Advanced Appearance Settings" adds Backdrop Opacity and everything else; the roll-out
                  options come last. */}
              <Collapsible title="Dock Appearance" id={`${idp}app`} nested closes={[`${idp}loc`, `${idp}custom`]}>
                <PanelSectionRow>
                  <BelowDropdown
                    label="Button Tint"
                    rgOptions={[
                      { data: "dark", label: "Dark" },
                      { data: "light", label: "Light" },
                    ]}
                    selectedOption={s.dockShade}
                    onChange={(o) => upd({ dockShade: o.data })}
                  />
                </PanelSectionRow>
                <PanelSectionRow>
                  {/* the default mark (and reset) is 80 for a roll-out dock (its buttons show only while rolled out),
                      0 otherwise; switching to roll-out does not move the slider itself */}
                  <TickSlider
                    tick={hover ? ROLLOUT_BUTTON_OPACITY : DOCK_DEFAULTS.buttonOpacity}
                    label="Button Opacity"
                    value={s.buttonOpacity}
                    min={0}
                    max={100}
                    step={5}
                    showValue
                    onChange={(v) => upd({ buttonOpacity: v })}
                  />
                </PanelSectionRow>
                <PanelSectionRow>
                  <ToggleField
                    label="Apply a Stroke Around Buttons"
                    checked={s.dockStroke}
                    onChange={(v) => upd({ dockStroke: v })}
                  />
                </PanelSectionRow>
                <PanelSectionRow>
                  <ToggleField
                    label="Dock Backdrop"
                    description="A capsule behind the dock's buttons"
                    checked={s.dockBackdrop}
                    onChange={(v) => upd({ dockBackdrop: v })}
                  />
                </PanelSectionRow>
                {s.dockBackdrop && (
                  <PanelSectionRow>
                    <BelowDropdown
                      label="Backdrop Tint"
                      rgOptions={[
                        { data: "dark", label: "Dark" },
                        { data: "light", label: "Light" },
                      ]}
                      selectedOption={s.backdropShade}
                      onChange={(o) => upd({ backdropShade: o.data })}
                    />
                  </PanelSectionRow>
                )}
                {adv && s.dockBackdrop && (
                  <PanelSectionRow>
                    {/* the backdrop's opacity; stored as transparency (backdropTransparency), shown flipped */}
                    <TickSlider
                      tick={100 - DOCK_DEFAULTS.backdropTransparency}
                      label="Backdrop Opacity"
                      value={100 - s.backdropTransparency}
                      min={0}
                      max={100}
                      step={1}
                      showValue
                      onChange={(v) => upd({ backdropTransparency: 100 - v })}
                    />
                  </PanelSectionRow>
                )}
                {adv && (
                  <>
                    <PanelSectionRow>
                      <BelowDropdown
                        label="Button Layout"
                        rgOptions={[
                          { data: "row", label: "Horizontal Row" },
                          { data: "column", label: "Vertical Column" },
                        ]}
                        selectedOption={s.dockVertical ? "column" : "row"}
                        onChange={(o) => upd({ dockVertical: o.data === "column" })}
                      />
                    </PanelSectionRow>
                    {s.dockVertical && (
                      <>
                        <PanelSectionRow>
                          <BelowDropdown
                            label="Button Alignment"
                            rgOptions={[
                              { data: "start", label: "Left" },
                              { data: "center", label: "Center" },
                              { data: "end", label: "Right" },
                            ]}
                            selectedOption={s.dockAlign}
                            onChange={(o) => upd({ dockAlign: o.data })}
                          />
                        </PanelSectionRow>
                        <PanelSectionRow>
                          <ToggleField
                            label="All Buttons Uniform Width"
                            description="Every button shape as wide as the widest one in this dock"
                            checked={s.dockUniform}
                            onChange={(v) => upd({ dockUniform: v })}
                          />
                        </PanelSectionRow>
                      </>
                    )}
                    <PanelSectionRow>
                      <TickSlider
                        label="Dock Size (%)"
                        description="Expands out from dock's corner"
                        value={s.dockScale}
                        min={50}
                        max={300}
                        step={5}
                        showValue
                        tick={100}
                        allTicks
                        onChange={(v) => upd({ dockScale: v })}
                      />
                    </PanelSectionRow>
                    <PanelSectionRow>
                      <TickSlider
                        tick={0}
                        label="Button Gaps"
                        description="Adjust distance between dock buttons"
                        value={s.dockGap}
                        min={0}
                        max={40}
                        step={1}
                        showValue
                        onChange={(v) => upd({ dockGap: v })}
                      />
                    </PanelSectionRow>
                    <PanelSectionRow>
                      <BelowDropdown
                        label="Dock Rolls Out or Always On"
                        bottomSeparator={hover && !rollAdv ? "none" : undefined} // its Rollout Advanced Settings button belongs to it
                        rgOptions={[
                          { data: "always", label: "Always Visible" },
                          { data: "hover", label: "Roll Out When Hovering a Spot" },
                        ]}
                        selectedOption={s.dockMode}
                        onChange={(o) => {
                          // switching to roll-out: roll toward the screen, from the dock's corner (top corners
                          // roll down, bottom corners up), so it never rolls out off the screen; Roll Out
                          // Direction can be changed afterwards. The dock then shows its roll-out once (see
                          // useDockRollOut), so it does not just seem to jump to a new place.
                          if (o.data === "hover" && s.dockMode !== "hover") {
                            rollOutPreview.add(s.id);
                            upd({ dockMode: "hover", rollDir: s.dockAnchor.startsWith("top") ? "down" : "up" });
                          } else upd({ dockMode: o.data });
                        }}
                      />
                    </PanelSectionRow>
                    {/* opens the roll-out options in its place; "Hide All Advanced Appearance Settings" shuts them */}
                    {hover && !rollAdv && (
                      <PanelSectionRow>
                        <ButtonItem layout="below" onClick={() => setRollAdv(true)}>
                          Rollout Advanced Settings
                        </ButtonItem>
                      </PanelSectionRow>
                    )}
                    {hover && rollAdv && (
                      <>
                        <PanelSectionRow>
                          <BelowDropdown
                            label="Roll Out Direction"
                            rgOptions={[
                              { data: "down", label: "Down" },
                              { data: "up", label: "Up" },
                              { data: "left", label: "Left" },
                              { data: "right", label: "Right" },
                            ]}
                            selectedOption={s.rollDir}
                            onChange={(o) => upd({ rollDir: o.data })}
                          />
                        </PanelSectionRow>
                        <PanelSectionRow>
                          <SliderField
                            label="Roll Back Up After (ms)"
                            value={s.rollDelay}
                            min={500}
                            max={6000}
                            step={250}
                            showValue
                            onChange={(v) => upd({ rollDelay: v })}
                          />
                        </PanelSectionRow>
                        <PanelSectionRow>
                          <SliderField
                            label="Hover Spot Width"
                            value={s.zoneW}
                            min={30}
                            max={400}
                            step={5}
                            showValue
                            onChange={(v) => upd({ zoneW: v })}
                          />
                        </PanelSectionRow>
                        <PanelSectionRow>
                          <SliderField
                            label="Hover Spot Height"
                            value={s.zoneH}
                            min={20}
                            max={150}
                            step={2}
                            showValue
                            onChange={(v) => upd({ zoneH: v })}
                          />
                        </PanelSectionRow>
                        <PanelSectionRow>
                          <ToggleField
                            label="Visible Rollout Button"
                            description="Your dock rolls out from a visible tab on your screen"
                            checked={s.tabShow}
                            onChange={(v) => upd({ tabShow: v })}
                          />
                        </PanelSectionRow>
                        {s.tabShow && (
                          <>
                            <PanelSectionRow>
                              <BelowDropdown
                                label="Rollout Button Shows"
                                // with Custom Text its line goes after the text box instead
                                bottomSeparator={s.tabIcon === "name" ? "none" : undefined}
                                rgOptions={[
                                  { data: "arrow", label: "Arrow (Roll Out Direction)" },
                                  { data: "dock", label: "Dock Name" },
                                  { data: "none", label: "Blank" },
                                  { data: "name", label: "Custom Text" },
                                ]}
                                selectedOption={s.tabIcon}
                                onChange={(o) => upd({ tabIcon: o.data })}
                              />
                            </PanelSectionRow>
                            {s.tabIcon === "name" && (
                              <>
                                <PanelSectionRow>
                                  <TextField
                                    label="Custom Text"
                                    value={s.tabName}
                                    onChange={(e) => upd({ tabName: e.target.value.slice(0, DOCK_NAME_MAX) })}
                                  />
                                </PanelSectionRow>
                                <div data-ma-line="" style={{ height: 1, background: "rgba(255,255,255,0.1)", margin: "6px 0 2px" }} />
                              </>
                            )}
                            {/* the rollout button's own look, apart from the dock's buttons and backdrop */}
                            <PanelSectionRow>
                              <BelowDropdown
                                label="Rollout Button Tint"
                                rgOptions={[
                                  { data: "dark", label: "Dark" },
                                  { data: "light", label: "Light" },
                                ]}
                                selectedOption={s.tabShade}
                                onChange={(o) => upd({ tabShade: o.data })}
                              />
                            </PanelSectionRow>
                            <PanelSectionRow>
                              <TickSlider
                                tick={DOCK_DEFAULTS.tabOpacity}
                                label="Rollout Button Opacity"
                                value={s.tabOpacity}
                                min={0}
                                max={100}
                                step={5}
                                showValue
                                onChange={(v) => upd({ tabOpacity: v })}
                              />
                            </PanelSectionRow>
                            <PanelSectionRow>
                              <ToggleField
                                label="Roll Out Requires Click"
                                description="Hovering the rollout button does nothing; click it to roll the dock out"
                                checked={s.rollClick}
                                onChange={(v) => upd({ rollClick: v })}
                              />
                            </PanelSectionRow>
                          </>
                        )}
                        {!s.tabShow && (
                          <PanelSectionRow>
                            <ToggleField
                              label="Outline the Hover Spot"
                              description="Dashed box, handy while positioning"
                              checked={s.showZone}
                              onChange={(v) => upd({ showZone: v })}
                            />
                          </PanelSectionRow>
                        )}
                      </>
                    )}
                  </>
                )}
                <PanelSectionRow>
                  <AdvToggle adv={adv} all={hover && rollAdv} onToggle={setAdv} />
                </PanelSectionRow>
              </Collapsible>
              <div data-ma-custom-group="">
              <Collapsible title="Custom Buttons" id={`${idp}custom`} nested closes={[`${idp}loc`, `${idp}app`]}>
              {(frozenOrder
                ? [...s.customButtons].sort((x, y) => {
                    const ix = frozenOrder.indexOf(x.id);
                    const iy = frozenOrder.indexOf(y.id);
                    return (ix < 0 ? 1e9 : ix) - (iy < 0 ? 1e9 : iy);
                  })
                : s.customButtons
              ).map((b) => (
                <div
                  key={b.id}
                  onMouseEnter={() => setBreathe(b.id)}
                  onMouseLeave={() => {
                    setBreathe(null);
                    setFrozenOrder(null);
                  }}
                  onFocus={() => setBreathe(b.id)}
                  onBlur={(e) => {
                    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
                    setBreathe(null);
                    setFrozenOrder(null);
                  }}
                >
                  <PanelSectionRow>
                    <CustomButtonHeader
                      n={s.customButtons.findIndex((x) => x.id === b.id) + 1}
                      count={s.customButtons.length}
                      onMove={(dir) => {
                        // the sections keep their places while this one is being moved (see frozenOrder)
                        if (!frozenOrder) setFrozenOrder(cur().customButtons.map((x) => x.id));
                        const list = [...cur().customButtons];
                        const j = list.findIndex((x) => x.id === b.id);
                        const k = j + dir;
                        if (j < 0 || k < 0 || k >= list.length) return;
                        [list[j], list[k]] = [list[k], list[j]];
                        upd({ customButtons: list });
                      }}
                    />
                  </PanelSectionRow>
                  <KeyRow
                    b={b}
                    onChange={(nb) =>
                      upd({ customButtons: cur().customButtons.map((x) => (x.id === nb.id ? nb : x)) })
                    }
                    onRemove={() => upd({ customButtons: cur().customButtons.filter((x) => x.id !== b.id) })}
                  />
                </div>
              ))}
              {s.customButtons.length < MAX_CUSTOM_BUTTONS && (
              <div style={{ paddingTop: 16 }}>
              <PanelSectionRow>
                {/* Opens the Action list first (Steam's pop-up menu): the button is made from the choice;
                    closing the menu makes nothing. Without that menu the choices are listed here instead. */}
                <ButtonItem
                  layout="below"
                  onClick={(e: { currentTarget?: EventTarget }) => {
                    if (pickingAction) {
                      setPickingAction(false);
                      return;
                    }
                    const add = (choice: string) => upd({ customButtons: [...cur().customButtons, newCustomButton(choice)] });
                    const ok = popupMenu(e?.currentTarget, "New Button's Action", actionOptions().map((o) => ({ label: o.label, run: () => add(o.data) })));
                    if (!ok) setPickingAction(true);
                  }}
                >
                  {pickingAction ? "Cancel" : <WithPlus>{s.customButtons.length ? "Add Another Custom Button" : "Add a Custom Button"}</WithPlus>}
                </ButtonItem>
              </PanelSectionRow>
              {pickingAction &&
                actionOptions().map((o) => (
                  <PanelSectionRow key={o.data}>
                    <ButtonItem
                      layout="below"
                      onClick={() => {
                        setPickingAction(false);
                        upd({ customButtons: [...cur().customButtons, newCustomButton(o.data)] });
                      }}
                    >
                      {o.label}
                    </ButtonItem>
                  </PanelSectionRow>
                ))}
              </div>
              )}
              <CollapseGroupButton label="Collapse this Custom Buttons List" />
            </Collapsible>
            </div>
          </>
        )}
      {/* every dock can be removed, the first one included */}
      {(
        <PanelSectionRow>
          <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: 8, paddingBottom: 10 }}>
            {/* hovering it makes the dock breathe, like hovering the dock's own bar */}
            <div
              style={{ display: "inline-flex" }}
              onMouseEnter={() => breatheDockSoon(`dock:${s.id}`)}
              onMouseLeave={() => breatheDockSoon(null)}
              onFocus={() => breatheDockSoon(`dock:${s.id}`)}
              onBlur={() => breatheDockSoon(null)}
            >
            <DialogButton
              onClick={() => {
                if (!confirmRemove) {
                  setConfirmRemove(true);
                  return;
                }
                const id = s.id;
                update({ docks: current.docks.filter((d) => d.id !== id) });
              }}
              style={{ width: "auto", minWidth: 0, paddingLeft: 16, paddingRight: 16, display: "flex", alignItems: "center", gap: 8 }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                strokeLinecap="round" aria-hidden="true" style={{ flex: "none" }}>
                <circle cx="12" cy="12" r="9" />
                <path d="M9 9l6 6M15 9l-6 6" />
              </svg>
              {confirmRemove ? "Click Again to Remove" : "Remove This Dock"}
            </DialogButton>
            </div>
          </div>
        </PanelSectionRow>
      )}
    </div>
  );
};

const Content: FC = () => {
  useSafeEffect(
    () => () => {
      breatheDockSoon(null);
      setBreathe(null);
      peekDockSoon(null);
    },
    []
  );
  const s = useSettings();
  // which "Collapse ..." buttons to offer
  const isDockKey: KeyMatch = (k) => current.docks.some((d) => k === `dock-${d.id}`);
  const anyDockOpen = useAnyOpen(isDockKey);
  // fallback when Steam's pop-up menu is missing: the templates, the docks to copy, or (after a template)
  // the corners, listed in the panel
  const [choosing, setChoosing] = useState<"" | "templates" | "copy" | "location">("");
  const [template, setTemplate] = useState<DockTemplate | null>(null);
  const [logMsg, setLogMsg] = useState("");
  // Text fields inside the QAM live in their own window, so listen there too
  const qamAnchor = useRef<HTMLDivElement>(null);
  const [qamDoc, setQamDoc] = useState<Document | null>(null);
  useSafeEffect(() => {
    setQamDoc(qamAnchor.current?.ownerDocument ?? null);
  }, []);
  useAutoOsk(qamDoc, s.autoOsk);

  return (
    <>
      <div ref={qamAnchor} style={{ display: "none" }} />

      <PanelSection>
        <Collapsible title="QAM Clock Shortcut" id="sec:Clock" header endLine
          master={{ on: s.clockButton, set: (v) => update({ clockButton: v }) }}
          closes={SECTION_IDS.filter((k) => k !== "sec:Clock")}
          description="Clicking the clock (↑above this menu↑) on Steam opens the right side Quick Access Menu">
        <PanelSectionRow>
          <ToggleField
            label="Light Up on Hover"
            description="Hovering Clock Shortcut makes it light up like other buttons (Disable if your CSS setup makes this appear wrong)"
            checked={s.clockHover}
            onChange={(v) => update({ clockHover: v })}
          />
        </PanelSectionRow>
      </Collapsible>
      </PanelSection>

      <PanelSection>
        <Collapsible title="Mouse Navigation" id="sec:Enhanced UI Navigation" header
          closes={SECTION_IDS.filter((k) => k !== "sec:Enhanced UI Navigation")}
          master={{ on: s.navAll, set: (v) => update({ navAll: v }) }}
          description="Options to scroll Steam menus left and right with on screen arrows or by dragging and swiping with middle mouse click">
        <PanelSectionRow>
          <ToggleField
            label="Middle Mouse Drag to Scroll Rows"
            description="Hold the middle mouse button on a row and drag to slide it, like a finger on a touch screen"
            checked={s.middleDrag}
            onChange={(v) => update({ middleDrag: v })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Arrows on Game Rows"
            description="Appear when the cursor hovers a row of games or horizontally scrollable section"
            checked={s.arrows}
            onChange={(v) => update({ arrows: v })}
          />
        </PanelSectionRow>
        {s.arrows && (
          <Collapsible title="Arrow Appearance and Customization" id="nav-look" endLine>
            <PanelSectionRow>
              <ToggleField
                label="Arrows on All Rows Always Visible"
                description="Every row on screen that can have scroll arrow buttons will show even when not hovered over"
                checked={s.arrowsAll}
                onChange={(v) => update({ arrowsAll: v })}
              />
            </PanelSectionRow>
            <PanelSectionRow>
              <ToggleField
                label="Arrows Flush with the Edge"
                description="No gap between the arrow and the screen edge (or the row edge, if the row is far from the screen edge)"
                checked={s.arrowFlush}
                onChange={(v) => update({ arrowFlush: v })}
              />
            </PanelSectionRow>
            <PanelSectionRow>
              <BelowDropdown
                label="Arrow Tint"
                rgOptions={[
                  { data: "dark", label: "Dark" },
                  { data: "light", label: "Light" },
                ]}
                selectedOption={s.arrowShade}
                onChange={(o) => update({ arrowShade: o.data })}
              />
            </PanelSectionRow>
            <PanelSectionRow>
              <SliderField
                label="Arrow Tint Intensity"
                value={s.arrowIntensity}
                min={0}
                max={100}
                step={5}
                showValue
                onChange={(v) => update({ arrowIntensity: v })}
              />
            </PanelSectionRow>
            <PanelSectionRow>
              <ToggleField
                label="Fixed Button Size"
                description="All Arrow buttons are the same size across the UI, regardless of the height of the row it scrolls"
                checked={s.arrowFixed}
                onChange={(v) => update({ arrowFixed: v })}
              />
            </PanelSectionRow>
            {!s.arrowFixed && (
              <PanelSectionRow>
                <SliderField
                  label="Game Row Arrow Height (%)"
                  description="Makes the arrows at the ends of the Home Page's Game Row taller or shorter. [Only adjust if buttons appear wrong because of CSS Loader]"
                  value={s.gameArrowHeight}
                  min={50}
                  max={150}
                  step={5}
                  showValue
                  onChange={(v) => update({ gameArrowHeight: v })}
                />
              </PanelSectionRow>
            )}
            <PanelSectionRow>
              <SliderField
                label="Game Row Arrow Position"
                description="Moves the arrows at the ends of the Home Page's Game Row up or down. [Only adjust if buttons appear wrong because of CSS Loader]"
                value={s.gameArrowOffset}
                min={-80}
                max={80}
                step={2}
                showValue
                onChange={(v) => update({ gameArrowOffset: v })}
              />
            </PanelSectionRow>
            {(s.gameArrowOffset !== 0 || s.gameArrowHeight !== 100) && (
              <PanelSectionRow>
                <ButtonItem layout="below" onClick={() => update({ gameArrowOffset: 0, gameArrowHeight: 100 })}>
                  Reset Game Row Arrows
                </ButtonItem>
              </PanelSectionRow>
            )}
            {/* shuts all of Mouse Navigation, not just this group */}
            <SectionCloserButton label="Collapse This Section" />
          </Collapsible>
        )}
      </Collapsible>
      </PanelSection>

      <PanelSection>
        <Collapsible title="In-Game Steam Menu" id="sec:In-Game Steam Menu" header endLine
          closes={SECTION_IDS.filter((k) => k !== "sec:In-Game Steam Menu")}
          master={{ on: s.chordEnabled, set: (v) => update({ chordEnabled: v }) }}
          description="Pressing and holding mouse key combos while in game brings up the Steam Menu">
        <ChordRow
          label="Left + Right + Wheel Click"
          action={s.chordLmrAction}
          keys={s.chordLmrKeys}
          onChange={(a, k) => update({ chordLmrAction: a, chordLmrKeys: k })}
        />
        <ChordRow
          label="Back + Forward Side Buttons"
          action={s.chordSideAction}
          keys={s.chordSideKeys}
          onChange={(a, k) => update({ chordSideAction: a, chordSideKeys: k })}
        />
        <PanelSectionRow>
          <SliderField
            label="Hold Time Required (ms)"
            value={s.holdMs}
            min={200}
            max={1500}
            step={100}
            showValue
            onChange={(v) => update({ holdMs: v })}
          />
        </PanelSectionRow>
      </Collapsible>
      </PanelSection>

      <PanelSection>
        <Collapsible title="Auto On-Screen Keyboard" id="sec:On-Screen Keyboard" header endLine
          closes={SECTION_IDS.filter((k) => k !== "sec:On-Screen Keyboard")}
          master={{ on: s.autoOsk, set: (v) => update({ autoOsk: v }) }}
          description="Clicking a fillable text box will bring up the On-Screen Keyboard">
        <PanelSectionRow>
          <ToggleField
            label="Open in Web Pages Too"
            description="Also works in Steam's built-in web browser, such as community pages"
            checked={s.autoOskWeb}
            onChange={(v) => update({ autoOskWeb: v })}
          />
        </PanelSectionRow>
      </Collapsible>
      </PanelSection>

      <PanelSection>
        <Collapsible title="Dock" id="sec:Dock" header
          closes={SECTION_IDS.filter((k) => k !== "sec:Dock")}
          master={{ on: s.docksAll, set: (v) => update({ docksAll: v }) }}
          description="Customizable on screen panels & buttons for media controls, brightness & volume, menu shortcuts, keyboard presses, and more">
        {/* Every dock alike: each dock's own collapsible bar, then "Add a Dock" (the section's switch is the
            master switch for all docks). */}
        {docksShown(s) && (
        <>
        {s.docks.map((d, i) => (
          <Collapsible
            key={d.id}
            title={dockLabel(d, i)}
            id={`dock-${d.id}`}
            closes={s.docks.filter((o) => o.id !== d.id).map((o) => `dock-${o.id}`)} // one dock open at a time
            endLine
            roomAfter
            onHover={(on) => breatheDockSoon(on ? `dock:${d.id}` : null)}
          >
            <DockSettings index={i} />
          </Collapsible>
        ))}
        {s.docks.length < MAX_DOCKS && (
          <div style={{ paddingTop: 12 }}>
            <PanelSectionRow>
              {/* A plain button that opens Steam's own pop-up menu, titled "Suggested Templates" (then
                  "Location" for the corner). Should this Steam / Decky version not offer that menu, the
                  choices are listed under the button instead. */}
              <ButtonItem
                layout="below"
                onClick={(e: { currentTarget?: EventTarget }) => {
                  if (choosing) setChoosing("");
                  else if (!showTemplateMenu(e?.currentTarget)) setChoosing("templates");
                }}
              >
                {choosing ? "Cancel" : <WithPlus>{s.docks.length ? "Add Another Dock" : "Add a Dock"}</WithPlus>}
              </ButtonItem>
            </PanelSectionRow>
            {choosing && (
              <>
                <PanelSectionRow>
                  <div style={{ fontSize: 13, color: "#b8bcbf", padding: "6px 0 2px" }}>
                    {choosing === "copy" ? "Copy Which Dock?" : choosing === "location" ? LOCATION_TITLE : "Suggested Templates"}
                  </div>
                </PanelSectionRow>
                {(choosing === "copy"
                  ? dockChoices().map((c) => ({ label: c.label, next: false, run: () => copyDock(c.index) }))
                  : choosing === "location"
                  ? CORNERS.map((c) => ({ label: c.label, next: false, run: () => template && addDock(template, c.data) }))
                  : [
                      { label: COPY_DOCK_TITLE, next: true, run: () => setChoosing("copy") },
                      ...DOCK_TEMPLATES.map((t) => ({
                        label: t.title,
                        next: true,
                        run: () => {
                          setTemplate(t);
                          setChoosing("location");
                        },
                      })),
                    ]
                ).map((it) => (
                  <PanelSectionRow key={it.label}>
                    <ButtonItem
                      layout="below"
                      onClick={() => {
                        if (!it.next) setChoosing("");
                        it.run();
                      }}
                    >
                      {it.label}
                    </ButtonItem>
                  </PanelSectionRow>
                ))}
              </>
            )}
          </div>
        )}
        {anyDockOpen && (
          // shuts every dock's section and the Dock section itself, back to its title
          <SectionCloserButton label="Collapse All Dock Sections" before={() => collapseAll(isDockKey)} />
        )}
        </>
        )}
      </Collapsible>
      </PanelSection>

      <PanelSection title="Help">
        <PanelSectionRow>
          <ToggleField
            label="Shortcut on Steam's Accessibility Page"
            description="Adds a button there that opens these settings"
            checked={s.accessEntry}
            onChange={(v) => update({ accessEntry: v })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem
            layout="below"
            description={logMsg || `Saves this plugin's recent log as a text file in your Downloads folder, to attach to a bug report (build ${BUILD})`}
            onClick={() => {
              setLogMsg("Saving…");
              saveLog()
                .then((r) => setLogMsg(r))
                .catch(() => setLogMsg("Could not save the log"));
            }}
          >
            Save Diagnostic Log to Downloads
          </ButtonItem>
        </PanelSectionRow>
        <ResetAllButton />
        <CollapseAllButton />
      </PanelSection>

    </>
  );
};

// "Reset All Settings to Default" (Help): asks first in Steam's own dialog ("Yes, Reset All" / "Cancel"); without that
// dialog the button asks for a second click instead. Everything goes back to a fresh install's settings.
async function resetAllSettings() {
  const s = await resetSettingsCall();
  setCurrent({ ...DEFAULTS, ...s });
  openGroups.clear();
  advancedShown.clear();
  rolloutShown.clear();
  collapseAll();
  settingsSignal.notify();
  logDebug("all settings reset to their defaults").catch(() => {});
}
const RESET_QUESTION = "Are you sure? This will delete all user customizations and settings in the Mighty Mouse plugin";
const ResetAllButton: FC = () => {
  const [again, setAgain] = useState(false);
  useSafeEffect(() => {
    if (!again) return undefined;
    const t = window.setTimeout(() => setAgain(false), 4000);
    return () => window.clearTimeout(t);
  }, [again]);
  return (
    <PanelSectionRow>
      <ButtonItem
        layout="below"
        description={again ? RESET_QUESTION : undefined}
        onClick={() => {
          const ui = DeckyUI as unknown as {
            showModal?: (el: ReactNode) => unknown;
            ConfirmModal?: FC<{
              strTitle?: string;
              strDescription?: string;
              strOKButtonText?: string;
              strCancelButtonText?: string;
              bDestructiveWarning?: boolean;
              onOK?: () => void;
              onCancel?: () => void;
            }>;
          };
          if (!again && typeof ui.showModal === "function" && ui.ConfirmModal) {
            const Confirm = ui.ConfirmModal;
            try {
              ui.showModal(
                <Confirm
                  strTitle="Reset All Mighty Mouse Settings to Default"
                  strDescription={RESET_QUESTION}
                  strOKButtonText="Yes, Reset All"
                  strCancelButtonText="Cancel"
                  bDestructiveWarning
                  onOK={() => void resetAllSettings().catch(() => {})}
                />
              );
              return;
            } catch (e) {
              logDebug(`reset dialog failed: ${String(e)}`).catch(() => {});
            }
          }
          if (!again) {
            setAgain(true);
            return;
          }
          setAgain(false);
          resetAllSettings().catch(() => {});
        }}
      >
        {again ? "Click Again to Reset Everything" : "Reset All Settings to Default"}
      </ButtonItem>
    </PanelSectionRow>
  );
};

// The overlay wrapped in an error boundary (see Boundary).
const SafeOverlay: FC = () => (
  <Boundary>
    <Overlay />
  </Boundary>
);

// ---------- plugin entry ----------

export default definePlugin(() => {
  getPluginName()
    .then((n) => {
      if (n) {
        setPluginName(n);
        settingsSignal.notify();
      }
    })
    .catch(() => {});
  getSettings()
    .then((s) => {
      const merged: Settings = { ...DEFAULTS, ...s };
      setCurrent(merged);
      settingsSignal.notify();
    })
    .catch(() => {});

  routerHook.addGlobalComponent("MightyMouseOverlay", SafeOverlay);

  const onChord = () => {
    Navigation.OpenMainMenu();
  };
  addEventListener<[]>("steam_menu_chord", onChord);
  const onQam = () => {
    armScrollGuard(mainDocument(), qamOpen().open);
    openQam();
  };
  addEventListener<[]>("qam_chord", onQam);
  // a text field was clicked inside Steam's built-in web browser (reported by the backend)
  const onWeb = () => {
    if (current.autoOsk && current.autoOskWeb) openOsk(null, "web");
  };
  addEventListener<[]>("web_text_click", onWeb);

  return {
    name: "Mighty Mouse",
    titleView: <PluginTitle />,
    content: (
      <Boundary>
        <Content />
      </Boundary>
    ),
    icon: <MightyIcon />,
    onDismount() {
      unhookAll();
      routerHook.removeGlobalComponent("MightyMouseOverlay");
      removeEventListener("steam_menu_chord", onChord);
      removeEventListener("qam_chord", onQam);
      removeEventListener("web_text_click", onWeb);
    },
  };
});
