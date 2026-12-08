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

test("bundled GUI locales cover the same semantic keys", () => {
  const en = JSON.parse(
    fs.readFileSync(new URL("../resources/locales/gui.en.json", import.meta.url), "utf8")
  );
  const pt = JSON.parse(
    fs.readFileSync(new URL("../resources/locales/gui.pt_PT.json", import.meta.url), "utf8")
  );

  for (const key of Object.keys(en)) {
    assert.equal(typeof en[key], "string");
    assert.ok(Object.prototype.hasOwnProperty.call(pt, key), `missing pt_PT key: ${key}`);
    assert.equal(typeof pt[key], "string");
    assert.ok(pt[key].trim().length > 0, key);
  }
});

test("GUI translation templates keep their placeholders", () => {
  const pt = JSON.parse(
    fs.readFileSync(new URL("../resources/locales/gui.pt_PT.json", import.meta.url), "utf8")
  );

  const templates = {
    "Select {name}": ["{name}"],
    "Filter value for {name}": ["{name}"],
    "Bulk value for {name}": ["{name}"],
    "Live preset applied to {count} live(s).": ["{count}"],
    "Hub preset applied to {count} hub(s).": ["{count}"],
    "Preset applied to {count} {noun}.": ["{count}", "{noun}"],
    'Apply "{label}" = "{value}" to {count} {noun}?': ["{label}", "{value}", "{count}", "{noun}"]
  };

  for (const [key, placeholders] of Object.entries(templates)) {
    assert.ok(pt[key], key);

    for (const placeholder of placeholders) {
      assert.ok(pt[key].includes(placeholder), `${key} lost ${placeholder}`);
    }
  }
});
