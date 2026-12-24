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

import {
  addEventListener,
  callable,
  definePlugin,
  removeEventListener,
  routerHook,
  toaster,
} from "@decky/api";
import {
  ButtonItem,
  DialogButton,
  DropdownItem,
  Focusable,
  Navigation,
  PanelSection,
  PanelSectionRow,
  Router,
  SliderField,
  staticClasses,
  TextField,
  ToggleField,
} from "@decky/ui";
import {
  Children, cloneElement, Component, ComponentProps, createContext, createElement, CSSProperties, FC, Fragment,
  isValidElement, ReactElement, ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState,
} from "react";
import { createPortal } from "react-dom";
import * as DeckyUI from "@decky/ui";
import {
  FaArrowLeft, FaBell, FaBolt, FaCog, FaDownload, FaImage, FaMusic, FaPlug, FaPowerOff,
  FaQuestionCircle, FaSearchPlus, FaShoppingCart, FaSteam, FaThLarge, FaUniversalAccess, FaUserFriends,
} from "react-icons/fa";
// [features] Bigger features that live in files of their own (src/features/README.md lists every place marked
// [features] in this file, which is all that connects them).
import {
  arrangeRow, arrangeScale, dockLayer, draftOf, edit, EditLayer, editing, FEATURE_CSS, FEATURES, isScrolling, MAX_SCROLL_BUTTONS,
  moveDockRow, onScreen, oursAt, placeLimits, placeStep, SCROLL_DEFAULTS, scrollBox, ScrollFrame, scrollSettings, ScrollSettingsArea, setKit,
  type ScrollCfg,
} from "./features";

// ---------- robustness ----------
// Steam recreates its windows now and then (when games start and stop, for example). Code that
// runs against a window that has just gone away must never throw, or it could take down the
// React tree it lives in, so every effect and its clean-up is guarded, and the overlay and the
// settings panel sit inside error boundaries.

// Same as React's useEffect, but any error thrown by the effect or its clean-up is caught and
// logged instead of propagating. WHY: Steam recreates its windows at times (e.g. when a game starts);
// code touching a dead window must never crash the React tree that hosts the overlay.
function useSafeEffect(effect: () => void | (() => void), deps: unknown[]) {
  useEffect(() => {
    let cleanup: void | (() => void);
    try {
      cleanup = effect();
    } catch (e) {
      console.warn("[MightyMouse] effect failed", e);
    }
    return () => {
      try {
        if (typeof cleanup === "function") cleanup();
      } catch {
        /* the window is already gone */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

// Error boundary: if anything inside throws while rendering, show nothing for 5 seconds and then
// retry, rather than letting the error unmount the whole overlay or the settings panel.
// WHY: Decky's plugin menus once vanished after games started/stopped; this limits the blast radius.
class Boundary extends Component<{ children?: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.warn("[MightyMouse] component error", e);
    logDebug(`component error: ${String(e)}`).catch(() => {});
    window.setTimeout(() => this.setState({ failed: false }), 5000); // try again a little later
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// ---------- settings (shared between the overlay and the QAM panel) ----------

// Which screen corner the dock is measured from.
type Anchor = "topRight" | "topLeft" | "bottomRight" | "bottomLeft";
// Direction the hover-mode capsule rolls out in.
type RollDir = "down" | "up" | "left" | "right";
type DockAlign = "start" | "center" | "end";

// One user-made dock button: an id, optional text, and the Linux key names it presses.
// action: a SHORTCUTS id (then keys are unused); custom: the keys were chosen with "Custom Keys" (listened),
// not from the system/media list, so the Action list shows "Custom Keys" even if they match a listed key.
type CustomButton = { id: string; label: string; keys: string[]; action?: string; custom?: boolean };

// ---------- Steam UI shortcuts for custom dock buttons ----------
// Each opens one part of Steam's interface directly, through Steam's own navigation (the same calls
// the Steam menu and the Quick Access Menu use). Quick Access tabs are opened by their tab number.
type Nav = Record<string, ((...a: unknown[]) => void) | undefined>;
const nav = () => Navigation as unknown as Nav;
const go = (path: string) => () => nav().Navigate?.(path);
const qamTab = (tab: number) => () => nav().OpenQuickAccessMenu?.(tab);
// ---------- icons ----------
// The plugin's own icon: the mouse with a small "+" at its top right. Used in Decky's plugin list and on
// a dock button that opens Mighty Mouse's settings.
const MightyIcon: FC<{ size?: number }> = ({ size = 18 }) => (
  <span style={{ position: "relative", display: "inline-block", lineHeight: 1, fontSize: size }}>
    🖱
    <span
      style={{
        position: "absolute", top: -size * 0.34, right: -size * 0.3, fontSize: size * 0.744, fontWeight: 800,
        lineHeight: 1,
      }}
    >
      +
    </span>
  </span>
);

// Steam's own icons for the shortcut buttons, copied (as SVG markup) out of Steam's menus the first time
// they can be found: Steam Menu entries by their label, Quick Access tabs by Steam's tab number (the key
// Steam itself gives each tab). Anything not found uses the matching standard icon below (Font Awesome,
// the set Decky itself uses; Decky's own tab icon is its plug).
const MENU_LABELS: Record<string, string[]> = {
  home: ["Home"], library: ["Library"], store: ["Store"], media: ["Media"], downloads: ["Downloads"],
  chat: ["Friends & Chat", "Friends"], settings: ["Settings"], power: ["Power"],
};
const QAM_TABS: Record<string, number> = { "q-notif": 0, "q-settings": 4, "q-perf": 5, "q-music": 7, "q-help": 6, "q-decky": 999 };
// A house drawn like Steam's own Home icon (no roof overhang), so the stand-in matches it.
const HouseIcon: FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 3l9 7.2V21h-6.5v-6.5h-5V21H3V10.2z" />
  </svg>
);
const FALLBACK_ICONS: Record<string, FC<{ size?: number }>> = {
  home: HouseIcon, library: FaThLarge, store: FaShoppingCart, media: FaImage, downloads: FaDownload,
  chat: FaUserFriends, settings: FaCog, power: FaPowerOff, steammenu: FaSteam, back: FaArrowLeft,
  "q-notif": FaBell, "q-settings": FaCog, "q-perf": FaBolt, "q-music": FaMusic, "q-help": FaQuestionCircle,
  "q-decky": FaPlug, screenreader: FaUniversalAccess, magnifier: FaSearchPlus,
};
// ---------- signals: values kept outside React that components follow ----------
// A value lives in a plain variable (so non-React code reads it too); its signal tells the components that
// use it to draw again when it changes. One helper for what used to be five hand-written copies of the same
// "set of listeners" pattern (settings, breathing, peeking, open groups, Steam icons).
type Signal = { version: number; notify: () => void; subscribe: (f: () => void) => () => void };
function makeSignal(): Signal {
  const subs = new Set<() => void>();
  const sig: Signal = {
    version: 0,
    notify: () => {
      sig.version++;
      subs.forEach((f) => f());
    },
    subscribe: (f) => {
      subs.add(f);
      return () => {
        subs.delete(f);
      };
    },
  };
  return sig;
}
// Follows `sig`: returns read() (always the latest value) and draws the component again when the signal
// fires and read() gives something new (an unchanged value draws nothing).
function useSignal<T>(sig: Signal, read: () => T = () => sig.version as unknown as T): T {
  const r = useRef(read);
  r.current = read;
  const [, setV] = useState<T>(read);
  useSafeEffect(() => {
    const f = () => setV(() => r.current());
    f(); // anything that changed between drawing and subscribing
    return sig.subscribe(f);
  }, []);
  return read();
}

const steamIcons = new Map<string, string>(); // shortcut id -> Steam's SVG markup
const iconSignal = makeSignal();
let iconTries = 0;
// The React fiber of a DOM node (Steam's UI is React; the fiber holds the key Steam gave the element).
function fiberOf(el: Element): { key?: unknown; return?: unknown } | null {
  const k = Object.keys(el).find((x) => x.startsWith("__reactFiber"));
  return k ? ((el as unknown as Record<string, unknown>)[k] as { key?: unknown; return?: unknown }) : null;
}
// Looks through Steam's other windows (Steam Menu, Quick Access) for the icons not found yet.
function scanSteamIcons(main: Window) {
  if (iconTries++ > 12) return;
  let found = false;
  const want = (id: string) => !steamIcons.has(id);
  for (const w of otherSteamWindows(main)) {
    let doc: Document;
    try {
      doc = w.document;
    } catch {
      continue;
    }
    // Steam Menu entries: an element whose whole text is the label, with one icon next to it
    for (const [id, labels] of Object.entries(MENU_LABELS)) {
      if (!want(id)) continue;
      for (const el of Array.from(doc.querySelectorAll<HTMLElement>("div, span"))) {
        if (el.children.length > 0 || !labels.includes((el.textContent ?? "").trim())) continue;
        let a: HTMLElement | null = el.parentElement;
        for (let i = 0; a && i < 3; i++, a = a.parentElement) {
          const svgs = a.querySelectorAll("svg");
          if (svgs.length === 1) {
            steamIcons.set(id, svgs[0].outerHTML);
            found = true;
            break;
          }
          if (svgs.length > 1) break;
        }
        if (!want(id)) break;
      }
    }
    // Quick Access tabs: Steam keys each tab with its tab number
    const qc = (DeckyUI as unknown as { quickAccessMenuClasses?: Record<string, string> }).quickAccessMenuClasses;
    if (qc?.Tab) {
      for (const tab of Array.from(doc.getElementsByClassName(qc.Tab))) {
        const svg = tab.querySelector("svg");
        if (!svg) continue;
        let f = fiberOf(tab) as { key?: unknown; return?: unknown } | null;
        for (let i = 0; f && i < 6; i++, f = f.return as typeof f) {
          if (f.key === null || f.key === undefined) continue;
          const n = Number(f.key);
          const id = Object.keys(QAM_TABS).find((x) => QAM_TABS[x] === n);
          if (id && want(id)) {
            steamIcons.set(id, svg.outerHTML);
            found = true;
          }
          break;
        }
      }
    }
  }
  if (found) iconSignal.notify();
}
// The icon for a shortcut: Steam's own if it was found, else the standard one.
const DOCK_FN_GLYPHS: Record<string, string> = { qam: "···", osk: "⌨" };
// Re-draws the calling component when more of Steam's icons have been found (see scanSteamIcons).
function useSteamIcons() {
  useSignal(iconSignal);
}
// Looks for Steam's icons now and every 5 s for a minute (once at a time, shared by every dock).
let iconScanUntil = 0;
function startIconScan(win: Window) {
  if (Date.now() < iconScanUntil) return;
  iconScanUntil = Date.now() + 61000;
  scanSteamIcons(win);
  const t = win.setInterval(() => scanSteamIcons(win), 5000);
  win.setTimeout(() => win.clearInterval(t), 61000);
}
// Every icon follows Steam's icons on its own, so two docks showing the same shortcut always match (a dock
// that was not redrawn when an icon was found used to keep the stand-in icon).
const ShortcutIcon: FC<{ id: string }> = ({ id }) => {
  useSteamIcons();
  if (id === "q-mm") return <MightyIcon size={17} />;
  if (id === "audio-out") return AUDIO_CYCLE_GLYPH;
  // the row-scroll chevrons are drawn (centred, as tall as the media symbols) instead of the ‹ › text
  // characters, which sat high in the button and looked small
  if (id === "scroll-left") return glyph(<path d="M16 4l-8 8 8 8" strokeWidth={2.4} />);
  if (id === "scroll-right") return glyph(<path d="M8 4l8 8-8 8" strokeWidth={2.4} />);
  if (DOCK_FN_GLYPHS[id]) return <span style={{ fontSize: 20 }}>{DOCK_FN_GLYPHS[id]}</span>;
  const svg = steamIcons.get(id);
  if (svg) return <span className="ma-sc-icon" dangerouslySetInnerHTML={{ __html: svg }} />;
  const F = FALLBACK_ICONS[id];
  return F ? <F size={18} /> : null;
};

// label: the text on the dock button; option: the text in the Action list.
const SHORTCUTS: { id: string; label: string; option: string; group: string; run: (doc?: Document) => void }[] = [
  // dock essentials, available on any dock
  { id: "scroll-left", label: "‹", option: "Scroll Row Left", group: "Dock", run: (doc) => scrollRow(doc, -1) },
  { id: "scroll-right", label: "›", option: "Scroll Row Right", group: "Dock", run: (doc) => scrollRow(doc, 1) },
  { id: "qam", label: "···", option: "Quick Access Menu (···)", group: "Dock", run: (doc) => toggleQam(doc ?? mainDocument()) },
  {
    id: "osk",
    label: "⌨",
    option: "On-Screen Keyboard",
    group: "Dock",
    run: (doc) => {
      const d = doc ?? mainDocument();
      if (d) toggleOsk(d);
    },
  },
  { id: "screenreader", label: "Screen Reader", option: "Screen Reader Enable", group: "Dock", run: () => void toggleScreenReader() },
  { id: "magnifier", label: "Magnifier", option: "Toggle Magnifier", group: "Dock", run: () => void toggleMagnifier() },
  { id: "audio-out", label: "Audio Output", option: "Cycle Audio Source", group: "Dock", run: () => void cycleAudio() },
  { id: "home", label: "Homepage", option: "Open Homepage", group: "Steam Menu", run: go("/library/home") },
  { id: "library", label: "Library", option: "Open Library", group: "Steam Menu", run: go("/library") },
  {
    id: "store",
    label: "Store",
    option: "Open Store",
    group: "Steam Menu",
    run: () => {
      const n = nav();
      if (n.NavigateToSteamWeb) n.NavigateToSteamWeb("https://store.steampowered.com/");
      else n.Navigate?.("/store");
    },
  },
  { id: "media", label: "Media", option: "Open Media", group: "Steam Menu", run: go("/media/grid") },
  { id: "downloads", label: "Downloads", option: "Open Downloads", group: "Steam Menu", run: go("/library/downloads") },
  { id: "chat", label: "Friends & Chat", option: "Open Friends & Chat", group: "Steam Menu", run: () => nav().NavigateToChat?.() },
  { id: "settings", label: "Settings", option: "Open Settings", group: "Steam Menu", run: go("/settings") },
  { id: "power", label: "Power", option: "Open Power Menu", group: "Steam Menu", run: () => nav().OpenPowerMenu?.() },
  { id: "steammenu", label: "Steam Menu", option: "Open Steam Menu", group: "Steam Menu", run: () => nav().OpenMainMenu?.() },
  { id: "q-notif", label: "Notifications", option: "Quick Access: Notifications", group: "Quick Access", run: qamTab(0) },
  { id: "q-settings", label: "Quick Settings", option: "Quick Access: Quick Settings", group: "Quick Access", run: qamTab(4) },
  { id: "q-perf", label: "Performance", option: "Quick Access: Performance", group: "Quick Access", run: qamTab(5) },
  { id: "q-music", label: "Soundtracks", option: "Quick Access: Soundtracks", group: "Quick Access", run: qamTab(7) },
  { id: "q-help", label: "Help", option: "Quick Access: Help", group: "Quick Access", run: qamTab(6) },
  { id: "q-decky", label: "Decky", option: "Quick Access: Decky", group: "Quick Access", run: qamTab(999) },
  { id: "q-mm", label: "Mighty Mouse", option: "Quick Access: Mighty Mouse Settings", group: "Quick Access", run: openPluginPanel },
  { id: "back", label: "Back", option: "Go Back", group: "Steam Menu", run: () => nav().NavigateBack?.() },
];
// Scrolls the row the dock's ‹ › buttons scroll (the last used one, else the topmost visible one).
function scrollRow(doc: Document | undefined, dir: -1 | 1) {
  const d = doc ?? mainDocument();
  const el = d ? pickScroller(d) : null;
  if (el) scrollEl(el, dir);
}
// A short Steam notification (used by the dock's screen reader, magnifier and audio buttons).
function toast(title: string, body: string) {
  try {
    toaster.toast({ title, body, duration: 2500 });
  } catch {
    /* no toaster: the log still has it */
  }
}

// ---------- Steam's screen reader, magnifier and audio output ----------
// Steam's screen reader exists only when Steam runs as SteamOS (Game Mode); outside it the dock button
// does nothing. Its on/off state is the client setting accessibility_screen_reader_enabled, and Steam's
// own Accessibility switch changes it by sending Steam a settings message holding just that one field
// (field number 26001), seen in a log: SteamClient.Settings.SetSetting("iNkMAQ==") turned it on. The
// dock button sends the same message, so it does exactly what Steam's switch does.
const SCREEN_READER_FIELD = 26001;
// A settings message with one true/false field, encoded the way Steam expects it (protobuf, base64).
function settingBool(field: number, on: boolean): string {
  const bytes: number[] = [];
  let tag = field * 8; // field number + wire type 0 (a number)
  while (tag > 0x7f) {
    bytes.push((tag & 0x7f) | 0x80);
    tag = Math.floor(tag / 128);
  }
  bytes.push(tag, on ? 1 : 0);
  return btoa(String.fromCharCode(...bytes));
}
const isGameMode = callable<[], boolean>("is_game_mode");
async function toggleScreenReader() {
  try {
    const w = window as unknown as {
      settingsStore?: { m_ClientSettings?: Record<string, unknown> };
      SteamClient?: { Settings?: { SetSetting?: (msg: string) => unknown } };
    };
    const cs = w.settingsStore?.m_ClientSettings;
    const settings = w.SteamClient?.Settings;
    if (!cs || typeof cs.accessibility_screen_reader_enabled !== "boolean" || typeof settings?.SetSetting !== "function") {
      logDebug("screen reader: Steam's setting is not there, nothing done").catch(() => {});
      return;
    }
    if (!(await isGameMode())) {
      logDebug("screen reader: not in Game Mode, nothing done").catch(() => {});
      return;
    }
    const next = !cs.accessibility_screen_reader_enabled;
    settings.SetSetting(settingBool(SCREEN_READER_FIELD, next));
    logDebug(`screen reader: turned ${next ? "on" : "off"}`).catch(() => {});
  } catch (e) {
    logDebug(`screen reader failed: ${String(e)}`).catch(() => {});
  }
}
// Steam's magnifier (hold L1 in Game Mode) is gamescope zooming the screen while Steam puts a property on its
// X root window (see magnifier_toggle in main.py, found with a probe in build 20c). The dock button sets / removes
// that property, so here it is a real toggle: zoomed in until pressed again. Game Mode only; the zoom is
// Steam's "Magnifier Scale" setting (steamos_magnifier_scale, e.g. 300 = 3x).
const magnifierToggle = callable<[scale: number], string>("magnifier_toggle");
async function toggleMagnifier() {
  try {
    if (!(await isGameMode())) {
      logDebug("magnifier: not in Game Mode, nothing done").catch(() => {});
      return;
    }
    const cs = (window as unknown as { settingsStore?: { m_ClientSettings?: Rec } }).settingsStore?.m_ClientSettings;
    const scale = typeof cs?.steamos_magnifier_scale === "number" ? cs.steamos_magnifier_scale : 300;
    logDebug(`magnifier: ${await magnifierToggle(scale)}`).catch(() => {});
  } catch (e) {
    logDebug(`magnifier failed: ${String(e)}`).catch(() => {});
  }
}
// Switches to the next audio output (speakers, headphones, HDMI, Bluetooth...) and shows its name.
const cycleAudioOutput = callable<[], { ok: boolean; name: string; error: string }>("cycle_audio_output");
// Pressing the button several times quickly switches each time, but Steam would show every
// notification one after the other. So while one is on screen no other is sent; when it has gone,
// a single one shows the output it is set to NOW (none if that is what the last one said).
const AUDIO_TOAST_MS = 2500;
let audioToastUntil = 0;
let audioToastTimer = 0;
let audioShown = "";
let audioLatest = "";
function audioToast(text: string) {
  audioLatest = text;
  const show = () => {
    audioShown = audioLatest;
    audioToastUntil = Date.now() + AUDIO_TOAST_MS + 400; // + Steam's slide in / out
    toast("Audio Output", audioLatest);
  };
  const now = Date.now();
  if (now >= audioToastUntil) show();
  else if (!audioToastTimer) {
    audioToastTimer = window.setTimeout(() => {
      audioToastTimer = 0;
      if (audioLatest !== audioShown) show();
    }, audioToastUntil - now + 150);
  }
}
async function cycleAudio() {
  try {
    const r = await cycleAudioOutput();
    audioToast(r.ok ? r.name : `Couldn't switch: ${r.error}`);
  } catch (e) {
    audioToast(`Couldn't switch: ${String(e)}`);
  }
}

// Runs a shortcut; menus that are open are closed first when the shortcut goes to a page.
function runShortcut(id: string, doc?: Document) {
  const sc = SHORTCUTS.find((x) => x.id === id);
  if (!sc) return;
  logDebug(`shortcut ${id}`).catch(() => {});
  try {
    if (sc.group === "Steam Menu" && !["power", "steammenu"].includes(id)) nav().CloseSideMenus?.();
    sc.run(doc);
  } catch (e) {
    logDebug(`shortcut ${id} failed: ${String(e)}`).catch(() => {});
  }
}
// What a mouse-button chord does: Steam menu, Quick Access, Escape, custom keys, or nothing.
type ChordAction = "menu" | "qam" | "esc" | "custom" | "empty";

// Every user setting. The backend (main.py) stores them; DEFAULTS below must stay in sync with
// DEFAULTS in main.py (the backend only keeps keys it knows about).
type Settings = {
  arrows: boolean; // hover arrows on game rows
  arrowsAll: boolean; // arrows on every scrollable row on screen, not only the hovered one
  docksAll: boolean; // the Dock section's switch: off hides every dock and its settings
  docks: DockCfg[]; // every dock (at most MAX_DOCKS), in the panel's order; see "docks" below
  middleDrag: boolean; // hold the middle mouse button on a row and drag to slide it
  clockHover: boolean; // the clock shortcut lights up when hovered, like Steam's other top-bar buttons
  navAll: boolean; // Mouse Navigation's section switch: off turns off its arrows and middle-drag (both keep their own settings)
  autoOskWeb: boolean; // the click-a-text-field keyboard also works in Steam's web browser
  autoOsk: boolean; // clicking a text field with the mouse opens the on-screen keyboard
  arrowShade: "dark" | "light"; // tint of the arrows on game rows
  arrowIntensity: number; // 0-100
  arrowFlush: boolean; // arrows sit flush against the row / screen edge (no gap)
  arrowFixed: boolean; // every row arrow the same (achievement-row) size, whatever the row's height
  gameArrowOffset: number; // px: moves the main game row's arrows up (+, slider right) or down (-)
  gameArrowHeight: number; // %: height of the main game row's arrows (ignored when arrowFixed)
  clockButton: boolean; // invisible button over the top-bar clock that opens the QAM
  chordLmrAction: ChordAction; // what Left + Right + Wheel click does
  chordLmrKeys: string[]; // keys pressed when that action is "custom"
  chordSideAction: ChordAction; // what Back + Forward side buttons do
  chordSideKeys: string[];
  chordEnabled: boolean; // in-game Steam menu mouse chord on/off
  accessEntry: boolean; // shortcut button on Steam's Accessibility settings page
  holdMs: number;
};

// ---- dock defaults (used by DEFAULTS below; the rest of the docks code is under "docks") ----
// The usual Distance from Top/Bottom Edge for each corner, shown as the slider's Default marker (and what its
// reset goes back to), measured on a Legion Go so the dock's buttons line up with Steam's bars: 5 from the top,
// 1 from the bottom. Switching corners keeps the user's distance; only the marker moves.
const TOP_BOTTOM_DEFAULT: Record<Anchor, number> = { topLeft: 5, topRight: 5, bottomLeft: 1, bottomRight: 1 };
// The usual Distance from Side Edge for each corner (Default marker / reset, as above). Bottom left: clear of
// Steam's left-hand menu. Top left: also clear of the plugin's own settings panel when it is open (310). Top
// right: clear of the top bar's icons. Bottom right: clear of the button prompts.
const SIDE_EDGE_DEFAULT: Record<Anchor, number> = { topLeft: 310, bottomLeft: 240, topRight: 390, bottomRight: 575 };
// A dock added to a corner starts at that corner's defaults; if a dock already sits exactly there, the new one
// goes 40 further from the top/bottom edge (then 80...). A dock the user has moved does not count.
const NEW_DOCK_STEP = 40;
// Options a dock starts with (and that fill in any option a saved dock lacks).
const DOCK_DEFAULTS: Omit<DockCfg, "id"> = {
  dockEnabled: true, customButtons: [], dockShade: "light", buttonOpacity: 0,
  dockMode: "always", dockAnchor: "topRight", dockX: SIDE_EDGE_DEFAULT.topRight, dockY: TOP_BOTTOM_DEFAULT.topRight,
  rollDir: "down", rollDelay: 1000, zoneW: 120, zoneH: 40, showZone: false, dockName: "", dockVertical: false,
  dockAlign: "start", dockScale: 100, dockGap: 0, dockBackdrop: false, backdropShade: "dark", backdropTransparency: 8,
  dockUniform: false, dockStroke: false, tabShow: false, tabIcon: "arrow", tabName: "", tabShade: "light", tabOpacity: 60, rollClick: false,
  ...SCROLL_DEFAULTS, // [features]
};
// Button Opacity's default mark for a roll-out dock (its buttons only show while rolled out, so they are made
// visible by default there); always-visible docks: DOCK_DEFAULTS.buttonOpacity (0).
const ROLLOUT_BUTTON_OPACITY = 80;
// The dock a fresh install starts with (also in main.py): bottom left, Home, Library, Quick Access, Keyboard.
const MAIN_DOCK: DockCfg = {
  ...DOCK_DEFAULTS, id: "main", dockName: "Main Dock", dockShade: "light", buttonOpacity: 0,
  dockAnchor: "bottomLeft", dockX: SIDE_EDGE_DEFAULT.bottomLeft, dockY: TOP_BOTTOM_DEFAULT.bottomLeft,
  customButtons: ["home", "library", "qam", "osk"].map((action) => ({ id: action, label: "", keys: [], action })),
};
// Default values, used until the backend answers and for any key a saved file lacks.
const DEFAULTS: Settings = {
  arrows: true,
  arrowsAll: false,
  docksAll: true,
  docks: [MAIN_DOCK], // until the backend answers; a fresh install gets the same from main.py
  middleDrag: true,
  navAll: true,
  clockHover: true,
  autoOskWeb: true,
  arrowShade: "dark",
  arrowIntensity: 60,
  arrowFlush: true,
  arrowFixed: false,
  gameArrowOffset: 0,
  gameArrowHeight: 100,
  clockButton: true,
  chordEnabled: true,
  chordLmrAction: "menu",
  chordLmrKeys: [],
  chordSideAction: "empty",
  chordSideKeys: [],
  accessEntry: true,
  autoOsk: true,
  holdMs: 600,
};

// Backend calls (see main.py). Each name matches a method of class Plugin there.
const getSettings = callable<[], Settings>("get_settings");
const resetSettingsCall = callable<[], Settings>("reset_settings");
const getPluginName = callable<[], string>("get_plugin_name");
const pressKeys = callable<[keys: string[]], boolean>("press_keys");
const setSettings = callable<[settings: Partial<Settings>], Settings>("set_settings");

// The live settings object. Kept in module scope (not React state) so the overlay, the settings
// panel and non-React code all read the same values; `settingsSignal` tells React components to re-render.
let current: Settings = { ...DEFAULTS };
// Display name; replaced by the name in plugin.json once the backend answers, so a rename follows.
let pluginName = "Mighty Mouse"; // replaced by the name in plugin.json once the backend answers
// Fires when the settings (or the plugin's name) change (see useSettings).
const settingsSignal = makeSignal();

// Applies a settings change immediately in the UI, then saves it through the backend.
// ---------- docks ----------
// Every dock is the same kind of thing: an entry in settings.docks with these options and its own buttons
// (the first dock is no different; any dock can be removed). One component draws any dock and one settings
// block edits any dock. DOCK_KEYS / DOCK_DEFAULTS / MAIN_DOCK are mirrored in main.py.
type DockCfg = ScrollCfg & { // [features] ScrollCfg: Dock Scrolling's options
  id: string; // stable, unique among the docks (React keys, breathing / peeking, remembered panel state)
  dockEnabled: boolean; // "Show this Dock"
  customButtons: CustomButton[]; // the dock's buttons (key presses or Steam shortcuts), in order
  dockShade: "dark" | "light"; // "Button Tint" (the same with or without the backdrop)
  // "Button Opacity" (20j): % opacity of the button shapes, 0 = see-through until hovered, 100 = solid; hovering
  // always makes a shape stronger. Replaced "Button Shape Only on Hover" (dockGhost) and "Button Tint Intensity"
  // (dockIntensity), see opacityFromOld.
  buttonOpacity: number;
  dockMode: "always" | "hover";
  dockAnchor: Anchor;
  dockX: number;
  dockY: number;
  rollDir: RollDir;
  rollDelay: number; // ms before the dock rolls back up
  zoneW: number; // hover zone size
  zoneH: number;
  showZone: boolean; // outline the hover zone (for positioning)
  dockName: string; // the user's name for this dock ("" = "Dock N", N = its place in the list)
  dockVertical: boolean; // buttons in a column instead of a row
  dockAlign: DockAlign; // column only: buttons lined up on the left, centre or right
  dockScale: number; // size of this dock's buttons in % (100 = normal)
  dockGap: number; // "Button Gaps": extra space between this dock's buttons in px (0 = the normal gap)
  dockBackdrop: boolean; // "Dock Backdrop": a capsule behind the buttons (rolled out or always visible)
  backdropShade: "dark" | "light"; // "Backdrop Tint"
  backdropTransparency: number; // in % (0 = solid); the panel shows it flipped, as "Backdrop Opacity" (100 - this)
  dockUniform: boolean; // "All Buttons Uniform Width" (vertical column): every button as wide as the widest
  dockStroke: boolean; // "Apply a Stroke Around Button": an outline round each button, in the icons' colour
  // roll-out only (20j): a visible button ("tab") on the hover spot, shaped by the spot's width and height
  tabShow: boolean; // "Visible Rollout Button"
  tabIcon: "arrow" | "dock" | "none" | "name"; // the roll-out direction's arrow, the dock's name, blank, custom text
  tabName: string; // the custom text (tabIcon "name")
  tabShade: "dark" | "light"; // "Rollout Button Tint" (its own, apart from the dock's buttons and backdrop)
  tabOpacity: number; // "Rollout Button Opacity" in % (as Button Opacity)
  rollClick: boolean; // "Roll Out Requires Click" (only with a visible tab): hovering the tab does not roll out
};
const MAX_DOCKS = 4;
const MAX_CUSTOM_BUTTONS = 20;
const maxButtons = (d: DockCfg) => (isScrolling(d) ? MAX_SCROLL_BUTTONS : MAX_CUSTOM_BUTTONS); // [features]
// The options of dock number `index` (0 = the first in the list), or null if there is no such dock.
function dockCfg(s: Settings, index: number): DockCfg | null {
  const d = s.docks[index] as DockCfg & { dockGhost?: boolean; dockIntensity?: number };
  if (!d) return null;
  // a dock saved before a newer option existed gets that option's default (main.py does the same on loading)
  const c = { ...DOCK_DEFAULTS, ...d } as DockCfg;
  if (d.buttonOpacity === undefined && (d.dockGhost !== undefined || d.dockIntensity !== undefined)) c.buttonOpacity = opacityFromOld(d);
  return c;
}
// Button Opacity for a dock described the pre-20j way (as main.py's _opacity_from_old): see-through until hovered
// = 0, else about the old look (dark shape: black at 0.8 x intensity; light: white at 0.32 x intensity, now a grey
// that is solid at 100).
function opacityFromOld(d: { dockGhost?: boolean; dockIntensity?: number; dockShade?: string }): number {
  if (d.dockGhost !== false) return 0;
  const k = typeof d.dockIntensity === "number" ? d.dockIntensity : 50;
  return Math.max(0, Math.min(100, Math.round(k * (d.dockShade === "dark" ? 0.8 : 0.68))));
}
// The name shown for a dock: the user's, else "Dock N" (its place in the list). Dock names are at most 17
// characters, so they fit the panel's bars and "Collapse ... Section" buttons.
const DOCK_NAME_MAX = 17;
const dockLabel = (c: DockCfg | null, index: number) =>
  (c?.dockName ?? "").trim().slice(0, DOCK_NAME_MAX).trim() || `Dock ${index + 1}`;
// Changes options of one dock.
function updateDock(index: number, patch: Partial<DockCfg>) {
  update({ docks: current.docks.map((d, i) => (i === index ? { ...d, ...patch } : d)) });
}
// The first free Distance from Top/Bottom Edge from `y` on, in steps of 40, where no dock already sits exactly
// at (corner, x, y). Used for new docks and copies alike.
function freeDockY(corner: Anchor, x: number, y: number): number {
  while (y < 200 && current.docks.some((d) => d.dockAnchor === corner && d.dockX === x && d.dockY === y)) y += NEW_DOCK_STEP;
  return Math.min(y, 200);
}
// Where a dock added to `corner` starts: that corner's defaults, 40 further while the spot is taken.
function newDockPos(corner: Anchor): { dockX: number; dockY: number } {
  const dockX = SIDE_EDGE_DEFAULT[corner];
  return { dockX, dockY: freeDockY(corner, dockX, TOP_BOTTOM_DEFAULT[corner]) };
}
const newId = () => Math.random().toString(36).slice(2, 10);
// A new, empty dock in `corner` (it shows once it has a button).
function newDock(corner: Anchor): DockCfg {
  const d: DockCfg = { ...DOCK_DEFAULTS, id: newId().slice(0, 6), dockAnchor: corner, ...newDockPos(corner) };
  // a roll-out dock rolls toward the screen from its corner (as when switching a dock to roll-out)
  if (d.dockMode === "hover") d.rollDir = corner.startsWith("top") ? "down" : "up";
  return d;
}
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
    customButtons: src.customButtons.map((b) => ({ ...b, id: newId() })).slice(0, maxButtons(src)),
  };
  openNewDock(d.id);
  update({ docks: [...current.docks, d] });
}

// A new dock's section opens, and (one dock section open at a time) every other dock section shuts.
function openNewDock(id: string) {
  collapseAll((k) => current.docks.some((x) => k === `dock-${x.id}`));
  openGroups.add(`dock-${id}`);
}

// Ready-made docks offered by "Add another Dock". The template's name becomes the dock's name; its
// buttons are ordinary custom buttons that can be moved, changed or removed like any other.
// A button is a shortcut id (see SHORTCUTS) or a list of keys (see PRESETS).
// look: other dock settings the template sets (anything not given keeps the new-dock defaults).
type DockTemplate = { title: string; name: string; note: string; buttons: (string | string[])[]; look?: Partial<DockCfg> };
// "Default Dock" is the dock a fresh install starts with, taken from MAIN_DOCK itself, so any later change to
// the first-launch dock (its look or its buttons) changes this template too. Only its place comes from the
// Location step, as for every template.
const DEFAULT_DOCK_TEMPLATE: DockTemplate = (() => {
  const { id: _id, dockName, dockAnchor: _a, dockX: _x, dockY: _y, customButtons, ...look } = MAIN_DOCK;
  return {
    title: "Default Dock",
    name: dockName,
    note: "The dock Mighty Mouse starts with",
    buttons: customButtons.map((b) => b.action ?? b.keys),
    look,
  };
})();
const DOCK_TEMPLATES: DockTemplate[] = [
  { title: "Custom (Make your Own)", name: "", note: "Starts empty", buttons: [] },
  DEFAULT_DOCK_TEMPLATE,
  {
    title: "Media Control", name: "Media Control", note: "Previous Track, Play / Pause, Next Track",
    buttons: [["PREVIOUSSONG"], ["PLAYPAUSE"], ["NEXTSONG"]],
  },
  {
    title: "Audio Settings", name: "Audio Settings", note: "Mute, Volume Down, Volume Up, Cycle Audio Source",
    buttons: [["MUTE"], ["VOLUMEDOWN"], ["VOLUMEUP"], "audio-out"],
  },
  {
    title: "Steam Menu Shortcuts", name: "Steam Menu",
    note: "Home, Library, Store, Media, Downloads, Friends & Chat, Settings, Power",
    buttons: ["home", "library", "store", "media", "downloads", "chat", "settings", "power"],
  },
  {
    title: "Quick Access Menu Shortcuts", name: "QAM",
    note: "Notifications, Friends & Chat, Quick Settings, Performance, Soundtracks, Help, Decky, Mighty Mouse",
    buttons: ["q-notif", "chat", "q-settings", "q-perf", "q-music", "q-help", "q-decky", "q-mm"],
  },
  {
    title: "Accessibility", name: "Accessibility",
    note: "Screen Reader, On-Screen Keyboard, Magnifier, Steam Menu, Quick Access, Back",
    buttons: ["screenreader", "osk", "magnifier", "steammenu", "qam", "back"],
  },
];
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

function update(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  settingsSignal.notify();
  setSettings(patch).catch(() => {});
}

// React hook: returns the current settings and re-renders the component when they change.
function useSettings(): Settings {
  useSignal(settingsSignal); // the version: the plugin's name changing draws again too
  return current;
}

// ---------- key names (Linux key names used by the backend) ----------

// Modifier keys: a modifier pressed alone is accepted only when released (see useKeyListen).
const MODS = new Set(["LEFTCTRL", "RIGHTCTRL", "LEFTALT", "RIGHTALT", "LEFTSHIFT", "RIGHTSHIFT", "LEFTMETA"]);

// Browser KeyboardEvent.code -> Linux key name understood by the backend's KEYMAP.
const CODE_TO_KEY: Record<string, string> = {
  Escape: "ESC", Tab: "TAB", Enter: "ENTER", NumpadEnter: "ENTER", Space: "SPACE",
  Backspace: "BACKSPACE", Delete: "DELETE", Insert: "INSERT", Home: "HOME", End: "END",
  PageUp: "PAGEUP", PageDown: "PAGEDOWN", ArrowUp: "UP", ArrowDown: "DOWN",
  ArrowLeft: "LEFT", ArrowRight: "RIGHT", CapsLock: "CAPSLOCK", PrintScreen: "SYSRQ",
  ShiftLeft: "LEFTSHIFT", ShiftRight: "RIGHTSHIFT", ControlLeft: "LEFTCTRL",
  ControlRight: "RIGHTCTRL", AltLeft: "LEFTALT", AltRight: "RIGHTALT",
  MetaLeft: "LEFTMETA", MetaRight: "LEFTMETA", Minus: "MINUS", Equal: "EQUAL",
  BracketLeft: "LEFTBRACE", BracketRight: "RIGHTBRACE", Semicolon: "SEMICOLON",
  Quote: "APOSTROPHE", Backquote: "GRAVE", Backslash: "BACKSLASH", Comma: "COMMA",
  Period: "DOT", Slash: "SLASH", AudioVolumeUp: "VOLUMEUP", VolumeUp: "VOLUMEUP",
  AudioVolumeDown: "VOLUMEDOWN", VolumeDown: "VOLUMEDOWN", AudioVolumeMute: "MUTE",
  VolumeMute: "MUTE", MediaPlayPause: "PLAYPAUSE", MediaTrackNext: "NEXTSONG",
  MediaTrackPrevious: "PREVIOUSSONG",
};

// Converts a browser key code into the backend's key name (null = unsupported key).
function codeToKey(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-2])$/.test(code)) return code;
  return CODE_TO_KEY[code] ?? null;
}

// Short readable names for key names, used on buttons (e.g. LEFTCTRL -> Ctrl).
const KEY_LABEL: Record<string, string> = {
  LEFTCTRL: "Ctrl", RIGHTCTRL: "Ctrl", LEFTALT: "Alt", RIGHTALT: "Alt",
  LEFTSHIFT: "Shift", RIGHTSHIFT: "Shift", LEFTMETA: "Super", TAB: "Tab", ESC: "Esc",
  ENTER: "Enter", SPACE: "Space", BACKSPACE: "Bksp", DELETE: "Del", INSERT: "Ins",
  PAGEUP: "PgUp", PAGEDOWN: "PgDn", SYSRQ: "PrtSc", VOLUMEUP: "Vol+", VOLUMEDOWN: "Vol-",
  MUTE: "Mute", PLAYPAUSE: "Play", NEXTSONG: "Next", PREVIOUSSONG: "Prev",
  BRIGHTNESSUP: "Bri+", BRIGHTNESSDOWN: "Bri-", UP: "Up", DOWN: "Down", LEFT: "Left", RIGHT: "Right",
};

// Readable text for a key combo, e.g. [LEFTALT, F4] -> "Alt+F4".
function comboLabel(keys: string[]): string {
  return keys.map((k) => KEY_LABEL[k] ?? k).join("+");
}

// Ready-made key actions offered for custom dock buttons.
// System and media keys offered in a custom button's Action list (ordinary keyboard keys are set
// with "Custom Keys (Listen)" instead).
const PRESETS: { id: string; label: string; keys: string[] }[] = [
  { id: "vol_up", label: "Volume Up", keys: ["VOLUMEUP"] },
  { id: "vol_down", label: "Volume Down", keys: ["VOLUMEDOWN"] },
  { id: "mute", label: "Mute", keys: ["MUTE"] },
  { id: "play", label: "Play / Pause", keys: ["PLAYPAUSE"] },
  { id: "next", label: "Next Track", keys: ["NEXTSONG"] },
  { id: "prev", label: "Previous Track", keys: ["PREVIOUSSONG"] },
  { id: "bri_up", label: "Brightness Up", keys: ["BRIGHTNESSUP"] },
  { id: "bri_down", label: "Brightness Down", keys: ["BRIGHTNESSDOWN"] },
];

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

// ---------- Steam helpers (best effort: these use Steam's private UI objects) ----------

// Steam's internal id of the Quick Access side menu.
// Build label, written to the log at start-up and shown under Help, so a log always says which
// version produced it. Change it (with BUILD in main.py) for every release.
const BUILD = "2026-12-23-x4";

const QAM_SIDE_MENU = 2; // SideMenu.QuickAccess
// "Distance to Side Edge" at which a left-corner dock clears Steam's open left-hand menu (measured on a
// Legion Go: 220 clears it, 240 leaves the whole first button clickable).
const STEAM_MENU_CLEARANCE = 240;

// Prefer the same call the physical QAM button makes (re-opens at the last tab);
// fall back to the plain "open Quick Access" call, which starts at the QAM home.
function openQam() {
  const nav = Navigation as unknown as Record<string, unknown>;
  try {
    const f = nav.OpenSideMenu;
    if (typeof f === "function") {
      (f as (menu: number) => void)(QAM_SIDE_MENU);
      return;
    }
  } catch (e) {
    console.warn("[MightyMouse] OpenSideMenu failed", e);
  }
  Navigation.OpenQuickAccessMenu();
}

// Is the Quick Access Menu open right now? Steam offers no documented way to ask, so two probes:
//  1. Steam's menu store, if it exposes which side menu is open (value 2 = Quick Access);
//  2. the panel itself: an element whose class mentions "QuickAccessMenu" that is really on screen
//     (when closed it is either removed or parked off the right edge).
// Which probe answered is logged with each click ("qam toggle ...") so a wrong guess can be fixed.
function qamOpen(): { open: boolean; via: string } {
  try {
    const ms = (Router as unknown as {
      WindowStore?: { GamepadUIMainWindowInstance?: { MenuStore?: Rec } };
    }).WindowStore?.GamepadUIMainWindowInstance?.MenuStore;
    if (ms) {
      for (const k of ["m_eOpenSideMenu", "m_eOpenMenu", "OpenSideMenu", "eOpenSideMenu"]) {
        const v = ms[k];
        if (typeof v === "number") return { open: v === QAM_SIDE_MENU, via: `store.${k}=${v}` };
      }
    }
  } catch {
    /* fall through to the page probe */
  }
  try {
    const win = (Router as unknown as {
      WindowStore?: { GamepadUIMainWindowInstance?: { BrowserWindow?: Window } };
    }).WindowStore?.GamepadUIMainWindowInstance?.BrowserWindow;
    const doc = win?.document;
    if (doc && win) {
      for (const el of Array.from(doc.querySelectorAll<HTMLElement>('[class*="uickAccessMenu"]'))) {
        const r = el.getBoundingClientRect();
        const cs = win.getComputedStyle(el);
        if (r.width > 150 && r.left < win.innerWidth - 80 && r.right > win.innerWidth * 0.5 && cs.visibility !== "hidden" && parseFloat(cs.opacity) > 0.1) {
          return { open: true, via: "page" };
        }
      }
      return { open: false, via: "page" };
    }
  } catch {
    /* unknown */
  }
  return { open: false, via: "unknown" };
}

// Which of Steam's side menus is open according to Steam's menu store: 0 none, 1 the left-hand
// Steam menu, 2 Quick Access (QAM_SIDE_MENU). null if Steam does not tell.
function openSideMenu(): number | null {
  try {
    const ms = (Router as unknown as {
      WindowStore?: { GamepadUIMainWindowInstance?: { MenuStore?: Rec } };
    }).WindowStore?.GamepadUIMainWindowInstance?.MenuStore;
    const v = ms?.m_eOpenSideMenu;
    return typeof v === "number" ? v : null;
  } catch {
    return null;
  }
}

// Clock / dock button: closes the Quick Access Menu if it is open (like pressing the QAM button
// again on a controller), otherwise opens it.
function toggleQam(doc?: Document | null) {
  const st = qamOpen();
  logDebug(`qam toggle open=${st.open} via=${st.via}`).catch(() => {});
  armScrollGuard(doc ?? mainDocument(), st.open);
  if (!st.open) {
    openQam();
    return;
  }
  const nav = Navigation as unknown as Rec;
  if (callIf(nav, "CloseSideMenus")) return;
  try {
    const ms = (Router as unknown as {
      WindowStore?: { GamepadUIMainWindowInstance?: { MenuStore?: Rec } };
    }).WindowStore?.GamepadUIMainWindowInstance?.MenuStore;
    if (ms && callIf(ms, "CloseSideMenus")) return;
  } catch {
    /* ignore */
  }
  // last resort: the same call that opened it, which toggles on some Steam versions
  openQam();
}

// ---------- keeping the page where it was while the Quick Access Menu opens and closes ----------
// Opening or closing the menu with a controller (or Ctrl+2) goes through Steam's focus handling: the
// selected tile is remembered and put back, so the page stays where it was. A mouse click leaves
// nothing selected, so on close Steam falls back to the first item and slowly scrolls the page to the
// top. Two measures, both only around a QAM open/close made by our own buttons:
//  1. if nothing is selected when our button opens the menu, a visible item in the middle of the page
//     is selected first (without scrolling), so Steam has something to return to;
//  2. as a backup, the page's scroll positions are noted, and if a noted scroller is thrown back
//     toward the top (the page may even be rebuilt meanwhile) it is put back.
// What happens is written to the log ("scroll-guard ...") so it can be tuned.
const scrollGuard = {
  snap: [] as { el: HTMLElement; top: number; key: string }[],
  openPhase: false, // our button opened the menu and it is not known to be closed yet
  closeUntil: 0, // after the menu closed: jumps are undone until this time
  timer: 0, // watches for the menu closing
  fix: 0, // repeated undo during the closing window
  bound: null as Document | null,
  logged: 0,
};
// How long after the menu closes a jump toward the top is undone. The jump comes at once; the
// window is kept short, and any wheel / key / click of the user's own ends it early, so a real
// scroll to the top by the user is never undone.
const GUARD_MS = 1500;
function endGuardOnInput(e: Event) {
  const t = e.target as Element | null;
  if (t && typeof t.closest === "function" && t.closest("[data-ma-root]")) return; // our own buttons
  if (Date.now() < scrollGuard.closeUntil) {
    scrollGuard.closeUntil = 0;
    scrollGuard.bound?.defaultView?.clearInterval(scrollGuard.fix);
    if (!scrollGuard.openPhase) endFreeze();
  }
}
// at most 60 guard lines per session
function logGuard(msg: string) {
  if (scrollGuard.logged++ < 60) logDebug(`scroll-guard ${msg}`).catch(() => {});
}

// Short description of an element for the log.
function elDesc(el: Element | null): string {
  if (!el) return "none";
  const c = String((el as HTMLElement).className || "").trim().split(/\s+/).slice(0, 2).join(".");
  return `${el.tagName.toLowerCase()}${c ? "." + c : ""}`;
}

// Steam's main window document, or null if Steam's window store cannot be reached.
function mainDocument(): Document | null {
  try {
    return (
      (Router as unknown as {
        WindowStore?: { GamepadUIMainWindowInstance?: { BrowserWindow?: Window } };
      }).WindowStore?.GamepadUIMainWindowInstance?.BrowserWindow?.document ?? null
    );
  } catch {
    return null;
  }
}

// Every scrolled-down vertical scroller of the page right now (a few at most).
function snapScroll(doc: Document): { el: HTMLElement; top: number; key: string }[] {
  const out: { el: HTMLElement; top: number; key: string }[] = [];
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>("*"))) {
    if (el.scrollTop > 40 && el.clientHeight > 100) {
      const cls = String(el.className || "").trim().split(/\s+/).filter(Boolean);
      out.push({ el, top: el.scrollTop, key: cls.length ? `${el.tagName.toLowerCase()}.${cls.map((c) => c.replace(/([^\w-])/g, "\\$1")).join(".")}` : "" });
      if (out.length >= 12) break;
    }
  }
  return out;
}

// The scroller a noted entry stands for: the same element, or (if the page was rebuilt) the first
// element now matching its tag and classes.
function liveScroller(doc: Document, s: { el: HTMLElement; key: string }): HTMLElement | null {
  if (s.el.isConnected) return s.el;
  if (!s.key) return null;
  try {
    for (const el of Array.from(doc.querySelectorAll<HTMLElement>(s.key))) {
      if (el.clientHeight > 100) return el;
    }
  } catch {
    /* odd class name */
  }
  return null;
}

// Puts back every noted scroller that was thrown toward the top. `strict` = only a jump all the way up.
function undoJumps(doc: Document, strict: boolean) {
  for (const s of scrollGuard.snap) {
    const el = liveScroller(doc, s);
    if (!el) continue;
    const jumped = strict ? el.scrollTop < 5 && s.top > 120 : s.top - el.scrollTop > 150;
    if (!jumped) continue;
    logGuard(`restore (freeze missed it) ${elDesc(el)} ${Math.round(el.scrollTop)} -> ${Math.round(s.top)}${el === s.el ? "" : " (page was rebuilt)"}`);
    el.scrollTo({ top: s.top, behavior: "instant" as ScrollBehavior });
  }
}

// Capturing scroll listener: reacts at once to a throw-to-the-top while the guard is active.
function onGuardScroll(e: Event) {
  const g = scrollGuard;
  // The jump comes the instant the menu closes, before the 250 ms watcher would notice. So the
  // first scroll event after a close switches to the closing window right here.
  if (g.openPhase && !qamOpen().open) {
    g.openPhase = false;
    g.closeUntil = Date.now() + GUARD_MS;
    freeze.until = Math.min(freeze.until, g.closeUntil);
    g.bound?.defaultView?.clearInterval(g.timer);
    logGuard("menu closed (seen at the jump)");
  }
  const closing = Date.now() < g.closeUntil;
  if (!closing && !g.openPhase) return;
  const doc = g.bound;
  if (!doc) return;
  if (closing && g.logged < 20 && e.target instanceof HTMLElement && !g.snap.some((x) => x.el === e.target)) {
    logGuard(`scroll on a scroller that was not noted: ${elDesc(e.target)} top=${Math.round(e.target.scrollTop)}`);
  }
  undoJumps(doc, !closing);
}

// ---- freezing scroll positions (stops Steam's jump before it happens) ----
// While a freeze is on, the chosen scrollers cannot be moved by anything but the user's own input:
//  - Steam's "bring the selected item into view" (scrollIntoView, or focus() without preventScroll)
//    is skipped for items inside a frozen scroller;
//  - the scroller's own scrollTo / scrollBy / scroll calls lose the frozen direction, and (for up/down)
//    direct writes to scrollTop are ignored.
// Nothing is changed outside a freeze: the hooks pass everything straight through. They are removed
// again when the plugin unloads.
const freeze = {
  until: 0,
  els: new Map<HTMLElement, "x" | "y">(),
  hooked: [] as { win: Window; siv: (this: Element, ...a: unknown[]) => void; focus: (this: HTMLElement, o?: FocusOptions) => void }[],
  timer: 0,
};
function freezeActive() {
  return Date.now() < freeze.until && freeze.els.size > 0;
}
// Is the element inside (or itself) a frozen scroller?
function insideFrozen(el: Element): boolean {
  for (const f of freeze.els.keys()) if (f.contains(el)) return true;
  return false;
}
// Installs the scrollIntoView / focus hooks in a Steam window (once).
function hookWindow(win: Window) {
  if (freeze.hooked.some((h) => h.win === win)) return;
  const W = win as unknown as { Element: typeof Element; HTMLElement: typeof HTMLElement };
  const siv = W.Element.prototype.scrollIntoView as (this: Element, ...a: unknown[]) => void;
  const focus = W.HTMLElement.prototype.focus as (this: HTMLElement, o?: FocusOptions) => void;
  W.Element.prototype.scrollIntoView = function (this: Element, ...a: unknown[]) {
    if (freezeActive() && insideFrozen(this)) return;
    return siv.apply(this, a);
  } as typeof Element.prototype.scrollIntoView;
  W.HTMLElement.prototype.focus = function (this: HTMLElement, o?: FocusOptions) {
    if (freezeActive() && insideFrozen(this)) return focus.call(this, { ...(o || {}), preventScroll: true });
    return focus.call(this, o);
  };
  freeze.hooked.push({ win, siv, focus });
}
// Removes the hooks (plugin unload).
function unhookAll() {
  for (const h of freeze.hooked) {
    try {
      const W = h.win as unknown as { Element: typeof Element; HTMLElement: typeof HTMLElement };
      W.Element.prototype.scrollIntoView = h.siv as typeof Element.prototype.scrollIntoView;
      W.HTMLElement.prototype.focus = h.focus;
    } catch {
      /* window gone */
    }
  }
  freeze.hooked = [];
  unfreezeAll();
}
// Freezes one scroller in one direction.
function freezeEl(el: HTMLElement, axis: "x" | "y") {
  const win = el.ownerDocument.defaultView;
  if (!win) return;
  hookWindow(win);
  if (freeze.els.has(el)) {
    if (freeze.els.get(el) !== axis) freeze.els.set(el, "y"); // both asked: y wins (we never move x by these calls)
    return;
  }
  freeze.els.set(el, axis);
  const P = (win as unknown as { Element: typeof Element }).Element.prototype;
  const st = Object.getOwnPropertyDescriptor(P, "scrollTop");
  const active = () => freezeActive() && freeze.els.has(el);
  const ax = () => freeze.els.get(el);
  // keep only the direction that is not frozen
  const filter = (a: unknown[], rel: boolean): ScrollToOptions | null => {
    let o: ScrollToOptions;
    if (typeof a[0] === "object" && a[0]) o = { ...(a[0] as ScrollToOptions) };
    else o = { left: a[0] as number, top: a[1] as number };
    if (ax() === "y") delete o.top;
    else delete o.left;
    if (o.left === undefined && o.top === undefined) return null;
    void rel;
    return o;
  };
  const wrap = (name: "scrollTo" | "scroll" | "scrollBy") => {
    const orig = P[name] as (this: Element, o?: ScrollToOptions) => void;
    (el as unknown as Record<string, unknown>)[name] = (...a: unknown[]) => {
      if (!active()) return orig.apply(el, a as [ScrollToOptions]);
      const o = filter(a, name === "scrollBy");
      if (o) orig.call(el, o);
    };
  };
  wrap("scrollTo");
  wrap("scroll");
  wrap("scrollBy");
  if (axis === "y" && st?.get && st.set) {
    Object.defineProperty(el, "scrollTop", {
      configurable: true,
      get: () => st.get!.call(el),
      set: (v: number) => {
        if (!active() || ax() !== "y") st.set!.call(el, v);
      },
    });
  }
}
// Lifts every freeze: the element-level overrides are removed so the elements are untouched again.
function unfreezeAll() {
  for (const el of freeze.els.keys()) {
    const r = el as unknown as Record<string, unknown>;
    delete r.scrollTo;
    delete r.scroll;
    delete r.scrollBy;
    delete r.scrollTop;
  }
  freeze.els.clear();
  freeze.until = 0;
}
// Freezes the given scrollers for `ms` (extending a running freeze), then lifts it.
function freezeFor(win: Window, items: [HTMLElement, "x" | "y"][], ms: number) {
  for (const [el, axis] of items) freezeEl(el, axis);
  freeze.until = Math.max(freeze.until, Date.now() + ms);
  win.clearTimeout(freeze.timer);
  freeze.timer = win.setTimeout(function check() {
    if (Date.now() >= freeze.until) unfreezeAll();
    else freeze.timer = win.setTimeout(check, freeze.until - Date.now() + 5);
  }, ms + 5);
}
// Ends any freeze now (the user's own wheel / key / click).
function endFreeze() {
  if (freeze.els.size) unfreezeAll();
}
// The scrollers that move a given element up/down: its scrollable ancestors and the page itself.
function verticalScrollersOf(el: HTMLElement): HTMLElement[] {
  const win = el.ownerDocument.defaultView;
  const out: HTMLElement[] = [];
  if (!win) return out;
  for (let p = el.parentElement; p && p !== el.ownerDocument.body; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight + 20) {
      const oy = win.getComputedStyle(p).overflowY;
      if (oy === "auto" || oy === "scroll" || oy === "overlay") out.push(p);
    }
  }
  const se = el.ownerDocument.scrollingElement as HTMLElement | null;
  if (se && !out.includes(se)) out.push(se);
  return out;
}

// Called when our button (clock, dock, chord) opens or closes the menu: `closing` = it was open.
function armScrollGuard(doc: Document | null, closing: boolean) {
  const win = doc?.defaultView;
  if (!doc || !win) return;
  const g = scrollGuard;
  try {
    if (g.bound !== doc) {
      doc.addEventListener("scroll", onGuardScroll, true);
      for (const t of ["wheel", "keydown", "mousedown"]) doc.addEventListener(t, endGuardOnInput, { capture: true, passive: true });
      g.bound = doc;
    }
    win.clearInterval(g.timer);
    win.clearInterval(g.fix);
    const startFix = () => {
      // The page may be scrolled back slowly, or rebuilt, a good while after the close: keep checking.
      const until = g.closeUntil;
      let ticks = 0;
      g.fix = win.setInterval(() => {
        if (Date.now() > until || ++ticks > 20) win.clearInterval(g.fix);
        else undoJumps(doc, false);
      }, 120);
    };
    if (closing) {
      if (!g.openPhase) g.snap = snapScroll(doc); // it was opened some other way: note the page now
      freezeFor(win, g.snap.map((x) => [x.el, "y"] as [HTMLElement, "x" | "y"]), 0);
      freeze.until = Date.now() + GUARD_MS; // (replaces the long freeze set when it opened)
      logGuard(`close by button: froze ${g.snap.length} scroller(s) ${g.snap.map((x) => `${elDesc(x.el)}@${Math.round(x.top)}`).join(" ")}`);
      g.openPhase = false;
      g.closeUntil = Date.now() + GUARD_MS;
      startFix();
      return;
    }
    g.snap = snapScroll(doc);
    g.openPhase = true;
    g.closeUntil = 0;
    // While the menu is open, and a moment after it closes, the page cannot be moved by Steam: when it
    // goes back to the remembered game it selects it without scrolling to it.
    freezeFor(win, g.snap.map((x) => [x.el, "y"] as [HTMLElement, "x" | "y"]), 600000);
    logGuard(`open by button: froze ${g.snap.length} scroller(s) ${g.snap.map((x) => `${elDesc(x.el)}@${Math.round(x.top)}`).join(" ")}`);
    // watch for the menu closing by any means (controller, Ctrl+2, Escape): then keep guarding a while
    const started = Date.now();
    let seenOpen = false;
    g.timer = win.setInterval(() => {
      const open = qamOpen().open;
      if (open) seenOpen = true;
      if ((!open && seenOpen) || (!seenOpen && Date.now() - started > 2000) || Date.now() - started > 600000) {
        win.clearInterval(g.timer);
        g.openPhase = false;
        g.closeUntil = Date.now() + GUARD_MS;
        freeze.until = Math.min(freeze.until, g.closeUntil);
        logGuard("menu closed");
        startFix();
      }
    }, 250);
  } catch (e) {
    logGuard(`error ${String(e)}`); // the guard is a nicety: never let it break opening the menu
  }
}

// ---------- Steam on-screen keyboard (opening it) ----------
// Neither a steam:// link nor a virtual controller's Steam+X made the keyboard appear, so this asks
// Steam's own UI for it, trying several routes in turn and stopping as soon as Steam reports the
// keyboard is showing. What it finds and tries is written to the plugin log so it can be refined.

// Writes a line to the plugin's log file via the backend. Used sparingly for diagnosing behaviour that
// can only be observed on the real device (keyboard attempts, hidden overlay, blocked dock).
const logDebug = callable<[msg: string], boolean>("log_debug");
const saveLog = callable<[], string>("save_log");

// Shorthand for 'an object with unknown contents' (Steam's internals are untyped).
type Rec = Record<string, unknown>;

// Calls obj[name](...args) if it is a function; never throws. Returns whether it was called.
function callIf(obj: unknown, name: string, ...args: unknown[]): boolean {
  try {
    const f = (obj as Rec | null)?.[name];
    if (typeof f === "function") {
      (f as (...a: unknown[]) => unknown).apply(obj, args);
      return true;
    }
  } catch (e) {
    console.warn("[MightyMouse]", name, "failed", e);
  }
  return false;
}

// Steam's keyboard manager object, wherever this Steam build keeps it
// Steam's "keyboard is showing" value. On current Steam (seen in a real log) it is not a plain
// true/false but a small observable object holding the value, so the value is unwrapped here.
// Returns null when it cannot be read; the object's shape is logged once ("osk flag shape").
let flagShapeLogged = false;
function kbFlag(vkm: Rec | null | undefined): boolean | null {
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

function findVkm(w: Window | null): { vkm: Rec; where: string } | null {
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

// All property names of an object including inherited ones (for the diagnostic log).
function protoNames(o: Rec): string[] {
  const out = new Set<string>(Object.keys(o));
  let p = Object.getPrototypeOf(o);
  for (let i = 0; p && p !== Object.prototype && i < 4; i++) {
    Object.getOwnPropertyNames(p).forEach((n) => out.add(n));
    p = Object.getPrototypeOf(p);
  }
  return Array.from(out);
}

// React props of an element and its ancestors (Steam's text fields keep their handlers there)
function fiberProps(el: HTMLElement): Rec[] {
  const out: Rec[] = [];
  const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"));
  let f = key ? ((el as unknown as Rec)[key] as { memoizedProps?: Rec; return?: unknown } | null) : null;
  for (let i = 0; f && i < 25; i++) {
    if (f.memoizedProps) out.push(f.memoizedProps);
    f = (f.return as typeof f) ?? null;
  }
  return out;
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

function openOsk(el: HTMLElement | null, why: string) {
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
function toggleOsk(doc: Document) {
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

// Opens the Quick Access Menu on the Decky tab and tries to select this plugin.
// Opens the Quick Access Menu on Decky's tab, then this plugin's own page in it (used by the dock's
// "Mighty Mouse settings" shortcut and the button on Steam's Accessibility page).
function openPluginPanel() {
  try {
    (Navigation.OpenQuickAccessMenu as unknown as (tab: number) => void)(999); // QuickAccessTab.Decky
    window.setTimeout(() => {
      try {
        const loader = (window as unknown as {
          DeckyPluginLoader?: { deckyState?: { setActivePlugin?: (name: string) => void } };
        }).DeckyPluginLoader;
        const set = loader?.deckyState?.setActivePlugin;
        if (typeof set === "function") set.call(loader!.deckyState, pluginName); // Decky knows plugins by plugin.json's name
        else logDebug("open plugin page: Decky's plugin page could not be opened directly").catch(() => {});
      } catch (e) {
        logDebug(`open plugin page failed: ${String(e)}`).catch(() => {});
      }
    }, 350);
  } catch (e) {
    logDebug(`open plugin page: Quick Access could not be opened on Decky's tab: ${String(e)}`).catch(() => {});
    openQam();
  }
}

// ---------- scroller detection ----------
// Steam's CSS class names are hashed and themes (CSS Loader) change the layout,
// so a game row is found by behaviour: a wide element with a meaningful amount of
// content off-screen, that is not page-sized (page-sized scrollers are game pages etc.).

// A row must overflow by at least this much to count as scrollable...
const MIN_OVERFLOW_PX = 70; // rows that overflow by less than this are not "scrollable"
// ...or by this share of its own width, whichever is larger.
const MIN_OVERFLOW_FRAC = 0.08; // ...or by less than this share of their own width

// The row most recently used, preferred by the dock's scroll buttons.
let lastScroller: HTMLElement | null = null;

// Steam's in-app route. window.location doesn't always follow it, so ask Steam's router too.
function currentPath(win: Window): string {
  const parts: string[] = [];
  try {
    parts.push(win.location.pathname, win.location.hash);
  } catch {
    /* ignore */
  }
  try {
    const h = (Router as unknown as {
      WindowStore?: { GamepadUIMainWindowInstance?: { m_history?: { location?: { pathname?: string } } } };
    }).WindowStore?.GamepadUIMainWindowInstance?.m_history;
    parts.push(h?.location?.pathname ?? "");
  } catch {
    /* ignore */
  }
  return parts.join(" ");
}

// Is `hit` (the element found at a point) part of the same row, so not something covering it?
function related(el: HTMLElement, hit: Element): boolean {
  return el.contains(hit) || hit.contains(el) || !!el.parentElement?.contains(hit);
}

// A whole page (a game's landing page, say) is only a few huge panels side by side; a row of
// tiles, however large the UI is scaled, has more children than that, or smaller ones.
function looksLikePage(el: HTMLElement, W: number): boolean {
  let kids = Array.from(el.children) as HTMLElement[];
  for (let i = 0; i < 3 && kids.length === 1; i++) kids = Array.from(kids[0].children) as HTMLElement[];
  const widths: number[] = [];
  for (const k of kids) {
    const r = k.getBoundingClientRect();
    if (r.width > 20 && r.height > 20) widths.push(r.width);
  }
  return widths.length >= 1 && widths.length <= 3 && widths.every((w) => w >= W * 0.4);
}

// Caches looksLikePage() answers per element for a moment (the check reads layout).
const pageCache = new WeakMap<HTMLElement, { t: number; v: boolean }>();

// Is `el` a game row that should get arrows (or, when `loose`, be draggable)? Judged by behaviour,
// not class names (Steam's are hashed and themes change them): wide, not page-height, really overflowing
// sideways, overflow-x not 'visible', and not a page-like container (e.g. a game's landing page).
function isScroller(win: Window, el: HTMLElement, loose = false): boolean {
  const W = win.innerWidth;
  const H = win.innerHeight;
  if (loose) {
    // for dragging: any reasonably wide, sideways-scrollable area
    if (el.clientWidth <= W * 0.3 || el.clientHeight < 40 || el.clientHeight >= H * 0.9) return false;
    if (el.scrollWidth - el.clientWidth < 40) return false;
    return win.getComputedStyle(el).overflowX !== "visible";
  }
  if (el.clientWidth <= W * 0.3) return false;
  if (el.clientHeight < 50 || el.clientHeight >= H * 0.8) return false;
  const overflow = el.scrollWidth - el.clientWidth;
  if (overflow < Math.max(MIN_OVERFLOW_PX, el.clientWidth * MIN_OVERFLOW_FRAC)) return false;
  if (win.getComputedStyle(el).overflowX === "visible") return false;
  // the structure hardly changes, so remember the answer for a second
  const now = Date.now();
  const c = pageCache.get(el);
  if (c && now - c.t < 1000) return !c.v;
  const page = looksLikePage(el, W);
  pageCache.set(el, { t: now, v: page });
  return !page;
}

// For tuning: say (once per element, a limited number of times) why a scrollable area got no arrows.
const rejectLogged = new WeakSet<HTMLElement>();
// Limits the 'no-arrows' tuning log to 40 lines per session.
let rejectLogCount = 0;
// Tuning aid: logs once per element why a scrollable area got no arrows.
function logReject(win: Window, el: HTMLElement) {
  if (rejectLogged.has(el) || rejectLogCount >= 40) return;
  rejectLogged.add(el);
  rejectLogCount++;
  logDebug(
    `no-arrows ${el.tagName}.${String(el.className).slice(0, 24)} client=${el.clientWidth}x${el.clientHeight} ` +
      `view=${win.innerWidth}x${win.innerHeight} overflow=${el.scrollWidth - el.clientWidth} kids=${el.children.length} ` +
      `page=${looksLikePage(el, win.innerWidth)}`
  ).catch(() => {});
}

// What the row is doing right now (our own drag / coasting, an arrow's smooth scroll), so the
// arrows and the drag can keep hold of a row even while Steam stops hit-testing it mid-animation.
const rowActivity: { el: HTMLElement | null; until: number } = { el: null, until: 0 };
// Remember that this row is being moved by us (drag, momentum, arrow smooth-scroll) for `ms`.
// WHY: while a row animates Steam stops hit-testing it, and we must not forget it mid-slide.
function markRowActive(el: HTMLElement, ms = 2500) {
  rowActivity.el = el;
  rowActivity.until = Date.now() + ms;
}
// The remembered active row if the point is over (or just beside) it, else null. See markRowActive.
function activeRowAt(x: number, y: number): HTMLElement | null {
  const el = rowActivity.el;
  if (!el || Date.now() > rowActivity.until || !el.isConnected) return null;
  const r = el.getBoundingClientRect();
  // The sideways slack is for a mouse pushed all the way to the screen edge during a slide: the
  // row is often a few pixels short of the edge, and without the slack the arrows would be
  // dropped the moment the pointer left the row's box.
  const SLACK = 48;
  return x >= r.left - SLACK && x <= r.right + SLACK && y >= r.top && y <= r.bottom ? el : null;
}
// Stops a coasting middle-drag; replaced by the drag hook while it is mounted.
let haltMomentum: () => void = () => {}; // set by the middle-drag hook: stops a coasting row

// Is the element really on screen right now (not removed, not covered by another page)?
function isShown(doc: Document, el: HTMLElement): boolean {
  const win = doc.defaultView;
  if (!win || !el.isConnected || doc.visibilityState === "hidden") return false;
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0 || r.bottom <= 0 || r.top >= win.innerHeight) return false;
  const cx = Math.min(Math.max(r.left + r.width / 2, 0), win.innerWidth - 1);
  const cy = Math.min(Math.max(r.top + r.height / 2, 0), win.innerHeight - 1);
  const hit = doc.elementFromPoint(cx, cy);
  return !!hit && related(el, hit);
}

// The row the dock's ‹ › buttons scroll: the last used one if still visible, else the topmost visible row.
function pickScroller(doc: Document): HTMLElement | null {
  const win = doc.defaultView;
  if (!win) return null;
  if (lastScroller && isShown(doc, lastScroller)) return lastScroller;
  let best: HTMLElement | null = null;
  let bestTop = Infinity;
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>("div"))) {
    if (!isScroller(win, el)) continue;
    const r = el.getBoundingClientRect();
    if (r.height < 100 || r.top >= bestTop || !isShown(doc, el)) continue;
    best = el;
    bestTop = r.top;
  }
  return best;
}

// Holding an arrow: after HOLD_MS the row scrolls continuously at HOLD_SPEED (a share of the row's
// visible width per second), easing in over HOLD_RAMP_S and out over HOLD_STOP_S after release.
const HOLD_MS = 300;
const HOLD_SPEED = 0.85;
const HOLD_RAMP_S = 0.15;
const HOLD_STOP_S = 0.2;

// Smooth-scrolls a row by three quarters of its visible width.
function scrollEl(el: HTMLElement, dir: -1 | 1) {
  el.scrollBy({ left: dir * el.clientWidth * 0.75, behavior: "smooth" });
}

// The part of a vertical strip (at column x, from y0 to y1) where the row is really
// the topmost thing. Where the tab bar or a menu covers the row, that part is cut off,
// so arrows never poke out over elements the row has scrolled underneath.
function visibleBand(
  doc: Document,
  el: HTMLElement,
  own: HTMLElement | null,
  x: number,
  y0: number,
  y1: number,
  H: number
): [number, number] | null {
  const ok = (y: number) => {
    const yy = Math.min(Math.max(y, 0), H - 1);
    for (const hit of doc.elementsFromPoint(x, yy)) {
      if (own?.contains(hit)) continue;
      return related(el, hit);
    }
    return false;
  };
  let a = y0;
  while (a < y1 && !ok(a + 1)) a += 4;
  let b = y1;
  while (b > a && !ok(b - 1)) b -= 4;
  return b - a >= 16 ? [a, b] : null;
}

// Where the box art sits inside a game row, as offsets from the row's top edge: [top, bottom], or null
// when no pictures can be found (then the whole row box is used). A game tile is its picture plus a caption
// that appears underneath when it is hovered or selected; the row's box includes room for that caption,
// but the arrows should line up with the pictures only. Pictures are found by behaviour, not class names:
// <img>/<video>/<canvas> elements, or (when there are fewer than two of those) elements painted with a
// CSS background-image. Small badges are ignored by size. The pictures are then grouped by where they sit
// vertically, and the group with the most picture area wins: most tiles are at rest, so one hovered
// (lifted, enlarged) tile, a blurred backdrop or a row of tiny icons cannot decide the answer.
// Read only when a row is first measured or really moved.
let artNote = ""; // what the last artBand() call found, for the tuning log
// Rows whose arrows follow the box art (the main game row and rows like it, not card rows):
// the Game Row position / height settings apply to these.
const gameRows = new WeakSet<HTMLElement>();
// Does the element paint a solid (not mostly transparent) background? Computed colours come back in
// several notations (rgb(), rgba(), color(srgb ...), lab() ...); anything that is not plainly
// transparent counts, unless its alpha is given and low. A gradient or picture background counts too.
function hasSolidBackground(win: Window, el: HTMLElement): boolean {
  const cs = win.getComputedStyle(el);
  if (cs.backgroundImage && cs.backgroundImage !== "none") return true;
  const c = cs.backgroundColor;
  if (!c || c === "transparent") return false;
  const slash = c.match(/\/\s*([\d.]+)(%?)\s*\)/);
  if (slash) return parseFloat(slash[1]) / (slash[2] ? 100 : 1) >= 0.3;
  const m = c.match(/^rgba?\(([^)]*)\)/);
  if (m) {
    const parts = m[1].split(/[,\s/]+/).filter(Boolean);
    return parts.length < 4 || parseFloat(parts[3]) >= 0.3;
  }
  return true; // some other colour notation without an alpha part: opaque
}

function artBand(win: Window, row: HTMLElement): [number, number] | null {
  gameRows.delete(row); // set again below only if the arrows follow box art
  const rr = row.getBoundingClientRect();
  const W = win.innerWidth;
  const found: { top: number; bottom: number; area: number; left: number; right: number; el: Element }[] = [];
  const consider = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) return; // icons, badges
    if (r.right <= Math.max(rr.left, 0) || r.left >= Math.min(rr.right, W)) return; // scrolled out of view
    if (r.height > rr.height * 1.05) return; // a backdrop, not a tile picture
    found.push({ top: r.top, bottom: r.bottom, area: r.width * r.height, left: r.left, right: r.right, el });
  };
  let seen = 0;
  for (const el of Array.from(row.querySelectorAll("img, video, canvas"))) {
    if (++seen > 80) break;
    consider(el);
  }
  let method = "img";
  if (found.length < 2) {
    // no (usable) <img>: look for elements that paint a picture as their background
    method = "bg";
    seen = 0;
    for (const el of Array.from(row.querySelectorAll<HTMLElement>("div, span"))) {
      if (++seen > 500) break;
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 40 || r.height > rr.height * 1.05) continue;
      const bg = win.getComputedStyle(el).backgroundImage;
      if (bg && bg !== "none" && bg.includes("url(")) consider(el);
    }
  }
  if (!found.length) {
    artNote = "none";
    return null;
  }
  // group by vertical position (within 6 px), score a group by its total picture area
  const TOL = 6;
  const groups: { n: number; top: number; bottom: number; score: number }[] = [];
  for (const f of found) {
    const g = groups.find((x) => Math.abs(x.top / x.n - f.top) <= TOL && Math.abs(x.bottom / x.n - f.bottom) <= TOL);
    if (g) {
      g.n++;
      g.top += f.top;
      g.bottom += f.bottom;
      g.score += f.area;
    } else groups.push({ n: 1, top: f.top, bottom: f.bottom, score: f.area });
  }
  groups.sort((x, y) => y.score - x.score);
  const g = groups[0];
  const top = g.top / g.n;
  const bottom = g.bottom / g.n;
  artNote = `${method} found=${found.length} groups=${groups.length} used=${g.n}`;
  if (bottom - top < 40) return null;
  // A card row (news, downloads, ...) has a solid text panel under each picture, and the arrow should
  // match the whole card. The home game row has only empty room there (captions appear on hover), and
  // there the arrow matches the picture. Told apart by probing just under a few pictures for an
  // element with a solid background.
  const probeY = bottom + 10;
  if (probeY < rr.bottom - 2) {
    const doc = row.ownerDocument;
    const members = found.filter((f) => Math.abs(f.top - top) <= TOL && Math.abs(f.bottom - bottom) <= TOL);
    const step = Math.max(1, Math.floor(members.length / 5));
    let sampled = 0;
    let solid = 0;
    for (let i = 0; i < members.length && sampled < 5; i += step) {
      const m = members[i];
      const x = Math.min(Math.max((m.left + m.right) / 2, Math.max(rr.left, 0) + 2), Math.min(rr.right, W) - 2);
      sampled++;
      for (const hit of doc.elementsFromPoint(x, probeY)) {
        if (!(hit instanceof HTMLElement) || hit === row || hit.closest("[data-ma-root]")) continue;
        if (!row.contains(hit)) break; // reached the page behind the row
        if (hasSolidBackground(win, hit)) {
          solid++;
          break;
        }
      }
    }
    // The second sign of a card row: readable text sitting under (nearly) every picture. On the game
    // row only the selected / hovered tile shows its caption; the others have none, or an invisible one.
    const texts: number[] = [];
    const range = doc.createRange();
    const walker = doc.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    let visited = 0;
    for (let node = walker.nextNode(); node && visited < 400; node = walker.nextNode()) {
      visited++;
      const pe = node.parentElement;
      if (!pe || !node.nodeValue || !node.nodeValue.trim() || pe.closest("[data-ma-root]")) continue;
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.top < bottom - 4) continue;
      const cx = (r.left + r.right) / 2;
      const cy = (r.top + r.bottom) / 2;
      if (cx < 0 || cx > W || cy < 0 || cy > win.innerHeight) continue;
      const cv = (pe as HTMLElement & { checkVisibility?: (o: object) => boolean }).checkVisibility;
      if (typeof cv === "function" && !cv.call(pe, { opacityProperty: true, visibilityProperty: true })) continue;
      const hit = doc.elementFromPoint(cx, cy);
      if (!hit || !(pe.contains(hit) || hit.contains(pe))) continue; // hidden, clipped or covered
      texts.push(cx);
    }
    const withText = members.filter((m) => texts.some((x) => x >= m.left && x <= m.right)).length;
    artNote += ` panelUnder=${solid}/${sampled} textUnder=${withText}/${members.length}`;
    if ((sampled > 0 && solid * 2 >= sampled) || (members.length > 0 && withText * 5 >= members.length * 3)) {
      // Card row: from the top of the picture to the bottom of the card. The row box itself is
      // taller (a date label sits above each card), so the card's own bottom is looked up: the
      // largest box around the picture that is no wider than the picture (the card), measured on
      // a few cards and the middle value used.
      const bottoms: number[] = [];
      for (let i = 0; i < members.length && bottoms.length < 5; i += step) {
        const pr = members[i].el.getBoundingClientRect();
        // the card is the first box around the picture that reaches below it (its text panel);
        // anything further out (a column wrapper, a focus frame) may be taller than the card
        let best = 0;
        for (let el = members[i].el.parentElement; el && el !== row; el = el.parentElement) {
          const r = el.getBoundingClientRect();
          if (r.width > pr.width * 1.15 + 4) break; // reached the row / column, not the card
          if (r.bottom > pr.bottom + 10) {
            best = r.bottom;
            break;
          }
        }
        if (best) bottoms.push(best);
      }
      bottoms.sort((x, y) => x - y);
      const cardBottom = Math.min(bottoms[Math.floor(bottoms.length / 2)] ?? rr.bottom, rr.bottom);
      artNote += ` card=${Math.round(top - rr.top)},${Math.round(cardBottom - rr.top)}`;
      if (cardBottom - bottom > 10) return [top - rr.top, cardBottom - rr.top];
      return [0, rr.height]; // the card could not be measured: the whole row box
    }
  }
  gameRows.add(row);
  return [top - rr.top, bottom - rr.top];
}

// ---------- hover arrows on the game row ----------

// Row-arrow geometry and timing constants (pixels / milliseconds).
const ARROW_W = 30;
const ARROW_MIN_H = 84;
const ARROW_MAX_H = 320;
const ARROW_FIT = 1.0; // arrow height as a share of the row's visible height
const ARROW_FIXED_H = 108; // "Fixed Button Size": the height of the arrows on the achievement row
const DEADBAND = 60; // vertical wobble of the row (e.g. a hovered tile lifting) smaller than this is ignored
const END_HIDE_MS = 500; // an arrow lingers this long after the row reaches its end

// The picture band found for each row, kept while the row keeps its size. Re-entering a row that was
// scrolled sideways sometimes measured a smaller, lower band; the band that was found first (or the
// tallest one since) is kept, because the pictures of a row do not change size when it scrolls.
const artMemo = new WeakMap<HTMLElement, { w: number; h: number; art: [number, number] }>();
function rememberedArt(row: HTMLElement, rr: DOMRect, fresh: [number, number] | null): [number, number] | null {
  const m = artMemo.get(row);
  const sameSize = m && Math.abs(m.w - rr.width) < 8 && Math.abs(m.h - rr.height) < 8;
  if (fresh && (!sameSize || fresh[1] - fresh[0] > m!.art[1] - m!.art[0] + 2)) {
    artMemo.set(row, { w: rr.width, h: rr.height, art: fresh });
    return fresh;
  }
  if (sameSize) return m!.art;
  return fresh;
}

// Where a row's two arrows go: the vertical band of each (cut short where something covers the row)
// and the x of each. Used for the hovered row and, with "Arrows on All Rows Always Visible", for every
// other row on screen, so both get exactly the same arrows.
type RowBase = { top: number; bottom: number; art: [number, number] | null };
function arrowPlacement(doc: Document, win: Window, t: HTMLElement, sr: DOMRect, base: RowBase, own: HTMLElement | null) {
  const W = win.innerWidth;
  const H = win.innerHeight;
  // Height and position come from the box art (stable while tiles bounce and captions pop up
  // under them); a row without pictures uses its whole box
  const vTop = Math.max(base.art ? base.top + base.art[0] : base.top, 0);
  const vBot = Math.min(base.art ? base.top + base.art[1] : base.bottom, H);
  // Settings: "Fixed Button Size" gives every row the same arrow; the Game Row sliders move and
  // resize the arrows on rows that follow box art (the main game row).
  const game = !!base.art && gameRows.has(t);
  let h = Math.min(Math.max((vBot - vTop) * ARROW_FIT, ARROW_MIN_H), ARROW_MAX_H);
  if (current.arrowFixed) h = ARROW_FIXED_H;
  else if (game) h = Math.max(40, (h * current.gameArrowHeight) / 100);
  const c = (vTop + vBot) / 2 - (game ? current.gameArrowOffset : 0); // slider right (+) = up
  const d0 = Math.max(c - h / 2, 0);
  const d1 = Math.min(c + h / 2, H);
  const gap = current.arrowFlush ? 0 : 6;
  const edgeL = Math.max(sr.left, 0);
  const edgeR = Math.min(sr.right, W);
  // Flush setting: a row that stops a little short of the screen edge (most rows other than the
  // main game row sit inside some margin) still gets its arrow against the screen edge, as a tab.
  const snap = W * 0.25;
  const lx = current.arrowFlush && edgeL <= snap ? 0 : edgeL + gap;
  const rx = current.arrowFlush && W - edgeR <= snap ? W - ARROW_W : edgeR - gap - ARROW_W;
  // Check what covers the row a little way *inside* the row (the very edge can be padding that
  // belongs to another element), measured from the row's own edge, not from the arrow, which may
  // sit outside the row.
  const l = d1 > d0 ? visibleBand(doc, t, own, edgeL + gap + ARROW_W + 40, d0, d1, H) : null;
  const r = d1 > d0 ? visibleBand(doc, t, own, edgeR - gap - ARROW_W - 40, d0, d1, H) : null;
  return { vw: W, l, r, lx, rx };
}
// Keeps an arrow where it was when the new band differs by less than 24 px (a hovered tile
// overlapping the arrow), unless the row really moved.
function steadyBand(cand: [number, number] | null, old: [number, number] | null, fresh: boolean) {
  if (!cand || !old || fresh) return cand;
  return Math.abs(cand[0] - old[0]) < 24 && Math.abs(cand[1] - old[1]) < 24 ? old : cand;
}
// A lasting number for each row element (the React key of its arrows, so an arrow is not redrawn
// when its row changes from "shown because always visible" to "hovered" or back).
const rowIds = new WeakMap<HTMLElement, number>();
let nextRowId = 1;
function rowKey(el: HTMLElement): number {
  let k = rowIds.get(el);
  if (!k) rowIds.set(el, (k = nextRowId++));
  return k;
}

// Tuning log for the arrows' placement: one line per newly measured row, at most 30 per session.
let arrowLogCount = 0;
function logArrow(msg: string) {
  if (arrowLogCount++ < 30) logDebug(`arrow-row ${msg}`).catch(() => {});
}

// What the row arrows currently show: the vertical band and x of each arrow, and whether each is
// fading in (on) or out. Compared as JSON so React only re-renders when something really changed.
type View = {
  vw: number; // width of the Steam window
  l: [number, number] | null;
  r: [number, number] | null;
  lOn: boolean; // false = fading out (nothing left to scroll that way)
  rOn: boolean;
  lx: number;
  rx: number;
};

// One arrow: fades in when it appears, fades out when there is nothing left to scroll that
// way, and grows + turns more opaque while the mouse is on it.
const FadeArrow: FC<{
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

// The ‹ › arrows that appear at the ends of whichever game row the mouse is over.
// Flow: mouse move -> find the row under the pointer (findAt) -> adopt it -> measure() places the arrows.
// Many details exist to prevent flicker: DEADBAND (ignore a hovered tile lifting), keeping the previous
// position mid-animation, END_HIDE_MS (fade at row ends) and the grace period after clicks/drags.
// ---------- the row arrows' behaviour, in named parts (D6) ----------
// HoverArrows (below) is one long effect that follows the pointer; these two parts have their own state
// and are made once per run of it.
type ArrowRefs = {
  ref: { readonly current: HTMLDivElement | null };
  tRef: { current: HTMLElement | null };
  suppressUntil: { current: number };
  lastVScroll: { current: number };
  rowV: { current: { top: number; bottom: number; art: [number, number] | null; artAt: number } | null };
  lastView: { current: View | null };
};
// "Arrows on All Rows Always Visible": update() redraws the other rows' arrows (setExtras), handOver() keeps the
// arrows of the row the pointer leaves, state holds what is known about each row.
function createAllRows(doc: Document, win: Window, k: ArrowRefs, setExtras: (x: { el: HTMLElement; v: View }[]) => void) {
  const { ref, tRef, suppressUntil, lastVScroll, rowV, lastView } = k;
  // ---- "Arrows on All Rows Always Visible" ----
  // Every other row on screen gets the same arrows the hovered row gets (same size and position
  // rules, see arrowPlacement), kept up to date by the 300 ms timer and by scrolling. The hovered
  // row itself is still handled by measure() below, exactly as without this setting.
  type ExtraState = { top: number; bottom: number; art: [number, number] | null; artAt: number; left: number; view: View | null; checkedAt?: number };
  // D3: a row that has not moved, scrolled or been scrolled past is fully re-checked (is it covered, where its
  // arrows go) only about once a second instead of every 0.3 s; in between its arrows just stay. The price:
  // a menu sliding over such a row can take up to a second to hide its arrows.
  const RECHECK_STILL_MS = 900;
  const extraState = new Map<HTMLElement, ExtraState>();
  let rowList: HTMLElement[] = [];
  let lastRowScan = 0;
  let extrasKey = "";
  // The rows on screen that would get arrows when hovered (looked for at most once a second).
  const scanRows = (): HTMLElement[] => {
    const H = win.innerHeight;
    const found: HTMLElement[] = [];
    for (const el of Array.from(doc.querySelectorAll<HTMLElement>("div"))) {
      if (!isScroller(win, el)) continue;
      const r = el.getBoundingClientRect();
      if (r.bottom <= 0 || r.top >= H || el.closest("[data-ma-root]")) continue;
      found.push(el);
      if (found.length >= 12) break;
    }
    return found;
  };
  const updateExtras = () => {
    const now = Date.now();
    if (!current.arrowsAll || doc.visibilityState === "hidden" || now < suppressUntil.current) {
      if (!current.arrowsAll) {
        extraState.clear();
        rowList = [];
      }
      if (extrasKey) {
        extrasKey = "";
        setExtras([]);
      }
      return;
    }
    if (now - lastRowScan > 1000) {
      lastRowScan = now;
      rowList = scanRows();
    }
    const vscroll = now - lastVScroll.current < 300;
    const out: { el: HTMLElement; v: View }[] = [];
    for (const el of rowList) {
      if (el === tRef.current) continue;
      const still = extraState.get(el);
      if (still?.view && still.checkedAt && now - still.checkedAt < RECHECK_STILL_MS && !vscroll && el.isConnected) {
        const q = el.getBoundingClientRect();
        const quiet =
          Math.abs(q.top - still.top) <= DEADBAND &&
          Math.abs(q.bottom - still.bottom) <= DEADBAND &&
          Math.abs(el.scrollLeft - still.left) <= 0.5 &&
          !(rowActivity.el === el && now < rowActivity.until);
        if (quiet) {
          if (still.view.l || still.view.r) out.push({ el, v: still.view });
          continue;
        }
      }
      if (!el.isConnected || !isShown(doc, el)) {
        extraState.delete(el);
        continue;
      }
      const sr = el.getBoundingClientRect();
      const old = extraState.get(el);
      const moved = !old || Math.abs(sr.top - old.top) > DEADBAND || Math.abs(sr.bottom - old.bottom) > DEADBAND;
      // mid scroll animation Steam shuffles layers: keep the arrows where they were until it settles
      const scrolling =
        !!old && (Math.abs(el.scrollLeft - old.left) > 0.5 || (rowActivity.el === el && now < rowActivity.until));
      let st: ExtraState;
      if (!old || moved || vscroll) {
        const reread = !old || (moved && !vscroll);
        st = {
          top: sr.top,
          bottom: sr.bottom,
          art: reread || !old ? rememberedArt(el, sr, artBand(win, el)) : old.art,
          artAt: reread || !old ? now : old.artAt,
          left: el.scrollLeft,
          view: old?.view ?? null,
        };
        extraState.set(el, st);
      } else {
        st = old;
        if (!st.art && now - st.artAt > 1000 && !scrolling) {
          st.art = rememberedArt(el, sr, artBand(win, el));
          st.artAt = now;
          if (st.art) st.top = sr.top;
        }
      }
      st.left = el.scrollLeft;
      const lOn = el.scrollLeft > 4;
      const rOn = el.scrollLeft < el.scrollWidth - el.clientWidth - 4;
      let v: View;
      if (scrolling && st.view && !moved && !vscroll) v = { ...st.view, lOn, rOn };
      else {
        const g = arrowPlacement(doc, win, el, sr, st, ref.current);
        const fresh = moved || vscroll;
        v = {
          vw: g.vw,
          l: steadyBand(g.l, st.view?.l ?? null, fresh),
          r: steadyBand(g.r, st.view?.r ?? null, fresh),
          lOn,
          rOn,
          lx: g.lx,
          rx: g.rx,
        };
      }
      st.view = v;
      st.checkedAt = now;
      if (v.l || v.r) out.push({ el, v });
    }
    const key = JSON.stringify(out.map((o) => [rowKey(o.el), o.v]));
    if (key !== extrasKey) {
      extrasKey = key;
      setExtras(out);
    }
  };
  // The row the mouse leaves keeps its arrows exactly where they were (no jump, no fade).
  const handOver = (el: HTMLElement | null) => {
    if (!el || !current.arrowsAll || !rowV.current || !lastView.current) return;
    extraState.set(el, { ...rowV.current, left: el.scrollLeft, view: lastView.current });
  };
  return { update: updateExtras, handOver, state: extraState };
}
// Keyboard or controller navigation hides the arrows until the mouse moves again.
function createNavHider(doc: Document, ref: ArrowRefs["ref"], navHiddenRef: { current: boolean }, setNavHidden: (v: boolean) => void) {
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

const HoverArrows: FC<{ doc: Document }> = ({ doc }) => {
  const s = useSettings();
  const arrowsOn = s.navAll && s.arrows; // the Mouse Navigation section switch and the arrows' own
  const ref = useRef<HTMLDivElement>(null);
  const tRef = useRef<HTMLElement | null>(null);
  const ptr = useRef<{ x: number; y: number } | null>(null);
  const graceUntil = useRef(0);
  const lastKey = useRef("");
  const lastView = useRef<View | null>(null);
  const lastLeft = useRef(0);
  const lastArtKey = useRef("");
  const lastVScroll = useRef(0);
  const settle = useRef({ adoptAt: 0, left: NaN, until: 0, timer: 0 });
  const suppressUntil = useRef(0);
  const rowV = useRef<{ top: number; bottom: number; art: [number, number] | null; artAt: number } | null>(null);
  // When each arrow's direction ran out of content (null = still has content, 0 = was already at the end)
  const endSince = useRef<{ l: number | null; r: number | null }>({ l: null, r: null });
  const [view, setView] = useState<View | null>(null);
  // "Arrows on All Rows Always Visible": the arrows of every other row on screen
  const [extras, setExtras] = useState<{ el: HTMLElement; v: View }[]>([]);
  // Keyboard or controller navigation hides all arrows until the mouse really moves again, so
  // the arrows never sit over tiles that are being navigated without the mouse.
  const [navHidden, setNavHidden] = useState(false);
  const navHiddenRef = useRef(false);

  useSafeEffect(() => {
    const win = doc.defaultView;
    if (!win || !arrowsOn) {
      tRef.current = null;
      lastKey.current = "";
      setView(null);
      setExtras([]);
      return undefined;
    }
    let raf = 0;
    let raf2 = 0;

    let lastMeasureAt = 0;
    let lastFindAt = 0;

    const allRows = createAllRows(doc, win, { ref, tRef, suppressUntil, lastVScroll, rowV, lastView }, setExtras);
    const { update: updateExtras, handOver, state: extraState } = allRows;
    const { pointerActive, pointerMoved, onKeyNav, onPadNav, onFocusNav } = createNavHider(doc, ref, navHiddenRef, setNavHidden);
    const measure = () => {
      const t = tRef.current;
      if (!t) return;
      lastMeasureAt = Date.now();
      const W = win.innerWidth;
      const sr = t.getBoundingClientRect();
      const now = Date.now();
      const visible = (can: boolean, k: "l" | "r") => {
        if (can) {
          endSince.current[k] = null;
          return true;
        }
        const since = endSince.current[k];
        if (since === null) {
          endSince.current[k] = now; // just hit the end: linger briefly, then hide
          return true;
        }
        return now - since < END_HIDE_MS;
      };
      let showL = visible(t.scrollLeft > 4, "l");
      let showR = visible(t.scrollLeft < t.scrollWidth - t.clientWidth - 4, "r");
      // A page that has just opened slides into place: while a newly found row's left edge is still
      // moving, the arrows stay hidden (they would shiver sideways), and appear once it has stopped.
      const st = settle.current;
      if (now - st.adoptAt < 1500) {
        // first look at a new row: wait one short beat, so a row that is still sliding is caught
        if (Number.isNaN(st.left)) st.until = now + 80;
        else if (Math.abs(sr.left - st.left) > 1) st.until = now + 120;
        st.left = sr.left;
        if (now < st.until) {
          showL = false;
          showR = false;
          win.clearTimeout(st.timer);
          st.timer = win.setTimeout(() => measure(), 60);
        }
      }

      const commit = (v: View) => {
        lastView.current = v;
        const key = JSON.stringify(v);
        if (key !== lastKey.current) {
          lastKey.current = key;
          setView(v);
        }
      };

      // The arrows are placed from the row's own box, but that box wobbles when a tile is hovered
      // (it lifts / grows). So the position is only re-taken when the row really moved: a vertical
      // page scroll, or a jump bigger than DEADBAND.
      const vscroll = now - lastVScroll.current < 300;
      const scrolling =
        now < Math.max(graceUntil.current, rowActivity.until) || Math.abs(t.scrollLeft - lastLeft.current) > 0.5;
      lastLeft.current = t.scrollLeft;
      const prev = lastView.current;
      let base = rowV.current;
      const moved =
        !base || Math.abs(sr.top - base.top) > DEADBAND || Math.abs(sr.bottom - base.bottom) > DEADBAND;
      if (!base || vscroll || moved) {
        // the picture offsets are re-read only when the row is new or really moved; during a plain
        // page scroll the old offsets still hold (and re-reading them every frame would be costly)
        const reread = !base || (moved && !vscroll);
        base = {
          top: sr.top,
          bottom: sr.bottom,
          art: reread ? rememberedArt(t, sr, artBand(win, t)) : base?.art ?? null,
          artAt: reread ? now : base?.artAt ?? now,
        };
        rowV.current = base;
      } else if (scrolling && prev) {
        // mid scroll animation Steam shuffles layers: keep the previous position until it settles
        commit({ ...prev, lOn: showL, rOn: showR });
        return;
      }

      // Pictures that had not loaded when the row was first measured: look again, at most once a second
      if (!base.art && now - base.artAt > 1000 && !scrolling) {
        base.art = rememberedArt(t, sr, artBand(win, t));
        base.artAt = now;
        if (base.art) base.top = sr.top;
      }
      // Height and position come from the box art (stable while tiles bounce and captions pop up
      // under them); a row without pictures uses its whole box
      // When the picture band is first found, or changes, the arrow takes it at once (the smoothing
      // below must not hold on to an earlier position measured from the whole row box).
      const artKey =
        (base.art ? `${Math.round(base.art[0])},${Math.round(base.art[1])}` : "none") +
        `|${current.arrowFixed}|${current.gameArrowOffset}|${current.gameArrowHeight}`;
      const artChanged = artKey !== lastArtKey.current;
      if (artChanged) {
        lastArtKey.current = artKey;
        logArrow(
          `art=${artKey} (${artNote}) rowTop=${Math.round(sr.top)} rowH=${Math.round(sr.height)} ` +
            `rowX=${Math.round(sr.left)}..${Math.round(sr.right)} W=${W}`
        );
      }
      const g = arrowPlacement(doc, win, t, sr, base, ref.current);
      const fresh = vscroll || moved || artChanged;
      commit({
        vw: g.vw,
        l: steadyBand(g.l, prev ? prev.l : null, fresh),
        r: steadyBand(g.r, prev ? prev.r : null, fresh),
        lOn: showL,
        rOn: showR,
        lx: g.lx,
        rx: g.rx,
      });
    };
    const clear = () => {
      handOver(tRef.current);
      tRef.current = null;
      lastKey.current = "";
      lastView.current = null;
      rowV.current = null;
      lastArtKey.current = "";
      setView(null);
      updateExtras();
    };
    const adopt = (el: HTMLElement) => {
      if (Date.now() < suppressUntil.current) return; // a page is opening: stay hidden
      const same = tRef.current === el;
      if (!same) {
        handOver(tRef.current);
        lastView.current = null;
        rowV.current = null;
        lastArtKey.current = "";
        settle.current.adoptAt = Date.now();
        settle.current.left = NaN;
        settle.current.until = 0;
        // New row: an arrow for a direction that has nothing in it never appears
        endSince.current = {
          l: el.scrollLeft > 4 ? null : 0,
          r: el.scrollLeft < el.scrollWidth - el.clientWidth - 4 ? null : 0,
        };
        // A row that already shows its arrows (always visible): take them over as they are, with
        // no settling pause, so they do not blink when the mouse arrives.
        const ex = extraState.get(el);
        if (current.arrowsAll && ex?.view) {
          lastView.current = ex.view;
          rowV.current = { top: ex.top, bottom: ex.bottom, art: ex.art, artAt: ex.artAt };
          settle.current.adoptAt = 0;
        }
      }
      tRef.current = el;
      lastScroller = el;
      // measure() reads layout and probes the page several times; if this row was measured a
      // moment ago (the mouse is just wandering over the same row) there is nothing new to learn.
      if (!same || Date.now() - lastMeasureAt > 120) measure();
      if (!same) updateExtras();
    };
    // Finds the row under a point, looking *through* our own arrows.
    const findAt = (x: number, y: number): HTMLElement | null => {
      for (const hit of doc.elementsFromPoint(x, y)) {
        if (ref.current?.contains(hit)) continue;
        let el: HTMLElement | null = hit as HTMLElement;
        while (el && el !== doc.body) {
          if (isScroller(win, el)) return el;
          if (rejectLogCount < 40 && isScroller(win, el, true)) logReject(win, el);
          el = el.parentElement;
        }
        return null; // the topmost non-arrow element decides
      }
      return null;
    };

    // Is the point on one of our arrow buttons, or in the gap between an arrow and the row it belongs
    // to (a flush arrow sits at the screen edge, which can be some way outside an inset row)?
    const overArrow = (x: number, y: number) => {
      const rowR = tRef.current?.getBoundingClientRect();
      for (const b of Array.from(ref.current?.querySelectorAll("button") ?? [])) {
        const r = b.getBoundingClientRect();
        let l = r.left;
        let rt = r.right;
        if (rowR) {
          if (r.right <= rowR.left) rt = Math.max(rt, rowR.left);
          else if (r.left >= rowR.right) l = Math.min(l, rowR.right);
        }
        if (x >= l && x <= rt && y >= r.top && y <= r.bottom) return true;
      }
      return false;
    };

    const onMove = (e: MouseEvent) => {
      pointerMoved(e); // a real move (not a page scroll under a still mouse) shows hidden arrows again
      ptr.current = { x: e.clientX, y: e.clientY };
      // The pointer is on one of our own arrows: that counts as being on the row. (A flush arrow can
      // sit outside the row's box, at the screen edge; looking through it to the page behind would
      // drop the row, and the arrow would vanish just as it is clicked.)
      if (tRef.current && e.target instanceof Node && ref.current?.contains(e.target)) return;
      if (raf) return;
      raf = win.requestAnimationFrame(() => {
        raf = 0;
        const p = ptr.current;
        if (!p) return;
        if (tRef.current && overArrow(p.x, p.y)) return; // see above: our own arrow counts as the row
        // PERFORMANCE: working out which row is under the pointer is the costly part (it probes
        // the page and reads styles up the element tree). While the pointer stays inside the row
        // already adopted, that answer cannot have changed, so it is only re-checked ten times a
        // second instead of on every frame. Leaving the row triggers the full check immediately.
        const cur = tRef.current;
        if (cur && cur.isConnected && Date.now() - lastFindAt < 100) {
          const r = cur.getBoundingClientRect();
          if (p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom) return;
        }
        lastFindAt = Date.now();
        // while a row is animating Steam may stop hit-testing it, so fall back to the row we know about
        const el = findAt(p.x, p.y) ?? activeRowAt(p.x, p.y);
        if (el) adopt(el);
        else if (Date.now() >= Math.max(graceUntil.current, rowActivity.until)) clear();
      });
    };
    // Any scroll (page or row) re-clips the arrows straight away.
    const onScroll = (e: Event) => {
      // the page scrolled, not a row
      if (e.target !== tRef.current && !extraState.has(e.target as HTMLElement)) lastVScroll.current = Date.now();
      if (raf2 || (!tRef.current && !current.arrowsAll)) return;
      raf2 = win.requestAnimationFrame(() => {
        raf2 = 0;
        measure();
        updateExtras();
      });
    };
    // Keeps arrows glued to the row, and drops them when the page changes.
    const timer = win.setInterval(() => {
      updateExtras();
      const t = tRef.current;
      if (!t) return;
      const grace = Date.now() < Math.max(graceUntil.current, rowActivity.until);
      if (!t.isConnected || (!grace && !isShown(doc, t))) {
        const p = ptr.current;
        const el = p ? findAt(p.x, p.y) ?? activeRowAt(p.x, p.y) : null;
        if (el) adopt(el);
        else clear();
      } else {
        measure();
      }
    }, 300);
    const onVis = () => {
      if (doc.visibilityState === "hidden") clear();
    };
    // Clicking anything but our arrows (e.g. a game, which opens its page) hides them at once
    const onDown = (e: MouseEvent) => {
      pointerActive();
      if (e.button !== 0) return; // only a normal click can open a page; middle / right presses (drags) keep the arrows
      if (ref.current?.contains(e.target as Node)) return;
      suppressUntil.current = Date.now() + 900;
      clear();
    };

    // Shift + wheel (or a sideways wheel) scrolls the row too: same focus-ring clean-up
    const onWheel = (e: WheelEvent) => {
      pointerActive();
      if (!e.shiftKey && Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      const t = tRef.current;
      const a = doc.activeElement as HTMLElement | null;
      if (t && a && a !== doc.body && t.contains(a)) a.blur();
    };

    // The pointer "leaving" the window. On a desktop (KDE) the last few pixels at a screen edge can
    // report a leave even though the mouse is only pressed against the edge, which made the arrows
    // vanish there. So a leave next to an edge only hides the arrows if the mouse does not come
    // back within 1.5 s; a leave anywhere else hides them at once.
    let leaveTimer = 0;
    const onLeave = (e: MouseEvent) => {
      const E = 12;
      const nearEdge =
        e.clientX <= E || e.clientY <= E || e.clientX >= win.innerWidth - E || e.clientY >= win.innerHeight - E;
      if (!nearEdge) {
        clear();
        return;
      }
      win.clearTimeout(leaveTimer);
      leaveTimer = win.setTimeout(clear, 1500);
    };
    const onEnter = () => win.clearTimeout(leaveTimer);

    doc.addEventListener("mousemove", onMove);
    doc.addEventListener("mousemove", onEnter);
    doc.documentElement.addEventListener("mouseenter", onEnter);
    doc.addEventListener("mousedown", onDown, true);
    doc.addEventListener("wheel", onWheel, { capture: true, passive: true });
    doc.addEventListener("scroll", onScroll, true);
    doc.documentElement.addEventListener("mouseleave", onLeave);
    doc.addEventListener("visibilitychange", onVis);
    doc.addEventListener("keydown", onKeyNav, true);
    doc.addEventListener("vgp_onbuttondown", onPadNav, true);
    doc.addEventListener("focusin", onFocusNav, true);
    return () => {
      doc.removeEventListener("keydown", onKeyNav, true);
      doc.removeEventListener("vgp_onbuttondown", onPadNav, true);
      doc.removeEventListener("focusin", onFocusNav, true);
      doc.removeEventListener("mousemove", onMove);
      doc.removeEventListener("mousemove", onEnter);
      doc.removeEventListener("mousedown", onDown, true);
      doc.removeEventListener("wheel", onWheel, true);
      doc.removeEventListener("scroll", onScroll, true);
      doc.documentElement.removeEventListener("mouseleave", onLeave);
      doc.documentElement.removeEventListener("mouseenter", onEnter);
      win.clearTimeout(leaveTimer);
      doc.removeEventListener("visibilitychange", onVis);
      win.clearInterval(timer);
      if (raf) win.cancelAnimationFrame(raf);
      if (raf2) win.cancelAnimationFrame(raf2);
    };
  }, [arrowsOn, doc]);

  // Continuous scroll while an arrow is held (see HOLD_MS). The row is moved directly, frame by
  // frame, the same way a flicked middle-drag coasts (snapping and smooth scrolling switched off
  // meanwhile, put back afterwards).
  const holdRef = useRef<{ raf: number; release: boolean } | null>(null);
  const hold = (dir: -1 | 1, row?: HTMLElement) => {
    const t = row ?? tRef.current;
    const hovered = t === tRef.current;
    const win = t?.ownerDocument.defaultView;
    if (!t || !win) return;
    haltMomentum();
    if (holdRef.current) win.cancelAnimationFrame(holdRef.current.raf);
    const a = t.ownerDocument.activeElement as HTMLElement | null;
    if (a && a !== t.ownerDocument.body && t.contains(a)) a.blur();
    const saved = { snap: t.style.scrollSnapType, behavior: t.style.scrollBehavior };
    t.style.scrollSnapType = "none";
    t.style.scrollBehavior = "auto";
    t.scrollTo({ left: t.scrollLeft, behavior: "instant" as ScrollBehavior }); // stop any smooth scroll
    const speed = Math.max(t.clientWidth * HOLD_SPEED, 400); // px per second
    const st = { raf: 0, release: false };
    holdRef.current = st;
    let pos = t.scrollLeft;
    let v = 0;
    let last = win.performance.now();
    const doc = t.ownerDocument;
    const letGo = () => {
      st.release = true;
    };
    win.addEventListener("mouseup", letGo, true);
    win.addEventListener("blur", letGo);
    const end = () => {
      win.removeEventListener("mouseup", letGo, true);
      win.removeEventListener("blur", letGo);
      t.style.scrollSnapType = saved.snap;
      t.style.scrollBehavior = saved.behavior;
      if (holdRef.current === st) holdRef.current = null;
    };
    const step = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!t.isConnected || doc.visibilityState === "hidden") return end();
      if (st.release) v = Math.max(0, v - (speed / HOLD_STOP_S) * dt);
      else v = Math.min(speed, v + (speed / HOLD_RAMP_S) * dt);
      const max = t.scrollWidth - t.clientWidth;
      pos = Math.min(Math.max(pos + dir * v * dt, 0), max);
      t.scrollLeft = pos;
      if (hovered) graceUntil.current = Date.now() + 1500;
      markRowActive(t, 1500);
      const atEnd = dir < 0 ? pos <= 0 : pos >= max;
      if ((st.release && v <= 0) || atEnd) return end();
      st.raf = win.requestAnimationFrame(step);
    };
    st.raf = win.requestAnimationFrame(step);
  };

  const press = (dir: -1 | 1, row?: HTMLElement) => {
    const t = row ?? tRef.current;
    if (!t) return;
    if (t === tRef.current) graceUntil.current = Date.now() + 2000;
    haltMomentum(); // a row still coasting from a drag would otherwise overwrite the arrow's scroll
    lastScroller = t;
    markRowActive(t, 2000);
    // A keyboard / gamepad focus ring on a tile in this row would stay put while the row moves
    // away from under it, so let go of that focus first (as clicking empty space would).
    const a = t.ownerDocument.activeElement as HTMLElement | null;
    if (a && a !== t.ownerDocument.body && t.contains(a)) a.blur();
    scrollEl(t, dir);
  };

  // Every arrow is keyed by its row, so a row's arrows stay the same buttons (no redraw, no blink)
  // when the row changes between hovered and always-visible.
  const arrowEls: ReactNode[] = [];
  const addArrows = (el: HTMLElement, v: View, row?: HTMLElement) => {
    const k = rowKey(el);
    for (const side of ["l", "r"] as const) {
      const band = v[side];
      if (!band) continue;
      const dir = side === "l" ? -1 : 1;
      arrowEls.push(
        <FadeArrow
          key={`${k}${side}`}
          side={side}
          left={side === "l" ? v.lx : v.rx}
          vw={v.vw}
          band={band}
          on={(side === "l" ? v.lOn : v.rOn) && !navHidden}
          shade={s.arrowShade}
          intensity={s.arrowIntensity}
          flat={s.arrowFlush}
          onPress={() => press(dir, row)}
          onHold={() => hold(dir, row)}
        />
      );
    }
  };
  if (arrowsOn) {
    for (const x of extras) if (x.el !== tRef.current) addArrows(x.el, x.v, x.el);
    if (view && tRef.current) addArrows(tRef.current, view);
  }

  return (
    <div
      ref={ref}
      style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 2147483646 }}
    >
      {arrowEls}
    </div>
  );
};

// ---------- top layer and other windows ----------

// Puts the overlay into the browser's TOP LAYER (the Popover API; Chromium 114+). Things in the top
// layer are drawn and hit-tested above all normal elements regardless of z-index, so no Steam panel
// can sit in front of our buttons. Calling it again moves the overlay back above anything that
// entered the top layer after it. Where the API is missing nothing happens (z-index still applies).
function promoteToTopLayer(el: HTMLElement | null) {
  if (!el) return;
  try {
    if (!el.hasAttribute("popover")) el.setAttribute("popover", "manual");
    const e = el as HTMLElement & { showPopover?: () => void; hidePopover?: () => void };
    if (typeof e.showPopover !== "function") return;
    if (el.matches(":popover-open")) e.hidePopover?.();
    e.showPopover();
  } catch {
    /* unsupported or refused: fall back to plain z-index */
  }
}

// Steam's other windows (menus, overlays...), found through Steam's popup manager. Every shape the
// manager is known to take is tried; anything unexpected is skipped.
function otherSteamWindows(main: Window): Window[] {
  const out: Window[] = [];
  const add = (w: unknown) => {
    try {
      const x = w as Window | undefined;
      if (x && x !== main && x !== window && typeof x.addEventListener === "function" && !x.closed && !out.includes(x)) {
        out.push(x);
      }
    } catch {
      /* cross-origin or closed */
    }
  };
  // Steam's list of its UI windows
  try {
    const ws = (Router as unknown as { WindowStore?: Rec }).WindowStore;
    const list = (ws?.SteamUIWindows ?? []) as Rec[];
    for (const w of list) add(w?.BrowserWindow ?? w?.m_BrowserWindow);
  } catch {
    /* ignore */
  }
  // every window that has a gamepad-navigation tree (menus use these)
  try {
    const fnc = (window as unknown as Rec).FocusNavController as Rec | undefined;
    const ctxs = ((fnc?.m_rgAllContexts as Rec[]) ?? [fnc?.m_ActiveContext]).filter(Boolean) as Rec[];
    for (const c of ctxs) {
      for (const t of ((c.m_rgGamepadNavigationTrees as Rec[]) ?? [])) {
        const root = t?.m_Root as Rec | undefined;
        const el = (root?.m_element ?? root?.Element) as Element | undefined;
        add(el?.ownerDocument?.defaultView);
      }
    }
  } catch {
    /* ignore */
  }
  try {
    const pm = (window as unknown as Rec).g_PopupManager as Rec | undefined;
    let list: unknown[] = [];
    if (typeof pm?.GetPopups === "function") list = (pm.GetPopups as () => unknown[])();
    else if (pm?.m_mapPopups instanceof Map) list = Array.from((pm.m_mapPopups as Map<unknown, unknown>).values());
    for (const p of list) {
      const r = p as Rec | undefined;
      add(r?.window ?? r?.m_popup ?? r?.m_window ?? r);
    }
  } catch {
    /* ignore */
  }
  return out;
}

// ---------- the dock: [‹] [···] [›] ----------

// Styles for everything the overlay draws (dock, clock, row arrows, accessibility button).
// dock buttons' corner rounding (see capRadius)
const BTN_RADIUS = 6;
const CSS = `
[data-ma-root]{position:fixed;left:0;top:0;right:auto;bottom:auto;width:0;height:0;margin:0;padding:0;
  border:0;background:transparent;overflow:visible;color:inherit}
.ma-btn{width:40px;height:var(--ma-h,34px);padding:0;border:none;border-radius:${BTN_RADIUS}px;color:#fff;
  font-size:20px;line-height:var(--ma-h,34px);cursor:pointer;background:none;position:relative;isolation:isolate}
/* A button's shape and its hover highlight are two layers of their own under its icon or text (.ma-bgl,
   .ma-hl). Pointing at a button only cross-fades them (opacity), which the graphics card does by itself:
   nothing is redrawn. Redrawing the button's colour on every hover is what left short lines in that colour at
   the edges for a moment at Steam's fractional screen scale (only part of the edge pixels got redrawn). */
.ma-bgl,.ma-hl{position:absolute;inset:0;border-radius:inherit;z-index:-1;pointer-events:none;
  will-change:opacity;transition:opacity .15s ease}
.ma-bgl{background:var(--ma-bg)}
/* A button's icon or text sits in a box exactly the button's size that cuts off anything bigger: a large Steam
   icon or font character can never make a button taller (or wider than its set width) or spill over its edges.
   Widths still vary on purpose (text buttons are measured, see customW); the height is always --ma-h. */
.ma-in{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;overflow:hidden;
  border-radius:inherit;white-space:nowrap}
.ma-hl{background:var(--ma-hv);opacity:0}
.ma-btn:hover>.ma-hl,.ma-btn[data-hot]>.ma-hl{opacity:1}
.ma-btn:hover>.ma-bgl,.ma-btn[data-hot]>.ma-bgl{opacity:0}
.ma-custom{font-size:13px;white-space:nowrap}
.ma-custom svg{display:block;margin:auto}
.ma-sc-icon{display:block;width:20px;height:20px;margin:auto}
.ma-sc-icon svg{width:20px;height:20px}
@keyframes ma-breathe{0%,100%{box-shadow:inset 0 0 0 1px rgba(150,200,255,.35),0 0 0 0 rgba(110,170,255,0)}
  50%{box-shadow:inset 0 0 0 2px rgba(160,205,255,.95),0 0 14px 4px rgba(110,170,255,.75)}}
.ma-btn.ma-breathe>.ma-bgl,.ma-btn.ma-empty{animation:ma-breathe 1.6s ease-in-out infinite;opacity:1}
[data-passthru]>.ma-btn{pointer-events:auto;position:relative}
/* An always-visible dock lets the mouse through to Steam except on its buttons, so with wider Button Gaps
   things behind the dock can be pointed at and clicked between them. With Button Gaps at 0 (data-bridge) each
   button's hit area reaches halfway into the small gap on either side (--ma-gap), so sliding across the dock
   never touches Steam underneath (it lit up between buttons); a click there presses the nearer button. With a
   backdrop (data-catch) the whole capsule takes the mouse, except while a button gives way to Steam's bottom
   bar (data-giving). A button giving way (data-yield) lets the mouse through, its half-gaps included. */
[data-passthru][data-bridge]>.ma-btn::before{content:"";position:absolute;top:0;bottom:0;
  left:calc(var(--ma-gap) / -2);right:calc(var(--ma-gap) / -2)}
[data-passthru][data-bridge]>.ma-btn:first-child::before{left:0}
[data-passthru][data-bridge]>.ma-btn:last-child::before{right:0}
[data-passthru][data-bridge][data-vertical]>.ma-btn::before{left:0;right:0;top:calc(var(--ma-gap) / -2);
  bottom:calc(var(--ma-gap) / -2)}
[data-passthru][data-bridge][data-vertical]>.ma-btn:first-child::before{top:0}
[data-passthru][data-bridge][data-vertical]>.ma-btn:last-child::before{bottom:0}
[data-passthru][data-catch]:not([data-giving]){pointer-events:auto!important}
.ma-btn[data-yield]{pointer-events:none!important;opacity:.3}
.ma-btn.ma-empty{pointer-events:none!important;cursor:default;background:rgba(0,0,0,.6)!important;
  text-align:center;line-height:var(--ma-h,34px)}
[data-stroke]>.ma-btn{position:relative}
[data-stroke]>.ma-btn::after{content:"";position:absolute;inset:0;border:1.5px solid currentColor;border-radius:inherit;pointer-events:none}
.ma-clock{border:none;padding:0;background:transparent;cursor:pointer;
  transition:background .15s ease}
.ma-clock:hover{background:rgba(255,255,255,.28)}
.ma-clock[data-nohover]:hover{background:transparent}
.ma-ra{position:fixed;display:flex;padding:0;border:none;background:transparent;cursor:pointer;
  transition:opacity .25s ease}
.ma-ra-l{justify-content:flex-end}
.ma-ra-r{justify-content:flex-start}
.ma-ra-vis{display:flex;align-items:center;justify-content:center;height:100%;border-radius:8px;color:#fff;
  font-size:28px;background:var(--ra-bg);
  text-shadow:0 0 2px rgba(0,0,0,.95),0 0 5px rgba(0,0,0,.9),0 1px 9px rgba(0,0,0,.75);
  transition:transform .15s ease,background .15s ease}
.ma-ra-l .ma-ra-vis{transform-origin:left center}
.ma-ra-r .ma-ra-vis{transform-origin:right center}
.ma-ra:hover .ma-ra-vis{background:var(--ra-hv);transform:scale(1.15)}
.ma-ra-l.ma-ra-edge .ma-ra-vis{border-top-left-radius:0;border-bottom-left-radius:0}
.ma-ra-r.ma-ra-edge .ma-ra-vis{border-top-right-radius:0;border-bottom-right-radius:0}
.ma-ra-vis span{display:inline-block;transition:transform .15s ease}
.ma-ra:hover .ma-ra-vis span{transform:scale(1.2)}
.ma-access{padding:10px 18px;border:none;border-radius:6px;background:rgba(255,255,255,.14);color:#fff;
  font-size:15px;cursor:pointer;transition:background .15s ease}
.ma-access:hover{background:rgba(255,255,255,.24)}
${FEATURE_CSS}`;

// Dock button geometry (pixels).
const BTN_W = 40;
const BTN_H = 34;
const GAP = 6;
// The Dock Backdrop's shape, described along / across the dock's direction, so a row and a column get exactly
// the same shape (a row is a column turned on its side). Change the look here, for both.
const CAP_PAD_ALONG = 8; // padding at the two ends of the dock
const CAP_PAD_ACROSS = 5; // padding along its two long sides
// One rounding rule for the whole dock: the buttons' corner radius, and the backdrop's corners follow it at the
// backdrop's padding (radius + padding, separately across and along), so the space around an end button is the
// same around its curve as along the straight sides. A future "square" or roundness slider only changes
// BTN_RADIUS (kept above CSS, which uses it).
const capRadius = (padX: number, padY: number) => `${BTN_RADIUS + padX}px / ${BTN_RADIUS + padY}px`;
const EDGE_GAP = 4;

// Where the dock's hover zone sits, from the corner/offset settings and the window size.
function layout(s: DockCfg, win: Window) {
  // the window's exact size: innerWidth / innerHeight are rounded to whole CSS pixels, which on a fractional
  // screen scale puts everything measured from the right or bottom edge slightly off (see "Whole screen pixels")
  const vv = win.visualViewport;
  const W = vv?.width || win.innerWidth;
  const H = vv?.height || win.innerHeight;
  const right = s.dockAnchor.endsWith("Right");
  const top = s.dockAnchor.startsWith("top");
  const zl = right ? W - s.dockX - s.zoneW : s.dockX;
  const zt = top ? s.dockY : H - s.dockY - s.zoneH;
  return { W, H, right, top, zl, zt, zr: zl + s.zoneW, zb: zt + s.zoneH };
}

// Standard symbols for the system / media key buttons (drawn in the button's text colour). A button
// with its own text shows the text instead.
const glyph = (children: ReactNode) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: "block", margin: "auto" }}>
    {children}
  </svg>
);
const speaker = <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" stroke="none" />;
// A sun (brightness) centred at x = cx.
const sun = (cx: number, r: number, ray: number) => (
  <>
    <circle cx={cx} cy="12" r={r} fill="currentColor" stroke="none" />
    {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
      const rad = (a * Math.PI) / 180;
      const r1 = r + 2.3;
      const r2 = r + 2.3 + ray;
      return <line key={a} x1={cx + r1 * Math.cos(rad)} y1={12 + r1 * Math.sin(rad)} x2={cx + r2 * Math.cos(rad)} y2={12 + r2 * Math.sin(rad)} />;
    })}
  </>
);
// Cycle Audio Source: headphones (bottom left) and a speaker (top right), with one arrow curving over
// the top left from the headphones to the speaker and one under the bottom right back again. Both
// arrows are parts of one circle and their heads follow the curve (like a refresh symbol).
const AUDIO_CYCLE_GLYPH = (
  <svg width="24" height="24" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: "block", margin: "auto" }}>
    <path d="M16.5 5h3.5l5-4v14l-5-4h-3.5z" fill="currentColor" stroke="none" />
    <path d="M28 5.2a4.2 4.2 0 0 1 0 5.6" strokeWidth="2" />
    <path d="M3.2 18.3A13 13 0 0 1 14.2 3.1" />
    <path d="M11.3 1.5L14.2 3.1L11.9 5.5" />
    <path d="M28.8 13.7A13 13 0 0 1 20.0 28.4" />
    <path d="M23.1 29.5L20.0 28.4L21.9 25.6" />
    <path d="M4.5 27v-3.5a5.5 5.5 0 0 1 11 0V27" />
    <rect x="2.6" y="23.5" width="4.2" height="6.5" rx="1.4" fill="currentColor" stroke="none" />
    <rect x="13.2" y="23.5" width="4.2" height="6.5" rx="1.4" fill="currentColor" stroke="none" />
  </svg>
);
const KEY_GLYPHS: Record<string, ReactNode> = {
  VOLUMEUP: glyph(<>{speaker}<path d="M16 9a4 4 0 0 1 0 6" /><path d="M18.5 6.5a8 8 0 0 1 0 11" /></>),
  VOLUMEDOWN: glyph(<>{speaker}<path d="M16 9a4 4 0 0 1 0 6" /></>),
  MUTE: glyph(<>{speaker}<path d="M16 9l5 6M21 9l-5 6" /></>),
  PLAYPAUSE: glyph(<><path d="M3 5l9 7-9 7z" fill="currentColor" stroke="none" /><path d="M16 5v14M20.5 5v14" /></>),
  NEXTSONG: glyph(<><path d="M5 5l10 7-10 7z" fill="currentColor" stroke="none" /><path d="M19 5v14" /></>),
  PREVIOUSSONG: glyph(<><path d="M19 5L9 12l10 7z" fill="currentColor" stroke="none" /><path d="M5 5v14" /></>),
  // a smaller sun and a smaller + / - so both fit the same 18 px square as every other symbol (were 22 px wide in
  // a 46 px button)
  BRIGHTNESSUP: glyph(<>{sun(8.2, 2.4, 2)}<path d="M17.5 12h5M20 9.5v5" /></>),
  BRIGHTNESSDOWN: glyph(<>{sun(8.2, 2.4, 2)}<path d="M17.5 12h5" /></>),
};
// The symbol for a one-key system / media button without its own text, else null.
const customGlyph = (b: CustomButton): ReactNode => {
  if (b.label.trim()) return null; // the user's own text wins
  if (b.action) return SHORTCUTS.some((x) => x.id === b.action) ? <ShortcutIcon id={b.action} /> : null;
  return b.keys.length === 1 ? KEY_GLYPHS[b.keys[0]] ?? null : null;
};

// Text on a custom button: the user's label, else the key combo.
const customLabel = (b: CustomButton) =>
  b.label.trim() || (b.action ? SHORTCUTS.find((x) => x.id === b.action)?.label ?? "?" : comboLabel(b.keys));
// A button's tooltip: what it does, never the user's own label (already on the button): a Steam shortcut's
// readable name (its option text when it shows only a symbol, such as ⌨ -> On-Screen Keyboard), a key
// preset's name (Volume Up), else the keys it presses.
const customTip = (b: CustomButton) => {
  if (!b.action) {
    const pre = PRESETS.find((x) => x.keys.length === b.keys.length && x.keys.every((k, i) => k === b.keys[i]));
    return pre ? pre.label : comboLabel(b.keys);
  }
  const sc = SHORTCUTS.find((x) => x.id === b.action);
  if (!sc) return "?";
  return /[A-Za-z]/.test(sc.label) ? sc.label : sc.option.replace(/\s*\(.*\)$/, "");
};

// ---------- tooltips ----------
// Our buttons' names are shown in a small box drawn by the overlay itself, not with the browser's own
// "title" tooltip: that one is a separate little window on Linux, which Steam's screen (gamescope) has to
// fit in above everything else when it appears. Ours is a plain element in the overlay, styled like Steam's.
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
function useTip(win: Window | null) {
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

// Width of a custom button, grown to fit its text.
const customW = (b: CustomButton) => (customGlyph(b) ? BTN_W : Math.max(BTN_W, 18 + customLabel(b).length * 8));

// A dock: a row or column of the user's buttons (key presses and Steam shortcuts).
// Always visible, or (hover mode) rolled out from a hot zone. Also does its OWN hit-testing for the
// case where Steam's left-hand panel is in front of the dock for input although it is drawn behind it.
// A switched-off stand-in for a dock that does not exist (keeps the hooks below unconditional).
const NO_DOCK: DockCfg = { ...DOCK_DEFAULTS, id: "", dockEnabled: false, customButtons: [] };
// What an empty dock shows (breathing, where its buttons will go) while its settings are hovered or focused.
const EMPTY_DOCK_TEXT = "Add buttons to this custom dock";
const EMPTY_DOCK_W = 24 + EMPTY_DOCK_TEXT.length * 7;
// ---- Steam's bottom bar comes first ----
// Steam's bottom bar holds its own buttons (confirm, back, the Steam menu...). A dock button placed over
// one of them gives way: it fades and lets the mouse through to Steam's button. The bar is found by its
// shape (full width, short, along the bottom edge) and its buttons as the clickable things inside it
// (a React click handler, or a pointer cursor), not by Steam's class names.
const CLICK_PROPS = ["onClick", "onMouseDown", "onMouseUp", "onPointerDown", "onPointerUp", "onActivate"];
function isClickable(win: Window, el: HTMLElement): boolean {
  const k = Object.keys(el).find((x) => x.startsWith("__reactProps"));
  const p = k ? ((el as unknown as Record<string, Record<string, unknown> | undefined>)[k] ?? null) : null;
  if (p && CLICK_PROPS.some((n) => typeof p[n] === "function")) return true;
  if (el.getAttribute("role") === "button") return true;
  try {
    return win.getComputedStyle(el).cursor === "pointer";
  } catch {
    return false;
  }
}
// A short name for an element in the log: tag, first two classes, and its size.
function describeEl(el: Element | null): string {
  if (!el) return "nothing";
  const cls = typeof el.className === "string" ? el.className.split(/\s+/).filter(Boolean).slice(0, 2).join(".") : "";
  const r = el.getBoundingClientRect();
  return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""} (${Math.round(r.width)}x${Math.round(r.height)})`;
}
// The topmost element under a point that is not part of this plugin's overlay.
function steamElementAt(doc: Document, x: number, y: number): HTMLElement | null {
  for (const el of doc.elementsFromPoint(x, y)) {
    if (!(el as HTMLElement).closest?.("[data-ma-root]")) return el as HTMLElement;
  }
  return null;
}
// Bar shape: at least 60% of the screen wide, at most 15% tall, touching the bottom edge.
const isBarShape = (r: DOMRect, W: number, H: number) => r.width >= W * 0.6 && r.height <= H * 0.15 && r.bottom >= H - 3;
// The rectangle of Steam's bottom bar, or null when there is none. Anything that wide always covers
// the screen's horizontal middle, so a look just above the bottom-centre normally finds it. In case
// that spot lets the mouse through (then the look sees past the bar), the given extra points (the
// middles of the dock's low buttons) are tried too.
function steamBarRect(doc: Document, win: Window, extra: [number, number][]): DOMRect | null {
  const W = win.innerWidth;
  const H = win.innerHeight;
  for (const [x, y] of [[W / 2, H - 4] as [number, number], ...extra]) {
    for (let el = steamElementAt(doc, x, y), i = 0; el && el !== doc.body && i < 14; el = el.parentElement, i++) {
      const r = el.getBoundingClientRect();
      if (isBarShape(r, W, H)) return r;
    }
  }
  return null;
}
// The button of Steam's bottom bar under a point (looking through this plugin's own overlay), or null.
function steamBarButtonAt(doc: Document, win: Window, x: number, y: number): HTMLElement | null {
  const W = win.innerWidth;
  const H = win.innerHeight;
  let button: HTMLElement | null = null;
  for (let el = steamElementAt(doc, x, y), i = 0; el && el !== doc.body && i < 14; el = el.parentElement, i++) {
    const r = el.getBoundingClientRect();
    if (isBarShape(r, W, H)) return button; // reached the bar
    if (!button && r.width < W * 0.5 && isClickable(win, el)) button = el;
  }
  return null; // not inside the bottom bar
}

// The Dock section's switch (docksAll): off hides every dock (and its settings).
const docksShown = (st: Settings) => st.docksAll;
// One timer per window and period shared by every dock (D2): four docks used to run four of each of their
// timers (0.1 s menu-follow, 0.5 s bottom-bar check, 1 s probe); now each period is a single timer that calls
// every dock's check in turn, and stops when the last dock lets go.
const sharedTimers = new Map<string, { win: Window; id: number; fns: Set<() => void> }>();
function sharedInterval(win: Window, ms: number, fn: () => void): () => void {
  let key = "";
  for (const [k, v] of sharedTimers) if (v.win === win && k.endsWith(`|${ms}`)) key = k;
  if (!key) {
    key = `${sharedTimers.size}-${Date.now()}|${ms}`;
    const fns = new Set<() => void>();
    const id = win.setInterval(() => fns.forEach((f) => f()), ms);
    sharedTimers.set(key, { win, id, fns });
  }
  const t = sharedTimers.get(key)!;
  t.fns.add(fn);
  return () => {
    t.fns.delete(fn);
    if (t.fns.size === 0) {
      win.clearInterval(t.id);
      sharedTimers.delete(key);
    }
  };
}

// Redraws the dock when its window's size or scale changes (a game's Steam window starts small and grows; a screen
// is plugged in). Without this a dock measured from the right or bottom edge stayed where the old size put it. The
// slow check is for a change that comes without a resize event.
function useWindowSize(win: Window | null) {
  const [, redraw] = useState(0);
  useSafeEffect(() => {
    if (!win) return undefined;
    const now = () => `${win.visualViewport?.width || win.innerWidth}x${win.visualViewport?.height || win.innerHeight}@${win.devicePixelRatio}`;
    let was = now();
    redraw((n) => n + 1); // it may have changed between drawing and here
    const check = () => {
      const size = now();
      if (size === was) return;
      logDebug(`dock: window size ${was} -> ${size}`).catch(() => {});
      was = size;
      redraw((n) => n + 1);
    };
    const vv = win.visualViewport;
    win.addEventListener("resize", check);
    vv?.addEventListener("resize", check);
    const stop = sharedInterval(win, 500, check);
    return () => {
      win.removeEventListener("resize", check);
      vv?.removeEventListener("resize", check);
      stop();
    };
  }, [win]);
}

// ---------- the dock's behaviour, in named parts (D6) ----------
// The Dock component below draws a dock; these hooks are what it does over time. Each takes what it needs and
// keeps its own state, so a part can be found, read and changed on its own.
type PanelRef = { readonly current: HTMLDivElement | null };

// Docks just switched to roll-out in the panel: they show their roll-out once (see useDockRollOut's `hold`),
// after staying rolled in for ROLLOUT_PREVIEW_WAIT ms, so the roll-out is easy to see.
const rollOutPreview = new Set<string>();
const ROLLOUT_PREVIEW_WAIT = 500;

// Roll-out ("hover") mode: open while the pointer is in the hot zone or on the dock, closed again
// rollDelay ms after it leaves. With a visible tab and "Roll Out Requires Click" (20j), only clicking the tab
// rolls it out (and clicking again rolls it back); it rolls back the same way, once the pointer has left the
// tab and the dock for rollDelay ms.
// Returns: open (rolled out), hold (true for a moment after switching to roll-out, so the dock is drawn rolled
// in first and its roll-out shows), and tabClick (for the tab's onClick).
function useDockRollOut(doc: Document, win: Window | null, hover: boolean, index: number, panelRef: PanelRef) {
  const [open, setOpen] = useState(false);
  const [hold, setHold] = useState(false);
  const openRef = useRef(false);
  const timer = useRef(0);
  const setO = (v: boolean) => {
    openRef.current = v;
    setOpen(v);
  };
  // just switched to roll-out in the panel: drawn rolled in for a moment, then rolled out (the usual
  // transition), so it does not seem to jump to its new place
  useSafeEffect(() => {
    const id = current.docks[index]?.id;
    if (!win || !hover || !id || !rollOutPreview.has(id)) return undefined;
    rollOutPreview.delete(id);
    setHold(true);
    const t = win.setTimeout(() => {
      setHold(false);
      setO(true); // rolls back by the usual rule once the pointer moves away from the spot and the dock
    }, ROLLOUT_PREVIEW_WAIT);
    return () => {
      win.clearTimeout(t);
      setHold(false);
    };
  }, [hover, win, index]);
  // Hover mode: the hot zone is detected from pointer position (the zone itself
  // never captures clicks), and rolls back up after the pointer has been away a while.
  useSafeEffect(() => {
    if (!win || !hover) {
      openRef.current = false;
      setOpen(false);
      return;
    }
    const stop = () => {
      if (timer.current) {
        win.clearTimeout(timer.current);
        timer.current = 0;
      }
    };
    const onMove = (e: MouseEvent) => {
      const st = dockCfg(current, index) ?? NO_DOCK;
      const L = layout(st, win);
      const inZone =
        e.clientX >= L.zl - 4 && e.clientX <= L.zr + 4 && e.clientY >= L.zt - 4 && e.clientY <= L.zb + 4;
      const t = e.target as Node | null;
      const frame = panelRef.current?.closest("[data-ma-frame]") ?? panelRef.current; // [features] with a scrolling dock's arrows and trackbar
      const inPanel = !!t && !!frame && frame.contains(t);
      const byClick = st.tabShow && st.rollClick; // only a click on the tab rolls it out
      if (inPanel || (inZone && (openRef.current || !byClick))) {
        stop();
        if (!openRef.current) setO(true);
      } else if (openRef.current && !timer.current) {
        timer.current = win.setTimeout(() => {
          timer.current = 0;
          setO(false);
        }, st.rollDelay);
      }
    };
    doc.addEventListener("mousemove", onMove);
    return () => {
      doc.removeEventListener("mousemove", onMove);
      stop();
    };
  }, [doc, win, hover, index]);
  // the tab: with "Roll Out Requires Click" a click rolls out or back; otherwise it only rolls out
  const tabClick = () => {
    const st = dockCfg(current, index) ?? NO_DOCK;
    if (timer.current && win) {
      win.clearTimeout(timer.current);
      timer.current = 0;
    }
    setO(st.rollClick ? !openRef.current : true);
  };
  return { open, hold, tabClick };
}

function useYieldToSteamBar(doc: Document, win: Window | null, enabled: boolean, index: number, panelRef: PanelRef) {
  // Buttons over one of Steam's bottom-bar buttons give way (see steamBarButtonAt), checked twice a
  // second, as Steam's bar changes from page to page. What gives way to what is logged when it changes.
  useSafeEffect(() => {
    if (!win || !enabled) return undefined;
    let last = "";
    const POINTS = [[0.5, 0.5], [0.15, 0.2], [0.85, 0.2], [0.15, 0.8], [0.85, 0.8]];
    const check = () => {
      const panel = panelRef.current;
      if (!panel) return;
      const H = win.innerHeight;
      const hidden = panel.style.visibility === "hidden";
      const notes: string[] = [];
      // Only buttons in the bottom fifth can meet the bar. The bar is looked for once per check (and
      // only when such a button is showing), then only points inside it are examined.
      const buttons = Array.from(panel.children).filter((c) => c.tagName === "BUTTON") as HTMLElement[];
      const rects = buttons.map((b) => b.getBoundingClientRect());
      const low = rects.filter((r) => !hidden && r.width > 0 && r.bottom >= H * 0.8 && !buttons[rects.indexOf(r)].hasAttribute("data-ma-off")); // [features] (scrolled out of view)
      const bar = low.length ? steamBarRect(doc, win, low.map((r) => [r.left + r.width / 2, r.top + r.height / 2])) : null;
      buttons.forEach((b, i) => {
        const r = rects[i];
        let over: HTMLElement | null = null;
        if (bar && low.includes(r)) {
          for (const [fx, fy] of POINTS) {
            const x = r.left + r.width * fx;
            const y = r.top + r.height * fy;
            if (x < bar.left || x > bar.right || y < bar.top || y > bar.bottom) continue;
            over = steamBarButtonAt(doc, win, x, y);
            if (over) break;
          }
        }
        if (over) {
          if (!b.hasAttribute("data-yield")) b.setAttribute("data-yield", "1");
          notes.push(`${i + 1}:"${(over.textContent ?? "").trim().slice(0, 24)}"`);
        } else if (b.hasAttribute("data-yield")) b.removeAttribute("data-yield");
      });
      const key = notes.join(" ");
      panel.toggleAttribute("data-giving", key !== ""); // a backdrop then lets the mouse through too (CSS)
      if (key !== last) {
        last = key;
        logDebug(`dock ${index + 1}: buttons giving way to Steam's bottom bar: ${key || "none"}`).catch(() => {});
      }
    };
    check();
    const stop = sharedInterval(win, 500, check);
    return () => {
      stop();
      panelRef.current?.querySelectorAll("[data-yield]").forEach((e) => e.removeAttribute("data-yield"));
    };
  }, [win, doc, enabled, index]);
}

// Returns how far (px) the dock is moved right to clear Steam's open left-hand menu.
function useDockStaysUsable(doc: Document, win: Window | null, enabled: boolean, index: number, panelRef: PanelRef): number {
  const [menuShift, setMenuShift] = useState(0);
  const shiftRef = useRef(0);
  // ---- keeping the dock usable when one of Steam's own panels is in front of it --------------
  // SYMPTOM (seen on the Legion Go): where the dock overlaps the left-hand "Steam" menu panel the
  // buttons are drawn on top but get no hover and ignore clicks (the right-hand Quick Access panel
  // is fine). The cause could not be seen from outside Steam, so several independent defences are
  // stacked, and what is going on is written to the log ("dock ..." lines) for the next round:
  //  1. TOP LAYER (see promoteToTopLayer): the overlay lives in the browser's top layer, which is
  //     painted AND hit-tested above every normal element whatever its z-index. This is the
  //     likeliest cure for a transparent panel/backdrop sitting in front of us. If something else
  //     is in front of the dock anyway (probed below), the overlay is re-promoted to the top.
  //  2. NO INERT: if Steam marks our overlay "inert" (which blocks hover and clicks while leaving
  //     it visible), the attribute is removed again.
  //  3. OWN HIT-TESTING: window-level listeners compare the pointer with each button's rectangle
  //     and, if the page would not deliver the event to the button, light the button up and turn
  //     the click into button.click(). The same listeners are attached to Steam's other windows
  //     (a panel in its own window) using screen coordinates instead of window coordinates.
  useSafeEffect(() => {
    if (!win || !enabled) return undefined; // nothing runs while the dock is switched off
    let hot: HTMLElement | null = null;
    let reassertedAt = 0;
    let inertLogged = false;
    let coveredLogs = 0;
    let blockedLogged = false;
    const setHot = (b: HTMLElement | null) => {
      if (hot === b) return;
      hot?.removeAttribute("data-hot");
      hot = b;
      hot?.setAttribute("data-hot", "1");
    };
    // The dock button under the pointer, but only when the event is not already going to it.
    const buttonAt = (e: MouseEvent): HTMLElement | null => {
      const panel = panelRef.current;
      if (!panel || panel.style.visibility === "hidden") return null;
      if (editing() || oursAt(e.target)) return null; // [features] our own surfaces get the mouse themselves
      const t = e.target as Node | null;
      const sameWin = !!t && t.ownerDocument === doc;
      if (sameWin && panel.contains(t)) return null; // normal path: the browser handles it
      // pointer position in this window's coordinates (from screen coordinates when the event
      // came from another window)
      const x = sameWin ? e.clientX : e.screenX - win.screenX;
      const y = sameWin ? e.clientY : e.screenY - win.screenY;
      for (const b of Array.from(panel.children) as HTMLElement[]) {
        if (b.tagName !== "BUTTON" || b.hasAttribute("data-yield")) continue; // giving way to Steam's bar
        if (b.hasAttribute("data-ma-off")) continue; // [features] scrolled out of view
        const r = b.getBoundingClientRect();
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
          return b;
        }
      }
      return null;
    };
    const onMove = (e: MouseEvent) => {
      const b = buttonAt(e);
      if (b && !blockedLogged) {
        // the pointer is over a dock button but the mouse goes to something else: name it, once
        blockedLogged = true;
        const r = b.getBoundingClientRect();
        logDebug(`dock ${index + 1}: blocked by ${describeEl(e.target as Element | null)} in ${(e.target as Node | null)?.ownerDocument === doc ? "this window" : "another Steam window"}; button at ${r.left},${r.top} (${r.width}x${r.height}), devicePixelRatio ${win.devicePixelRatio}`).catch(() => {});
      }
      setHot(b);
    };
    // presses and releases over a blocked button must not reach the panel underneath
    // (it would treat them as "click outside" and close itself)
    const swallow = (e: MouseEvent) => {
      if (e.button !== 0 || !e.isTrusted || !buttonAt(e)) return;
      e.stopPropagation();
      e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || !e.isTrusted) return;
      const b = buttonAt(e);
      if (!b) return;
      e.stopPropagation();
      e.preventDefault();
      b.click(); // runs the button's own React onClick
    };
    const EV_SWALLOW = ["mousedown", "mouseup", "pointerdown", "pointerup"];
    const attach = (w: Window) => {
      w.addEventListener("mousemove", onMove, true);
      EV_SWALLOW.forEach((t) => w.addEventListener(t, swallow as EventListener, true));
      w.addEventListener("click", onClick, true);
      return () => {
        try {
          w.removeEventListener("mousemove", onMove, true);
          EV_SWALLOW.forEach((t) => w.removeEventListener(t, swallow as EventListener, true));
          w.removeEventListener("click", onClick, true);
        } catch {
          /* the window is already gone */
        }
      };
    };
    const detachers = new Map<Window, () => void>();
    detachers.set(win, attach(win));

    // Steam's other windows (best effort: Steam keeps them in its popup manager)
    let windowsLogged = -1; // window count last logged
    const syncWindows = () => {
      const found = otherSteamWindows(win);
      for (const [w, off] of Array.from(detachers)) {
        if (w !== win && !found.includes(w)) {
          off();
          detachers.delete(w);
        }
      }
      for (const w of found) if (!detachers.has(w)) detachers.set(w, attach(w));
      if (found.length !== windowsLogged) {
        windowsLogged = found.length;
        const titles = found.map((w) => {
          try {
            return w.document.title || "?";
          } catch {
            return "?";
          }
        });
        logDebug(`dock: ${found.length} other Steam window(s) watched [${titles.join(", ")}]`).catch(() => {});
      }
    };
    syncWindows();

    // 4. MOVE ASIDE (the fallback that works whatever Steam does): while Steam's left-hand menu is
    //    open, a left-corner dock slides right until it clears the menu, and slides back when the
    //    menu closes. A real log showed that the menu takes the mouse input in that area without
    //    any of it reaching this window, so defences 1-3 above cannot see it.
    let lastSide: number | null | undefined;
    const followMenu = () => {
      const side = openSideMenu();
      if (side !== lastSide) {
        lastSide = side;
        logDebug(`dock: side menu = ${String(side)}`).catch(() => {});
      }
      const leftMenu = side !== null && side !== 0 && side !== QAM_SIDE_MENU;
      // Measured on a Legion Go: with "Distance to Side Edge" at STEAM_MENU_CLEARANCE the dock clears
      // Steam's menu at any resolution or aspect ratio (Steam scales the menu with the UI, as it does
      // the dock). So the dock is moved as if the setting were that, and not at all if it is more.
      let want = 0;
      const dc = dockCfg(current, index) ?? NO_DOCK;
      if (leftMenu && /left/i.test(dc.dockAnchor)) want = Math.max(0, STEAM_MENU_CLEARANCE - dc.dockX);
      if (want !== shiftRef.current) {
        shiftRef.current = want;
        setMenuShift(want);
      }
    };

    // Every second: undo "inert", and check that nothing foreign is on top of the first button.
    const probe = () => {
      const panel = panelRef.current;
      if (!panel) return;
      const root = panel.closest("[data-ma-root]") as HTMLElement | null;
      if (root?.hasAttribute("inert")) {
        root.removeAttribute("inert");
        if (!inertLogged) {
          inertLogged = true;
          logDebug("dock: Steam marked the overlay inert; removed it").catch(() => {});
        }
      }
      if (panel.style.visibility === "hidden") return;
      const b = panel.querySelector("button:not([data-ma-off])"); // [features] not one scrolled out of view
      if (!b || !root || editing()) return;
      const r = b.getBoundingClientRect();
      const top = doc.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)[0];
      if (top && !root.contains(top)) {
        // A full-screen cover (Steam's screen saver, a loading screen) is left alone: re-promoting
        // under it is pointless, and it kept the overlay busy while Steam sat idle. It must really cover
        // the whole screen: Steam's page area between its top and bottom bars once went above the overlay
        // and, at 80 % or more of the screen, was taken for such a cover, so the docks stayed behind it.
        const tr = top.getBoundingClientRect();
        const fullScreen = tr.width >= win.innerWidth - 2 && tr.height >= win.innerHeight - 2;
        if (!fullScreen && Date.now() - reassertedAt > 3000) {
          reassertedAt = Date.now();
          if (coveredLogs++ < 5) logDebug(`dock ${index + 1}: covered by ${describeEl(top)}; put back on top`).catch(() => {});
          promoteToTopLayer(root); // put the overlay back on top of whatever just went to the top layer
        }
      }
    };
    // Timers (kept cheap): following Steam's menu only reads one number, so it runs often to start
    // the slide promptly; the window list and the "is something on top of us" probe run rarely.
    // (shared with the other docks, see sharedInterval)
    const stopMenu = sharedInterval(win, 100, followMenu);
    let ticks = 0;
    const stopProbe = sharedInterval(win, 1000, () => {
      if (ticks++ % 2 === 0) syncWindows(); // every 2 s
      probe();
    });
    return () => {
      stopMenu();
      stopProbe();
      detachers.forEach((off) => off());
      detachers.clear();
      setHot(null);
    };
  }, [win, doc, enabled, index]);
  return menuShift;
}

const Dock: FC<{ doc: Document; index: number }> = ({ doc, index }) => {
  const st = useSettings();
  const ed = edit.use(); // [features] a dock being moved or having its buttons rearranged
  const s = draftOf((docksShown(st) ? dockCfg(st, index) : null) ?? NO_DOCK, ed);
  const edited = !!ed && ed.id === s.id;
  const arranging = edited && ed?.mode === "arrange";
  const win = doc.defaultView;
  const hover = s.dockMode === "hover";
  const breathing = useBreathe(); // a custom button, or a whole dock, being worked on in the settings
  const dockKey = st.docks[index]?.id ?? "";
  const wholeDock = breathing === `dock:${dockKey}`;
  // only this dock rolls out: for its own buttons, or its own bar
  const peeking = usePeek() === dockKey; // its settings are being worked on (see peekDockSoon)
  const shown = edited || peeking || wholeDock || (!!breathing && s.customButtons.some((b) => b.id === breathing));
  // Steam's own icons for shortcut buttons: looked for a few times (Steam's menus may not exist yet)
  const needIcons = s.dockEnabled && s.customButtons.some((b) => b.action && !b.label.trim());
  useSafeEffect(() => {
    if (needIcons && win) startIconScan(win);
    return undefined;
  }, [needIcons, win]);
  const panelRef = useRef<HTMLDivElement>(null);

  useWindowSize(win);
  const { open, hold, tabClick } = useDockRollOut(doc, win, hover, index, panelRef);
  useYieldToSteamBar(doc, win, s.dockEnabled, index, panelRef);
  // how far the dock is moved right to get out from under Steam's left-hand menu
  const menuShift = useDockStaysUsable(doc, win, s.dockEnabled, index, panelRef);

  const tip = useTip(win);
  const customs = s.customButtons;
  // a dock without buttons shows nothing, except its placeholder while its settings are being worked on
  const empty = customs.length === 0;
  if (!win || !s.dockEnabled || (empty && !peeking && !edited)) return null;

  const L = layout(s, win);
  // Whole screen pixels. Steam's screen scale is often fractional (1.46 on a Legion Go), so plain CSS sizes put a
  // dock's edges between screen pixels; the browser then redraws hovered buttons unevenly (short lines in the
  // button's colour near the pointer, seen in top corners) and rounds hit-testing at the edges differently from the
  // dock's own checks. So every size, gap, padding and position is rounded to whole screen pixels (px; an offset
  // from the right or bottom edge with fromEnd), and the dock is drawn on its own layer (willChange below).
  const dpr = win.devicePixelRatio || 1;
  const px = (v: number) => Math.round(v * dpr) / dpr;
  const fromEnd = (total: number, v: number) => total - px(total - v);
  const bH = px(BTN_H);
  const gapPx = px(GAP + s.dockGap);
  const line = px(1); // one screen pixel (the backdrop's border)
  // Button Opacity: the shape's colour at that opacity (dark: black; light: a grey that keeps white icons readable
  // even when solid). Hovering makes it stronger; a shape already (nearly) solid lightens a little instead.
  const dark = s.dockShade === "dark";
  const bgA = Math.max(0, Math.min(100, s.buttonOpacity)) / 100;
  const rgb = dark ? "0,0,0" : "120,126,138";
  const hvA = bgA + (dark ? 0.25 : 0.2);
  const vars = {
    "--ma-bg": `rgba(${rgb},${bgA.toFixed(2)})`,
    "--ma-hv": hvA <= 1 ? `rgba(${rgb},${hvA.toFixed(2)})` : dark ? "rgb(46,50,58)" : "rgb(150,156,168)",
    "--ma-gap": `${gapPx}px`, // the space between buttons (see [data-passthru] in CSS)
    "--ma-h": `${bH}px`, // button height, in whole screen pixels
  } as unknown as CSSProperties;

  // the rollout button's own tint and opacity (same colours and hover rule as the dock's buttons)
  const tabDark = s.tabShade === "dark";
  const tabRgb = tabDark ? "0,0,0" : "120,126,138";
  const tabA = Math.max(0, Math.min(100, s.tabOpacity)) / 100;
  const tabHv = tabA + (tabDark ? 0.25 : 0.2);
  const tabVars = {
    "--ma-bg": `rgba(${tabRgb},${tabA.toFixed(2)})`,
    "--ma-hv": tabHv <= 1 ? `rgba(${tabRgb},${tabHv.toFixed(2)})` : tabDark ? "rgb(46,50,58)" : "rgb(150,156,168)",
  };

  const vertical = s.dockVertical;
  const cross = s.dockAlign === "end" ? "flex-end" : s.dockAlign === "center" ? "center" : "flex-start";
  let style: CSSProperties = {
    ...vars,
    position: "fixed",
    display: "flex",
    flexDirection: vertical ? "column" : "row",
    alignItems: vertical ? cross : undefined,
    gap: gapPx,
    zIndex: dockLayer(s.id, ed), // [features] the highest there is, but under the dimmed screen while another dock is edited
    // an always-visible dock is see-through for the mouse except on its buttons (data-passthru), so the
    // gaps between them, and buttons giving way to Steam's bar, let clicks reach Steam underneath
    pointerEvents: hover ? "auto" : "none",
  };
  const widths: number[] = customs.map((b) => px(customW(b)));
  if (empty) widths.push(px(EMPTY_DOCK_W));
  const nBtn = widths.length;
  // "All Buttons Uniform Width" (vertical column): every button shape as wide as the widest one
  const uniformW = vertical && s.dockUniform && nBtn ? Math.max(...widths) : 0;
  const btnW = (w: number) => ({ width: uniformW || w }); // w already in whole screen pixels
  // "Dock Backdrop": the capsule behind the buttons, in its own tint and transparency
  const bdA = Math.max(0, Math.min(1, 1 - s.backdropTransparency / 100));
  const backdrop: CSSProperties = s.dockBackdrop
    ? {
        background: s.backdropShade === "light" ? `rgba(92,98,110,${bdA.toFixed(2)})` : `rgba(14,16,21,${bdA.toFixed(2)})`,
        // its outline is drawn inside its edge (an inset shadow, one screen pixel), not as a border: a border's
        // width is rounded to whole CSS pixels (1.46 screen pixels at a 1.46 scale) and pushed the buttons
        // half a screen pixel off
        boxShadow: `inset 0 0 0 ${line}px rgba(255,255,255,${(0.14 * bdA).toFixed(3)}), 0 4px 14px rgba(0,0,0,${(0.45 * bdA).toFixed(3)})`,
      }
    : {};
  // capsule padding above / below the buttons, and at the sides (along / across the dock, see CAP_PAD_ALONG)
  const padTop = px(vertical ? CAP_PAD_ALONG : CAP_PAD_ACROSS);
  const padSide = px(vertical ? CAP_PAD_ACROSS : CAP_PAD_ALONG);
  if (s.dockBackdrop) backdrop.borderRadius = capRadius(padSide, padTop); // follows the buttons' rounding

  // the dock's size without the capsule's padding: all its buttons, or [features] a scrolling dock's set length
  // (while its buttons are rearranged a scrolling dock shows all of them)
  const widest = uniformW || Math.max(...widths);
  const scroll = isScrolling(s) && !empty && !arranging
    ? scrollBox(s, win, { widths, wide: widest, bH, gap: gapPx, pad: s.dockBackdrop || hover ? px(CAP_PAD_ALONG) : 0, px })
    : null;
  const boxW = scroll ? scroll.w : vertical ? widest : widths.reduce((a, w) => a + w, 0) + (nBtn - 1) * gapPx;
  const boxH = scroll ? scroll.h : vertical ? nBtn * bH + (nBtn - 1) * gapPx : bH;
  const size = arranging ? arrangeScale(s, win, boxW + padSide * 2, boxH + padTop * 2) : s.dockScale / 100;

  if (!hover) {
    const at = onScreen(s, win, boxW * size, boxH * size); // [features] never off the screen
    // with a backdrop the buttons stay exactly where they were: the capsule grows out around them
    const dy = s.dockBackdrop ? padTop : 0;
    const dx = s.dockBackdrop ? padSide : 0;
    if (L.top) style.top = px(at.y - dy);
    else style.bottom = fromEnd(L.H, at.y - dy);
    if (L.right) style.right = fromEnd(L.W, at.x - dx);
    else style.left = px(at.x - dx);
    if (s.dockBackdrop) {
      style = {
        ...style,
        ...backdrop,
        boxSizing: "border-box",
        padding: `${padTop}px ${padSide}px`,
        alignItems: vertical ? cross : "center",
      };
    }
  } else {
    // A row (or column) inside a capsule, centred on the hover spot. Drawn rolled out while open or while its
    // settings are worked on (shown), except for a moment just after switching to roll-out (hold).
    const out = !hold && (open || shown);
    const pw = boxW + padSide * 2;
    const ph = boxH + padTop * 2;
    const cx = (L.zl + L.zr) / 2;
    const cy = (L.zt + L.zb) / 2;
    const clampX = (v: number) => Math.min(Math.max(v, 4), L.W - pw - 4);
    const clampY = (v: number) => Math.min(Math.max(v, 4), L.H - ph - 4);
    const closed: Record<RollDir, string> = {
      down: "inset(0 0 100% 0)",
      up: "inset(100% 0 0 0)",
      right: "inset(0 100% 0 0)",
      left: "inset(0 0 0 100%)",
    };
    style = {
      ...style,
      boxSizing: "border-box",
      width: pw,
      height: ph,
      padding: `${padTop}px ${padSide}px`,
      alignItems: vertical ? cross : "center",
      ...backdrop,
      clipPath: out ? "inset(0 0 0 0)" : closed[s.rollDir],
      opacity: out ? 1 : 0,
      visibility: out ? "visible" : "hidden",
      pointerEvents: open ? "auto" : "none",
      transition: `clip-path .25s ease, opacity .2s ease, visibility 0s linear ${out ? 0 : 0.25}s`,
    };
    if (s.rollDir === "down" || s.rollDir === "up") {
      style.left = px(clampX(cx - pw / 2));
      style.top = px(s.rollDir === "down" ? L.zb + EDGE_GAP : L.zt - EDGE_GAP - ph);
    } else {
      style.top = px(clampY(cy - ph / 2));
      style.left = px(s.rollDir === "right" ? L.zr + EDGE_GAP : L.zl - EDGE_GAP - pw);
    }
  }

  // Always set (also at 0), so the dock slides back when Steam's menu closes instead of jumping.
  style = {
    ...style,
    // Dock Size: scaled from the corner the dock is anchored to (or, in hover mode, from the side facing
    // the hover spot), so a bigger dock grows away from its anchor and never over the screen edge.
    transform: `translateX(${px(menuShift)}px)${size !== 1 ? ` scale(${size})` : ""}`,
    willChange: "transform", // its own layer: redrawn on its own, not with whatever Steam redraws underneath
    transformOrigin: hover
      ? { down: "center top", up: "center bottom", right: "left center", left: "right center" }[s.rollDir]
      : `${/Right/.test(s.dockAnchor) ? "right" : "left"} ${/^top/.test(s.dockAnchor) ? "top" : "bottom"}`,
    transition: [style.transition, "transform .2s ease"].filter(Boolean).join(", "),
    // [features] while it is edited: nothing cut off (a held button is bigger), and no easing behind the pointer
    ...(edited ? { clipPath: "none", transition: "none" } : {}),
  };

  const noFocus = (e: { preventDefault: () => void }) => e.preventDefault();
  // ma-capsule: the dock has a backdrop (its buttons keep their own tint inside it)
  const cls = s.dockBackdrop ? "ma-capsule" : "";
  const panelProps = {
    "data-ma-dock": String(index), "data-passthru": hover ? undefined : "1", "data-vertical": s.dockVertical ? "1" : undefined,
    "data-bridge": s.dockGap === 0 ? "1" : undefined, "data-catch": s.dockBackdrop ? "1" : undefined,
    "data-stroke": s.dockStroke ? "1" : undefined, "data-ma-arrange": arranging ? "" : undefined, className: cls,
  };
  const buttons = customs.map((b) => (
    <button
      key={b.id}
      data-ma-b={b.id}
      className={`ma-btn ma-custom${!edited && (breathing === b.id || wholeDock) ? " ma-breathe" : ""}`}
      style={btnW(px(customW(b)))}
      {...tip.bind(customTip(b), s.dockVertical ? "beside" : "auto")}
      onMouseDown={noFocus}
      onClick={() => {
        tip.hide();
        if (b.action) runShortcut(b.action, doc);
        else pressKeys(b.keys).catch(() => {});
      }}
    >
      <span className="ma-bgl" />
      <span className="ma-hl" />
      <span className="ma-in">{customGlyph(b) ?? customLabel(b)}</span>
    </button>
  ));

  return (
    <>
      {hover && s.showZone && (
        <div
          style={{
            position: "fixed",
            left: L.zl,
            top: L.zt,
            width: s.zoneW,
            height: s.zoneH,
            border: "2px dashed rgba(255,255,255,0.6)",
            borderRadius: 6,
            pointerEvents: "none",
            zIndex: 2147483647,
          }}
        />
      )}
      {hover && s.tabShow && (
        // the visible tab on the hover spot (20j): the spot's size, the dock's tint (never fully see-through),
        // showing the roll-out direction, its name or nothing
        <button
          className="ma-btn ma-tab"
          data-ma-tab={String(index)}
          aria-label={`Roll out ${dockLabel(s, index)}`}
          style={
            {
              ...vars,
              ...tabVars,
              position: "fixed",
              left: px(L.zl),
              top: px(L.zt),
              width: px(s.zoneW),
              height: px(s.zoneH),
              zIndex: 2147483647,
              pointerEvents: "auto",
            } as unknown as CSSProperties
          }
          onMouseDown={noFocus}
          onClick={tabClick}
        >
          <span className="ma-bgl" />
          <span className="ma-hl" />
          <span className="ma-in" style={{ fontSize: 13, padding: "0 6px" }}>
            {s.tabIcon === "arrow"
              ? glyph(<path d={{ down: "M6 9l6 6 6-6", up: "M6 15l6-6 6 6", right: "M9 6l6 6-6 6", left: "M15 6l-6 6 6 6" }[s.rollDir]} strokeWidth={2.4} />)
              : s.tabIcon === "dock"
                ? dockLabel(s, index)
                : s.tabIcon === "name"
                  ? s.tabName.trim()
                  : null}
          </span>
        </button>
      )}
      {scroll ? (
        // [features] Dock Scrolling: the same buttons, in a frame of a set length
        <ScrollFrame dock={s} box={scroll} win={win} style={style} panelRef={panelRef} panelProps={panelProps} gap={gapPx} px={px}
          reveal={customs.some((b) => b.id === breathing) ? breathing : null} onMove={tip.hide}>
          {buttons}
        </ScrollFrame>
      ) : (
        <div ref={panelRef} {...panelProps} style={style}>
          {buttons}
          {empty && (
            <div className="ma-btn ma-custom ma-breathe ma-empty" style={btnW(px(EMPTY_DOCK_W))}>
              <span className="ma-in">{EMPTY_DOCK_TEXT}</span>
            </div>
          )}
        </div>
      )}
      {tip.el}
    </>
  );
};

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

// ---------- middle-mouse drag: slide a row like a finger on a touch screen ----------
// A plain middle click is left alone (Steam uses it to highlight a tile without opening it).
// Only once the mouse actually moves with the button held does the row start to slide, and from
// then on the release is swallowed so it can't highlight or open anything.

// The sideways-scrollable row under a point (looking through our own overlay), for the middle-drag.
function rowAt(doc: Document, win: Window, x: number, y: number): HTMLElement | null {
  for (const hit of doc.elementsFromPoint(x, y)) {
    if (hit.closest("[data-ma-root]")) continue;
    let el: HTMLElement | null = hit as HTMLElement;
    while (el && el !== doc.body) {
      if (isScroller(win, el, true)) return el;
      el = el.parentElement;
    }
    return null;
  }
  return null;
}

// Middle-mouse drag slides a row like a finger (with momentum). A plain middle click is passed
// through untouched; dragging starts after ~10 px, and its release is swallowed so nothing is opened.
const DRAG_START_PX = 10;

// ---------- releasing the selection when the wheel scrolls ----------
// Steam keeps its selected (focused) item in view: scroll the library with the wheel so that the
// selected game leaves the screen and Steam jerks the page back to it, again and again. When the
// wheel scrolls up or down, this lets go of the selection if it sits inside the area being scrolled
// (a middle or right click selects again as usual). Text fields are left alone. At most every 250 ms,
// and only on wheel events, so it costs nothing otherwise.
function useWheelRelease(doc: Document | null) {
  useSafeEffect(() => {
    const win = doc?.defaultView;
    if (!doc || !win) return undefined;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.shiftKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // sideways: handled by the row arrows
      if (Date.now() - last < 250) return;
      const a = doc.activeElement as HTMLElement | null;
      if (!a || a === doc.body || a.closest("[data-ma-root]")) return;
      if (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable) return;
      // only when the selection is inside something that scrolls up/down under the pointer
      const hit = doc.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      let el: HTMLElement | null = hit;
      let scroller: HTMLElement | null = null;
      while (el && el !== doc.body) {
        if (el.scrollHeight > el.clientHeight + 20) {
          const oy = win.getComputedStyle(el).overflowY;
          if (oy === "auto" || oy === "scroll" || oy === "overlay") {
            scroller = el;
            break;
          }
        }
        el = el.parentElement;
      }
      if (!scroller || !scroller.contains(a)) return;
      last = Date.now();
      a.blur();
    };
    win.addEventListener("wheel", onWheel, { capture: true, passive: true });
    return () => win.removeEventListener("wheel", onWheel, { capture: true } as EventListenerOptions);
  }, [doc]);
}

function useMiddleDrag(doc: Document | null, enabled: boolean) {
  useSafeEffect(() => {
    const win = doc?.defaultView;
    if (!doc || !win || !enabled) return undefined;
    let cand: HTMLElement | null = null; // row under a middle press that has not moved yet
    let row: HTMLElement | null = null; // row being dragged
    let pressing = false;
    let startX = 0;
    let startLeft = 0;
    let swallowUntil = 0;
    let raf = 0;
    let styled: { el: HTMLElement; snap: string; behavior: string } | null = null;
    const samples: { t: number; x: number }[] = [];

    const swallow = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };
    const unstyle = () => {
      if (styled) {
        styled.el.style.scrollSnapType = styled.snap;
        styled.el.style.scrollBehavior = styled.behavior;
        styled = null;
      }
    };
    const stopMomentum = () => {
      if (raf) win.cancelAnimationFrame(raf);
      raf = 0;
      if (!row) unstyle();
    };
    haltMomentum = stopMomentum;

    const startDrag = (el: HTMLElement) => {
      row = el;
      styled = { el, snap: el.style.scrollSnapType, behavior: el.style.scrollBehavior };
      el.style.scrollSnapType = "none"; // snapping and smooth scrolling would fight the drag
      el.style.scrollBehavior = "auto";
      const a = doc.activeElement as HTMLElement | null;
      if (a && a !== doc.body && el.contains(a)) a.blur(); // a highlight would be left behind as the row moves
    };
    const finish = () => {
      const r = row;
      if (pressing) freeze.until = Math.min(freeze.until, Date.now() + 250); // lift the press freeze shortly after release
      pressing = false;
      cand = null;
      row = null;
      if (!r) return;
      swallowUntil = Date.now() + 350;
      // coast a little after release, like a flicked finger
      let vel = 0;
      if (samples.length >= 2) {
        const first = samples[0];
        const last = samples[samples.length - 1];
        if (last.t - first.t > 0 && win.performance.now() - last.t < 100) {
          vel = (-(last.x - first.x) / (last.t - first.t)) * 16;
        }
      }
      if (Math.abs(vel) < 2) {
        unstyle();
        return;
      }
      const step = () => {
        const before = r.scrollLeft;
        r.scrollLeft = before + vel;
        vel *= 0.94;
        markRowActive(r, 1500);
        if (Math.abs(vel) > 0.5 && r.scrollLeft !== before) raf = win.requestAnimationFrame(step);
        else {
          raf = 0;
          unstyle();
        }
      };
      raf = win.requestAnimationFrame(step);
    };

    const onDown = (e: Event) => {
      const m = e as MouseEvent;
      if (oursAt(e.target)) return; // [features] a scrolling dock or an editor takes this drag itself
      if (m.button !== 1 || pressing) return; // (a press arrives as pointerdown and then mousedown)
      // look through whatever Steam puts over a row mid-animation, and remember the row we moved last
      const el = rowAt(doc, win, m.clientX, m.clientY) ?? activeRowAt(m.clientX, m.clientY);
      stopMomentum(); // grabbing a coasting row stops it
      if (!el) return;
      pressing = true;
      cand = el;
      // Steam selects the pressed tile and pulls it fully into view, which jerked the page and the
      // row. While the button is held the page cannot be moved up/down and Steam cannot move the
      // row: only our drag moves it (like Shift + wheel).
      if (e.type === "pointerdown" || !freeze.els.has(el)) {
        freezeFor(win, [...verticalScrollersOf(el).map((v) => [v, "y"] as [HTMLElement, "x" | "y"]), [el, "x"]], 60000);
      }
      startX = m.clientX;
      startLeft = el.scrollLeft;
      samples.length = 0;
      markRowActive(el);
    };
    const onMove = (e: MouseEvent) => {
      if (!pressing) return;
      if ((e.buttons & 4) === 0) {
        finish();
        return;
      }
      const dx = e.clientX - startX;
      if (!row) {
        // 10 px (was 5): a hand-held click often wobbles a few pixels, and a "drag" swallows the
        // release, which stopped plain middle clicks from highlighting a tile.
        if (Math.abs(dx) < DRAG_START_PX || !cand) return;
        startDrag(cand);
      }
      if (!row) return;
      row.scrollLeft = startLeft - dx;
      markRowActive(row);
      samples.push({ t: e.timeStamp, x: e.clientX });
      if (samples.length > 6) samples.shift();
    };
    const onUp = (e: Event) => {
      const m = e as MouseEvent;
      if (m.button !== 1) return;
      const swallowed = !!row || Date.now() < swallowUntil;
      if (swallowed) swallow(e); // after a drag, the release must do nothing
      if (pressing && (e.type === "pointerup" || e.type === "mouseup")) finish();
    };

    const down = ["pointerdown", "mousedown"];
    const up = ["pointerup", "mouseup", "auxclick", "click"];
    down.forEach((t) => win.addEventListener(t, onDown, true));
    up.forEach((t) => win.addEventListener(t, onUp, true));
    win.addEventListener("pointermove", onMove, true);
    win.addEventListener("mousemove", onMove, true);
    return () => {
      down.forEach((t) => win.removeEventListener(t, onDown, true));
      up.forEach((t) => win.removeEventListener(t, onUp, true));
      win.removeEventListener("pointermove", onMove, true);
      win.removeEventListener("mousemove", onMove, true);
      haltMomentum = () => {};
      row = null;
      stopMomentum();
      unstyle();
    };
  }, [doc, enabled]);
}

// ---------- hiding things while Steam's on-screen keyboard is up ----------
// WHY: the keyboard must always win over our buttons (they would sit on top of its keys).
// HOW: the keyboard counts as "up" when Steam's own flag says so (kbFlag) or a keyboard is visible
// in the page (keyboardInDom). While it is up the row arrows are hidden, and the dock is hidden only
// if it overlaps the keyboard (so it stays usable, e.g. to put the keyboard away). The clock button
// stays. If the flag says "up" but the keyboard's position is unknown, the dock hides to be safe.
// Each change is written to the plugin log ("overlay kb ...").
// (A third signal, "we just opened it and the text field still has focus", was removed: it kept the
// dock hidden after the keyboard had closed, until something else was clicked.)
// IN A GAME (22a): Steam gives every running game a window of its own ("SP Overlay: ..."), drawn over the game,
// with its own copy of our docks, its own keyboard manager and its own menus. When the keyboard is needed in the
// game that whole window is shown, docks included, though they cannot be used. So in a game's window, while the
// keyboard is up and neither the Steam menu nor Quick Access is open, every dock hides. Big Picture's own window
// (also while a game is still loading) always keeps the usual rule: hidden only where the keyboard covers it.
// A real log showed the main window's keyboard flag stays false for a game's keyboard, so there every Steam
// window's flag is read, and the page is always scanned too.

// Every Steam window instance: Big Picture's and the running games' overlay windows.
function steamInstances(): Rec[] {
  const out: Rec[] = [];
  try {
    const ws = (Router as unknown as { WindowStore?: Rec }).WindowStore;
    for (const v of [ws?.GamepadUIMainWindowInstance, ws?.SteamUIWindows, ws?.OverlayWindows]) {
      const list = v && typeof (v as Rec)[Symbol.iterator as unknown as string] === "function" ? Array.from(v as Iterable<Rec>) : [v as Rec];
      for (const x of list) if (x && typeof x === "object" && !out.includes(x)) out.push(x);
    }
  } catch {
    /* whatever was found */
  }
  return out;
}
function instanceWindow(inst: Rec): unknown {
  try {
    return inst.BrowserWindow ?? inst.m_BrowserWindow;
  } catch {
    return undefined;
  }
}
// Is this the window Steam draws over a running game (not Big Picture's own)?
function isGameWindow(win: Window): boolean {
  try {
    if (/^SP Overlay/i.test(win.document.title)) return true;
    const ws = (Router as unknown as { WindowStore?: Rec }).WindowStore;
    const list = ws?.OverlayWindows as Iterable<Rec> | undefined;
    return !!list && Array.from(list).some((x) => instanceWindow(x) === win);
  } catch {
    return false;
  }
}
// Which side menu is open in this window (0 none): its own menu store, else the main one's.
function sideMenuFor(win: Window): number {
  for (const inst of steamInstances()) {
    if (instanceWindow(inst) !== win) continue;
    const v = (inst.MenuStore as Rec | undefined)?.m_eOpenSideMenu;
    if (typeof v === "number" && v) return v;
  }
  return openSideMenu() ?? 0;
}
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

// The app id of the game that is running (0 if none), as Steam's own stores say.
function runningGameId(): number {
  try {
    const r = (Router as unknown as { MainRunningApp?: { appid?: number | string } }).MainRunningApp;
    const id = Number(r?.appid ?? 0);
    if (id) return id;
  } catch {
    /* next */
  }
  try {
    const st = (window as unknown as { SteamUIStore?: { MainRunningAppID?: number | string } }).SteamUIStore;
    return Number(st?.MainRunningAppID ?? 0) || 0;
  } catch {
    return 0;
  }
}
// Steam's current page in its main window (for the log).
function steamPath(): string {
  try {
    return (
      (Router as unknown as {
        WindowStore?: { GamepadUIMainWindowInstance?: { m_history?: { location?: { pathname?: string } } } };
      }).WindowStore?.GamepadUIMainWindowInstance?.m_history?.location?.pathname ?? ""
    );
  } catch {
    return "";
  }
}

// The on-screen rectangle of Steam's keyboard in this document, or null if none is visible.
// Two ways, because Steam's class names are hashed and only partly readable:
//  1. an element whose class mentions the virtual keyboard;
//  2. probing a few points along the bottom of the screen (where the keyboard appears) and
//     looking for any element there, or a near ancestor, whose class mentions "keyboard".
function keyboardInDom(doc: Document, win: Window): DOMRect | null {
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
function followKbFlag(vkm: Rec | undefined, f: () => void): (() => void) | null {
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
const KB_GONE_WAIT = 700; // ms: after a game's keyboard goes, Steam's window still shows while it fades away

// Diagnostics: the class names of what sits at the bottom centre of the screen (where Steam's
// keyboard appears), so its real class names can be read from the log after it was opened.
function bottomStack(doc: Document, win: Window): string {
  try {
    return doc
      .elementsFromPoint(win.innerWidth / 2, win.innerHeight - 40)
      .filter((e) => !e.closest("[data-ma-root]"))
      .slice(0, 5)
      .map((e) => `${e.tagName}.${String((e as HTMLElement).className).slice(0, 60)}`)
      .join(" | ");
  } catch {
    return "?";
  }
}

const lastDockRects: (DOMRect | null)[] = [null, null, null, null]; // where each dock was last seen (to test overlap while it is hidden)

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
  const busy = !!edit.use(); // [features] a dock is being edited on screen: the arrows and clock button wait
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
            {!busy && <ClockButton doc={doc} />}
            <AccessibilityShortcut doc={doc} />
            {!hidden && !busy && <HoverArrows doc={doc} />}
            {s.docks.map((d, i) => (dockHidden[i] && !busy ? null : <Dock key={`dock-${d.id}`} doc={doc} index={i} />))}
            <EditLayer doc={doc} />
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

// What is being worked on in the settings (hovered, or focused with a controller): a custom button's id
// (that dock button breathes), or "dock:<id>" for a whole dock's bar (every
// button of that dock breathes). A dock in hover mode rolls out meanwhile, so the user can see it.
let breatheId: string | null = null;
const breatheSignal = makeSignal();
function setBreathe(id: string | null) {
  if (breatheId === id) return;
  breatheId = id;
  breatheSignal.notify();
}
// The dock whose settings are being worked on (pointer or controller focus anywhere in them): if it
// rolls out on hover, it stays rolled out meanwhile so edits can be seen as they happen. No breathing.
// It lingers a moment after the pointer leaves (a dropdown's list opening elsewhere, a quick slip).
let peekId: string | null = null;
let peekTimer = 0;
const peekSignal = makeSignal();
function peekDockSoon(id: string | null) {
  window.clearTimeout(peekTimer);
  const set = (v: string | null) => {
    if (peekId === v) return;
    peekId = v;
    peekSignal.notify();
  };
  if (id) set(id);
  else peekTimer = window.setTimeout(() => set(null), 1000);
}
const usePeek = (): string | null => useSignal(peekSignal, () => peekId);
// A dock's bar waits half a second before its dock starts breathing (custom buttons start at once).
let dockBreatheTimer = 0;
let dockBreatheWant: string | null = null; // what the timer above will start (called often while the pointer moves)
function breatheDockSoon(id: string | null) {
  if (id && (id === dockBreatheWant || id === breatheId)) return; // already breathing or about to
  window.clearTimeout(dockBreatheTimer);
  dockBreatheWant = id;
  if (id) dockBreatheTimer = window.setTimeout(() => setBreathe(id), 500);
  else if (breatheId?.startsWith("dock:")) setBreathe(null);
}
const useBreathe = (): string | null => useSignal(breatheSignal, () => breatheId);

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
  // (at most 200 marks: on a long slider the default's mark is then within half a percent of its exact spot)
  const spacing = Math.max(gcd(tick - min, max - min) || max - min || 1, (max - min) / 200);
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
// with no dividers between them.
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
const OPEN_ROOM = 31; // px, from an open group's last row (or closing line) to the next bar or button
// The lowest / highest thing really drawn in `el` (its buttons and innermost parts), leaving out padding.
function drawnEdge(el: Element, side: "top" | "bottom"): number | null {
  let edge: number | null = null;
  for (const e of [el, ...Array.from(el.querySelectorAll("*"))]) {
    if ((e.tagName !== "BUTTON" && e.children.length) || e.hasAttribute("data-ma-room")) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (edge === null || (side === "top" ? r.top < edge : r.bottom > edge)) edge = r[side];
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
        const top = next && drawnEdge(next, "top");
        if (top === null || top === undefined) return;
        let from = lineRef.current?.getBoundingClientRect().bottom;
        const box = bodyRef.current;
        const rows = box?.firstElementChild?.firstElementChild ?? null; // laid out in full even while the box slides
        if (from === undefined) {
          if (!box || !rows) return;
          let last = rows.lastElementChild;
          while (last && last.getBoundingClientRect().height < 1) last = last.previousElementSibling;
          const end = last && drawnEdge(last, "bottom");
          if (end === null) return;
          from = box.getBoundingClientRect().bottom - (rows.getBoundingClientRect().bottom - end);
        }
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
                // a little room after an open inner group's last row, so the next group's bar reads as a new group
                <div style={{ paddingBottom: 12 }}>{withoutLastLine(children)}</div>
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
  const reach = placeLimits(); // [features] how far the distance sliders go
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
              <Collapsible title="Dock Location" id={`${idp}loc`} nested closes={[`${idp}app`, `${idp}scroll`, `${idp}custom`]}>
                {moveDockRow(s) /* [features] */}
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
                    max={reach.x}
                    step={placeStep()}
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
                    max={reach.y}
                    step={1}
                    showValue
                    onChange={(v) => upd({ dockY: v })}
                  />
                </PanelSectionRow>
              </Collapsible>
              {/* Simple view (20k): Button Tint, Button Opacity, Apply a Stroke Around Buttons, Dock Backdrop and its
                  Backdrop Tint. "Advanced Appearance Settings" adds Backdrop Opacity and everything else; the roll-out
                  options come last. */}
              <Collapsible title="Dock Appearance" id={`${idp}app`} nested closes={[`${idp}loc`, `${idp}scroll`, `${idp}custom`]}>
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
              {FEATURES.scrollDock && (
                // [features]
                <ScrollSettingsArea id={s.id}>
                <Collapsible title="Dock Scrolling" id={`${idp}scroll`} nested closes={[`${idp}loc`, `${idp}app`, `${idp}custom`]}>
                  {scrollSettings(s, upd)}
                </Collapsible>
                </ScrollSettingsArea>
              )}
              <div data-ma-custom-group="">
              <Collapsible title="Custom Buttons" id={`${idp}custom`} nested closes={[`${idp}loc`, `${idp}app`, `${idp}scroll`]}>
              {arrangeRow(s) /* [features] */}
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
              {s.customButtons.length < maxButtons(s) && (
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

// "Reset All Settings to Default" (Help): asks first in Steam's own dialog ("Yes" / "Cancel"); without that
// dialog the button asks for a second click instead. Everything goes back to a fresh install's settings.
async function resetAllSettings() {
  const s = await resetSettingsCall();
  current = { ...DEFAULTS, ...s };
  openGroups.clear();
  advancedShown.clear();
  rolloutShown.clear();
  collapseAll();
  settingsSignal.notify();
  logDebug("all settings reset to their defaults").catch(() => {});
}
const RESET_QUESTION = "Are you sure? This will delete all user customizations and settings";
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
                  strTitle="Reset All Settings to Default"
                  strDescription={RESET_QUESTION}
                  strOKButtonText="Yes"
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

// [features] Everything src/features/ needs from this file.
setKit({
  docks: () => current.docks.map((_, i) => dockCfg(current, i)!),
  dockName: (i) => dockLabel(dockCfg(current, i), i),
  saveDock: (i, patch) => updateDock(i, patch as Partial<DockCfg>),
  mainWindow: () => mainDocument()?.defaultView ?? null,
  leavePanel: () => {
    breatheDockSoon(null);
    setBreathe(null);
    peekDockSoon(null);
    armScrollGuard(mainDocument(), true);
    callIf(Navigation, "CloseSideMenus");
  },
  backToPanel: openPluginPanel,
  log: (msg) => void logDebug(msg).catch(() => {}),
  ui: { Row: PanelSectionRow, Button: ButtonItem, Toggle: ToggleField, Dropdown: BelowDropdown, Slider: TickSlider },
});

export default definePlugin(() => {
  getPluginName()
    .then((n) => {
      if (n) {
        pluginName = n;
        settingsSignal.notify();
      }
    })
    .catch(() => {});
  getSettings()
    .then((s) => {
      const merged: Settings = { ...DEFAULTS, ...s };
      current = merged;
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
