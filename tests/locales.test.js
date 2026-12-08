import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { loadGuiLocales } from "../plugin/lib/locales.js";

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "ytflow-locales-"));
}

test("loadGuiLocales: reads each requested language", () => {
  const dir = tempDir();

  try {
    const localesDir = path.join(dir, "resources", "locales");
    fs.mkdirSync(localesDir, { recursive: true });
    fs.writeFileSync(
      path.join(localesDir, "gui.en.json"),
      JSON.stringify({ tabChannels: "Channels" })
    );
    fs.writeFileSync(
      path.join(localesDir, "gui.pt_PT.json"),
      JSON.stringify({ tabChannels: "Canais" })
    );

    const locales = loadGuiLocales(dir, ["en", "pt_PT"]);

    assert.equal(locales.en.tabChannels, "Channels");
    assert.equal(locales.pt_PT.tabChannels, "Canais");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("loadGuiLocales: missing or invalid files are skipped", () => {
  const dir = tempDir();

  try {
    const localesDir = path.join(dir, "resources", "locales");
    fs.mkdirSync(localesDir, { recursive: true });
    fs.writeFileSync(path.join(localesDir, "gui.pt_PT.json"), "{ not json");

    const locales = loadGuiLocales(dir, ["en", "pt_PT", "pt_BR"]);

    assert.deepEqual(locales, {});
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("bundled GUI locales share the same keys", () => {
  const en = JSON.parse(
    fs.readFileSync(
      new URL("../resources/locales/gui.en.json", import.meta.url),
      "utf8"
    )
  );
  const pt = JSON.parse(
    fs.readFileSync(
      new URL("../resources/locales/gui.pt_PT.json", import.meta.url),
      "utf8"
    )
  );

  assert.deepEqual(
    Object.keys(en).sort(),
    Object.keys(pt).sort()
  );

  for (const key of Object.keys(en)) {
    assert.equal(typeof en[key], "string");
    assert.equal(typeof pt[key], "string");
    assert.ok(pt[key].trim().length > 0, key);
  }
});
