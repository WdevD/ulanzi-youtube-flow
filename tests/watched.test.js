import test from "node:test";
import assert from "node:assert/strict";

import { capWatched } from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/watched.js";

test("capWatched: keeps the newest entries", () => {
  const result = capWatched(["a", "b", "c", "d"], 2);

  assert.deepEqual([...result], ["c", "d"]);
});

test("capWatched: keeps everything below the limit", () => {
  const result = capWatched(["a", "b"], 10);

  assert.deepEqual([...result], ["a", "b"]);
});

test("capWatched: accepts a Set and preserves order", () => {
  const result = capWatched(new Set(["a", "b", "c"]), 2);

  assert.deepEqual([...result], ["b", "c"]);
});

test("capWatched: zero or invalid limits empty the set", () => {
  assert.deepEqual([...capWatched(["a"], 0)], []);
  assert.deepEqual([...capWatched(["a"], -1)], []);
  assert.deepEqual([...capWatched(["a"], "x")], []);
});
