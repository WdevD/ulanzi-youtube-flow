import test from "node:test";
import assert from "node:assert/strict";

import {
  autoIntervalMinutes,
  deriveWindows,
  median
} from "../plugin/lib/learning.js";

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

function at(year, month, day, hour, minute) {
  return new Date(year, month, day, hour, minute).getTime();
}

test("median: odd, even and empty", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([]), null);
});

test("autoIntervalMinutes: clamps tight and sparse channels", () => {
  const hourly = [0, HOUR, 2 * HOUR];
  const tenHourly = [0, 10 * HOUR, 20 * HOUR];
  const verySparse = [0, 100 * HOUR, 200 * HOUR];

  assert.equal(autoIntervalMinutes(hourly), 30);
  assert.equal(autoIntervalMinutes(tenHourly), 75);
  assert.equal(autoIntervalMinutes(verySparse), 720);
  assert.equal(autoIntervalMinutes([0]), null);
});

test("deriveWindows: daily band becomes one every-day window", () => {
  const times = [];

  for (let day = 5; day <= 8; day += 1) {
    times.push(at(2026, 0, day, 19, 0));
    times.push(at(2026, 0, day, 19, 5));
    times.push(at(2026, 0, day, 19, 10));
  }

  const result = deriveWindows(times, {
    now: at(2026, 0, 9, 12, 0)
  });

  assert.equal(result.learnedWindows.length, 1);
  assert.equal(result.learnedWindows[0].day, -1);
  assert.equal(result.learnedWindows[0].startMin, 1143);
  assert.equal(result.learnedWindows[0].endMin, 1210);
});

test("deriveWindows: a weekly channel gets a weekday window", () => {
  const times = [];

  for (let week = 0; week < 12; week += 1) {
    times.push(at(2026, 0, 5 + week * 7, 10, 0));
  }

  const result = deriveWindows(times, {
    now: at(2026, 3, 1, 12, 0)
  });

  assert.equal(result.learnedWindows.length, 1);
  assert.equal(result.learnedWindows[0].day, 1);
  assert.equal(result.learnedWindows[0].startMin, 603);
  assert.equal(result.learnedWindows[0].endMin, 660);
});

test("deriveWindows: sparse channels get a next-publish prediction", () => {
  const times = [
    at(2026, 0, 1, 10, 0),
    at(2026, 0, 21, 10, 0),
    at(2026, 1, 10, 10, 0),
    at(2026, 2, 2, 10, 0)
  ];

  const result = deriveWindows(times, {
    now: at(2026, 2, 3, 10, 0)
  });

  assert.deepEqual(result.learnedWindows, []);
  assert.equal(
    result.nextPredictedAt,
    times[times.length - 1] + 20 * DAY
  );
});

test("deriveWindows: too little history or disabled learning", () => {
  const times = [
    at(2026, 0, 1, 10, 0),
    at(2026, 0, 2, 10, 0)
  ];

  const tooLittle = deriveWindows(times, {
    now: at(2026, 0, 3, 10, 0)
  });

  assert.deepEqual(tooLittle.learnedWindows, []);

  const disabled = deriveWindows(
    times.concat(at(2026, 0, 3, 10, 0)),
    {
      dynamicWindows: false,
      now: at(2026, 0, 4, 10, 0)
    }
  );

  assert.deepEqual(disabled.learnedWindows, []);
});
