import test from "node:test";
import assert from "node:assert/strict";

import { filterVideos } from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/video-filter.js";

const video = (id, title, description = "") => ({
  id,
  title,
  description
});

test("filterVideos: drops Shorts only when ignoreShorts is on", () => {
  const videos = [video("long"), video("short")];

  assert.deepEqual(
    filterVideos(videos, {
      ignoreShorts: true,
      shorts: new Set(["short"]),
      upcoming: new Set()
    }).map((v) => v.id),
    ["long"]
  );

  assert.deepEqual(
    filterVideos(videos, {
      ignoreShorts: false,
      shorts: new Set(["short"]),
      upcoming: new Set()
    }).map((v) => v.id),
    ["long", "short"]
  );
});

test("filterVideos: drops upcoming premieres", () => {
  const videos = [video("ready"), video("premiere")];

  assert.deepEqual(
    filterVideos(videos, {
      ignoreShorts: true,
      shorts: new Set(),
      upcoming: new Set(["premiere"])
    }).map((v) => v.id),
    ["ready"]
  );
});

test("filterVideos: keyword exclusion matches title and description", () => {
  const videos = [
    video("a", "ERP live", ""),
    video("b", "Podcast", "a talk about SAP"),
    video("c", "Cooking", "unrelated")
  ];

  assert.deepEqual(
    filterVideos(videos, {
      ignoreShorts: true,
      shorts: new Set(),
      upcoming: new Set(),
      keywords: ["erp", "sap"]
    }).map((v) => v.id),
    ["c"]
  );
});

test("filterVideos: no ignored ids or keywords keeps everything", () => {
  const videos = [video("a", "One"), video("b", "Two")];

  assert.deepEqual(
    filterVideos(videos, {
      ignoreShorts: true,
      shorts: new Set(),
      upcoming: new Set(),
      keywords: []
    }).map((v) => v.id),
    ["a", "b"]
  );
});
