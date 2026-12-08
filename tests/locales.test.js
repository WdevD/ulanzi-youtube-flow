import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { loadGuiLocales } from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/locales.js";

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

function readLocale(lang) {
  return JSON.parse(
    fs.readFileSync(
      new URL(
        `../com.ulanzi.YouTubeFlow.ulanziPlugin/resources/locales/gui.${lang}.json`,
        import.meta.url
      ),
      "utf8"
    )
  );
}

test("bundled GUI locales cover the same semantic keys", () => {
  const en = readLocale("en");

  for (const lang of ["pt_PT", "pt_BR"]) {
    const dict = readLocale(lang);

    for (const key of Object.keys(en)) {
      assert.equal(typeof en[key], "string");
      assert.ok(Object.prototype.hasOwnProperty.call(dict, key), `missing ${lang} key: ${key}`);
      assert.equal(typeof dict[key], "string");
      assert.ok(dict[key].trim().length > 0, `${lang}: ${key}`);
    }
  }
});

test("GUI translation templates keep their placeholders", () => {
  const templates = {
    "Select {name}": ["{name}"],
    "Filter value for {name}": ["{name}"],
    "Bulk value for {name}": ["{name}"],
    "Live preset applied to {count} live(s).": ["{count}"],
    "Hub preset applied to {count} hub(s).": ["{count}"],
    "Preset applied to {count} {noun}.": ["{count}", "{noun}"],
    'Apply "{label}" = "{value}" to {count} {noun}?': ["{label}", "{value}", "{count}", "{noun}"]
  };

  for (const lang of ["pt_PT", "pt_BR"]) {
    const dict = readLocale(lang);

    for (const [key, placeholders] of Object.entries(templates)) {
      assert.ok(dict[key], `${lang}: ${key}`);

      for (const placeholder of placeholders) {
        assert.ok(dict[key].includes(placeholder), `${lang}: ${key} lost ${placeholder}`);
      }
    }
  }
});

test("PI translations auto-detect pt_BR, pt_PT and English fallback", () => {
  const source = fs.readFileSync(
    new URL(
      "../com.ulanzi.YouTubeFlow.ulanziPlugin/property-inspector/youtube/pi-i18n.js",
      import.meta.url
    ),
    "utf8"
  );

  function piFor(language) {
    const window = {};
    const navigator = { language };

    new Function("window", "navigator", source)(window, navigator);

    return window.YTFLOW_PI_T;
  }

  assert.equal(piFor("pt-BR")("openGui"), "Abrir GUI de configuração");
  assert.equal(piFor("pt-BR")("apiKeyMissingSuffix"), " — API key ausente");
  assert.equal(piFor("pt-PT")("apiKeyMissingSuffix"), " — API key em falta");
  assert.equal(piFor("de-DE")("openGui"), "Open configuration GUI");
  assert.equal(piFor("en-US")("advancedOptions"), "Advanced options");
});
