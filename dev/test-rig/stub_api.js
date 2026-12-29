const listeners = {};
// Test settings may describe docks the old way (the first dock's options at the top level, with its built-in
// Quick Access / keyboard / scroll buttons, and "extraDocks"); turn them into the dock list as main.py does
// for old settings files (_docks_from_old), so older tests keep setting up the same docks.
const DOCK_KEYS = ["dockEnabled", "customButtons", "dockGhost", "dockShade", "dockIntensity", "buttonOpacity", "dockMode", "dockAnchor", "dockX", "dockY", "rollDir", "rollDelay", "zoneW", "zoneH", "showZone", "dockName", "dockVertical", "dockAlign", "dockScale", "dockGap", "dockBackdrop", "backdropShade", "backdropTransparency", "dockUniform", "dockStroke"];
const OLD_ONLY = ["dockArrows", "qamButton", "dockOsk", "extraDocks"];
function toDocks(s) {
  if (!s || "docks" in s || ![...DOCK_KEYS, ...OLD_ONLY].some((k) => k in s)) return s || {};
  const out = {}; for (const k in s) if (!DOCK_KEYS.includes(k) && !OLD_ONLY.includes(k)) out[k] = s[k];
  const b = (action, id) => ({ id, label: "", keys: [], action });
  const arrows = s.dockArrows !== false;
  const built = [];
  if (arrows) built.push(b("scroll-left", "scrl-l"));
  if (s.qamButton !== false) built.push(b("qam", "qam-btn"));
  if (arrows) built.push(b("scroll-right", "scrl-r"));
  if (s.dockOsk !== false) built.push(b("osk", "osk-btn"));
  const first = { id: "main", dockShade: "dark", dockIntensity: 5, dockAnchor: "bottomLeft", dockX: 240, dockY: 1 };
  for (const k of DOCK_KEYS) if (k in s) first[k] = s[k];
  first.dockName = s.dockName || "Main Dock";
  first.customButtons = [...built, ...(s.customButtons || [])];
  const extras = (s.extraDocks || []).map((d) => { const x = { ...d }; const bi = []; if (x.qamButton) bi.push(b("qam", "qam-btn")); if (x.dockOsk) bi.push(b("osk", "osk-btn")); delete x.qamButton; delete x.dockOsk; delete x.dockArrows; x.customButtons = [...bi, ...(x.customButtons || [])]; return x; });
  out.docks = [first, ...extras];
  if (!extras.length) out.docksAll = true; // the old master switch only counted with more than one dock
  return out;
}
export const callable = (n) => async (...a) => { (window.__calls = window.__calls || []).push([n, a]); if (n === "get_settings") return toDocks(window.__settings); if (n === "get_plugin_name") return window.__pluginName || "Mighty Mouse"; if (window.__ret && n in window.__ret) return window.__ret[n]; return true; };
export const addEventListener = (n, f) => { listeners[n] = f; return f; };
export const removeEventListener = () => {};
export const definePlugin = (f) => f();
export const routerHook = { addGlobalComponent(n, c) { window.__overlay = c; }, removeGlobalComponent() {} };
export const toaster = { toast(t) { (window.__toasts = window.__toasts || []).push(t); } };
