import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createDbStore } from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/db-store.js";

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "ytflow-db-"));
}

function fakeProcess() {
  const handlers = [];

  return {
    handlers,
    on(event, handler) {
      if (event === "exit") {
        handlers.push(handler);
      }
    }
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("save: debounces a burst into one atomic write", async () => {
  const dir = tempDir();

  try {
    const file = path.join(dir, "db.json");
    let serialized = 0;
    const store = createDbStore({
      file,
      debounceMs: 10,
      process: fakeProcess(),
      serialize: () => {
        serialized += 1;
        return JSON.stringify({ n: serialized });
      }
    });

    store.save();
    store.save();
    store.save();

    assert.equal(serialized, 0);
    assert.equal(store.isDirty(), true);

    await sleep(50);

    assert.equal(serialized, 1);
    assert.equal(store.isDirty(), false);
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).n, 1);
    assert.equal(fs.existsSync(`${file}.tmp`), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("write: writes the serialized snapshot", async () => {
  const dir = tempDir();

  try {
    const file = path.join(dir, "db.json");
    const store = createDbStore({
      file,
      process: fakeProcess(),
      serialize: () => '{"ok":true}'
    });

    await store.write();

    assert.equal(fs.readFileSync(file, "utf8"), '{"ok":true}');
    assert.equal(fs.existsSync(`${file}.tmp`), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("flush: exit handler writes a pending snapshot synchronously", () => {
  const dir = tempDir();

  try {
    const file = path.join(dir, "db.json");
    const proc = fakeProcess();
    const store = createDbStore({
      file,
      debounceMs: 60_000,
      process: proc,
      serialize: () => '{"exit":true}'
    });

    store.save();

    assert.equal(proc.handlers.length, 1);

    proc.handlers[0]();

    assert.equal(fs.readFileSync(file, "utf8"), '{"exit":true}');
    assert.equal(fs.existsSync(`${file}.exit.tmp`), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("write failures are logged and do not throw", async () => {
  const errors = [];
  const store = createDbStore({
    file: path.join("/nonexistent-ytflow", "db.json"),
    process: fakeProcess(),
    log: (message, level) => errors.push({ message, level }),
    serialize: () => "{}"
  });

  await store.write();

  assert.equal(errors.length, 1);
  assert.equal(errors[0].level, "error");
  assert.match(errors[0].message, /db save failed/);
});
