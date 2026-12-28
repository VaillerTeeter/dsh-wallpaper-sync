# Project Identity

## Project Name & Purpose

`dsh-wallpaper-sync` is a DeepSeek Harness (DSH) plugin
that changes the background of DSH's own plugin surfaces. It supports a custom
static image, following the Windows desktop wallpaper, or synchronizing the
active Wallpaper Engine wallpaper.

It is not a general theme or desktop-customization application. The top window
title bar stays on the DSH default appearance. The plugin requires DSH
`^0.3.0-rc.4`.

## Nature

This repository is a single DSH plugin with a Node Host and a browser client.
It is not a multi-language example collection.

- Host code in `src/index.js`, `src/host/`, `src/wpe/`, and `src/shared/` is ESM
  loaded directly by Node/DSH.
- Browser source in `src/client/` is bundled by esbuild into `lib/client.js`.
- `vendor/` holds the patched third-party WebWallGL build and its license/patch
  notes.
- `test/` contains the `node:test` suite for Host, WPE, client models, and bundle
  smoke checks.

## Key Rules

- **All changes go through feature branches.** Never commit or push to `master`.
  Git workflow rules are enforced globally by the DSH `dsh-git-workflow-guard`
  plugin; do not duplicate them in this file.
- **[README.md](./README.md) is the functional source of truth.** Read its
  appearance, follower, Wallpaper Engine compatibility, security, and packaging
  sections before changing behavior. Keep code, tests, locale metadata, and
  README in sync.
- **Never hand-edit `lib/client.js`.** Run `npm run build` after changing
  `src/client/` and include the rebuilt artifact. Only `src/client/index.js`
  calls `globalThis.__ModuleLoader__.load`, and `package.json` must keep exporting
  `./client` from the bundle.
- **Preserve the product boundaries.** Custom images are JPG/PNG/WebP only, at
  most 20 MB, detected by content; reject GIF and animated images. Images and
  preferences stay local and are never uploaded. WPE discovery is read-only;
  resource routes keep authentication, project-directory fencing, symlink
  checks, CSP, and Range behavior.
- **Keep live rendering non-interactive.** Live layers use
  `pointer-events: none`; the local WebWallGL patch disables camera mouse
  parallax and window-level mouse listeners. Do not overwrite
  `vendor/webwallgl.LICENSE.txt` or the patch notes in
  `vendor/WEBWALLGL_PATCH.md`.
- **`esbuild` is a development dependency only.** An installed tgz already
  contains `lib/client.js`; users do not need dependencies or a build at
  runtime.
- **CI is strict.** The lint workflow runs 17 checks plus `all-checks`; see
  [CI checks](./.github/docs/ci/ci-checks.md). Fix code or docs instead of
  weakening `.lintrc`. The top-level `cspell.words` list holds project,
  tooling, and vendor identifiers; add terms as needed for real spelling
  failures.

## Directory Structure

The tree lists every repository file (excluding `.git/`, `node_modules/`, and local temporary caches) with a brief purpose for each file.

<!-- editorconfig-checker-disable -->
```text
dsh-wallpaper-sync/
├─ .editorconfig  # EditorConfig rules: UTF-8, LF, 2-space indent; Markdown keeps trailing spaces and GPL LICENSE indentation is unchecked.
├─ .gitignore  # Git ignore rules for dependencies, caches, local build/test artifacts, environment files, and OS/IDE files.
├─ AGENTS.md  # This agent-facing repository guide and file map.
├─ CODE_OF_CONDUCT.md  # Contributor Covenant code of conduct.
├─ CONTRIBUTING.md  # Contribution guide covering local development, branch/commit flow, and PR requirements.
├─ cordis.patch.yml  # DSH bundle load declaration for this plugin.
├─ LICENSE  # GNU General Public License v3 legal text.
├─ package-lock.json  # npm lockfile for the development, build, and lint toolchain.
├─ package.json  # npm/DSH manifest: exports, build/test scripts, lint tooling devDependencies, bundle and client metadata.
├─ README.md  # Primary Chinese documentation; it is the functional source of truth.
├─ requirements-dev.txt  # Pinned Python tooling used by the lint workflow (yamllint).
├─ requirements.txt  # Pinned Python tooling used by the lint workflow (semgrep).
├─ SECURITY.md  # Security policy and vulnerability reporting guidance.
├─ .github/
│  ├─ dependabot.yml  # Dependabot update config for npm, pip, and GitHub Actions.
│  ├─ PULL_REQUEST_TEMPLATE.md  # Pull request description template.
│  ├─ docs/
│  │  └─ ci/
│  │     └─ ci-checks.md  # Chinese reference for the active CI jobs and their rules.
│  ├─ ISSUE_TEMPLATE/
│  │  ├─ bug_report_en.md  # English bug report issue template.
│  │  ├─ bug_report_zh.md  # Chinese bug report issue template.
│  │  ├─ config.yml  # Issue template chooser configuration.
│  │  ├─ feature_request_en.md  # English feature request issue template.
│  │  └─ feature_request_zh.md  # Chinese feature request issue template.
│  └─ workflows/
│     ├─ lint.yml  # GitHub Actions lint workflow: 17 checks plus the all-checks summary gate.
│     └─ publish.yml  # GitHub Actions npm publish workflow triggered by v* tags using NPM_TOKEN.
├─ .lintrc/
│  ├─ data-formats/
│  │  └─ yaml/
│  │     └─ issue-config.schema.json  # JSON Schema for GitHub Issue template chooser configuration.
│  ├─ docs/
│  │  ├─ vale.ini  # Vale prose-quality configuration for Markdown documentation.
│  │  └─ markdown/
│  │     └─ .markdownlint.json  # markdownlint configuration used by CI and the VS Code Markdownlint extension.
│  ├─ frontend/
│  │  ├─ biome.json  # Strict Biome lint/format configuration and ignore rules.
│  │  ├─ knip.json  # Knip configuration for unused files, dependencies, exports, and dead code.
│  │  ├─ javascript/
│  │  │  └─ eslint.config.js  # Strict ESLint 10 flat configuration for JavaScript sources and tests.
│  │  └─ prettier/
│  │     └─ .prettierrc  # Prettier formatting configuration shared by JS, JSON, Markdown, and YAML.
│  ├─ general/
│  │  ├─ .ls-lint.yml  # ls-lint file and directory naming rules.
│  │  ├─ .yamllint.yml  # yamllint rules used by both YAML CI jobs.
│  │  └─ cspell.json  # CSpell configuration: project/tooling word list, Markdown overrides, and gitignore-based ignores.
│  ├─ git/
│  │  └─ .commitlintrc.cjs  # Commitlint Conventional Commits rules, including strict 100-character line limits.
│  └─ security/
│     ├─ .gitleaks.toml  # Gitleaks secret-scanning rules and narrow allowlist.
│     ├─ .licensed.yml  # Licensed policy: npm dependencies only, with an allowlist of permissive licenses.
│     ├─ .semgrep.yml  # Custom Semgrep rules for JavaScript/TypeScript security checks.
│     └─ .trivyignore  # Trivy vulnerability ignore list; currently no vulnerabilities are ignored.
├─ .vscode/
│  ├─ extensions.json  # Recommended VS Code extensions.
│  └─ settings.json  # VS Code settings for schemas, cSpell, Markdown, JavaScript formatting, ESLint, and YAML.
├─ assets/
│  └─ icon.svg  # Plugin icon exported as package subpath "./icon".
├─ lib/
│  └─ client.js  # Generated single-file browser bundle from npm run build; never edit by hand.
├─ locale/
│  ├─ en.json  # English plugin-list and detail metadata.
│  └─ zh.json  # Chinese plugin-list and detail metadata.
├─ scripts/
│  └─ build-client.mjs  # esbuild CLI wrapper that bundles src/client/index.js into lib/client.js and adds a generated-file banner.
├─ src/
│  ├─ index.js  # Host entry: exports inject, apply, and shared constants.
│  ├─ client/
│  │  ├─ constants.js  # Client constants, including the accepted-type set derived from shared limits.
│  │  ├─ index.js  # Loader adapter; the only module that calls globalThis.__ModuleLoader__.load.
│  │  ├─ plugin.js  # Browser apply: registers i18n, styles, slots, sync, and visual layers.
│  │  ├─ runtime.js  # React runtime injected by DSH via require("react").
│  │  ├─ i18n/
│  │  │  ├─ en.js  # English settings-page strings.
│  │  │  ├─ engineTypes.js  # Mapping from WPE project types to i18n keys.
│  │  │  └─ zh.js  # Chinese settings-page strings.
│  │  ├─ model/
│  │  │  ├─ appearance.js  # Pure normalization of appearance values.
│  │  │  ├─ engine.js  # Pure WPE engine descriptor and URL boundary checks.
│  │  │  ├─ image.js  # Pure image descriptor and URL normalization.
│  │  │  └─ state.js  # parsePayload, busy phases, and error-code mapping.
│  │  ├─ services/
│  │  │  └─ http.js  # Same-origin JSON request wrapper.
│  │  ├─ state/
│  │  │  └─ store.js  # Client state machine: loading, uploads, follow modes, and throttled appearance saves.
│  │  ├─ styles/
│  │  │  ├─ settings.js  # Settings-page control styles.
│  │  │  └─ surfaces.js  # Styles for wallpaper, acrylic, live layers, message cards, and data tables.
│  │  ├─ ui/
│  │  │  ├─ wallpaperIcon.js  # Settings navigation icon component.
│  │  │  └─ wallpaperSection.js  # Full interactive settings-page component.
│  │  └─ visual/
│  │     ├─ installStyles.js  # Mounts and removes the plugin stylesheet.
│  │     ├─ liveVisual.js  # Single active WPE layer: hidden preload, atomic first-frame switch, and failure fallback.
│  │     ├─ staticVisual.js  # Layered painting for static/fallback wallpapers.
│  │     └─ tokens.js  # Theme-token overrides, light/dark surfaces, and body attribute list.
│  ├─ host/
│  │  ├─ config.js  # DSH storage paths, snapshot paths, and Windows wallpaper source paths.
│  │  ├─ plugin.js  # Host apply(ctx): creates the write queue and registers all HTTP routes.
│  │  ├─ state.js  # buildState aggregates custom image, desktop, WPE, and appearance state.
│  │  ├─ http/
│  │  │  ├─ bodies.js  # Request-body readers and size limits for images and small JSON payloads.
│  │  │  ├─ respond.js  # JSON responses, 405 handling, and owner permission checks.
│  │  │  └─ routes/
│  │  │     ├─ appearance.js  # PUT /appearance route.
│  │  │     ├─ desktopImage.js  # GET/HEAD /desktop-image routes.
│  │  │     ├─ events.js  # /events route: file watching, fallback stat polling, and SSE.
│  │  │     ├─ follow.js  # /desktop and /wallpaper-engine follow-switch routes.
│  │  │     ├─ image.js  # GET/HEAD/PUT/DELETE /image routes.
│  │  │     ├─ state.js  # GET /state route.
│  │  │     ├─ wallpaperEngineAssets.js  # WPE asset-serving HTTP route.
│  │  │     ├─ wallpaperEngineInventory.js  # WPE inventory HTTP route.
│  │  │     └─ wallpaperEngineRenderer.js  # WPE renderer HTTP route.
│  │  ├─ media/
│  │  │  ├─ imageFormat.js  # Content-based PNG/JPEG/WebP detection, animated-image rejection, and filename sanitizing.
│  │  │  └─ metadata.js  # Image metadata normalization, validation, and public descriptors.
│  │  └─ storage/
│  │     ├─ appearance.js  # Reads/writes appearance.json and migrates legacy transparency values.
│  │     ├─ atomic.js  # Serial queue, versioning, and temp-file-plus-rename atomic writes.
│  │     ├─ customImage.js  # Saves, replaces, clears the custom image, and performs full background reset.
│  │     ├─ desktopSnapshot.js  # Reads Windows TranscodedWallpaper and keeps versioned desktop snapshots.
│  │     ├─ preferences.js  # Reads/writes preference.json and switches mutually exclusive follow modes.
│  │     └─ records.js  # Reads stored metadata for the custom image and desktop snapshot.
│  ├─ shared/
│  │  ├─ appearance.js  # Shared opacity/fade defaults, ranges, and pure helper functions.
│  │  ├─ endpoints.js  # Host/Client shared HTTP endpoint constants.
│  │  └─ limits.js  # Image and desktop-snapshot size limits and accepted format lists.
│  └─ wpe/
│     ├─ active.js  # Reads the currently active Wallpaper Engine wallpaper.
│     ├─ assets.js  # Authenticated workshop asset serving with Range, realpath escape checks, and CSP.
│     ├─ discovery.js  # Steam registry/library discovery, environment overrides, and discovery cache.
│     ├─ inventory.js  # Builds WPE project inventory statistics.
│     ├─ paths.js  # File/directory/JSON probing, path deduplication, env-list parsing, and safe relative paths.
│     ├─ profiles.js  # Selects the user profile, reads selectedwallpapers, and locates project directories.
│     ├─ playlist.js  # Read-only parser for WPE's bin/playliststate.bin, which records the active playlist-rotated wallpaper.
│     ├─ projects.js  # Project type detection, main file/preset image selection, public descriptors, and lookup by id.
│     ├─ renderer.js  # Serves the patched WebWallGL build found under vendor/ from src/wpe.
│     └─ respond.js  # Plain-text WPE error responses.
├─ test/
│  ├─ client-bundle.test.mjs  # Smoke-tests that the built client registers one lazy DSH factory and mounts both settings slots.
│  ├─ client-model.test.mjs  # Tests client model validation and URL-normalization contracts.
│  ├─ host-behavior.test.mjs  # Exercises Host routes for custom image, appearance, desktop snapshot, and reset behavior.
│  ├─ host-routes.test.mjs  # Checks the Host entry DSH contract and preserved route table.
│  ├─ manifest.test.mjs  # Checks package exports resolve to shipped files and manifest consistency.
│  ├─ wpe-playlist.test.mjs  # Tests playlist rotation sync, PLPV0008 parsing, multi-monitor resolution, and config fallback.
│  └─ wpe.test.mjs  # Tests WPE discovery, project typing, inventory, and read-only asset serving.
└─ vendor/
   ├─ WEBWALLGL_PATCH.md  # Notes for the local WebWallGL patch disabling camera mouse parallax and shake.
   ├─ webwallgl.global.min.js  # Vendored, minimally patched WebWallGL browser build for live WPE scene rendering.
   └─ webwallgl.LICENSE.txt  # Third-party MIT license for the bundled WebWallGL build.
```
<!-- editorconfig-checker-enable -->

## Development Commands

```bash
npm install
npm run build   # rebuild lib/client.js after changing src/client/
npm test        # pretest builds, then runs Host/WPE/client/bundle tests
npm pack        # prepack builds; verifies the runtime package contents
```
