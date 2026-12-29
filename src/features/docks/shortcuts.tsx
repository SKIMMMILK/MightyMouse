// What a dock button can do besides pressing keys (SHORTCUTS), and the icon each of these gets.
// Each shortcut opens one part of Steam's interface directly, through Steam's own navigation (the same calls the
// Steam menu and the Quick Access Menu use). Quick Access tabs are opened by their tab number.
import { FC } from "react";
import { logDebug } from "../../core/backend";
import { go, mainDocument, nav, qamTab } from "../../steam/internals";
import { openPluginPanel, toggleQam } from "../../steam/quick-access";
import { toggleOsk } from "../../steam/keyboard";
import { FALLBACK_ICONS, MightyIcon, steamIcons, useSteamIcons } from "../../steam/icons";
import { toggleScreenReader } from "../../steam/screen-reader";
import { toggleMagnifier } from "../../steam/magnifier";
import { cycleAudio } from "../../steam/audio";
import { scrollRow } from "../rows/scrollers";
import { AUDIO_CYCLE_GLYPH, glyph } from "./glyphs";

// The icon for a shortcut: Steam's own if it was found, else the standard one.
const DOCK_FN_GLYPHS: Record<string, string> = { qam: "···", osk: "⌨" };
// Every icon follows Steam's icons on its own, so two docks showing the same shortcut always match (a dock
// that was not redrawn when an icon was found used to keep the stand-in icon).
export const ShortcutIcon: FC<{ id: string }> = ({ id }) => {
  useSteamIcons();
  if (id === "q-mm") return <MightyIcon size={17} />;
  if (id === "audio-out") return AUDIO_CYCLE_GLYPH;
  // the row-scroll chevrons are drawn (centred, as tall as the media symbols) instead of the ‹ › text
  // characters, which sat high in the button and looked small
  if (id === "scroll-left") return glyph(<path d="M16 4l-8 8 8 8" strokeWidth={2.4} />);
  if (id === "scroll-right") return glyph(<path d="M8 4l8 8-8 8" strokeWidth={2.4} />);
  if (DOCK_FN_GLYPHS[id]) return <span style={{ fontSize: 20 }}>{DOCK_FN_GLYPHS[id]}</span>;
  const svg = steamIcons.get(id);
  if (svg) return <span className="ma-sc-icon" dangerouslySetInnerHTML={{ __html: svg }} />;
  const F = FALLBACK_ICONS[id];
  return F ? <F size={18} /> : null;
};

// label: the text on the dock button; option: the text in the Action list.
export const SHORTCUTS: { id: string; label: string; option: string; group: string; run: (doc?: Document) => void }[] = [
  // dock essentials, available on any dock
  { id: "scroll-left", label: "‹", option: "Scroll Row Left", group: "Dock", run: (doc) => scrollRow(doc, -1) },
  { id: "scroll-right", label: "›", option: "Scroll Row Right", group: "Dock", run: (doc) => scrollRow(doc, 1) },
  { id: "qam", label: "···", option: "Quick Access Menu (···)", group: "Dock", run: (doc) => toggleQam(doc ?? mainDocument()) },
  {
    id: "osk",
    label: "⌨",
    option: "On-Screen Keyboard",
    group: "Dock",
    run: (doc) => {
      const d = doc ?? mainDocument();
      if (d) toggleOsk(d);
    },
  },
  { id: "screenreader", label: "Screen Reader", option: "Screen Reader Enable", group: "Dock", run: () => void toggleScreenReader() },
  { id: "magnifier", label: "Magnifier", option: "Toggle Magnifier", group: "Dock", run: () => void toggleMagnifier() },
  { id: "audio-out", label: "Audio Output", option: "Cycle Audio Source", group: "Dock", run: () => void cycleAudio() },
  { id: "home", label: "Homepage", option: "Open Homepage", group: "Steam Menu", run: go("/library/home") },
  { id: "library", label: "Library", option: "Open Library", group: "Steam Menu", run: go("/library") },
  {
    id: "store",
    label: "Store",
    option: "Open Store",
    group: "Steam Menu",
    run: () => {
      const n = nav();
      if (n.NavigateToSteamWeb) n.NavigateToSteamWeb("https://store.steampowered.com/");
      else n.Navigate?.("/store");
    },
  },
  { id: "media", label: "Media", option: "Open Media", group: "Steam Menu", run: go("/media/grid") },
  { id: "downloads", label: "Downloads", option: "Open Downloads", group: "Steam Menu", run: go("/library/downloads") },
  { id: "chat", label: "Friends & Chat", option: "Open Friends & Chat", group: "Steam Menu", run: () => nav().NavigateToChat?.() },
  { id: "settings", label: "Settings", option: "Open Settings", group: "Steam Menu", run: go("/settings") },
  { id: "power", label: "Power", option: "Open Power Menu", group: "Steam Menu", run: () => nav().OpenPowerMenu?.() },
  { id: "steammenu", label: "Steam Menu", option: "Open Steam Menu", group: "Steam Menu", run: () => nav().OpenMainMenu?.() },
  { id: "q-notif", label: "Notifications", option: "Quick Access: Notifications", group: "Quick Access", run: qamTab(0) },
  { id: "q-settings", label: "Quick Settings", option: "Quick Access: Quick Settings", group: "Quick Access", run: qamTab(4) },
  { id: "q-perf", label: "Performance", option: "Quick Access: Performance", group: "Quick Access", run: qamTab(5) },
  { id: "q-music", label: "Soundtracks", option: "Quick Access: Soundtracks", group: "Quick Access", run: qamTab(7) },
  { id: "q-help", label: "Help", option: "Quick Access: Help", group: "Quick Access", run: qamTab(6) },
  { id: "q-decky", label: "Decky", option: "Quick Access: Decky", group: "Quick Access", run: qamTab(999) },
  { id: "q-mm", label: "Mighty Mouse", option: "Quick Access: Mighty Mouse Settings", group: "Quick Access", run: openPluginPanel },
  { id: "back", label: "Back", option: "Go Back", group: "Steam Menu", run: () => nav().NavigateBack?.() },
];

// Runs a shortcut; menus that are open are closed first when the shortcut goes to a page.
export function runShortcut(id: string, doc?: Document) {
  const sc = SHORTCUTS.find((x) => x.id === id);
  if (!sc) return;
  logDebug(`shortcut ${id}`).catch(() => {});
  try {
    if (sc.group === "Steam Menu" && !["power", "steammenu"].includes(id)) nav().CloseSideMenus?.();
    sc.run(doc);
  } catch (e) {
    logDebug(`shortcut ${id} failed: ${String(e)}`).catch(() => {});
  }
}
