// The scrolling dock's options (part of every dock's settings; mirrored in main.py, FEATURE_DOCK_DEFAULTS).
export type ScrollCfg = {
  dockScroll: boolean; // "Scrolling Dock"
  scrollLength: number; // "Dock Length": px along the dock at 100 % size, end arrows included, backdrop padding not
  scrollLoop: boolean; // comes back around (carousel) instead of having a start and an end
  scrollEdge: "shelf" | "fade"; // buttons slide under the ends, or fade out toward them
  scrollArrows: boolean; // arrows at the ends
  scrollTrack: "none" | "before" | "after"; // the trackbar: above / below a row, left / right of a column
};
export const SCROLL_DEFAULTS: ScrollCfg = {
  dockScroll: false, scrollLength: 240, scrollLoop: false, scrollEdge: "fade", scrollArrows: true, scrollTrack: "before",
};
export const SCROLL_MIN = 120; // shortest Dock Length
export const MAX_SCROLL_BUTTONS = 50; // a scrolling dock holds more buttons than an ordinary one (also in main.py)
