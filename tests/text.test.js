import test from "node:test";
import assert from "node:assert/strict";

import {
  parseKeywordList,
  isoDurationSeconds
} from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/text.js";

test("parseKeywordList: trims, lowercases and skips empty entries", () => {
  assert.deepEqual(parseKeywordList(" Shorts, Trailer ,,  "), ["shorts", "trailer"]);
  assert.deepEqual(parseKeywordList(""), []);
  assert.deepEqual(parseKeywordList(null), []);
});

test("isoDurationSeconds: hours, minutes and seconds", () => {
  assert.equal(isoDurationSeconds("PT1H2M3S"), 3723);
  assert.equal(isoDurationSeconds("PT1H"), 3600);
  assert.equal(isoDurationSeconds("PT5M"), 300);
  assert.equal(isoDurationSeconds("PT30S"), 30);
  assert.equal(isoDurationSeconds("PT0S"), 0);
});

test("isoDurationSeconds: invalid or missing values", () => {
  assert.equal(isoDurationSeconds(""), 0);
  assert.equal(isoDurationSeconds(null), 0);
  assert.equal(isoDurationSeconds("not-a-duration"), 0);
});
