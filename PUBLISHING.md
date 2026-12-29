# Publishing checklist (for the maintainer)

Based on the DeckyHub author guide (deckyhub.com/authors.html) and the official
decky-plugin-template README.

## One-time setup
1. (Done) Author name and GitHub user name are filled in `LICENSE`, `package.json` and `plugin.json`.
2. (Done) Public GitHub repository: SKIMMMILK/MightyMouse. Branches: `main` (stable), `dev` (test builds).
3. **To do:** commit `pnpm-lock.yaml` (made by `pnpm i`), then switch the release workflow back to
   `pnpm install --frozen-lockfile` so every release builds with exactly the same packages.
4. (Done) `assets/screenshot.jpg` is the store image (`plugin.json` points there) and the first README picture; the
   feature GIFs and the DeckyHub icon (`icon.png`) are in `assets/` too.
5. (Done, 20i) Releases are made by publishing a release on GitHub (the workflow runs on `release: published`,
   builds the ZIP and attaches it). Test builds: tag `v<version>-test.N`, marked as a pre-release.

## Every release
0. Run the tests, benchmark and type check (`dev/README.md`); compare the benchmark with `ARCHITECTURE.md`.
1. Set `version` in `package.json` (e.g. 1.0.1) and update `CHANGELOG.md` / `RELEASE_NOTES.md`.
2. Set `BUILD` in `src/core/build.ts` and `main.py` to the same text.
3. Publish a release on GitHub with a new tag `v` + version (`v1.0.1`), text from `RELEASE_NOTES.md`. The
   GitHub Action builds the ZIP and attaches it. Use `v1.1.0-rc.1` style tags, marked pre-release, for tests.
4. Install that ZIP on a real device through Decky's Developer settings; test updating from the
   previous version and uninstalling (docks and settings must survive both; only logs and runtime data go).
5. Check the Quick Access panel works with a controller alone.
6. First-launch defaults: before the first public release (and after any change to the defaults),
   start once with no saved settings and check every setting matches the intended defaults.
   Back up the settings, restart, check, then put them back:
   `sudo mv ~/homebrew/settings/mighty-mouse/settings.json ~/homebrew/settings/mighty-mouse/settings-backup.json && sudo systemctl restart plugin_loader`
   `sudo mv ~/homebrew/settings/mighty-mouse/settings-backup.json ~/homebrew/settings/mighty-mouse/settings.json && sudo systemctl restart plugin_loader`

## Listing
- DeckyHub (its PLUGIN_AUTHORS.md, read 2026-12-23): open an issue in github.com/mazillka/deckyhub-registry with the
  repository link, or a pull request against its `develop` branch. It needs one plugin ZIP per release, a tag equal to
  `version` in package.json, and `repository` in the packed package.json (all true here). It shows up to four pictures
  from the README (PNG, JPEG, GIF or WebP) and marks AI-assisted and "runs as root" plugins by itself. New releases
  are picked up within about an hour. Optional: a square PNG icon, at most 256 x 256 px and 64 KiB.
- When listing on DeckyHub, mark the plugin as AI-assisted (see "Credits and how this was made" in the README).
- Not for the official Decky store: its submission checklist requires "Generative AI was NOT used to write
  a majority of the code", which is not true of this plugin. Getting there would need a largely
  hand-written rewrite.

## Before the first public release only
- Once the developer's own device has run a build containing `_upgrade_old_settings` and `_docks_from_old` at
  least once, those one-time upgrades for test-build settings can be deleted (see the comment above them in `main.py`).
