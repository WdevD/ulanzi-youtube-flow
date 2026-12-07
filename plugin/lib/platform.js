/*
 * Runtime platform capabilities. Keep the
 * OS checks in one place so unsupported
 * features degrade consistently.
 */

export const PLATFORM = process.platform;
export const IS_MAC = PLATFORM === "darwin";
export const IS_WINDOWS = PLATFORM === "win32";
export const IS_LINUX = PLATFORM === "linux";

export const CAPABILITIES = Object.freeze({
  /*
   * Playback speed and fullscreen use
   * synthetic key presses: AppleScript on
   * macOS, PowerShell/keybd_event on Windows.
   */
  speedControl: IS_MAC || IS_WINDOWS,
  fullscreen: IS_MAC || IS_WINDOWS,

  /*
   * DOM automation (auto-like, video
   * quality) needs AppleScript/JavaScript
   * from Apple Events today. Windows
   * equivalents require CDP or UI
   * automation and are not implemented yet.
   */
  domAutomation: IS_MAC,

  /*
   * Default-browser lookup: LaunchServices
   * on macOS, the UserChoice registry key on
   * Windows.
   */
  defaultBrowserDetection: IS_MAC || IS_WINDOWS,

  /*
   * The SDK opens URLs on every platform;
   * this flag documents the intended scope.
   */
  openUrl: IS_MAC || IS_WINDOWS || IS_LINUX
});

export function unsupportedAutomation(feature) {
  return (
    `${feature} is macOS-only ` +
    `(current platform: ${PLATFORM})`
  );
}
