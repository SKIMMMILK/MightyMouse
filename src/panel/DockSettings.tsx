// The settings of dock number `index` (every dock has the same options; its buttons are its custom buttons).
import { ButtonItem, DialogButton, PanelSectionRow, SliderField, TextField, ToggleField } from "@decky/ui";
import { FC, useState } from "react";
import {
  placeLimits, moveDockRow, placeStep, FEATURES, ScrollSettingsArea, scrollSettings, arrangeRow,
} from "../features/experimental";
import { useSafeEffect } from "../core/safe-effect";
import {
  current, DOCK_DEFAULTS, DOCK_NAME_MAX, dockCfg, DockCfg, ROLLOUT_BUTTON_OPACITY, SIDE_EDGE_DEFAULT,
  TOP_BOTTOM_DEFAULT, update, updateDock, useSettings,
} from "../core/settings";
import { maxButtons } from "../features/docks/new-dock";
import { NO_DOCK } from "../features/docks/layout";
import { rollOutPreview } from "../features/docks/use-roll-out";
import { breatheDockSoon, peekDockSoon, setBreathe } from "../features/docks/highlight";
import { AdvToggle, CollapseGroupButton, Collapsible } from "./Collapsible";
import { BelowDropdown, TickSlider, WithPlus } from "./controls";
import { actionOptions, CustomButtonHeader, KeyRow, newCustomButton } from "./custom-buttons";
import { CORNERS, popupMenu } from "./add-dock-menu";

// Docks whose "Advanced Appearance Settings" are shown (by settings-id prefix), for the session.
export const advancedShown = new Set<string>();
// Docks whose "Rollout Advanced Settings" are shown (same idea), for the session.
export const rolloutShown = new Set<string>();
export const DockSettings: FC<{ index: number }> = ({ index }) => {
  const s = dockCfg(useSettings(), index) ?? NO_DOCK;
  const upd = (patch: Partial<DockCfg>) => updateDock(index, patch);
  const cur = () => dockCfg(current, index) ?? NO_DOCK;
  const hover = s.dockMode === "hover";
  const reach = placeLimits(); // [features] how far the distance sliders go
  // While a custom button is being moved with its arrows, its settings section (and the others) stay
  // where they were, so it can be moved several places in a row; the sections are put in the new order
  // when the pointer / focus leaves that section, or the panel closes.
  const [frozenOrder, setFrozenOrder] = useState<string[] | null>(null);
  const idp = `dock-${s.id}-`;
  const peekKey = s.id;
  // "Advanced Appearance Settings" shown for this dock: remembered until Steam / the plugin restarts
  const [adv, setAdvState] = useState(() => advancedShown.has(idp));
  // "Rollout Advanced Settings" shown (inside the advanced view; hiding the advanced view hides it too)
  const [rollAdv, setRollAdvState] = useState(() => rolloutShown.has(idp));
  const setRollAdv = (on: boolean) => {
    if (on) rolloutShown.add(idp);
    else rolloutShown.delete(idp);
    setRollAdvState(on);
  };
  const setAdv = (on: boolean) => {
    if (on) advancedShown.add(idp);
    else {
      advancedShown.delete(idp);
      setRollAdv(false);
    }
    setAdvState(on);
  };
  // "Add a Custom Button" without Steam's pop-up menu: the Action choices listed in the panel
  const [pickingAction, setPickingAction] = useState(false);
  // removing a whole dock asks for a second click (within 4 s)
  const [confirmRemove, setConfirmRemove] = useState(false);
  useSafeEffect(() => {
    if (!confirmRemove) return undefined;
    const t = window.setTimeout(() => setConfirmRemove(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmRemove]);
  // Working anywhere in this dock's settings makes the whole dock breathe on screen, so it is clear which dock is
  // being changed; inside Custom Buttons the button being worked on breathes instead (see its rows).
  const breatheFor = (t: EventTarget | null) =>
    breatheDockSoon(t instanceof Element && t.closest("[data-ma-custom-group]") ? null : `dock:${s.id}`);
  return (
    // pointer or controller focus anywhere in this dock's settings: a roll-out dock stays rolled out
    <div
      onMouseEnter={() => peekDockSoon(peekKey)}
      onMouseLeave={() => {
        peekDockSoon(null);
        breatheDockSoon(null);
      }}
      onMouseOver={(e) => breatheFor(e.target)}
      onFocus={(e) => {
        peekDockSoon(peekKey);
        breatheFor(e.target);
      }}
      onBlur={(e) => {
        peekDockSoon(null);
        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) breatheDockSoon(null);
      }}
    >
        <PanelSectionRow>
          <ToggleField
            label="Show this Dock"
            description="On-screen buttons you can click with the mouse that join the taskbar"
            checked={s.dockEnabled}
            onChange={(v) => upd({ dockEnabled: v })}
          />
        </PanelSectionRow>
        {s.dockEnabled && (
          <>
              {/* the dock's name, then its three groups (no wrapper group around them) */}
              <PanelSectionRow>
                <TextField
                  label="Rename Dock"
                  value={s.dockName}
                  onChange={(e) => upd({ dockName: e.target.value.slice(0, DOCK_NAME_MAX) })}
                />
              </PanelSectionRow>
              <Collapsible title="Dock Location" id={`${idp}loc`} nested closes={[`${idp}app`, `${idp}scroll`, `${idp}custom`]}>
                {moveDockRow(s) /* [features] */}
                <PanelSectionRow>
                  <BelowDropdown
                    label={hover ? "Hover Spot Corner" : "Dock Corner"}
                    rgOptions={CORNERS}
                    selectedOption={s.dockAnchor}
                    onChange={(o) => upd({ dockAnchor: o.data })}
                  />
                </PanelSectionRow>
                <PanelSectionRow>
                  <TickSlider
                    tick={SIDE_EDGE_DEFAULT[s.dockAnchor] ?? 240}
                    label="Distance from Side Edge"
                    value={s.dockX}
                    min={0}
                    max={reach.x}
                    step={placeStep()}
                    showValue
                    onChange={(v) => upd({ dockX: v })}
                  />
                </PanelSectionRow>
                <PanelSectionRow>
                  <TickSlider
                    tick={TOP_BOTTOM_DEFAULT[s.dockAnchor] ?? 5}
                    label={
                      // on one line this long name left the number room for one digit ("1...")
                      <>
                        Distance from
                        <br />
                        Top/Bottom Edge
                      </>
                    }
                    value={s.dockY}
                    min={0}
                    max={reach.y}
                    step={1}
                    showValue
                    onChange={(v) => upd({ dockY: v })}
                  />
                </PanelSectionRow>
              </Collapsible>
              {/* Simple view (20k): Button Tint, Button Opacity, Apply a Stroke Around Buttons, Dock Backdrop and its
                  Backdrop Tint. "Advanced Appearance Settings" adds Backdrop Opacity and everything else; the roll-out
                  options come last. */}
              <Collapsible title="Dock Appearance" id={`${idp}app`} nested closes={[`${idp}loc`, `${idp}scroll`, `${idp}custom`]}>
                <PanelSectionRow>
                  <BelowDropdown
                    label="Button Tint"
                    rgOptions={[
                      { data: "dark", label: "Dark" },
                      { data: "light", label: "Light" },
                    ]}
                    selectedOption={s.dockShade}
                    onChange={(o) => upd({ dockShade: o.data })}
                  />
                </PanelSectionRow>
                <PanelSectionRow>
                  {/* the default mark (and reset) is 80 for a roll-out dock (its buttons show only while rolled out),
                      0 otherwise; switching to roll-out does not move the slider itself */}
                  <TickSlider
                    tick={hover ? ROLLOUT_BUTTON_OPACITY : DOCK_DEFAULTS.buttonOpacity}
                    label="Button Opacity"
                    value={s.buttonOpacity}
                    min={0}
                    max={100}
                    step={5}
                    showValue
                    onChange={(v) => upd({ buttonOpacity: v })}
                  />
                </PanelSectionRow>
                <PanelSectionRow>
                  <ToggleField
                    label="Apply a Stroke Around Buttons"
                    checked={s.dockStroke}
                    onChange={(v) => upd({ dockStroke: v })}
                  />
                </PanelSectionRow>
                <PanelSectionRow>
                  <ToggleField
                    label="Dock Backdrop"
                    description="A capsule behind the dock's buttons"
                    checked={s.dockBackdrop}
                    onChange={(v) => upd({ dockBackdrop: v })}
                  />
                </PanelSectionRow>
                {s.dockBackdrop && (
                  <PanelSectionRow>
                    <BelowDropdown
                      label="Backdrop Tint"
                      rgOptions={[
                        { data: "dark", label: "Dark" },
                        { data: "light", label: "Light" },
                      ]}
                      selectedOption={s.backdropShade}
                      onChange={(o) => upd({ backdropShade: o.data })}
                    />
                  </PanelSectionRow>
                )}
                {adv && s.dockBackdrop && (
                  <PanelSectionRow>
                    {/* the backdrop's opacity; stored as transparency (backdropTransparency), shown flipped */}
                    <TickSlider
                      tick={100 - DOCK_DEFAULTS.backdropTransparency}
                      label="Backdrop Opacity"
                      value={100 - s.backdropTransparency}
                      min={0}
                      max={100}
                      step={1}
                      showValue
                      onChange={(v) => upd({ backdropTransparency: 100 - v })}
                    />
                  </PanelSectionRow>
                )}
                {adv && (
                  <>
                    <PanelSectionRow>
                      <BelowDropdown
                        label="Button Layout"
                        rgOptions={[
                          { data: "row", label: "Horizontal Row" },
                          { data: "column", label: "Vertical Column" },
                        ]}
                        selectedOption={s.dockVertical ? "column" : "row"}
                        onChange={(o) => upd({ dockVertical: o.data === "column" })}
                      />
                    </PanelSectionRow>
                    {s.dockVertical && (
                      <>
                        <PanelSectionRow>
                          <BelowDropdown
                            label="Button Alignment"
                            rgOptions={[
                              { data: "start", label: "Left" },
                              { data: "center", label: "Center" },
                              { data: "end", label: "Right" },
                            ]}
                            selectedOption={s.dockAlign}
                            onChange={(o) => upd({ dockAlign: o.data })}
                          />
                        </PanelSectionRow>
                        <PanelSectionRow>
                          <ToggleField
                            label="All Buttons Uniform Width"
                            description="Every button shape as wide as the widest one in this dock"
                            checked={s.dockUniform}
                            onChange={(v) => upd({ dockUniform: v })}
                          />
                        </PanelSectionRow>
                      </>
                    )}
                    <PanelSectionRow>
                      <TickSlider
                        label="Dock Size (%)"
                        description="Expands out from dock's corner"
                        value={s.dockScale}
                        min={50}
                        max={300}
                        step={5}
                        showValue
                        tick={100}
                        allTicks
                        onChange={(v) => upd({ dockScale: v })}
                      />
                    </PanelSectionRow>
                    <PanelSectionRow>
                      <TickSlider
                        tick={0}
                        label="Button Gaps"
                        description="Adjust distance between dock buttons"
                        value={s.dockGap}
                        min={0}
                        max={40}
                        step={1}
                        showValue
                        onChange={(v) => upd({ dockGap: v })}
                      />
                    </PanelSectionRow>
                    <PanelSectionRow>
                      <BelowDropdown
                        label="Dock Rolls Out or Always On"
                        bottomSeparator={hover && !rollAdv ? "none" : undefined} // its Rollout Advanced Settings button belongs to it
                        rgOptions={[
                          { data: "always", label: "Always Visible" },
                          { data: "hover", label: "Roll Out When Hovering a Spot" },
                        ]}
                        selectedOption={s.dockMode}
                        onChange={(o) => {
                          // switching to roll-out: roll toward the screen, from the dock's corner (top corners
                          // roll down, bottom corners up), so it never rolls out off the screen; Roll Out
                          // Direction can be changed afterwards. The dock then shows its roll-out once (see
                          // useDockRollOut), so it does not just seem to jump to a new place.
                          if (o.data === "hover" && s.dockMode !== "hover") {
                            rollOutPreview.add(s.id);
                            upd({ dockMode: "hover", rollDir: s.dockAnchor.startsWith("top") ? "down" : "up" });
                          } else upd({ dockMode: o.data });
                        }}
                      />
                    </PanelSectionRow>
                    {/* opens the roll-out options in its place; "Hide All Advanced Appearance Settings" shuts them */}
                    {hover && !rollAdv && (
                      <PanelSectionRow>
                        <ButtonItem layout="below" onClick={() => setRollAdv(true)}>
                          Rollout Advanced Settings
                        </ButtonItem>
                      </PanelSectionRow>
                    )}
                    {hover && rollAdv && (
                      <>
                        <PanelSectionRow>
                          <BelowDropdown
                            label="Roll Out Direction"
                            rgOptions={[
                              { data: "down", label: "Down" },
                              { data: "up", label: "Up" },
                              { data: "left", label: "Left" },
                              { data: "right", label: "Right" },
                            ]}
                            selectedOption={s.rollDir}
                            onChange={(o) => upd({ rollDir: o.data })}
                          />
                        </PanelSectionRow>
                        <PanelSectionRow>
                          <SliderField
                            label="Roll Back Up After (ms)"
                            value={s.rollDelay}
                            min={500}
                            max={6000}
                            step={250}
                            showValue
                            onChange={(v) => upd({ rollDelay: v })}
                          />
                        </PanelSectionRow>
                        <PanelSectionRow>
                          <SliderField
                            label="Hover Spot Width"
                            value={s.zoneW}
                            min={30}
                            max={400}
                            step={5}
                            showValue
                            onChange={(v) => upd({ zoneW: v })}
                          />
                        </PanelSectionRow>
                        <PanelSectionRow>
                          <SliderField
                            label="Hover Spot Height"
                            value={s.zoneH}
                            min={20}
                            max={150}
                            step={2}
                            showValue
                            onChange={(v) => upd({ zoneH: v })}
                          />
                        </PanelSectionRow>
                        <PanelSectionRow>
                          <ToggleField
                            label="Visible Rollout Button"
                            description="Your dock rolls out from a visible tab on your screen"
                            checked={s.tabShow}
                            onChange={(v) => upd({ tabShow: v })}
                          />
                        </PanelSectionRow>
                        {s.tabShow && (
                          <>
                            <PanelSectionRow>
                              <BelowDropdown
                                label="Rollout Button Shows"
                                // with Custom Text its line goes after the text box instead
                                bottomSeparator={s.tabIcon === "name" ? "none" : undefined}
                                rgOptions={[
                                  { data: "arrow", label: "Arrow (Roll Out Direction)" },
                                  { data: "dock", label: "Dock Name" },
                                  { data: "none", label: "Blank" },
                                  { data: "name", label: "Custom Text" },
                                ]}
                                selectedOption={s.tabIcon}
                                onChange={(o) => upd({ tabIcon: o.data })}
                              />
                            </PanelSectionRow>
                            {s.tabIcon === "name" && (
                              <>
                                <PanelSectionRow>
                                  <TextField
                                    label="Custom Text"
                                    value={s.tabName}
                                    onChange={(e) => upd({ tabName: e.target.value.slice(0, DOCK_NAME_MAX) })}
                                  />
                                </PanelSectionRow>
                                <div data-ma-line="" style={{ height: 1, background: "rgba(255,255,255,0.1)", margin: "6px 0 2px" }} />
                              </>
                            )}
                            {/* the rollout button's own look, apart from the dock's buttons and backdrop */}
                            <PanelSectionRow>
                              <BelowDropdown
                                label="Rollout Button Tint"
                                rgOptions={[
                                  { data: "dark", label: "Dark" },
                                  { data: "light", label: "Light" },
                                ]}
                                selectedOption={s.tabShade}
                                onChange={(o) => upd({ tabShade: o.data })}
                              />
                            </PanelSectionRow>
                            <PanelSectionRow>
                              <TickSlider
                                tick={DOCK_DEFAULTS.tabOpacity}
                                label="Rollout Button Opacity"
                                value={s.tabOpacity}
                                min={0}
                                max={100}
                                step={5}
                                showValue
                                onChange={(v) => upd({ tabOpacity: v })}
                              />
                            </PanelSectionRow>
                            <PanelSectionRow>
                              <ToggleField
                                label="Roll Out Requires Click"
                                description="Hovering the rollout button does nothing; click it to roll the dock out"
                                checked={s.rollClick}
                                onChange={(v) => upd({ rollClick: v })}
                              />
                            </PanelSectionRow>
                          </>
                        )}
                        {!s.tabShow && (
                          <PanelSectionRow>
                            <ToggleField
                              label="Outline the Hover Spot"
                              description="Dashed box, handy while positioning"
                              checked={s.showZone}
                              onChange={(v) => upd({ showZone: v })}
                            />
                          </PanelSectionRow>
                        )}
                      </>
                    )}
                  </>
                )}
                <PanelSectionRow>
                  <AdvToggle adv={adv} all={hover && rollAdv} onToggle={setAdv} />
                </PanelSectionRow>
              </Collapsible>
              {FEATURES.scrollDock && (
                // [features]
                <ScrollSettingsArea id={s.id}>
                <Collapsible title="Dock Scrolling" id={`${idp}scroll`} nested closes={[`${idp}loc`, `${idp}app`, `${idp}custom`]}>
                  {scrollSettings(s, upd)}
                </Collapsible>
                </ScrollSettingsArea>
              )}
              <div data-ma-custom-group="">
              <Collapsible title="Custom Buttons" id={`${idp}custom`} nested closes={[`${idp}loc`, `${idp}app`, `${idp}scroll`]}>
              {arrangeRow(s) /* [features] */}
              {(frozenOrder
                ? [...s.customButtons].sort((x, y) => {
                    const ix = frozenOrder.indexOf(x.id);
                    const iy = frozenOrder.indexOf(y.id);
                    return (ix < 0 ? 1e9 : ix) - (iy < 0 ? 1e9 : iy);
                  })
                : s.customButtons
              ).map((b) => (
                <div
                  key={b.id}
                  onMouseEnter={() => setBreathe(b.id)}
                  onMouseLeave={() => {
                    setBreathe(null);
                    setFrozenOrder(null);
                  }}
                  onFocus={() => setBreathe(b.id)}
                  onBlur={(e) => {
                    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
                    setBreathe(null);
                    setFrozenOrder(null);
                  }}
                >
                  <PanelSectionRow>
                    <CustomButtonHeader
                      n={s.customButtons.findIndex((x) => x.id === b.id) + 1}
                      count={s.customButtons.length}
                      onMove={(dir) => {
                        // the sections keep their places while this one is being moved (see frozenOrder)
                        if (!frozenOrder) setFrozenOrder(cur().customButtons.map((x) => x.id));
                        const list = [...cur().customButtons];
                        const j = list.findIndex((x) => x.id === b.id);
                        const k = j + dir;
                        if (j < 0 || k < 0 || k >= list.length) return;
                        [list[j], list[k]] = [list[k], list[j]];
                        upd({ customButtons: list });
                      }}
                    />
                  </PanelSectionRow>
                  <KeyRow
                    b={b}
                    onChange={(nb) =>
                      upd({ customButtons: cur().customButtons.map((x) => (x.id === nb.id ? nb : x)) })
                    }
                    onRemove={() => upd({ customButtons: cur().customButtons.filter((x) => x.id !== b.id) })}
                  />
                </div>
              ))}
              {s.customButtons.length < maxButtons(s) && (
              <div style={{ paddingTop: 16 }}>
              <PanelSectionRow>
                {/* Opens the Action list first (Steam's pop-up menu): the button is made from the choice;
                    closing the menu makes nothing. Without that menu the choices are listed here instead. */}
                <ButtonItem
                  layout="below"
                  onClick={(e: { currentTarget?: EventTarget }) => {
                    if (pickingAction) {
                      setPickingAction(false);
                      return;
                    }
                    const add = (choice: string) => upd({ customButtons: [...cur().customButtons, newCustomButton(choice)] });
                    const ok = popupMenu(e?.currentTarget, "New Button's Action", actionOptions().map((o) => ({ label: o.label, run: () => add(o.data) })));
                    if (!ok) setPickingAction(true);
                  }}
                >
                  {pickingAction ? "Cancel" : <WithPlus>{s.customButtons.length ? "Add Another Custom Button" : "Add a Custom Button"}</WithPlus>}
                </ButtonItem>
              </PanelSectionRow>
              {pickingAction &&
                actionOptions().map((o) => (
                  <PanelSectionRow key={o.data}>
                    <ButtonItem
                      layout="below"
                      onClick={() => {
                        setPickingAction(false);
                        upd({ customButtons: [...cur().customButtons, newCustomButton(o.data)] });
                      }}
                    >
                      {o.label}
                    </ButtonItem>
                  </PanelSectionRow>
                ))}
              </div>
              )}
              <CollapseGroupButton label="Collapse this Custom Buttons List" />
            </Collapsible>
            </div>
          </>
        )}
      {/* every dock can be removed, the first one included */}
      {(
        <PanelSectionRow>
          <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: 8, paddingBottom: 10 }}>
            {/* hovering it makes the dock breathe, like hovering the dock's own bar */}
            <div
              style={{ display: "inline-flex" }}
              onMouseEnter={() => breatheDockSoon(`dock:${s.id}`)}
              onMouseLeave={() => breatheDockSoon(null)}
              onFocus={() => breatheDockSoon(`dock:${s.id}`)}
              onBlur={() => breatheDockSoon(null)}
            >
            <DialogButton
              onClick={() => {
                if (!confirmRemove) {
                  setConfirmRemove(true);
                  return;
                }
                const id = s.id;
                update({ docks: current.docks.filter((d) => d.id !== id) });
              }}
              style={{ width: "auto", minWidth: 0, paddingLeft: 16, paddingRight: 16, display: "flex", alignItems: "center", gap: 8 }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                strokeLinecap="round" aria-hidden="true" style={{ flex: "none" }}>
                <circle cx="12" cy="12" r="9" />
                <path d="M9 9l6 6M15 9l-6 6" />
              </svg>
              {confirmRemove ? "Click Again to Remove" : "Remove This Dock"}
            </DialogButton>
            </div>
          </div>
        </PanelSectionRow>
      )}
    </div>
  );
};
