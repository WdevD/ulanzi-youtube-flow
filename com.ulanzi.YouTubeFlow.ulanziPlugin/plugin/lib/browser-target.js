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
    `  tell application "${appName}"\n` +
    "    activate\n" +
    "    if (count of windows) is 0 then\n" +
    "      set w to make new window\n" +
    "      set URL of active tab of w to theUrl\n" +
    "    else\n" +
    "      set w to front window\n" +
    "      tell w to make new tab at end of tabs with properties {URL:theUrl}\n" +
    "      set active tab index of w to (count of tabs of w)\n" +
    "    end if\n" +
    "    set w to front window\n" +
    '    return (id of w as text) & ":" & (id of active tab of w as text)\n' +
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
  '  tell application "Safari"\n' +
  "    activate\n" +
  "    if (count of windows) is 0 then\n" +
  "      make new document with properties {URL:theUrl}\n" +
  "    else\n" +
  "      tell front window\n" +
  "        set current tab to (make new tab at end of tabs with properties {URL:theUrl})\n" +
  "      end tell\n" +
  "    end if\n" +
  "    set w to front window\n" +
  '    return (id of w as text) & ":" & (index of current tab of w as text)\n' +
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

export async function openChromiumUrl(browser, appName, url, log) {
  const logger = typeof log === "function" ? log : () => {};

  try {
    const output = await runAppleScript(chromiumOpenScript(appName), [url]);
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

export async function openSafariUrl(url, safariWindow, log) {
  const logger = typeof log === "function" ? log : () => {};
  const mode = String(safariWindow || "active").toLowerCase();

  if (mode === "last") {
    await openMacApp("Safari", url);

    return findSafariTab(url);
  }

  try {
    const output = await runAppleScript(mode === "new" ? SAFARI_NEW_SCRIPT : SAFARI_ACTIVE_SCRIPT, [
      url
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
