import test from "node:test";
import assert from "node:assert/strict";

import {
  parseTabTarget,
  youtubeNeedle,
  buildTargetScripts
} from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/browser-target.js";

test("parseTabTarget: Chromium browsers return tabId", () => {
  for (const browser of ["chrome", "brave", "edge"]) {
    assert.deepEqual(parseTabTarget(browser, "123:456", "Browser"), {
      browser,
      app: "Browser",
      windowId: 123,
      tabId: 456
    });
  }
});

test("parseTabTarget: Safari returns tabIndex", () => {
  assert.deepEqual(parseTabTarget("safari", "77:3", "Safari"), {
    browser: "safari",
    app: "Safari",
    windowId: 77,
    tabIndex: 3
  });
});

test("parseTabTarget: invalid output returns null", () => {
  assert.equal(parseTabTarget("chrome", "", "Chrome"), null);
  assert.equal(parseTabTarget("chrome", "abc", "Chrome"), null);
  assert.equal(parseTabTarget("safari", "1:no", "Safari"), null);
});

test("youtubeNeedle: extracts the video id", () => {
  assert.equal(youtubeNeedle("https://www.youtube.com/watch?v=Kna5QUUzBWk&t=10"), "Kna5QUUzBWk");

  assert.equal(youtubeNeedle("https://example.test/page"), "https://example.test/page");
});

test("buildTargetScripts: Chromium targets the exact tab", () => {
  const { chromiumScript, safariScript } = buildTargetScripts("1+1", {
    browser: "brave",
    windowId: 10,
    tabId: 20
  });

  assert.equal(safariScript, null);
  assert.match(chromiumScript, /Brave Browser/);
  assert.match(chromiumScript, /window id "10"/);
  // Chromium reports window/tab ids as text, so both sides must be compared as text.
  assert.match(chromiumScript, /\(id of t as text\) is "20"/);
  assert.doesNotMatch(chromiumScript, /id of t is 20/);
  assert.match(chromiumScript, /execute t javascript "1\+1"/);
});

test("buildTargetScripts: Safari targets the exact tab", () => {
  const { chromiumScript, safariScript } = buildTargetScripts("1+1", {
    browser: "safari",
    windowId: 30,
    tabIndex: 2
  });

  assert.equal(chromiumScript, null);
  assert.match(safariScript, /tab 2 of window id 30/);
  assert.match(safariScript, /do JavaScript "1\+1" in t/);
});

test("buildTargetScripts: invalid or unsupported target", () => {
  assert.deepEqual(buildTargetScripts("1+1", null), {
    chromiumScript: null,
    safariScript: null
  });

  assert.deepEqual(
    buildTargetScripts("1+1", {
      browser: "firefox",
      windowId: 1,
      tabIndex: 1
    }),
    {
      chromiumScript: null,
      safariScript: null
    }
  );
});
