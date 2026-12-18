# Mighty Mouse (Decky plugin)

Use Steam's Big Picture / gaming-mode interface with **only a mouse**. Built for accessibility
(limited mobility, or sitting too far from the keyboard / controller). Made for SteamOS and
Bazzite, tested on a Lenovo Legion Go.

## Features

| Feature | What it does |
|---|---|
| **Row arrows** | Hover a game row (or any sideways-scrolling row) and ‹ › arrows appear at its ends. Optionally every row on screen shows its arrows all the time; keyboard or controller navigation hides them until the mouse moves. |
| **Middle-mouse drag** | Hold the middle button and drag to slide a row like a finger; it coasts on release. A plain middle click still highlights a tile as normal. |
| **Clock button** | The top-bar clock opens the Quick Access Menu (at the tab you last used). |
| **Docks** | Up to four docks of on-screen buttons: scroll left/right, Quick Access, on-screen keyboard, media and volume keys, switching audio output, Steam's screen reader and magnifier (experimental), shortcuts to parts of Steam, and your own key presses. New docks can start from a template (Media Control, Audio Settings, Steam Menu, QAM, Accessibility). Each dock can be a row or a column, any size, always visible or rolled out from a hover spot, with its own look and name. |
| **Click-to-keyboard** | Clicking a text field with the mouse opens Steam's on-screen keyboard (also in Steam's built-in web browser). |
| **Mouse chords** | Hold *Left + Right + Wheel click*, or *Back + Forward side buttons*, to open the Steam menu / Quick Access / press Escape / press chosen keys. Works in games. |
| **Accessibility-page shortcut** | A button on Steam's Accessibility settings page that opens this plugin's panel. |

Every feature can be switched off in the plugin's panel (Quick Access menu > plugins > Mighty Mouse).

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
- **Uninstalling** removes the plugin's settings, runtime and log folders; nothing else is left behind.

## Troubleshooting

The plugin log (Decky settings > Developer, or `~/homebrew/logs/mighty-mouse/`) contains short
diagnostic lines when something unexpected happens (`osk ...`, `overlay kb ...`, `dock blocked by ...`,
`no-arrows ...`). Please include them when reporting a problem.

For how the code is organised and *why* it is written the way it is, read `ARCHITECTURE.md`.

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
