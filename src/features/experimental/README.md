# Features in files of their own

| Feature | Panel | Files | Flag (`flags.ts`) |
|---|---|---|---|
| 1. Drag a dock into place | Dock Location > Move Dock on Screen | `move-dock.tsx`, `edit-mode.tsx` | `moveDock` |
| 2. Drag a dock's buttons into order | Custom Buttons > Rearrange Dock Buttons | `arrange-buttons.tsx`, `edit-mode.tsx` | `arrangeButtons` |
| 3. A dock of a set length whose buttons scroll | Dock Scrolling (its own group) | `scroll-dock.tsx`, `scroll-motion.ts`, `scroll-math.ts`, `src/core/scroll-config.ts` | `scrollDock` |

`edit-mode.tsx` is the on-screen editing both 1 and 2 use (dimmed screen, bar, "Save ...?", keys and controller).
`kit.ts` is the only doorway to the rest of the plugin.

## Why it is built this way

The menus and docks keep changing on the main branches while these features are tested. So:

- **Nothing here imports the docks or the panel.** Those use this folder, so importing them back would go in a
  circle. What the features need from them is one list (`Kit` in `kit.ts`), handed over
  once by `setKit({...})` at the end of `index.tsx`. They use the panel's own row components from that list, so a new
  look for toggles, sliders or dropdowns reaches their settings by itself.
- **The rest of the plugin only has small hooks, each marked `[features]`.** `grep -rn "\[features\]" src main.py`
  lists them all.
- **Everything has a flag.** With the three flags off the plugin behaves as without this folder (checked by running
  the whole test suite both ways), so it can be merged long before it is switched on.

## Folding it into the main line

1. Bring the main line into this branch now and then (`git checkout experimental && git merge audit`). A conflict can
   only be at a `[features]` hook: keep the main line's version of the code around it and put the hook back.
2. Best done early: merge `experimental` into the main line with the flags **off**. From then on there is one copy of
   the code and nothing left to reconcile; test builds just switch flags on.
3. When a feature is approved: set its flag to `true`. When one is rejected: delete its files, its flag and its hooks.
4. The type check and tests cover it: `npm run typecheck`, and `t71` to `t74` in `dev/test-rig`.

## The hooks

| Where | What |
|---|---|
| `core/settings.ts`: `DOCK_DEFAULTS`, `DockCfg`; `features/docks/`: `maxButtons`, `CSS` | the features' options and styles joined to the plugin's |
| `useDockRollOut`, `useYieldToSteamBar`, `useDockStaysUsable` | a scrolling dock's arrows and trackbar count as the dock; buttons scrolled out of view do not count; nothing while editing |
| `useMiddleDrag` | leaves a middle-drag on a scrolling dock, or while editing, to this folder |
| `Dock` | the draft place (`draftOf`), the layer (`dockLayer`), the size (`scrollBox`, `arrangeScale`), staying on screen (`onScreen`), and `ScrollFrame` around the same buttons |
| `Overlay` | `<EditLayer>` after the docks; arrows and clock button wait while editing |
| `DockSettings` | `moveDockRow`, `placeLimits` / `placeStep`, `scrollSettings`, `arrangeRow`, and the group ids that close each other |
| `TickSlider` | at most 200 marks, for the longer distance sliders |
| `index.tsx` | `setKit` |

`main.py`: `FEATURE_DOCK_DEFAULTS` (mirrors `src/core/scroll-config.ts`) and `MAX_BUTTONS`.

## Not certain until tried on a device

- **Controller B while editing.** Steam passes controller presses to its pages as `vgp_...` events; these are caught and
  kept from Steam. The first few are logged (`edit: controller ...`), so a log shows what really arrives.
- **Coming back to the settings** after saving uses the same call as the dock's Mighty Mouse shortcut.
- **Touch** in Game Mode may reach the page as mouse events; both are handled.
