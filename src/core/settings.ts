// The settings: their types and defaults, the saved values in use (`current`), and reading and changing them.
// A setting has to be added both here and in main.py (ARCHITECTURE.md, "Settings").
import { callable } from "@decky/api";
import { SCROLL_DEFAULTS, ScrollCfg } from "./scroll-config";
import { makeSignal, useSignal } from "./signals";

// Which screen corner the dock is measured from.
export type Anchor = "topRight" | "topLeft" | "bottomRight" | "bottomLeft";
// Direction the hover-mode capsule rolls out in.
export type RollDir = "down" | "up" | "left" | "right";
type DockAlign = "start" | "center" | "end";

// One user-made dock button: an id, optional text, and the Linux key names it presses.
// action: a SHORTCUTS id (then keys are unused); custom: the keys were chosen with "Custom Keys" (listened),
// not from the system/media list, so the Action list shows "Custom Keys" even if they match a listed key.
export type CustomButton = { id: string; label: string; keys: string[]; action?: string; custom?: boolean };
// What a mouse-button chord does: Steam menu, Quick Access, Escape, custom keys, or nothing.
export type ChordAction = "menu" | "qam" | "esc" | "custom" | "empty";

// Every user setting. The backend (main.py) stores them; DEFAULTS below must stay in sync with
// DEFAULTS in main.py (the backend only keeps keys it knows about).
export type Settings = {
  arrows: boolean; // hover arrows on game rows
  arrowsAll: boolean; // arrows on every scrollable row on screen, not only the hovered one
  docksAll: boolean; // the Dock section's switch: off hides every dock and its settings
  docks: DockCfg[]; // every dock (at most MAX_DOCKS), in the panel's order; see DockCfg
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

// ---- dock defaults (used by DEFAULTS below; the docks themselves are in features/docks/) ----
// The usual Distance from Top/Bottom Edge for each corner, shown as the slider's Default marker (and what its
// reset goes back to), measured on a Legion Go so the dock's buttons line up with Steam's bars: 5 from the top,
// 1 from the bottom. Switching corners keeps the user's distance; only the marker moves.
export const TOP_BOTTOM_DEFAULT: Record<Anchor, number> = { topLeft: 5, topRight: 5, bottomLeft: 1, bottomRight: 1 };
// The usual Distance from Side Edge for each corner (Default marker / reset, as above). Bottom left: clear of
// Steam's left-hand menu. Top left: also clear of the plugin's own settings panel when it is open (310). Top
// right: clear of the top bar's icons. Bottom right: clear of the button prompts.
export const SIDE_EDGE_DEFAULT: Record<Anchor, number> = { topLeft: 310, bottomLeft: 240, topRight: 390, bottomRight: 575 };
// A dock added to a corner starts at that corner's defaults; if a dock already sits exactly there, the new one
// goes 40 further from the top/bottom edge (then 80...). A dock the user has moved does not count.
export const NEW_DOCK_STEP = 40;
// Options a dock starts with (and that fill in any option a saved dock lacks).
export const DOCK_DEFAULTS: Omit<DockCfg, "id"> = {
  dockEnabled: true, customButtons: [], dockShade: "light", buttonOpacity: 0,
  dockMode: "always", dockAnchor: "topRight", dockX: SIDE_EDGE_DEFAULT.topRight, dockY: TOP_BOTTOM_DEFAULT.topRight,
  rollDir: "down", rollDelay: 1000, zoneW: 120, zoneH: 40, showZone: false, dockName: "", dockVertical: false,
  dockAlign: "start", dockScale: 100, dockGap: 0, dockBackdrop: false, backdropShade: "dark", backdropTransparency: 8,
  dockUniform: false, dockStroke: false, tabShow: false, tabIcon: "arrow", tabName: "", tabShade: "light", tabOpacity: 60, rollClick: false,
  ...SCROLL_DEFAULTS, // [features]
};
// Button Opacity's default mark for a roll-out dock (its buttons only show while rolled out, so they are made
// visible by default there); always-visible docks: DOCK_DEFAULTS.buttonOpacity (0).
export const ROLLOUT_BUTTON_OPACITY = 80;
// The dock a fresh install starts with (also in main.py): bottom left, Home, Library, Quick Access, Keyboard.
export const MAIN_DOCK: DockCfg = {
  ...DOCK_DEFAULTS, id: "main", dockName: "Main Dock", dockShade: "light", buttonOpacity: 0,
  dockAnchor: "bottomLeft", dockX: SIDE_EDGE_DEFAULT.bottomLeft, dockY: TOP_BOTTOM_DEFAULT.bottomLeft,
  customButtons: ["home", "library", "qam", "osk"].map((action) => ({ id: action, label: "", keys: [], action })),
};
// Default values, used until the backend answers and for any key a saved file lacks.
export const DEFAULTS: Settings = {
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
export const getSettings = callable<[], Settings>("get_settings");
export const resetSettingsCall = callable<[], Settings>("reset_settings");
const setSettings = callable<[settings: Partial<Settings>], Settings>("set_settings");

// The live settings object. Kept in module scope (not React state) so the overlay, the settings
// panel and non-React code all read the same values; `settingsSignal` tells React components to re-render.
export let current: Settings = { ...DEFAULTS };
// Other files cannot assign to `current` themselves (imports are read-only).
export function setCurrent(next: Settings) {
  current = next;
}
// Display name; replaced by the name in plugin.json once the backend answers, so a rename follows.
export let pluginName = "Mighty Mouse"; // replaced by the name in plugin.json once the backend answers
export function setPluginName(name: string) {
  pluginName = name;
}
// Fires when the settings (or the plugin's name) change (see useSettings).
export const settingsSignal = makeSignal();

// Every dock is the same kind of thing: an entry in settings.docks with these options and its own buttons
// (the first dock is no different; any dock can be removed). One component draws any dock and one settings
// block edits any dock. DOCK_KEYS / DOCK_DEFAULTS / MAIN_DOCK are mirrored in main.py.
export type DockCfg = ScrollCfg & { // [features] ScrollCfg: Dock Scrolling's options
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
export const MAX_DOCKS = 4;
export const MAX_CUSTOM_BUTTONS = 20;
// The options of dock number `index` (0 = the first in the list), or null if there is no such dock.
export function dockCfg(s: Settings, index: number): DockCfg | null {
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
export const DOCK_NAME_MAX = 17;
export const dockLabel = (c: DockCfg | null, index: number) =>
  (c?.dockName ?? "").trim().slice(0, DOCK_NAME_MAX).trim() || `Dock ${index + 1}`;
// Changes options of one dock.
export function updateDock(index: number, patch: Partial<DockCfg>) {
  update({ docks: current.docks.map((d, i) => (i === index ? { ...d, ...patch } : d)) });
}

// Applies a settings change immediately in the UI, then saves it through the backend.
export function update(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  settingsSignal.notify();
  setSettings(patch).catch(() => {});
}

// React hook: returns the current settings and re-renders the component when they change.
export function useSettings(): Settings {
  useSignal(settingsSignal); // the version: the plugin's name changing draws again too
  return current;
}
