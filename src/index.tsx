// Mighty Mouse - frontend (runs inside Steam's UI through Decky Loader).
//
// PURPOSE: let the Steam / Big Picture interface be used with a mouse alone (accessibility).
// This file only starts and stops things. Where everything lives (a folder only uses the folders below it):
//   overlay/  : what is drawn into Steam's main window <body>
//   panel/    : the settings panel in the Quick Access Menu
//   features/ : one place per feature: docks, row arrows, clock button...
//   ui/       : interface pieces shared by features
//   steam/    : Steam's private UI objects. Best effort, never throws
//   core/     : settings, shared values, calls to the backend
// ARCHITECTURE.md has the code map, the reasoning behind each decision, how to remove a feature, and the Steam /
// Decky internals used. The backend (main.py) reads the mouse buttons for chords, presses keys, stores settings,
// switches audio output and watches Steam's web browser for text-field clicks.
// Everything here must tolerate Steam changing.
import { addEventListener, definePlugin, removeEventListener, routerHook } from "@decky/api";
import { ButtonItem, Navigation, PanelSectionRow, ToggleField } from "@decky/ui";
import { FC } from "react";
import { setKit } from "./features/experimental";
import { getPluginName, logDebug } from "./core/backend";
import {
  current, DEFAULTS, dockCfg, DockCfg, dockLabel, getSettings, setCurrent, setPluginName, Settings, settingsSignal,
  updateDock,
} from "./core/settings";
import { callIf, mainDocument } from "./steam/internals";
import { openPluginPanel, openQam } from "./steam/quick-access";
import { armScrollGuard, unhookAll } from "./steam/scroll-guard";
import { openOsk } from "./steam/keyboard";
import { MightyIcon } from "./steam/icons";
import { qamOpen } from "./steam/side-menus";
import { Boundary } from "./ui/Boundary";
import { breatheDockSoon, peekDockSoon, setBreathe } from "./features/docks/highlight";
import { PluginTitle } from "./features/accessibility-page";
import { Overlay } from "./overlay/Overlay";
import { BelowDropdown, TickSlider } from "./panel/controls";
import { Content } from "./panel/Content";

// The overlay wrapped in an error boundary (see Boundary).
const SafeOverlay: FC = () => (
  <Boundary>
    <Overlay />
  </Boundary>
);

// [features] Everything src/features/experimental/ needs from the rest of the plugin.
setKit({
  docks: () => current.docks.map((_, i) => dockCfg(current, i)!),
  dockName: (i) => dockLabel(dockCfg(current, i), i),
  saveDock: (i, patch) => updateDock(i, patch as Partial<DockCfg>),
  mainWindow: () => mainDocument()?.defaultView ?? null,
  leavePanel: () => {
    breatheDockSoon(null);
    setBreathe(null);
    peekDockSoon(null);
    armScrollGuard(mainDocument(), true);
    callIf(Navigation, "CloseSideMenus");
  },
  backToPanel: openPluginPanel,
  log: (msg) => void logDebug(msg).catch(() => {}),
  ui: { Row: PanelSectionRow, Button: ButtonItem, Toggle: ToggleField, Dropdown: BelowDropdown, Slider: TickSlider },
});

export default definePlugin(() => {
  getPluginName()
    .then((n) => {
      if (n) {
        setPluginName(n);
        settingsSignal.notify();
      }
    })
    .catch(() => {});
  getSettings()
    .then((s) => {
      const merged: Settings = { ...DEFAULTS, ...s };
      setCurrent(merged);
      settingsSignal.notify();
    })
    .catch(() => {});

  routerHook.addGlobalComponent("MightyMouseOverlay", SafeOverlay);

  const onChord = () => {
    Navigation.OpenMainMenu();
  };
  addEventListener<[]>("steam_menu_chord", onChord);
  const onQam = () => {
    armScrollGuard(mainDocument(), qamOpen().open);
    openQam();
  };
  addEventListener<[]>("qam_chord", onQam);
  // a text field was clicked inside Steam's built-in web browser (reported by the backend)
  const onWeb = () => {
    if (current.autoOsk && current.autoOskWeb) openOsk(null, "web");
  };
  addEventListener<[]>("web_text_click", onWeb);

  return {
    name: "Mighty Mouse",
    titleView: <PluginTitle />,
    content: (
      <Boundary>
        <Content />
      </Boundary>
    ),
    icon: <MightyIcon />,
    onDismount() {
      unhookAll();
      routerHook.removeGlobalComponent("MightyMouseOverlay");
      removeEventListener("steam_menu_chord", onChord);
      removeEventListener("qam_chord", onQam);
      removeEventListener("web_text_click", onWeb);
    },
  };
});
