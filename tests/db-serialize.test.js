import test from "node:test";
import assert from "node:assert/strict";

import {
  serializeChannelRecord,
  serializeLiveRecord,
  serializeDb
} from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/db-serialize.js";

const capWatched = (watched, max) => [...watched].slice(0, max);

test("serializeChannelRecord: strips runtime fields", () => {
  const rec = {
    channelId: "@test",
    channelName: "Test",
    timer: { x: 1 },
    inflight: { x: 1 },
    thumbCache: new Map(),
    qualityStatus: { final: "done" },
    watched: new Set(["a", "b", "c"]),
    bindings: new Map([["ctx", { seen: true, type: "channel" }]])
  };

  const out = serializeChannelRecord(rec, {
    capWatched,
    maxWatched: 2
  });

  assert.equal(out.channelId, "@test");
  assert.equal(out.channelName, "Test");
  assert.equal(out.timer, undefined);
  assert.equal(out.inflight, undefined);
  assert.equal(out.thumbCache, undefined);
  assert.equal(out.qualityStatus, undefined);
  assert.deepEqual(out.watched, ["a", "b"]);
  assert.deepEqual(out.consumers, {});
  assert.deepEqual(out.bindings, {
    ctx: { seen: false, type: "channel" }
  });
});

test("serializeChannelRecord: avatar fallback only when blob failed", () => {
  const ok = serializeChannelRecord(
    {
      avatarBase64: "legacy",
      avatarBlobOk: true,
      watched: [],
      bindings: new Map()
    },
    { capWatched, maxWatched: 400 }
  );

  assert.equal(ok.avatarBase64, undefined);

  const failed = serializeChannelRecord(
    {
      avatarBase64: "legacy",
      avatarBlobOk: false,
      watched: [],
      bindings: new Map()
    },
    { capWatched, maxWatched: 400 }
  );

  assert.equal(failed.avatarBase64, "legacy");
});

test("serializeLiveRecord: strips runtime fields and keeps thumb fallback", () => {
  const out = serializeLiveRecord({
    liveUrl: "https://www.youtube.com/watch?v=abcdefghijk",
    timer: { x: 1 },
    inflight: { x: 1 },
    thumbBase64: "thumb",
    thumbBlobOk: false,
    bindings: new Map([["ctx", { seen: true }]])
  });

  assert.equal(out.liveUrl, "https://www.youtube.com/watch?v=abcdefghijk");
  assert.equal(out.timer, undefined);
  assert.equal(out.inflight, undefined);
  assert.equal(out.thumbBase64, "thumb");
  assert.deepEqual(out.consumers, {});
  assert.deepEqual(out.bindings, {
    ctx: { seen: false }
  });
});

test("serializeDb: v2 shape with maps", () => {
  const db = {
    migrated: true,
    hubIcons: { "0_2": "icon" },
    hubs: { "0_2": { hubIdleTitle: "Hub" } },
    channels: new Map([
      [
        "UC1",
        {
          channelId: "@a",
          watched: [],
          bindings: new Map()
        }
      ]
    ]),
    lives: new Map([
      [
        "live1",
        {
          liveUrl: "https://www.youtube.com/watch?v=abcdefghijk",
          bindings: new Map()
        }
      ]
    ])
  };

  const parsed = JSON.parse(serializeDb(db, { capWatched, maxWatched: 400 }));

  assert.equal(parsed.version, 2);
  assert.equal(parsed.migrated, true);
  assert.equal(parsed.hubIcons["0_2"], "icon");
  assert.equal(parsed.hubs["0_2"].hubIdleTitle, "Hub");
  assert.equal(parsed.channels.UC1.channelId, "@a");
  assert.equal(parsed.lives.live1.liveUrl, "https://www.youtube.com/watch?v=abcdefghijk");
});
