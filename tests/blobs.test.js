import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  blobFile,
  avatarBlobFile,
  liveBlobFile,
  readBlobFile,
  hydrateRecordBlob,
  writeBlobFile
} from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/blobs.js";

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "ytflow-blob-"));
}

test("blobFile: deterministic hash + prefix", () => {
  const dir = tempDir();

  try {
    const a = blobFile(dir, "avatar", "https://example.test/a.jpg");
    const b = blobFile(dir, "avatar", "https://example.test/a.jpg");

    assert.equal(a, b);
    assert.equal(path.dirname(a), dir);
    assert.match(path.basename(a), /^avatar-[a-f0-9]{40}\.b64$/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("avatarBlobFile and liveBlobFile: source keys", () => {
  const dir = tempDir();

  try {
    const avatar = avatarBlobFile(
      { avatarUrl: "https://example.test/avatar.jpg" },
      dir,
      "fallback"
    );

    assert.equal(avatar, blobFile(dir, "avatar", "https://example.test/avatar.jpg"));

    const fallback = avatarBlobFile({ avatarUrl: null }, dir, "fallback");

    assert.equal(fallback, blobFile(dir, "avatar", "fallback"));

    assert.equal(
      liveBlobFile({ videoId: "abcdefghijk", liveUrl: "url" }, dir),
      blobFile(dir, "live", "abcdefghijk")
    );

    assert.equal(
      liveBlobFile({ videoId: null, liveUrl: "url" }, dir),
      blobFile(dir, "live", "url")
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("writeBlobFile/readBlobFile: round-trip and missing file", async () => {
  const dir = tempDir();
  const file = path.join(dir, "x.b64");

  try {
    assert.equal(await writeBlobFile(file, "abc"), true);
    assert.equal(readBlobFile(file), "abc");
    assert.equal(readBlobFile(path.join(dir, "missing.b64")), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("hydrateRecordBlob: migrates embedded base64 or reads stored", () => {
  const dir = tempDir();
  const file = path.join(dir, "x.b64");

  try {
    const embedded = { avatarBase64: "legacy" };
    assert.equal(hydrateRecordBlob(embedded, file, "avatarBase64", "avatarBlobOk"), true);
    assert.equal(embedded.avatarBlobOk, true);
    assert.equal(readBlobFile(file), "legacy");

    const restored = {};
    assert.equal(hydrateRecordBlob(restored, file, "avatarBase64", "avatarBlobOk"), false);
    assert.equal(restored.avatarBase64, "legacy");
    assert.equal(restored.avatarBlobOk, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
