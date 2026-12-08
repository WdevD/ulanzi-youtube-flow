import test from "node:test";
import assert from "node:assert/strict";

import {
  parseHours,
  parseDays
} from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/schedule.js";

function hours(value) {
  return [...parseHours(value)].sort((a, b) => a - b);
}

function days(value) {
  return [...parseDays(value)].sort((a, b) => a - b);
}

test("parseHours: individual hours and duplicates", () => {
  assert.deepEqual(hours("6,7,8"), [6, 7, 8]);
  assert.deepEqual(hours("6, 6, 7"), [6, 7]);
});

test("parseHours: single hour with minutes", () => {
  assert.deepEqual(hours("06:00"), [6]);
  assert.deepEqual(hours("23:00"), [23]);
});

test("parseHours: normal range", () => {
  assert.deepEqual(hours("06:00-10:00"), [6, 7, 8, 9, 10]);
  assert.deepEqual(hours("6-8"), [6, 7, 8]);
});

test("parseHours: overnight range wraps midnight", () => {
  assert.deepEqual(hours("22:00-02:00"), [0, 1, 2, 22, 23]);
  assert.deepEqual(hours("22-02"), [0, 1, 2, 22, 23]);
});

test("parseHours: equal endpoints keep one hour", () => {
  assert.deepEqual(hours("23:00-23:00"), [23]);
});

test("parseHours: invalid values are ignored", () => {
  assert.deepEqual(hours("24,25,-1,abc"), []);
  assert.deepEqual(hours("24:00-02:00"), []);
  assert.deepEqual(hours(""), []);
});

test("parseDays: weekday names and numeric days", () => {
  assert.deepEqual(days("mon,wed"), [1, 3]);
  assert.deepEqual(days("1,3"), [1, 3]);
  assert.deepEqual(days("sunday"), [0]);
});

test("parseDays: normal range", () => {
  assert.deepEqual(days("mon-fri"), [1, 2, 3, 4, 5]);
  assert.deepEqual(days("1-5"), [1, 2, 3, 4, 5]);
});

test("parseDays: range wraps the week", () => {
  assert.deepEqual(days("sat-sun"), [0, 6]);
  assert.deepEqual(days("fri-mon"), [0, 1, 5, 6]);
  assert.deepEqual(days("sun-sat"), [0, 1, 2, 3, 4, 5, 6]);
});

test("parseDays: invalid values are ignored", () => {
  assert.deepEqual(days("7,8,foo"), []);
  assert.deepEqual(days(""), []);
});
