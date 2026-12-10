import test from "node:test";
import assert from "node:assert/strict";

import {
  parseTabTarget,
  youtubeNeedle,
  tabToken,
  withTabToken,
  SAFARI_ACTIVE_SCRIPT,
  chromiumOpenScript,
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

test("SAFARI_ACTIVE_SCRIPT: uses the on-screen window id when given", () => {
  assert.match(SAFARI_ACTIVE_SCRIPT, /set wanted to item 2 of argv/);
  assert.match(SAFARI_ACTIVE_SCRIPT, /set wid to id of window id \(wanted as integer\)/);
  assert.match(SAFARI_ACTIVE_SCRIPT, /if wid is missing value then set wid to frontId/);
  assert.match(SAFARI_ACTIVE_SCRIPT, /set frontId to id of front window/);
  assert.match(SAFARI_ACTIVE_SCRIPT, /return \(wid as text\).*\(frontId as text\)/);
  assert.match(SAFARI_ACTIVE_SCRIPT, /make new document with properties \{URL:theUrl\}/);
});

test("open scripts: no heuristic window filtering", () => {
  for (const script of [SAFARI_ACTIVE_SCRIPT, chromiumOpenScript("Google Chrome")]) {
    assert.match(script, /set wanted to item 2 of argv/);
    assert.match(script, /window id \(wanted as integer\)/);
    assert.doesNotMatch(script, /skipMarker/);
    assert.doesNotMatch(script, /youtube\.com\/watch/);
    assert.doesNotMatch(script, /miniaturized/);
    assert.doesNotMatch(script, /minimized/);
  }
});

test("withTabToken: adds a fragment token and keeps the video id", () => {
  const url = "https://www.youtube.com/watch?v=Kna5QUUzBWk";

  assert.equal(withTabToken(url, "abc"), `${url}#ytflow-abc`);
  assert.equal(youtubeNeedle(withTabToken(url, "abc")), "Kna5QUUzBWk");

  assert.equal(
    withTabToken("https://example.test/page#section", "abc"),
    "https://example.test/page#section&ytflow-abc"
  );
});

test("tabToken: tokens are unique", () => {
  const tokens = new Set(Array.from({ length: 50 }, () => tabToken()));

  assert.equal(tokens.size, 50);
});
