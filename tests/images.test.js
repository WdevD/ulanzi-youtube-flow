import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  clearThumbCache,
  createImagePipeline
} from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/images.js";

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "ytflow-images-"));
}

test("thumbBase64: caches a successful thumbnail", async () => {
  clearThumbCache();
  const calls = [];
  const pipeline = createImagePipeline({
    blobsDir: tempDir(),
    download: async (url) => {
      calls.push(url);
      return "thumb-data";
    }
  });
  const rec = {};
  const video = {
    id: "abcdefghijk",
    thumbnail: "https://example.test/thumb.jpg"
  };

  assert.equal(await pipeline.thumbBase64(rec, video), "thumb-data");
  assert.equal(await pipeline.thumbBase64(rec, video), "thumb-data");
  assert.deepEqual(calls, ["https://example.test/thumb.jpg"]);
});

test("thumbBase64: falls back to YouTube defaults", async () => {
  clearThumbCache();
  const calls = [];
  const pipeline = createImagePipeline({
    blobsDir: tempDir(),
    download: async (url) => {
      calls.push(url);

      if (calls.length === 1) {
        throw new Error("404");
      }

      return "fallback";
    }
  });

  const rec = {};

  assert.equal(
    await pipeline.thumbBase64(rec, {
      id: "abcdefghijk",
      thumbnail: "https://example.test/missing.jpg"
    }),
    "fallback"
  );
  assert.equal(calls.length, 2);
  assert.match(calls[1], /hqdefault\.jpg$/);
});

test("thumbBase64: marks the render error when all fail", async () => {
  clearThumbCache();
  const pipeline = createImagePipeline({
    blobsDir: tempDir(),
    download: async () => {
      throw new Error("offline");
    }
  });
  const rec = {};

  await assert.rejects(
    pipeline.thumbBase64(rec, {
      id: "abcdefghijk",
      thumbnail: "https://example.test/x.jpg"
    }),
    /offline/
  );
  assert.match(rec.lastRenderError, /thumb download: offline/);
});

test("avatarBase64: writes the blob and remembers it", async () => {
  const dir = tempDir();

  try {
    const pipeline = createImagePipeline({
      blobsDir: dir,
      recordKey: () => "key",
      retryDelayMs: 0,
      download: async () => "avatar-data"
    });
    const rec = {
      avatarUrl: "https://example.test/avatar.jpg"
    };

    assert.equal(await pipeline.avatarBase64(rec), "avatar-data");
    assert.equal(rec.avatarBase64, "avatar-data");
    assert.equal(rec.avatarBlobOk, true);

    const files = fs.readdirSync(dir);

    assert.equal(files.length, 1);
    assert.equal(fs.readFileSync(path.join(dir, files[0]), "utf8"), "avatar-data");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("avatarBase64: returns an existing avatar without downloading", async () => {
  const pipeline = createImagePipeline({
    blobsDir: tempDir(),
    download: async () => {
      throw new Error("should not download");
    }
  });

  assert.equal(
    await pipeline.avatarBase64({
      avatarBase64: "old-avatar",
      avatarUrl: "https://example.test/avatar.jpg"
    }),
    "old-avatar"
  );
});

test("avatarBase64: failure returns null and logs", async () => {
  const errors = [];
  const pipeline = createImagePipeline({
    blobsDir: tempDir(),
    retryDelayMs: 0,
    log: (message, level) => errors.push({ message, level }),
    download: async () => {
      throw new Error("offline");
    }
  });
  const rec = {
    avatarUrl: "https://example.test/avatar.jpg"
  };

  assert.equal(await pipeline.avatarBase64(rec), null);
  assert.match(rec.lastRenderError, /avatar download: offline/);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].level, "error");
});

test("avatarBase64: no URL returns null", async () => {
  const pipeline = createImagePipeline({
    blobsDir: tempDir()
  });

  assert.equal(await pipeline.avatarBase64({}), null);
});
