// Showing which dock is being edited in the settings: breathing (a soft pulse) and peeking (a roll-out dock shown).
import { makeSignal, useSignal } from "../../core/signals";

// What is being worked on in the settings (hovered, or focused with a controller): a custom button's id
// (that dock button breathes), or "dock:<id>" for a whole dock's bar (every
// button of that dock breathes). A dock in hover mode rolls out meanwhile, so the user can see it.
let breatheId: string | null = null;
const breatheSignal = makeSignal();
export function setBreathe(id: string | null) {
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
export function peekDockSoon(id: string | null) {
  window.clearTimeout(peekTimer);
  const set = (v: string | null) => {
    if (peekId === v) return;
    peekId = v;
    peekSignal.notify();
  };
  if (id) set(id);
  else peekTimer = window.setTimeout(() => set(null), 1000);
}
export const usePeek = (): string | null => useSignal(peekSignal, () => peekId);
// A dock's bar waits half a second before its dock starts breathing (custom buttons start at once).
let dockBreatheTimer = 0;
let dockBreatheWant: string | null = null; // what the timer above will start (called often while the pointer moves)
export function breatheDockSoon(id: string | null) {
  if (id && (id === dockBreatheWant || id === breatheId)) return; // already breathing or about to
  window.clearTimeout(dockBreatheTimer);
  dockBreatheWant = id;
  if (id) dockBreatheTimer = window.setTimeout(() => setBreathe(id), 500);
  else if (breatheId?.startsWith("dock:")) setBreathe(null);
}
export const useBreathe = (): string | null => useSignal(breatheSignal, () => breatheId);
