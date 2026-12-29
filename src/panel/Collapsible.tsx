// The settings panel's expanding sections, their headings and their closing buttons.
import {
  ButtonItem, DialogButton, DropdownItem, Focusable, PanelSectionRow, SliderField, staticClasses, TextField,
  ToggleField,
} from "@decky/ui";
import * as DeckyUI from "@decky/ui";
import {
  Children, cloneElement, createContext, FC, Fragment, isValidElement, ReactElement, ReactNode, useContext,
  useLayoutEffect, useRef, useState,
} from "react";
import { useSafeEffect } from "../core/safe-effect";
import {
  collapseAll, collapseListeners, KeyMatch, openGroups, openNow, openNowChanged, useAnyOpen,
} from "./open-groups";
import { BelowDropdown, TickSlider } from "./controls";

// Every "Collapse ..." button: its text between two up arrows (the arrow the section bars use).
const upMark = (
  <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none" }}>
    <path d="M4 16l8-8 8 8z" fill="currentColor" />
  </svg>
);
const CloserButton: FC<{ label: string; onClick: () => void; bottomSeparator?: string }> = ({ label, onClick, bottomSeparator }) => (
  <PanelSectionRow>
    <ButtonItem layout="below" onClick={() => onClick()} {...(bottomSeparator ? ({ bottomSeparator } as {}) : {})}>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
        {upMark}
        {label}
        {upMark}
      </span>
    </ButtonItem>
  </PanelSectionRow>
);
export const CollapseAllButton: FC = () => (useAnyOpen() ? <CloserButton label="Collapse All Sections" onClick={() => collapseAll()} /> : null);
// While things above `el` shrink (siblings closing) for `ms`, the panel moves up naturally, but `el` never goes
// higher than two of its own heights below the top of its scrolling area: there it stops (its scrolling container is
// scrolled back by the rest). So a group opened under a long open one ends with its bar near the top, with the bar
// above it (or a bit of what is above) still in view.
// exact: put the bar at that spot even when it is lower down (used after something inside its group shrinks).
function stopAtTop(el: HTMLElement | null, ms: number, exact = false) {
  const w = el?.ownerDocument.defaultView;
  if (!el || !w) return;
  let sc: HTMLElement | null = el.parentElement;
  while (sc && !(/(auto|scroll)/.test(w.getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement;
  const page = el.ownerDocument.scrollingElement as HTMLElement | null;
  const scroller = sc ?? page;
  if (!scroller) return;
  const end = Date.now() + ms;
  let stopped = false; // the user scrolling in the meantime wins
  const stop = () => {
    stopped = true;
  };
  const evs = ["wheel", "touchstart", "keydown"];
  for (const ev of evs) scroller.addEventListener(ev, stop, { once: true, passive: true });
  w.setTimeout(() => evs.forEach((ev) => scroller.removeEventListener(ev, stop)), ms + 50);
  const step = () => {
    if (stopped) return;
    const r = el.getBoundingClientRect();
    const top = (scroller === page ? 0 : scroller.getBoundingClientRect().top) + 2 * r.height;
    const over = top - r.top; // how far the bar is above its stopping point
    if (over > 0.5 || (exact && over < -0.5)) scroller.scrollTop -= over;
    if (Date.now() < end) w.requestAnimationFrame(step);
  };
  w.requestAnimationFrame(step);
}
// Lets something inside a group bring the group's bar to near the top of the panel (e.g. after hiding part of it).
const ToBarCtx = createContext<() => void>(() => {});
// Lets something inside a group shut that group (e.g. "Collapse this Custom Buttons List").
const CollapseCtx = createContext<() => void>(() => {});
// Lets something anywhere inside a main section shut the whole section (back to its title, bar near the top).
const SectionCloseCtx = createContext<() => void>(() => {});
// The ids of the groups a group sits inside (outermost first), so shutting a group can shut every group in it.
const GroupPathCtx = createContext<string[]>([]);
const groupParents = new Map<string, string[]>();
export const CollapseGroupButton: FC<{ label: string; bottomSeparator?: string }> = ({ label, bottomSeparator }) => {
  const close = useContext(CollapseCtx);
  return <CloserButton label={label} onClick={close} bottomSeparator={bottomSeparator} />;
};

// A main section offers SectionCloseCtx to everything in it; other groups pass on the one they are in.
const MaybeSectionClose: FC<{ header: boolean; close: () => void; children: ReactNode }> = ({ header, close, children }) =>
  header ? <SectionCloseCtx.Provider value={close}>{children}</SectionCloseCtx.Provider> : <>{children}</>;
// Shuts the whole main section it is in, back to the section's title (its bar near the top of the panel).
export const SectionCloserButton: FC<{ label: string; bottomSeparator?: string; before?: () => void }> = ({ label, bottomSeparator, before }) => {
  const close = useContext(SectionCloseCtx);
  return (
    <CloserButton
      label={label}
      bottomSeparator={bottomSeparator}
      onClick={() => {
        before?.();
        close();
      }}
    />
  );
};

// ---- dividers, by position ----
// Rows inside a group are separated by Steam's own lines. The last row of a group never draws its own
// line: a group's closing line comes from the group (see endLine), and groups nested in another group
// have none. So whatever is last in a group, in any order, there is never a double line or a gap.
// The last row is found in the group's content as written (through fragments, rows and plain boxes)
// and its line turned off; anything that is itself a group closes itself.
const LINE_OWNERS = new Set<unknown>([ToggleField, SliderField, ButtonItem, DropdownItem, TextField]);
function withoutLastLine(node: ReactNode): ReactNode {
  const items = Children.toArray(node);
  for (let i = items.length - 1; i >= 0; i--) {
    const el = items[i];
    if (!isValidElement(el)) continue; // nothing drawn (false, null) or plain text
    const type = el.type as unknown;
    if (LINE_OWNERS.has(type) || [BelowDropdown, CollapseGroupButton, TickSlider, AdvToggle, SectionCloserButton].includes(type as never)) {
      items[i] = cloneElement(el as ReactElement<{ bottomSeparator?: string }>, { bottomSeparator: "none" });
    } else if (type === Fragment || type === PanelSectionRow || typeof type === "string") {
      const kids = (el.props as { children?: ReactNode }).children;
      if (kids !== undefined && kids !== null) items[i] = cloneElement(el, undefined, withoutLastLine(kids));
    }
    // a nested group (Collapsible) or another component: leaves its own lines as they are
    return items;
  }
  return items;
}
// A collapsible group that slides open (content is removed from the tree when closed,
// so gamepad focus can't land on hidden rows).
// nested: a subsection inside a subsection (Dock Location, Dock Appearance, Custom Buttons): a slimmer bar
// with no dividers between them while shut; open, a line closes it off.
// endLine: the group draws its own divider: under the bar while shut, and below everything in it while
// open, sliding down as it opens (see "dividers, by position" above).
// onHover: called while the pointer (or controller focus) is on the bar.
// description (top-level sections only): one sentence in small text between Steam's section title and the
// bar, always shown.
// closes: ids of sibling groups that shut when this one opens (only one of them open at a time).
// master (top-level sections only): the section's on/off switch, drawn with the title (which the section then
// draws itself, instead of Steam's PanelSection title). Off: only the title, switch and description stay; the
// bar and everything inside are not shown, and every setting inside keeps its value for when it is back on.
// A section with nothing inside but its switch has no bar.
// roomAfter: while the group is open, a clear space (OPEN_ROOM) before whatever follows it, like the one after an
// open main section. Nested groups always have it.
const OPEN_ROOM = 31; // px, from an open group's closing line to the next bar or button
// The top of the highest thing really drawn in `el` (its buttons and innermost parts), leaving out padding.
function drawnTop(el: Element): number | null {
  let edge: number | null = null;
  for (const e of [el, ...Array.from(el.querySelectorAll("*"))]) {
    if ((e.tagName !== "BUTTON" && e.children.length) || e.hasAttribute("data-ma-room")) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (edge === null || r.top < edge) edge = r.top;
  }
  return edge;
}
export const Collapsible: FC<{
  roomAfter?: boolean;
  master?: { on: boolean; set: (on: boolean) => void };
  title: string;
  id?: string;
  header?: boolean;
  description?: string;
  closes?: string[];
  nested?: boolean;
  endLine?: boolean;
  onHover?: (on: boolean) => void;
  children?: ReactNode;
}> = ({ title, id, header, master, description, closes, nested, endLine, roomAfter, onHover, children }) => {
  const key = id ?? title;
  const parents = useContext(GroupPathCtx);
  groupParents.set(key, parents);
  // the same array while nothing changes, so the groups inside are not redrawn for nothing
  const pathRef = useRef<string[]>([]);
  if (pathRef.current.length !== parents.length + 1 || pathRef.current[parents.length] !== key || parents.some((x, i) => pathRef.current[i] !== x))
    pathRef.current = [...parents, key];
  const myPath = pathRef.current;
  // decided once, when the group first appears; shown closed -> forget any earlier open state
  const [wasOpen] = useState(() => openGroups.has(key)); // kept until Steam / the plugin restarts
  const [open, setOpenState] = useState(wasOpen);
  const me = useRef({}).current; // this group, in openNow while open on screen
  useSafeEffect(() => {
    if (!open) return undefined;
    openNow.set(me, key);
    openNowChanged();
    return () => {
      openNow.delete(me);
      openNowChanged();
    };
  }, [open]);
  // Shutting a group (its bar, a "Collapse ..." button or "Collapse All ...") also shuts the groups inside it
  // (drawn inside it: see GroupPathCtx; or with ids starting with this one's and a dash: a dock's Dock Location,
  // Dock Appearance and Custom Buttons), so it opens again tidy. Session choices such as Advanced Appearance
  // Settings are left as they are.
  const openBefore = useRef(open);
  useSafeEffect(() => {
    if (openBefore.current && !open) collapseAll((k) => k.startsWith(`${key}-`) || !!groupParents.get(k)?.includes(key));
    openBefore.current = open;
    return undefined;
  }, [open]);
  useSafeEffect(() => {
    const shut = (match: KeyMatch) => {
      if (match(key)) setOpenState(false);
    };
    collapseListeners.add(shut);
    return () => {
      collapseListeners.delete(shut);
    };
  }, []);
  const [mounted, setMounted] = useState(wasOpen);
  const [shown, setShown] = useState(wasOpen);
  const setOpen = (f: (o: boolean) => boolean) =>
    setOpenState((o) => {
      const n = f(o);
      if (n) openGroups.add(key);
      else openGroups.delete(key);
      if (n && !o && closes?.length) {
        window.setTimeout(() => {
          stopAtTop(rowRef.current ?? barRef.current, 600); // the siblings close (0.3 s): the panel moves up, this bar stops near the top
          collapseAll((k) => closes.includes(k));
        }, 0);
      }
      return n;
    });
  useSafeEffect(() => {
    if (open) {
      setMounted(true);
      const t = window.setTimeout(() => setShown(true), 20);
      return () => window.clearTimeout(t);
    }
    setShown(false);
    const t = window.setTimeout(() => setMounted(false), 320);
    return () => window.clearTimeout(t);
  }, [open]);
  // Top-level sections (header): Steam's own section title (drawn by the PanelSection around this group)
  // is followed by a slim full-width bar with an arrow that opens and closes the section (the pattern
  // CSS Loader uses for theme options). Equal space above and below the bar; a thin line closes off a
  // shut section, an open one ends with its own last row's line.
  const barRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<HTMLDivElement>(null); // extra space after an expanded section (see below)
  const rowRef = useRef<HTMLDivElement>(null); // the bar of a nested or plain group (see stopAtTop)
  // Steam's normal gap between sections looks too big under a row of shut sections. The real spacing
  // is measured on screen and the next section pulled up, so the space after this section's line
  // matches the space between its title and its bar (whatever sizes Steam and CSS themes use).
  // While the section is expanded that space is about 2.4 times as big, so the next title stands clear of its last setting.
  const hasBody = Children.toArray(children).length > 0;
  const barShown = !master || (master.on && hasBody);
  useLayoutEffect(() => {
    if (!header) return undefined;
    const tighten = () => {
      try {
        const bar = barRef.current;
        const end = endRef.current;
        if (!bar || !end) return;
        end.style.marginBottom = "0px";
        const doc = bar.ownerDocument;
        const textBox = (el: Element | null) => {
          if (!el || !(el.textContent ?? "").trim()) return null;
          const r = doc.createRange();
          r.selectNodeContents(el);
          return r.getBoundingClientRect();
        };
        // the text just above the bar: the description if there is one, otherwise this section's title (Steam's)
        // (the description's text itself, not its box, whose padding is part of the gap)
        let above = bar.previousElementSibling;
        if (above?.hasAttribute("data-ma-desc")) above = above.querySelector("[data-ma-desc-text]");
        const t = textBox(above);
        // (switched off there is no bar, only its line, at the same distance: spaced like a shut section)
        const barTop = bar.firstElementChild ? bar.firstElementChild.getBoundingClientRect().top : bar.getBoundingClientRect().bottom - 1;
        const target = t ? Math.max(4, barTop - t.bottom) : 12;
        let root: HTMLElement | null = bar.parentElement;
        for (let i = 0; root && !root.nextElementSibling && i < 3; i++) root = root.parentElement;
        const next = root?.nextElementSibling ?? null;
        if (!next) return;
        const leaf = Array.from(next.querySelectorAll("*")).find((e) => e.children.length === 0 && (e.textContent ?? "").trim());
        const nt = textBox(leaf ?? next);
        if (!nt) return;
        const room = roomRef.current;
        const gap = nt.top - end.getBoundingClientRect().bottom - (room?.getBoundingClientRect().height ?? 0);
        if (gap > target + 1) end.style.marginBottom = `${-(gap - target)}px`;
        if (room) room.style.height = open && barShown ? `${Math.min(gap, target) * 1.4}px` : "0px"; // eases, like the section
      } catch {
        /* spacing is cosmetic */
      }
    };
    tighten();
    const w = barRef.current?.ownerDocument.defaultView;
    const t1 = w?.setTimeout(tighten, 120);
    const t2 = w?.setTimeout(tighten, 400);
    return () => {
      if (t1) w?.clearTimeout(t1);
      if (t2) w?.clearTimeout(t2);
    };
  }, [header, open, mounted, barShown]);
  // Docks and the groups inside them (roomAfter, nested): what already lies between the open group's end and the next
  // thing is measured, and the rest up to OPEN_ROOM added. Measured so that it is also right while the group slides.
  const bodyRef = useRef<HTMLDivElement>(null); // the sliding box around the group's rows
  const lineRef = useRef<HTMLDivElement>(null); // the closing line (endLine)
  const spaced = !header && (!!nested || !!roomAfter);
  useLayoutEffect(() => {
    const room = roomRef.current;
    if (!spaced || !room) return undefined;
    if (!open || !mounted) {
      room.style.height = "0px";
      return undefined;
    }
    const measure = () => {
      try {
        let at: Element | null = room;
        for (let i = 0; at && !at.nextElementSibling && i < 3; i++) at = at.parentElement;
        const next = at?.nextElementSibling;
        const top = next && drawnTop(next);
        if (top === null || top === undefined) return;
        // the closing line: a dock's lies under its sliding box; a nested group's is the last thing inside it
        const from = (nested ? bodyRef : lineRef).current?.getBoundingClientRect().bottom;
        if (from === undefined) return;
        const already = top - from - room.getBoundingClientRect().height;
        room.style.height = `${Math.max(0, OPEN_ROOM - already)}px`; // eases, like the group
      } catch {
        /* spacing is cosmetic */
      }
    };
    measure();
    const w = room.ownerDocument.defaultView;
    const timers = [120, 400].map((ms) => w?.setTimeout(measure, ms));
    return () => timers.forEach((t) => w?.clearTimeout(t));
  });
  const headerRow = header ? (
    <>
      {master && (
        <Focusable style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <SectionTitle text={title} />
          <SectionSwitch on={master.on} set={master.set} title={title} />
        </Focusable>
      )}
      {description && (
        // always shown, open or shut; close under the title, like a subtitle, then the usual gap down to the
        // bar (with the bar's own 6 px padding), which the space after a shut section's line copies (tighten)
        <div data-ma-desc="" style={{ fontSize: 12, lineHeight: "16px", color: "#8b929a", paddingTop: master ? 4 : 0, paddingBottom: 5 }}>
          <span data-ma-desc-text="">{description}</span>
        </div>
      )}
      {!barShown ? (
        // switched off (or nothing inside): just the line that closes off a shut section
        <div ref={barRef} style={{ paddingTop: 6, borderBottom: "1px solid rgba(255,255,255,0.08)" }} />
      ) : (
      <div ref={barRef} style={{ paddingTop: 6, paddingBottom: 6, borderBottom: open ? "none" : "1px solid rgba(255,255,255,0.08)" }}>
        <DialogButton
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? `Hide ${title}` : `Show ${title}`}
          style={{ minWidth: 0, minHeight: 0, width: "100%", height: 16, padding: 0, lineHeight: "16px", display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
            <path d={open ? "M4 16l8-8 8 8z" : "M4 8l8 8 8-8z"} fill="currentColor" />
          </svg>
        </DialogButton>
      </div>
      )}
    </>
  ) : null;
  const arrowMark = (
    <span
      style={{
        display: "inline-block",
        marginRight: 10,
        transition: "transform .25s ease",
        transform: open ? "rotate(90deg)" : "rotate(0deg)",
      }}
    >
      ▸
    </span>
  );
  const nestedRow = nested ? (
    <div ref={rowRef} style={{ padding: "3px 0" }}>
      <DialogButton
        onClick={() => setOpen((o) => !o)}
        style={{ width: "100%", minWidth: 0, minHeight: 0, padding: "5px 12px", lineHeight: "20px" }}
      >
        {arrowMark}
        {title}
      </DialogButton>
    </div>
  ) : null;
  return (
    <>
      {headerRow ?? nestedRow ?? (
      <div
        ref={rowRef}
        onMouseEnter={onHover && (() => onHover(true))}
        onMouseLeave={onHover && (() => onHover(false))}
        onFocus={onHover && (() => onHover(true))}
        onBlur={onHover && (() => onHover(false))}
      >
      <PanelSectionRow>
        {/* Steam's divider under the bar only while the group is shut: open, the bar runs straight into
            its own settings. (Passed untyped, so a version without the option just ignores it.) */}
        <ButtonItem
          layout="below"
          {...({ bottomSeparator: open || endLine ? "none" : "standard" } as {})}
          onClick={() => setOpen((o) => !o)}
        >
          <span
            style={{
              display: "inline-block",
              marginRight: 10,
              transition: "transform .25s ease",
              transform: open ? "rotate(90deg)" : "rotate(0deg)",
            }}
          >
            ▸
          </span>
          {title}
        </ButtonItem>
      </PanelSectionRow>
      </div>
      )}
      {mounted && barShown && (
        <div
          ref={bodyRef}
          style={{
            display: "grid",
            gridTemplateRows: shown ? "1fr" : "0fr",
            opacity: shown ? 1 : 0,
            transition: "grid-template-rows .3s ease, opacity .3s ease",
          }}
        >
          <div style={{ overflow: "hidden", minHeight: 0 }}>
            {/* a "Collapse ..." button at the bottom shuts the group and brings its bar back down to near the
                top of the panel if it is above that (off screen), like opening a group does */}
            <CollapseCtx.Provider
              value={() => {
                setOpen(() => false);
                stopAtTop(rowRef.current ?? barRef.current, 600);
              }}
            >
              <ToBarCtx.Provider value={() => stopAtTop(rowRef.current ?? barRef.current, 600, true)}>
              <GroupPathCtx.Provider value={myPath}>
              <MaybeSectionClose header={!!header} close={() => {
                setOpen(() => false);
                stopAtTop(barRef.current, 600);
              }}>
              {header ? (
                // with endLine the section draws its closing line itself and the last row's own line goes
                // (Steam drew one there on some devices and not on others)
                <div style={{ paddingLeft: 8 }}>{endLine ? withoutLastLine(children) : children}</div>
              ) : nested ? (
                // closed off by a line while open (23d), so the next group's bar reads as a new group; it slides
                // and fades with the group. The last row's own line goes, so there is always exactly one
                <div>
                  {withoutLastLine(children)}
                  <div data-ma-groupline="" style={{ height: 1, background: "rgba(255,255,255,0.1)", marginTop: 6 }} />
                </div>
              ) : (
                withoutLastLine(children)
              )}
              </MaybeSectionClose>
              </GroupPathCtx.Provider>
              </ToBarCtx.Provider>
            </CollapseCtx.Provider>
          </div>
        </div>
      )}
      {endLine && (!header || (mounted && barShown)) && (
        <div
          ref={lineRef}
          style={{
            height: 1,
            background: "rgba(255,255,255,0.1)",
            marginTop: mounted ? 6 : 0,
            marginBottom: 2,
            transition: "margin-top .3s ease",
          }}
        />
      )}
      {header && <div ref={endRef} />}
      {(header || spaced) && <div ref={roomRef} data-ma-room="" style={{ height: 0, transition: "height .3s ease" }} />}
    </>
  );
};
// A main section's title, drawn by the section itself (to have its switch beside it). Steam's title class alone
// does not give the look outside Steam's own section, so the look of Steam's real section title (the Help
// section's) is copied: size, weight, capitals, colour; bold white capitals if there is none to copy.
const SectionTitle: FC<{ text: string }> = ({ text }) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const w = el?.ownerDocument.defaultView;
    if (!el || !w || !SECTION_TITLE_CLASS) return;
    const real = Array.from(el.ownerDocument.getElementsByClassName(SECTION_TITLE_CLASS)).find((e) => !e.hasAttribute("data-ma-title"));
    if (!real) return;
    const cs = w.getComputedStyle(real);
    for (const k of ["fontSize", "fontWeight", "fontFamily", "letterSpacing", "textTransform", "color", "lineHeight"] as const) {
      if (cs[k]) el.style[k] = cs[k];
    }
  });
  return (
    <div
      ref={ref}
      data-ma-title=""
      className={SECTION_TITLE_CLASS}
      style={{ flex: 1, minWidth: 0, fontWeight: 700, textTransform: "uppercase", color: "#fff" }}
    >
      {text}
    </div>
  );
};
// A top-level section's on/off switch (Steam's own switch, as in its settings; a plain On / Off button if this
// Steam / Decky version does not offer it).
const SECTION_TITLE_CLASS = ((staticClasses as unknown as Record<string, string>).PanelSectionTitle ?? "") as string;
const SectionSwitch: FC<{ on: boolean; set: (on: boolean) => void; title: string }> = ({ on, set, title }) => {
  const Toggle = (DeckyUI as unknown as { Toggle?: FC<{ value: boolean; onChange?: (v: boolean) => void }> }).Toggle;
  if (Toggle) return <Toggle value={on} onChange={(v) => set(v)} />;
  return (
    <DialogButton
      aria-label={`${title}: ${on ? "on" : "off"}`}
      onClick={() => set(!on)}
      style={{ minWidth: 0, width: 56, padding: "2px 8px" }}
    >
      {on ? "On" : "Off"}
    </DialogButton>
  );
};

// "Advanced Appearance Settings" / "Hide Advanced Appearance Settings" at the bottom of Dock Appearance ("Hide All
// ..." while the Rollout Advanced Settings show too: it hides both, and is the only way to hide those). Hiding
// brings Dock Appearance's bar to near the top of the panel, so the whole (now shorter) group is in view.
export const AdvToggle: FC<{ adv: boolean; all?: boolean; onToggle: (on: boolean) => void; bottomSeparator?: string }> = ({ adv, all, onToggle, bottomSeparator }) => {
  const toBar = useContext(ToBarCtx);
  return (
    <ButtonItem
      layout="below"
      {...({ bottomSeparator } as {})}
      onClick={() => {
        onToggle(!adv);
        if (adv) toBar();
      }}
    >
      {adv ? (
        // hiding works like the "Collapse ..." buttons, so it wears their up arrows
        <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
          {upMark}
          {all ? "Hide All Advanced Appearance Settings" : "Hide Advanced Appearance Settings"}
          {upMark}
        </span>
      ) : (
        "Advanced Appearance Settings"
      )}
    </ButtonItem>
  );
};
