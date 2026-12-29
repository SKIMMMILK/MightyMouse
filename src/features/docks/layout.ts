// How a dock's buttons are laid out, and docks with nothing in them.
import { DOCK_DEFAULTS, DockCfg, Settings } from "../../core/settings";

// Where the dock's hover zone sits, from the corner/offset settings and the window size.
export function layout(s: DockCfg, win: Window) {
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

// A dock: a row or column of the user's buttons (key presses and Steam shortcuts).
// Always visible, or (hover mode) rolled out from a hot zone. Also does its OWN hit-testing for the
// case where Steam's left-hand panel is in front of the dock for input although it is drawn behind it.
// A switched-off stand-in for a dock that does not exist (keeps the hooks below unconditional).
export const NO_DOCK: DockCfg = { ...DOCK_DEFAULTS, id: "", dockEnabled: false, customButtons: [] };
// What an empty dock shows (breathing, where its buttons will go) while its settings are hovered or focused.
export const EMPTY_DOCK_TEXT = "Add buttons to this custom dock";
export const EMPTY_DOCK_W = 24 + EMPTY_DOCK_TEXT.length * 7;

// The Dock section's switch (docksAll): off hides every dock (and its settings).
export const docksShown = (st: Settings) => st.docksAll;

export const lastDockRects: (DOMRect | null)[] = [null, null, null, null]; // where each dock was last seen (to test overlap while it is hidden)
