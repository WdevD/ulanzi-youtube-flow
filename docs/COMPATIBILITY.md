# Compatibility

YouTube Flow is designed for **Ulanzi Studio** decks. This document records what is actually
validated, the platform assumptions in the code, and the checklist for validating new devices and
operating systems.

## Validated

| Device | OS | Architecture | Ulanzi Studio | Date |
|---|---|---|---|---|
| Ulanzi D200X | macOS | Apple Silicon (arm64) | 3.4.16 | 2026-12 |

Nothing else has been validated yet.

## Expected platform scope

Ulanzi Studio currently ships for:

- **Windows 10 or later**
- **macOS 12.0 or later** (Apple Silicon and Intel builds)

Linux is not an official Ulanzi Studio platform. The plugin manifest declares Windows and macOS
only.

## Device assumptions

- **Keypad actions** (`channel`, `live`) use the deck's key image and footer APIs. The plugin sends
  JPEG thumbnails/data URLs and lets Studio scale them; there are no D200X-specific pixel sizes.
- **Encoder actions** (`knob`, `hub`) register `onDialRotate`, `onDialDown` and `onDialUp` only when
  the SDK exposes them. Devices without an encoder cannot use the knob/hub encoder controllers.
- **Hub** positions are keyed by the action context supplied by Studio, not by a hardcoded key
  layout.
- **Multi-actions** are disabled for every action (`SupportedInMultiActions: false`).
- `Devices: []` in the manifest means no device restriction is declared. The action controllers
  (`Keypad`, `Encoder`) are the effective gates.

## OS assumptions

- **Playback speed:** macOS Chrome/Brave/Edge/Safari set it through page JavaScript in the exact
  tab the plugin opened (works while the browser is in the background). Firefox falls back to
  keyboard shortcuts only when Firefox is frontmost. Windows uses PowerShell `SendKeys`/`keybd_event`
  (implemented, not validated).
- **Fullscreen:** macOS sends the YouTube `f` key only when the browser that received the video is
  frontmost; otherwise the hotkey is skipped (never sent to another app). Windows uses `keybd_event`
  (implemented, not validated).
- **macOS-only:** video quality, auto-like and Safari window targeting. These use page JavaScript
  or AppleScript; other platforms log a clear "macOS-only" message and do nothing.
- **Browser automation on macOS:** Chrome, Brave, Edge and Safari support quality/auto-like through
  their AppleScript JavaScript bridge. Firefox opens videos but does not expose a tab/JavaScript
  AppleScript bridge, so quality/auto-like are skipped there.
- **Window targeting:** a video opens in the browser window that is active when the action runs. When
  another app is in front, it opens in the last window where the plugin opened a video. With multiple
  displays, the window in front on the display with the pointer decides. The browser is never brought
  forward and its active window is not changed.
- **Default-browser detection:** macOS uses LaunchServices (`plutil`), Windows uses the
  `UserChoice` registry key. Other platforms fall back to the SDK's system URL opener.
- **All platforms:** opening URLs through the SDK or an explicitly selected browser. Safari is only
  available on macOS.
- The live action fetches the public YouTube watch page directly; this is platform-independent but
  depends on YouTube's HTML structure.

## Browser automation (macOS)

| Browser | Open videos | Quality / Auto like | Bridge |
|---|---|---|---|
| Google Chrome | yes | yes | Chromium AppleScript |
| Brave | yes | yes | Chromium AppleScript |
| Microsoft Edge | yes | yes | Chromium AppleScript |
| Safari | yes | yes | Safari AppleScript |
| Firefox | yes | **no** | no tab/JavaScript AppleScript bridge |

Firefox is shown as **Firefox (open only)** in the GUI and Property Inspectors. Speed falls back to
keyboard shortcuts only when Firefox is frontmost; fullscreen sends `f` only when the browser that
received the video is frontmost. A companion browser extension would be required to support
quality/auto-like in Firefox; that is not part of this release.

## Known gaps

- Only the D200X on macOS arm64 has been exercised end-to-end.
- Windows speed/fullscreen and URL opening are implemented but not validated on a real device.
- Windows quality/auto-like are not implemented (macOS-only today).
- Firefox quality/auto-like are not implemented: Firefox has no tab/JavaScript AppleScript bridge.
  A companion extension or remote debugging would be required.
- Brave and Edge use the Chromium AppleScript bridge but have not been validated on real hardware in
  this project; validate them if they are part of the target setup.
- macOS Intel should work but has not been validated.
- Encoder rotation events are assumed to be consistent across Ulanzi devices; this needs
  confirmation per device.
- Devices without a display/title footer may ignore image/title calls; verify that they degrade
  without errors.

## Validation checklist

For each new device/OS combination:

1. Install the plugin and confirm all four actions appear.
2. Add a **channel** action: image, footer count, press, refresh, LIVE badge.
3. Add a **knob** action: rotate navigation, press opens the video on screen, idle return.
4. Add a **hub** action on a key and on a knob: aggregation, ordering, custom image, idle image.
5. Add a **live** action: thumbnail refresh, offline word, press opens the stream.
6. Verify `setTitle`/image support does not throw on devices without those capabilities.
7. On Windows/macOS, verify URL opening with system default and explicit browsers.
8. On Windows, verify playback speed and fullscreen with the browser focused.
9. On macOS, verify automation permissions and the Safari active-window setting.
10. On macOS, if Chrome, Brave or Edge is used, enable **View → Developer → Allow JavaScript from
    Apple Events** and verify quality/auto-like land in the exact tab the plugin opened.
11. Record the result in the table above and note any device-specific quirks.

## Reporting

When reporting a compatibility issue, include:

- device model and firmware;
- OS version and architecture;
- Ulanzi Studio version;
- the action type (channel/knob/hub/live);
- the authenticated GUI URL or relevant log lines (without API keys).
