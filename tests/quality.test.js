import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeVideoQuality,
  parseQualityTarget
} from "../plugin/lib/quality.js";

test("normalizeVideoQuality: standard values", () => {
  assert.equal(normalizeVideoQuality("1080"), "1080");
  assert.equal(normalizeVideoQuality("1080p"), "1080");
  assert.equal(normalizeVideoQuality("2160"), "2160");
  assert.equal(normalizeVideoQuality("auto"), "auto");
  assert.equal(normalizeVideoQuality(""), "auto");
  assert.equal(normalizeVideoQuality("999"), "auto");
});

test("normalizeVideoQuality: Premium/60fps aliases", () => {
  assert.equal(normalizeVideoQuality("1080p60"), "1080p60");
  assert.equal(normalizeVideoQuality("1080P60"), "1080p60");
  assert.equal(normalizeVideoQuality("1080p-60"), "1080p60");
  assert.equal(normalizeVideoQuality("1080premium"), "1080p60");
  assert.equal(normalizeVideoQuality("1080-premium"), "1080p60");
});

test("parseQualityTarget: plain and Premium targets", () => {
  assert.deepEqual(parseQualityTarget("1080"), {
    height: 1080,
    marker: null
  });

  assert.deepEqual(parseQualityTarget("1080p60"), {
    height: 1080,
    marker: "premium60"
  });

  assert.deepEqual(parseQualityTarget("auto"), {
    height: 0,
    marker: null
  });
});
