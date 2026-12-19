# Publishing checklist (for the maintainer)

Based on the DeckyHub author guide (deckyhub.com/authors.html) and the official
decky-plugin-template README.

## One-time setup
1. (Done) Author name and GitHub user name are filled in `LICENSE`, `package.json` and `plugin.json`.
2. (Done) Public GitHub repository: SKIMMMILK/MightyMouse. Branches: `main` (stable), `dev` (test builds).
3. **To do:** commit `pnpm-lock.yaml` (made by `pnpm i`). The release workflow installs with
   `--frozen-lockfile` and fails without it.
4. **To do:** add a screenshot as `assets/screenshot.jpg`; `plugin.json` already points the store image there.
5. **To do:** decide how releases are triggered. The workflow (`.github/workflows/release.yml`) runs when a
   `v*` tag is pushed; pushing tags from the development workspace has been failing, so making
   "Publish release" on GitHub trigger the build (`on: release: types: [published]`) may be simpler.

## Every release
0. Run the tests, benchmark and type check (`dev/README.md`); compare the benchmark with `ARCHITECTURE.md`.
1. Set `version` in `package.json` (e.g. 1.0.1) and update `CHANGELOG.md` / `RELEASE_NOTES.md`.
2. Set `BUILD` in `src/index.tsx` and `main.py` to the same text.
3. Push a tag `v` + version (`v1.0.1`). The GitHub Action builds the ZIP and makes the release.
   Use `v1.1.0-rc.1` style tags for test (pre-)releases.
4. Install that ZIP on a real device through Decky's Developer settings; test updating from the
   previous version and uninstalling (nothing should be left in ~/homebrew/settings, logs, data).
5. Check the Quick Access panel works with a controller alone.
6. First-launch defaults: before the first public release (and after any change to the defaults),
   start once with no saved settings and check every setting matches the intended defaults.
   Back up the settings, restart, check, then put them back:
   `sudo mv ~/homebrew/settings/mighty-mouse/settings.json ~/homebrew/settings/mighty-mouse/settings-backup.json && sudo systemctl restart plugin_loader`
   `sudo mv ~/homebrew/settings/mighty-mouse/settings-backup.json ~/homebrew/settings/mighty-mouse/settings.json && sudo systemctl restart plugin_loader`

## Listing
- DeckyHub: open an issue/PR in github.com/mazillka/deckyhub-registry or use the registry editor at
  deckyhub.com/contribute/editor.html: repo `SKIMMMILK/MightyMouse`, plugin name
  `Mighty Mouse`, category Accessibility/Utility, asset filter `Mighty-Mouse-*.zip`.
- When listing on DeckyHub, mark the plugin as AI-assisted (see "Credits and how this was made" in the README).
- Not for the official Decky store: its submission checklist requires "Generative AI was NOT used to write
  a majority of the code", which is not true of this plugin. Getting there would need a largely
  hand-written rewrite.

## Before the first public release only
- Once the developer's own device has run a build containing `_upgrade_old_settings` and `_docks_from_old` at
  least once, those one-time upgrades for test-build settings can be deleted (see the comment above them in `main.py`).
