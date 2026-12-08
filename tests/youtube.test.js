import test from "node:test";
import assert from "node:assert/strict";

import {
  buildYoutubeUrl,
  mapPlaylistItem
} from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/youtube.js";

test("buildYoutubeUrl: endpoint, params and key", () => {
  const url = buildYoutubeUrl(
    "playlistItems",
    {
      part: "snippet",
      playlistId: "PL123"
    },
    "AIza-test"
  );

  assert.equal(url.origin, "https://www.googleapis.com");
  assert.equal(url.pathname, "/youtube/v3/playlistItems");
  assert.equal(url.searchParams.get("part"), "snippet");
  assert.equal(url.searchParams.get("playlistId"), "PL123");
  assert.equal(url.searchParams.get("key"), "AIza-test");
});

test("mapPlaylistItem: picks the best thumbnail", () => {
  const video = mapPlaylistItem({
    snippet: {
      title: "Video",
      description: "Description",
      publishedAt: "2026-01-02T03:04:05Z",
      resourceId: { videoId: "abcdefghijk" },
      thumbnails: {
        default: { url: "default.jpg" },
        medium: { url: "medium.jpg" },
        high: { url: "high.jpg" },
        maxres: { url: "maxres.jpg" }
      }
    }
  });

  assert.deepEqual(video, {
    id: "abcdefghijk",
    title: "Video",
    description: "Description",
    thumbnail: "maxres.jpg",
    publishedAt: "2026-01-02T03:04:05Z",
    url: "https://www.youtube.com/watch?v=abcdefghijk"
  });
});

test("mapPlaylistItem: falls back through thumbnails", () => {
  const video = mapPlaylistItem({
    snippet: {
      title: "Video",
      resourceId: { videoId: "abcdefghijk" },
      thumbnails: {
        medium: { url: "medium.jpg" }
      }
    }
  });

  assert.equal(video.thumbnail, "medium.jpg");
  assert.equal(video.description, "");
});

test("mapPlaylistItem: rejects incomplete items", () => {
  assert.equal(
    mapPlaylistItem({
      snippet: {
        title: "No video",
        thumbnails: { default: { url: "x.jpg" } }
      }
    }),
    null
  );

  assert.equal(
    mapPlaylistItem({
      snippet: {
        title: "No thumbnail",
        resourceId: { videoId: "abcdefghijk" },
        thumbnails: {}
      }
    }),
    null
  );
});
