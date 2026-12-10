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
    "    else\n" +
    '      if wanted is not "" then\n' +
    "        try\n" +
    "          set wid to id of window id (wanted as integer)\n" +
    "        end try\n" +
    "      end if\n" +
    "      if wid is missing value then set wid to id of front window\n" +
    "      tell window id wid to make new tab at end of tabs with properties {URL:theUrl}\n" +
    "      set active tab index of window id wid to (count of tabs of window id wid)\n" +
    "    end if\n" +
    '    return (wid as text) & ":" & (id of active tab of window id wid as text)\n' +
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
  "    else\n" +
  '      if wanted is not "" then\n' +
  "        try\n" +
  "          set wid to id of window id (wanted as integer)\n" +
  "        end try\n" +
  "      end if\n" +
  "      if wid is missing value then set wid to id of front window\n" +
  "      tell window id wid\n" +
  "        set current tab to (make new tab at end of tabs with properties {URL:theUrl})\n" +
  "      end tell\n" +
  "    end if\n" +
  '    return (wid as text) & ":" & (index of current tab of window id wid as text)\n' +
  "  end tell\n" +
  "end run";

export const SAFARI_NEW_SCRIPT =
  "on run argv\n" +
  "  set theUrl to item 1 of argv\n" +
  '  tell application "Safari"\n' +
  "    activate\n" +
  "    make new document with properties {URL:theUrl}\n" +
  "    set w to front window\n" +
  '    return (id of w as text) & ":" & (index of current tab of w as text)\n' +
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

export function youtubeNeedle(url) {
  const match = String(url || "").match(/[?&]v=([\w-]{11})/);

  return match ? match[1] : String(url || "");
}

export async function findChromiumTab(browser, appName, url) {
  try {
    const output = await runAppleScript(chromiumFindScript(appName), [youtubeNeedle(url)]);

    return parseTabTarget(browser, output, appName);
  } catch (_) {
    return null;
  }
}

export async function findSafariTab(url) {
  try {
    const output = await runAppleScript(SAFARI_FIND_SCRIPT, [youtubeNeedle(url)]);

    return parseTabTarget("safari", output, "Safari");
  } catch (_) {
    return null;
  }
}

const ONSCREEN_WINDOWS_JXA = `
function run(argv) {
  ObjC.import("CoreGraphics");
  ObjC.import("AppKit");

  var frontApp = "";

  try {
    frontApp = ObjC.unwrap($.NSWorkspace.sharedWorkspace.frontmostApplication.localizedName);
  } catch (_) {}

  var mainH = Number(ObjC.unwrap($.NSScreen.screens.objectAtIndex(0).frame).size.height);

  var screens = [];
  var screenList = $.NSScreen.screens;

  for (var s = 0; s < Number(screenList.count); s += 1) {
    var f = ObjC.unwrap(screenList.objectAtIndex(s).frame);

    screens.push({
      x: Number(f.origin.x),
      y: mainH - (Number(f.origin.y) + Number(f.size.height)),
      w: Number(f.size.width),
      h: Number(f.size.height)
    });
  }

  var mousePoint = $.NSEvent.mouseLocation;

  var mouse = {
    x: Number(mousePoint.x),
    y: mainH - Number(mousePoint.y)
  };

  var ref = $.CGWindowListCopyWindowInfo(
    $.kCGWindowListOptionOnScreenOnly | $.kCGWindowListOptionExcludeDesktopElements,
    0
  );
  var arr = ObjC.castRefToObject(ref);
  var count = Number(arr.count);
  var windows = [];

  for (var i = 0; i < count; i += 1) {
    var w = arr.objectAtIndex(i);
    var owner = w.objectForKey("kCGWindowOwnerName");
    var layer = w.objectForKey("kCGWindowLayer");

    if (!owner) continue;
    if (layer && Number(layer.js) !== 0) continue;

    var b = w.objectForKey("kCGWindowBounds");
    var bw = Number(b.objectForKey("Width").js);
    var bh = Number(b.objectForKey("Height").js);

    if (bw < 80 || bh < 60) continue;

    windows.push({
      id: Number(w.objectForKey("kCGWindowNumber").js),
      owner: owner.js,
      x: Number(b.objectForKey("X").js),
      y: Number(b.objectForKey("Y").js),
      w: bw,
      h: bh
    });
  }

  return JSON.stringify({ frontApp: frontApp, windows: windows, screens: screens, mouse: mouse });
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

export async function probeOnscreenWindows() {
  try {
    const output = await runJxa(ONSCREEN_WINDOWS_JXA, []);
    const data = JSON.parse(output);
    const list = Array.isArray(data.windows)
      ? data.windows.filter((w) => Number.isFinite(w.id) && typeof w.owner === "string")
      : [];

    return {
      frontApp: String(data.frontApp || ""),
      windows: list,
      screens: Array.isArray(data.screens) ? data.screens : [],
      mouse: data.mouse && Number.isFinite(data.mouse.x) ? data.mouse : null
    };
  } catch (_) {
    return { frontApp: "", windows: [], screens: [], mouse: null };
  }
}

function screenAt(screens, point) {
  if (!point) {
    return null;
  }

  return (
    screens.find(
      (s) => point.x >= s.x && point.x <= s.x + s.w && point.y >= s.y && point.y <= s.y + s.h
    ) || null
  );
}

function overlaps(w, s) {
  return w.x < s.x + s.w && w.x + w.w > s.x && w.y < s.y + s.h && w.y + w.h > s.y;
}

/*
 * Which window should receive the video.
 *
 * Uses the window that is in front on the display with the pointer. If
 * that window belongs to the browser, it wins. If another app's window
 * is in front there, the last window the user opened content into is
 * used instead — never the browser's own stale "key" window.
 */
export function chooseOpenWindow(probe, appName, lastWindowId) {
  const windows = Array.isArray(probe && probe.windows) ? probe.windows : [];
  const screen = screenAt((probe && probe.screens) || [], probe && probe.mouse);

  if (screen) {
    const top = windows.find((w) => overlaps(w, screen));

    if (top && top.owner === appName) {
      return String(top.id);
    }
  }

  const appWindows = windows.filter((w) => w.owner === appName);
  const last = Number(lastWindowId);

  if (Number.isFinite(last) && appWindows.some((w) => w.id === last)) {
    return String(last);
  }

  return appWindows.length ? String(appWindows[0].id) : "";
}

export async function openChromiumUrl(browser, appName, url, log, options = {}) {
  const logger = typeof log === "function" ? log : () => {};
  const probe = await probeOnscreenWindows();
  const wanted = chooseOpenWindow(probe, appName, options.lastWindowId);

  try {
    const output = await runAppleScript(chromiumOpenScript(appName), [url, wanted]);
    const target = parseTabTarget(browser, output, appName);

    if (target) {
      return target;
    }
  } catch (error) {
    logger(`${browser} open script failed: ${error.message}`, "error");
  }

  await openMacApp(appName, url);

  return (
    (await findChromiumTab(browser, appName, url)) || {
      browser,
      app: appName,
      unsupported: true
    }
  );
}

export async function openSafariUrl(url, safariWindow, log, options = {}) {
  const logger = typeof log === "function" ? log : () => {};
  const mode = String(safariWindow || "active").toLowerCase();
  if (mode === "last") {
    await openMacApp("Safari", url);

    return findSafariTab(url);
  }

  const probe =
    mode === "new"
      ? { frontApp: "", windows: [], screens: [], mouse: null }
      : await probeOnscreenWindows();
  const wanted = chooseOpenWindow(probe, "Safari", options.lastWindowId);

  try {
    const output = await runAppleScript(mode === "new" ? SAFARI_NEW_SCRIPT : SAFARI_ACTIVE_SCRIPT, [
      url,
      wanted
    ]);

    const target = parseTabTarget("safari", output, "Safari");

    if (target) {
      return target;
    }
  } catch (error) {
    logger(`Safari script failed: ${error.message}`, "error");
  }

  await openMacApp("Safari", url);

  return findSafariTab(url);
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
