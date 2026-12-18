# Architecture and decision log

Audience: a future maintainer (human or AI) who needs to understand *why* things are the way they are.
Steam's UI is private and changes between versions, so most decisions below are defensive.

## Layout

- `main.py` - backend (Python, runs as root inside Decky). Settings storage, mouse-button chords,
  virtual keyboard, Steam web-browser text-field watcher.
- `src/index.tsx` - frontend (TypeScript/React inside Steam's UI). Overlay (arrows, dock, clock button),
  settings panel, on-screen-keyboard logic, middle-drag.
- `plugin.json` - Decky metadata; `"flags": ["root"]` is needed to read `/dev/input`.

## Frontend decisions

**Overlay in Steam's main window `<body>` (createPortal), z-index near the 32-bit maximum.**
Decky's `addGlobalComponent` renders in a different place that the top bar can cover; portaling into the
main window's body puts the buttons above everything whatever CSS Loader theme is active.

**Rows are found by behaviour, not class names (`isScroller`, `looksLikePage`).**
Steam's classes are hashed and themes change layouts. A row = wide, not page-height, genuinely overflowing
sideways, `overflow-x` not visible. A *page* (a game's landing page) is "1-3 huge panels side by side" and is
rejected. Thresholds are relative to the window so large UI scaling still works. `logReject` writes
`no-arrows` lines so thresholds can be tuned from real devices.

**Arrow position comes from the whole row container, with a dead-band (`DEADBAND`).**
Using the hovered tile made the arrows bob as tiles lift on hover. The container is stable; small changes are
ignored; during a scroll animation the previous position is kept.

**Remembering the active row (`rowActivity`).** While a row animates (drag, coasting, arrow smooth-scroll) Steam
stops hit-testing it, so `elementsFromPoint` no longer finds it. We remember the row we are moving for a short
time (`markRowActive`) and accept the pointer slightly outside it (`SLACK`, for a mouse pushed to the screen edge).

**Arrows fade rather than vanish (`FadeArrow`, `END_HIDE_MS`),** hide on a left click anywhere else (a game page is
opening), and the hit area stretches to the screen edge (`SNAP`) so a click with the mouse pushed fully over works.

**Middle-drag (`useMiddleDrag`).** A plain middle click must reach Steam (it highlights a tile), so dragging starts
only after ~5 px of movement; only then is the release swallowed. Both pointer and mouse events are handled because
pointer events cancel mouse events in Chromium. Pressing on a coasting row halts it (`haltMomentum`).

**On-screen keyboard (`openOsk`).** `steam://open/keyboard` and a virtual Xbox controller sending Steam+X were
tried on a real Legion Go and did not work (the latter only opened the Steam menu). What works: asking Steam's own
`VirtualKeyboardManager`. Because internals differ per version it is a *ladder* of routes tried until
`IsShowingVirtualKeyboard` turns true; each attempt is logged (`osk ...`).

**Keyboard detection (`kbFlag`, `keyboardInDom`, `useOverlayHidden`).** A real log showed that on current
Steam `IsShowingVirtualKeyboard` is an observable *object*, not true/false (`kbFlag` unwraps it), and that the
keyboard's elements are named `Layout_qwerty` / `Row_1..5` rather than anything with "keyboard". While the keyboard
is up the row arrows hide, the dock hides only if it overlaps the keyboard, and the clock stays. Transitions are
logged (`overlay kb ...`). A "we just opened it" hint was removed: it kept the dock hidden after the keyboard closed.
*Hiding on the game-loading screen was tried and removed*: detecting the black throbber screen was costly and fragile.

**Dock under Steam's left menu (`Dock`).** A real log showed the left-hand Steam menu takes mouse input over
its area without any event reaching the main window, so the top-layer, inert and own-hit-testing defences cannot
help there. The working fallback: while Steam's menu store says the left menu is open (`openSideMenu`), a
left-corner dock slides right as if "Distance to Side Edge" were 220 (`STEAM_MENU_CLEARANCE`, measured on a
Legion Go to clear the menu at any resolution); if the setting is already 220 or more it does not move.

**Dock hit-testing (`Dock`, "blocked" logic).** Steam's left-hand menu panel can be in front of the dock for *input*
while the dock is drawn above it: buttons showed no hover and ignored clicks. The dock therefore tests the pointer
against its own button rectangles at window level and, only when the event is not already going to the button,
lights it up and calls `click()`. The first blocked event is logged (`dock blocked by ...`) naming the culprit.

**Dock default positions (`DEFAULTS`, `newDock`, `SIDE_EDGE_DEFAULT`).** The defaults are chosen to interfere as
little as possible with what Steam shows on screen, including things that only appear sometimes: the Main Dock sits
bottom left, 240 from the side (clear of Steam's left-hand menu) and 4 from the bottom (its icons line up with the
taskbars at default size); new docks start top right, 390 from the side and 4 from the top (clear of the top bar's
icons and of notifications, which pop up top right), 40 lower if a dock already sits exactly there; bottom right uses
575 (clear of the option/button prompts along the bottom). The "Distance from Side Edge" Default marker shows the
value for the chosen corner; switching corners never changes the user's own distance.

**Steam's bottom bar comes first (`steamBarButtonAt`).** A dock button over one of the bottom bar's own buttons
(confirm, back, Steam menu) fades and lets the mouse through, so those always work. The bar is found by shape (full
width, short, at the bottom) and its buttons as the clickable things in it, not by class names. Always-visible docks
only take the mouse on their buttons (`data-passthru`), never in the gaps between them.

**Dividers by position (`withoutLastLine`, `Collapsible` `endLine` / `nested`).** Rows inside a group are separated
by Steam's own lines; the last row of any group drops its own line, and the group closes itself with one line (or
none when nested in another group). Decided from the order of the content, never per entry, so reordering settings
cannot create double lines or gaps.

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

**Uninstall.** `_uninstall` removes the settings, runtime and log folders. The plugin never edits Steam/system config.

## Performance notes

Measured in headless Chromium (one core, software rendering) on a test page of about 10,000 elements, as a
share of ONE core. "Mouse" = the pointer moving non-stop across game rows at about 250 events per second.

| Scenario | Idle | Mouse moving |
|---|---|---|
| Everything on (defaults) | ~0.6 % | ~9 % script (the page itself costs ~10 % for the same movement) |
| Row arrows | ~0.05 % | ~8 % (almost all of the moving cost) |
| Clock button | ~0.4 % | ~0.7 % |
| Dock | ~0.25 % | ~0.8 % |
| Everything else | < 0.1 % each | < 0.4 % each |

Design rules that keep it there: timers are slow (clock 1 s, dock checks 1-2 s, Steam-menu follow 0.1 s
but only reads one number); the keyboard page-scan is skipped while Steam's flag says "no keyboard"; the
row-under-the-pointer search runs at most 10 times a second while the pointer stays in the same row; nothing
runs for a switched-off feature. The backend's mouse reader costs ~0.05 microseconds per mouse event.
History: the row arrows once cost ~34 % on this test (full search on every mouse move) and idle was ~1.9 %
(keyboard scan always on, dock timers running with the dock off); both fixed.

## Known limits / not verified on real Steam

Accessibility-page shortcut detection, the exact cause of the dock being unclickable over Steam's left menu
(handled generically), web-browser keyboard on real Steam. Check the log lines named above first.
