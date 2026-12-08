import test from "node:test";
import assert from "node:assert/strict";

import {
  isNewestHubMode,
  sortHubRecords,
  pickHubVideoFromRecords,
  buildHubNavList,
  hubNavFooterText
} from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/hub-nav.js";

const unwatchedList = (rec) =>
  (rec.videos || []).filter((video) => !(rec.watched || []).includes(video.id));

const video = (id, publishedAt) => ({
  id,
  title: id,
  publishedAt
});

const record = (id, options = {}) => ({
  channelId: id,
  channelUC: options.channelUC || null,
  unwatchedCount: options.unwatchedCount || 0,
  videos: options.videos || [],
  watched: options.watched || [],
  livePriorityOpen: options.livePriorityOpen || false,
  isLive: options.isLive || false,
  liveVideo: options.liveVideo || null
});

test("isNewestHubMode", () => {
  assert.equal(isNewestHubMode("newest-all"), true);
  assert.equal(isNewestHubMode("newest-priority"), true);
  assert.equal(isNewestHubMode("oldest-all"), false);
  assert.equal(isNewestHubMode("oldest-priority"), false);
});

test("sortHubRecords: unwatched count or priority order", () => {
  const a = record("a", { unwatchedCount: 1 });
  const b = record("b", { unwatchedCount: 5 });

  assert.deepEqual(
    sortHubRecords([a, b], { priority: false }).map((r) => r.channelId),
    ["b", "a"]
  );

  assert.deepEqual(
    sortHubRecords([a, b], {
      priority: true,
      order: ["b", "a"],
      normalize: (value) => value
    }).map((r) => r.channelId),
    ["b", "a"]
  );
});

test("pickHubVideoFromRecords: live wins", () => {
  const live = record("live", {
    livePriorityOpen: true,
    isLive: true,
    liveVideo: video("L", "2026-01-01T00:00:00Z")
  });

  const normal = record("normal", {
    videos: [video("N", "2026-01-02T00:00:00Z")]
  });

  assert.deepEqual(
    pickHubVideoFromRecords([normal, live], {
      newest: true,
      priority: false,
      unwatchedList
    }),
    { rec: live, video: live.liveVideo }
  );
});

test("pickHubVideoFromRecords: oldest/newest across channels", () => {
  const a = record("a", {
    videos: [video("a-new", "2026-01-03T00:00:00Z"), video("a-old", "2026-01-01T00:00:00Z")]
  });

  const b = record("b", {
    videos: [video("b-mid", "2026-01-02T00:00:00Z")]
  });

  assert.equal(
    pickHubVideoFromRecords([a, b], {
      newest: false,
      priority: false,
      unwatchedList
    }).video.id,
    "a-old"
  );

  assert.equal(
    pickHubVideoFromRecords([a, b], {
      newest: true,
      priority: false,
      unwatchedList
    }).video.id,
    "a-new"
  );
});

test("pickHubVideoFromRecords: priority walks channels in order", () => {
  const a = record("a", {
    videos: [video("a1", "2026-01-01T00:00:00Z")]
  });

  const b = record("b", {
    videos: [video("b1", "2026-01-02T00:00:00Z")]
  });

  assert.equal(
    pickHubVideoFromRecords([a, b], {
      newest: true,
      priority: true,
      unwatchedList
    }).video.id,
    "a1"
  );
});

test("buildHubNavList: live, unwatched, then watched fallback", () => {
  const live = record("live", {
    livePriorityOpen: true,
    isLive: true,
    liveVideo: video("L", "2026-01-04T00:00:00Z")
  });

  const a = record("a", {
    videos: [
      video("a-new", "2026-01-03T00:00:00Z"),
      video("a-old", "2026-01-01T00:00:00Z"),
      video("a-watched", "2026-01-02T00:00:00Z")
    ],
    watched: ["a-watched"]
  });

  const result = buildHubNavList([a, live], {
    newest: false,
    priority: false,
    unwatchedList
  });

  assert.equal(result.liveCount, 1);
  assert.equal(result.starredCount, 2);
  assert.deepEqual(
    result.entries.map((entry) => entry.video.id),
    ["L", "a-old", "a-new", "a-watched"]
  );
});

test("hubNavFooterText: live, starred and rest", () => {
  const counts = {
    liveCount: 1,
    starred: 2,
    total: 5
  };

  assert.equal(hubNavFooterText(0, counts), "LIVE 1/1");
  assert.equal(hubNavFooterText(1, counts), "*1 of 2");
  assert.equal(hubNavFooterText(3, counts), "1 of 2");
});
