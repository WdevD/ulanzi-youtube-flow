import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeVideoQuality,
  parseQualityTarget,
  pickQualityOption
} from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/quality.js";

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

const MENU_WITH_PREMIUM = [
  { height: 1080, text: "1080p Premium" },
  { height: 1080, text: "1080p" },
  { height: 720, text: "720p" }
];

test("pickQualityOption: Premium target prefers the Premium option", () => {
  assert.deepEqual(pickQualityOption(MENU_WITH_PREMIUM, parseQualityTarget("1080p60")), {
    index: 0,
    fallback: false
  });
});

test("pickQualityOption: Premium target falls back to plain 1080p", () => {
  const menu = [
    { height: 1080, text: "1080p" },
    { height: 720, text: "720p" }
  ];

  assert.deepEqual(pickQualityOption(menu, parseQualityTarget("1080p60")), {
    index: 0,
    fallback: true
  });
});

test("pickQualityOption: Premium target falls back to nearest plain quality", () => {
  const menu = [
    { height: 720, text: "720p" },
    { height: 480, text: "480p" }
  ];

  assert.deepEqual(pickQualityOption(menu, parseQualityTarget("1080p60")), {
    index: 0,
    fallback: true
  });
});

test("pickQualityOption: plain 1080p target avoids the Premium option", () => {
  assert.deepEqual(pickQualityOption(MENU_WITH_PREMIUM, parseQualityTarget("1080")), {
    index: 1,
    fallback: false
  });
});

test("pickQualityOption: standard 1080p60 is not mistaken for Premium", () => {
  const menu = [
    { height: 1080, text: "1080p Premium" },
    { height: 1080, text: "1080p60" },
    { height: 720, text: "720p" }
  ];

  assert.deepEqual(pickQualityOption(menu, parseQualityTarget("1080")), {
    index: 1,
    fallback: false
  });
});

test("pickQualityOption: plain target never upgrades to Premium at the same height", () => {
  const menu = [
    { height: 1080, text: "1080p Premium" },
    { height: 720, text: "720p" }
  ];

  assert.deepEqual(pickQualityOption(menu, parseQualityTarget("1080")), {
    index: 1,
    fallback: false
  });
});

test("pickQualityOption: Premium target accepts standard 1080p60 as fallback", () => {
  const menu = [
    { height: 1080, text: "1080p60" },
    { height: 720, text: "720p" }
  ];

  assert.deepEqual(pickQualityOption(menu, parseQualityTarget("1080p60")), {
    index: 0,
    fallback: true
  });
});

test("pickQualityOption: higher plain target prefers Premium at the closest height", () => {
  const menu = [
    { height: 1080, text: "1080p Premium" },
    { height: 1080, text: "1080p" },
    { height: 720, text: "720p" }
  ];

  assert.deepEqual(pickQualityOption(menu, parseQualityTarget("2160")), {
    index: 0,
    fallback: false
  });
});

test("pickQualityOption: higher plain target prefers Premium over standard 60fps", () => {
  const menu = [
    { height: 1080, text: "1080p60" },
    { height: 1080, text: "1080p Premium" },
    { height: 720, text: "720p" }
  ];

  assert.deepEqual(pickQualityOption(menu, parseQualityTarget("2160")), {
    index: 1,
    fallback: false
  });
});

test("pickQualityOption: higher plain target uses the closest plain height when Premium is lower", () => {
  const menu = [
    { height: 1080, text: "1080p" },
    { height: 720, text: "720p Premium" }
  ];

  assert.deepEqual(pickQualityOption(menu, parseQualityTarget("2160")), {
    index: 0,
    fallback: false
  });
});

test("pickQualityOption: auto and empty menus", () => {
  assert.deepEqual(
    pickQualityOption(
      [
        { height: null, text: "Auto" },
        { height: 1080, text: "1080p" }
      ],
      parseQualityTarget("auto")
    ),
    { index: 0, fallback: false }
  );

  assert.equal(pickQualityOption([], parseQualityTarget("1080p60")), null);
});

test("pickQualityOption: serialized source is self-contained and AppleScript-safe", () => {
  const source = pickQualityOption.toString().replace(/\n\s*/g, " ");

  assert.equal(source.includes('"'), false);
  assert.equal(source.includes("\n"), false);

  const injected = new Function(`return (${source});`)();

  assert.deepEqual(injected(MENU_WITH_PREMIUM, parseQualityTarget("1080p60")), {
    index: 0,
    fallback: false
  });
});
