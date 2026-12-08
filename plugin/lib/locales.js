/*
 * Load the configuration-GUI locale dictionaries from
 * resources/locales/gui.<lang>.json.
 *
 * English is the source language; other languages are external
 * dictionaries keyed by the same stable keys.
 */

import fs from "node:fs";
import path from "node:path";

export function loadGuiLocales(rootDir, langs) {
  const out = {};

  for (const lang of langs || []) {
    const file = path.join(rootDir, "resources", "locales", `gui.${lang}.json`);

    try {
      out[lang] = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (_) {}
  }

  return out;
}
