import * as React from "react";
const D = (p) => React.createElement("div", { "data-label": typeof p.label === "string" ? p.label : "", "data-reset": p.resetValue, "data-value": p.value }, p.children);
export const ButtonItem = (p) => React.createElement("button", { className: "bi", onClick: p.onClick }, p.children);
export const PanelSection = (p) => React.createElement("div", { className: "ps", style: { padding: "18px 0 18px" } }, p.title ? React.createElement("div", { className: "pst", style: { fontSize: "14px", fontWeight: 700, padding: "14px 0 6px", textTransform: "uppercase" } }, p.title) : null, p.children);
export const PanelSectionRow = (p) => React.createElement("div", { "data-label": "", className: "psr" }, p.children);
export const _unusedD = D, SliderField = D, TextField = D, ToggleField = D, DropdownItem = (p) => React.createElement("div", {"data-sel": String(p.selectedOption), "data-dd": p.layout || "none", "data-w": p.childrenContainerWidth || "", "data-opts": JSON.stringify((p.rgOptions||[]).map(o=>o.label))}, p.label);
const __rec = (n) => (...a) => { (window.__nav = window.__nav || []).push(n + "(" + a.map((x) => JSON.stringify(x)).join(",") + ")"); };
export const Navigation = { OpenQuickAccessMenu(...a) { window.__qam = (window.__qam || 0) + 1; __rec("OpenQuickAccessMenu")(...a); }, OpenMainMenu: __rec("OpenMainMenu"), CloseSideMenus() { window.__closed = (window.__closed || 0) + 1; __rec("CloseSideMenus")(); }, Navigate: __rec("Navigate"), NavigateBack: __rec("NavigateBack"), NavigateToChat: __rec("NavigateToChat"), NavigateToSteamWeb: __rec("NavigateToSteamWeb"), OpenPowerMenu: __rec("OpenPowerMenu") };
export const Router = { WindowStore: { GamepadUIMainWindowInstance: { MenuStore: { m_eOpenSideMenu: 0 } } } };
window.__router = Router;
export const staticClasses = { Title: "t", PanelSectionTitle: "pst" };

export const DialogButton = (p) => React.createElement("button", { className: "dlg", onClick: p.onClick, style: p.style, "aria-label": p["aria-label"] }, p.children);
export const Field = (p) => React.createElement("div", { className: "fld" }, p.label, p.children);

export const Focusable = (p) => React.createElement("div", { className: "foc", style: p.style, "data-flow": p["flow-children"] }, p.children);
export const quickAccessMenuClasses = { Tab: "qamTab_x" };
export const Menu = (p) => React.createElement("div", { className: "ctx-menu", "data-menu-label": p.label }, React.createElement("div", { className: "ctx-title" }, p.label), p.children);
export const MenuItem = (p) => React.createElement("button", { className: "ctx-item", onClick: () => { p.onSelected && p.onSelected(); window.__closeMenu && window.__closeMenu(); } }, p.children);
export const showContextMenu = (children, target) => {
  if (window.__noMenu) throw new Error("no context menu in this version");
  let host = document.getElementById("ctxmenu"); if (!host) { host = document.createElement("div"); host.id = "ctxmenu"; document.body.appendChild(host); }
  const { createRoot } = window.__R; const root = createRoot(host); root.render(children);
  window.__menuTarget = target && target.textContent; window.__closeMenu = () => root.unmount();
};
export const Toggle = (p) => React.createElement("button", { className: "tgl", "aria-pressed": String(!!p.value), onClick: () => p.onChange && p.onChange(!p.value) });
export const ConfirmModal = (p) => React.createElement("div", { className: "modal" }, React.createElement("div", { className: "modal-title" }, p.strTitle), React.createElement("div", { className: "modal-desc" }, p.strDescription), React.createElement("button", { className: "modal-ok", onClick: () => { p.onOK && p.onOK(); window.__closeModal && window.__closeModal(); } }, p.strOKButtonText || "OK"), React.createElement("button", { className: "modal-cancel", onClick: () => { p.onCancel && p.onCancel(); window.__closeModal && window.__closeModal(); } }, p.strCancelButtonText || "Cancel"));
export const showModal = (el) => {
  let host = document.getElementById("modalhost"); if (!host) { host = document.createElement("div"); host.id = "modalhost"; document.body.appendChild(host); }
  const { createRoot } = window.__R; const root = createRoot(host); root.render(el); window.__closeModal = () => root.unmount();
};
