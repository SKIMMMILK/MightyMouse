# Architecture and decision log

Audience: a future maintainer (human or AI) who needs to understand *how* Mighty Mouse is put together and
*why* things are the way they are. Steam's UI is private and changes between versions, so most decisions
below are defensive. Start with "Start here", then the map you need.

Contents: Start here · Code map · Settings · Feature map (with how to remove each feature) · Steam and Decky
internals used · After a SteamOS or Decky update · Frontend decisions · Backend decisions · Performance ·
Testing · Audit notes and items for discussion · Known limits

## Start here

- `src/features/experimental/` - features still being tried, each with an on/off flag, joined to the rest only at
  places marked `[features]`. Start with its `README.md`.
- `src/` - frontend (TypeScript/React running inside Steam's UI): overlay (row arrows, docks, clock button,
  Accessibility-page button), settings panel, on-screen-keyboard logic, middle-drag. One folder per job, see the code
  map. `src/index.tsx` only starts and stops it.
- `main.py` - backend (Python, runs as root inside Decky). Settings storage, mouse-button chords, virtual keyboard,
  Steam web-browser text-field watcher, audio output switching, Game Mode check. Sections marked `# ---- name ----`.
- `plugin.json` - Decky metadata; `"flags": ["root"]` is needed to read `/dev/input`.
- `dev/` - tests, benchmark and type check. Not part of the plugin, never copied to the device. See `dev/README.md`.
- `PUBLISHING.md` - release checklist. `README.md` - user-facing description.

Ground rules the code follows (keep them when changing things):
1. **Never break Steam.** Every call into Steam's private objects is wrapped (`try`, optional chaining) and has a
   fallback or does nothing; React effects run through `useSafeEffect`, render errors are caught by `Boundary`.
2. **Find things by behaviour or shape, not by Steam's class names** (they are hashed and change). Where a
   name fragment is used anyway, there is always a second way (see the internals table).
3. **Log what can't be seen from outside.** Unusual situations write one short line to the plugin log (via
   `logDebug`), named so they can be searched (`dock ...`, `osk ...`, `overlay kb ...`, `no-arrows ...`).
4. **A switched-off feature costs nothing.** Its timers and listeners are not started.
5. **Settings defaults live in two places that must match:** `DEFAULTS` in `src/core/settings.ts` and in `main.py`.

## Code map

The frontend was one file of 6,500 lines until build 2026-12-28b; the split moved code without changing it. The comments
at the top of each file say more.

A file only imports from its own folder or a folder below it, in this order (`dev/typecheck/layers.js` checks this):

`index.tsx` > `overlay/` and `panel/` > `features/` > `ui/` > `steam/` > `core/`

Features do not import each other, except that all of them may use `features/rows/`. A new feature gets its own file
or folder in `features/`.

| Where | What is in it |
|---|---|
| `index.tsx` | `definePlugin`: loads settings, mounts the overlay, listens for backend events, cleans up |
| **`core/`** | **no Steam, no interface** |
| `settings.ts` | `Settings` and `DockCfg` types, `DEFAULTS`, `DOCK_DEFAULTS`, `MAIN_DOCK`, the `current` store, `update`, `useSettings`, `dockCfg`, `updateDock` |
| `signals.ts`, `safe-effect.ts`, `shared-interval.ts` | `makeSignal` / `useSignal`; `useSafeEffect`; `sharedInterval`, `useWindowSize` |
| `backend.ts`, `build.ts`, `keys.ts` | shared calls to `main.py`; `BUILD`; Linux key names, `PRESETS` |
| **`steam/`** | **Steam's private internals: look here first when a Steam update breaks something** |
| `internals.ts` | small helpers: `mainDocument`, `callIf`, `fiberProps`, `nav` / `go` / `qamTab`, `QAM_TABS`, `toast`, `isGameMode` |
| `quick-access.ts`, `side-menus.ts` | `openQam`, `toggleQam`, `openPluginPanel`; `qamOpen`, `openSideMenu`, `sideMenuFor` |
| `scroll-guard.ts` | stops Steam jumping the page when the Quick Access Menu opens/closes |
| `keyboard.ts` | the `openOsk` ladder, `toggleOsk`, `kbFlag`, `findVkm`, `keyboardInDom` |
| `windows.ts` | `promoteToTopLayer`, `otherSteamWindows`, `isGameWindow`, `steamElementAt` |
| `bottom-bar.ts` | `steamBarRect`, `steamBarButtonAt`, `isClickable` |
| `icons.tsx` | `MightyIcon`, `scanSteamIcons` (borrows Steam's own menu icons), `FALLBACK_ICONS` |
| `screen-reader.ts`, `magnifier.ts`, `audio.ts` | `toggleScreenReader`; `toggleMagnifier` (backend `magnifier_toggle`); `cycleAudio`, `audioToast` |
| **`ui/`** | `Boundary.tsx` (error boundary), `tooltips.tsx` (`useTip`) |
| **`features/rows/`** | **Steam's sideways rows, for every feature that needs them** |
| `scrollers.ts`, `box-art.ts` | `isScroller`, `looksLikePage`, `isShown`, `pickScroller`, `rowAt`; `artBand`, `rememberedArt` |
| `middle-drag.ts` | `useMiddleDrag`, `useWheelRelease` |
| **`features/row-arrows/`** | `HoverArrows.tsx` (hovered row), `all-rows.ts` ("Arrows on All Rows"), `placement.ts` (`arrowPlacement`, `visibleBand`), `FadeArrow.tsx`, `nav-hider.ts` |
| **`features/docks/`** | `Dock.tsx` (one per dock) and its hooks `use-roll-out.ts`, `use-stays-usable.ts`, `use-yield-to-bar.ts` |
| `shortcuts.tsx` | `SHORTCUTS` (every dock button action), `runShortcut` |
| `new-dock.ts`, `layout.ts`, `styles.ts` | `newDock`, `DOCK_TEMPLATES`; `layout`, empty docks; `CSS` and sizes |
| `glyphs.tsx`, `button-look.tsx`, `highlight.ts` | drawn symbols; what a button shows (`customGlyph`...); breathing and peeking |
| **`features/`** | `clock/ClockButton.tsx`, `accessibility-page.tsx` (`AccessibilityShortcut`, `PluginTitle`), `auto-keyboard.ts` (`useAutoOsk`) |
| **`overlay/`** | `Overlay.tsx`, `use-overlay-hidden.ts` (`useOverlayHidden`: hiding under the keyboard) |
| **`panel/`** | `Content.tsx` (the whole panel), `DockSettings.tsx` (one dock) |
| `Collapsible.tsx`, `open-groups.ts` | sections, groups, closers, `withoutLastLine` (dividers); which groups are open |
| `custom-buttons.tsx`, `ChordRow.tsx`, `controls.tsx` | `KeyRow`, `actionOptions`; `ChordRow`, `useKeyListen`; `BelowDropdown`, `TickSlider` |
| `add-dock-menu.tsx`, `ResetAllButton.tsx` | `popupMenu`, `showTemplateMenu`, `CORNERS`, `copyDock`, `addDock`; reset to defaults |

**Variables shared between files.** A file can read another file's `let` but not assign to it, so the four that are
changed from elsewhere have a setter beside them: `setCurrent`, `setPluginName`, `setLastScroller`, `setHaltMomentum`.

`main.py`: constants and key map · `_WS` (minimal WebSocket client) · `Plugin`: start-up (`_main`), one-time
upgrades, unload/uninstall, Game Mode, audio output, settings (`get_settings`, `set_settings`, `_clean_docks`,
`_clean_buttons`), virtual keyboard (`press_keys`), log helpers, settings file, web-browser text fields, device
handling, chord detection.

## Settings

- The frontend keeps the settings in `current`; `update(patch)` changes them, tells every component
  (`settingsSignal`) and sends the patch to the backend (`set_settings`), which validates and saves it.
- **Docks:** every dock is an entry in `docks` (at most 4), with the options in `DockCfg` plus an `id`; the first
  one is no different and can be removed (the list can be empty). Its buttons are its `customButtons` (key presses
  or Steam shortcuts, including Quick Access `qam`, keyboard `osk` and the scroll buttons). Always read a dock
  through `dockCfg(settings, index)`, which fills any missing option from `DOCK_DEFAULTS`; write through
  `updateDock(index, patch)`. A fresh install gets `MAIN_DOCK` (bottom left; Home, Library, Quick Access,
  Keyboard), defined in both files.
- **Adding a setting:** add it to `Settings` and `DEFAULTS` in `src/core/settings.ts` AND to `DEFAULTS` in `main.py`
  (same default). A per-dock option goes in `DockCfg` and `DOCK_DEFAULTS` (and `MAIN_DOCK` if the Main Dock's
  differs) in `src/core/settings.ts` and in `DOCK_DEFAULTS` in `main.py` (`DOCK_KEYS` there is made from it). Saved
  files that lack it get the default automatically (`dockCfg` on the frontend, `_clean_docks` on load).
- **Removing a setting:** delete it from those same places. Old saved values are dropped on their own: the
  backend keeps only keys that are in its `DEFAULTS` and rewrites the file without the rest.
- **One-time upgrades** (`_upgrade_old_settings` and `_docks_from_old` in `main.py`, plus the "saved before the
  Dock Backdrop option" lines in `_clean_docks`) convert values saved by test builds: among them the old layout,
  where the first dock's options were top-level settings with three built-in buttons (Quick Access, keyboard,
  scroll) and docks 2-4 were `extraDocks`. Each old dock becomes an entry in `docks` that looks exactly the same
  (verified on eleven kinds of old settings files). See the comment there for when they can be deleted.

## Feature map

Every feature has its own switch, so the quickest way to retire one (for example because Valve adds the same
thing to Steam) is to change its default to off in both `DEFAULTS` and remove its row from the settings panel.
The "Remove cleanly" column says what to delete for a full removal. After removing code, run the type check
(it reports anything left unused) and the tests (`dev/README.md`).

| Feature | Settings | Frontend | Backend | Remove cleanly |
|---|---|---|---|---|
| **Row arrows** (hovered row) | `arrows` (and the section switch `navAll`), `arrowShade`, `arrowIntensity`, `arrowFlush`, `arrowFixed`, `gameArrowOffset`, `gameArrowHeight` | `HoverArrows`, `FadeArrow`, `arrowPlacement`, `steadyBand`, `artBand`, `rememberedArt`, `visibleBand`; "Mouse Navigation" group in `Content` | - | Remove `<HoverArrows>` from `Overlay`, the component and the arrow helpers, the settings and their panel rows. Keep `isScroller`/`isShown`/`rowAt`: middle-drag and the dock's scroll buttons use them. |
| **Arrows on All Rows** | `arrowsAll` | `createAllRows` (made by `HoverArrows`): `scanRows`, `updateExtras`, `extras` state; hides on controller/keyboard input (`vgp_onbuttondown`) | - | Delete the `extras` parts of `HoverArrows` and the setting. |
| **Middle-mouse drag** | `middleDrag` (and the section switch `navAll`) | `useMiddleDrag`, `haltMomentum`, `markRowActive`/`rowActivity` | - | Remove the hook call in `Overlay`, the hook and the setting. `useWheelRelease` is separate (always on, a fix for Steam). |
| **Clock button** | `clockButton`, `clockHover` | `ClockButton`, `findClock`, `clockItem` | - | Remove `<ClockButton>` from `Overlay`, the component and the setting. |
| **Docks** (up to four) | `docks`, `docksAll` | `Dock`, `layout`, `CSS`, glyphs, `SHORTCUTS`, templates and Location, `DockSettings`, breathing/peek, the empty-dock placeholder (`EMPTY_DOCK_TEXT`) | `press_keys` (uinput), `_clean_docks`, `_clean_buttons`, `DOCK_DEFAULTS`, `MAIN_DOCK` | Remove the `<Dock>` elements from `Overlay`, the dock sections, `DockSettings` and the "Dock" group in `Content`, and `docks` / `docksAll` and the dock defaults (both files). |
| - dock button: screen reader | (a `SHORTCUTS` entry) | `toggleScreenReader` (`SteamClient.Settings.SetSetting`, field 26001) | `is_game_mode` | Delete the `SHORTCUTS` entry, the function and `is_game_mode`. (See "Retiring a dock button action" below.) |
| - dock button: magnifier | (a `SHORTCUTS` entry) | `toggleMagnifier` | `magnifier_toggle`, `_x_env`, `_xprop` | Delete the entry and the function. |
| - dock button: audio output | (a `SHORTCUTS` entry) | `cycleAudio`, `audioToast` | `cycle_audio_output`, `_as_user` (pactl) | Delete the entry, the functions and the two backend methods. |
| - dock buttons: Steam shortcuts | (`SHORTCUTS` entries) | `go(...)` paths, `qamTab`, `QAM_TABS`, `scanSteamIcons` | - | Delete entries; their fallback icons in `FALLBACK_ICONS`. |
| - dock: give way to Steam's bottom bar | - | `steamBarRect`, `steamBarButtonAt`, `useYieldToSteamBar` | - | Delete `use-yield-to-bar.ts` and its call in `Dock`, and `steam/bottom-bar.ts` (keep `bottomStack`). |
| - dock: clear Steam's left menu | - | `followMenu` in `Dock`, `openSideMenu`, `STEAM_MENU_CLEARANCE` | - | Delete those. |
| **Click-to-keyboard** | `autoOsk`, `autoOskWeb` (web pages), `dockOsk` (dock button) | `useAutoOsk`, `openOsk`, `toggleOsk`, `kbFlag`, `findVkm` | `_web_loop`, `_attach`, `_list_targets`, `WEB_JS`, `_WS` (web pages only) | Remove the hook call in `Overlay`, those functions and settings; the backend web watcher if the web part goes too. |
| **Hiding under the keyboard** | - (always on) | `useOverlayHidden`, `keyboardInDom` | - | Needed by arrows and docks; remove only with them. |
| **Mouse chords** | `chordEnabled`, `chordLmrAction`, `chordLmrKeys`, `chordSideAction`, `chordSideKeys`, `holdMs` | `ChordRow`, chord group in `Content`, `steam_menu_chord`/`qam_chord` listeners in the plugin entry | `_scan_loop`, `_is_mouse`, `_on_readable`, `_check_chord`, `_chord_wait`, `CHORDS` | Remove all of those. Root (the `plugin.json` flag) is needed for chords (`/dev/input`), key presses (`/dev/uinput`) and the audio button (runs `pactl` as the desktop user); the flag can go only if all three do. |
| **Accessibility-page button** | `accessEntry` | `AccessibilityShortcut`, `openPluginPanel` | - | Remove `<AccessibilityShortcut>` from `Overlay`, the component and the setting (`openPluginPanel` is also used by a dock shortcut). |
| **Scroll guard** (Quick Access opening/closing doesn't jump the page) | - (always on) | `steam/scroll-guard.ts`, `armScrollGuard` | - | Remove the `armScrollGuard` calls and the file. |

**Retiring a dock button action** (an entry in `SHORTCUTS`): buttons users already added keep their place but show
"?" and do nothing (`customLabel`, `runShortcut`). To tidy them away, also drop buttons with that action in the
backend's `_clean_buttons` (it runs on every save) or in a one-time upgrade on load.

## Steam and Decky internals used

These are the places a SteamOS, Steam client or Decky update can break. Each degrades to "does nothing" rather
than crashing. The log line to look for is given where there is one.

| Internal | Used for | If it changes |
|---|---|---|
| `Router.WindowStore.GamepadUIMainWindowInstance` (`.MenuStore.m_eOpenSideMenu`, `.BrowserWindow`, `.VirtualKeyboardManager`, `.m_history`) | is the left/QAM menu open; Steam's main window; the keyboard; the current page (Accessibility-page button, with a page-text fallback) | dock stops sliding clear of the left menu; QAM open/close detection falls back to a DOM check (`qamOpen`) |
| `Navigation.OpenQuickAccessMenu(tab)`, `.OpenSideMenu(2)`, `.OpenMainMenu()`, `.CloseSideMenus()`, `.Navigate(path)` | clock button, chords, dock shortcuts; paths `/library/home`, `/library`, `/library/downloads`, `/media/grid`, `/settings`; QAM tab numbers in `QAM_TABS` (Decky = 999) | a shortcut opens the wrong place or nothing; check `QAM_TABS` and the paths |
| `VirtualKeyboardManager` (`IsShowingVirtualKeyboard`, show/hide methods) | opening the on-screen keyboard; knowing it is up | `osk ...` and `overlay kb ...` lines; `kbFlag` already unwraps an observable object |
| Keyboard element names containing `Layout_` / `Row_` / `irtualKeyboard` | where the keyboard is on screen | dock may not hide over the keyboard; a shape probe is the fallback |
| `SteamClient.Settings.SetSetting` with base64 protobuf, field 26001; `settingsStore.m_ClientSettings.accessibility_screen_reader_enabled` | screen reader button | `screen reader ...` lines; find the new field number in Steam's settings protobuf |
| React internals on Steam's elements (`__reactFiber$...`, `__reactProps$...`) | borrowing Steam's menu icons; clicking text fields; telling clickable things in the bottom bar | icons fall back to built-in ones; bar detection falls back to the pointer cursor / `role=button` |
| Class name fragment `uickAccessMenu` | QAM open check (second way) | the `MenuStore` check is the first way |
| `vgp_onbuttondown` events on the document | "Arrows on All Rows" hides on controller input | arrows stay visible during controller use; `keydown` still hides them |
| Browser top layer (`popover` / `showPopover`) | overlay above everything, also Steam's menus | `dock blocked by ...` lines |
| `DeckyPluginLoader.deckyState.setActivePlugin(name)` | opening this plugin's page | `open plugin page ...` lines; Quick Access still opens on Decky's tab |
| `@decky/api`: `definePlugin`, `routerHook.addGlobalComponent`, `callable`, `addEventListener`, `toaster` | plugin entry, backend calls, notifications | build errors after updating `@decky/api`; check its changelog |
| `@decky/ui`: `ToggleField`, `SliderField` (`notchCount`, `notchTicksVisible`, `resetValue`...), `DropdownItem`, `ButtonItem`, `PanelSection(Row)`, `TextField`, `Focusable`, `DialogButton`, `showContextMenu`, `Menu`, `MenuItem`, `staticClasses` | the settings panel | layout props go through untyped calls so a missing prop cannot break the build; `popupMenu` falls back to an inline list if `showContextMenu` is missing |
| Steam's local CEF debugging port `127.0.0.1:8080` (backend) | text fields in Steam's web browser | web keyboard stops; check the port in `CEF_PORT` |
| `/proc/*/cmdline` containing `-steamos3` / `-steamdeck` (backend) | is this Game Mode | screen reader button does nothing outside Game Mode |
| `pactl` run as the desktop user (backend) | audio output button | the button's notification shows the error |
| `/dev/input/event*`, `/dev/uinput` (backend, root) | chords, key presses | standard Linux; unlikely to change |

## After a SteamOS or Decky update

1. Install the current build, restart Decky, open the plugin panel: does it show? (No panel = a frontend crash:
   check Decky's log for the error and the `@decky/ui` / `@decky/api` changelogs.)
2. Try each feature once: row arrows, middle-drag, clock button, each dock button kind, clicking a text field,
   both chords, the Accessibility-page button.
3. Save the plugin log ("Save Diagnostic Log to Downloads" in the panel's Help group) and search it for the log lines in the table above.
4. For anything broken, find its row in the internals table: that is where to look in the code.
5. Run the tests and type check in `dev/` after any fix.

## Frontend decisions

**Overlay in Steam's main window `<body>` (createPortal), z-index near the 32-bit maximum, then the top layer.**
Decky's `addGlobalComponent` renders in a different place that the top bar can cover; portaling into the
main window's body puts the buttons above everything whatever CSS Loader theme is active. The overlay root is
marked `data-ma-root` so every probe can look through it.

**Rows are found by behaviour, not class names (`isScroller`, `looksLikePage`).**
Steam's classes are hashed and themes change layouts. A row = wide, not page-height, genuinely overflowing
sideways, `overflow-x` not visible. A *page* (a game's landing page) is "1-3 huge panels side by side" and is
rejected. Thresholds are relative to the window so large UI scaling still works. `logReject` writes
`no-arrows` lines so thresholds can be tuned from real devices.

**Arrow position comes from the whole row container, with a dead-band (`DEADBAND`).**
Using the hovered tile made the arrows bob as tiles lift on hover. The container is stable; small changes are
ignored; during a scroll animation the previous position is kept. The arrows line up with the box art
(`artBand`), not the caption room under it.

**Page scrolling (tried in 20e, reverted in 20f).** The arrows follow a vertical page scroll frame by frame
(`onScroll` -> `measure` / `updateExtras`), and a row scrolling under a still pointer is adopted from the mouse
moves Chromium sends then. 20e hid the arrows and measured nothing while the page scrolled (test page: script
5.6-8 % -> about 1 %), but on the device it did not feel smoother (the home page is choppy with the plugin off too)
and the user prefers the arrows moving with the page, so it was undone. `dev/test-rig/page6.html` (a Steam-like
home page with a vertical scroll and picture rows) stays for measuring this.

**Arrows on All Rows (`scanRows`, `updateExtras`).** Rows on screen are looked for at most once a second, and
each is placed by the same rules as the hovered row (`arrowPlacement`, `steadyBand`), so an arrow does not move
when its row becomes the hovered one. Controller or keyboard navigation hides them until the mouse moves.

**Remembering the active row (`rowActivity`).** While a row animates (drag, coasting, arrow smooth-scroll) Steam
stops hit-testing it, so `elementsFromPoint` no longer finds it. We remember the row we are moving for a short
time (`markRowActive`) and accept the pointer slightly outside it (`SLACK`, for a mouse pushed to the screen edge).

**Arrows fade rather than vanish (`FadeArrow`, `END_HIDE_MS`),** hide on a left click anywhere else (a game page is
opening), and the hit area stretches to the screen edge (`SNAP`) so a click with the mouse pushed fully over works.

**Middle-drag (`useMiddleDrag`).** A plain middle click must reach Steam (it highlights a tile), so dragging starts
only after a few px of movement (`DRAG_START_PX`); only then is the release swallowed. Both pointer and mouse events
are handled because pointer events cancel mouse events in Chromium. Pressing on a coasting row halts it.

**On-screen keyboard (`openOsk`).** `steam://open/keyboard` and a virtual Xbox controller sending Steam+X were
tried on a real Legion Go and did not work (the latter only opened the Steam menu). What works: asking Steam's own
`VirtualKeyboardManager`. Because internals differ per version it is a *ladder* of routes tried until
`IsShowingVirtualKeyboard` turns true; each attempt is logged (`osk ...`).

**Keyboard detection (`kbFlag`, `keyboardInDom`, `useOverlayHidden`).** A real log showed that on current
Steam `IsShowingVirtualKeyboard` is an observable *object*, not true/false (`kbFlag` unwraps it), and that the
keyboard's elements are named `Layout_qwerty` / `Row_1..5` rather than anything with "keyboard". While the keyboard
is up the row arrows hide, a dock hides only if it overlaps the keyboard, and the clock stays. Transitions are
logged (`overlay kb ...`). When Steam's flag can be read and says "no keyboard", the page scan is skipped entirely.
**In a game (22a):** Steam gives each running game its own window ("SP Overlay: ..."), with its own overlay of ours,
keyboard manager and menus, and shows that whole window when the game needs the keyboard. A device log (21b) showed
the main window's flag stays false for it, and that a game counts as running while Big Picture still shows the
loading screen. So the rule goes by window (`isGameWindow`), not by whether a game runs: in a game's window every
Steam window's flag is read (`steamInstances`) and the page is always scanned; keyboard up with no side menu open
(`sideMenuFor`) hides every dock. Big Picture's window always keeps the overlap rule. Changes in a game's window are
logged as `game window: ...` (at most 40). Tested in the rig (t70), not yet confirmed on the device.
**Window size (23b, `useWindowSize`):** a dock is drawn from its window's size, so it is redrawn when that changes. A game's
Steam window can start small and grow; before, a right- or bottom-anchored roll-out dock then kept its spot in the old
place while hovering worked at the new one (t76). Logged as `dock: window size ... -> ...`.
**No flash of the docks (23a):** in a game's window each Steam window's keyboard flag is followed where Steam offers it
(`followKbFlag`, `Subscribe` on the observable), so the docks go in the same moment (the overlay's opacity is set to 0
before the next redraw); otherwise the 100 ms check does it. When the keyboard goes, the docks wait 0.7 s
(`KB_GONE_WAIT`), because Steam's window still shows over the game while it fades; an opened Steam menu or Quick Access
ends the wait. The log says `keyboard flag followed` or `polled`.
*Hiding on the game-loading screen was tried and removed*: detecting the black throbber screen was costly and fragile.

**Docks over row arrows (1.0.1).** Arrows are trimmed where something of Steam's covers their row (`visibleBand`), and
dropped when the row is hidden (`isShown`). Both look through this plugin's own overlay (`steamElementAt`), so a dock
over a row never changes its arrows; docks are drawn above them and get the click (t78).

**Dock under Steam's left menu (`Dock`, `followMenu`).** A real log showed the left-hand Steam menu takes mouse input
over its area without any event reaching the main window, so the top-layer, inert and own-hit-testing defences cannot
help there. The working fallback: while Steam's menu store says the left menu is open (`openSideMenu`), a
left-corner dock slides right as if "Distance to Side Edge" were 240 (`STEAM_MENU_CLEARANCE`; measured on a Legion
Go, 220 clears the menu and 240 leaves the whole first button clickable); if the setting is already that far it does
not move.

**Steam's icons (`scanSteamIcons`, `startIconScan`, `useSteamIcons`).** Shortcut buttons borrow Steam's own icons
from its menus, which may not exist yet when the docks first draw; until then a stand-in is shown (`FALLBACK_ICONS`;
the house is drawn like Steam's). One shared scan looks every 5 s for a minute, and every icon redraws itself when
one is found (`ShortcutIcon` uses `useSteamIcons`), so two docks showing the same shortcut always match.

**Staying on top (`promoteToTopLayer`, the dock's 1 s probe).** If something else goes to the browser's top layer
above the overlay, the probe puts the overlay back on top (at most every 3 s) and logs `dock N: covered by ...`. Only
a cover over the whole screen (screen saver, loading screen) is left alone. Until 19f anything over 80 % of the
screen counted as such a cover, and once Steam's page area between its bars went above the overlay, hiding every dock
except where the bars are.

**Dock hit-testing (`Dock`, "blocked" logic).** Steam's left-hand menu panel can be in front of the dock for *input*
while the dock is drawn above it: buttons showed no hover and ignored clicks. The dock therefore tests the pointer
against its own button rectangles at window level and, only when the event is not already going to the button,
lights it up and calls `click()`. The first blocked event is logged (`dock N: blocked by ...`), naming what took
the mouse, the button's position and the screen's devicePixelRatio (this line had gone missing and is back in 19f).

**Dock default positions (`MAIN_DOCK`, `newDockPos`, `SIDE_EDGE_DEFAULT`, `TOP_BOTTOM_DEFAULT`).** The defaults are
chosen to interfere as little as possible with what Steam shows on screen, including things that only appear
sometimes. Each corner has its own: bottom left 240 from the side (clear of Steam's left-hand menu), top left 310
(also clear of this plugin's own settings panel when it is open), top right 390
(clear of the top bar's icons and of notifications, which pop up top right), bottom right 575 (clear of the
option/button prompts along the bottom); top corners 5 from the edge and bottom corners 1 (measured on a Legion Go
in December 2026, when 4 no longer lined up; the icons line up with the taskbars at default size). A fresh
install's Main Dock sits bottom left (240, 1). "Add a Dock" asks for a template, then a Location (the four
corners), and the dock starts at that corner's defaults; if a dock already sits exactly there, 40 further from
the edge, and again (`freeDockY`). "Copy an Existing Dock" skips Location: the copy goes 40 further than the
original, and on while that spot is taken. Both distance sliders' Default markers show the value for the chosen
corner; switching corners never changes the user's own distance.

**Empty docks.** A dock with no buttons shows nothing on screen, except while its settings are hovered or focused
(`peekDockSoon`): then it shows "Add buttons to this custom dock", breathing, where its buttons will go (drawn as a
non-clickable stand-in button by the dock's own layout, so a roll-out dock rolls out to show it).

**Steam's bottom bar comes first (`steamBarRect`, `steamBarButtonAt`).** A dock button over one of the bottom bar's
own buttons (confirm, back, Steam menu) fades and lets the mouse through, so those always work. The bar is found by
shape (at least 60% of the width, at most 15% of the height, touching the bottom) and its buttons as the clickable
things in it, not by class names. Checked twice a second, because the bar changes from page to page. To keep that
cheap, the bar is looked for once per check (just above the bottom-centre of the screen, which anything that wide
must cover; the middles of the dock's low buttons are tried too in case that spot lets the mouse through), and only
dock points inside the bar are examined.

**An always-visible dock and the mouse (`data-passthru`, `data-bridge`, `data-catch`, `--ma-gap`).** The dock
itself lets the mouse through to Steam; only its buttons take it, so with wider Button Gaps things behind the dock
can be pointed at and clicked between the buttons (the user's choice). With Button Gaps at 0, each button's hit area
reaches halfway into the small gap on either side (an invisible `::before`), so sliding the pointer across the dock
never touches Steam underneath (whatever Steam showed there, such as the search bar in a top corner, lit up between
buttons while panning); a click there presses the nearer button. With Dock Backdrop on, the whole capsule takes the
mouse, except while a button gives way to Steam's bottom bar (`data-giving`), so the bar stays usable. A button
giving way lets the mouse through, its half-gaps included. (A roll-out dock takes the mouse over its whole capsule
while rolled out.)

**Whole screen pixels (`px`, `fromEnd` in `Dock`; `layout`).** Steam's screen scale is often fractional: a real log
from a Legion Go showed devicePixelRatio 1.46, a top dock's button at 4.998 px from the top and 39.99 x 33.99 px in
size, i.e. every edge between screen pixels. Hovered buttons then showed short lines in their own colour near the
pointer, in top corners (the browser redrawing the half-covered pixels unevenly), and hit-testing at the edges
disagreed with the dock's own checks (Steam's search field got the mouse at a button's edge). Since 19g every dock
size, gap, padding and position is rounded to whole screen pixels, distances from the right/bottom edge are measured
from the window's exact size (`visualViewport`, not the rounded `innerWidth`), the backdrop's outline is an inset
shadow (a 1 px border is rounded to a whole CSS pixel, 1.46 screen pixels, and shifted the buttons half a pixel),
and each dock is drawn on its own layer (`willChange`). Measured at 1.46 (t61): every edge within 0.14 of a screen
pixel, against up to 0.5 before. Dock Size other than 100 % scales the dock as a whole and can put edges between
pixels again. The own layer costs nothing measurable (19f vs 19g on the benchmark page: one dock idle 0.39 / 0.40 %,
pointer sweeping the dock 8.8 / 9.1 %; four docks idle 3.6 / 3.9 %, sweeping 12.8 / 12.2 %: noise), and hovering a dock
neither creates nor removes layers (the layer count stays the same; only the dock's own small layer is redrawn).

**Hovering redraws nothing (`.ma-bgl`, `.ma-hl`; 19j).** Even with whole pixels, the user still saw short lines
in the button's colour flash at its edges as the hover highlight came and went, and they vanished whenever our
tooltip appeared (which made the browser redraw that area fully). So it was the partial redraw of the button's new
colour at a fractional scale. Since 19j a button has no colour of its own: its shape (`.ma-bgl`, with the faint
ring) and its highlight (`.ma-hl`) are two layers under the icon/text (z-index -1 in a button that isolates), and
pointing only cross-fades their opacity, which the compositor does without redrawing anything. Measured on the
test page, 3 s sweeping across a dock: 74 paints and 162 raster tasks in 19i, 0 and 4 in 19j (t63). Pixel
comparison at rest and hovered (plain, ghost, light tint, stroke, backdrop): within 4/255 of 19i. Ghost mode makes
the shape layer clear; a breathing button animates its shape layer (the empty-dock placeholder keeps its own). Since 19k buttons have no built-in faint outline (the old 1 px ring on dark tints): an outline only
comes from the Stroke toggle.

**Dock symbols (20b).** The row-scroll buttons draw their chevrons (`glyph`, centred, 6 x 12 px like the media
symbols' height) instead of the ‹ › text characters, which a CSS nudge had lifted 4 px and which looked small.
Measured in the test browser (drawn ink, 40 px buttons): media symbols 11-14 px wide and 10-12 tall; brightness
21 x 13.5 in a 46 px button (the only button not 40 wide); ··· 15.5 x 2; ⌨ (a font character) 26.5 x 14.5; Audio
Output 21.5 x 23; the Mighty Mouse icon 14.5 x 20.5 and 2.5 px right / 3 px high of centre. Steam's own icons
(Home, Library, Store...) are Steam's drawings on the device, so the test browser cannot measure them.

**Fixed button height (20c).** A button's icon or text sits in `.ma-in`, a box exactly the button's size that
cuts off anything bigger, so no icon, font character or Steam drawing can make a button taller (or spill out).
Widths still vary for text buttons (`customW`); the height is always `--ma-h`. Brightness Up/Down were redrawn
(smaller sun and +/-) to fit the same 18 px square as the other symbols, so every symbol button is 40 px wide.
Pixel comparison with 20b: no symbol moved, except the Mighty Mouse icon, which now sits 4 px nearer the middle.

**Magnifier (20d).** Steam's magnifier is gamescope zooming the screen while Steam puts `STEAM_SCREEN_MAGNIFICATION`
on gamescope's X root window: only while L1 is held (found by a probe in 20c: 196605 there, the 3.0 zoom of the
Magnifier Scale setting 300 as a 16.16 number; absent otherwise). The Magnifier dock button (`toggleMagnifier`,
backend `magnifier_toggle`) sets the property with `xprop` (zoom = `steamos_magnifier_scale` / 100 x 65536) or
removes it if present, so it is a real toggle that stays zoomed until pressed again. `xprop` runs as the desktop
user with Game Mode Steam's own DISPLAY and XAUTHORITY (read from its process; without XAUTHORITY the 20c probe was
refused). Game Mode only. Not yet verified on the device; the result is logged ("magnifier: on at 300% ...").
The user saw that Steam's own magnifier does not zoom the docks.

**Default Dock template (20b).** `DEFAULT_DOCK_TEMPLATE` is built from `MAIN_DOCK` (its look and buttons; the
template's optional `look` carries any setting besides buttons), so changing the first-launch dock changes the
template. Its place comes from Location like any template; its name is "Main Dock" unless a dock already has that
name, then "Default Dock".

**Tooltips (`useTip`, `TipBox`, `customTip`).** Dock buttons and the clock button show their names in a small box
the overlay draws itself (after 0.5 s on the button; below or above a button in a row, whichever half of the screen
it is in; beside a column, toward the middle; kept on screen; gone on leaving or clicking). Not the browser's
`title` tooltip: on Linux that is a separate little window, which Steam's screen (gamescope) has to fit in over
everything, and a user saw animated library art (and the dock) flicker while hovering a dock. Names: the user's
label, else a Steam shortcut's readable name (its menu text when the button shows only a symbol: ⌨ is "On-Screen
Keyboard", ··· "Quick Access Menu"), else the keys. The same name is the button's `aria-label`. The box is drawn
outside the dock's container, whose transform would shift a fixed box.

**Dock look options.** Backdrop (`dockBackdrop`, tint, transparency) draws a capsule behind the buttons; on an
always-visible dock the position is offset by the capsule's padding + 1 px so the buttons do not move when it is
switched on. Its shape is defined once for rows and columns alike (`CAP_PAD_ALONG`, `CAP_PAD_ACROSS`: padding at the
dock's two ends and along its long sides), so a row is exactly a column turned on its side; change the look there.
One rounding rule for the whole dock (20a): `BTN_RADIUS` (6) rounds the buttons, and the backdrop's corners are
the button radius plus the padding on each axis (`capRadius`: 14 / 11 px for a row, 11 / 14 for a column), so the
space around an end button eases from the end padding to the side padding around the curve and never gets closer
(t64: 5 to 8 px; the old fixed 18 px rounding came within 3.9 px). A future square or roundness option only has to
change the one radius. The buttons keep their own Button Tint and Button Opacity inside the capsule (an
early rule made them see-through there, which hid Button Tint whenever the backdrop was on). The backdrop's
transparency is stored as `backdropTransparency` (0 = solid) but shown flipped, as "Backdrop Opacity" (100 minus
it), so the slider runs from see-through on the left to solid on the right; its tint is "Backdrop Tint" (20j
briefly called them Dock Opacity / Dock Tint; the user kept the Backdrop names).

**Button Opacity (`buttonOpacity`, 20j).** One slider for how solid the button shapes are: 0 = see-through until
hovered (what "Button Shape Only on Hover" did), 100 = solid. It replaced `dockGhost` and `dockIntensity` (the
intensity only mattered with the shape shown, and hovering always strengthened the shape anyway). Colours: dark =
black at that opacity; light = a grey (120,126,138), not white, so white icons stay readable even when solid. Hover
adds 0.25 (dark) / 0.2 (light); a shape that would go past solid lightens to a dark grey / light grey instead.
Saved docks are converted once (main.py `_opacity_from_old`, frontend `opacityFromOld` for anything not yet
converted): shape only on hover -> 0, else about the old look (dark: 0.8 x intensity, light: 0.68 x intensity). The outline (`dockStroke`) is a 1.5 px `::after` border in the icons' colour (a plain outline rounded to
1 px). `dockUniform` makes every button in a column as wide as the widest. `dockGap` adds px to the normal gap (`GAP`).

**A dock's settings (`DockSettings`).** Show this Dock, Rename Dock, then three groups: Dock Location, Dock
Appearance, Custom Buttons (there is no group around them since 19e; only one of the three is open at a time,
`Collapsible` `closes`), then Remove This Dock. (A "Collapse <name> Section" button at the end of each dock was
removed in 21a: the dock's own bar, opening another dock or "Collapse All Dock Sections" do that.) When the group above closes, the panel moves up naturally, but the bar just clicked
never goes higher than two of its own heights below the top of the scrolling area: it stops there, so the bar
above it stays in view (`stopAtTop`; 19g kept it fixed in place instead, 19h went back to the natural movement at
the user's request and stopped at the very top, 19i two bar heights down). Dock sections work the same way since
19i: only one dock section is open at a time (each dock's bar `closes` the others, which also shuts their groups),
and the opened dock's bar stops the same way. A group's own bottom "Collapse ..." button (19j) shuts it and runs the same stop, so a bar left
above the screen comes back down to that spot; the user scrolling (wheel, touch, keys) during the 0.6 s stops it.
An open inner dock group (Dock Location / Appearance / Custom Buttons) leaves 12 px after its last row. "Hide Advanced Appearance Settings" (`AdvToggle`, 19k) puts Dock Appearance's bar at that same spot,
from above or below (`stopAtTop` exact, via `ToBarCtx`), so the shortened group is in view. Shutting any group also shuts
the groups inside it (ids starting with its own id and a dash): closing a dock's bar
or "Collapse All Dock Sections" leaves its three groups shut when it is opened again. "Advanced Appearance Settings"
is not a group (`advancedShown`), so it stays as the user left it. Since 20j groups also know which groups they
are drawn inside (`GroupPathCtx`, `groupParents`), and shutting a group shuts every group inside it, whatever its
id. Main sections offer `SectionCloseCtx`: `SectionCloserButton` shuts the whole section it is in, back to its
title, with its bar brought on screen near the top; used by Mouse Navigation's "Collapse This Section" (inside Arrow
Appearance) and "Collapse All Dock Sections" (which shuts every dock section and the Dock section).

**Dock Appearance: simple and advanced views (`DockSettings`, `advancedShown`).** By default (21a) the group shows only
Button Tint, Button Opacity, Apply a Stroke Around Buttons, Dock Backdrop and (with the backdrop) Backdrop Tint.
"Advanced Appearance Settings" at the bottom shows everything else (Backdrop Opacity, Button Layout, Button
Alignment and All Buttons Uniform Width for a column, Dock Size, Button Gaps, then "Dock Rolls Out or Always On";
on a roll-out dock a "Rollout Advanced Settings" button (`rolloutShown`) under it gives way to the roll-out options;
the button at the bottom then reads "Hide All Advanced Appearance Settings" and shuts both levels, 23a). The button
turns into "Hide Advanced Appearance Settings", between up arrows like the "Collapse ..." buttons; remembered per dock until Steam / the plugin restarts. The roll-out
options come last. Switching a dock to "Roll Out When Hovering a Spot" sets Roll Out Direction from its corner
(top corners roll down, bottom corners up), every time, so a new roll-out dock never rolls out off the screen;
choosing roll-out again on a dock that already rolls out keeps the user's direction. Switching to roll-out (20j)
also adds the dock to `rollOutPreview`: `useDockRollOut` then draws it rolled in for 0.5 s (`hold`,
`ROLLOUT_PREVIEW_WAIT`, 21a; 80 ms in 20j was too quick to notice) and rolls it out with the usual transition, so
it does not seem to jump to its new place while its settings keep it shown. Button Opacity's default mark (its
reset value) is 80 on a roll-out dock (`ROLLOUT_BUTTON_OPACITY`: its buttons only show while rolled out) and 0 on
an always-visible one; switching modes does not move the slider itself.

**Rollout button (`tabShow`, `tabIcon`, `tabName`, `tabShade`, `tabOpacity`, `rollClick`; 20j, 21a).** "Visible
Rollout Button" draws a real button (`.ma-tab`, `data-ma-tab`) exactly on the hover spot (its width and height).
Its description: "Your dock rolls out from a visible tab on your screen". "Rollout Button Shows": Arrow (Roll Out
Direction), Dock Name, Blank, or Custom Text (only that one shows the "Custom Text" field; the dropdown's line then
moves below the text box, `data-ma-line`). It has its own "Rollout Button Tint" and "Rollout Button Opacity"
(default light, 60 %),
apart from the dock's buttons and backdrop, with the same colours and hover rule as the dock's buttons (`tabVars`). "Outline the Hover Spot" is hidden while the tab shows. "Roll Out Requires Click" (offered only with the
tab): hovering the spot does nothing, a click on the tab rolls the dock out and another click rolls it back; it also
rolls back the usual way, rollDelay ms after the pointer has left both the tab and the dock (`useDockRollOut`:
`byClick`, `tabClick`). Without it a click on the tab just rolls out.

**Working on a dock (20j).** Pointer or controller focus anywhere in a dock's settings makes that whole dock breathe
on screen (`breatheDockSoon("dock:<id>")` from `DockSettings`' `onMouseOver` / `onFocus`, 0.5 s after arriving),
except inside Custom Buttons (`data-ma-custom-group`), where the button being worked on breathes instead.
`breatheDockSoon` ignores repeats of what is already breathing or about to.

**Adding docks and buttons (20j).** A new dock (template or copy) opens its own section and shuts every other dock
section (`openNewDock`). "Add a Custom Button" opens the Action list first, in Steam's pop-up menu titled "New
Button's Action" (`actionOptions`, shared with each button's Action dropdown); the button is made from the choice
(`newCustomButton`; Custom Keys starts listening for keys), and closing the menu makes nothing. Without that menu
the choices are listed under the button, which becomes Cancel. The Add buttons show a plus in a circle
(`WithPlus`). Corner lists are Top Left, Top Right, Bottom Left, Bottom Right (`CORNERS`, used by Location and the
Dock Corner dropdown).

**Reset All Settings to Default (Help, 20j; dialog texts 23e: `RESET_QUESTION`, "Yes, Reset All" / "Cancel").** Asks in Steam's own dialog (`showModal` + `ConfirmModal`: "Are you
sure? This will delete all user customizations and settings in the Mighty Mouse plugin", Yes / Cancel; without that dialog the button asks
for a second click). Yes: backend `reset_settings` writes a fresh install's settings; the panel forgets its open
groups and advanced views.

**Section switches (`Collapsible` `master`, `SectionSwitch`; 20g).** Each main section draws its own title (Steam's
section-title class, `SECTION_TITLE_CLASS`; the `PanelSection` has no title of its own) with an on/off switch at
the right (Decky's `Toggle`, or a plain On / Off button if missing). Off: the title, switch and description stay;
the bar and everything inside are not drawn, and every setting inside keeps its value. The switches are the
sections' old master settings, whose rows went: QAM Clock Shortcut `clockButton`, In-Game Steam Menu `chordEnabled`, Auto On-Screen Keyboard `autoOsk` (Web Pages stays inside), Dock
`docksAll` (was "Turn on Docks"). Mouse Navigation has two features, so it got its own `navAll`, which turns off
both the row arrows and middle-drag (`s.navAll && s.arrows`, `s.navAll && s.middleDrag`) without touching them.
20h: the title copies the look of Steam's real section title (the Help section's) at runtime (`SectionTitle`:
size, weight, capitals, white), because Steam's title class alone did not style it outside Steam's own section; the
description sits 4 px lower under the switch. Only one main section is open at a time (`SECTION_IDS`, `closes`;
the opened bar stops near the top like the dock groups). QAM Clock Shortcut has a bar again, holding "Light Up on
Hover" (`clockHover`: off removes the clock shortcut's hover highlight, for CSS themes where it looks wrong).
In-Game Steam Menu lists its chord rows directly (no "Chord Customization" group). The sections that end with a plain setting
(Clock, Steam Menu, Keyboard) draw their own closing line (`endLine` on a header) and, since 20j, turn off their
last row's own line (`withoutLastLine`), so there is exactly one whatever Steam does: 20h-20i relied on Steam's
row lines, which it drew after some last rows and not others, giving doubled or missing lines.

**Section descriptions (`Collapsible` `description`).** Each top-level section shows one sentence in small grey
text between Steam's section title and its bar, open or shut. While a main section is expanded the space before the next title is about 2.4 times as big (`data-ma-room`, 23a/23b); shut or switched
off it is the normal one. An open dock, and an open group inside a dock (every `nested` group, or `roomAfter`), is followed by the same clear
space, 31 px (`OPEN_ROOM`, 23c), measured from its closing line. A nested group has that line only while open
(`data-ma-groupline`, 23d). The spacing code (`tighten`) measures from the
description's text (not its box), so the gap after a shut section's line still equals the gap above its bar.

**Settings panel: groups, closers, breathing, peeking.** Every group starts closed and remembers being open for the
session (`openGroups`). Closer buttons ("Collapse This Section", "Collapse All Sections"...) appear only while there is
something open to close (`useAnyOpen`, which follows the groups actually on screen). Hovering a dock's bar or its
"Remove This Dock" makes that dock "breathe" after 0.5 s (`breatheDockSoon`) so you can see which one it is; working
on a roll-out dock's settings rolls it out (`peekDockSoon`, lingers 1 s).

**Dividers by position (`withoutLastLine`, `Collapsible` `endLine` / `nested`).** Rows inside a group are separated
by Steam's own lines; the last row of any group drops its own line, and the group closes itself with one line (or
none when nested in another group). Decided from the order of the content, never per entry, so reordering settings
cannot create double lines or gaps. Which components draw a line is listed in `LINE_OWNERS`.

**Sliders (`TickSlider`).** Steam's slider with a "Default" tick mark; the tick lands on the default value, which is
also the slider's reset value (`resetValue`). Notch spacing uses the greatest common divisor so the tick sits exactly on a notch.

**Dropdowns (`BelowDropdown`).** Steam's default dropdown row cuts long option names off in the narrow panel; every
dropdown uses the below-label, full-width layout. Layout props go through an untyped call so a Steam/Decky version
lacking one cannot break the build.

**Robustness.** `useSafeEffect` catches errors in effects; `Boundary` catches render errors and retries. Added after
Decky's plugin menus once disappeared following games starting/stopping.

## Backend decisions

**Chords read `/dev/input` directly, read-only.** No grab, no blocking. Only devices with `BTN_LEFT` are opened
(`_is_mouse`), so keyboards/gamepads cost nothing; non-mice are re-checked once a minute, mice are picked up within 5 s.

**Virtual keyboard created lazily (`press_keys`)** so users who never press keys get no extra input device.

**Web-page keyboard.** Steam's built-in browser pages are separate from Steam's UI, so the backend attaches over
the CEF debugging port (hand-written minimal WebSocket client, no dependencies), injects a tiny script reporting
trusted clicks on text fields and emits `web_text_click`. Content is never sent. Verified against real Chromium;
confirm on real Steam when changing it.

**Settings are validated on the way in** (`set_settings`, `_clean_docks`, `_clean_buttons`): unknown keys are
dropped, dock names are cut to 17 characters, at most 4 docks and 20 buttons per dock.

**Audio output (`cycle_audio_output`)** uses `pactl` (works with PipeWire and PulseAudio) run as the desktop user,
whose session owns the audio devices.

**Uninstall.** `_uninstall` removes the runtime and log folders and keeps the settings (23f): Decky updates a plugin by
uninstalling the old version first and calls `_uninstall` then too, so removing them wiped everything on each update. The plugin never edits Steam/system config.

## Performance

Measured with `dev/test-rig/bench.js`: headless Chromium (software rendering) on a test page of about 10,000
elements, as a share of ONE CPU core (the Legion Go has 8 cores / 16 threads). "Mouse" = the pointer moving non-stop
across game rows at about 250 events per second; the page alone costs ~8 % for the same movement (the "all" column
includes it). Figures from the December 2026 audit build:

| Case | Idle | Mouse moving (script / all) |
|---|---|---|
| Plugin installed, every feature off | 0.08 % | 0.3 % / 8.1 % |
| Row arrows only | 0.10 % | 7.1 % / 15.1 % |
| Arrows on All Rows | 2.1 % (5.8 % before 20d) | 7.2 % / 13.9 % |
| Middle-drag only | 0.07 % | 0.3 % / 8.2 % |
| Clock button only | 0.29 % | 0.5 % / 9.2 % |
| Dock only (Main Dock) | 1.4 % | 1.9 % / 9.9 % |
| Four docks (roll-out, backdrop) | 2.0 % | 2.4 % / 9.4 % |
| Click-to-keyboard / Accessibility button / chords | < 0.1 % each | ~0.3 % / ~8.5 % |
| Everything on (defaults) | 1.7 % | 8.0 % / 14.9 % |

The test page has no Steam bottom bar, which is the costliest case for the dock's bar check (on real Steam, with the
bar showing, the first look finds it).

Design rules that keep it there: timers are slow (clock 1 s, dock probe 1 s, bottom-bar check 0.5 s, Steam-menu
follow 0.1 s but only reads one number); the keyboard page-scan is skipped while Steam's flag says "no keyboard";
the row-under-the-pointer search runs at most 10 times a second while the pointer stays in the same row; nothing
runs for a switched-off feature. Looking up "what is under this point" (`elementsFromPoint`) costs about 1 ms on the
test page, so the number of those per second is the thing to watch. The backend's mouse reader costs ~0.05
microseconds per mouse event.

History: the row arrows once cost ~34 % on this test (full search on every mouse move) and idle was ~1.9 % (keyboard
scan always on, dock timers running with the dock off); both fixed. In the December 2026 audit the dock idled at
~4.5 % because the bottom-bar check looked under 5 points of every low button twice a second even with no bar on
screen (40 lookups a second); it now looks for the bar first (4-18 a second), and everything-on idle went from
~4.6 % to ~1.6 %. (The audit also found that the test page lacked Steam's keyboard flag, which had made "every
feature off" look like ~1.2 %; the benchmark now provides it, as real Steam does.)

## Testing

`dev/README.md` explains how to run the tests, the benchmark and the type check, and what each test covers. The
tests run the real frontend (`src/`) in a browser page with small stand-ins for Decky's packages, so they check the
plugin's own logic, not Steam's. Behaviour on real Steam is checked by hand on the device, build by build.

## Audit notes (December 2026) and items for discussion

What the audit found and did (on the `audit` branch):
- Unused code: the type checker found one unused variable in 5,500 lines (removed). Every backend method is used,
  and every frontend call has a backend method. Frontend and backend defaults match exactly.
- Duplicate: two copies of "open this plugin's page in Quick Access" were merged into `openPluginPanel` (it also
  now uses the name from `plugin.json` instead of a typed-in name).
- Backend start-up: the one-time upgrades for old test-build settings were gathered into clearly labelled methods
  (verified to produce identical settings for ten kinds of saved files).
- Performance: the dock's bottom-bar check (see Performance).
- The tests, benchmark and type check moved into the repository (`dev/`), with relative paths.

Larger changes not made, for discussion (each is safe to leave as it is):
1. ~~Retire `dockArrows`.~~ Done in 19d, when every dock became alike (the first dock's built-in buttons are now
   ordinary buttons).
2. ~~One timer set for all docks.~~ Done in 20d: `sharedInterval` runs one timer per window and period (0.1 s
   menu-follow, 0.5 s bottom-bar check, 1 s probe) that calls every dock's check.
3. ~~Arrows on All Rows cost.~~ Done in 20d: a row that has not moved or scrolled keeps its arrows and is fully
   re-checked only every 0.9 s (`RECHECK_STILL_MS`) instead of every 0.3 s; a menu sliding over such a row can take
   up to a second to hide its arrows. Benchmark idle: 6.4 % -> 2.1 %; four docks 2.3 % -> 2.0 %; everything on
   1.9 % -> 1.7 %.
4. ~~One small "store" helper.~~ Done in 20d: `makeSignal` / `useSignal` serve settings, breathing, peeking, open
   groups and Steam icons (a value in a plain variable plus a signal; `useSignal` draws again only when the value
   read changes). Collapse requests stay their own small set: they are one-off messages carrying which groups to
   shut, not a value to follow.
5. **Magnifier button.** Kept (user's choice); since 20d it toggles Steam's magnifier (see Magnifier).
6. ~~Split the two big components.~~ Done in 20d: the dock's behaviour is `useDockRollOut`, `useYieldToSteamBar`
   and `useDockStaysUsable` (the `Dock` component now mostly draws); the row arrows' "all rows" part is
   `createAllRows` and the keyboard / controller hiding is `createNavHider`, both made by HoverArrows' main effect
   (which still follows the pointer and the hovered row itself: that part shares too much state to split well).
7. **Before release:** delete the test-build upgrades once the developer's device has run this build (see Settings).

## Known limits / not verified on real Steam

Accessibility-page shortcut detection, the exact cause of the dock being unclickable over Steam's left menu
(handled generically), web-browser keyboard on real Steam, the flicker of
animated library art (SteamGridDB animated covers and heroes) while hovering a dock (it also happens without the
plugin; the browser tooltip was removed as the likeliest trigger in our code, see Tooltips). Check the log lines
named above first.
