// One dock: [‹] [···] [›]. The component draws it; the use-....ts hooks beside this file are what it does over time.
// Each takes what it needs and keeps its own state, so a part can be found, read and changed on its own.
import { CSSProperties, FC, useRef } from "react";
import {
  edit, draftOf, dockLayer, isScrolling, scrollBox, arrangeScale, onScreen, ScrollFrame,
} from "../experimental";
import { useSafeEffect } from "../../core/safe-effect";
import { pressKeys } from "../../core/backend";
import { dockCfg, dockLabel, RollDir, useSettings } from "../../core/settings";
import { useWindowSize } from "../../core/shared-interval";
import { startIconScan } from "../../steam/icons";
import { useTip } from "../../ui/tooltips";
import { runShortcut } from "./shortcuts";
import { BTN_H, CAP_PAD_ACROSS, CAP_PAD_ALONG, capRadius, EDGE_GAP, GAP } from "./styles";
import { docksShown, EMPTY_DOCK_TEXT, EMPTY_DOCK_W, layout, NO_DOCK } from "./layout";
import { glyph } from "./glyphs";
import { useDockRollOut } from "./use-roll-out";
import { useYieldToSteamBar } from "./use-yield-to-bar";
import { useDockStaysUsable } from "./use-stays-usable";
import { useBreathe, usePeek } from "./highlight";
import { customGlyph, customLabel, customTip, customW } from "./button-look";

// A dock: a row or column of the user's buttons (key presses and Steam shortcuts).
// Always visible, or (hover mode) rolled out from a hot zone. Also does its OWN hit-testing for the
// case where Steam's left-hand panel is in front of the dock for input although it is drawn behind it.
export const Dock: FC<{ doc: Document; index: number }> = ({ doc, index }) => {
  const st = useSettings();
  const ed = edit.use(); // [features] a dock being moved or having its buttons rearranged
  const s = draftOf((docksShown(st) ? dockCfg(st, index) : null) ?? NO_DOCK, ed);
  const edited = !!ed && ed.id === s.id;
  const arranging = edited && ed?.mode === "arrange";
  const win = doc.defaultView;
  const hover = s.dockMode === "hover";
  const breathing = useBreathe(); // a custom button, or a whole dock, being worked on in the settings
  const dockKey = st.docks[index]?.id ?? "";
  const wholeDock = breathing === `dock:${dockKey}`;
  // only this dock rolls out: for its own buttons, or its own bar
  const peeking = usePeek() === dockKey; // its settings are being worked on (see peekDockSoon)
  const shown = edited || peeking || wholeDock || (!!breathing && s.customButtons.some((b) => b.id === breathing));
  // Steam's own icons for shortcut buttons: looked for a few times (Steam's menus may not exist yet)
  const needIcons = s.dockEnabled && s.customButtons.some((b) => b.action && !b.label.trim());
  useSafeEffect(() => {
    if (needIcons && win) startIconScan(win);
    return undefined;
  }, [needIcons, win]);
  const panelRef = useRef<HTMLDivElement>(null);

  useWindowSize(win);
  const { open, hold, tabClick } = useDockRollOut(doc, win, hover, index, panelRef);
  useYieldToSteamBar(doc, win, s.dockEnabled, index, panelRef);
  // how far the dock is moved right to get out from under Steam's left-hand menu
  const menuShift = useDockStaysUsable(doc, win, s.dockEnabled, index, panelRef);

  const tip = useTip(win);
  const customs = s.customButtons;
  // a dock without buttons shows nothing, except its placeholder while its settings are being worked on
  const empty = customs.length === 0;
  if (!win || !s.dockEnabled || (empty && !peeking && !edited)) return null;

  const L = layout(s, win);
  // Whole screen pixels. Steam's screen scale is often fractional (1.46 on a Legion Go), so plain CSS sizes put a
  // dock's edges between screen pixels; the browser then redraws hovered buttons unevenly (short lines in the
  // button's colour near the pointer, seen in top corners) and rounds hit-testing at the edges differently from the
  // dock's own checks. So every size, gap, padding and position is rounded to whole screen pixels (px; an offset
  // from the right or bottom edge with fromEnd), and the dock is drawn on its own layer (willChange below).
  const dpr = win.devicePixelRatio || 1;
  const px = (v: number) => Math.round(v * dpr) / dpr;
  const fromEnd = (total: number, v: number) => total - px(total - v);
  const bH = px(BTN_H);
  const gapPx = px(GAP + s.dockGap);
  const line = px(1); // one screen pixel (the backdrop's border)
  // Button Opacity: the shape's colour at that opacity (dark: black; light: a grey that keeps white icons readable
  // even when solid). Hovering makes it stronger; a shape already (nearly) solid lightens a little instead.
  const dark = s.dockShade === "dark";
  const bgA = Math.max(0, Math.min(100, s.buttonOpacity)) / 100;
  const rgb = dark ? "0,0,0" : "120,126,138";
  const hvA = bgA + (dark ? 0.25 : 0.2);
  const vars = {
    "--ma-bg": `rgba(${rgb},${bgA.toFixed(2)})`,
    "--ma-hv": hvA <= 1 ? `rgba(${rgb},${hvA.toFixed(2)})` : dark ? "rgb(46,50,58)" : "rgb(150,156,168)",
    "--ma-gap": `${gapPx}px`, // the space between buttons (see [data-passthru] in CSS)
    "--ma-h": `${bH}px`, // button height, in whole screen pixels
  } as unknown as CSSProperties;

  // the rollout button's own tint and opacity (same colours and hover rule as the dock's buttons)
  const tabDark = s.tabShade === "dark";
  const tabRgb = tabDark ? "0,0,0" : "120,126,138";
  const tabA = Math.max(0, Math.min(100, s.tabOpacity)) / 100;
  const tabHv = tabA + (tabDark ? 0.25 : 0.2);
  const tabVars = {
    "--ma-bg": `rgba(${tabRgb},${tabA.toFixed(2)})`,
    "--ma-hv": tabHv <= 1 ? `rgba(${tabRgb},${tabHv.toFixed(2)})` : tabDark ? "rgb(46,50,58)" : "rgb(150,156,168)",
  };

  const vertical = s.dockVertical;
  const cross = s.dockAlign === "end" ? "flex-end" : s.dockAlign === "center" ? "center" : "flex-start";
  let style: CSSProperties = {
    ...vars,
    position: "fixed",
    display: "flex",
    flexDirection: vertical ? "column" : "row",
    alignItems: vertical ? cross : undefined,
    gap: gapPx,
    zIndex: dockLayer(s.id, ed), // [features] the highest there is, but under the dimmed screen while another dock is edited
    // an always-visible dock is see-through for the mouse except on its buttons (data-passthru), so the
    // gaps between them, and buttons giving way to Steam's bar, let clicks reach Steam underneath
    pointerEvents: hover ? "auto" : "none",
  };
  const widths: number[] = customs.map((b) => px(customW(b)));
  if (empty) widths.push(px(EMPTY_DOCK_W));
  const nBtn = widths.length;
  // "All Buttons Uniform Width" (vertical column): every button shape as wide as the widest one
  const uniformW = vertical && s.dockUniform && nBtn ? Math.max(...widths) : 0;
  const btnW = (w: number) => ({ width: uniformW || w }); // w already in whole screen pixels
  // "Dock Backdrop": the capsule behind the buttons, in its own tint and transparency
  const bdA = Math.max(0, Math.min(1, 1 - s.backdropTransparency / 100));
  const backdrop: CSSProperties = s.dockBackdrop
    ? {
        background: s.backdropShade === "light" ? `rgba(92,98,110,${bdA.toFixed(2)})` : `rgba(14,16,21,${bdA.toFixed(2)})`,
        // its outline is drawn inside its edge (an inset shadow, one screen pixel), not as a border: a border's
        // width is rounded to whole CSS pixels (1.46 screen pixels at a 1.46 scale) and pushed the buttons
        // half a screen pixel off
        boxShadow: `inset 0 0 0 ${line}px rgba(255,255,255,${(0.14 * bdA).toFixed(3)}), 0 4px 14px rgba(0,0,0,${(0.45 * bdA).toFixed(3)})`,
      }
    : {};
  // capsule padding above / below the buttons, and at the sides (along / across the dock, see CAP_PAD_ALONG)
  const padTop = px(vertical ? CAP_PAD_ALONG : CAP_PAD_ACROSS);
  const padSide = px(vertical ? CAP_PAD_ACROSS : CAP_PAD_ALONG);
  if (s.dockBackdrop) backdrop.borderRadius = capRadius(padSide, padTop); // follows the buttons' rounding

  // the dock's size without the capsule's padding: all its buttons, or [features] a scrolling dock's set length
  // (while its buttons are rearranged a scrolling dock shows all of them)
  const widest = uniformW || Math.max(...widths);
  const scroll = isScrolling(s) && !empty && !arranging
    ? scrollBox(s, win, { widths, wide: widest, bH, gap: gapPx, pad: s.dockBackdrop || hover ? px(CAP_PAD_ALONG) : 0, px })
    : null;
  const boxW = scroll ? scroll.w : vertical ? widest : widths.reduce((a, w) => a + w, 0) + (nBtn - 1) * gapPx;
  const boxH = scroll ? scroll.h : vertical ? nBtn * bH + (nBtn - 1) * gapPx : bH;
  const size = arranging ? arrangeScale(s, win, boxW + padSide * 2, boxH + padTop * 2) : s.dockScale / 100;

  if (!hover) {
    const at = onScreen(s, win, boxW * size, boxH * size); // [features] never off the screen
    // with a backdrop the buttons stay exactly where they were: the capsule grows out around them
    const dy = s.dockBackdrop ? padTop : 0;
    const dx = s.dockBackdrop ? padSide : 0;
    if (L.top) style.top = px(at.y - dy);
    else style.bottom = fromEnd(L.H, at.y - dy);
    if (L.right) style.right = fromEnd(L.W, at.x - dx);
    else style.left = px(at.x - dx);
    if (s.dockBackdrop) {
      style = {
        ...style,
        ...backdrop,
        boxSizing: "border-box",
        padding: `${padTop}px ${padSide}px`,
        alignItems: vertical ? cross : "center",
      };
    }
  } else {
    // A row (or column) inside a capsule, centred on the hover spot. Drawn rolled out while open or while its
    // settings are worked on (shown), except for a moment just after switching to roll-out (hold).
    const out = !hold && (open || shown);
    const pw = boxW + padSide * 2;
    const ph = boxH + padTop * 2;
    const cx = (L.zl + L.zr) / 2;
    const cy = (L.zt + L.zb) / 2;
    const clampX = (v: number) => Math.min(Math.max(v, 4), L.W - pw - 4);
    const clampY = (v: number) => Math.min(Math.max(v, 4), L.H - ph - 4);
    const closed: Record<RollDir, string> = {
      down: "inset(0 0 100% 0)",
      up: "inset(100% 0 0 0)",
      right: "inset(0 100% 0 0)",
      left: "inset(0 0 0 100%)",
    };
    style = {
      ...style,
      boxSizing: "border-box",
      width: pw,
      height: ph,
      padding: `${padTop}px ${padSide}px`,
      alignItems: vertical ? cross : "center",
      ...backdrop,
      clipPath: out ? "inset(0 0 0 0)" : closed[s.rollDir],
      opacity: out ? 1 : 0,
      visibility: out ? "visible" : "hidden",
      pointerEvents: open ? "auto" : "none",
      transition: `clip-path .25s ease, opacity .2s ease, visibility 0s linear ${out ? 0 : 0.25}s`,
    };
    if (s.rollDir === "down" || s.rollDir === "up") {
      style.left = px(clampX(cx - pw / 2));
      style.top = px(s.rollDir === "down" ? L.zb + EDGE_GAP : L.zt - EDGE_GAP - ph);
    } else {
      style.top = px(clampY(cy - ph / 2));
      style.left = px(s.rollDir === "right" ? L.zr + EDGE_GAP : L.zl - EDGE_GAP - pw);
    }
  }

  // Always set (also at 0), so the dock slides back when Steam's menu closes instead of jumping.
  style = {
    ...style,
    // Dock Size: scaled from the corner the dock is anchored to (or, in hover mode, from the side facing
    // the hover spot), so a bigger dock grows away from its anchor and never over the screen edge.
    transform: `translateX(${px(menuShift)}px)${size !== 1 ? ` scale(${size})` : ""}`,
    willChange: "transform", // its own layer: redrawn on its own, not with whatever Steam redraws underneath
    transformOrigin: hover
      ? { down: "center top", up: "center bottom", right: "left center", left: "right center" }[s.rollDir]
      : `${/Right/.test(s.dockAnchor) ? "right" : "left"} ${/^top/.test(s.dockAnchor) ? "top" : "bottom"}`,
    transition: [style.transition, "transform .2s ease"].filter(Boolean).join(", "),
    // [features] while it is edited: nothing cut off (a held button is bigger), and no easing behind the pointer
    ...(edited ? { clipPath: "none", transition: "none" } : {}),
  };

  const noFocus = (e: { preventDefault: () => void }) => e.preventDefault();
  // ma-capsule: the dock has a backdrop (its buttons keep their own tint inside it)
  const cls = s.dockBackdrop ? "ma-capsule" : "";
  const panelProps = {
    "data-ma-dock": String(index), "data-passthru": hover ? undefined : "1", "data-vertical": s.dockVertical ? "1" : undefined,
    "data-bridge": s.dockGap === 0 ? "1" : undefined, "data-catch": s.dockBackdrop ? "1" : undefined,
    "data-stroke": s.dockStroke ? "1" : undefined, "data-ma-arrange": arranging ? "" : undefined, className: cls,
  };
  const buttons = customs.map((b) => (
    <button
      key={b.id}
      data-ma-b={b.id}
      className={`ma-btn ma-custom${!edited && (breathing === b.id || wholeDock) ? " ma-breathe" : ""}`}
      style={btnW(px(customW(b)))}
      {...tip.bind(customTip(b), s.dockVertical ? "beside" : "auto")}
      onMouseDown={noFocus}
      onClick={() => {
        tip.hide();
        if (b.action) runShortcut(b.action, doc);
        else pressKeys(b.keys).catch(() => {});
      }}
    >
      <span className="ma-bgl" />
      <span className="ma-hl" />
      <span className="ma-in">{customGlyph(b) ?? customLabel(b)}</span>
    </button>
  ));

  return (
    <>
      {hover && s.showZone && (
        <div
          style={{
            position: "fixed",
            left: L.zl,
            top: L.zt,
            width: s.zoneW,
            height: s.zoneH,
            border: "2px dashed rgba(255,255,255,0.6)",
            borderRadius: 6,
            pointerEvents: "none",
            zIndex: 2147483647,
          }}
        />
      )}
      {hover && s.tabShow && (
        // the visible tab on the hover spot (20j): the spot's size, the dock's tint (never fully see-through),
        // showing the roll-out direction, its name or nothing
        <button
          className="ma-btn ma-tab"
          data-ma-tab={String(index)}
          aria-label={`Roll out ${dockLabel(s, index)}`}
          style={
            {
              ...vars,
              ...tabVars,
              position: "fixed",
              left: px(L.zl),
              top: px(L.zt),
              width: px(s.zoneW),
              height: px(s.zoneH),
              zIndex: 2147483647,
              pointerEvents: "auto",
            } as unknown as CSSProperties
          }
          onMouseDown={noFocus}
          onClick={tabClick}
        >
          <span className="ma-bgl" />
          <span className="ma-hl" />
          <span className="ma-in" style={{ fontSize: 13, padding: "0 6px" }}>
            {s.tabIcon === "arrow"
              ? glyph(<path d={{ down: "M6 9l6 6 6-6", up: "M6 15l6-6 6 6", right: "M9 6l6 6-6 6", left: "M15 6l-6 6 6 6" }[s.rollDir]} strokeWidth={2.4} />)
              : s.tabIcon === "dock"
                ? dockLabel(s, index)
                : s.tabIcon === "name"
                  ? s.tabName.trim()
                  : null}
          </span>
        </button>
      )}
      {scroll ? (
        // [features] Dock Scrolling: the same buttons, in a frame of a set length
        <ScrollFrame dock={s} box={scroll} win={win} style={style} panelRef={panelRef} panelProps={panelProps} gap={gapPx} px={px}
          reveal={customs.some((b) => b.id === breathing) ? breathing : null} onMove={tip.hide}>
          {buttons}
        </ScrollFrame>
      ) : (
        <div ref={panelRef} {...panelProps} style={style}>
          {buttons}
          {empty && (
            <div className="ma-btn ma-custom ma-breathe ma-empty" style={btnW(px(EMPTY_DOCK_W))}>
              <span className="ma-in">{EMPTY_DOCK_TEXT}</span>
            </div>
          )}
        </div>
      )}
      {tip.el}
    </>
  );
};
