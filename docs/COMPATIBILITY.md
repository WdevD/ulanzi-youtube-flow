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

- **Playback speed and fullscreen:** macOS uses AppleScript; Windows uses PowerShell
  `SendKeys`/`keybd_event`. Both paths are implemented; the Windows path is not yet validated.
- **macOS-only:** video quality, auto-like and Safari window targeting. These use page JavaScript
  or AppleScript; other platforms log a clear "macOS-only" message and do nothing.
- **Default-browser detection:** macOS uses LaunchServices (`plutil`), Windows uses the
  `UserChoice` registry key. Other platforms fall back to the SDK's system URL opener.
- **All platforms:** opening URLs through the SDK or an explicitly selected browser. Safari is only
  available on macOS.
- The live action fetches the public YouTube watch page directly; this is platform-independent but
  depends on YouTube's HTML structure.

## Known gaps

- Only the D200X on macOS arm64 has been exercised end-to-end.
- Windows speed/fullscreen and URL opening are implemented but not validated on a real device.
- Windows quality/auto-like are not implemented (macOS-only today).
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
9. Record the result in the table above and note any device-specific quirks.

## Reporting

When reporting a compatibility issue, include:

- device model and firmware;
- OS version and architecture;
- Ulanzi Studio version;
- the action type (channel/knob/hub/live);
- the authenticated GUI URL or relevant log lines (without API keys).
