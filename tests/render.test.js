import test from "node:test";
import assert from "node:assert/strict";

import { createRenderers } from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/render.js";

function makeHarness(overrides = {}) {
  const calls = [];
  const logs = [];

  const $UD = {
    setTitle: async (context, text) => {
      calls.push(["title", context, text]);
    },
    setBaseDataIcon: async (context, data, text) => {
      calls.push(["icon", context, data, text]);
    }
  };

  const renderers = createRenderers({
    $UD,
    log: (message) => logs.push(message),
    instances: new Map(),
    unwatchedList: (rec) => rec.videos.filter((video) => !rec.watched.includes(video.id)),
    getNavList: (rec) => rec.videos,
    hubRecords: (view) => view.records || [],
    hubNavList: (view) => view.navList || [],
    thumbBase64: async (rec, video) => `thumb-${video.id}`,
    avatarBase64: async () => "avatar",
    minInterval: 1,
    defaultInterval: 60,
    ...overrides
  });

  return { calls, logs, renderers };
}

test("setFooterText: skips empty first paint and dedupes", async () => {
  const { calls, renderers } = makeHarness();
  const view = { context: "ctx" };

  await renderers.setFooterText(view, "");

  assert.equal(calls.length, 0);
  assert.equal(view.hasSetFooter, undefined);

  await renderers.setFooterText(view, "3 New");
  await renderers.setFooterText(view, "3 New");

  assert.deepEqual(calls, [["title", "ctx", "3 New"]]);
  assert.equal(view.hasSetFooter, true);
  assert.equal(view.lastFooterText, "3 New");
  assert.equal(view.hubImageKey, null);
});

test("renderButton: footer first, then the icon", async () => {
  const { calls, renderers } = makeHarness();
  const view = {
    context: "ctx",
    rec: {
      videos: [{ id: "a" }, { id: "b" }],
      watched: ["b"],
      showCount: true,
      unwatchedCount: 1,
      lastError: null
    }
  };

  await renderers.renderButton(view);

  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], ["title", "ctx", "1 New"]);
  assert.equal(calls[1][0], "icon");
  assert.equal(calls[1][2], "data:image/jpeg;base64,thumb-a");
  assert.equal(view.rec.lastRenderError, null);
});

test("renderButton: no image keeps the placeholder and shows !", async () => {
  const { calls, renderers } = makeHarness({
    thumbBase64: async () => null,
    avatarBase64: async () => null
  });

  const view = {
    context: "ctx",
    rec: {
      videos: [{ id: "a" }],
      watched: [],
      showCount: false,
      unwatchedCount: 1,
      lastError: "nope"
    }
  };

  await renderers.renderButton(view);

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ["title", "ctx", "!"]);
});

test("renderButton: a download failure is recorded", async () => {
  const { calls, renderers } = makeHarness({
    thumbBase64: async () => {
      throw new Error("offline");
    }
  });

  const view = {
    context: "ctx",
    rec: {
      videos: [{ id: "a" }],
      watched: [],
      showCount: true,
      unwatchedCount: 1,
      lastError: null
    }
  };

  await renderers.renderButton(view);

  assert.equal(calls.length, 0);
  assert.match(view.rec.lastRenderError, /render: offline/);
});

test("sendHubImage: identical repaint is skipped", async () => {
  const { calls, renderers } = makeHarness();
  const view = { context: "hub" };
  const data = "data:image/jpeg;base64,abc";

  assert.equal(await renderers.sendHubImage(view, data, ""), true);
  assert.equal(await renderers.sendHubImage(view, data, ""), false);

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ["icon", "hub", data, ""]);
});

test("renderHubView: live, total and idle title", async () => {
  const { calls, renderers } = makeHarness();

  const idle = { context: "h1", records: [] };

  await renderers.renderHubView(idle);

  const live = {
    context: "h2",
    records: [{ unwatchedCount: 2 }, { isLive: true }]
  };

  await renderers.renderHubView(live);

  const total = {
    context: "h3",
    records: [{ unwatchedCount: 2 }, { unwatchedCount: 3 }]
  };

  await renderers.renderHubView(total);

  const numbered = {
    context: "h4",
    records: [{ unwatchedCount: 2 }],
    hubIdleTitle: "Hub"
  };

  await renderers.renderHubView(numbered);

  assert.deepEqual(calls, [
    ["title", "h2", "LIVE"],
    ["title", "h3", "5 New"],
    ["title", "h4", "2 New"]
  ]);
});

test("renderEncoderHub: footer and image from the nav list", async () => {
  const { calls, renderers } = makeHarness();
  const view = {
    context: "hub",
    encoderIndex: 1,
    navList: [
      { video: { id: "a" }, rec: {} },
      { video: { id: "b" }, rec: {} }
    ]
  };

  await renderers.renderEncoderHub(view);

  assert.equal(view.hubNavTotal, 2);
  assert.deepEqual(calls[0], ["title", "hub", "2 of 2"]);
  assert.equal(calls[1][0], "icon");
  assert.equal(calls[1][2], "data:image/jpeg;base64,thumb-b");
});

test("renderHubIdle: watched-only list never becomes the button image", async () => {
  const { calls, logs, renderers } = makeHarness();

  const view = {
    context: "hub",
    controller: "key",
    hubButtonImage: "list",
    hubStarCount: 0,
    hubLiveCount: 0,
    hubIcon: "data:image/png;base64,configured",
    hubIdleTitle: "Hub",
    records: [{ unwatchedCount: 0 }],
    navList: [{ video: { id: "watched" }, rec: {} }]
  };

  await renderers.renderHubIdle(view);

  assert.equal(calls[0][0], "title");
  assert.deepEqual(calls[1], ["icon", "hub", "data:image/png;base64,configured", ""]);
  assert.match(logs.join("\n"), /no live\/new — configured image/);
});

test("resetBrowsing and scheduleIdle manage the timer", async () => {
  const { renderers } = makeHarness();
  let cleared = false;
  const original = globalThis.clearTimeout;

  globalThis.clearTimeout = () => {
    cleared = true;
  };

  const view = { browsing: true, idleTimer: 1 };

  try {
    renderers.resetBrowsing(view);
  } finally {
    globalThis.clearTimeout = original;
  }

  assert.equal(view.browsing, false);
  assert.equal(view.idleTimer, null);
  assert.equal(cleared, true);

  const scheduled = { rec: { idleSeconds: 0 } };

  renderers.scheduleIdle(scheduled);

  assert.equal(scheduled.idleTimer, undefined);
});

test("flashIcon: restores the same image after the flash", async () => {
  const { calls, renderers } = makeHarness();
  const view = {
    context: "ctx",
    rec: { videos: [], watched: [], unwatchedCount: 0, lastError: null }
  };

  await renderers.renderButton(view);

  assert.deepEqual(calls[0], ["icon", "ctx", "data:image/jpeg;base64,avatar", ""]);

  await renderers.flashIcon(view, "data:image/png;base64,flash", 5);

  // The host icon no longer matches the cached key.
  assert.equal(view.iconKey, null);
  assert.equal(view.hubImageKey, null);

  await new Promise((resolve) => setTimeout(resolve, 20));

  assert.deepEqual(
    calls.filter((call) => call[0] === "icon").map((call) => call[2]),
    [
      "data:image/jpeg;base64,avatar",
      "data:image/png;base64,flash",
      "data:image/jpeg;base64,avatar"
    ]
  );
});

test("flashIcon: restores the previous icon when there is nothing to render", async () => {
  const { calls, renderers } = makeHarness({
    thumbBase64: async () => null,
    avatarBase64: async () => null
  });

  const view = {
    context: "ctx",
    lastIconData: "data:image/jpeg;base64,previous",
    rec: { videos: [], watched: [], lastError: null }
  };

  await renderers.flashIcon(view, "data:image/png;base64,flash", 5);

  await new Promise((resolve) => setTimeout(resolve, 20));

  assert.deepEqual(
    calls.filter((call) => call[0] === "icon").map((call) => call[2]),
    ["data:image/png;base64,flash", "data:image/jpeg;base64,previous"]
  );
});

test("flashIcon: a newer flash supersedes the pending restore", async () => {
  const { calls, renderers } = makeHarness();
  const view = {
    context: "ctx",
    rec: { videos: [], watched: [], unwatchedCount: 0, lastError: null }
  };

  await renderers.flashIcon(view, "data:image/png;base64,flash-1", 5);
  await renderers.flashIcon(view, "data:image/png;base64,flash-2", 20);

  await new Promise((resolve) => setTimeout(resolve, 40));

  const icons = calls.filter((call) => call[0] === "icon").map((call) => call[2]);

  assert.equal(icons[0], "data:image/png;base64,flash-1");
  assert.equal(icons[1], "data:image/png;base64,flash-2");

  // Only the latest flash triggers the restore, so the avatar is sent once.
  assert.equal(icons.filter((data) => data === "data:image/jpeg;base64,avatar").length, 1);
});
