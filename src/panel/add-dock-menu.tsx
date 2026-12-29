// "Add a Dock": choosing a template or a dock to copy.
import * as DeckyUI from "@decky/ui";
import { FC, ReactNode } from "react";
import { logDebug } from "../core/backend";
import {
  Anchor, current, DOCK_NAME_MAX, dockCfg, DockCfg, dockLabel, MAX_CUSTOM_BUTTONS, MAX_DOCKS, NEW_DOCK_STEP, update,
} from "../core/settings";
import {
  DEFAULT_DOCK_TEMPLATE, DOCK_TEMPLATES, DockTemplate, freeDockY, newDock, newId,
} from "../features/docks/new-dock";
import { collapseAll, openGroups } from "./open-groups";

// "Copy an Existing Dock": an exact copy of dock `index`, 40 further from its top/bottom edge (and 40 more
// while another dock sits exactly there), named after it with (1), (2)...
export function copyDock(index: number) {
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
export const COPY_DOCK_TITLE = "Copy an Existing Dock";
export function popupMenu(target: EventTarget | undefined, title: string, items: { label: string; run: () => void }[]): boolean {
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
export const dockChoices = () => current.docks.map((d, i) => ({ index: i, label: dockLabel(d, i) }));
// After a template is chosen: "Location", the four corners (in the Dock Corner list's order).
export const LOCATION_TITLE = "Location";
export const CORNERS: { data: Anchor; label: string }[] = [
  { data: "topLeft", label: "Top Left" },
  { data: "topRight", label: "Top Right" },
  { data: "bottomLeft", label: "Bottom Left" },
  { data: "bottomRight", label: "Bottom Right" },
];
// Opens a second menu a moment after the first one closes on selection.
const thenMenu = (target: EventTarget | undefined, title: string, items: { label: string; run: () => void }[]) => () =>
  window.setTimeout(() => popupMenu(target, title, items), 80);
export function showTemplateMenu(target?: EventTarget): boolean {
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
export function addDock(t: DockTemplate, corner: Anchor) {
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
