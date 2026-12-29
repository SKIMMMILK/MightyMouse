// "Reset All Settings to Default", with its question.
import { ButtonItem, PanelSectionRow } from "@decky/ui";
import * as DeckyUI from "@decky/ui";
import { FC, ReactNode, useState } from "react";
import { useSafeEffect } from "../core/safe-effect";
import { logDebug } from "../core/backend";
import { DEFAULTS, resetSettingsCall, setCurrent, settingsSignal } from "../core/settings";
import { collapseAll, openGroups } from "./open-groups";
import { advancedShown, rolloutShown } from "./DockSettings";

// "Reset All Settings to Default" (Help): asks first in Steam's own dialog ("Yes, Reset All" / "Cancel"); without that
// dialog the button asks for a second click instead. Everything goes back to a fresh install's settings.
async function resetAllSettings() {
  const s = await resetSettingsCall();
  setCurrent({ ...DEFAULTS, ...s });
  openGroups.clear();
  advancedShown.clear();
  rolloutShown.clear();
  collapseAll();
  settingsSignal.notify();
  logDebug("all settings reset to their defaults").catch(() => {});
}
const RESET_QUESTION = "Are you sure? This will delete all user customizations and settings in the Mighty Mouse plugin";
export const ResetAllButton: FC = () => {
  const [again, setAgain] = useState(false);
  useSafeEffect(() => {
    if (!again) return undefined;
    const t = window.setTimeout(() => setAgain(false), 4000);
    return () => window.clearTimeout(t);
  }, [again]);
  return (
    <PanelSectionRow>
      <ButtonItem
        layout="below"
        description={again ? RESET_QUESTION : undefined}
        onClick={() => {
          const ui = DeckyUI as unknown as {
            showModal?: (el: ReactNode) => unknown;
            ConfirmModal?: FC<{
              strTitle?: string;
              strDescription?: string;
              strOKButtonText?: string;
              strCancelButtonText?: string;
              bDestructiveWarning?: boolean;
              onOK?: () => void;
              onCancel?: () => void;
            }>;
          };
          if (!again && typeof ui.showModal === "function" && ui.ConfirmModal) {
            const Confirm = ui.ConfirmModal;
            try {
              ui.showModal(
                <Confirm
                  strTitle="Reset All Mighty Mouse Settings to Default"
                  strDescription={RESET_QUESTION}
                  strOKButtonText="Yes, Reset All"
                  strCancelButtonText="Cancel"
                  bDestructiveWarning
                  onOK={() => void resetAllSettings().catch(() => {})}
                />
              );
              return;
            } catch (e) {
              logDebug(`reset dialog failed: ${String(e)}`).catch(() => {});
            }
          }
          if (!again) {
            setAgain(true);
            return;
          }
          setAgain(false);
          resetAllSettings().catch(() => {});
        }}
      >
        {again ? "Click Again to Reset Everything" : "Reset All Settings to Default"}
      </ButtonItem>
    </PanelSectionRow>
  );
};
