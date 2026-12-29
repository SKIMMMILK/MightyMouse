// Which groups of the settings panel are open.
import { makeSignal, useSignal } from "../core/signals";

// Which collapsible groups are open. Kept for the session (until Big Picture / the plugin restarts),
// so leaving the panel and coming back finds every group as it was left. After a restart every
// section and subsection starts closed.
export const openGroups = new Set<string>();
// Collapsing from a button: every group whose id matches shuts (all of them for "Collapse All
// Sections"), including ones not on screen right now. Groups inside keep their own open / shut state.
export type KeyMatch = (key: string) => boolean;
export const collapseListeners = new Set<(match: KeyMatch) => void>();
export function collapseAll(match: KeyMatch = () => true) {
  for (const k of Array.from(openGroups)) if (match(k)) openGroups.delete(k);
  collapseListeners.forEach((f) => f(match));
}
// Groups open on screen right now, by id (a group inside a shut group is not on screen), so each
// "Collapse ..." button is only offered while there is something for it to collapse.
export const openNow = new Map<object, string>();
const openNowSignal = makeSignal();
export const openNowChanged = () => openNowSignal.notify();
export const useAnyOpen = (match: KeyMatch = () => true): boolean =>
  useSignal(openNowSignal, () => Array.from(openNow.values()).some((k) => match(k)));

// The main sections: opening one shuts the others.
export const SECTION_IDS = ["sec:Clock", "sec:Enhanced UI Navigation", "sec:In-Game Steam Menu", "sec:On-Screen Keyboard", "sec:Dock"];
