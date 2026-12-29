# Developer tools (tests, benchmark, type check)

Nothing in this folder is part of the plugin: it is never built into `dist/`, never copied to the device, and the
plugin's own `pnpm i` does not install it.

## Setup (once)

Needs Node.js 18 or newer.

    cd dev
    npm install
    npx playwright install chromium

## Running

    npm test              # builds the test bundle and runs every test; outputs go to test-rig/results/
    npm run bench         # CPU benchmark (about 3 minutes); compare with the table in ARCHITECTURE.md
    npm run typecheck     # type check of src/, unused variables, and which folder imports which
    npm run check-backend # main.py's settings: fresh install, reloading, repairs, converting old files (Python only)

To compare two versions of the code, run the tests on each and compare the folders:

    bash test-rig/run-all.sh results-before
    # (change the code)
    bash test-rig/run-all.sh results-after
    diff -r test-rig/results-before test-rig/results-after

The tests print what they observe rather than pass/fail (except t71 to t74, which print PASS or FAIL for each check), so a comparison is the way to read them. Lines with
timings (animation samples every 50 ms, pixels a row coasted) vary a little between runs; anything else that
changes is a real change in behaviour. Every test ends with `errors: none` when the page threw no errors.

`node test-rig/prof.js <off|dock|all|allrows> [idle|mouse]` profiles one case and lists the functions using the
most time (used to find what to make cheaper).

## How it works

`test-rig/build.js` bundles the real frontend (`src/`, from `src/index.tsx`) with `@decky/api` and `@decky/ui` replaced by small stand-ins
(`stub_api.js`, `stub_ui.js`) into `out.js`. The test pages (`page*.html`) imitate the parts of Steam's screen the
plugin works with: game rows, the top bar and clock, a bottom bar. Each test opens a page in a headless Chromium,
sets the settings it needs (`window.__settings`), mounts the overlay or the settings panel and reports what it sees.
Backend calls are recorded in `window.__calls` instead of reaching Python.

What the tests cannot check: Steam's real behaviour (its menus, keyboard, screen reader, the bottom bar's real
structure). Those are checked by hand on the device; see "After a SteamOS or Decky update" in ARCHITECTURE.md.

The stand-ins only cover what the plugin uses. When the plugin starts using another `@decky/ui` component, add it
to `stub_ui.js` (and its type to `typecheck/stubs.d.ts`).

## Pages

| Page | Imitates |
|---|---|
| `page.html` | the library: top bar with clock, several game rows, room for the settings panel |
| `page2.html` | a heavy page (~10,000 elements) for the benchmark |
| `page3.html` | a game row and a news row with box-art pictures and captions, for arrow placement |
| `page4.html` | three rows, for Arrows on All Rows |
| `page5.html` | Steam's bottom bar with its own buttons |

## Tests

Older tests are named by number only; the label in brackets is the build round they were written for.

| Test | Covers |
|---|---|
| t1 | dock buttons while the on-screen keyboard flag is up/down, and when the keyboard is found on the page |
| t2 | row arrows appear; dropdowns in the panel |
| t3 | overlay in the browser's top layer; re-promotion when something else takes the top |
| t4 | keyboard opening once per click; dock hiding only where the keyboard covers it; arrows hiding |
| t5 | clicking a text field opens the keyboard; the dock's keyboard button opens/closes it |
| t6 | how fast the dock comes back after the keyboard closes |
| t7, t8 | the dock sliding clear of Steam's left menu and back |
| t9, t10 | middle-drag in every direction |
| t11 | a wobbly middle click still reaches Steam; drag events |
| t12 | wheel scrolling releases the selection |
| t13 | the overlay does not keep re-promoting itself under a full-screen cover (screen saver, loading screen) |
| t14, t15 | arrow placement on box art; flush arrows |
| t16-t19, t18b | the scroll guard (the page stays put while Quick Access opens/closes) |
| t20 | arrows sliding in |
| t21 | Steam's own page moves still work with the guard |
| t22 | holding an arrow scrolls continuously and coasts |
| t23 | the game row's arrow offset, height and fixed-size options |
| t24 | dock button labels |
| t26, t28, t29 | settings panel: collapsed groups, order, indents, section titles |
| t27 | takes a picture of the dock's media/volume/brightness icons (`/tmp/glyphs.png`) to look at |
| t30 | moving custom buttons up and down |
| t31 | choosing custom keys and Escape cancelling |
| t32 | a custom button breathes on the dock while its settings are hovered |
| t33 | dock renders with every option |
| t34 | a second dock's scroll button |
| t35 | adding and renaming docks |
| t36 | a vertical roll-out dock's capsule |
| t37 | Main Dock, size, template pop-up, screen reader / magnifier / audio buttons |
| t38 | Arrows on All Rows; hidden by keyboard/controller |
| t40 | [18d] slim nested bars, template fallback list, defaults |
| t41 | [18e] where new docks appear; Copy an Existing Dock |
| t42 | [18f] the docks' master switch ("Turn on Docks" since 19d); every dock's own bar |
| t43 | [18g] dividers under shut bars |
| t44 | [18i] everything starts closed; one divider per group |
| t45 | [18j] dividers by position, Collapse buttons, Help layout, tick sliders, dock breathing |
| t46 | [18k] "Collapse All Sections" only while something is open |
| t47 | [18m] side-edge Default marker per corner; Remove This Dock breathing |
| t48 | [18n] dock buttons give way to Steam's bottom-bar buttons |
| t50 | [18p] Collapse This Section; dock closers; 17-character names |
| t52 | [18r] docks saved before Button Gaps |
| t53 | [18s] Dock Backdrop, tint, transparency, uniform width |
| t54 | [18t] roll-out dock rolls out while its settings are hovered |
| t55 | [audit] bottom-bar check: normal bar, bar that lets the mouse through, no bar, dock above the bar |
| t56 | [19a] button tint inside the backdrop; Backdrop Opacity; simple/advanced appearance view and its order; Uniform Width for a column; roll-out direction from the corner; section descriptions |
| t57 | [19c] Distance from Top/Bottom Edge Default marker per corner (top 5, bottom 1); fresh Main Dock at 1 |
| t58 | [19d] every dock alike: fresh install's Main Dock, removing it, "Add a Dock", template then Location (+40 when taken; Copy skips it), the empty-dock placeholder, wording |
| t59 | [19e/19f] dock gaps: bridged with Button Gaps at 0, mouse through with wider gaps, a backdrop takes the mouse (not while giving way to the bottom bar); a click in a small gap presses the nearer button |
| t60 | [19f] matching Home icons (Steam-like stand-in), Top Left default 310, one dock group open at a time, docks back on top after a cover over the middle of the screen |
| t61 | [19g] at a 1.46 screen scale every dock edge lands on a whole screen pixel (rows, columns, all corners, backdrop, rolled out); [19h] an opened dock group's bar moves up as the group above closes, but stops two bar heights below the top of the screen (19i) |
| t62 | [19h] tooltips drawn by the overlay (no `title` attributes; names such as "On-Screen Keyboard"; shown after 0.5 s, placed below / above / beside, gone on leaving or clicking; clock too); "Hide Advanced Appearance Settings" between up arrows; shutting a dock section (bar, its Collapse button, Collapse All Dock Sections) shuts its groups, Advanced Appearance Settings stay as chosen; [19i] one dock section open at a time |
| t63 | [19j] sweeping across a dock causes no paints (shape and highlight layers only fade); ghost and hover colours; room after an open inner group; a bottom "Collapse ..." button brings its group's bar back on screen near the top; [19k] no outline without Stroke; Hide Advanced Appearance Settings puts Dock Appearance's bar near the top |
| t64 | [20a] the backdrop's corners follow the buttons' rounding: the gap around an end button's corner stays between the side and end padding (row and column) |
| t65 | [20b] row-scroll chevrons drawn and centred; the Default Dock template makes a dock like a fresh install's (named Default Dock when a Main Dock exists) |
| t66 | [20c] every button keeps the dock's button height with oversized content (cut off at its edges); brightness buttons 40 px |
| t68 | [20g] every main section's switch: off keeps title, switch and description, hides the bar and contents, saves only the switch; Mouse Navigation back on restores its rows; [20h] one main section open at a time, Light Up on Hover in the clock section, chord rows directly in their section, divider after Open in Web Pages Too (only there), titles copy the Help title's look |
| t69 | [20j] roll-out tab (size, look, arrow / name / nothing, Roll Out Requires Click: hover does nothing, click rolls out, leaving rolls back), roll-out shown once when switching, whole dock breathing in its settings (one button in Custom Buttons), Add a Custom Button opens the Action menu first (closing adds nothing), Mouse Navigation's Collapse This Section shuts the section, one line after the keyboard section, plus icons, Reset All Settings asks first; [21a] Visible Rollout Button choices (Arrow / Dock Name / Blank / Custom Text), its own tint and opacity, Button Opacity's default mark 80 on a roll-out dock, roll-out preview after 0.5 s; [21b] Rollout Advanced Settings holds the roll-out options and hides with the advanced view, line after Custom Text |
| t70 | [22a] Steam's keyboard in a game's own window hides every dock unless the Steam menu / Quick Access is open; Big Picture's window (also while a game loads) hides only covered docks; [23a] no dock frame shows when it opens, docks wait 0.7 s after it goes |
| t71 | [features, checks itself] Move Dock on Screen: every corner x layout, size, backdrop, roll-out; limits, corner lines, mouse, touch, keys, controller events, saving and leaving |
| t72 | [features, checks itself] Rearrange Dock Buttons: tabs on the right side, sliding, order on the dock / saved / in the settings, saving and leaving, touch, docks longer than the screen |
| t73 | [features, checks itself] Dock Scrolling's arithmetic on 24,000 random cases (no holes, every button reachable, trackbar pieces) |
| t74 | [features, checks itself] Dock Scrolling on screen: set length, wheel, arrows, middle-drag and coasting, trackbar, carousel, edges, touch, roll-out, settings |
| t75 | [23a] bigger space (over double) after an expanded main section only (shut, replaced, switched off: normal); Rollout Advanced Settings' button gives way to its options, Hide All shuts both; [23b] no line between Dock Rolls Out or Always On and Rollout Advanced Settings |
| t76 | [23b] docks follow the window's size: every corner's hover spot, tab and roll-out right after the window grows or shrinks |
| t77 | [23c] an open dock or group inside a dock is followed by 31 px of clear space, shut ones by the normal spacing; nothing jumps while closing; [23d] exactly one line closes off an open group inside a dock, none a shut one |
| t78 | [1.0.1, issue 16, checks itself] docks over row arrows: arrows keep their full height (always-visible and roll-out docks, during the animation, over a row's middle), the dock is on top and gets the click, Steam's own panels still trim arrows |
| t79 | [28b, checks itself] the four values one file keeps and another changes: the plugin's name, the loaded settings, the row used last (dock scroll buttons), stopping a coasting row (row arrow) |

(Tests for behaviour that was later changed on purpose were removed rather than kept failing, or updated: t45,
t52 and t53 open "Advanced Appearance Settings" since 19a; t45 finds the Top/Bottom slider by its range since 19c; since 19e there is no "Dock Appearance, Location and Customization" group to open.)

Since 19d every dock is an entry in the `docks` list. Older tests still describe their docks the old way (the
first dock's options at the top level, with its built-in Quick Access / keyboard / scroll buttons, plus
`extraDocks`); `stub_api.js` converts that the way `main.py` converts old settings files, so they keep setting up
the same docks. A test with no settings at all gets a fresh install's Main Dock (Home, Library, Quick Access,
Keyboard). Every dock has its own bar in the panel: `window.__openBar(name)` (in `pre.js`) opens one if it is shut.

Tip for tests that call a setting's `onChange` through React's internals: React keeps two copies of each
component and one may be out of date. For dropdowns, use the copy whose `selectedOption` matches the page's
`data-sel` (see `fiberCall` in t56), or the call may act on old settings.
