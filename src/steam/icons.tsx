// The plugin's own icon, and Steam's menu icons borrowed from its interface (with stand-ins until they are found).
import * as DeckyUI from "@decky/ui";
import { FC } from "react";
import {
  FaArrowLeft, FaBell, FaBolt, FaCog, FaDownload, FaImage, FaMusic, FaPlug, FaPowerOff, FaQuestionCircle,
  FaSearchPlus, FaShoppingCart, FaSteam, FaThLarge, FaUniversalAccess, FaUserFriends,
} from "react-icons/fa";
import { makeSignal, useSignal } from "../core/signals";
import { fiberOf, QAM_TABS } from "./internals";
import { otherSteamWindows } from "./windows";

// The plugin's own icon: the mouse with a small "+" at its top right. Used in Decky's plugin list and on
// a dock button that opens Mighty Mouse's settings.
export const MightyIcon: FC<{ size?: number }> = ({ size = 18 }) => (
  <span style={{ position: "relative", display: "inline-block", lineHeight: 1, fontSize: size }}>
    🖱
    <span
      style={{
        position: "absolute", top: -size * 0.34, right: -size * 0.3, fontSize: size * 0.744, fontWeight: 800,
        lineHeight: 1,
      }}
    >
      +
    </span>
  </span>
);

// Steam's own icons for the shortcut buttons, copied (as SVG markup) out of Steam's menus the first time
// they can be found: Steam Menu entries by their label, Quick Access tabs by Steam's tab number (the key
// Steam itself gives each tab). Anything not found uses the matching standard icon below (Font Awesome,
// the set Decky itself uses; Decky's own tab icon is its plug).
const MENU_LABELS: Record<string, string[]> = {
  home: ["Home"], library: ["Library"], store: ["Store"], media: ["Media"], downloads: ["Downloads"],
  chat: ["Friends & Chat", "Friends"], settings: ["Settings"], power: ["Power"],
};
// A house drawn like Steam's own Home icon (no roof overhang), so the stand-in matches it.
const HouseIcon: FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 3l9 7.2V21h-6.5v-6.5h-5V21H3V10.2z" />
  </svg>
);
export const FALLBACK_ICONS: Record<string, FC<{ size?: number }>> = {
  home: HouseIcon, library: FaThLarge, store: FaShoppingCart, media: FaImage, downloads: FaDownload,
  chat: FaUserFriends, settings: FaCog, power: FaPowerOff, steammenu: FaSteam, back: FaArrowLeft,
  "q-notif": FaBell, "q-settings": FaCog, "q-perf": FaBolt, "q-music": FaMusic, "q-help": FaQuestionCircle,
  "q-decky": FaPlug, screenreader: FaUniversalAccess, magnifier: FaSearchPlus,
};

export const steamIcons = new Map<string, string>(); // shortcut id -> Steam's SVG markup
const iconSignal = makeSignal();
let iconTries = 0;
// Looks through Steam's other windows (Steam Menu, Quick Access) for the icons not found yet.
function scanSteamIcons(main: Window) {
  if (iconTries++ > 12) return;
  let found = false;
  const want = (id: string) => !steamIcons.has(id);
  for (const w of otherSteamWindows(main)) {
    let doc: Document;
    try {
      doc = w.document;
    } catch {
      continue;
    }
    // Steam Menu entries: an element whose whole text is the label, with one icon next to it
    for (const [id, labels] of Object.entries(MENU_LABELS)) {
      if (!want(id)) continue;
      for (const el of Array.from(doc.querySelectorAll<HTMLElement>("div, span"))) {
        if (el.children.length > 0 || !labels.includes((el.textContent ?? "").trim())) continue;
        let a: HTMLElement | null = el.parentElement;
        for (let i = 0; a && i < 3; i++, a = a.parentElement) {
          const svgs = a.querySelectorAll("svg");
          if (svgs.length === 1) {
            steamIcons.set(id, svgs[0].outerHTML);
            found = true;
            break;
          }
          if (svgs.length > 1) break;
        }
        if (!want(id)) break;
      }
    }
    // Quick Access tabs: Steam keys each tab with its tab number
    const qc = (DeckyUI as unknown as { quickAccessMenuClasses?: Record<string, string> }).quickAccessMenuClasses;
    if (qc?.Tab) {
      for (const tab of Array.from(doc.getElementsByClassName(qc.Tab))) {
        const svg = tab.querySelector("svg");
        if (!svg) continue;
        let f = fiberOf(tab) as { key?: unknown; return?: unknown } | null;
        for (let i = 0; f && i < 6; i++, f = f.return as typeof f) {
          if (f.key === null || f.key === undefined) continue;
          const n = Number(f.key);
          const id = Object.keys(QAM_TABS).find((x) => QAM_TABS[x] === n);
          if (id && want(id)) {
            steamIcons.set(id, svg.outerHTML);
            found = true;
          }
          break;
        }
      }
    }
  }
  if (found) iconSignal.notify();
}
// Re-draws the calling component when more of Steam's icons have been found (see scanSteamIcons).
export function useSteamIcons() {
  useSignal(iconSignal);
}
// Looks for Steam's icons now and every 5 s for a minute (once at a time, shared by every dock).
let iconScanUntil = 0;
export function startIconScan(win: Window) {
  if (Date.now() < iconScanUntil) return;
  iconScanUntil = Date.now() + 61000;
  scanSteamIcons(win);
  const t = win.setInterval(() => scanSteamIcons(win), 5000);
  win.setTimeout(() => win.clearInterval(t), 61000);
}
