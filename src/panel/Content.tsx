// The settings panel in the Quick Access Menu.
import { ButtonItem, PanelSection, PanelSectionRow, SliderField, ToggleField } from "@decky/ui";
import { FC, useRef, useState } from "react";
import { useSafeEffect } from "../core/safe-effect";
import { BUILD } from "../core/build";
import { saveLog } from "../core/backend";
import { current, dockLabel, MAX_DOCKS, update, useSettings } from "../core/settings";
import { DOCK_TEMPLATES, DockTemplate } from "../features/docks/new-dock";
import { docksShown } from "../features/docks/layout";
import { breatheDockSoon, peekDockSoon, setBreathe } from "../features/docks/highlight";
import { useAutoOsk } from "../features/auto-keyboard";
import { collapseAll, KeyMatch, SECTION_IDS, useAnyOpen } from "./open-groups";
import { CollapseAllButton, Collapsible, SectionCloserButton } from "./Collapsible";
import { BelowDropdown, WithPlus } from "./controls";
import { ChordRow } from "./ChordRow";
import {
  addDock, COPY_DOCK_TITLE, copyDock, CORNERS, dockChoices, LOCATION_TITLE, showTemplateMenu,
} from "./add-dock-menu";
import { DockSettings } from "./DockSettings";
import { ResetAllButton } from "./ResetAllButton";

export const Content: FC = () => {
  useSafeEffect(
    () => () => {
      breatheDockSoon(null);
      setBreathe(null);
      peekDockSoon(null);
    },
    []
  );
  const s = useSettings();
  // which "Collapse ..." buttons to offer
  const isDockKey: KeyMatch = (k) => current.docks.some((d) => k === `dock-${d.id}`);
  const anyDockOpen = useAnyOpen(isDockKey);
  // fallback when Steam's pop-up menu is missing: the templates, the docks to copy, or (after a template)
  // the corners, listed in the panel
  const [choosing, setChoosing] = useState<"" | "templates" | "copy" | "location">("");
  const [template, setTemplate] = useState<DockTemplate | null>(null);
  const [logMsg, setLogMsg] = useState("");
  // Text fields inside the QAM live in their own window, so listen there too
  const qamAnchor = useRef<HTMLDivElement>(null);
  const [qamDoc, setQamDoc] = useState<Document | null>(null);
  useSafeEffect(() => {
    setQamDoc(qamAnchor.current?.ownerDocument ?? null);
  }, []);
  useAutoOsk(qamDoc, s.autoOsk);

  return (
    <>
      <div ref={qamAnchor} style={{ display: "none" }} />

      <PanelSection>
        <Collapsible title="QAM Clock Shortcut" id="sec:Clock" header endLine
          master={{ on: s.clockButton, set: (v) => update({ clockButton: v }) }}
          closes={SECTION_IDS.filter((k) => k !== "sec:Clock")}
          description="Clicking the clock (↑above this menu↑) on Steam opens the right side Quick Access Menu">
        <PanelSectionRow>
          <ToggleField
            label="Light Up on Hover"
            description="Hovering Clock Shortcut makes it light up like other buttons (Disable if your CSS setup makes this appear wrong)"
            checked={s.clockHover}
            onChange={(v) => update({ clockHover: v })}
          />
        </PanelSectionRow>
      </Collapsible>
      </PanelSection>

      <PanelSection>
        <Collapsible title="Mouse Navigation" id="sec:Enhanced UI Navigation" header
          closes={SECTION_IDS.filter((k) => k !== "sec:Enhanced UI Navigation")}
          master={{ on: s.navAll, set: (v) => update({ navAll: v }) }}
          description="Options to scroll Steam menus left and right with on screen arrows or by dragging and swiping with middle mouse click">
        <PanelSectionRow>
          <ToggleField
            label="Middle Mouse Drag to Scroll Rows"
            description="Hold the middle mouse button on a row and drag to slide it, like a finger on a touch screen"
            checked={s.middleDrag}
            onChange={(v) => update({ middleDrag: v })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Arrows on Game Rows"
            description="Appear when the cursor hovers a row of games or horizontally scrollable section"
            checked={s.arrows}
            onChange={(v) => update({ arrows: v })}
          />
        </PanelSectionRow>
        {s.arrows && (
          <Collapsible title="Arrow Appearance and Customization" id="nav-look" endLine>
            <PanelSectionRow>
              <ToggleField
                label="Arrows on All Rows Always Visible"
                description="Every row on screen that can have scroll arrow buttons will show even when not hovered over"
                checked={s.arrowsAll}
                onChange={(v) => update({ arrowsAll: v })}
              />
            </PanelSectionRow>
            <PanelSectionRow>
              <ToggleField
                label="Arrows Flush with the Edge"
                description="No gap between the arrow and the screen edge (or the row edge, if the row is far from the screen edge)"
                checked={s.arrowFlush}
                onChange={(v) => update({ arrowFlush: v })}
              />
            </PanelSectionRow>
            <PanelSectionRow>
              <BelowDropdown
                label="Arrow Tint"
                rgOptions={[
                  { data: "dark", label: "Dark" },
                  { data: "light", label: "Light" },
                ]}
                selectedOption={s.arrowShade}
                onChange={(o) => update({ arrowShade: o.data })}
              />
            </PanelSectionRow>
            <PanelSectionRow>
              <SliderField
                label="Arrow Tint Intensity"
                value={s.arrowIntensity}
                min={0}
                max={100}
                step={5}
                showValue
                onChange={(v) => update({ arrowIntensity: v })}
              />
            </PanelSectionRow>
            <PanelSectionRow>
              <ToggleField
                label="Fixed Button Size"
                description="All Arrow buttons are the same size across the UI, regardless of the height of the row it scrolls"
                checked={s.arrowFixed}
                onChange={(v) => update({ arrowFixed: v })}
              />
            </PanelSectionRow>
            {!s.arrowFixed && (
              <PanelSectionRow>
                <SliderField
                  label="Game Row Arrow Height (%)"
                  description="Makes the arrows at the ends of the Home Page's Game Row taller or shorter. [Only adjust if buttons appear wrong because of CSS Loader]"
                  value={s.gameArrowHeight}
                  min={50}
                  max={150}
                  step={5}
                  showValue
                  onChange={(v) => update({ gameArrowHeight: v })}
                />
              </PanelSectionRow>
            )}
            <PanelSectionRow>
              <SliderField
                label="Game Row Arrow Position"
                description="Moves the arrows at the ends of the Home Page's Game Row up or down. [Only adjust if buttons appear wrong because of CSS Loader]"
                value={s.gameArrowOffset}
                min={-80}
                max={80}
                step={2}
                showValue
                onChange={(v) => update({ gameArrowOffset: v })}
              />
            </PanelSectionRow>
            {(s.gameArrowOffset !== 0 || s.gameArrowHeight !== 100) && (
              <PanelSectionRow>
                <ButtonItem layout="below" onClick={() => update({ gameArrowOffset: 0, gameArrowHeight: 100 })}>
                  Reset Game Row Arrows
                </ButtonItem>
              </PanelSectionRow>
            )}
            {/* shuts all of Mouse Navigation, not just this group */}
            <SectionCloserButton label="Collapse This Section" />
          </Collapsible>
        )}
      </Collapsible>
      </PanelSection>

      <PanelSection>
        <Collapsible title="In-Game Steam Menu" id="sec:In-Game Steam Menu" header endLine
          closes={SECTION_IDS.filter((k) => k !== "sec:In-Game Steam Menu")}
          master={{ on: s.chordEnabled, set: (v) => update({ chordEnabled: v }) }}
          description="Pressing and holding mouse key combos while in game brings up the Steam Menu">
        <ChordRow
          label="Left + Right + Wheel Click"
          action={s.chordLmrAction}
          keys={s.chordLmrKeys}
          onChange={(a, k) => update({ chordLmrAction: a, chordLmrKeys: k })}
        />
        <ChordRow
          label="Back + Forward Side Buttons"
          action={s.chordSideAction}
          keys={s.chordSideKeys}
          onChange={(a, k) => update({ chordSideAction: a, chordSideKeys: k })}
        />
        <PanelSectionRow>
          <SliderField
            label="Hold Time Required (ms)"
            value={s.holdMs}
            min={200}
            max={1500}
            step={100}
            showValue
            onChange={(v) => update({ holdMs: v })}
          />
        </PanelSectionRow>
      </Collapsible>
      </PanelSection>

      <PanelSection>
        <Collapsible title="Auto On-Screen Keyboard" id="sec:On-Screen Keyboard" header endLine
          closes={SECTION_IDS.filter((k) => k !== "sec:On-Screen Keyboard")}
          master={{ on: s.autoOsk, set: (v) => update({ autoOsk: v }) }}
          description="Clicking a fillable text box will bring up the On-Screen Keyboard">
        <PanelSectionRow>
          <ToggleField
            label="Open in Web Pages Too"
            description="Also works in Steam's built-in web browser, such as community pages"
            checked={s.autoOskWeb}
            onChange={(v) => update({ autoOskWeb: v })}
          />
        </PanelSectionRow>
      </Collapsible>
      </PanelSection>

      <PanelSection>
        <Collapsible title="Dock" id="sec:Dock" header
          closes={SECTION_IDS.filter((k) => k !== "sec:Dock")}
          master={{ on: s.docksAll, set: (v) => update({ docksAll: v }) }}
          description="Customizable on screen panels & buttons for media controls, brightness & volume, menu shortcuts, keyboard presses, and more">
        {/* Every dock alike: each dock's own collapsible bar, then "Add a Dock" (the section's switch is the
            master switch for all docks). */}
        {docksShown(s) && (
        <>
        {s.docks.map((d, i) => (
          <Collapsible
            key={d.id}
            title={dockLabel(d, i)}
            id={`dock-${d.id}`}
            closes={s.docks.filter((o) => o.id !== d.id).map((o) => `dock-${o.id}`)} // one dock open at a time
            endLine
            roomAfter
            onHover={(on) => breatheDockSoon(on ? `dock:${d.id}` : null)}
          >
            <DockSettings index={i} />
          </Collapsible>
        ))}
        {s.docks.length < MAX_DOCKS && (
          <div style={{ paddingTop: 12 }}>
            <PanelSectionRow>
              {/* A plain button that opens Steam's own pop-up menu, titled "Suggested Templates" (then
                  "Location" for the corner). Should this Steam / Decky version not offer that menu, the
                  choices are listed under the button instead. */}
              <ButtonItem
                layout="below"
                onClick={(e: { currentTarget?: EventTarget }) => {
                  if (choosing) setChoosing("");
                  else if (!showTemplateMenu(e?.currentTarget)) setChoosing("templates");
                }}
              >
                {choosing ? "Cancel" : <WithPlus>{s.docks.length ? "Add Another Dock" : "Add a Dock"}</WithPlus>}
              </ButtonItem>
            </PanelSectionRow>
            {choosing && (
              <>
                <PanelSectionRow>
                  <div style={{ fontSize: 13, color: "#b8bcbf", padding: "6px 0 2px" }}>
                    {choosing === "copy" ? "Copy Which Dock?" : choosing === "location" ? LOCATION_TITLE : "Suggested Templates"}
                  </div>
                </PanelSectionRow>
                {(choosing === "copy"
                  ? dockChoices().map((c) => ({ label: c.label, next: false, run: () => copyDock(c.index) }))
                  : choosing === "location"
                  ? CORNERS.map((c) => ({ label: c.label, next: false, run: () => template && addDock(template, c.data) }))
                  : [
                      { label: COPY_DOCK_TITLE, next: true, run: () => setChoosing("copy") },
                      ...DOCK_TEMPLATES.map((t) => ({
                        label: t.title,
                        next: true,
                        run: () => {
                          setTemplate(t);
                          setChoosing("location");
                        },
                      })),
                    ]
                ).map((it) => (
                  <PanelSectionRow key={it.label}>
                    <ButtonItem
                      layout="below"
                      onClick={() => {
                        if (!it.next) setChoosing("");
                        it.run();
                      }}
                    >
                      {it.label}
                    </ButtonItem>
                  </PanelSectionRow>
                ))}
              </>
            )}
          </div>
        )}
        {anyDockOpen && (
          // shuts every dock's section and the Dock section itself, back to its title
          <SectionCloserButton label="Collapse All Dock Sections" before={() => collapseAll(isDockKey)} />
        )}
        </>
        )}
      </Collapsible>
      </PanelSection>

      <PanelSection title="Help">
        <PanelSectionRow>
          <ToggleField
            label="Shortcut on Steam's Accessibility Page"
            description="Adds a button there that opens these settings"
            checked={s.accessEntry}
            onChange={(v) => update({ accessEntry: v })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem
            layout="below"
            description={logMsg || `Saves this plugin's recent log as a text file in your Downloads folder, to attach to a bug report (build ${BUILD})`}
            onClick={() => {
              setLogMsg("Saving…");
              saveLog()
                .then((r) => setLogMsg(r))
                .catch(() => setLogMsg("Could not save the log"));
            }}
          >
            Save Diagnostic Log to Downloads
          </ButtonItem>
        </PanelSectionRow>
        <ResetAllButton />
        <CollapseAllButton />
      </PanelSection>

    </>
  );
};
