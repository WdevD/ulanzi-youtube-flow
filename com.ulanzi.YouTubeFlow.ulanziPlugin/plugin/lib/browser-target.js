/*
 * Browser opening and targeted-tab automation.
 *
 * The plugin opens a video in a known Chrome/Brave/Edge/Safari window
 * and keeps the exact tab id/index so quality/auto-like can run in that
 * tab only. No cross-browser scanning happens here.
 */

import { execFile } from "node:child_process";

export const BROWSER_APPS = {
  safari: { mac: "Safari", win: null },
  chrome: { mac: "Google Chrome", win: "chrome" },
  firefox: { mac: "Firefox", win: "firefox" },
  brave: { mac: "Brave Browser", win: "brave" },
  edge: { mac: "Microsoft Edge", win: "msedge" }
};

export const CHROMIUM_BROWSERS = {
  chrome: "Google Chrome",
  brave: "Brave Browser",
  edge: "Microsoft Edge"
};

/*
 * On-screen window probe.
 *
 * AppleScript's `front window` is the key window, which goes stale when
 * the user changes Space or display without clicking Safari. The window
 * list from CoreGraphics is ordered front to back and only contains
 * windows on the current Spaces, so its first entry is the window the
 * user is actually looking at.
 */
const ONSCREEN_WINDOWS_JXA = `
function run(argv) {
  ObjC.import("CoreGraphics");
  ObjC.import("AppKit");

  var owner = argv[0] || "Safari";
  var frontApp = "";

  try {
    frontApp = ObjC.unwrap($.NSWorkspace.sharedWorkspace.frontmostApplication.localizedName);
  } catch (_) {}

  var ref = $.CGWindowListCopyWindowInfo(
    $.kCGWindowListOptionOnScreenOnly | $.kCGWindowListOptionExcludeDesktopElements,
    0
  );
  var arr = ObjC.castRefToObject(ref);
  var count = Number(arr.count);
  var windows = [];

  for (var i = 0; i < count; i += 1) {
    var window = arr.objectAtIndex(i);
    var name = window.objectForKey("kCGWindowOwnerName");
    var layer = window.objectForKey("kCGWindowLayer");

    if (!name || name.js !== owner) continue;
    if (layer && Number(layer.js) !== 0) continue;

    windows.push(Number(window.objectForKey("kCGWindowNumber").js));
  }

  return JSON.stringify({ frontApp: frontApp, windows: windows });
}
`;

function runJxa(script, args) {
  return new Promise((resolve, reject) => {
    execFile(
      "osascript",
      ["-l", "JavaScript", "-e", script, ...args],
      { timeout: 5000 },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(String(stderr || error.message).trim()));
          return;
        }

        resolve(String(stdout).trim());
      }
    );
  });
}

export async function probeOnscreenWindows(ownerName) {
  try {
    const output = await runJxa(ONSCREEN_WINDOWS_JXA, [ownerName]);
    const data = JSON.parse(output);

    return {
      frontApp: String(data.frontApp || ""),
      windows: Array.isArray(data.windows) ? data.windows.filter(Number.isFinite) : []
    };
  } catch (_) {
    return { frontApp: "", windows: [] };
  }
}

/*
 * Open a URL in a Chromium browser and return the exact tab.
 *
 * argv[1] is the window id to use (the on-screen front window). When it
 * is missing the script falls back to AppleScript's front window. The
 * window id is read before activating, because activating can restore a
 * different "last used" window.
 */
export function chromiumOpenScript(appName) {
  return (
    "on run argv\n" +
    "  set theUrl to item 1 of argv\n" +
    '  set wanted to ""\n' +
    "  if (count of argv) > 1 then set wanted to item 2 of argv\n" +
    `  tell application "${appName}"\n` +
    "    set wid to missing value\n" +
    "    if (count of windows) is 0 then\n" +
    "      set w to make new window\n" +
    "      set URL of active tab of w to theUrl\n" +
    "      set wid to id of w\n" +
    "      set frontId to wid\n" +
    "    else\n" +
    "      set frontId to id of front window\n" +
    '      if wanted is not "" then\n' +
    "        try\n" +
    "          set wid to id of window id (wanted as integer)\n" +
    "        end try\n" +
    "      end if\n" +
    "      if wid is missing value then set wid to frontId\n" +
    "      tell window id wid to make new tab at end of tabs with properties {URL:theUrl}\n" +
    "      set active tab index of window id wid to (count of tabs of window id wid)\n" +
    "    end if\n" +
    "    activate\n" +
    "    try\n" +
    "      set index of window id wid to 1\n" +
    "    end try\n" +
    '    return (wid as text) & ":" & (id of active tab of window id wid as text) & ":" & (frontId as text)\n' +
    "  end tell\n" +
    "end run"
  );
}

export function chromiumFindScript(appName) {
  return (
    "on run argv\n" +
    "  set needle to item 1 of argv\n" +
    `  tell application "${appName}"\n` +
    "    repeat with w in windows\n" +
    "      repeat with t in tabs of w\n" +
    "        try\n" +
    '          if URL of t contains needle then return (id of w as text) & ":" & (id of t as text)\n' +
    "        end try\n" +
    "      end repeat\n" +
    "    end repeat\n" +
    "  end tell\n" +
    "end run"
  );
}

export function chromiumTargetScript(appName, windowId, tabId, js) {
  return (
    `tell application "${appName}"\n` +
    "  try\n" +
    `    set w to window id "${windowId}"\n` +
    "    set oldIndex to active tab index of w\n" +
    "    set i to 0\n" +
    "    repeat with t in tabs of w\n" +
    "      set i to i + 1\n" +
    `      if (id of t as text) is "${tabId}" then\n` +
    "        set active tab index of w to i\n" +
    "        try\n" +
    `          set r to execute t javascript "${js}"\n` +
    "        on error errMsg\n" +
    "          set active tab index of w to oldIndex\n" +
    "          error errMsg\n" +
    "        end try\n" +
    "        set active tab index of w to oldIndex\n" +
    "        return r\n" +
    "      end if\n" +
    "    end repeat\n" +
    "  end try\n" +
    "end tell"
  );
}

export const SAFARI_ACTIVE_SCRIPT =
  "on run argv\n" +
  "  set theUrl to item 1 of argv\n" +
  '  set wanted to ""\n' +
  "  if (count of argv) > 1 then set wanted to item 2 of argv\n" +
  '  tell application "Safari"\n' +
  "    set wid to missing value\n" +
  "    if (count of windows) is 0 then\n" +
  "      make new document with properties {URL:theUrl}\n" +
  "      set wid to id of front window\n" +
  "      set frontId to wid\n" +
  "    else\n" +
  "      set frontId to id of front window\n" +
  '      if wanted is not "" then\n' +
  "        try\n" +
  "          set wid to id of window id (wanted as integer)\n" +
  "        end try\n" +
  "      end if\n" +
  "      if wid is missing value then set wid to frontId\n" +
  "      tell window id wid\n" +
  "        set current tab to (make new tab at end of tabs with properties {URL:theUrl})\n" +
  "      end tell\n" +
  "    end if\n" +
  "    activate\n" +
  "    try\n" +
  "      set index of window id wid to 1\n" +
  "    end try\n" +
  '    return (wid as text) & ":" & (index of current tab of window id wid as text) & ":" & (frontId as text)\n' +
  "  end tell\n" +
  "end run";

export const SAFARI_NEW_SCRIPT =
  "on run argv\n" +
  "  set theUrl to item 1 of argv\n" +
  '  tell application "Safari"\n' +
  "    activate\n" +
  "    make new document with properties {URL:theUrl}\n" +
  "    set w to front window\n" +
  '    return (id of w as text) & ":" & (index of current tab of w as text) & ":" & (id of w as text)\n' +
  "  end tell\n" +
  "end run";

export const SAFARI_FIND_SCRIPT =
  "on run argv\n" +
  "  set needle to item 1 of argv\n" +
  '  tell application "Safari"\n' +
  "    repeat with w in windows\n" +
  "      repeat with t in tabs of w\n" +
  "        try\n" +
  '          if URL of t contains needle then return (id of w as text) & ":" & (index of t as text)\n' +
  "        end try\n" +
  "      end repeat\n" +
  "    end repeat\n" +
  "  end tell\n" +
  "end run";

export function runAppleScript(script, args) {
  return new Promise((resolve, reject) => {
    execFile("osascript", ["-e", script, ...args], { timeout: 15000 }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(String(stderr || error.message).trim()));
        return;
      }

      resolve(String(stdout).trim());
    });
  });
}

export function openMacApp(app, url) {
  return new Promise((resolve, reject) => {
    execFile("open", ["-a", app, url], { timeout: 10000 }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(String(stderr || error.message).trim()));
        return;
      }

      resolve();
    });
  });
}

export function parseTabTarget(browser, output, app) {
  const parts = String(output || "")
    .trim()
    .split(":");

  if (parts.length < 2) {
    return null;
  }

  const windowId = Number(parts[0]);
  const index = Number(parts[1]);

  if (!Number.isFinite(windowId) || !Number.isFinite(index)) {
    return null;
  }

  const base = { browser, app, windowId };

  return CHROMIUM_BROWSERS[browser] ? { ...base, tabId: index } : { ...base, tabIndex: index };
}

function frontWindowFromOutput(output) {
  const parts = String(output || "")
    .trim()
    .split(":");
  const value = Number(parts[2]);

  return Number.isFinite(value) ? value : null;
}

export function youtubeNeedle(url) {
  const match = String(url || "").match(/[?&]v=([\w-]{11})/);

  return match ? match[1] : String(url || "");
}

/*
 * Tabs opened through the system (`open -a`) cannot be targeted by
 * window/tab id, and matching the video id afterwards could hit an
 * old tab with the same video in another window. A per-open fragment
 * token makes the lookup exact: the token is not sent to the server
 * and does not affect playback.
 */
export function tabToken() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function withTabToken(url, token) {
  const base = String(url || "");
  const separator = base.includes("#") ? "&" : "#";

  return `${base}${separator}ytflow-${token}`;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function findTabByToken(browser, appName, token, attempts = 6, delayMs = 350) {
  const needle = `ytflow-${token}`;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const output =
        browser === "safari"
          ? await runAppleScript(SAFARI_FIND_SCRIPT, [needle])
          : await runAppleScript(chromiumFindScript(appName), [needle]);

      const target = parseTabTarget(browser, output, appName);

      if (target) {
        return target;
      }
    } catch (_) {
      /* The app may still be starting; retry. */
    }

    if (attempt < attempts - 1) {
      await wait(delayMs);
    }
  }

  return null;
}

export async function openChromiumUrl(browser, appName, url, log) {
  const logger = typeof log === "function" ? log : () => {};
  const probe = await probeOnscreenWindows(appName);
  const wanted = probe.windows.length ? String(probe.windows[0]) : "";

  try {
    const output = await runAppleScript(chromiumOpenScript(appName), [url, wanted]);
    const target = parseTabTarget(browser, output, appName);

    if (target) {
      return {
        ...target,
        source: "script",
        frontWindowId: frontWindowFromOutput(output),
        onscreen: probe.windows,
        frontApp: probe.frontApp
      };
    }
  } catch (error) {
    logger(`${browser} open script failed: ${error.message}`, "error");
  }

  const token = tabToken();

  await openMacApp(appName, withTabToken(url, token));

  const found = await findTabByToken(browser, appName, token);

  if (found) {
    return { ...found, source: "fallback" };
  }

  logger(`${appName}: opened outside the tracked tab, automation skipped`, "error");

  return {
    browser,
    app: appName,
    unsupported: true,
    source: "unsupported"
  };
}

export async function openSafariUrl(url, safariWindow, log) {
  const logger = typeof log === "function" ? log : () => {};
  const mode = String(safariWindow || "active").toLowerCase();

  if (mode === "last") {
    const token = tabToken();

    await openMacApp("Safari", withTabToken(url, token));

    const found = await findTabByToken("safari", "Safari", token);

    return found
      ? { ...found, source: "fallback" }
      : { browser: "safari", app: "Safari", unsupported: true, source: "unsupported" };
  }

  const probe =
    mode === "new" ? { frontApp: "", windows: [] } : await probeOnscreenWindows("Safari");
  const wanted = probe.windows.length ? String(probe.windows[0]) : "";

  try {
    const output = await runAppleScript(
      mode === "new" ? SAFARI_NEW_SCRIPT : SAFARI_ACTIVE_SCRIPT,
      mode === "new" ? [url] : [url, wanted]
    );

    const target = parseTabTarget("safari", output, "Safari");

    if (target) {
      return {
        ...target,
        source: "script",
        frontWindowId: frontWindowFromOutput(output),
        onscreen: probe.windows,
        frontApp: probe.frontApp
      };
    }
  } catch (error) {
    logger(`Safari script failed: ${error.message}`, "error");
  }

  const token = tabToken();

  await openMacApp("Safari", withTabToken(url, token));

  const found = await findTabByToken("safari", "Safari", token);

  if (found) {
    return { ...found, source: "fallback" };
  }

  logger("Safari: opened outside the tracked tab, automation skipped", "error");

  return {
    browser: "safari",
    app: "Safari",
    unsupported: true,
    source: "unsupported"
  };
}

export function buildTargetScripts(js, target) {
  const appName = target && CHROMIUM_BROWSERS[target.browser];

  const chromiumTarget =
    appName && Number.isFinite(target.windowId) && Number.isFinite(target.tabId);

  const safariTarget =
    target &&
    target.browser === "safari" &&
    Number.isFinite(target.windowId) &&
    Number.isFinite(target.tabIndex);

  return {
    chromiumScript: chromiumTarget
      ? chromiumTargetScript(appName, target.windowId, target.tabId, js)
      : null,
    safariScript: safariTarget
      ? 'tell application "Safari"\n' +
        "try\n" +
        `set t to tab ${target.tabIndex} of window id ${target.windowId}\n` +
        `set r to do JavaScript "${js}" in t\n` +
        "return r\n" +
        "end try\n" +
        "end tell"
      : null
  };
}
