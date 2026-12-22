# YouTube Flow

[![Available on Ulanzi Community Store](https://raw.githubusercontent.com/narlei/ulanzicommunitystore/main/docs/badges/ulanzi-community-store.svg)](https://ulanzicommunitystore.narlei.com)

A YouTube monitoring plugin for **Ulanzi Studio** and the **Ulanzi D200X** deck.

![YouTube Flow configuration GUI](resources/screenshot-channels.png)

YouTube Flow keeps an eye on your channels and puts the useful information on your keys and
knobs: unwatched videos, LIVE state, thumbnails, and quick access to the latest upload.

> **Validation scope:** this version has only been validated on the **Ulanzi D200X** with
> **macOS on Apple Silicon (arm64)**. Other Ulanzi devices and operating systems are not yet
> validated — see the compatibility notes below.

---

## Features

- Monitor one or more YouTube channels (handle, channel ID or URL).
- Unwatched/new-video counter and thumbnails on keys.
- LIVE detection with a dedicated live action and thumbnail refresh.
- Knob navigation across the channel video list.
- Hub action: one key/knob that cycles through several channels.
- Configurable active hours/days, refresh interval and learned publish windows.
- Shorts and keyword filtering.
- Optional macOS automation: playback speed, video quality, auto-like and fullscreen.
- Local web configuration GUI (System/Light/Dark theme, per-field help, channel avatars, inline
  validation and bulk undo), opened directly from the Property Inspector.

---

## Requirements

- Ulanzi Studio **3.3.9 or newer**.
- A **YouTube Data API v3** key for channel/video monitoring (quota is consumed by API calls).
- macOS automation features require additional permissions (see below).

### Tested on

| Component | Validated |
|---|---|
| Device | Ulanzi D200X |
| OS | macOS (Apple Silicon / arm64) |
| Ulanzi Studio | 3.4.16 |
| Last validated | 2026-12 |

See [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) for the device/OS assumptions and the manual
validation checklist.

Windows and other Ulanzi devices are planned but **not validated** yet. Unsupported automation
features are skipped with a log message instead of failing the whole action.

---

## Installation

### From the Community Store

1. Open the [Ulanzi Community Store](https://ulanzicommunitystore.narlei.com) and search for
   **YouTube Flow**.
2. Install it, or use the store desktop app for one-click updates.
3. Restart Ulanzi Studio.

### Manual

1. Copy the `com.ulanzi.YouTubeFlow.ulanziPlugin` folder from a release zip into the Ulanzi Studio
   plugins folder.
2. Restart Ulanzi Studio.
3. Add a **YouTube Flow** action to a key.
4. Open its Property Inspector and click **Open configuration GUI**.

The configuration GUI is served locally at `http://127.0.0.1:47123/` and protected by a local
token. The Property Inspector button opens the authenticated URL for you; no terminal is needed.

### Languages

The GUI and Property Inspector auto-detect the system language:

- `pt-BR` → Portuguese (Brazil);
- other `pt-*` → Portuguese (Portugal);
- anything else → English.

Translations live in `com.ulanzi.YouTubeFlow.ulanziPlugin/resources/locales/`, with the Studio
manifest strings in `pt_PT.json` / `pt_BR.json`.

---

## API key

YouTube Flow does **not** ship with an API key.

1. Open the [Google Cloud Console](https://console.cloud.google.com/).
2. Create a project and enable **YouTube Data API v3**.
3. Create an **API key** and restrict it to the YouTube Data API v3.
4. Open the plugin configuration GUI (or any Property Inspector) and paste the key into
   **Globals → Global API Key**.
5. Save and refresh a channel.

The key is stored locally in the plugin folder (`global.json`) and is never included in the
published package. Treat it as a secret: do not share the file or commit it to a repository.

### What works without a key?

| Feature | Without an API key |
|---|---|
| Configuration GUI, settings, defaults | Works |
| Channel metadata, avatar, channel name | No |
| Channel video list, unwatched count, thumbnails | No |
| Shorts/keyword filtering, LIVE badge on channel actions | No (needs video data) |
| LIVE action (public watch page + thumbnail) | Works directly; YouTube page changes can break it. Quality/like/fullscreen still work. |
| Hub and knob navigation | Needs channel actions with fetched data |
| Open a channel/video URL already stored | Works, but nothing refreshes |
| Playback automation (speed, quality, like, fullscreen) | Works once a video opens |

Channel actions without a key log `waiting for API key`; the GUI shows a warning banner and the
key field stays empty with a masked placeholder.

### Quota

YouTube Data API v3 has a default quota of **10,000 units per day**. Channel refreshes use
`channels.list` and `playlistItems.list` calls; the plugin throttles requests and backs off when
the quota is exhausted. Configure active hours/days and refresh intervals to keep usage low.

---

## Configuration

- **Channels:** API key, refresh interval, active hours/days, video count, unwatched window,
  Shorts duration, keyword filters, display mode, press action.
- **Live:** live URL, thumbnail refresh interval, quality, fullscreen, browser.
- **Hub:** list of channels, press order, button/knob images, defaults.
- **Globals:** API key, browser, Safari window strategy, active hours/days, avatar refresh,
  video count, unwatched window.
- **Quality:** standard qualities plus **1080p60 (YouTube Premium)**. The Premium/60fps target is
  distinct from plain 1080p and is preferred when available. If a video does not offer the
  Premium/60fps option, the plugin falls back to plain 1080p (or the nearest plain quality) and
  logs the downgrade instead of failing. When a higher resolution is requested but unavailable,
  the closest available resolution is used, preferring the Premium/60fps entry at that resolution
  over the plain one. A standard 60fps entry is treated as conventional, not Premium; an explicit
  plain target never upgrades to the Premium option. The plugin applies changes to the exact
  browser window/tab it opened; it never scans other browsers or unrelated tabs. Quality and
  Auto like require Google Chrome, Brave, Edge or Safari — Firefox opens the video but skips
  those two automations. Playback speed is also applied through the page on Chrome, Brave, Edge
  and Safari; on Firefox it falls back to keyboard shortcuts only when Firefox is frontmost.
- **Diagnostics:** plugin version/build, platform, Node, uptime, database/blob sizes and recent
  errors, with a **Copy diagnostics** button for bug reports.
- **Defaults:** named presets for NEW channels, lives and hubs. Create, duplicate, rename, delete and
  choose which preset is active per kind; the active preset seeds newly configured actions. Existing
  records are not changed automatically, but a preset can be applied from the detail views or in
  bulk (channels, all lives, all hubs).
- **Property Inspector:** basic options are shown first; the **Advanced options** section reveals
  scheduling, filters, automation and hub display settings. macOS-only fields are hidden on Windows.
  Numeric validation is built in.

### Window behaviour (macOS: Safari, Chrome, Brave, Edge)

Videos open in the **window that is active when the button is pressed**:

- **Browser in front:** the video opens in the browser's active window.
- **Another app in front:** the video opens in the **last window where the plugin opened a video**
  (the last window you used), not the browser's internal "last used" window.
- **Multiple displays:** the window in front on the display where the mouse pointer is decides.
- If that window no longer exists, the browser's front window is used.

The plugin **never brings the browser forward or changes its active window**. Quality, chat
auto-close and auto-like run in the exact tab that received the video.

Safari also has a global strategy (**Globals → Safari window**, macOS only):

- **Active window** (default) — the behaviour above.
- **Last opened window** — let macOS choose the window (legacy `open -a Safari` behaviour).
- **New window** — create a new Safari window.

Chrome, Brave and Edge always follow the active/last-window rule above; Safari is also detected
automatically when it is the macOS default browser.

---

## macOS and Windows automation

Playback **speed** and **fullscreen** behaviour:

- **Playback speed (macOS, Chrome/Brave/Edge/Safari):** page JavaScript in the exact tab that
  received the video. It works even while another app is in front and never sends keys to that app.
  Works on regular videos, live streams and Shorts (the visible Shorts player is used, not the
  hidden main player).
- **Playback speed (macOS, Firefox fallback):** `>`/`<` shortcuts, sent only when Firefox is the
  frontmost app; skipped otherwise.
- **Fullscreen (macOS):** sends the YouTube `f` key only when the browser that received the video is
  the frontmost app; otherwise the hotkey is skipped (never sent to another app). The plugin does
  not activate the browser.
- **Windows:** PowerShell `System.Windows.Forms.SendKeys` and `keybd_event`; no extra permission.
  The browser must remain focused. This path is implemented but not yet validated on real hardware.

Accessibility permission is only needed on macOS for keyboard shortcuts (`f` fullscreen, and the
Firefox speed fallback). Playback speed on Safari/Chrome/Brave/Edge and all page JavaScript
automation need the browser's **Allow JavaScript from Apple Events** setting, not Accessibility.

**Video quality** and **auto-like** still use page JavaScript and are **macOS-only**. On Windows
they log a clear "macOS-only" message and do nothing; a future release may add a CDP/UI-automation
implementation.

### Browser support (macOS automation)

| Browser | Open videos | Quality / Auto like | Speed | Notes |
|---|---|---|---|---|
| Google Chrome | yes | yes | JS in the same tab | Chromium AppleScript bridge |
| Brave | yes | yes | JS in the same tab | same Chromium bridge as Chrome |
| Microsoft Edge | yes | yes | JS in the same tab | same Chromium bridge as Chrome |
| Safari | yes | yes | JS in the same tab | Safari AppleScript bridge |
| Firefox | yes | **no** | keys only when frontmost | opens only; no tab/JavaScript bridge |

Firefox is listed as **Firefox (open only)**. Quality and Auto like are skipped there with a clear
log message; playback speed falls back to keyboard shortcuts only when Firefox is frontmost;
fullscreen sends `f` only when the browser that received the video is frontmost. Supporting Firefox
would require a companion extension (or remote debugging), which is not part of this release.

macOS one-time setup:

- **System Settings → Privacy & Security → Accessibility:** enable Ulanzi Studio.
- **System Settings → Privacy & Security → Automation:** allow Ulanzi Studio to control each
  browser you use — Google Chrome, Brave, Microsoft Edge and/or Safari.
- **Chrome / Brave / Edge:** View → Developer → Allow JavaScript from Apple Events.
- **Safari:** Develop → Allow JavaScript from Apple Events (Safari → Settings → Advanced →
  Show features for web developers if the menu is missing).
- **Safari:** Settings → Advanced → Show Develop menu, then Develop → Allow JavaScript from
  Apple Events.

---

## Data storage

- `db.json` stores channel/live metadata, configuration and history. It no longer stores image
  payloads.
- `blobs/` stores avatar and live-thumbnail payloads as `.b64` files named from a hash of the
  avatar URL or live video ID.
- On startup the plugin reads the matching blob into memory for rendering. If a blob is missing,
  the image is downloaded again on the next refresh.
- Fallback: if writing a blob fails (disk error, permissions, full disk), the base64 payload is
  kept in `db.json` for that record so the image is not lost. On the next startup the plugin
  retries the blob write; after success the payload is removed from `db.json` again. This fallback
  applies to every installation, but it is only used on the error path.
- Unreferenced blob files older than one day are removed at startup.

---

## Repository layout

```
com.ulanzi.YouTubeFlow.ulanziPlugin/   plugin folder submitted to the Community Store
  manifest.json
  plugin/app.js, plugin/lib/          service and extracted modules
  property-inspector/                 Studio Property Inspectors
  gui.html, resources/, locales       config GUI and assets
  node_modules/ws                     vendored runtime dependency
resources/                            store screenshots/cover
scripts/                              deploy, package and screenshot helpers
tests/                                unit tests + headless GUI smoke test
store.json                            Community Store listing metadata
```

The repository is the source of truth; the installed plugin folder is a deployment target.

```bash
make check          # syntax checks
make test           # unit tests (bundled Node)
make verify         # syntax checks + unit tests (same as CI)
make lint           # ESLint (requires eslint in PATH)
make format         # Prettier on JS/JSON (HTML/CSS are excluded)
make deploy         # sync code/assets to the installed plugin folder
make deploy-dry     # show what would change
make deploy-restart # deploy and restart Ulanzi Studio
make gui-url        # print the authenticated config-GUI URL
make smoke          # headless GUI smoke test (requires Chrome)
make bump-patch     # bump manifest + package version (also bump-minor/bump-major)
make package        # build dist/com.ulanzi.YouTubeFlow.ulanziPlugin.zip + versioned zip
```

CI installs ESLint and Prettier temporarily; they are not runtime dependencies and are never
included in the plugin package. HTML and CSS are intentionally excluded from Prettier for now.

Runtime data is never deployed or packaged. It lives inside the plugin folder:

- `com.ulanzi.YouTubeFlow.ulanziPlugin/db.json` — plugin database
- `com.ulanzi.YouTubeFlow.ulanziPlugin/blobs/` — cached avatars and live thumbnails
- `com.ulanzi.YouTubeFlow.ulanziPlugin/global.json` — global settings (including the API key)
- `com.ulanzi.YouTubeFlow.ulanziPlugin/cache/` — legacy cache
- `com.ulanzi.YouTubeFlow.ulanziPlugin/gui-token`, `gui-url.txt` — local GUI authentication

See [docs/RELEASE.md](docs/RELEASE.md) for the Community Store publishing checklist.

---

## Troubleshooting

- **Plugin does not appear:** restart Ulanzi Studio and confirm the folder ends in
  `.ulanziPlugin`.
- **Long-running memory:** run `./scripts/memory-watch.sh` to compare Ulanzi Studio and the
  YouTube Flow plugin RSS. The GUI **Diagnostics** tab also shows the plugin memory and thumbnail
  cache size.
- **No data / “waiting for API key”:** configure the global API key and check quota.
- **Config GUI does not open:** use `make gui-url` in a development checkout, or check the plugin
  log for the authenticated URL. The token is stored in `gui-token`.
- **Video opens in another window:** with multiple windows/displays the plugin uses the window in
  front on the display with the mouse pointer; when another app is in front it uses the last window
  where a video was opened. It never brings the browser forward. Bring the intended window to the
  front (or press again) to change the target; set **Globals → Safari window (macOS)** to
  **Active window** and verify Automation permissions.
- **Stale “!” footer:** the last successful fetch is older than twice the refresh interval;
  check quota/network/key.

---

## License

MIT — see [LICENSE](LICENSE).
