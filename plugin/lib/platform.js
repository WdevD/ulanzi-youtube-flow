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
   * AppleScript: playback speed, quality,
   * auto-like, fullscreen and Safari window
   * targeting.
   */
  browserAutomation: IS_MAC,

  /*
   * LaunchServices default-browser lookup
   * (plutil on macOS).
   */
  defaultBrowserDetection: IS_MAC,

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
