import test from "node:test";
import assert from "node:assert/strict";

import {
  statusText,
  pickDisplayVideo,
  navFooterText,
  staleDataPrefix
} from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/render-text.js";

const unwatchedList = (rec) => rec.videos.filter((video) => !rec.watched.includes(video.id));

const video = (id) => ({ id, title: id });

test("statusText: live, count, idle title", () => {
  assert.equal(statusText({ isLive: true }), "LIVE");
  assert.equal(statusText({ showCount: false }), "");
  assert.equal(statusText({ showCount: true, unwatchedCount: 3 }), "3 New");
  assert.equal(
    statusText({
      showCount: true,
      unwatchedCount: 0,
      idleTitle: "Idle"
    }),
    "Idle"
  );
});

test("pickDisplayVideo: live, avatar, unwatched and latest", () => {
  const live = { id: "live" };
  const rec = {
    videos: [video("new"), video("old"), video("watched")],
    watched: ["watched"],
    livePriorityImage: true,
    isLive: true,
    liveVideo: live,
    displayMode: "unwatched"
  };

  assert.equal(pickDisplayVideo(rec, unwatchedList), live);
  assert.equal(rec.unwatchedCount, 2);

  rec.isLive = false;
  assert.equal(pickDisplayVideo(rec, unwatchedList).id, "old");

  rec.displayMode = "avatar";
  assert.equal(pickDisplayVideo(rec, unwatchedList), null);

  rec.displayMode = "latest";
  assert.equal(pickDisplayVideo(rec, unwatchedList).id, "new");
});

test("navFooterText: new-only, starred and rest", () => {
  const rec = {
    videos: [video("a"), video("b"), video("c")],
    watched: ["c"],
    navMode: "new-then-latest"
  };

  assert.equal(navFooterText(rec, 0, unwatchedList), "*1 of 2");
  assert.equal(navFooterText(rec, 2, unwatchedList), "1 of 1");

  rec.navMode = "new-only";
  assert.equal(navFooterText(rec, 1, unwatchedList), "2 of 2");
});

test("staleDataPrefix: no fetch, fresh and stale", () => {
  const now = 10_000_000;

  assert.equal(staleDataPrefix({ lastFetch: 0 }, { now, minInterval: 1, defaultInterval: 60 }), "");

  assert.equal(
    staleDataPrefix(
      {
        lastFetch: now - 60_000,
        refreshMinutes: 60
      },
      { now, minInterval: 1, defaultInterval: 60 }
    ),
    ""
  );

  assert.equal(
    staleDataPrefix(
      {
        lastFetch: now - 121 * 60_000,
        refreshMinutes: 60
      },
      { now, minInterval: 1, defaultInterval: 60 }
    ),
    "! "
  );
});
