// The one doorway between this folder and the rest of the plugin (docks and panel use this folder, so it cannot
// import them back). Nothing in here imports anything outside it except core/scroll-config.ts:
// everything a feature needs from it is listed in `Kit` and handed over once, by setKit() in index.tsx. If
// something is renamed or rebuilt there, only that hand-over changes, never the features.
import { useEffect, useState } from "react";
import type { ScrollCfg } from "../../core/scroll-config";

export type Anchor = "topRight" | "topLeft" | "bottomRight" | "bottomLeft";
// The dock options the features read (DockCfg in core/settings.ts has these and more).
export type DockLike = ScrollCfg & {
  id: string;
  customButtons: { id: string }[];
  dockAnchor: Anchor;
  dockX: number;
  dockY: number;
  dockMode: "always" | "hover";
  rollDir: "down" | "up" | "left" | "right";
  zoneW: number;
  zoneH: number;
  dockVertical: boolean;
  dockAlign: "start" | "center" | "end";
  dockScale: number;
  dockBackdrop: boolean;
  dockStroke: boolean;
};
export type Kit = {
  docks: () => DockLike[]; // every dock, in the panel's order
  dockName: (index: number) => string;
  saveDock: (index: number, patch: Partial<DockLike>) => void; // changes and saves options of one dock
  mainWindow: () => Window | null; // Steam's main window (from the settings panel, which has its own)
  leavePanel: () => void; // closes the Quick Access Menu, so the whole screen can be worked on
  backToPanel: () => void; // opens it again on this plugin
  log: (msg: string) => void;
  // the panel's own rows, so the features' settings look and behave like all others
  ui: { Row: any; Button: any; Toggle: any; Dropdown: any; Slider: any };
};
let kitNow: Kit | null = null;
export const setKit = (k: Kit) => {
  kitNow = k;
};
export const kit = (): Kit => kitNow!;

// A value kept outside React that components follow.
export type Store<T> = { get: () => T; set: (v: T) => void; use: () => T };
export function makeStore<T>(first: T): Store<T> {
  let value = first;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set: (v) => {
      if (Object.is(v, value)) return;
      value = v;
      Array.from(subs).forEach((f) => f());
    },
    use: () => {
      const [, draw] = useState(0);
      const seen = value;
      useEffect(() => {
        const f = () => draw((n) => n + 1);
        subs.add(f);
        if (!Object.is(seen, value)) f(); // changed between drawing and here
        return () => {
          subs.delete(f);
        };
      }, []);
      return value;
    },
  };
}

// The window's exact size (innerWidth / innerHeight are rounded to whole pixels).
export const screenOf = (win: Window) => ({
  W: win.visualViewport?.width || win.innerWidth,
  H: win.visualViewport?.height || win.innerHeight,
});
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const TOP = 2147483647; // the highest z-index there is (the docks use it)
