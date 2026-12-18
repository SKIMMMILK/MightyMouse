const listeners = {};
export const callable = (n) => async (...a) => { (window.__calls = window.__calls || []).push([n, a]); if (n === "get_settings") return window.__settings || {}; if (n === "get_plugin_name") return "Mighty Mouse"; if (window.__ret && n in window.__ret) return window.__ret[n]; return true; };
export const addEventListener = (n, f) => { listeners[n] = f; return f; };
export const removeEventListener = () => {};
export const definePlugin = (f) => f();
export const routerHook = { addGlobalComponent(n, c) { window.__overlay = c; }, removeGlobalComponent() {} };
export const toaster = { toast(t) { (window.__toasts = window.__toasts || []).push(t); } };
