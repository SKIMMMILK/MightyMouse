// Opening and closing Steam's Quick Access Menu, and opening this plugin's page in it.
import { Navigation, Router } from "@decky/ui";
import { logDebug } from "../core/backend";
import { pluginName } from "../core/settings";
import { callIf, mainDocument, Rec } from "./internals";
import { armScrollGuard } from "./scroll-guard";
import { QAM_SIDE_MENU, qamOpen } from "./side-menus";

// Prefer the same call the physical QAM button makes (re-opens at the last tab);
// fall back to the plain "open Quick Access" call, which starts at the QAM home.
export function openQam() {
  const nav = Navigation as unknown as Record<string, unknown>;
  try {
    const f = nav.OpenSideMenu;
    if (typeof f === "function") {
      (f as (menu: number) => void)(QAM_SIDE_MENU);
      return;
    }
  } catch (e) {
    console.warn("[MightyMouse] OpenSideMenu failed", e);
  }
  Navigation.OpenQuickAccessMenu();
}

// Clock / dock button: closes the Quick Access Menu if it is open (like pressing the QAM button
// again on a controller), otherwise opens it.
export function toggleQam(doc?: Document | null) {
  const st = qamOpen();
  logDebug(`qam toggle open=${st.open} via=${st.via}`).catch(() => {});
  armScrollGuard(doc ?? mainDocument(), st.open);
  if (!st.open) {
    openQam();
    return;
  }
  const nav = Navigation as unknown as Rec;
  if (callIf(nav, "CloseSideMenus")) return;
  try {
    const ms = (Router as unknown as {
      WindowStore?: { GamepadUIMainWindowInstance?: { MenuStore?: Rec } };
    }).WindowStore?.GamepadUIMainWindowInstance?.MenuStore;
    if (ms && callIf(ms, "CloseSideMenus")) return;
  } catch {
    /* ignore */
  }
  // last resort: the same call that opened it, which toggles on some Steam versions
  openQam();
}

// Opens the Quick Access Menu on the Decky tab and tries to select this plugin.
// Opens the Quick Access Menu on Decky's tab, then this plugin's own page in it (used by the dock's
// "Mighty Mouse settings" shortcut and the button on Steam's Accessibility page).
export function openPluginPanel() {
  try {
    (Navigation.OpenQuickAccessMenu as unknown as (tab: number) => void)(999); // QuickAccessTab.Decky
    window.setTimeout(() => {
      try {
        const loader = (window as unknown as {
          DeckyPluginLoader?: { deckyState?: { setActivePlugin?: (name: string) => void } };
        }).DeckyPluginLoader;
        const set = loader?.deckyState?.setActivePlugin;
        if (typeof set === "function") set.call(loader!.deckyState, pluginName); // Decky knows plugins by plugin.json's name
        else logDebug("open plugin page: Decky's plugin page could not be opened directly").catch(() => {});
      } catch (e) {
        logDebug(`open plugin page failed: ${String(e)}`).catch(() => {});
      }
    }, 350);
  } catch (e) {
    logDebug(`open plugin page: Quick Access could not be opened on Decky's tab: ${String(e)}`).catch(() => {});
    openQam();
  }
}
