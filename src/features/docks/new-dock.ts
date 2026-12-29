// Making a dock: free positions, and the ready-made templates.
import { isScrolling } from "../experimental";
import { MAX_SCROLL_BUTTONS } from "../../core/scroll-config";
import {
  Anchor, current, DOCK_DEFAULTS, DockCfg, MAIN_DOCK, MAX_CUSTOM_BUTTONS, NEW_DOCK_STEP, SIDE_EDGE_DEFAULT,
  TOP_BOTTOM_DEFAULT,
} from "../../core/settings";

export const maxButtons = (d: DockCfg) => (isScrolling(d) ? MAX_SCROLL_BUTTONS : MAX_CUSTOM_BUTTONS); // [features]
// The first free Distance from Top/Bottom Edge from `y` on, in steps of 40, where no dock already sits exactly
// at (corner, x, y). Used for new docks and copies alike.
export function freeDockY(corner: Anchor, x: number, y: number): number {
  while (y < 200 && current.docks.some((d) => d.dockAnchor === corner && d.dockX === x && d.dockY === y)) y += NEW_DOCK_STEP;
  return Math.min(y, 200);
}
// Where a dock added to `corner` starts: that corner's defaults, 40 further while the spot is taken.
function newDockPos(corner: Anchor): { dockX: number; dockY: number } {
  const dockX = SIDE_EDGE_DEFAULT[corner];
  return { dockX, dockY: freeDockY(corner, dockX, TOP_BOTTOM_DEFAULT[corner]) };
}
export const newId = () => Math.random().toString(36).slice(2, 10);
// A new, empty dock in `corner` (it shows once it has a button).
export function newDock(corner: Anchor): DockCfg {
  const d: DockCfg = { ...DOCK_DEFAULTS, id: newId().slice(0, 6), dockAnchor: corner, ...newDockPos(corner) };
  // a roll-out dock rolls toward the screen from its corner (as when switching a dock to roll-out)
  if (d.dockMode === "hover") d.rollDir = corner.startsWith("top") ? "down" : "up";
  return d;
}

// Ready-made docks offered by "Add another Dock". The template's name becomes the dock's name; its
// buttons are ordinary custom buttons that can be moved, changed or removed like any other.
// A button is a shortcut id (see SHORTCUTS) or a list of keys (see PRESETS).
// look: other dock settings the template sets (anything not given keeps the new-dock defaults).
export type DockTemplate = { title: string; name: string; note: string; buttons: (string | string[])[]; look?: Partial<DockCfg> };
// "Default Dock" is the dock a fresh install starts with, taken from MAIN_DOCK itself, so any later change to
// the first-launch dock (its look or its buttons) changes this template too. Only its place comes from the
// Location step, as for every template.
export const DEFAULT_DOCK_TEMPLATE: DockTemplate = (() => {
  const { id: _id, dockName, dockAnchor: _a, dockX: _x, dockY: _y, customButtons, ...look } = MAIN_DOCK;
  return {
    title: "Default Dock",
    name: dockName,
    note: "The dock Mighty Mouse starts with",
    buttons: customButtons.map((b) => b.action ?? b.keys),
    look,
  };
})();
export const DOCK_TEMPLATES: DockTemplate[] = [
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
