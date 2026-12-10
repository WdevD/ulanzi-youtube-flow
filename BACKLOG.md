# YouTube Flow — Backlog

Living document for work that is discussed before implementation.
Last updated: 2026-12-07.

Legend: **P0** = release blocker, **P1** = before public release, **P2** = quality/maintenance,
**B** = community-readiness items raised by the author. Priorities are provisional until discussed.

> **B7 (window targeting): validated on 2026-12-10** with multiple Safari windows and multiple
> displays. See the status at the end of B7.

---

## Guiding decisions

1. **English-first.** Source code, comments, logs, documentation, store metadata and UI strings are
   written in English. Real localization (pt_PT, pt_BR) happens after feature freeze, not during
   development.
2. **Claims must match reality.** Documentation must state exactly which devices, operating systems
   and Studio versions were tested. No implied support.
3. **Graceful degradation.** When an API key is missing, the plugin must explain what is unavailable
   instead of failing silently.
4. **No bundled API keys.** The plugin ships without credentials; each user provides their own key.
5. **Discuss before build.** Items here are not commitments until scoped and accepted.

---

## Done

- [x] P0 security hardening:
  - API key removed from `/api/state`, defaults, channel snapshots and Property Inspector pushes.
  - Per-channel keys masked behind `apiKeySet`; blank fields no longer erase stored keys.
  - Config GUI protected by a persistent local token, HttpOnly/SameSite cookie, Host allowlist,
    Origin check and JSON-only POST bodies.
  - Raw Studio messages redacted before logging.
  - `ws` vendored and included in deploys.
  - Old API key rotated; new key verified against the YouTube Data API (HTTP 200).
- [x] Persistent config-GUI URL (`gui-url.txt`) and an "Open configuration GUI" button in every PI.
- [x] Deployment script with runtime-data preservation and one-time folder migration.
- [x] Shorts-heavy channels: refreshes scan multiple upload pages until they collect the configured
  number of regular videos, so the unwatched count is no longer limited to a single page.
- [x] Community Store layout: `com.ulanzi.YouTubeFlow.ulanziPlugin/` at the repository root,
  `store.json`, `resources/` cover/screenshots, release workflow and `docs/RELEASE.md`.
- [x] Headless GUI smoke test covering tabs, filters, bulk selection, locales, validation and
  diagnostics; wired into CI (`make smoke`).
- [x] Quota/backoff diagnostics for Shorts-heavy scans, visible in the Diagnostics tab.

---

## Planned baseline (from the project review)

### P1 — Before public release

- [x] Move database writes off the event loop and stop serializing 7+ MB on every debounce.
  Async atomic writes with a write queue; synchronous snapshot only on exit.
- [x] Stop storing avatar/live-thumbnail base64 inside `db.json`; use a blob/cache directory.
  Migrated to `blobs/`; `db.json` dropped from ~7.2 MB to ~3.8 MB.
- [x] Cap and prune stored history/thumbnails so the DB cannot grow without bound.
  Existing caps kept (watched 400, publish times 300, videos 99); orphan blobs older than one day
  are removed.
- [x] Fix `parseHours` for overnight ranges (`22:00-02:00` now means 22,23,0,1,2).
- [x] Build a real `.ulanziPlugin` package (manifest, code, dependencies, no runtime data).
  `make package` → `dist/com.ulanzi.YouTubeFlow.ulanziPlugin.zip` + versioned zip.
- [x] Add `README.md`, `LICENSE`, repository initialization and a clean `.gitignore`.
  MIT license, initial git commit, runtime data ignored.
- [x] Add tests for pure logic.
  15 tests: `parseHours`, `parseDays`, channel normalization and channel URLs.
- [x] Decide the API-key onboarding flow and document quota/restriction recommendations.
  Documented Google Cloud setup, local storage, quota limits and the no-key limitation.

### P2 — Quality and maintainability

- [x] Split `com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/app.js` into modules (`db`, `youtube`, `scheduler`, `render`, `gui-server`,
      `platform`). Extracted: `schedule`, `channels`, `text`, `watched`, `learning`, `quality`,
      `browser-target`, `hub-nav`, `youtube`, `blobs`, `db-serialize`, `db-store`, `gui-server`,
      `render-text`, `hub-image`, `images`, `view-browse` and `render`. `app.js` is down to
      ~6.0k lines and now holds the service wiring, DB load/migration, refresh pipeline,
      automation and GUI API handlers.
- [x] Add ESLint/formatter configuration and a normal print width.
  `.editorconfig` + Prettier (`printWidth: 100`), flat ESLint config, `make lint`, `make format`
  and CI lint/format checks. JS/JSON are formatted; HTML/CSS are excluded for now.
- [x] Add CI: syntax check, lint, format check, tests, package build (GitHub Actions).
- [x] Remove dead/duplicated Property Inspector fields and the stale `resources/gui.html` copy.
- [x] Add tests for watched-history pruning.
- [x] Add tests for learned publish windows.
- [x] Complete Hub/Live localization coverage in `pt_PT.json` (currently missing).

---

## Community-readiness backlog

### B1 — Document what works without an API key

**Why:** users must know before installing whether the plugin is useful to them without a Google
Cloud project and API key.

**Scope:**
- Inventory every feature and mark it as: works without key / needs key / degraded without key.
- Audit at least: channel refresh, unwatched detection, Shorts/keyword filtering, LIVE detection,
  thumbnails/avatars, hub ordering, knob navigation, watch marking, open actions, playback
  automation.
- Add a requirements table to the README and store listing.
- Show a clear empty state in the GUI/PI when no key is configured: what is disabled and how to fix.

**Acceptance:** a new user can answer "do I need a key for X?" from the documentation alone, and the
UI never fails silently because a key is missing.

**Status:** done for the current feature set — README matrix + GUI warning banner. Revisit when
LIVE-without-key behavior changes or new features are added.

**Open questions:** does LIVE detection via page scraping still work without a key? Which features
are quota-limited even with a key?

---

### B2 — State the validated platform scope explicitly

**Why:** the plugin has only been validated by the author on one device and one OS/architecture.

**Scope:**
- Document: validated on **Ulanzi D200X** and **macOS on Apple Silicon (arm64)** only.
- Record the Ulanzi Studio version(s) used for validation and the validation date.
- Add a "Tested on" matrix to the README/store listing.
- Surface platform/runtime details in diagnostics (OS, arch, Studio version, device model when
  available).
- Do not claim broader support until each combination is actually tested.

**Acceptance:** no documentation or UI text implies support for untested devices/OSes.

**Status:** done for documentation (D200X + macOS arm64 + Studio 3.4.16, date recorded). Runtime
diagnostics can be added with B5/B3.

---

### Publication — Ulanzi Community Store

**Why:** ship the plugin through the community catalog with one-click install and automatic
updates.

**Status:** repository layout, `store.json`, store screenshots, release workflow, release
checklist (`docs/RELEASE.md`) and package validation are ready. Remaining: create/push the GitHub
repository, bump the version, push the first tag/release and submit the repository URL to the
store. Native translation review and the B3 hardware matrix remain pre-release gates.

---

### B3 — Compatibility with other Ulanzi devices and operating systems

**Why:** the plugin should be usable beyond the D200X/macOS-arm64 combination.

**Scope:**
- Confirm the target device list (same category: keys, encoders, displays) and the official Ulanzi
  Studio OS support matrix.
- Audit device assumptions: encoder/dial events, key counts, image sizes, screen/LCD behaviour,
  multi-action support, manifest `Controllers`.
- Audit OS assumptions: the automation layer is currently macOS-only (`osascript`, Chrome/Safari
  Apple Events); Windows has partial URL opening only.
- Introduce a platform abstraction with explicit capability flags and graceful no-ops/logs.
- Build a manual test matrix per device/OS and record results.

**Acceptance:** a documented compatibility matrix; unsupported capabilities degrade cleanly instead
of throwing or silently doing nothing.

**Status:** audit + platform abstraction implemented (`com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/platform.js`, `docs/COMPATIBILITY.md`,
manifest description/OS minimums). Windows phase 1 (speed, fullscreen, default-browser detection)
implemented but unvalidated; Windows quality/auto-like remain macOS-only. Real device and Windows
validation still pending hardware.

**Open questions:** which devices are in scope first? Is Windows the next priority? Is macOS Intel
still relevant? Ulanzi Studio does not officially ship for Linux.

---

### B4 — English-first source and real localization (pt_PT, pt_BR)

**Why:** the current UI mixes English and Portuguese inline, and `pt_PT.json` is incomplete.

**Scope:**
- Keep English as the single source language for code, comments, logs, docs, store metadata and UI.
- Refactor UI strings to stable keys in external locale files; remove bilingual inline strings from
  `gui.html`, Property Inspectors and manifests.
- After feature freeze, produce complete `pt_PT` and `pt_BR` translations (plus any Studio-required
  locale files).
- Define terminology (e.g. "unwatched", "LIVE", "knob", "hub") and keep it consistent.
- Localization QA: pluralization, dates/numbers, truncation in narrow PI fields.

**Acceptance:** no hardcoded user-facing Portuguese in source; switching locale changes all strings;
pt_PT/pt_BR are reviewed by native speakers.

**Status:** English-first refactor complete for the current UI. `gui.en.json`/`gui.pt_PT.json`
hold the GUI chrome keys; the former inline `L(en, pt)` strings now use English source text as
keys with `pt_PT` translations loaded from the same files (dynamic messages use `{placeholder}`
templates). The GUI and Property Inspector auto-detect `pt-BR` → `pt_BR`, other Portuguese →
`pt_PT`, and fall back to English for other languages; the legacy `pt` preference is migrated to
`pt_PT`. PI strings live in `com.ulanzi.YouTubeFlow.ulanziPlugin/property-inspector/youtube/pi-i18n.js`. A first `pt_BR` pass covers
the GUI, PI and Studio locale (`pt_BR.json`); static GUI text, aria-labels and titles are all
keyed, and the dev scripts now speak English too. Native review is still required.

**Open questions:** do we also ship `en_GB`/`en_US` variants, or is a single English base enough?
Who reviews pt_BR?

---

### B5 — Improve the configuration GUI

**Why:** the GUI is functional but dense; it is the main configuration surface for the community.

**Candidate improvements (to be prioritized together):**
- Clearer information architecture: overview, channels, lives, hubs, globals, diagnostics.
- Better first-run onboarding (API key, add first channel, place actions).
- Consistent validation and inline error messages; prevent invalid combinations.
- Search/filter improvements, bulk-edit previews and undo/confirmation for destructive actions.
- Show data freshness, quota/backoff state and last error per channel.
- Accessibility: keyboard navigation, focus states, contrast, larger hit targets.
- Responsive layout for narrow windows; dark/light consistency with Studio.
- Unsaved-changes indicator; safer save semantics.
- Visual alignment with Ulanzi Studio and the plugin iconography.

**Acceptance:** a new user can configure a channel and understand its state without consulting the
source or logs.

**Status:** partial — diagnostics tab (version/platform/uptime/DB/blobs/errors + copy), no-key
banner, empty states for channels/lives. Layout pass done: Property Inspectors now use a responsive
grid, compact one-line labels, collapsed **Global settings** and **Advanced options** sections,
an info toggle on every field and full-width textarea/file rows; the GUI has a modern sticky
header/nav, card surfaces, denser lists, clearer selections, an info toggle on every config field,
a persisted **System / Light / Dark** theme selector, responsive breakpoints and focus-visible
states. Added first-run onboarding (API key, first channel action, PI steps), inline GUI
validation for numbers, hours/days, live URLs and API keys, channel and hub avatars in the lists
and detail header, a live **Saving / Saved / Unsaved changes / Save failed** status, filters and
bulk edit with confirmation and undo on **Channels, Hubs and Lives**, and keyboard/ARIA support
for list rows and tabs. Accessibility audit
completed: every GUI and PI control has an accessible name, tabs expose roles/selection, list rows
are keyboard-operable, and save/connection statuses use live regions. Auto-save with undo is the
chosen model; there is no separate explicit save mode.

---

### B6 — Improve the options exposed in Ulanzi Studio action settings

**Why:** the Property Inspectors expose many fields at once, including advanced or mutually
exclusive options; some fields are dead or duplicated.

**Scope:**
- Audit every field shown in the PI: purpose, default, dependencies, validation, platform support.
- Group into Basic / Advanced; hide advanced options behind a disclosure.
- Hide or disable fields that do not apply (e.g. automation on unsupported OS, live options when
  LIVE detection is off).
- Add units and examples to labels/placeholders; improve help text.
- Remove dead fields found during review (`alertNewVideo`, `hubAlertNew`, duplicated `idleTitle`).
- Review action names, tooltips, icons and multi-action support in `manifest.json`.
- Consider presets ("simple channel", "LIVE monitor", "hub") to reduce first-run choices.

**Acceptance:** the default PI shows only what a typical user needs; every visible option has a
clear effect and validation.

**Status:** complete for the current actions — dead fields removed, collapsible **Advanced options**
section, macOS-only fields hidden on Windows, Safari option hidden where unsupported, numeric
validation. Named channel/live/hub presets live in the GUI **Defaults** tab, with apply-to-existing
controls in the detail views and bulk actions.

---

### B7 — Safari: open videos in the chosen window (urgent, user-blocking)

**Why:** with multiple Safari windows, videos open in the most recently opened window instead of the
window that was active before the action. Chrome already follows the active window, so the behaviour
is inconsistent and interferes with daily use.

**Current behaviour (code):**
- `openUrlSmart()` uses `open -a Safari <url>` for explicit browser choices, or Studio's
  `$UD.openUrl()` for the system default. Safari then decides which window/tab receives the URL.
- Safari automation (`auto like`, video quality, fullscreen) targets `front document`, so it follows
  whatever window Safari brought to the front.
- Safari is not currently offered in the browser list (`BROWSER_APPS` / GUI select only expose system,
  Chrome, Firefox, Brave and Edge), even though the automation scripts support Safari.

**Scope:**
- Open the URL in Safari's front/active window with AppleScript, e.g.
  `make new tab at end of tabs of front window with properties {URL:...}`, creating a window only
  when none exists.
- Add `Safari` as an explicit browser option and/or detect when Safari is the macOS default browser.
- Add a window strategy setting: `active` (new default), `last` (current behaviour), `new window`;
  consider choosing a specific window by title/index later.
- Make auto-like/quality/fullscreen target the same tab/window that received the video.
- Test with multiple Safari windows, tabs and Spaces; verify the window that was active stays the
  target and automation does not leak into another window.

**Acceptance:** with two Safari windows open, triggering a video uses the window that was active
before the action (not the last created one), and all automation runs on that tab.

**Priority:** urgent; resolve before or alongside P1.

**Status:** validated 2026-12-10 with multiple Safari windows, Spaces and displays. Final behaviour:
the video opens in the browser window that is active when the button is pressed; when another app is
in front, it opens in the last window where the plugin opened a video (not the browser's internal
"last used" window). With multiple displays, the window in front on the pointer display decides. The
browser is never brought forward and its active window is not changed. `last`/`new` strategies remain
available for Safari; Chrome/Brave/Edge always follow the active/last rule. Documented in the README,
GUI help, Property Inspector help and `docs/COMPATIBILITY.md`.

---

### B8 — Premium 1080p60 quality option

**Why:** the user wants to select the **1080p 60fps** quality that YouTube exposes only to Premium
accounts, instead of the plain 1080p entry. The UI must make the Premium requirement explicit.

**Current behaviour:**
- `videoQuality` is a numeric string (`2160`, `1440`, `1080`, …, `auto`).
- `buildQualityJs` picks the first menu option whose numeric prefix matches the target; it cannot
  distinguish `1080p`, `1080p60` and a Premium-labelled variant.
- Quality lists are duplicated in `com.ulanzi.YouTubeFlow.ulanziPlugin/gui.html` (channel + live) and the channel/knob/live Property
  Inspectors; there is no Premium label or help text.
- Quality automation is macOS-only today (Windows needs CDP/UI automation).

**Scope:**
- Decide the representation: an explicit `1080p60` value, a `1080p-premium` value, or a separate
  `premiumQuality` flag. Recommendation: one explicit option labelled
  **“1080p60 (YouTube Premium)”**, unless testing shows the menu separates “60fps” and “Premium”.
- Teach the menu matcher to require the `60`/`Premium` marker and, when that option is not offered
  for the current video, fall back to plain 1080p (or the nearest plain quality) instead of failing.
  The fallback is logged explicitly.
- Update every quality select: GUI channel/live, PI channel/knob/live, and defaults where applicable.
  The Premium option is listed **above** plain 1080p.
- Add help text: “Requires YouTube Premium; falls back to plain 1080p when unavailable.”
- On failure (option absent/not Premium), log and show a clear message; define whether to leave the
  current quality unchanged or fall back. Never report success.
- Consider surfacing the actually selected quality in diagnostics/logs.

**Acceptance:** a Premium account selecting the option gets 1080p60/Premium when the video offers
it; otherwise the plugin selects plain 1080p (or the closest plain quality) and logs the downgrade.

**Open questions:**
- Confirmed label in the target account/browser: **`1080p Premium`** (enhanced bitrate) and
  **`1080p`** (conventional). A standard 60fps entry is not Premium.
- Per-channel, per-live or global? `videoQuality` is currently per action and per live record.
- macOS-only until Windows quality automation lands (B3 phase 2).

**Status:** implemented and validated end-to-end on macOS Safari and Chrome. `openUrlSmart` now
returns the exact browser window/tab it opened, and the menu automation targets that tab directly
instead of scanning every browser. The menu automation waits for the quality submenu instead of
assuming a fixed delay and handles a settings menu that opens directly on the quality panel.
Auto-like uses the same target. It selects: 4K target → `1080p Premium`; plain 1080p target →
`1080p`; Premium target → `1080p Premium`. Logs the selected resolution and exposes the last
attempt in `/api/state` (`meta.quality`) for diagnostics. Firefox remains open-only for quality/auto-like (no JavaScript bridge); Brave and Edge use the
Chromium AppleScript bridge. Speed/fullscreen still work via hotkeys.
Pending Windows validation.

**Priority:** feature request; schedule after the current B3/B5/B6 work.

---

## Cross-cutting open questions

1. Exact device list and controller types to support first.
2. OS priority order (Windows vs macOS Intel vs others) and how to test them.
3. API-key onboarding: documentation only, or an in-GUI guided flow?
4. Whether to keep the external-browser GUI or embed configuration in the PI/Studio where possible.
5. Localization file format and review workflow for pt_PT/pt_BR.
6. Store listing requirements: screenshots, naming ("YouTube" trademark use), categories, metadata.
7. Backlog ordering after P1/P2: B1/B2 (documentation truth) likely before B3/B5/B6; B4 after freeze.
8. Safari window strategy: always active window by default, or a configurable per-channel/global
   choice between active, last used and a specific window?
