# Mighty Mouse (Decky plugin)

![Steam's home screen with Mighty Mouse: a row arrow, a media dock and a dock in the bottom bar](assets/screenshot.jpg)

Use Steam's Big Picture / gaming-mode interface with **only a mouse**. Built for accessibility or general user comfort 
(limited hand use from disability or from holding a pet or child, sitting reclined at a desk, or using a mouse on the TV before starting a cursor only game). Made for SteamOS and
Bazzite, tested on a Lenovo Legion Go and Steam Deck.

## Features

### Row arrows
Hover a game row (or any sideways-scrolling row) and ‹ › arrows appear at its ends. Optionally every row on screen
shows its arrows all the time; keyboard or controller navigation hides them until the mouse moves.

![Clicking the arrows at the ends of game rows](assets/arrows.gif)

### Middle-mouse drag
Hold the middle button and drag to slide a row like a finger; it coasts on release. A plain middle click still
highlights a tile as normal.

![Dragging a row of games with the middle mouse button](assets/drag-rows.gif)

### Docks
Up to four docks of on-screen buttons: scroll left/right, Quick Access, on-screen keyboard, media and volume keys,
switching audio output, Steam's screen reader and magnifier (Game Mode), shortcuts to parts of Steam, and your own
key presses.

![A media dock, and a volume dock rolling out from the corner](assets/docks.gif)

- **Ready to use:** it starts with a Main Dock (Home, Library, Quick Access, Keyboard). Every dock, that one included,
  can be changed or removed.
- **Templates:** Default Dock, Media Control, Audio Settings, Steam Menu, QAM and Accessibility, in the corner you
  choose, or a copy of another dock.
- **Your layout:** a row or a column, any size and spacing, always visible or rolled out from a hover spot (optionally
  a visible tab you hover or click).
- **Your look:** button tint and opacity, backdrop, outline and name for each dock.
- **Out of the way:** Steam's own bottom-bar buttons always stay clickable; a dock button over one of them fades out.

### Click-to-keyboard
Clicking a text field with the mouse opens Steam's on-screen keyboard (also in Steam's built-in web browser).

![Clicking the search box opens the on-screen keyboard](assets/auto-keyboard.gif)

### Clock button
The top-bar clock opens the Quick Access Menu (at the tab you last used).

![Clicking the clock opens the Quick Access Menu](assets/clock-shortcut.gif)

### Mouse chords
Hold *Left + Right + Wheel click*, or *Back + Forward side buttons*, to open the Steam menu / Quick Access / press
Escape / press chosen keys. Works in games.

### Accessibility-page shortcut
A button on Steam's Accessibility settings page that opens this plugin's panel.

Every feature can be switched off in the plugin's panel (Quick Access menu > plugins > Mighty Mouse), each
section with the switch beside its title. Help > **Reset All Settings to Default** puts everything back as on a
fresh install (it asks first).

## Install

**From a release (recommended):** download `Mighty-Mouse-vX.Y.Z.zip` from the Releases page, then in
Decky open Settings > Developer > Install Plugin from ZIP File. (Developer mode must be on in Decky's
General settings.)

**From source:**

    pnpm i
    pnpm build
    sudo cp -r dist main.py plugin.json package.json ~/homebrew/plugins/mighty-mouse/
    sudo systemctl restart plugin_loader

Requires Decky Loader v3+ (uses `@decky/api`).

## What it touches (privacy and safety)

Store audits list "Runs as root" for this plugin. This is why:

- **Mouse buttons**: the backend runs as root only to *read* `/dev/input/event*` of devices that have a
  mouse button. It never grabs, blocks or changes events and never writes what it sees to disk or the log.
- **Virtual keyboard**: created only when something must press keys (custom buttons, the Escape/custom
  chord action); removed when the plugin unloads.
- **Steam's web-browser watcher**: connects to Steam's own local debugging port (`127.0.0.1:8080`) to
  notice clicks on text fields. It reports *that* a click happened, never page content.
- **No network access** beyond that local port, no Steam or system config is edited.
- **Uninstalling** removes the plugin's runtime data and logs. Your settings stay, so they survive updates (Decky
  updates a plugin by uninstalling the old version first) and are there if you install it again. To clear them, use
  Reset All Settings to Default, or delete `~/homebrew/settings/mighty-mouse`.

## Troubleshooting

In the plugin's panel, Help > **Save Diagnostic Log to Downloads** saves the plugin's recent log as a text
file. It contains short diagnostic lines when something unexpected happens (`osk ...`, `overlay kb ...`,
`dock blocked by ...`, `dock N: buttons giving way ...`, `screen reader ...`, `no-arrows ...`). Please attach
it when reporting a problem.

## For developers

- `ARCHITECTURE.md`: how the code is organised and *why*, a map of every feature (with how to remove it), the
  Steam and Decky internals it relies on, and what to check after a SteamOS or Decky update.
- `dev/README.md`: tests, CPU benchmark and type check (not part of the plugin).
- `PUBLISHING.md`: release checklist.

## Credits and how this was made

**Designed and tested by [SKIMMMILK](https://github.com/SKIMMMILK).** SKIMMMILK came up with every
feature, decided how each one should look and behave, and tested every build by hand on a Lenovo
Legion Go running Bazzite, reporting bugs and refinements round after round until each feature worked
the way it should.

**Code written with AI.** The source code was written by Claude, an AI model made by Anthropic,
working from SKIMMMILK's designs, testing and feedback. SKIMMMILK directed the work and checked every result on
real hardware; the code itself was not written by hand.

Because of this, Mighty Mouse is **not** submitted to the official Decky plugin store, whose rules
require that generative AI did not write the majority of a plugin's code. It is shared through this
repository's releases and through DeckyHub, where it is marked as AI-assisted.
