// What the rest of the plugin uses from this folder. See README.md here for the list of places it is connected.
import { useEffect } from "react";
import { ArrangeButtons, ARRANGE_CSS } from "./arrange-buttons";
import { EDIT_CSS, edit, endEdit } from "./edit-mode";
import { kit } from "./kit";
import { MoveDock } from "./move-dock";
import { SCROLL_CSS } from "./scroll-dock";

export { FEATURES } from "./flags";
export { setKit } from "./kit";
export { SCROLL_DEFAULTS, MAX_SCROLL_BUTTONS, type ScrollCfg } from "../../core/scroll-config";
export { ScrollFrame, isScrolling, scrollBox, scrollSettings, ScrollSettingsArea } from "./scroll-dock";
export { dockLayer, draftOf, edit, editing, onScreen, oursAt } from "./edit-mode";
export { moveDockRow, placeLimits, placeStep } from "./move-dock";
export { arrangeRow, arrangeScale } from "./arrange-buttons";
export const FEATURE_CSS = SCROLL_CSS + EDIT_CSS + ARRANGE_CSS;

// The editor on screen, if one is open (drawn by the overlay, after the docks).
export const EditLayer = ({ doc }: { doc: Document }) => {
  const e = edit.use();
  const d = e && kit().docks().find((x) => x.id === e.id);
  const gone = !!e && !d; // the dock was removed meanwhile
  useEffect(() => {
    if (gone) endEdit(false);
  }, [gone]);
  const win = doc.defaultView;
  if (!e || !d || !win) return null;
  return e.mode === "move" ? <MoveDock doc={doc} win={win} /> : <ArrangeButtons doc={doc} win={win} />;
};
