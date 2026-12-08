import fs from "node:fs";
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { spawn, execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  parseHours,
  parseDays
} from "./lib/schedule.js";

import {
  normalizeChannelInput,
  channelBaseUrl
} from "./lib/channels.js";

import {
  parseKeywordList,
  isoDurationSeconds
} from "./lib/text.js";

import { capWatched } from "./lib/watched.js";

import {
  autoIntervalMinutes,
  deriveWindows
} from "./lib/learning.js";

import {
  PLATFORM,
  IS_MAC,
  IS_WINDOWS,
  CAPABILITIES,
  unsupportedAutomation
} from "./lib/platform.js";

import {
  normalizeVideoQuality,
  parseQualityTarget,
  pickQualityOption
} from "./lib/quality.js";

/*
 * Redact secret fields before logging raw
 * Studio messages. API keys must never end
 * up in the Studio log file.
 */
function redactSecrets(value) {
  if (Array.isArray(value)) {
    return value.map(redactSecrets);
  }

  if (value && typeof value === "object") {
    const out = {};

    for (const [key, val] of Object.entries(value)) {
      out[key] = /api[-_]?key/i.test(key)
        ? val
          ? "***"
          : val
        : redactSecrets(val);
    }

    return out;
  }

  return value;
}

/*
 * LOG — standard Ulanzi Studio behavior:
 * only $UD.logMessage (written when debug
 * mode is enabled):
 *   open -a "Ulanzi Studio" --args --log
 */
function log(msg, level = "info") {
  console.log(`[YouTube Flow] ${msg}`);

  try {
    $UD.logMessage(msg, level);
  } catch (_) {}
}

console.log(
  `[YouTube Flow] module loaded | Node ${process.version} | cwd: ${process.cwd()}`
);

process.on("uncaughtException", (err) => {
  log(
    `UNCAUGHT EXCEPTION: ${err.stack || err.message}`,
    "error"
  );
});

process.on("unhandledRejection", (reason) => {
  log(
    `UNHANDLED REJECTION: ${
      (reason && reason.stack) || reason
    }`,
    "error"
  );
});

import UlanziApi from "../libs/plugin-common-node/index.js";

const $UD = new UlanziApi();

const PLUGIN_UUID =
  "com.ulanzi.ulanzistudio.YouTubeFlow";

const DEFAULT_INTERVAL_MIN = 60;
const MIN_INTERVAL_MIN = 1;
const MAX_WATCHED = 400;

const DAY_MS = 24 * 60 * 60 * 1000;

/*
 * WARNING: without this connect the main
 * service never opens the websocket with
 * Ulanzi Studio.
 */
$UD.connect(PLUGIN_UUID);

log("step 0/6: connect requested");

/* ------------------------------------------------------------------ */
/* Plugin folders                                                      */
/* ------------------------------------------------------------------ */

const PLUGIN_DIR = path.dirname(
  fileURLToPath(import.meta.url)
);
const ROOT_DIR = path.dirname(PLUGIN_DIR);
const CACHE_DIR = path.join(ROOT_DIR, "cache");
const GLOBAL_FILE = path.join(ROOT_DIR, "global.json");
const DB_FILE = path.join(ROOT_DIR, "db.json");
const BLOBS_DIR = path.join(ROOT_DIR, "blobs");

fs.mkdirSync(BLOBS_DIR, { recursive: true });
const DEFAULTS_FILE = path.join(
  ROOT_DIR,
  "defaults.json"
);

/*
 * User-defined defaults for NEW channels.
 * Stored as named presets; the active one
 * seeds new channel/live records. The old
 * flat defaults.json is migrated in memory.
 */
let channelDefaults = {};
let defaultPresets = {};
let defaultsActive = "Default";

let liveDefaults = {};
let livePresets = {};
let liveDefaultsActive = "Live default";

let hubPresetDefaults = {};
let hubPresets = {};
let hubPresetsActive = "Hub default";

function defaultLiveConfig() {
  return {
    idleTitle: "",
    thumbMinutes: 60,
    videoQuality: "1080",
    autoFullscreen: false,
    browser: "system"
  };
}

function defaultHubConfig() {
  return {
    hubPress: "oldest-all",
    hubIdleImage: "video",
    hubIdleTitle: "",
    hubKnobPress: "screen",
    hubButtonImage: "list",
    idleSeconds: 30,
    defVideoCount: 10,
    defWatchedDays: 7,
    defRefreshMinutes: 60,
    defIgnoreShorts: true,
    defCheckLive: true
  };
}

function presetName(value) {
  const name = String(value || "")
    .trim()
    .slice(0, 64);

  if (
    ["__proto__", "prototype", "constructor"].includes(
      name
    )
  ) {
    return "";
  }

  return name;
}

function presetKind(value) {
  return value === "live"
    ? "live"
    : value === "hub"
      ? "hub"
      : "channel";
}

function presetMap(kind) {
  if (kind === "live") {
    return livePresets;
  }

  if (kind === "hub") {
    return hubPresets;
  }

  return defaultPresets;
}

function presetActive(kind) {
  if (kind === "live") {
    return liveDefaultsActive;
  }

  if (kind === "hub") {
    return hubPresetsActive;
  }

  return defaultsActive;
}

function setPresetActive(kind, name) {
  if (kind === "live") {
    liveDefaultsActive = name;
    liveDefaults = livePresets[name] || {};
    return;
  }

  if (kind === "hub") {
    hubPresetsActive = name;
    hubPresetDefaults = hubPresets[name] || {};
    return;
  }

  defaultsActive = name;
  channelDefaults = defaultPresets[name] || {};
}

function presetBase(kind) {
  if (kind === "live") {
    return defaultLiveConfig();
  }

  if (kind === "hub") {
    return defaultHubConfig();
  }

  return defaultChannelConfig();
}

function presetFieldList(kind) {
  if (kind === "live") {
    return LIVE_PRESET_FIELDS;
  }

  if (kind === "hub") {
    return HUB_PRESET_FIELDS;
  }

  return CHANNEL_CONFIG_FIELDS;
}

function hasPreset(name, kind = "channel") {
  return Object.prototype.hasOwnProperty.call(
    presetMap(kind),
    name
  );
}

function loadDefaultsFile() {
  let raw = {};

  try {
    raw = JSON.parse(
      fs.readFileSync(DEFAULTS_FILE, "utf8")
    );
  } catch (_) {}

  if (
    raw &&
    raw.presets &&
    typeof raw.presets === "object" &&
    !Array.isArray(raw.presets)
  ) {
    defaultPresets = Object.assign(
      Object.create(null),
      raw.presets
    );
    defaultsActive =
      presetName(raw.active) ||
      Object.keys(defaultPresets)[0] ||
      "Default";
  } else {
    defaultPresets = {
      Default: raw || {}
    };
    defaultsActive = "Default";
  }

  for (const name of Object.keys(defaultPresets)) {
    if (
      !defaultPresets[name] ||
      typeof defaultPresets[name] !== "object"
    ) {
      defaultPresets[name] = {};
    }
  }

  if (!Object.keys(defaultPresets).length) {
    defaultPresets.Default = {};
  }

  if (!defaultPresets[defaultsActive]) {
    defaultsActive = Object.keys(defaultPresets)[0];
  }

  channelDefaults =
    defaultPresets[defaultsActive] || {};

  if (
    raw &&
    raw.livePresets &&
    typeof raw.livePresets === "object" &&
    !Array.isArray(raw.livePresets)
  ) {
    livePresets = Object.assign(
      Object.create(null),
      raw.livePresets
    );
    liveDefaultsActive =
      presetName(raw.activeLive) ||
      Object.keys(livePresets)[0] ||
      "Live default";
  } else {
    const seed = defaultLiveConfig();

    for (const field of [
      "idleTitle",
      "videoQuality",
      "autoFullscreen",
      "browser"
    ]) {
      if (channelDefaults[field] !== undefined) {
        seed[field] = channelDefaults[field];
      }
    }

    livePresets = {
      "Live default": seed
    };
    liveDefaultsActive = "Live default";
  }

  for (const name of Object.keys(livePresets)) {
    if (
      !livePresets[name] ||
      typeof livePresets[name] !== "object"
    ) {
      livePresets[name] = {};
    }
  }

  if (!Object.keys(livePresets).length) {
    livePresets["Live default"] = {};
  }

  if (!livePresets[liveDefaultsActive]) {
    liveDefaultsActive =
      Object.keys(livePresets)[0];
  }

  liveDefaults =
    livePresets[liveDefaultsActive] || {};

  if (
    raw &&
    raw.hubPresets &&
    typeof raw.hubPresets === "object" &&
    !Array.isArray(raw.hubPresets)
  ) {
    hubPresets = Object.assign(
      Object.create(null),
      raw.hubPresets
    );
    hubPresetsActive =
      presetName(raw.activeHub) ||
      Object.keys(hubPresets)[0] ||
      "Hub default";
  } else {
    hubPresets = {
      "Hub default": defaultHubConfig()
    };
    hubPresetsActive = "Hub default";
  }

  for (const name of Object.keys(hubPresets)) {
    if (
      !hubPresets[name] ||
      typeof hubPresets[name] !== "object"
    ) {
      hubPresets[name] = {};
    }
  }

  if (!Object.keys(hubPresets).length) {
    hubPresets["Hub default"] = {};
  }

  if (!hubPresets[hubPresetsActive]) {
    hubPresetsActive = Object.keys(hubPresets)[0];
  }

  hubPresetDefaults =
    hubPresets[hubPresetsActive] || {};
}

function saveDefaultsFile() {
  try {
    fs.writeFileSync(
      DEFAULTS_FILE,
      JSON.stringify(
        {
          version: 4,
          active: defaultsActive,
          presets: defaultPresets,
          activeLive: liveDefaultsActive,
          livePresets,
          activeHub: hubPresetsActive,
          hubPresets
        },
        null,
        2
      )
    );
  } catch (error) {
    log(
      `defaults save failed: ${error.message}`,
      "error"
    );
  }
}

loadDefaultsFile();

log("step 1/6: paths resolved");

/*
 * Boot identity: every log session
 * self-identifies with the manifest
 * version, the SHA-256 of the RUNNING
 * app.js and the absolute plugin dir —
 * when a log arrives we know EXACTLY
 * which file produced it and from where.
 * The .ulanziPlugin package keeps
 * manifest.json at the PACKAGE ROOT
 * (ROOT_DIR) and the code inside the
 * plugin/ subdirectory (PLUGIN_DIR) —
 * try the root first.
 */
let appVersion = "?";
let appBuild = "?";

try {
  let manifestRaw = null;

  for (const dir of [ROOT_DIR, PLUGIN_DIR]) {
    try {
      manifestRaw = fs.readFileSync(
        path.join(dir, "manifest.json"),
        "utf8"
      );
      break;
    } catch (_) {}
  }

  const manifestVersion = manifestRaw
    ? JSON.parse(manifestRaw).Version
    : "?";

  appVersion = manifestVersion;

  const selfHash = crypto
    .createHash("sha256")
    .update(
      fs.readFileSync(
        fileURLToPath(import.meta.url)
      )
    )
    .digest("hex")
    .slice(0, 16);

  appBuild = selfHash;

  log(
    `YouTube Flow v${manifestVersion} | build ${selfHash} | dir ${PLUGIN_DIR}`
  );
} catch (error) {
  log(
    `boot identity failed: ${error.message}`,
    "error"
  );
}

log(
  `platform ${PLATFORM}/${process.arch} | ` +
  `speed=${CAPABILITIES.speedControl ? "on" : "off"} ` +
  `fullscreen=${CAPABILITIES.fullscreen ? "on" : "off"} ` +
  `dom=${CAPABILITIES.domAutomation ? "on" : "off"}`
);

fs.mkdirSync(CACHE_DIR, { recursive: true });

/* ------------------------------------------------------------------ */
/* Global settings (apiKey / browser / windows)                        */
/* ------------------------------------------------------------------ */

const globalSettings = {
  apiKey: "",
  browser: "system",
  safariWindow: "active",
  hours: "",
  days: "",
  avatarDays: "7", // avatar/metadata re-fetch interval, in days
  videoCount: "10", // default number of videos
  watchedDays: "7", // default unwatched window in days
  liveOffline: "Offline" // footer word for fixed lives that are down
};

function loadGlobal() {
  try {
    const raw = fs.readFileSync(
      GLOBAL_FILE,
      "utf8"
    );
    Object.assign(
      globalSettings,
      JSON.parse(raw)
    );
  } catch (_) {}
}

function saveGlobal() {
  try {
    fs.writeFileSync(
      GLOBAL_FILE,
      JSON.stringify(globalSettings, null, 2)
    );
  } catch (error) {
    log(
      `failed to save global.json: ${error.message}`,
      "error"
    );
  }
}

loadGlobal();
log("step 2/6: global.json loaded");

function extractGlobals(param, allowEmpty = false) {
  if (!param || typeof param !== "object") {
    return false;
  }

  let changed = false;

  for (const [key, field] of [
    ["globalApiKey", "apiKey"],
    ["globalBrowser", "browser"],
    ["globalSafariWindow", "safariWindow"],
    ["globalHours", "hours"],
    ["globalDays", "days"],
    ["globalAvatarDays", "avatarDays"],
    ["globalVideoCount", "videoCount"],
    ["globalWatchedDays", "watchedDays"],
    ["globalLiveOffline", "liveOffline"]
  ]) {
    if (param[key] !== undefined) {
      const value = String(
        param[key] ||
          (field === "browser" ? "system" : "")
      ).trim();

      /*
       * A blank API key NEVER clears the
       * stored one: the GUI/PI now show a
       * masked placeholder, so an empty field
       * means "keep the current key".
       */
      if (field === "apiKey" && !value) {
        continue;
      }

      if (field === "safariWindow") {
        globalSettings[field] = [
          "active",
          "last",
          "new"
        ].includes(value)
          ? value
          : "active";

        changed = true;
        continue;
      }

      if (allowEmpty || value) {
        globalSettings[field] = value;
        changed = true;
      }
    }
  }

  if (changed) {
    saveGlobal();
    log("global settings saved");
  }

  return changed;
}

/* ------------------------------------------------------------------ */
/* Channel identifiers                                                 */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* THE DATABASE — one record per channel                               */
/* ------------------------------------------------------------------ */
/*
 * ChannelRecord holds EVERYTHING about a
 * channel: complete config (the single set
 * used plugin-wide) + fetched data + the
 * watched registry. Actions and hubs are
 * views/consumers; ownership:
 *   managedBy "action" | "hub" | "idle"
 * (action wins while present; "idle" keeps
 * the data hibernating until re-added).
 */
const db = {
  channels: new Map(),
  lives: new Map(), // fixed 24/7 live URLs (no catalog)
  hubIcons: {}, // hub position key -> data URL
  hubs: {}, // hub position key -> settings snapshot (web GUI)
  migrated: false
};

/* ------------------------------------------------------------------ */
/* Fixed lives — 24/7 streams with a permanent watch?v= URL            */
/* ------------------------------------------------------------------ */
/*
 * A live record is deliberately minimal:
 * no catalog, no watched set, no publish
 * learning. The cycle is: fetch the watch
 * page (NO API key — quota free) -> parse
 * the canonical videoId + "isLive" -> re-
 * download the thumbnail -> render. The
 * shared automation configs (quality, chat,
 * fullscreen, browser, title) reuse the
 * exact field names of channel records, so
 * applyVideoQuality/
 * applyFullscreen/openUrlSmart work on a live
 * record unchanged.
 */
const LIVE_CONFIG_FIELDS = [
  "liveUrl",
  "idleTitle",
  "thumbMinutes",
  "videoQuality",
  "autoFullscreen",
  "browser"
];

const LIVE_PRESET_FIELDS = [
  "idleTitle",
  "thumbMinutes",
  "videoQuality",
  "autoFullscreen",
  "browser"
];

const HUB_PRESET_FIELDS = [
  "hubPress",
  "hubIdleImage",
  "hubIdleTitle",
  "hubKnobPress",
  "hubButtonImage",
  "idleSeconds",
  "defVideoCount",
  "defWatchedDays",
  "defRefreshMinutes",
  "defIgnoreShorts",
  "defCheckLive"
];

function normalizeLiveUrl(raw) {
  const value = String(raw || "").trim();

  const m = value.match(/[?&]v=([\w-]{11})/);

  if (m) {
    return `https://www.youtube.com/watch?v=${m[1]}`;
  }

  if (/^[\w-]{11}$/.test(value)) {
    return `https://www.youtube.com/watch?v=${value}`;
  }

  return value;
}

function liveVideoId(url) {
  const m = String(url || "").match(
    /[?&]v=([\w-]{11})/
  );

  return m ? m[1] : null;
}

function findLiveRecord(url) {
  const id = liveVideoId(url);

  if (!id) {
    return null;
  }

  for (const rec of db.lives.values()) {
    if (rec.videoId === id) {
      return rec;
    }
  }

  return null;
}

function createLiveRecord(url) {
  const rec = {
    key: url,
    liveUrl: url,
    videoId: liveVideoId(url),
    videoTitle: null,
    configured: false, // seeds from host params once, then locked
    idleTitle: "",
    thumbMinutes: 60,
    videoQuality: "1080",
    autoFullscreen: false,
    browser: "system",
    thumbBase64: null,
    isOffline: false,
    lastFetch: 0,
    lastError: null,
    createdAt: Date.now(),
    consumers: new Map(),
    bindings: new Map(), // persisted key bindings (context -> info)
    timer: null,
    inflight: null
  };

  /*
   * Live fields seed from the active LIVE
   * preset (not the channel preset).
   */
  for (const k of LIVE_PRESET_FIELDS) {
    if (liveDefaults[k] !== undefined) {
      rec[k] =
        k === "autoFullscreen"
          ? liveDefaults[k] === true ||
            liveDefaults[k] === "true"
          : liveDefaults[k];
    }
  }

  return rec;
}

function liveConfigSnapshot(rec) {
  const snap = {};

  for (const k of LIVE_CONFIG_FIELDS) {
    snap[k] = rec[k];
  }

  return snap;
}

function subscribeLive(view, url) {
  const u = normalizeLiveUrl(url);

  if (!u || !liveVideoId(u)) {
    return null;
  }

  let rec = findLiveRecord(u);

  if (!rec) {
    rec = createLiveRecord(u);
    db.lives.set(u, rec);
  }

  rec.consumers.set(view.context, "live");
  upsertBinding(rec, view, "live");
  view.liveRec = rec;

  restartLiveTimer(rec);
  saveDb();

  return rec;
}

/*
 * Persisted binding record: which
 * physical key (position/controller)
 * references this record. Updated on
 * every add (position + lastSeenAt),
 * removed on clear or when the same
 * context binds to a DIFFERENT record
 * (channelId/url change). "seen" is
 * session-scoped (false at boot, true
 * when the host re-sends the add).
 */
function upsertBinding(rec, view, type) {
  const ctx = view.context;

  for (const other of db.channels.values()) {
    if (other !== rec && other.bindings) {
      other.bindings.delete(ctx);
    }
  }

  for (const other of db.lives.values()) {
    if (other !== rec && other.bindings) {
      other.bindings.delete(ctx);
    }
  }

  rec.bindings.set(ctx, {
    position:
      view.position || ctx.split("___")[1] || "?",
    controller: view.controller || "key",
    type,
    lastSeenAt: Date.now(),
    seen: true
  });
}

function stopLiveTimer(rec) {
  if (rec.timer) {
    clearTimeout(rec.timer);
    rec.timer = null;
  }
}

function applyLiveFields(
  rec,
  settings = {},
  options = {}
) {
  if (!settings) {
    return false;
  }

  /*
   * Host replays (onAdd / didReceiveSettings)
   * carry whatever the Studio last persisted
   * — STALE by definition once the record
   * is configured: GUI/PI edits live in
   * the plugin db, and a replay would
   * silently resurrect deleted values (e.g.
   * a cleared title). Same guard channels
   * use. The FIRST configuration (fresh
   * record) still seeds from the host.
   */
  if (options.fromHost && rec.configured) {
    return false;
  }

  let changed = false;

  const set = (field, value) => {
    if (value === undefined) {
      return;
    }

    if (rec[field] !== value) {
      rec[field] = value;
      changed = true;
    }
  };

  if (settings.liveUrl !== undefined) {
    const u = normalizeLiveUrl(
      settings.liveUrl
    );

    if (
      u &&
      liveVideoId(u) &&
      u !== rec.liveUrl
    ) {
      db.lives.delete(rec.key);
      rec.liveUrl = u;
      rec.key = u;
      rec.videoId = liveVideoId(u);
      rec.thumbBase64 = null;
      rec.thumbBlobOk = false;
      db.lives.set(u, rec);
      changed = true;
    }
  }

  set(
    "idleTitle",
    settings.idleTitle !== undefined
      ? String(settings.idleTitle).slice(
          0,
          16
        )
      : undefined
  );

  set(
    "thumbMinutes",
    settings.thumbMinutes !== undefined
      ? Math.max(
          1,
          Number(settings.thumbMinutes) || 60
        )
      : undefined
  );

  set(
    "videoQuality",
    settings.videoQuality !== undefined
      ? normalizeVideoQuality(
          settings.videoQuality
        )
      : undefined
  );

  if (
    settings.autoFullscreen !== undefined
  ) {
    set(
      "autoFullscreen",
      settings.autoFullscreen === true ||
        settings.autoFullscreen === "true"
    );
  }

  set(
    "browser",
    settings.browser !== undefined
      ? String(settings.browser || "system")
      : undefined
  );

  rec.configured = true;

  return changed;
}

function restartLiveTimer(rec) {
  stopLiveTimer(rec);

  const tick = async () => {
    await refreshLive(rec);

    if (rec.consumers.size) {
      rec.timer = setTimeout(
        tick,
        Math.max(
          1,
          Number(rec.thumbMinutes) || 60
        ) *
          60 *
          1000
      );
    }
  };

  /*
   * First cycle almost immediately: paints
   * the key with the current thumbnail
   * instead of waiting a full interval.
   */
  rec.timer = setTimeout(tick, 1500);
}

function parseLivePage(html) {
  const text = String(html || "");

  const idm = text.match(
    /"videoId":"([\w-]{11})"/
  );

  const isLive =
    text.indexOf('"isLive":true') !== -1;

  /*
   * The video title comes free with the
   * watch page HTML — used for the GUI
   * lives list when the user title is
   * empty.
   */
  let title = null;

  const tm = text.match(
    /<title>([^<]+)<\/title>/i
  );

  if (tm) {
    title = tm[1]
      .replace(/\s*-\s*YouTube\s*$/i, "")
      .trim();
  }

  return {
    videoId: idm ? idm[1] : null,
    isLive,
    title
  };
}

async function liveThumbBase64(rec) {
  const candidates = [
    `https://i.ytimg.com/vi/${rec.videoId}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${rec.videoId}/hqdefault.jpg`,
    `https://i.ytimg.com/vi/${rec.videoId}/mqdefault.jpg`
  ];

  let lastError = null;

  for (const url of candidates) {
    try {
      await throttleApi();

      const response =
        await fetchWithTimeout(url);

      if (!response.ok) {
        throw new Error(
          `thumb HTTP ${response.status}`
        );
      }

      const buffer = Buffer.from(
        await response.arrayBuffer()
      );

      return buffer.toString("base64");
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}

async function refreshLive(rec) {
  if (!rec.consumers.size) {
    return;
  }

  if (rec.inflight) {
    return rec.inflight;
  }

  rec.inflight = (async () => {
    try {
      const response =
        await fetchWithTimeout(rec.liveUrl);

      if (!response.ok) {
        throw new Error(
          `watch page HTTP ${response.status}`
        );
      }

      const info = parseLivePage(
        await response.text()
      );

      if (
        info.videoId &&
        info.videoId !== rec.videoId
      ) {
        rec.videoId = info.videoId;
        rec.thumbBase64 = null;
        rec.thumbBlobOk = false;

        log(
          `live restreamed, new videoId ${info.videoId} [${rec.liveUrl}]`
        );
      }

      rec.isOffline = !info.isLive;

      if (info.title) {
        rec.videoTitle = info.title;
      }

      /*
       * Thumbnail refresh costs no API
       * quota (i.ytimg.com) — every cycle
       * picks up owner-side thumb updates
       * and restreams.
       */
      rec.thumbBase64 =
        await liveThumbBase64(rec);

      rec.thumbBlobOk = await writeBlobFile(
        liveBlobFile(rec),
        rec.thumbBase64
      );

      rec.lastFetch = Date.now();
      rec.lastError = null;

      saveDb();
    } catch (error) {
      rec.lastError = error.message;

      log(
        `live refresh error [${rec.liveUrl}]: ${error.message}`,
        "error"
      );
    }

    renderLiveConsumers(rec);
  })();

  try {
    await rec.inflight;
  } finally {
    rec.inflight = null;
  }
}

async function renderLiveView(view, rec) {
  const target = rec || view.liveRec;

  if (!target) {
    return;
  }

  /*
   * Footer: the user's title by default
   * (optional — empty = blank footer);
   * the global offline word overwrites it
   * only while the live is down, and the
   * title returns automatically (the
   * idleTitle dynamic).
   */
  const footer = target.isOffline
    ? String(
        globalSettings.liveOffline ||
          "Offline"
      ).slice(0, 16)
    : target.idleTitle || "";

  await setFooterText(view, footer);

  /*
   * Offline keeps the last thumbnail
   * frozen by design — the icon is only
   * (re)sent when a thumbnail exists.
   */
  if (target.thumbBase64) {
    await $UD.setBaseDataIcon(
      view.context,
      `data:image/jpeg;base64,${target.thumbBase64}`,
      ""
    );
  }
}

function renderLiveConsumers(rec) {
  for (const ctx of rec.consumers.keys()) {
    const view = instances.get(ctx);

    if (!view) {
      continue;
    }

    try {
      renderLiveView(view, rec).catch(
        (error) =>
          log(
            `live render failed (${ctx}): ${error.message}`,
            "error"
          )
      );
    } catch (error) {
      log(
        `live render failed (${ctx}): ${error.message}`,
        "error"
      );
    }
  }
}

function renderAllLives() {
  for (const rec of db.lives.values()) {
    renderLiveConsumers(rec);
  }
}

function pushLiveConfig(view) {
  try {
    if (
      typeof $UD.sendToPropertyInspector ===
      "function"
    ) {
      const rec = view.liveRec;

      $UD.sendToPropertyInspector(
        {
          type: "live-config",
          liveUrl: view.liveUrl || "",
          exists: Boolean(rec),
          config: rec
            ? liveConfigSnapshot(rec)
            : null,
          videoId: rec ? rec.videoId : null,
          isOffline: rec
            ? rec.isOffline
            : null,
          lastFetch: rec ? rec.lastFetch : 0,
          lastError: rec ? rec.lastError : null
        },
        view.context
      );
    }
  } catch (error) {
    log(
      `failed to push live config: ${error.message}`,
      "error"
    );
  }
}

const CHANNEL_CONFIG_FIELDS = [
  "refreshMinutes",
  "activeHours",
  "activeDays",
  "videoCount",
  "watchedDays",
  "ignoreShorts",
  "shortsMaxMinutes",
  "ignoreKeywords",
  "idleTitle",
  "dynamicWindows",
  "windowIntervalMin",
  "checkLive",
    "apiKey",
  "displayMode",
  "pressAction",
  "livePriorityImage",
  "livePriorityOpen",
  "showCount",
  "navMode",
  "idleSeconds",
  "playbackSpeed",
  "videoQuality",
  "autoLike",
  "autoFullscreen",
  "browser"
];

function defaultChannelConfig() {
  return {
    refreshMinutes: DEFAULT_INTERVAL_MIN,
    activeHours: "",
    activeDays: "",
    videoCount: "", // empty = follow global
    watchedDays: "", // empty = follow global (0 = any age)
    ignoreShorts: true,
    shortsMaxMinutes: 3, // max duration to be treated as a Short
    ignoreKeywords: "",  // comma-separated; matched in title/description
    idleTitle: "",       // footer text when there is nothing new
    dynamicWindows: true, // learn publishing patterns
    windowIntervalMin: 15, // fast cycle inside a learned window
    refreshMinutesAuto: true, // plugin manages Refresh (min) until manually overridden
    checkLive: true,
    apiKey: "",
    displayMode: "unwatched",
    pressAction: "open-unwatched",
    livePriorityImage: true,
    livePriorityOpen: false,
    showCount: true,
    navMode: "new-then-latest",
    idleSeconds: 30,
    playbackSpeed: 1,
    videoQuality: "1080", // default playback quality ("auto" = YouTube decides)
    autoLike: false,
    autoFullscreen: false,
    browser: "system"
  };
}

function createRecord(channelId) {
  return {
    key: channelId,
    channelId,
    channelUC: null,
    channelName: null,
    avatarUrl: null,
    avatarBase64: null,

    configured: false,
    ...defaultChannelConfig(),

    // data
    videos: [],
    unwatchedCount: 0,
    isLive: false,
    liveVideo: null,
    latestVideoUrl: null,
    latestTitle: null,
    latestTitleId: null,
    lastFetch: 0,
    failCount: 0,
    listStale: true,
    lastError: null,
    createdAt: Date.now(),
    publishTimes: [],
    learnedWindows: [],
    nextPredictedAt: null,
    lastCatchAt: 0,
    lastCatchWindowId: null,
    learnConfidence: "low",
    historyImported: false,
    watched: new Set(),

    // governance
    managedBy: "idle", // action | hub | idle
    consumers: new Map(), // context -> "action" | "hub"

    bindings: new Map(),

    // runtime
    timer: null,
    inflight: null
  };
}

function recordKey(rec) {
  return rec.channelUC || rec.channelId;
}

function findRecord(channelId) {
  const id = normalizeChannelInput(channelId);

  if (!id) {
    return null;
  }

  if (db.channels.has(id)) {
    return db.channels.get(id);
  }

  for (const rec of db.channels.values()) {
    /*
     * Match by resolved UC id OR by the
     * configured identifier — records are
     * re-keyed to UC after the first
     * refresh, so lookups by @handle must
     * still find them (and never create
     * duplicates).
     */
    if (rec.channelUC === id) {
      return rec;
    }

    if (
      String(rec.channelId).toLowerCase() ===
      id.toLowerCase()
    ) {
      return rec;
    }
  }

  return null;
}

/*
 * Throttled persistence: saves coalesce
 * into at most one db.json write per
 * interval — clicks, cycles and hub
 * interactions used to each trigger a
 * full multi-MB rewrite.
 */
const SAVE_DEBOUNCE_MS = 1500;

let saveDbTimer = null;
let saveDbPending = false;

// Função auxiliar segura para extrair entradas de bindings
function safeBindingsEntries(bindings) {
  if (!bindings) return [];
  if (bindings instanceof Map) return [...bindings.entries()];
  if (typeof bindings === "object") return Object.entries(bindings);
  return [];
}

function serializeDb() {
  const out = {};

  for (const [key, rec] of db.channels) {
    const {
      timer,
      inflight,
      thumbCache,
      avatarBase64,
      avatarBlobOk,
      qualityStatus,
      ...serializable
    } = rec;

    /*
     * Blobs live in BLOBS_DIR. Only fall
     * back to embedding the base64 when the
     * blob could not be persisted (e.g. disk
     * error), so no image is ever lost.
     */
    if (avatarBase64 && !avatarBlobOk) {
      serializable.avatarBase64 = avatarBase64;
    }

    out[key] = {
      ...serializable,
      watched: [
        ...capWatched(rec.watched, MAX_WATCHED)
      ],
      consumers: {},
      bindings: Object.fromEntries(
        safeBindingsEntries(rec.bindings).map(([ctx, b]) => [
          ctx,
          { ...b, seen: false }
        ])
      )
    };
  }

  const livesOut = {};

  for (const [key, rec] of db.lives) {
    const {
      timer,
      inflight,
      thumbBase64,
      thumbBlobOk,
      ...serializable
    } = rec;

    if (thumbBase64 && !thumbBlobOk) {
      serializable.thumbBase64 = thumbBase64;
    }

    livesOut[key] = {
      ...serializable,
      consumers: {},
      bindings: Object.fromEntries(
        safeBindingsEntries(rec.bindings).map(([ctx, b]) => [
          ctx,
          { ...b, seen: false }
        ])
      )
    };
  }

  return JSON.stringify(
    {
      version: 2,
      migrated: db.migrated,
      hubIcons: db.hubIcons,
      hubs: db.hubs,
      channels: out,
      lives: livesOut
    },
    null,
    2
  );
}

let dbWriteRunning = false;
let dbWriteQueued = false;

async function writeDb() {
  if (dbWriteRunning) {
    dbWriteQueued = true;
    return;
  }

  dbWriteRunning = true;

  try {
    const json = serializeDb();
    const tmpFile = DB_FILE + ".tmp";

    /*
     * Atomic write: a crash mid-write can
     * never leave a truncated db.json. The
     * write is async so a multi-MB snapshot
     * does not block the event loop.
     */
    await fs.promises.writeFile(
      tmpFile,
      json
    );

    await fs.promises.rename(
      tmpFile,
      DB_FILE
    );
  } catch (error) {
    log(
      `db save failed: ${error.message}`,
      "error"
    );
  } finally {
    dbWriteRunning = false;

    if (dbWriteQueued) {
      dbWriteQueued = false;
      void writeDb();
    }
  }
}

/*
 * Last-chance synchronous snapshot used
 * only by the process "exit" handler, where
 * promises cannot be awaited.
 */
function writeDbSync() {
  try {
    const tmpFile = DB_FILE + ".exit.tmp";

    fs.writeFileSync(
      tmpFile,
      serializeDb()
    );

    fs.renameSync(tmpFile, DB_FILE);
  } catch (error) {
    log(
      `db save failed (exit): ${error.message}`,
      "error"
    );
  }
}

function saveDb() {
  saveDbPending = true;

  if (saveDbTimer) {
    return;
  }

  saveDbTimer = setTimeout(() => {
    saveDbTimer = null;

    if (!saveDbPending) {
      return;
    }

    saveDbPending = false;

    writeDb();
  }, SAVE_DEBOUNCE_MS);
}

/*
 * Flush any pending save on exit (the
 * debounce timer never gets to fire
 * when the process is being torn down).
 */
process.on("exit", () => {
  if (
    saveDbPending ||
    dbWriteRunning ||
    dbWriteQueued
  ) {
    writeDbSync();
  }
});

function loadDb() {
  try {
    const raw = fs.readFileSync(
      DB_FILE,
      "utf8"
    );
    const data = JSON.parse(raw);
    db.migrated = Boolean(data.migrated);
    db.hubIcons = data.hubIcons || {};
    db.hubs = data.hubs || {};

    let blobsMigrated = false;

    for (const [key, rec] of Object.entries(
      data.channels || {}
    )) {
      const restored = {
        ...createRecord(rec.channelId || key),
        ...rec
      };

      restored.key = key;
      restored.watched = new Set(
        rec.watched || []
      );
      /*
       * Consumers are session-scoped: the
       * host only adds actions that are
       * visible (folders open on demand), so
       * persisted consumers would be dead
       * contexts keeping timers running for
       * nothing. Each session re-subscribes
       * from the actual add events.
       */
      restored.consumers = new Map();
      restored.bindings = new Map(
        Object.entries(rec.bindings || {}).map(
          ([ctx, b]) => [ctx, { ...b, seen: false }]
        )
      );
      restored.timer = null;
      restored.inflight = null;
      restored.managedBy = "idle";

      db.channels.set(key, restored);

      if (
        hydrateRecordBlob(
          restored,
          avatarBlobFile(restored),
          "avatarBase64",
          "avatarBlobOk"
        )
      ) {
        blobsMigrated = true;
      }
    }

    for (const [key, rec] of Object.entries(
      data.lives || {}
    )) {
      const restored = {
        ...createLiveRecord(rec.liveUrl || key),
        ...rec
      };

      restored.key = key;
      restored.consumers = new Map();
      restored.bindings = new Map(
        Object.entries(rec.bindings || {}).map(
          ([ctx, b]) => [ctx, { ...b, seen: false }]
        )
      );
      /*
       * Pre-feature records lack "configured":
       * treat them as configured so the very
       * next host replay cannot resurrect
       * values the user may have already
       * cleared.
       */
      if (restored.configured === undefined) {
        restored.configured = true;
      }

      restored.timer = null;
      restored.inflight = null;

      db.lives.set(key, restored);

      if (
        hydrateRecordBlob(
          restored,
          liveBlobFile(restored),
          "thumbBase64",
          "thumbBlobOk"
        )
      ) {
        blobsMigrated = true;
      }
    }

    if (blobsMigrated) {
      saveDb();
      log("db blobs migrated to blobs/");
    }

    cleanupOrphanBlobs();

    log(
      `step 3/6: db loaded (${db.channels.size} channel record(s), ${db.lives.size} live(s))`
    );
  } catch (_) {
    log("step 3/6: no previous db (fresh start)");
  }
}

/*
 * One-time import of the legacy cache
 * files (watched history keyed by UC or by
 * old context) into hibernating records.
 */
function importLegacyCache() {
  if (db.migrated) {
    return;
  }

  db.migrated = true;

  let imported = 0;

  try {
    for (const file of fs.readdirSync(CACHE_DIR)) {
      if (!file.endsWith(".json")) {
        continue;
      }

      try {
        const data = JSON.parse(
          fs.readFileSync(
            path.join(CACHE_DIR, file),
            "utf8"
          )
        );

        const ids = [
          ...(data.watched || []),
        ].filter(Boolean);

        const uc = data.channelUC || null;

        if (!uc && !ids.length) {
          continue;
        }

        let rec = uc
          ? findRecord(uc)
          : null;

        if (!rec) {
          const id =
            uc ||
            file.replace(/\.json$/, "");
          rec = createRecord(id);
          rec.channelUC = uc;
          db.channels.set(id, rec);
        }

        for (const id of ids) {
          rec.watched.add(id);
        }

        imported += 1;
      } catch (_) {}
    }
  } catch (_) {}

  if (imported) {
    saveDb();
    log(
      `legacy cache imported into db (${imported} file(s))`
    );
  }
}

/*
 * Re-key a record under its canonical UC id
 * once resolved (merging if the UC record
 * already exists).
 */
function rekeyRecord(rec) {
  const uc = rec.channelUC;

  if (!uc || rec.key === uc) {
    return;
  }

  const existing = db.channels.get(uc);

  if (existing && existing !== rec) {
    for (const id of rec.watched) {
      existing.watched.add(id);
    }

    if (!existing.configured && rec.configured) {
      Object.assign(existing, {
        ...rec,
        watched: existing.watched,
        consumers: new Map([
          ...existing.consumers,
          ...rec.consumers
        ])
      });
    } else {
      for (const [ctx, type] of rec.consumers) {
        existing.consumers.set(ctx, type);
      }
    }

    db.channels.delete(rec.key);
    db.channels.set(uc, existing);

    for (const [ctx] of existing.consumers) {
      const view = instances.get(ctx);

      if (view) {
        view.rec = existing;
      }
    }

    rec = existing;
  } else {
    db.channels.delete(rec.key);
    rec.key = uc;
    db.channels.set(uc, rec);
  }
}

function refreshManagedBy(rec) {
  let hasAction = false;
  let hasHub = false;

  for (const type of rec.consumers.values()) {
    if (type === "action") {
      hasAction = true;
    } else {
      hasHub = true;
    }
  }

  rec.managedBy = hasAction
    ? "action"
    : hasHub
      ? "hub"
      : "idle";

  if (rec.managedBy === "idle") {
    stopChannelTimer(rec);
  }
}

function subscribeChannel(
  view,
  channelId,
  type,
  seedParams = null
) {
  const id = normalizeChannelInput(channelId);

  if (!id) {
    return null;
  }

  let rec = findRecord(id);

  if (!rec) {
    rec = createRecord(id);
    db.channels.set(id, rec);

    /*
     * Action-created records seed from the
     * user defaults ONLY: host params are
     * stale by definition (they carry
     * whatever an old PI saved — e.g. a
     * copied action would resurrect its old
     * refreshMinutes). Hubs layer their own
     * defaults on top.
     */
    const seed =
      type === "hub"
        ? hubDefaultsConfig(view)
        : {};

    applyChannelFields(rec, {
      ...channelDefaults,
      ...seed
    });
    rec.configured = true;
  } else if (!rec.configured) {
    const seed =
      type === "hub"
        ? hubDefaultsConfig(view)
        : {};

    applyChannelFields(rec, {
      ...channelDefaults,
      ...seed
    });
    rec.configured = true;
  }

  rec.consumers.set(view.context, type);
  upsertBinding(rec, view, type);
  view.rec = rec;

  refreshManagedBy(rec);
  restartChannelTimer(rec);
  saveDb();

  return rec;
}

function unsubscribeView(view) {
  for (const rec of db.channels.values()) {
    if (rec.consumers.delete(view.context)) {
      refreshManagedBy(rec);
    }
  }

  for (const rec of db.lives.values()) {
    if (rec.consumers.delete(view.context)) {
      if (!rec.consumers.size) {
        stopLiveTimer(rec);
      }
    }
  }

  /*
   * The clear means the key is gone
   * from the device (or the action was
   * deleted) — drop the persisted
   * binding too.
   */
  for (const rec of db.channels.values()) {
    rec.bindings.delete(view.context);
  }

  for (const rec of db.lives.values()) {
    rec.bindings.delete(view.context);
  }

  view.rec = null;
  view.liveRec = null;
  saveDb();
}

function hubPositionKey(view) {
  return view.context
    .split("___")
    .slice(0, 2)
    .join("___");
}

/*
 * Hub defaults sit ON TOP of the user
 * defaults: a hub default field wins,
 * anything it doesn't set inherits the
 * user's default (then the code fallback).
 */
function hubDefaultsConfig(view) {
  const d = view.hubDefaults || {};

  const merged = { ...channelDefaults };

  if (d.defVideoCount !== undefined) {
    merged.videoCount = d.defVideoCount;
  }

  if (d.defWatchedDays !== undefined) {
    merged.watchedDays = d.defWatchedDays;
  }

  if (d.defRefreshMinutes !== undefined) {
    merged.refreshMinutes =
      d.defRefreshMinutes;
  }

  if (d.defIgnoreShorts !== undefined) {
    merged.ignoreShorts =
      d.defIgnoreShorts;
  }

  if (d.defCheckLive !== undefined) {
    merged.checkLive = d.defCheckLive;
  }

  return merged;
}

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0
    ? n
    : fallback;
}

/*
 * Applies config fields to a record.
 * Returns true when a data-affecting field
 * changed (forces a refetch).
 */
function applyChannelFields(
  rec,
  settings = {},
  options = {}
) {
  if (!settings) {
    return false;
  }

  /*
   * Host replays (onAdd / didReceiveSettings)
   * carry whatever the Studio last persisted.
   * With the delta-save protocol the PI no
   * longer writes every field, so those
   * params are STALE by definition — they
   * must never overwrite an already
   * configured record (e.g. a GUI edit made
   * moments ago). They only seed fresh,
   * unconfigured records.
   */
  if (
    options.fromHost === true &&
    rec.configured
  ) {
    return false;
  }

  let dataAffected = false;

  const bool = (v) =>
    v === true || v === "true";

  const set = (field, value, affects) => {
    if (value === undefined) {
      return;
    }

    if (rec[field] !== value) {
      rec[field] = value;

      if (affects) {
        dataAffected = true;
      }
    }
  };

  if (settings.refreshMinutes !== undefined) {
    const raw = String(
      settings.refreshMinutes
    ).trim();

    if (raw === "") {
      /*
       * Field cleared: the plugin resumes
       * managing the interval.
       */
      set(
        "refreshMinutesAuto",
        true,
        false
      );
    } else {
      set(
        "refreshMinutesAuto",
        false,
        false
      );

      set(
        "refreshMinutes",
        Math.max(
          MIN_INTERVAL_MIN,
          Number(raw) || DEFAULT_INTERVAL_MIN
        ),
        true
      );
    }

    if (
      rec.refreshMinutesAuto &&
      rec.learnConfidence === "high"
    ) {
      /*
       * The plugin stretches the interval
       * only at HIGH confidence; while the
       * channel is still learning, cleared
       * field = the default cycle.
       */
      const auto =
        computeAutoIntervalMin(rec);

      if (auto) {
        set("refreshMinutes", auto, true);
      }
    } else if (rec.refreshMinutesAuto) {
      set(
        "refreshMinutes",
        DEFAULT_INTERVAL_MIN,
        true
      );
    }
  } else if (
    settings.refreshInterval !== undefined
  ) {
    set(
      "refreshMinutesAuto",
      false,
      false
    );

    set(
      "refreshMinutes",
      Math.max(
        MIN_INTERVAL_MIN,
        Math.round(
          Number(settings.refreshInterval) / 60
        ) || DEFAULT_INTERVAL_MIN
      ),
      true
    );
  }

  set(
    "activeHours",
    settings.activeHours !== undefined
      ? String(settings.activeHours).trim()
      : undefined,
    true
  );

  set(
    "activeDays",
    settings.activeDays !== undefined
      ? String(settings.activeDays).trim()
      : undefined,
    true
  );

  if (settings.videoCount !== undefined) {
    const raw = String(
      settings.videoCount
    ).trim();

    if (raw === "") {
      set("videoCount", "", true);
    } else {
      /*
       * Host replays of pre-feature params
       * carry the old default "10" — ignore
       * that stale value once the record is
       * migrated to "follow global". Real PI
       * edits (fromHost=false) always apply.
       */
      const legacyStale =
        options.fromHost === true &&
        rec.videoCount === "" &&
        raw === "10";

      if (!legacyStale) {
        set(
          "videoCount",
          Math.min(
            50,
            Math.max(1, Number(raw) || 10)
          ),
          true
        );
      }
    }
  }

  if (settings.watchedDays !== undefined) {
    const raw = String(
      settings.watchedDays
    ).trim();

    if (raw === "") {
      // empty = follow global (0 = any age)
      set("watchedDays", "", true);
    } else {
      const legacyStale =
        options.fromHost === true &&
        rec.watchedDays === "" &&
        raw === "7";

      if (!legacyStale) {
        set(
          "watchedDays",
          Math.max(0, Number(raw) || 0),
          true
        );
      }
    }
  }

  set(
    "ignoreShorts",
    settings.ignoreShorts !== undefined
      ? bool(settings.ignoreShorts)
      : undefined,
    true
  );

  set(
    "shortsMaxMinutes",
    settings.shortsMaxMinutes !== undefined
      ? (() => {
          const n = Number(
            settings.shortsMaxMinutes
          );

          return Number.isFinite(n)
            ? Math.max(0, n)
            : 3;
        })()
      : undefined,
    true
  );

  set(
    "ignoreKeywords",
    settings.ignoreKeywords !== undefined
      ? String(settings.ignoreKeywords)
      : undefined,
    true
  );

  set(
    "idleTitle",
    settings.idleTitle !== undefined
      ? String(settings.idleTitle).slice(
          0,
          16
        )
      : undefined,
    false
  );

  set(
    "dynamicWindows",
    settings.dynamicWindows !== undefined
      ? bool(settings.dynamicWindows)
      : undefined,
    false
  );

  set(
    "windowIntervalMin",
    settings.windowIntervalMin !== undefined
      ? Math.max(
          1,
          Number(settings.windowIntervalMin) ||
            15
        )
      : undefined,
    false
  );

  set(
    "checkLive",
    settings.checkLive !== undefined
      ? bool(settings.checkLive)
      : undefined,
    false
  );

  set(
    "apiKey",
    settings.apiKey !== undefined
      ? String(settings.apiKey).trim()
      : undefined,
    false
  );

  set(
    "displayMode",
    settings.displayMode,
    false
  );

  set(
    "pressAction",
    settings.pressAction,
    false
  );

  set(
    "livePriorityImage",
    settings.livePriorityImage !== undefined
      ? bool(settings.livePriorityImage)
      : undefined,
    false
  );

  set(
    "livePriorityOpen",
    settings.livePriorityOpen !== undefined
      ? bool(settings.livePriorityOpen)
      : undefined,
    false
  );

  set(
    "showCount",
    settings.showCount !== undefined
      ? bool(settings.showCount)
      : undefined,
    false
  );

  set(
    "navMode",
    settings.navMode,
    false
  );

  set(
    "idleSeconds",
    settings.idleSeconds !== undefined
      ? Math.max(
          0,
          Number(settings.idleSeconds) || 0
        )
      : settings.idleMinutes !== undefined
        ? Math.max(
            0,
            Number(settings.idleMinutes) * 60
          )
        : undefined,
    false
  );

  set(
    "playbackSpeed",
    settings.playbackSpeed !== undefined
      ? (() => {
          const n = Number(
            settings.playbackSpeed
          );
          const clamped =
            Number.isFinite(n)
              ? Math.min(
                  4,
                  Math.max(0.25, n)
                )
              : 1;
          return (
            Math.round(clamped * 4) / 4
          );
        })()
      : undefined,
    false
  );

  set(
    "videoQuality",
    settings.videoQuality !== undefined
      ? normalizeVideoQuality(
          settings.videoQuality
        )
      : undefined,
    false
  );

  set(
    "autoLike",
    settings.autoLike !== undefined
      ? bool(settings.autoLike)
      : undefined,
    false
  );

  set(
    "autoFullscreen",
    settings.autoFullscreen !== undefined
      ? bool(settings.autoFullscreen)
      : undefined,
    false
  );

  set(
    "browser",
    settings.browser !== undefined
      ? String(settings.browser || "system")
      : undefined,
    false
  );

  rec.configured = true;

  if (dataAffected) {
    rec.listStale = true;
  }

  return dataAffected;
}

function channelConfigSnapshot(rec) {
  const snap = {};

  for (const field of CHANNEL_CONFIG_FIELDS) {
    /*
     * Never hand the per-channel API key to
     * the GUI/PI; expose only whether one is
     * configured.
     */
    if (field === "apiKey") {
      continue;
    }

    snap[field] = rec[field];
  }

  snap.apiKeySet = Boolean(rec.apiKey);

  return snap;
}

function defaultsSnapshot(config) {
  const source = config || {};
  const base = defaultChannelConfig();
  const snap = {};

  for (const field of CHANNEL_CONFIG_FIELDS) {
    if (field === "apiKey") {
      continue;
    }

    snap[field] =
      source[field] !== undefined
        ? source[field]
        : base[field];
  }

  snap.apiKeySet = Boolean(source.apiKey);

  return snap;
}

function liveDefaultsSnapshot(config) {
  const source = config || {};
  const base = defaultLiveConfig();
  const snap = {};

  for (const field of LIVE_PRESET_FIELDS) {
    snap[field] =
      source[field] !== undefined
        ? source[field]
        : base[field];
  }

  return snap;
}

function hubDefaultsSnapshot(config) {
  const source = config || {};
  const base = defaultHubConfig();
  const snap = {};

  for (const field of HUB_PRESET_FIELDS) {
    snap[field] =
      source[field] !== undefined
        ? source[field]
        : base[field];
  }

  return snap;
}

/* ------------------------------------------------------------------ */
/* Views (actions/hubs are consumers)                                  */
/* ------------------------------------------------------------------ */

const instances = new Map();

function getInstance(context) {
  if (!instances.has(context)) {
    const fresh = {
      context,

      isHub:
        context.split("___")[0].endsWith(".hub"),

      isLive:
        context.split("___")[0].endsWith(".live"),

      // hub
      hubChannels: "",
      hubPress: "oldest-all",
      hubIdleImage: "video", // video | last
      hubIdleTitle: "",      // footer when there is nothing new
      hubKnobPress: "screen", // knob press: the video on screen
      hubButtonImage: "list", // button image: list | new | icon
      hubIcon: "",           // user image (data URL), stored with the hub config | none
      hubDefaults: {
        defVideoCount: 10,
        defWatchedDays: 7,
        defRefreshMinutes: DEFAULT_INTERVAL_MIN,
        defIgnoreShorts: true,
        defCheckLive: true
      },

      // channel action
      channelId: "",
      rec: null,

      // view state
      controller: "key", // key | dial (detected by events)
      browsing: false,
      lastInteraction: 0,
      idleTimer: null,
      encoderIndex: 0,
      hubNavTotal: 0,
      hubStarCount: 0,
      hubLiveCount: 0,
      lastFooterText: null,
      hasSetFooter: false
    };

    if (fresh.isHub) {
      const stored =
        db.hubIcons[hubPositionKey(fresh)];

      if (typeof stored === "string") {
        fresh.hubIcon = stored;
      }

      if (Object.keys(hubPresetDefaults).length) {
        applyViewSettings(
          fresh,
          hubPresetDefaults
        );
      }
    }

    instances.set(context, fresh);
  }

  return instances.get(context);
}

function applyViewSettings(
  view,
  settings = {},
  fromHost = false
) {
  if (!settings) {
    return;
  }

  if (view.isHub) {
    if (settings.hubChannels !== undefined) {
      const list = [];

      for (const part of String(
        settings.hubChannels
      ).split(",")) {
        const value =
          normalizeChannelInput(part);

        if (value) {
          list.push(value);
        }
      }

      view.hubChannels = list.join(",");
    }

    if (settings.hubIdleImage !== undefined) {
      const allowed = [
        "video",
        "last",
        "image",
        "new"
      ];

      view.hubIdleImage = allowed.includes(
        settings.hubIdleImage
      )
        ? settings.hubIdleImage
        : "video";
    }

    if (settings.hubIcon !== undefined) {
      const value = String(
        settings.hubIcon || ""
      );

      view.hubIcon = value.startsWith(
        "data:image/"
      )
        ? value.slice(0, 200000)
        : "";

      /*
       * Persist in OUR database (the host
       * may drop oversized params) and push
       * the current value back to the PI.
       */
      db.hubIcons[hubPositionKey(view)] =
        view.hubIcon;

      saveDb();

      try {
        if (
          typeof $UD.sendToPropertyInspector ===
          "function"
        ) {
          $UD.sendToPropertyInspector(
            {
              type: "hub-icon",
              value: view.hubIcon
            },
            view.context
          );
        }
      } catch (_) {}
    }

    if (settings.hubButtonImage !== undefined) {
      const allowed = [
        "list",
        "new",
        "icon"
      ];

      view.hubButtonImage =
        allowed.includes(
          settings.hubButtonImage
        )
          ? settings.hubButtonImage
          : "list";
    }

    if (settings.hubKnobPress !== undefined) {
      view.hubKnobPress =
        "screen";
    }

    if (settings.hubIdleTitle !== undefined) {
      view.hubIdleTitle = String(
        settings.hubIdleTitle || ""
      ).slice(0, 16);
    }

    if (settings.hubPress !== undefined) {
      const allowed = [
        "oldest-all",
        "oldest-priority",
        "newest-all",
        "newest-priority",
        "smart"
      ];

      view.hubPress = allowed.includes(
        settings.hubPress
      )
        ? settings.hubPress
        : "oldest-all";
    }

    if (settings.idleSeconds !== undefined) {
      view.hubIdleSeconds = Math.max(
        0,
        Number(settings.idleSeconds) || 0
      );
    }

    const d = view.hubDefaults;

    if (settings.defVideoCount !== undefined) {
      d.defVideoCount = num(
        settings.defVideoCount,
        10
      );
    }

    if (settings.defWatchedDays !== undefined) {
      d.defWatchedDays = num(
        settings.defWatchedDays,
        7
      );
    }

    if (
      settings.defRefreshMinutes !== undefined
    ) {
      d.defRefreshMinutes = Math.max(
        MIN_INTERVAL_MIN,
        num(
          settings.defRefreshMinutes,
          DEFAULT_INTERVAL_MIN
        )
      );
    }

    if (
      settings.defIgnoreShorts !== undefined
    ) {
      d.defIgnoreShorts =
        settings.defIgnoreShorts === true ||
        settings.defIgnoreShorts === "true";
    }

    if (settings.defCheckLive !== undefined) {
      d.defCheckLive =
        settings.defCheckLive === true ||
        settings.defCheckLive === "true";
    }

    if (settings.hubChannels !== undefined) {
      resubscribeHub(view);
    }

    return;
  }

  // fixed live action
  if (view.isLive) {
    if (settings.liveUrl !== undefined) {
      const next = normalizeLiveUrl(
        settings.liveUrl
      );

      if (next !== view.liveUrl) {
        if (view.liveRec) {
          view.liveRec.consumers.delete(
            view.context
          );

          if (!view.liveRec.consumers.size) {
            stopLiveTimer(view.liveRec);
          }

          view.liveRec = null;
        }

        view.liveUrl = next;

        if (next) {
          subscribeLive(view, next);
        }
      }
    }

    if (view.liveRec) {
      if (
        applyLiveFields(view.liveRec, settings, {
          fromHost
        })
      ) {
        restartLiveTimer(view.liveRec);
        saveDb();
      }
    }

    return;
  }

  // channel action
  if (settings.channelId !== undefined) {
    const next = normalizeChannelInput(
      settings.channelId
    );

    if (next !== view.channelId) {
      for (const rec of db.channels.values()) {
        if (rec.consumers.delete(view.context)) {
          refreshManagedBy(rec);
        }
      }

      view.channelId = next;

      if (next) {
        subscribeChannel(
          view,
          next,
          "action",
          settings
        );
      } else {
        view.rec = null;
      }
    }
  }

  if (view.rec) {
    const dataAffected =
      applyChannelFields(view.rec, settings, {
        fromHost
      });

    if (dataAffected) {
      restartChannelTimer(view.rec);
    }

    notifyConsumers(view.rec);
    saveDb();
  }
}

function hubChannelsList(view) {
  return view.hubChannels
    .split(",")
    .map((s) => normalizeChannelInput(s))
    .filter(Boolean);
}

function resubscribeHub(view) {
  for (const rec of db.channels.values()) {
    rec.consumers.delete(view.context);
  }

  for (const id of hubChannelsList(view)) {
    subscribeChannel(view, id, "hub");
  }

  renderHubView(view);
}

/* ------------------------------------------------------------------ */
/* Hub settings snapshot / persist (web GUI + boot restore)           */
/* ------------------------------------------------------------------ */

function hubSettingsSnapshot(view) {
  return {
    hubChannels: view.hubChannels,
    hubPress: view.hubPress,
    hubIdleImage: view.hubIdleImage,
    hubIdleTitle: view.hubIdleTitle,
    hubKnobPress: view.hubKnobPress,
    hubButtonImage: view.hubButtonImage,
    hubIcon: view.hubIcon,
    idleSeconds: view.hubIdleSeconds ?? 30,
    defVideoCount: view.hubDefaults.defVideoCount,
    defWatchedDays: view.hubDefaults.defWatchedDays,
    defRefreshMinutes:
      view.hubDefaults.defRefreshMinutes,
    defIgnoreShorts: view.hubDefaults.defIgnoreShorts,
    defCheckLive: view.hubDefaults.defCheckLive
  };
}

function persistHubSettings(view) {
  if (!view || !view.isHub) {
    return;
  }

  db.hubs[hubPositionKey(view)] =
    hubSettingsSnapshot(view);

  saveDb();
}

/*
 * Push the current hub settings to the PI so
 * the Studio panel stays in sync with GUI
 * edits (and with the plugin DB when the PI
 * (re)opens). The PI echoes them back via
 * sendParamFromPlugin, which also updates
 * the host param store — so nothing clobbers
 * anything in either direction.
 */
function pushHubSettingsToPI(view) {
  if (!view || !view.isHub) {
    return;
  }

  try {
    if (
      typeof $UD.sendToPropertyInspector ===
      "function"
    ) {
      $UD.sendToPropertyInspector(
        {
          type: "hub-settings",
          value: hubSettingsSnapshot(view)
        },
        view.context
      );
    }
  } catch (_) {}
}

/* ------------------------------------------------------------------ */
/* Scheduling (per channel record)                                     */
/* ------------------------------------------------------------------ */

const HOUR_MS = 60 * 60 * 1000;

/*
 * A channel with a non-empty own window
 * is manually gated. When empty AND the
 * channel has learned dynamic windows,
 * the LEARNED WINDOWS govern the schedule
 * (the global fallback does NOT apply).
 * Only when there is nothing learned does
 * the global setting kick in.
 */
function hasLearnedWindows(rec) {
  return (
    rec.dynamicWindows &&
    (
      (rec.learnedWindows || [])
        .length > 0 ||
      Boolean(rec.nextPredictedAt)
    )
  );
}

function effectiveActiveHours(rec) {
  const own = parseHours(rec.activeHours);

  if (own.size) {
    return own;
  }

  if (hasLearnedWindows(rec)) {
    return null;
  }

  const g = parseHours(globalSettings.hours);

  return g.size ? g : null;
}

function effectiveActiveDays(rec) {
  const own = parseDays(rec.activeDays);

  if (own.size) {
    return own;
  }

  if (hasLearnedWindows(rec)) {
    return null;
  }

  const g = parseDays(globalSettings.days);

  return g.size ? g : null;
}


/* ------------------------------------------------------------------ */
/* Dynamic windows — learned publishing patterns                      */
/* ------------------------------------------------------------------ */

/*
 * Window staleness: with no publish
 * inside a window for 30-60 days the
 * hunt cools down (interval doubled);
 * beyond 60 days the window is dead —
 * no hunt, no special wake — until a
 * new publish lands inside it.
 */
const WINDOW_COOLDOWN_MS =
  30 * 24 * 60 * 60 * 1000;
const WINDOW_DEATH_MS =
  60 * 24 * 60 * 60 * 1000;

/*
 * Thin wrapper around the pure learning
 * module: the plugin keeps the record shape
 * and the module owns the algorithm.
 */
function computeAutoIntervalMin(rec) {
  return autoIntervalMinutes(rec.publishTimes || []);
}

function learnChannel(rec) {
  const learned = deriveWindows(
    rec.publishTimes || [],
    {
      dynamicWindows: rec.dynamicWindows,
      now: Date.now()
    }
  );

  rec.learnedWindows = learned.learnedWindows;
  rec.nextPredictedAt = learned.nextPredictedAt;
  rec.learnConfidence = learned.learnConfidence;
}

/*
 * Window INSTANCE id: same window on
 * different days/weeks is a different
 * instance — yesterday's catch must not
 * suppress today's hunt.
 */
function windowIdAt(rec, t) {
  const d = new Date(t);
  const wd = d.getDay();
  const min = d.getHours() * 60 + d.getMinutes();

  const stamp =
    `${d.getFullYear()}-` +
    `${d.getMonth()}-` +
    `${d.getDate()}`;

  for (const w of rec.learnedWindows || []) {
    if (
      (w.day === -1 || w.day === wd) &&
      min >= w.startMin &&
      min <= w.endMin
    ) {
      return `${w.day}:${w.startMin}:${stamp}`;
    }
  }

  if (
    rec.nextPredictedAt &&
    Math.abs(t - rec.nextPredictedAt) <=
      24 * 60 * 60 * 1000
  ) {
    return `pred:${rec.nextPredictedAt}`;
  }

  return null;
}

function inDynamicWindow(rec, t) {
  return windowIdAt(rec, t) !== null;
}

function nextWindowStart(rec, from) {
  let best = null;
  const DAY = 24 * 60 * 60 * 1000;

  for (const w of rec.learnedWindows || []) {
    if (
      w.lastAt &&
      from - w.lastAt > WINDOW_DEATH_MS
    ) {
      continue; // dead window
    }

    for (let add = 0; add < 8; add += 1) {
      const d = new Date(from + add * DAY);

      if (w.day !== -1 && d.getDay() !== w.day) {
        continue;
      }

      if (w.day === -1 && add === 0) {
        const todayStart = new Date(
          d.getFullYear(),
          d.getMonth(),
          d.getDate(),
          Math.floor(w.startMin / 60),
          w.startMin % 60,
          0,
          0
        ).getTime();

        if (todayStart <= from) {
          continue;
        }
      }

      const start = new Date(
        d.getFullYear(),
        d.getMonth(),
        d.getDate(),
        Math.floor(w.startMin / 60),
        w.startMin % 60,
        0,
        0
      ).getTime();

      if (start > from) {
        if (best === null || start < best) {
          best = start;
        }
        break;
      }
    }
  }

  if (rec.nextPredictedAt) {
    const pred =
      rec.nextPredictedAt - DAY;

    if (pred > from && (best === null || pred < best)) {
      best = pred;
    }
  }

  return best;
}

function learnedSummary(rec) {
  if (!rec.dynamicWindows) {
    return "off";
  }

  const names = [
    "Sun", "Mon", "Tue", "Wed",
    "Thu", "Fri", "Sat"
  ];

  const fmt = (m) =>
    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

  const parts = [];

  for (const w of rec.learnedWindows || []) {
    parts.push(
      `${w.day === -1 ? "Daily" : names[w.day]} ${fmt(w.startMin)}-${fmt(w.endMin)}`
    );
  }

  if (rec.nextPredictedAt) {
    parts.push(
      `next ~${new Date(rec.nextPredictedAt).toLocaleDateString("en-GB")}`
    );
  }

  if (!parts.length) {
    return rec.learnConfidence === "low"
      ? "learning"
      : "no pattern";
  }

  return `${parts.join(", ")} (${rec.learnConfidence})`;
}

function nextWakeDelay(rec) {
  const now = Date.now();

  /*
   * Inside a learned dynamic window the
   * cycle is fast — unless this window
   * instance already caught its video
   * (the hunt ends on detection).
   */
  const windowId = windowIdAt(rec, now);

  const huntWindow =
    windowId === null
      ? null
      : (rec.learnedWindows || []).find(
          (w) =>
            windowId.startsWith(
              `${w.day}:${w.startMin}`
            )
        ) || null;

  const windowAge =
    huntWindow &&
    Number.isFinite(huntWindow.lastAt)
      ? now - huntWindow.lastAt
      : null;

  /*
   * A window with no usable lastAt (e.g.
   * legacy data) stays alive — never let
   * missing metadata silently kill a hunt.
   */
  const windowAlive =
    huntWindow !== null &&
    (
      windowAge === null ||
      windowAge <= WINDOW_DEATH_MS
    );

  const inHunt =
    windowAlive &&
    windowId !== rec.lastCatchWindowId;

  const baseMin = inHunt
    ? Math.max(
        1,
        Number(rec.windowIntervalMin) || 15
      ) *
      (windowAge > WINDOW_COOLDOWN_MS
        ? 2
        : 1)
    : Math.max(
        MIN_INTERVAL_MIN,
        Number(rec.refreshMinutes) ||
          DEFAULT_INTERVAL_MIN
      );

  const backoff = Math.pow(
    2,
    Math.min(rec.failCount, 5)
  );

  let target =
    now +
    baseMin * backoff * 60 * 1000;

  /*
   * Error backoff ceiling: long auto
   * intervals (12h) × 32 would sleep for
   * 16 days — a failing channel must
   * never go silent for weeks. 24h is
   * more than polite enough.
   */
  const MAX_ERROR_DELAY_MS =
    24 * 60 * 60 * 1000;

  if (target - now > MAX_ERROR_DELAY_MS) {
    target = now + MAX_ERROR_DELAY_MS;
  }

  const hours = effectiveActiveHours(rec);
  const days = effectiveActiveDays(rec);

  /*
   * Active hours/days are the general
   * gate: any wake (normal cycle, hunt
   * cycle or window opening) is pushed
   * to the next allowed slot.
   */
  const applyGates = (value) => {
    if (!hours && !days) {
      return value;
    }

    for (let i = 0; i < 192; i += 1) {
      const d = new Date(value);

      const hourOk =
        !hours || hours.has(d.getHours());

      const dayOk =
        !days || days.has(d.getDay());

      if (hourOk && dayOk) {
        break;
      }

      value = new Date(
        d.getFullYear(),
        d.getMonth(),
        d.getDate(),
        d.getHours() + 1,
        0,
        0,
        0
      ).getTime();
    }

    return value;
  };

  target = applyGates(target);

  /*
   * Visibility: when the active-hours gate
   * pushes the wake past the end of the
   * open window, the hunt for THIS
   * instance is gate-limited — say so.
   */
  if (
    inHunt &&
    windowIdAt(rec, target) !== windowId
  ) {
    log(
      `hunt gate-limited [${rec.channelId}]: the active-hours gate moved the next cycle past this window instance`
    );
  }

  /*
   * Dynamic windows: never sleep past the
   * next window opening (also gated by
   * the active hours/days).
   */
  if (rec.dynamicWindows) {
    const nextStart = nextWindowStart(
      rec,
      now
    );

    if (
      nextStart !== null &&
      nextStart < target
    ) {
      target = applyGates(nextStart);
    }
  }

  if (hours || days) {
    log(
      `next run (${rec.channelId}) at ${new Date(target).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" })}`
    );
  }

  return Math.max(0, target - now);
}

function stopChannelTimer(rec) {
  if (rec.timer) {
    clearTimeout(rec.timer);
    rec.timer = null;
  }
}

const BOOT_AT = Date.now();
let bootStaggerIndex = 0;

function restartChannelTimer(rec) {
  if (rec.managedBy === "idle") {
    return;
  }

  stopChannelTimer(rec);

  const tick = async () => {
    await refreshChannel(rec);

    if (rec.managedBy !== "idle") {
      rec.timer = setTimeout(
        tick,
        nextWakeDelay(rec)
      );
    }
  };

  /*
   * C) Boot stagger: within the first
   * minute, first cycles are spread by
   * 700ms each (up to 30s) — no API burst
   * when many channels schedule at once.
   * After the boot window: immediate.
   */
  const stagger =
    Date.now() - BOOT_AT < 60 * 1000
      ? Math.min(
          30000,
          (bootStaggerIndex++) * 700
        )
      : 0;

  rec.timer = setTimeout(tick, stagger);
}

function effectiveVideoCount(rec) {
  const own = Number(rec.videoCount);

  if (
    rec.videoCount !== "" &&
    Number.isFinite(own) &&
    own >= 1
  ) {
    return Math.min(50, Math.floor(own));
  }

  const g = Number(globalSettings.videoCount);

  return Number.isFinite(g) && g >= 1
    ? Math.min(50, Math.max(1, Math.floor(g)))
    : 10;
}

function effectiveWatchedDays(rec) {
  if (rec.watchedDays !== "") {
    return Math.max(
      0,
      Number(rec.watchedDays) || 0
    );
  }

  const g = Number(globalSettings.watchedDays);

  return Number.isFinite(g) && g >= 0
    ? Math.floor(g)
    : 7;
}

function effectiveApiKey(rec) {
  return rec.apiKey || globalSettings.apiKey;
}

function effectiveBrowser(rec) {
  const b =
    rec.browser && rec.browser !== "system"
      ? rec.browser
      : globalSettings.browser;

  return b || "system";
}

/* ------------------------------------------------------------------ */
/* YouTube Data API                                                    */
/* ------------------------------------------------------------------ */

const FETCH_TIMEOUT_MS = 12000;

/*
 * fetch with a hard timeout — a hung
 * connection must not stall a channel
 * forever (the single-flight lock would
 * block every later refresh).
 */
async function fetchWithTimeout(url) {
  const controller =
    new AbortController();

  const timer = setTimeout(
    () => controller.abort(),
    FETCH_TIMEOUT_MS
  );

  try {
    return await fetch(url, {
      signal: controller.signal
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(
        `request timed out after ${FETCH_TIMEOUT_MS}ms`
      );
    }

    /*
     * Node's fetch reports only "fetch
     * failed"; the useful DNS/TLS/connection
     * reason is in error.cause.
     */
    const cause = error.cause;
    const detail = cause
      ? [cause.code, cause.message]
          .filter(Boolean)
          .join(" ")
      : "";

    const wrapped = new Error(
      detail
        ? `fetch failed: ${detail}`
        : error.message
    );

    wrapped.cause = error;
    throw wrapped;
  } finally {
    clearTimeout(timer);
  }
}

/*
 * C) Global API spacing: a minimum gap
 * between calls to Google's servers —
 * boot bursts and simultaneous window
 * openings no longer fire dozens of
 * requests in the same second.
 */
const API_MIN_GAP_MS = 400;

let lastApiCallAt = 0;

async function throttleApi() {
  const wait =
    lastApiCallAt + API_MIN_GAP_MS -
    Date.now();

  if (wait > 0) {
    await new Promise((resolve) =>
      setTimeout(resolve, wait)
    );
  }

  lastApiCallAt = Date.now();
}

async function youtube(endpoint, params, apiKey) {
  await throttleApi();

  const url = new URL(
    `https://www.googleapis.com/youtube/v3/${endpoint}`
  );

  Object.entries(params).forEach(
    ([key, value]) => {
      url.searchParams.set(key, value);
    }
  );

  url.searchParams.set("key", apiKey);

  const response =
    await fetchWithTimeout(url);

  if (!response.ok) {
    const error = await response.text();

    throw new Error(
      `YouTube API ${response.status}: ${error}`
    );
  }

  return response.json();
}

async function getChannelMeta(rec) {
  const apiKey = effectiveApiKey(rec);

  if (!apiKey) {
    throw new Error(
      "API Key not configured (neither in the channel nor globally)."
    );
  }

  const params = {
    part: "snippet,statistics,contentDetails"
  };

  if (rec.channelId.startsWith("UC")) {
    params.id = rec.channelId;
  } else if (rec.channelId.startsWith("@")) {
    params.forHandle = rec.channelId;
  } else {
    params.forHandle = `@${rec.channelId}`;
  }

  const result = await youtube(
    "channels",
    params,
    apiKey
  );

  if (!result.items || !result.items.length) {
    throw new Error(
      "YouTube channel not found."
    );
  }

  const channel = result.items[0];

  rec.channelUC = channel.id;
  rekeyRecord(rec);

  rec.uploadsPlaylist =
    channel.contentDetails
      ?.relatedPlaylists
      ?.uploads || null;

  rec.avatarFetchedAt = Date.now();

  rec.channelName =
    channel.snippet?.title;

  const avatar =
    channel.snippet?.thumbnails?.medium
      ?.url ||
    channel.snippet?.thumbnails?.default
      ?.url;

  if (avatar && avatar !== rec.avatarUrl) {
    rec.avatarUrl = avatar;
    rec.avatarBase64 = null;
    rec.avatarBlobOk = false;
  }

  return channel;
}

function mapPlaylistItem(item) {
  const thumbs =
    item.snippet.thumbnails || {};

  const thumbnail =
    thumbs.maxres?.url ||
    thumbs.high?.url ||
    thumbs.medium?.url ||
    thumbs.default?.url;

  const videoId =
    item.snippet.resourceId?.videoId;

  if (!videoId || !thumbnail) {
    return null;
  }

  return {
    id: videoId,
    title: item.snippet.title,
    description:
      item.snippet.description || "",
    thumbnail,
    publishedAt:
      item.snippet.publishedAt,
    url: `https://www.youtube.com/watch?v=${videoId}`
  };
}

async function getVideos(rec, fetchCount) {
  const result = await youtube(
    "playlistItems",
    {
      part: "snippet",
      playlistId: rec.uploadsPlaylist,
      maxResults: String(
        fetchCount || effectiveVideoCount(rec)
      )
    },
    effectiveApiKey(rec)
  );

  return (result.items || [])
    .map(mapPlaylistItem)
    .filter(Boolean);
}

/*
 * ONE-TIME history import: paginates the
 * channel's uploads playlist up to 300
 * videos (6 pages × 50, 6 quota units),
 * so the dynamic windows start with
 * maximum accuracy from day one. Guarded
 * by rec.historyImported in the db — for
 * channels with fewer videos the
 * pagination simply ends earlier.
 */
async function importHistory(rec) {
  /*
   * Checkpointed: pages already fetched
   * survive a failure/crash — the next
   * attempt resumes from the failed page
   * instead of re-fetching everything.
   */
  const out = rec.importPartial || [];
  let pageToken =
    rec.importPageToken || null;

  for (let page = 0; page < 6; page += 1) {
    const params = {
      part: "snippet",
      playlistId: rec.uploadsPlaylist,
      maxResults: "50"
    };

    if (pageToken) {
      params.pageToken = pageToken;
    }

    const result = await youtube(
      "playlistItems",
      params,
      effectiveApiKey(rec)
    );

    for (const item of result.items || []) {
      const video = mapPlaylistItem(item);

      if (video) {
        out.push(video);
      }
    }

    pageToken = result.nextPageToken || null;

    /*
     * Checkpoint AFTER each page: the
     * partial list and the next page
     * token persist with the record, so
     * an interrupted import resumes.
     */
    rec.importPageToken = pageToken;
    rec.importPartial = out;

    if (!pageToken) {
      break;
    }
  }

  rec.importPageToken = null;
  rec.importPartial = null;

  return out;
}

/*
 * videos.list: up to 50 ids in ONE quota
 * unit — serves LIVE detection, Shorts
 * identification and upcoming premieres.
 */
async function getVideoDetails(rec, videos) {
  const ids = (videos || rec.videos)
    .slice(0, 50)
    .map((video) => video.id);

  if (!ids.length) {
    return {
      liveVideo: null,
      shorts: new Set(),
      upcoming: new Set()
    };
  }

  const result = await youtube(
    "videos",
    {
      part: "contentDetails,liveStreamingDetails",
      id: ids.join(",")
    },
    effectiveApiKey(rec)
  );

  let liveVideo = null;

  const shorts = new Set();
  const upcoming = new Set();

  const source = videos || rec.videos;

  for (const item of result.items || []) {
    const lsd = item.liveStreamingDetails;

    if (
      lsd?.scheduledStartTime &&
      !lsd?.actualStartTime
    ) {
      upcoming.add(item.id);
      continue;
    }

    if (
      lsd?.actualStartTime &&
      !lsd?.actualEndTime &&
      !liveVideo
    ) {
      liveVideo =
        source.find(
          (video) => video.id === item.id
        ) || null;
    }

    const seconds =
      isoDurationSeconds(
        item.contentDetails?.duration
      );

    /*
     * Shorts: comparing against the
     * configured max duration in minutes
     * (default 3 = the current YouTube
     * Shorts definition).
     */
    const mins =
      Number(rec.shortsMaxMinutes);

    const maxSeconds =
      (
        Number.isFinite(mins)
          ? Math.max(0, mins)
          : 3
      ) * 60;

    if (
      seconds > 0 &&
      seconds <= maxSeconds
    ) {
      shorts.add(item.id);
    }
  }

  return { liveVideo, shorts, upcoming };
}

function blobFile(prefix, key) {
  const digest = crypto
    .createHash("sha1")
    .update(String(key || "unknown"))
    .digest("hex");

  return path.join(
    BLOBS_DIR,
    `${prefix}-${digest}.b64`
  );
}

function avatarBlobFile(rec) {
  return blobFile(
    "avatar",
    rec.avatarUrl || recordKey(rec)
  );
}

function liveBlobFile(rec) {
  return blobFile(
    "live",
    rec.videoId || rec.liveUrl
  );
}

function readBlobFile(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (_) {
    return null;
  }
}

/*
 * One-time migration: older DB versions
 * embedded the base64 in db.json. Move it
 * to BLOBS_DIR and remember whether the
 * blob is safely persisted, so serialization
 * can keep the fallback only if it is not.
 */
function hydrateRecordBlob(rec, file, field, flag) {
  if (rec[field]) {
    try {
      fs.writeFileSync(file, rec[field], "utf8");
      rec[flag] = true;
      return true;
    } catch (error) {
      rec[flag] = false;

      log(
        `blob migration failed (${path.basename(file)}): ${error.message}`,
        "error"
      );

      return false;
    }
  }

  const stored = readBlobFile(file);

  if (stored) {
    rec[field] = stored;
    rec[flag] = true;
  }

  return false;
}

async function writeBlobFile(file, base64) {
  try {
    await fs.promises.writeFile(
      file,
      base64,
      "utf8"
    );

    return true;
  } catch (error) {
    log(
      `blob write failed (${path.basename(file)}): ${error.message}`,
      "error"
    );

    return false;
  }
}

/*
 * Remove old blob files that no current
 * record references. The 1-day grace period
 * protects a file that was just written by a
 * concurrent refresh.
 */
function cleanupOrphanBlobs() {
  const keep = new Set();

  for (const rec of db.channels.values()) {
    if (rec.avatarBase64) {
      keep.add(
        path.basename(avatarBlobFile(rec))
      );
    }
  }

  for (const rec of db.lives.values()) {
    if (rec.thumbBase64) {
      keep.add(
        path.basename(liveBlobFile(rec))
      );
    }
  }

  let removed = 0;

  try {
    for (const file of fs.readdirSync(BLOBS_DIR)) {
      if (
        !file.endsWith(".b64") ||
        keep.has(file)
      ) {
        continue;
      }

      const full = path.join(BLOBS_DIR, file);

      try {
        const age =
          Date.now() - fs.statSync(full).mtimeMs;

        if (age > DAY_MS) {
          fs.unlinkSync(full);
          removed += 1;
        }
      } catch (_) {}
    }
  } catch (_) {}

  if (removed) {
    log(
      `blob cleanup: removed ${removed} orphan file(s)`
    );
  }
}

async function downloadBase64(url) {
  await throttleApi();

  const response =
    await fetchWithTimeout(url);

  if (!response.ok) {
    throw new Error(
      `Failed to download image (HTTP ${response.status}).`
    );
  }

  const buffer = Buffer.from(
    await response.arrayBuffer()
  );

  return buffer.toString("base64");
}

/*
 * Thumbnail with a fallback chain:
 * the stored URL first, then the
 * YouTube id-based defaults (hq/mq) —
 * live VODs and fresh uploads can lose
 * their original resolutions, which
 * used to silently fall back to the
 * channel avatar.
 */
async function thumbBase64(rec, video) {
  if (rec.thumbCache?.has(video.id)) {
    return rec.thumbCache.get(video.id);
  }

  if (!rec.thumbCache) {
    rec.thumbCache = new Map();
  }

  const candidates = [
    video.thumbnail,
    `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`,
    `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`
  ].filter(Boolean);

  let lastError = null;

  for (const url of candidates) {
    try {
      const base64 =
        await downloadBase64(url);

      if (rec.thumbCache.size > 50) {
        const first =
          rec.thumbCache.keys().next()
            .value;
        rec.thumbCache.delete(first);
      }

      rec.thumbCache.set(
        video.id,
        base64
      );

      return base64;
    } catch (error) {
      lastError = error;
    }
  }

  /*
   * Visible diagnosis: the status will
   * show WHY the thumb failed instead of
   * silently showing the avatar.
   */
  rec.lastRenderError =
    `thumb download: ${lastError.message}`;

  throw lastError;
}

async function avatarBase64(rec) {
  if (rec.avatarBase64) {
    return rec.avatarBase64;
  }

  if (!rec.avatarUrl) {
    return null;
  }

  /*
   * Two attempts, 3s apart: transient
   * network failures (the common case)
   * heal themselves. Between attempts the
   * persisted avatar (if any) is NOT
   * touched — only a successful download
   * replaces it.
   */
  let lastError = null;

  for (
    let attempt = 0;
    attempt < 2;
    attempt += 1
  ) {
    try {
      const base64 =
        await downloadBase64(rec.avatarUrl);

      rec.avatarBase64 = base64;

      rec.avatarBlobOk = await writeBlobFile(
        avatarBlobFile(rec),
        base64
      );

      rec.lastRenderError = null;

      return rec.avatarBase64;
    } catch (error) {
      lastError = error;

      if (attempt === 0) {
        await new Promise((resolve) =>
          setTimeout(resolve, 3000)
        );
      }
    }
  }

  rec.lastRenderError =
    `avatar download: ${lastError.message}`;

  log(
    `failed to download avatar: ${lastError.message}`,
    "error"
  );

  /*
   * Remediation: fall back to the LAST
   * GOOD avatar (persisted in the db) so
   * a transient failure never blanks the
   * key — the stale image is better than
   * none until the next refresh cycle.
   */
  return rec.avatarBase64 || null;
}

/* ------------------------------------------------------------------ */
/* Channel refresh pipeline (single-flight)                            */
/* ------------------------------------------------------------------ */

function markWatched(rec, videoId) {
  if (!videoId || rec.watched.has(videoId)) {
    return;
  }

  rec.watched.add(videoId);

  /*
   * If the watched video is the current
   * live, the LIVE alert is consumed
   * immediately (no need to wait for the
   * next cycle to recompute isLive).
   */
  if (
    rec.liveVideo &&
    rec.liveVideo.id === videoId
  ) {
    rec.isLive = false;
  }

  if (rec.watched.size > MAX_WATCHED) {
    rec.watched = capWatched(
      rec.watched,
      MAX_WATCHED
    );
  }

  saveDb();
}

function unwatchedList(rec) {
  const days = effectiveWatchedDays(rec);

  const minTime =
    days > 0
      ? Date.now() - days * DAY_MS
      : 0;

  return rec.videos.filter((video) => {
    if (rec.watched.has(video.id)) {
      return false;
    }

    if (minTime > 0) {
      const published = new Date(
        video.publishedAt || 0
      ).getTime();

      if (published && published < minTime) {
        return false;
      }
    }

    return true;
  });
}

async function refreshChannel(rec) {
  if (rec.managedBy === "idle") {
    return;
  }

  if (rec.inflight) {
    return rec.inflight;
  }

  rec.inflight = (async () => {
    if (!effectiveApiKey(rec)) {
      log(
        `waiting for API key: ${rec.channelId}`
      );
      return;
    }

    try {
      /*
       * channels.list is only called when
       * needed: first resolution, missing
       * uploads playlist, or the avatar
       * refresh interval (global, in days)
       * has elapsed. This saves 1 quota
       * unit per cycle per channel.
       */
      const avatarDays = Math.max(
        1,
        Number(globalSettings.avatarDays) || 7
      );

      const metaStale =
        !rec.channelUC ||
        !rec.uploadsPlaylist ||
        !rec.avatarFetchedAt ||
        Date.now() - rec.avatarFetchedAt >
          avatarDays * DAY_MS;

      if (metaStale) {
        await getChannelMeta(rec);
      }

      /*
       * Every cycle fetches EVERYTHING
       * (uploads list + video details):
       * the cycle interval (refreshMinutes)
       * IS the freshness/economy knob —
       * no separate list-refresh policies.
       */
      let videos = null;

      if (rec.historyImported !== true) {
        /*
         * First cycle for this record (or
         * pre-feature record): import the
         * publish history once and feed it
         * straight into the pipeline.
         */
        videos = await importHistory(rec);

        rec.historyImported = true;

        const known = new Set(
          rec.publishTimes
        );

        for (const video of videos) {
          if (
            video.publishedAt &&
            !known.has(video.publishedAt)
          ) {
            rec.publishTimes.push(
              video.publishedAt
            );

            known.add(video.publishedAt);
          }
        }

        rec.publishTimes =
          rec.publishTimes.slice(-300);

        learnChannel(rec);

        if (
          rec.refreshMinutesAuto &&
          rec.learnConfidence === "high"
        ) {
          const auto =
            computeAutoIntervalMin(rec);

          if (auto) {
            rec.refreshMinutes = auto;
          }
        }
      } else {
        const fetchCount =
          rec.ignoreShorts
            ? Math.min(
                50,
                effectiveVideoCount(rec) * 3
              )
            : effectiveVideoCount(rec);

        videos = await getVideos(
          rec,
          fetchCount
        );
      }

      rec.listStale = false;
      rec.lastFetch = Date.now();

      const details =
        await getVideoDetails(
          rec,
          videos
        );

      const excluded = new Set([
        ...(rec.ignoreShorts
          ? details.shorts
          : []),
        ...details.upcoming
      ]);

      if (excluded.size) {
        const kept =
          videos.filter(
            (video) =>
              !excluded.has(video.id)
          );

        log(
          `excluded: ${details.shorts.size} shorts${rec.ignoreShorts ? "" : " (off)"}, ${details.upcoming.size} upcoming — kept ${kept.length} (target ${effectiveVideoCount(rec)}) [${rec.channelId}]`
        );

        videos = kept;
      }

      /*
       * Keyword exclusion (title or
       * description), case-insensitive.
       */
      const keywords =
        parseKeywordList(rec.ignoreKeywords);

      if (keywords.length) {
        const before = videos.length;

        videos = videos.filter(
          (video) => {
            const title =
              String(
                video.title || ""
              ).toLowerCase();

            const description =
              String(
                video.description || ""
              ).toLowerCase();

            return !keywords.some(
              (keyword) =>
                title.includes(keyword) ||
                description.includes(
                  keyword
                )
            );
          }
        );

        const removedKeywords =
          before - videos.length;

        if (removedKeywords > 0) {
          log(
            `excluded: ${removedKeywords} video(s) by keyword(s) [${rec.channelId}]`
          );
        }
      }

      videos = videos.slice(
        0,
        effectiveVideoCount(rec)
      );

      if (
        videos.length &&
        videos[0].id !== rec.latestTitleId
      ) {
        log(
          `new video [${rec.channelId}]: ${videos[0].title}`
        );
      }

      const prevIds = new Set(
        rec.videos.map((video) => video.id)
      );

      rec.videos = videos;
      rec.latestTitleId =
        videos[0]?.id || null;

      /*
       * Learning: register publish times of
       * videos that just entered the list,
       * re-derive windows and the
       * plugin-managed interval.
       */
      const fresh = videos.filter(
        (video) => !prevIds.has(video.id)
      );

      for (const video of fresh) {
        if (!video.publishedAt) {
          continue;
        }

        rec.publishTimes.push(
          video.publishedAt
        );

        if (rec.publishTimes.length > 300) {
          rec.publishTimes =
            rec.publishTimes.slice(-300);
        }
      }


      learnChannel(rec);

      if (
        rec.refreshMinutesAuto &&
        rec.learnConfidence === "high"
      ) {
        const auto =
          computeAutoIntervalMin(rec);

        if (auto) {
          rec.refreshMinutes = auto;
        }
      }

      /*
       * The hunt ends as soon as this
       * window instance catches a video.
       */
      const nowMs = Date.now();
      const wid = windowIdAt(rec, nowMs);

      if (wid && fresh.length) {
        rec.lastCatchWindowId = wid;
        rec.lastCatchAt = nowMs;
      }

      rec.liveVideo = details.liveVideo;

      /*
       * LIVE is an ALERT: it only counts
       * while the live video has not been
       * opened (marked watched). Once you
       * press to watch it, the alert is
       * consumed — the display falls back
       * to the normal mode/count, and the
       * badge only returns for the NEXT
       * live.
       */
      rec.isLive = Boolean(
        rec.liveVideo
      ) && !rec.watched.has(
        rec.liveVideo.id
      );

      if (rec.isLive) {
        log(
          `channel LIVE [${rec.channelId}]: ${rec.liveVideo.title}`
        );
      }

      rec.latestVideoUrl =
        rec.videos[0]?.url || null;
      rec.latestTitle =
        rec.videos[0]?.title || null;

      rec.failCount = 0;
      rec.lastError = null;
      saveDb();
    } catch (error) {
      rec.failCount += 1;
      rec.lastError = error.message;

      log(
        `error [${rec.channelId}] (attempt ${rec.failCount}): ${error.message}`,
        "error"
      );
    }

    notifyConsumers(rec);
  })();

  try {
    await rec.inflight;
  } finally {
    rec.inflight = null;
  }
}

function notifyConsumers(rec) {
  for (const [ctx, type] of rec.consumers) {
    const view = instances.get(ctx);

    if (!view) {
      continue;
    }

    /*
     * Each consumer renders independently —
     * one failing view must never block the
     * others.
     */
    try {
      if (type === "hub") {
        if (view.browsing) {
          renderHubView(view).catch(
            (error) =>
              log(
                `hub render failed (${ctx}): ${error.message}`,
                "error"
              )
          );
        } else {
          renderHubIdle(view).catch(
            (error) =>
              log(
                `hub idle render failed (${ctx}): ${error.message}`,
                "error"
              )
          );
        }
      } else if (!view.browsing) {
        renderButton(view).catch((error) =>
          log(
            `render failed (${ctx}): ${error.message}`,
            "error"
          )
        );
      }
    } catch (error) {
      log(
        `notify failed (${ctx}): ${error.message}`,
        "error"
      );
    }
  }
}

function refreshAllChannels() {
  for (const rec of db.channels.values()) {
    if (rec.consumers.size) {
      restartChannelTimer(rec);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Navigation lists                                                    */
/* ------------------------------------------------------------------ */

function getNavList(rec) {
  const unwatched =
    unwatchedList(rec);

  let list;

  if (rec.navMode === "new-only") {
    list = unwatched;
  } else {
    const rest =
      rec.videos.filter(
        (video) =>
          !unwatched.some(
            (item) => item.id === video.id
          )
      );

    list = [...unwatched, ...rest];
  }

  if (
    rec.livePriorityImage &&
    rec.liveVideo &&
    !rec.watched.has(rec.liveVideo.id)
  ) {
    list = [
      rec.liveVideo,
      ...list.filter(
        (video) =>
          video.id !== rec.liveVideo.id
      )
    ];
  }

  return list;
}

function navFooterText(rec, index) {
  const unwatched =
    unwatchedList(rec);

  if (rec.navMode === "new-only") {
    return `${index + 1} of ${unwatched.length}`;
  }

  const restCount =
    rec.videos.length -
    unwatched.length;

  if (index < unwatched.length) {
    return `*${index + 1} of ${unwatched.length}`;
  }

  return `${
    index - unwatched.length + 1
  } of ${restCount}`;
}

/* ---------- hub aggregation over records ---------- */

const HUB_NEWEST_MODES = [
  "newest-all",
  "newest-priority"
];

function isNewestHubMode(mode) {
  return HUB_NEWEST_MODES.includes(mode);
}

function hubRecords(view) {
  const list = hubChannelsList(view);
  const records = [];

  for (const id of list) {
    const rec = findRecord(id);

    if (
      rec &&
      rec.consumers.has(view.context)
    ) {
      records.push(rec);
    }
  }

  return records;
}

function orderedHubRecords(view) {
  const records = hubRecords(view);

  if (view.hubPress.endsWith("priority")) {
    const order = hubChannelsList(view);

    const indexOf = (rec) => {
      const id =
        normalizeChannelInput(
          rec.channelId
        );

      let i = order.indexOf(id);

      if (i === -1 && rec.channelUC) {
        i = order.indexOf(rec.channelUC);
      }

      return i === -1 ? 999 : i;
    };

    return records.sort(
      (a, b) => indexOf(a) - indexOf(b)
    );
  }

  return records.sort(
    (a, b) =>
      (b.unwatchedCount || 0) -
      (a.unwatchedCount || 0)
  );
}

function pickHubVideo(view) {
  const records =
    orderedHubRecords(view);

  const newest =
    isNewestHubMode(view.hubPress);

  const lives = records.filter(
    (rec) =>
      rec.livePriorityOpen &&
      rec.isLive &&
      rec.liveVideo
  );

  if (lives.length) {
    return {
      rec: lives[0],
      video: lives[0].liveVideo
    };
  }

  if (view.hubPress.endsWith("priority")) {
    for (const rec of records) {
      const unwatched =
        unwatchedList(rec);

      if (!unwatched.length) {
        continue;
      }

      return {
        rec,
        video: newest
          ? unwatched[0]
          : unwatched[unwatched.length - 1]
      };
    }

    return null;
  }

  let best = null;

  for (const rec of records) {
    for (const video of unwatchedList(rec)) {
      const t = new Date(
        video.publishedAt || 0
      ).getTime();

      if (
        !best ||
        (newest ? t > best.t : t < best.t)
      ) {
        best = { rec, video, t };
      }
    }
  }

  return best
    ? { rec: best.rec, video: best.video }
    : null;
}

/*
 * Navigation order follows the On press
 * rule:
 *  - "all" modes: all unwatched of the hub
 *    merged into ONE list sorted by
 *    publication (oldest first, or newest
 *    first for the newest-* modes);
 *  - "priority" modes: channel by channel,
 *    in the hub list order, each channel's
 *    oldest/newest first.
 * After the unwatched segment comes the
 * fallback (already watched) segment.
 */
function hubNavList(view) {
  const records =
    orderedHubRecords(view);

  const newest =
    isNewestHubMode(view.hubPress);

  const entries = [];

  const byPublished = (a, b) =>
    newest
      ? Date.parse(
          b.video.publishedAt || 0
        ) -
        Date.parse(
          a.video.publishedAt || 0
        )
      : Date.parse(
          a.video.publishedAt || 0
        ) -
        Date.parse(
          b.video.publishedAt || 0
        );

  const collect =
    (rec, unwatched) => {
      for (const video of unwatched) {
        entries.push({ video, rec });
      }
    };

  if (view.hubPress.endsWith("priority")) {
    for (const rec of records) {
      const unwatched =
        unwatchedList(rec);

      // playlist order is newest → oldest
      const ordered = newest
        ? unwatched
        : [...unwatched].reverse();

      collect(rec, ordered);
    }
  } else {
    const merged = [];

    for (const rec of records) {
      for (const video of unwatchedList(rec)) {
        merged.push({ video, rec });
      }
    }

    merged.sort(byPublished);

    for (const entry of merged) {
      entries.push(entry);
    }
  }

  const starredCount = entries.length;

  for (const rec of records) {
    const unwatched = new Set(
      unwatchedList(rec).map((v) => v.id)
    );

    for (const video of rec.videos) {
      if (!unwatched.has(video.id)) {
        entries.push({ video, rec });
      }
    }
  }

  const liveEntries = records
    .filter(
      (rec) =>
        rec.livePriorityOpen &&
        rec.isLive &&
        rec.liveVideo
    )
    .map((rec) => ({
      video: rec.liveVideo,
      rec,
      live: true
    }));

  view.hubStarCount = starredCount;
  view.hubLiveCount = liveEntries.length;

  return [...liveEntries, ...entries];
}

function hubNavFooterText(view, index) {
  const liveCount =
    view.hubLiveCount || 0;

  const starred =
    view.hubStarCount || 0;

  if (index < liveCount) {
    return `LIVE ${index + 1}/${liveCount}`;
  }

  const i = index - liveCount;

  if (i < starred) {
    return `*${i + 1} of ${starred}`;
  }

  const restCount =
    (view.hubNavTotal || 0) -
    liveCount -
    starred;

  return `${i - starred + 1} of ${restCount}`;
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function statusText(rec) {
  if (rec.isLive) {
    return "LIVE";
  }

  if (!rec.showCount) {
    return "";
  }

  if (rec.unwatchedCount > 0) {
    return `${rec.unwatchedCount} New`.slice(
      0,
      16
    );
  }

  /*
   * Nothing new: the configured idle
   * title (the Studio custom title cannot
   * be restored by the plugin once it has
   * written to the footer).
   */
  return rec.idleTitle || "";
}

function pickDisplayVideo(rec) {
  const unwatched =
    unwatchedList(rec);

  rec.unwatchedCount =
    unwatched.length;

  if (
    rec.livePriorityImage &&
    rec.isLive &&
    rec.liveVideo
  ) {
    return rec.liveVideo;
  }

  if (rec.displayMode === "avatar") {
    return null;
  }

  if (rec.displayMode === "unwatched") {
    return unwatched.length
      ? unwatched[unwatched.length - 1]
      : null;
  }

  return rec.videos[0] || null;
}

let titleApiMissing = false;

async function setFooterText(view, text) {
  if (typeof $UD.setTitle !== "function") {
    if (!titleApiMissing) {
      titleApiMissing = true;

      log(
        "$UD.setTitle not available — update libs/plugin-common-node",
        "error"
      );
    }

    return;
  }

  if (view.lastFooterText === text) {
    return;
  }

  if (text === "" && !view.hasSetFooter) {
    return;
  }

  view.hasSetFooter = true;
  view.lastFooterText = text;

  try {
    await $UD.setTitle(
      view.context,
      text
    );

    /*
     * A title change may make Studio repaint
     * the key icon; force the next hub image
     * send even when the thumb itself did not
     * change.
     */
    view.hubImageKey = null;

    log(`footer set: "${text}"`);
  } catch (error) {
    log(
      `setTitle failed: ${error.message}`,
      "error"
    );
  }
}

/*
 * D) Stale-data indicator: when the last
 * successful fetch is older than twice
 * the expected interval, the footer gets
 * a "!" prefix — visible sign of quota
 * exhaustion, network issues or a dead
 * key before opening the PI.
 */
function staleDataPrefix(rec) {
  if (!rec.lastFetch) {
    return "";
  }

  const intervalMin = Math.max(
    MIN_INTERVAL_MIN,
    Number(rec.refreshMinutes) ||
      DEFAULT_INTERVAL_MIN
  );

  if (
    Date.now() - rec.lastFetch >
    intervalMin * 2 * 60 * 1000
  ) {
    return "! ";
  }

  return "";
}

async function renderButton(view) {
  const rec = view.rec;

  if (!rec) {
    return;
  }

  try {
    const video =
      pickDisplayVideo(rec);

    let image = null;

    if (video) {
      image = await thumbBase64(
        rec,
        video
      );
    }

    if (!image) {
      image = await avatarBase64(rec);
    }

    /*
     * Footer: normal status; when there is
     * no image at all and a known error,
     * show "!" so the key asks for attention.
     */
    let footer =
      statusText(rec) ||
      (!image && rec.lastError
        ? "!"
        : "");

    const stalePrefix =
      staleDataPrefix(rec);

    if (
      stalePrefix &&
      !footer.startsWith("!")
    ) {
      footer = (
        stalePrefix + footer
      ).slice(0, 16);
    }

    await setFooterText(view, footer);

    /*
     * Icon LAST (user icons re-render on
     * title change). When there is no image,
     * do NOT send an empty icon — a blank
     * overrides the host's "?" placeholder
     * with black; leaving it untouched keeps
     * the "?" visible.
     */
    if (image) {
      await $UD.setBaseDataIcon(
        view.context,
        `data:image/jpeg;base64,${image}`,
        ""
      );

      rec.lastRenderError = null;
    }
  } catch (error) {
    rec.lastRenderError =
      `render: ${error.message}`;

    log(
      `render error: ${error.message}`,
      "error"
    );
  }
}

async function renderEncoder(view) {
  const rec = view.rec;

  if (!rec) {
    return;
  }

  const list = getNavList(rec);

  const video =
    list[view.encoderIndex];

  if (!video) {
    await renderButton(view);
    return;
  }

  try {
    const image = await thumbBase64(
      rec,
      video
    );

    await setFooterText(
      view,
      navFooterText(
        rec,
        view.encoderIndex
      )
    );

    await $UD.setBaseDataIcon(
      view.context,
      `data:image/jpeg;base64,${image}`,
      ""
    );
  } catch (error) {
    log(
      `encoder render error: ${error.message}`,
      "error"
    );
  }
}

/*
 * Hub idle image:
 *  - "video" (default): thumb of the FIRST
 *    video of the navigation list (which
 *    follows the On press rule);
 *  - "last": keep the last browsed video;
 *  - "none": do not touch the image — a
 *    user-defined icon on the key stays.
 */
/*
 * Hub surface (idle state):
 *  - KNOB ("dial"): follows the Idle image
 *    option — first video of the list, or
 *    keep the last browsed (freeze).
 *  - BUTTON ("key"): shows the video the
 *    On press (button) rule would open.
 *    Nothing new → no image is sent, so
 *    the Studio icon (user-defined or
 *    default) stays.
 */
/*
 * Sends the user-configured fallback
 * image (data URL). Returns false when
 * none is configured.
 */
async function sendHubImage(view, data, text) {
  if (!data) {
    return false;
  }

  const key = crypto
    .createHash("sha1")
    .update(String(data))
    .digest("hex") +
    "|" +
    String(text || "");

  if (view.hubImageKey === key) {
    return false;
  }

  await $UD.setBaseDataIcon(
    view.context,
    data,
    text || ""
  );

  view.hubImageKey = key;
  return true;
}

async function sendConfiguredImage(view) {
  if (!view.hubIcon) {
    return false;
  }

  await sendHubImage(
    view,
    view.hubIcon,
    ""
  );

  return true;
}

async function renderHubIdle(view) {
  await renderHubView(view);

  if (view.controller === "dial") {
    if (view.hubIdleImage === "last") {
      return;
    }

    /*
     * "Configured image": idle shows the
     * image set in the PI (no Studio icon —
     * it would take absolute precedence).
     * Pressing at idle opens the first
     * video of the list.
     */
    if (view.hubIdleImage === "image") {
      await sendConfiguredImage(view);
      return;
    }

    /*
     * "First new": thumb of the first
     * unwatched video when there is one;
     * with nothing new, the Custom image.
     */
    if (view.hubIdleImage === "new") {
      const list = hubNavList(view);

      let entry = null;

      if (view.hubStarCount > 0) {
        entry =
          list[view.hubLiveCount || 0] ||
          null;
      }

      if (!entry) {
        await sendConfiguredImage(view);
        return;
      }

      try {
        const image = await thumbBase64(
          entry.rec,
          entry.video
        );

        await sendHubImage(
          view,
          `data:image/jpeg;base64,${image}`,
          ""
        );
      } catch (error) {
        log(
          `hub idle thumb failed: ${error.message}`,
          "error"
        );

        await sendConfiguredImage(view);
      }

      return;
    }

    const list = hubNavList(view);
    const entry = list[0];

    if (!entry) {
      return;
    }

    try {
      const image = await thumbBase64(
        entry.rec,
        entry.video
      );

      await sendHubImage(
        view,
        `data:image/jpeg;base64,${image}`,
        ""
      );
    } catch (error) {
      log(
        `hub idle image error: ${error.message}`,
        "error"
      );
    }

    return;
  }

  /*
   * Button hub image (hubButtonImage):
   *  - "list" (default): first video of
   *    the navigation list (On press
   *    order; fallback segment keeps it
   *    non-empty even with 0 new);
   *  - "new": first NEW (unwatched) video
   *    of the list — falls back to "list"
   *    when there is nothing new;
   *  - "icon": never touch the image —
   *    the Studio icon (user-defined or
   *    default) always stays.
   */
  if (view.hubButtonImage === "icon") {
    if (await sendConfiguredImage(view)) {
      const t = "configured image";

      if (view.hubImageLogged !== t) {
        view.hubImageLogged = t;
        log(
          `hub button image: ${t} [${view.context}]`
        );
      }
    }

    return;
  }

  const list = hubNavList(view);

  let entry = null;

  if (view.hubButtonImage === "list") {
    /*
     * "First video": only the live or
     * first NEW video the press would
     * open. A watched fallback must never
     * become the button image — with
     * nothing live/new, use the configured
     * image (or keep the Studio icon).
     */
    if (
      view.hubLiveCount > 0 ||
      view.hubStarCount > 0
    ) {
      entry = list[0] || null;
    }

    if (!entry) {
      const sent =
        await sendConfiguredImage(view);

      const chosenTitle = sent
        ? "no live/new — configured image"
        : "no live/new — icon stays";

      if (
        view.hubImageLogged !==
        chosenTitle
      ) {
        view.hubImageLogged =
          chosenTitle;

        log(
          `hub button image: ${chosenTitle} [${view.context}]`
        );
      }

      return;
    }
  }

  if (view.hubButtonImage === "new") {
    /*
     * "First new": only when there IS a
     * new video. With nothing new, NO image
     * is sent — the user-defined key icon
     * (or the Studio placeholder) stays.
     */
    if (view.hubStarCount > 0) {
      entry =
        list[view.hubLiveCount || 0] ||
        null;
    }

    if (!entry) {
      /*
       * Nothing new: show the configured
       * fallback image when there is one.
       */
      const sent =
        await sendConfiguredImage(view);

      const chosenTitle = sent
        ? "no new — configured image"
        : "no new — icon stays";

      if (
        view.hubImageLogged !==
        chosenTitle
      ) {
        view.hubImageLogged =
          chosenTitle;

        log(
          `hub button image: ${chosenTitle} [${view.context}]`
        );
      }

      return;
    }
  }

  /*
   * Log only when the chosen video changes
   * — otherwise every channel cycle would
   * repeat the same line for every hub.
   */
  const chosenTitle = entry
    ? entry.video.title
    : "nothing to show";

  if (view.hubImageLogged !== chosenTitle) {
    view.hubImageLogged = chosenTitle;

    log(
      `hub button image: ${chosenTitle} [${view.context}]`
    );
  }

  if (!entry) {
    return;
  }

  let image = null;

  try {
    image = await thumbBase64(
      entry.rec,
      entry.video
    );
  } catch (error) {
    log(
      `hub button thumb failed: ${error.message}`,
      "error"
    );
  }

  if (!image) {
    try {
      image = await avatarBase64(entry.rec);
    } catch (error) {
      log(
        `hub button avatar failed: ${error.message}`,
        "error"
      );
    }
  }

  if (image) {
    await sendHubImage(
      view,
      `data:image/jpeg;base64,${image}`,
      ""
    );
  }
}

async function renderHubView(view) {
  const records =
    hubRecords(view);

  const total = records.reduce(
    (sum, rec) =>
      sum + (rec.unwatchedCount || 0),
    0
  );

  const anyLive = records.some(
    (rec) => rec.isLive
  );

  const text = anyLive
    ? "LIVE"
    : total > 0
      ? `${total} New`
      : view.hubIdleTitle || "";

  await setFooterText(
    view,
    text.slice(0, 16)
  );
}

async function renderEncoderHub(view) {
  const list = hubNavList(view);

  view.hubNavTotal = list.length;

  const entry =
    list[view.encoderIndex];

  if (!entry) {
    await renderHubView(view);
    return;
  }

  try {
    const image = await thumbBase64(
      entry.rec,
      entry.video
    );

    await setFooterText(
      view,
      hubNavFooterText(
        view,
        view.encoderIndex
      )
    );

    await sendHubImage(
      view,
      `data:image/jpeg;base64,${image}`,
      ""
    );
  } catch (error) {
    log(
      `hub encoder render error: ${error.message}`,
      "error"
    );
  }
}

function refreshHubs() {
  for (const view of instances.values()) {
    if (view.isHub) {
      if (view.browsing) {
        renderHubView(view);
      } else {
        renderHubIdle(view);
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Browsing / idle                                                     */
/* ------------------------------------------------------------------ */

function resetBrowsing(view) {
  view.browsing = false;

  if (view.idleTimer) {
    clearTimeout(view.idleTimer);
    view.idleTimer = null;
  }
}

function scheduleIdle(view) {
  if (view.idleTimer) {
    clearTimeout(view.idleTimer);
    view.idleTimer = null;
  }

  const idleSec = view.isHub
    ? view.hubIdleSeconds ?? 30
    : view.rec?.idleSeconds ?? 30;

  if (idleSec <= 0) {
    return;
  }

  view.idleTimer = setTimeout(
    () => finishBrowsing(view),
    idleSec * 1000
  );
}

async function finishBrowsing(view) {
  view.browsing = false;
  view.idleTimer = null;

  log(
    `knob idle — returning to default (${
      view.isHub
        ? view.hubIdleSeconds ?? 30
        : view.rec?.idleSeconds ?? 30
    } s)`
  );

  if (view.isHub) {
    await renderHubIdle(view);
    return;
  }

  await renderButton(view);
}

/* ------------------------------------------------------------------ */
/* Automation (speed / like / fullscreen)                              */
/* ------------------------------------------------------------------ */

const FULLSCREEN_DELAY_MS = 2600;
const SPEED_KEY_DELAY_MS = 4000;
const AUTO_LIKE_DELAY_MS = 4600;

/*
 * Windows key injection. Uses user32 keybd_event
 * for Shift+Period / Shift+Comma, which is the
 * YouTube speed shortcut. No third-party tools.
 */
function sendWindowsSpeedKeys(count, faster) {
  const vk = faster ? "0xBE" : "0xBC";
  const script = `
$src = @"
using System;
using System.Runtime.InteropServices;
public class YtFlowKeys {
  [DllImport("user32.dll")]
  public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
}
"@
Add-Type $src
for ($i = 0; $i -lt ${count}; $i++) {
  [YtFlowKeys]::keybd_event(0x10, 0, 0, [UIntPtr]::Zero)
  [YtFlowKeys]::keybd_event(${vk}, 0, 0, [UIntPtr]::Zero)
  [YtFlowKeys]::keybd_event(${vk}, 0, 2, [UIntPtr]::Zero)
  [YtFlowKeys]::keybd_event(0x10, 0, 2, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 200
}
`;

  execFile(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { timeout: 15000, windowsHide: true },
    (error) => {
      if (error) {
        log(
          `playback speed hotkeys failed: ${error.message}`,
          "error"
        );
        return;
      }

      log(
        `playback speed: sent "${faster ? ">" : "<"}" x${count} (Windows)`
      );
    }
  );
}

function sendWindowsFullscreen() {
  const script =
    "Add-Type -AssemblyName System.Windows.Forms; " +
    "[System.Windows.Forms.SendKeys]::SendWait('f')";

  execFile(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { timeout: 5000, windowsHide: true },
    (error) => {
      if (error) {
        log(
          `fullscreen hotkey failed: ${error.message}`,
          "error"
        );
        return;
      }

      log("fullscreen: sent f (Windows)");
    }
  );
}

function applyPlaybackSpeed(rec) {
  const presses = Math.round(
    ((rec.playbackSpeed || 1) - 1) / 0.25
  );

  if (!presses) {
    return;
  }

  if (!CAPABILITIES.speedControl) {
    log(
      unsupportedAutomation(
        "playback speed automation"
      ),
      "error"
    );
    return;
  }

  const key = presses > 0 ? ">" : "<";
  const count = Math.abs(presses);

  setTimeout(() => {
    if (IS_WINDOWS) {
      sendWindowsSpeedKeys(count, presses > 0);
      return;
    }

    const script =
      'tell application "System Events" to ' +
      `repeat ${count} times
  keystroke "${key}"
  delay 0.2
end repeat`;

    try {
      spawn(
        "osascript",
        ["-e", script],
        { detached: true, stdio: "ignore" }
      ).unref();

      log(
        `playback speed: sent "${key}" x${count} (target ${rec.playbackSpeed}x)`
      );
    } catch (error) {
      log(
        `playback speed hotkeys failed: ${error.message}`,
        "error"
      );
    }
  }, SPEED_KEY_DELAY_MS);
}

const AUTO_LIKE_MAX_ATTEMPTS = 7;
const AUTO_LIKE_RETRY_MS = 2000;
const TAB_TIMEOUT_MS = 2500;

function buildTargetScripts(js, target) {
  const appName =
    target && CHROMIUM_BROWSERS[target.browser];

  const chromiumTarget =
    appName &&
    Number.isFinite(target.windowId) &&
    Number.isFinite(target.tabId);

  const safariTarget =
    target &&
    target.browser === "safari" &&
    Number.isFinite(target.windowId) &&
    Number.isFinite(target.tabIndex);

  return {
    chromiumScript: chromiumTarget
      ? chromiumTargetScript(
          appName,
          target.windowId,
          target.tabId,
          js
        )
      : null,
    safariScript: safariTarget
      ? 'tell application "Safari"\n' +
        "try\n" +
        `set t to tab ${target.tabIndex} of window id ${target.windowId}\n` +
        `set r to do JavaScript "${js}" in t\n` +
        "return r\n" +
        "end try\n" +
        "end tell"
      : null
  };
}

function buildLikeJs(videoId) {
  return (
    "(()=>{" +
    `if(!location.href.includes('${videoId}'))return 'wrong-tab';` +
    "const b=document.querySelector('like-button-view-model button');" +
    "if(!b)return 'not-found';" +
    "if(b.getAttribute('aria-pressed')!=='true'){b.click();return 'liked'}" +
    "return 'already liked'})()"
  );
}

function runAutoLikeJs(attempt, videoId, target) {
  const count = attempt || 0;

  const js = buildLikeJs(videoId);

  const {
    chromiumScript,
    safariScript
  } = buildTargetScripts(js, target);

  if (!chromiumScript && !safariScript) {
    log(
      "auto like: no targeted browser tab",
      "error"
    );
    return;
  }

  const chromiumLabel =
    (target &&
      CHROMIUM_BROWSERS[target.browser]) ||
    "Chromium";

  const runOne = (which, script) =>
    new Promise((resolve) => {
      if (!script) {
        resolve(null);
        return;
      }

      execFile(
        "osascript",
        ["-e", script],
        { timeout: TAB_TIMEOUT_MS },
        (error, stdout) => {
          if (error) {
            log(
              `auto like error (${which}): ${String(error.message).split("\n")[0]}`,
              "error"
            );
            resolve(null);
            return;
          }

          resolve(String(stdout).trim());
        }
      );
    });

  (async () => {
    const chromiumResult =
      await runOne(
        chromiumLabel,
        chromiumScript
      );

    if (
      chromiumResult === "liked" ||
      chromiumResult === "already liked"
    ) {
      log(
        `auto like (${chromiumLabel}): ${chromiumResult}`
      );
      return;
    }

    const safariResult =
      await runOne("Safari", safariScript);

    if (
      safariResult === "liked" ||
      safariResult === "already liked"
    ) {
      log(`auto like (Safari): ${safariResult}`);
      return;
    }

    if (count < AUTO_LIKE_MAX_ATTEMPTS) {
      setTimeout(
        () =>
          runAutoLikeJs(
            count + 1,
            videoId,
            target
          ),
        AUTO_LIKE_RETRY_MS
      );
      return;
    }

    log(
      "auto like: could not reach the video tab after all attempts",
      "error"
    );
  })();
}

function applyAutoLike(rec, url, target) {
  if (!rec.autoLike) {
    return;
  }

  const match = String(url || "").match(
    /[?&]v=([\w-]{11})/
  );

  if (!match) {
    return;
  }

  if (!CAPABILITIES.domAutomation) {
    log(
      unsupportedAutomation("auto like"),
      "error"
    );
    return;
  }

  if (!target || !target.browser) {
    log(
      "auto like: no targeted browser tab",
      "error"
    );
    return;
  }

  if (target.unsupported) {
    log(
      `auto like: ${target.browser} does not support JavaScript automation; skipped`,
      "error"
    );
    return;
  }

  setTimeout(() => {
    runAutoLikeJs(0, match[1], target);
  }, AUTO_LIKE_DELAY_MS);
}

/*
 * Video quality: applied through the
 * player's settings menu via JavaScript
 * (the same macOS bridge as Auto like).
 * "auto" leaves the choice to YouTube;
 * otherwise the closest available
 * quality is picked when the exact one
 * does not exist for the video.
 *
 * The menu interaction is ASYNC, but
 * AppleScript only returns the SYNCHRONOUS
 * evaluation result — so the outcome is
 * written to window.__ytflowQ and the
 * plugin polls it: 'done' short-circuits
 * without touching the menu again,
 * ':err' stops the retries, and
 * 'scheduled'/'busy' mean "try again".
 */
const QUALITY_APPLY_DELAY_MS = 4000;
const QUALITY_MAX_ATTEMPTS = 10;
const QUALITY_RETRY_MS = 2500;

function buildQualityJs(videoId, qualityTarget) {
  const pickerSource = pickQualityOption
    .toString()
    .replace(/\n\s*/g, " ");

  return (
    "(()=>{" +
    `const pickQuality=${pickerSource};` +
    /*
     * The :v3 token invalidates state left by
     * older builds in a reused tab (macOS
     * focuses the existing tab instead of
     * reloading) — the automation must re-run
     * fully, not trust stale tokens.
     */
    `const T='${videoId}:${qualityTarget.height}:${qualityTarget.marker || ""}:v3';` +
    "if(window.__ytflowQ===T)return 'done';" +
    "if(window.__ytflowQ&&window.__ytflowQ.indexOf(':fallback')!==-1)return window.__ytflowQ;" +
    "if(window.__ytflowQ&&window.__ytflowQ.indexOf(':set:')!==-1)return window.__ytflowQ;" +
    "if(window.__ytflowQ&&window.__ytflowQ.indexOf(':err')!==-1)return window.__ytflowQ;" +
    `if(!location.href.includes('${videoId}'))return 'wrong-tab';` +
    "if(!document.querySelector('video'))return 'no-video';" +
    "if(window.__ytflowBusy===T)return 'busy';" +
    "window.__ytflowBusy=T;" +
    "const sleep=ms=>new Promise(r=>setTimeout(r,ms));" +
    "(async()=>{" +
    "try{" +
    "await sleep(300);" +
    "const btn=document.querySelector('.ytp-settings-button');" +
    "if(!btn){window.__ytflowQ=T+':err:no-settings';return;}" +
    "if(btn.getAttribute('aria-expanded')==='true'){btn.click();await sleep(250);}" +
    "btn.click();await sleep(300);" +
    "const lower=s=>(s||'').toLowerCase();" +
    "const readPanel=()=>{const ps=[...document.querySelectorAll('.ytp-panel-menu')];const el=ps[ps.length-1];return {el:el,items:el?[...el.querySelectorAll('.ytp-menuitem')]:[]};};" +
    "const isAuto=s=>lower(s).indexOf('auto')!==-1||lower(s).indexOf('automático')!==-1;" +
    "const isQualityItem=s=>['144p','240p','360p','480p','720p','1080p'].some(h=>lower(s).indexOf(h)!==-1);" +
    "const withoutQualityLabel=items=>items.filter(i=>lower(i.textContent).indexOf('qualidade')===-1&&lower(i.textContent).indexOf('quality')===-1);" +
    "const isQualityPanel=p=>{const opts=withoutQualityLabel(p.items);return opts.some(i=>isAuto(i.textContent))&&opts.some(i=>isQualityItem(i.textContent));};" +
    "const waitFor=async(fn,ms)=>{const start=Date.now();for(;;){const v=fn();if(v)return v;if(Date.now()-start>ms)return null;await sleep(200);}};" +
    "let panel=await waitFor(()=>{const p=readPanel();return p.items.length?p:null;},3000);" +
    "for(let attempt=0;attempt<3;attempt++){" +
    "if(!panel||isQualityPanel(panel))break;" +
    "const q=panel.items.find(i=>lower(i.textContent).indexOf('qualidade')!==-1||lower(i.textContent).indexOf('quality')!==-1);" +
    "if(q){q.click();panel=await waitFor(()=>{const p=readPanel();return isQualityPanel(p)?p:null;},5000);break;}" +
    "const back=document.querySelector('.ytp-settings-menu .ytp-panel-back-button')||document.querySelector('.ytp-settings-menu [aria-label=Voltar]')||document.querySelector('.ytp-settings-menu [aria-label=Back]');" +
    "if(back){back.click();await sleep(400);panel=readPanel();continue;}" +
    "break;" +
    "}" +
    "if(!panel||!isQualityPanel(panel)){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));window.__ytflowQ=T+':err:no-quality-menu';return;}" +
    "const opts=withoutQualityLabel(panel.items);" +
    "const numOf=s=>{let n='';for(const c of s){if(c>='0'&&c<='9')n+=c;else if(n)break;}return n?+n:null;};" +
    `const target=${JSON.stringify(qualityTarget).replace(/"/g, "'")};` +
    "const nums=opts.map(o=>({m:o,p:numOf(o.textContent),t:lower(o.textContent)})).filter(o=>o.p!==null);" +
    "const picked=pickQuality(nums.map(o=>({height:o.p,text:o.t})),target);" +
    "const pick=picked?nums[picked.index]:null;" +
    "const fallback=picked&&picked.fallback?pick.p:null;" +
    "if(!pick){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));window.__ytflowQ=T+':err:no-match';return;}" +
    "if(pick.m.getAttribute('aria-checked')==='true'){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));window.__ytflowQ=fallback?T+':fallback:'+fallback:T+':set:'+(pick.p||'auto');return;}" +
    "pick.m.click();await sleep(250);" +
    "document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));" +
    "window.__ytflowQ=fallback?T+':fallback:'+fallback:T+':set:'+(pick.p||'auto');" +
    "}catch(e){try{window.__ytflowQ=T+':err:'+((e&&e.message)||'x');}catch(_){}document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));}" +
    "window.__ytflowBusy='';" +
    "})();" +
    "return 'scheduled';" +
    "})()"
  );
}

function runQualityJs(
  attempt,
  videoId,
  qualityTarget,
  target,
  rec
) {
  const count = attempt || 0;

  if (rec) {
    rec.qualityStatus = {
      at: Date.now(),
      attempt: count,
      target: qualityTarget,
      browser: target ? target.browser : null,
      chromium: null,
      safari: null,
      final: "running"
    };
  }

  const js = buildQualityJs(
    videoId,
    qualityTarget
  );

  const {
    chromiumScript,
    safariScript
  } = buildTargetScripts(js, target);

  if (!chromiumScript && !safariScript) {
    if (rec) {
      rec.qualityStatus.final = "no-target";
    }

    log(
      "video quality: no targeted browser tab",
      "error"
    );
    return;
  }

  const chromiumLabel =
    (target &&
      CHROMIUM_BROWSERS[target.browser]) ||
    "Chromium";

  const runOne = (which, script) =>
    new Promise((resolve) => {
      if (!script) {
        resolve(null);
        return;
      }

      execFile(
        "osascript",
        ["-e", script],
        { timeout: TAB_TIMEOUT_MS },
        (error, stdout) => {
          if (error) {
            log(
              `video quality error (${which}): ${String(error.message).split("\n")[0]}`,
              "error"
            );
            resolve(null);
            return;
          }

          resolve(String(stdout).trim());
        }
      );
    });

  const isDone = (r) =>
    r === "done" ||
    (typeof r === "string" &&
      r.indexOf(":set:") !== -1);

  /*
   * A Premium/60fps target that is not offered
   * for this video settles on plain 1080p. That
   * is a SUCCESS with a documented downgrade,
   * not a transient failure to retry.
   */
  const isFallback =
    (r) =>
      typeof r === "string" &&
      r.indexOf(":fallback") !== -1;

  const isSettled = (r) =>
    isDone(r) || isFallback(r);

  const settleLog = (which, result) =>
    isFallback(result)
      ? `video quality (${which}): ${result} (Premium/60fps unavailable, used plain quality)`
      : `video quality (${which}): ${result}`;

  (async () => {
    const chromiumResult =
      await runOne(
        chromiumLabel,
        chromiumScript
      );

    if (rec) {
      rec.qualityStatus.chromium = chromiumResult;
    }

    if (isSettled(chromiumResult)) {
      if (rec) {
        rec.qualityStatus.final = isFallback(
          chromiumResult
        )
          ? "fallback"
          : "done";
      }

      log(
        settleLog(
          chromiumLabel,
          chromiumResult
        )
      );
      return;
    }

    if (chromiumResult) {
      log(
        `video quality (${chromiumLabel}): ${chromiumResult}`
      );
    }

    const safariResult =
      await runOne("Safari", safariScript);

    if (rec) {
      rec.qualityStatus.safari = safariResult;
    }

    if (isSettled(safariResult)) {
      if (rec) {
        rec.qualityStatus.final = isFallback(
          safariResult
        )
          ? "fallback"
          : "done";
      }

      log(settleLog("Safari", safariResult));
      return;
    }

    if (safariResult) {
      log(
        `video quality (Safari): ${safariResult}`
      );
    }

    /*
     * Every unsettled result (slow menu, submenu
     * not rendered yet, wrong tab, player not
     * ready) is RETRYABLE — YouTube renders the
     * quality panel asynchronously and a single
     * transient hiccup must never be terminal.
     */
    if (count < QUALITY_MAX_ATTEMPTS) {
      if (rec) {
        rec.qualityStatus.final = "retrying";
      }

      setTimeout(
        () =>
          runQualityJs(
            count + 1,
            videoId,
            qualityTarget,
            target,
            rec
          ),
        QUALITY_RETRY_MS
      );
      return;
    }

    if (rec) {
      rec.qualityStatus.final = "failed";
    }

    log(
      `video quality: could not be set after ${QUALITY_MAX_ATTEMPTS + 1} attempts (last: ${chromiumLabel}=${chromiumResult} Safari=${safariResult})`,
      "error"
    );
  })();
}

function applyVideoQuality(rec, url, browserTarget) {
  if (
    !rec.videoQuality ||
    rec.videoQuality === "auto"
  ) {
    return;
  }

  const match = String(url || "").match(
    /[?&]v=([\w-]{11})/
  );

  if (!match) {
    return;
  }

  if (!CAPABILITIES.domAutomation) {
    log(
      unsupportedAutomation("video quality automation"),
      "error"
    );
    return;
  }

  const qualityTarget = parseQualityTarget(
    rec.videoQuality
  );

  if (!qualityTarget.height) {
    return;
  }

  if (!browserTarget || !browserTarget.browser) {
    rec.qualityStatus = {
      at: Date.now(),
      target: qualityTarget,
      browser: null,
      final: "no-target"
    };

    log(
      `video quality: no targeted browser tab (${rec.channelId})`,
      "error"
    );
    return;
  }

  if (browserTarget.unsupported) {
    rec.qualityStatus = {
      at: Date.now(),
      target: qualityTarget,
      browser: browserTarget.browser,
      final: "unsupported"
    };

    log(
      `video quality: ${browserTarget.browser} does not support JavaScript automation; skipped`,
      "error"
    );
    return;
  }

  setTimeout(() => {
    runQualityJs(
      0,
      match[1],
      qualityTarget,
      browserTarget,
      rec
    );
  }, QUALITY_APPLY_DELAY_MS);
}

function applyFullscreen(rec) {
  if (!rec.autoFullscreen) {
    return;
  }

  if (!CAPABILITIES.fullscreen) {
    log(
      unsupportedAutomation("fullscreen automation"),
      "error"
    );
    return;
  }

  setTimeout(() => {
    if (IS_WINDOWS) {
      sendWindowsFullscreen();
      return;
    }

    const script =
      'tell application "System Events" to keystroke "f"';

    try {
      spawn(
        "osascript",
        ["-e", script],
        { detached: true, stdio: "ignore" }
      ).unref();

      log("fullscreen: sent f");
    } catch (error) {
      log(
        `fullscreen hotkey failed: ${error.message}`,
        "error"
      );
    }
  }, FULLSCREEN_DELAY_MS);
}

const BROWSER_APPS = {
  safari: { mac: "Safari", win: null },
  chrome: { mac: "Google Chrome", win: "chrome" },
  firefox: { mac: "Firefox", win: "firefox" },
  brave: { mac: "Brave Browser", win: "brave" },
  edge: { mac: "Microsoft Edge", win: "msedge" }
};

const MAC_BUNDLE_BROWSERS = {
  "com.apple.safari": "safari",
  "com.google.chrome": "chrome",
  "org.mozilla.firefox": "firefox",
  "com.brave.browser": "brave",
  "com.microsoft.edgemac": "edge"
};

const WINDOWS_PROGID_BROWSERS = {
  ChromeHTML: "chrome",
  MSEdgeHTM: "edge",
  BraveHTML: "brave"
};

let defaultBrowserCache = {
  at: 0,
  browser: null
};

function detectMacDefaultBrowser() {
  return new Promise((resolve) => {
    const plist = path.join(
      os.homedir(),
      "Library/Preferences/com.apple.LaunchServices/com.apple.launchservices.secure.plist"
    );

    execFile(
      "plutil",
      ["-convert", "json", "-o", "-", plist],
      { timeout: 3000 },
      (error, stdout) => {
        let browser = null;

        if (!error) {
          try {
            const data = JSON.parse(stdout);
            const handler = (
              data.LSHandlers || []
            ).find(
              (item) =>
                item.LSHandlerURLScheme === "http"
            );

            const bundle = String(
              (handler &&
                handler.LSHandlerRoleAll) ||
                ""
            ).toLowerCase();

            browser =
              MAC_BUNDLE_BROWSERS[bundle] || null;
          } catch (_) {}
        }

        resolve(browser);
      }
    );
  });
}

function detectWindowsDefaultBrowser() {
  return new Promise((resolve) => {
    const key =
      "HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice";

    execFile(
      "reg.exe",
      ["query", key, "/v", "ProgId"],
      { timeout: 3000, windowsHide: true },
      (error, stdout) => {
        let browser = null;

        if (!error) {
          const match = String(stdout).match(
            /ProgId\s+REG_SZ\s+(\S+)/i
          );
          const progId = match ? match[1] : "";

          if (/^FirefoxURL/i.test(progId)) {
            browser = "firefox";
          } else {
            browser =
              WINDOWS_PROGID_BROWSERS[progId] || null;
          }
        }

        resolve(browser);
      }
    );
  });
}

function detectDefaultBrowser() {
  return new Promise((resolve) => {
    if (!CAPABILITIES.defaultBrowserDetection) {
      resolve(null);
      return;
    }

    const now = Date.now();

    if (now - defaultBrowserCache.at < 60000) {
      resolve(defaultBrowserCache.browser);
      return;
    }

    const pending = IS_MAC
      ? detectMacDefaultBrowser()
      : detectWindowsDefaultBrowser();

    pending.then((browser) => {
      defaultBrowserCache = {
        at: Date.now(),
        browser
      };

      resolve(browser);
    });
  });
}

const CHROMIUM_BROWSERS = {
  chrome: "Google Chrome",
  brave: "Brave Browser",
  edge: "Microsoft Edge"
};

function chromiumOpenScript(appName) {
  return (
    "on run argv\n" +
    "  set theUrl to item 1 of argv\n" +
    `  tell application "${appName}"\n` +
    "    activate\n" +
    "    if (count of windows) is 0 then\n" +
    "      set w to make new window\n" +
    "      set URL of active tab of w to theUrl\n" +
    "    else\n" +
    "      set w to front window\n" +
    "      tell w to make new tab at end of tabs with properties {URL:theUrl}\n" +
    "      set active tab index of w to (count of tabs of w)\n" +
    "    end if\n" +
    "    set w to front window\n" +
    "    return (id of w as text) & \":\" & (id of active tab of w as text)\n" +
    "  end tell\n" +
    "end run"
  );
}

function chromiumFindScript(appName) {
  return (
    "on run argv\n" +
    "  set needle to item 1 of argv\n" +
    `  tell application "${appName}"\n` +
    "    repeat with w in windows\n" +
    "      repeat with t in tabs of w\n" +
    "        try\n" +
    "          if URL of t contains needle then return (id of w as text) & \":\" & (id of t as text)\n" +
    "        end try\n" +
    "      end repeat\n" +
    "    end repeat\n" +
    "  end tell\n" +
    "end run"
  );
}

function chromiumTargetScript(appName, windowId, tabId, js) {
  return (
    `tell application "${appName}"\n` +
    "  try\n" +
    `    set w to window id ${windowId}\n` +
    "    set oldIndex to active tab index of w\n" +
    "    set i to 0\n" +
    "    repeat with t in tabs of w\n" +
    "      set i to i + 1\n" +
    `      if id of t is ${tabId} then\n` +
    "        set active tab index of w to i\n" +
    "        try\n" +
    `          set r to execute t javascript "${js}"\n` +
    "        on error errMsg\n" +
    "          set active tab index of w to oldIndex\n" +
    "          error errMsg\n" +
    "        end try\n" +
    "        set active tab index of w to oldIndex\n" +
    "        return r\n" +
    "      end if\n" +
    "    end repeat\n" +
    "  end try\n" +
    "end tell"
  );
}

const SAFARI_ACTIVE_SCRIPT =
  "on run argv\n" +
  "  set theUrl to item 1 of argv\n" +
  '  tell application "Safari"\n' +
  "    activate\n" +
  "    if (count of windows) is 0 then\n" +
  "      make new document with properties {URL:theUrl}\n" +
  "    else\n" +
  "      tell front window\n" +
  "        set current tab to (make new tab at end of tabs with properties {URL:theUrl})\n" +
  "      end tell\n" +
  "    end if\n" +
  "    set w to front window\n" +
  "    return (id of w as text) & \":\" & (index of current tab of w as text)\n" +
  "  end tell\n" +
  "end run";

const SAFARI_NEW_SCRIPT =
  "on run argv\n" +
  "  set theUrl to item 1 of argv\n" +
  '  tell application "Safari"\n' +
  "    activate\n" +
  "    make new document with properties {URL:theUrl}\n" +
  "    set w to front window\n" +
  "    return (id of w as text) & \":\" & (index of current tab of w as text)\n" +
  "  end tell\n" +
  "end run";

const SAFARI_FIND_SCRIPT =
  "on run argv\n" +
  "  set needle to item 1 of argv\n" +
  '  tell application "Safari"\n' +
  "    repeat with w in windows\n" +
  "      repeat with t in tabs of w\n" +
  "        try\n" +
  "          if URL of t contains needle then return (id of w as text) & \":\" & (index of t as text)\n" +
  "        end try\n" +
  "      end repeat\n" +
  "    end repeat\n" +
  "  end tell\n" +
  "end run";

function runAppleScript(script, args) {
  return new Promise((resolve, reject) => {
    execFile(
      "osascript",
      ["-e", script, ...args],
      { timeout: 15000 },
      (error, stdout, stderr) => {
        if (error) {
          reject(
            new Error(
              String(
                stderr || error.message
              ).trim()
            )
          );
          return;
        }

        resolve(String(stdout).trim());
      }
    );
  });
}

function openMacApp(app, url) {
  return new Promise((resolve, reject) => {
    execFile(
      "open",
      ["-a", app, url],
      { timeout: 10000 },
      (error, stdout, stderr) => {
        if (error) {
          reject(
            new Error(
              String(
                stderr || error.message
              ).trim()
            )
          );
          return;
        }

        resolve();
      }
    );
  });
}

function parseTabTarget(browser, output, app) {
  const parts = String(output || "")
    .trim()
    .split(":");

  if (parts.length < 2) {
    return null;
  }

  const windowId = Number(parts[0]);
  const index = Number(parts[1]);

  if (
    !Number.isFinite(windowId) ||
    !Number.isFinite(index)
  ) {
    return null;
  }

  const base = { browser, app, windowId };

  return CHROMIUM_BROWSERS[browser]
    ? { ...base, tabId: index }
    : { ...base, tabIndex: index };
}

function youtubeNeedle(url) {
  const match = String(url || "").match(
    /[?&]v=([\w-]{11})/
  );

  return match ? match[1] : String(url || "");
}

async function findChromiumTab(
  browser,
  appName,
  url
) {
  try {
    const output = await runAppleScript(
      chromiumFindScript(appName),
      [youtubeNeedle(url)]
    );

    return parseTabTarget(
      browser,
      output,
      appName
    );
  } catch (_) {
    return null;
  }
}

async function findSafariTab(url) {
  try {
    const output = await runAppleScript(
      SAFARI_FIND_SCRIPT,
      [youtubeNeedle(url)]
    );

    return parseTabTarget(
      "safari",
      output,
      "Safari"
    );
  } catch (_) {
    return null;
  }
}

async function openChromiumUrl(
  browser,
  appName,
  url
) {
  try {
    const output = await runAppleScript(
      chromiumOpenScript(appName),
      [url]
    );
    const target = parseTabTarget(
      browser,
      output,
      appName
    );

    if (target) {
      return target;
    }
  } catch (error) {
    log(
      `${browser} open script failed: ${error.message}`,
      "error"
    );
  }

  await openMacApp(appName, url);

  return (
    (await findChromiumTab(
      browser,
      appName,
      url
    )) || {
      browser,
      app: appName,
      unsupported: true
    }
  );
}

async function openSafariUrl(url) {
  const mode = String(
    globalSettings.safariWindow || "active"
  ).toLowerCase();

  if (mode === "last") {
    await openMacApp("Safari", url);

    return findSafariTab(url);
  }

  try {
    const output = await runAppleScript(
      mode === "new"
        ? SAFARI_NEW_SCRIPT
        : SAFARI_ACTIVE_SCRIPT,
      [url]
    );

    const target = parseTabTarget(
      "safari",
      output,
      "Safari"
    );

    if (target) {
      return target;
    }
  } catch (error) {
    log(
      `Safari script failed: ${error.message}`,
      "error"
    );
  }

  await openMacApp("Safari", url);

  return findSafariTab(url);
}

async function openUrlSmart(rec, url) {
  const configured = effectiveBrowser(rec);

  if (!IS_MAC) {
    await $UD.openUrl(url);
    return null;
  }

  let browser = configured;

  if (!browser || browser === "system") {
    browser = await detectDefaultBrowser();
  }

  if (browser === "safari") {
    try {
      const target = await openSafariUrl(url);

      log(
        target
          ? `opened in Safari (window ${target.windowId}, tab ${target.tabIndex})`
          : "opened in Safari"
      );

      return target;
    } catch (error) {
      log(
        `Safari open failed: ${error.message}`,
        "error"
      );
      return null;
    }
  }

  const chromiumApp = CHROMIUM_BROWSERS[browser];

  if (chromiumApp) {
    try {
      const target = await openChromiumUrl(
        browser,
        chromiumApp,
        url
      );

      log(
        target
          ? `opened in ${chromiumApp} (window ${target.windowId}, tab ${target.tabId})`
          : `opened in ${chromiumApp}`
      );

      return target;
    } catch (error) {
      log(
        `${chromiumApp} open failed: ${error.message}`,
        "error"
      );
      return null;
    }
  }

  if (!browser) {
    await $UD.openUrl(url);
    return {
      browser: configured || "system",
      unsupported: true
    };
  }

  const app = BROWSER_APPS[browser];

  if (!app) {
    await $UD.openUrl(url);
    return { browser, unsupported: true };
  }

  try {
    let child = null;

    if (IS_MAC) {
      if (!app.mac) {
        await $UD.openUrl(url);
        return { browser, unsupported: true };
      }

      child = spawn(
        "open",
        ["-a", app.mac, url],
        { detached: true, stdio: "ignore" }
      );
    } else if (IS_WINDOWS) {
      if (!app.win) {
        await $UD.openUrl(url);
        return { browser, unsupported: true };
      }

      child = spawn(
        "cmd",
        ["/c", "start", "", app.win, url],
        {
          detached: true,
          stdio: "ignore",
          windowsHide: true
        }
      );
    } else {
      await $UD.openUrl(url);
      return { browser, unsupported: true };
    }

    child.on("error", (error) => {
      log(
        `failed to open ${browser}: ${error.message}`,
        "error"
      );
    });

    child.unref();

    log(
      `opened in ${browser} (no DOM automation): ${url}`
    );

    return { browser, unsupported: true };
  } catch (error) {
    log(
      `failed to open ${browser}: ${error.message}`,
      "error"
    );

    await $UD.openUrl(url);
    return { browser, unsupported: true };
  }
}

async function openVideoSmart(rec, url) {
  const target = await openUrlSmart(rec, url);

  applyPlaybackSpeed(rec);

  applyVideoQuality(rec, url, target);

  applyAutoLike(rec, url, target);

  applyFullscreen(rec);
}

/* ------------------------------------------------------------------ */
/* Press actions                                                       */
/* ------------------------------------------------------------------ */

const PRESS_ACTIONS = [
  "open-unwatched",
  "open-latest",
  "open-home",
  "open-videos",
  "open-live",
  "refresh",
  "smart"
];

const SMART_REFRESH_MIN = 15;

/*
 * Icon flashed on a smart press (72x72 JPEG,
 * embedded — no image library needed).
 */
const SMART_REFRESH_ICON =
  "data:image/png;base64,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";

/*
 * Flash the refresh icon for ~1.3 s, then
 * restore the proper view. If the refresh
 * re-renders first, it simply overwrites the
 * flash (the timer then restores the same
 * fresh state — harmless).
 */
async function flashRefreshIcon(view) {
  try {
    await $UD.setBaseDataIcon(
      view.context,
      SMART_REFRESH_ICON,
      ""
    );

    view.hubImageKey = "flash";
    view.flashUntil = Date.now() + 1600;

    setTimeout(async () => {
      if (Date.now() < (view.flashUntil || 0)) {
        return;
      }

      if (view.isHub) {
        await renderHubIdle(view);
      } else {
        await renderButton(view);
      }
    }, 1600);
  } catch (_) {}
}

/*
 * Smart press: when a channel is outside its
 * learned fast-update window (dynamic hunt)
 * and its last refresh — automatic or manual
 * — is older than SMART_REFRESH_MIN, the
 * press refreshes the data (with an alert
 * flash) instead of opening. Otherwise it
 * just opens.
 */
function channelInWindow(rec) {
  /*
   * "Janela de atualização rápida" = the
   * learned dynamic hunt (rapid polling near
   * expected publish times). Static hours/days
   * are the normal-cadence active period, not
   * a fast window — outside the hunt the data
   * may be a full interval old, which is
   * exactly when a smart press should refresh.
   */
  return inDynamicWindow(rec, Date.now());
}

function smartNeedsRefresh(rec) {
  if (channelInWindow(rec)) {
    return false;
  }

  return (
    Date.now() - (rec.lastFetch || 0) >=
    SMART_REFRESH_MIN * 60 * 1000
  );
}

async function smartPressRefresh(view, rec) {
  /*
   * Content already waiting (unwatched
   * video or live) — open it right away;
   * a refresh would only delay and spend
   * quota.
   */
  if (unwatchedList(rec).length > 0 || rec.live) {
    log(
      `smart press: opening (content waiting) [${view.context}]`
    );
    return false;
  }

  const age = Date.now() - (rec.lastFetch || 0);

  if (channelInWindow(rec)) {
    log(
      `smart press: opening (inside window) [${view.context}]`
    );
    return false;
  }

  if (age < SMART_REFRESH_MIN * 60 * 1000) {
    log(
      `smart press: opening (fresh, ${Math.round(age / 60000)} min) [${view.context}]`
    );
    return false;
  }

  log(
    `smart press: refreshing ${rec.channelId} (${Math.round(age / 60000)} min idle, outside window) [${view.context}]`
  );

  view.lastSmartRefreshAt = Date.now();

  await flashRefreshIcon(view);

  rec.listStale = true;

  await refreshChannel(rec);

  return true;
}

/*
 * Forces a refresh of ALL channels of a
 * hub, right now — schedules and windows
 * are not changed; this is a manual extra
 * cycle (used when the hub has nothing
 * new and the user presses it).
 */
async function refreshHubChannels(view) {
  const records = hubRecords(view);

  log(
    `hub refresh-all: ${records.length} channel(s) [${view.context}]`
  );

  await Promise.all(
    records.map((rec) => {
      rec.listStale = true;
      return refreshChannel(rec);
    })
  ).catch((error) =>
    log(
      `hub refresh-all failed: ${error.message}`,
      "error"
    )
  );

  /*
   * Refresh must also repaint the hub surface:
   * after all channels are watched the button
   * image falls back to the configured image
   * instead of keeping a stale watched thumb.
   */
  await renderHubIdle(view);
}

async function runPressAction(message) {
  const view = getInstance(
    message.context
  );

  view.controller = "key";

  log(
    `press RAW: ${JSON.stringify(redactSecrets(message))}`
  );

  /*
   * Debounce: the D200X firmware can fire
   * repeated press events for a single
   * touch (same reason the dial has one).
   * Without this, a double "open-unwatched"
   * marks the video watched on the first
   * hit and opens the channel-home
   * fallback on the second.
   */
  const pressNow = Date.now();

  if (
    pressNow - (view.lastPressAt || 0) <
    1500
  ) {
    log(
      "press ignored (debounce): " +
        view.context
    );
    return;
  }

  view.lastPressAt = pressNow;

  if (view.isLive) {
    const liveRec = view.liveRec;

    if (!liveRec) {
      return;
    }

    log(`open live: ${liveRec.liveUrl}`);

    const liveTarget = await openUrlSmart(
      liveRec,
      liveRec.liveUrl
    );

    applyVideoQuality(
      liveRec,
      liveRec.liveUrl,
      liveTarget
    );


    applyFullscreen(liveRec);

    return;
  }

  if (view.isHub) {

    if (view.hubPress === "smart") {
      hubNavList(view);

      if (
        (view.hubStarCount || 0) > 0 ||
        (view.hubLiveCount || 0) > 0
      ) {
        log(
          `smart hub press: opening (content waiting) [${view.context}]`
        );
      } else {
        const stale = hubChannelsList(view)
          .map((id) => db.channels.get(id))
          .filter((r) => r && smartNeedsRefresh(r));

        if (stale.length > 0) {
          log(
            `smart hub press: refreshing ${stale.length} stale channel(s) [${view.context}]`
          );

          await flashRefreshIcon(view);

          view.lastSmartRefreshAt = Date.now();

          for (const r of stale) {
            r.listStale = true;
            await refreshChannel(r);
          }

          return;
        }
      }

      if (
        view.lastSmartRefreshAt &&
        Date.now() - view.lastSmartRefreshAt < 6000
      ) {
        log(
          `smart hub press: ignored (same touch, recent refresh) [${view.context}]`
        );
        return;
      }
    }
    const pick = pickHubVideo(view);

    if (!pick) {
      /*
       * Nothing new: pressing forces a
       * refresh of ALL channels of this hub.
       */
      await flashRefreshIcon(view);
      await refreshHubChannels(view);
      return;
    }

    await openVideoSmart(
      pick.rec,
      pick.video.url
    );

    markWatched(
      pick.rec,
      pick.video.id
    );

    pick.rec.unwatchedCount =
      unwatchedList(pick.rec).length;

    notifyConsumers(pick.rec);

    refreshHubs();
    saveDb();

    log(
      `hub opened (${view.hubPress}): ${pick.rec.channelName || pick.rec.channelId} → ${pick.video.title}`
    );

    return;
  }

  const rec = view.rec;

  if (!rec) {
    return;
  }

  log(`run (${rec.pressAction}): ${view.context}`);

  if (
    rec.livePriorityOpen &&
    rec.isLive &&
    rec.liveVideo
  ) {
    await openVideoSmart(
      rec,
      rec.liveVideo.url
    );

    markWatched(
      rec,
      rec.liveVideo.id
    );

    rec.unwatchedCount =
      unwatchedList(rec).length;

    notifyConsumers(rec);

    return;
  }

  if (rec.pressAction === "smart") {
    if (await smartPressRefresh(view, rec)) {
      return;
    }

    if (
      view.lastSmartRefreshAt &&
      Date.now() - view.lastSmartRefreshAt < 6000
    ) {
      /*
       * Second run event of the same touch
       * (the firmware fires run twice) — swallow
       * it so a smart refresh is not followed by
       * an unwanted open.
       */
      log(
        `smart press: ignored (same touch, recent refresh) [${view.context}]`
      );
      return;
    }
  }

  switch (rec.pressAction) {
    case "open-latest": {
      const video =
        rec.videos[0];

      if (video) {
        await openVideoSmart(
          rec,
          video.url
        );

        markWatched(rec, video.id);

        rec.unwatchedCount =
          unwatchedList(rec).length;

        notifyConsumers(rec);
      }

      break;
    }

    case "open-home": {
      const url =
        channelBaseUrl(rec.channelId);

      if (url) {
        await openUrlSmart(rec, url);
      }

      break;
    }

    case "open-videos": {
      const url =
        channelBaseUrl(rec.channelId);

      if (url) {
        await openUrlSmart(
          rec,
          `${url}/videos`
        );
      }

      break;
    }

    case "open-live": {
      const url =
        channelBaseUrl(rec.channelId);

      if (url) {
        await openUrlSmart(
          rec,
          `${url}/live`
        );
      }

      break;
    }

    case "refresh": {
      /*
       * Manual refresh ALWAYS reloads the
       * video list (not just live/details).
       */
      rec.listStale = true;

      await refreshChannel(rec);
      break;
    }

    case "open-unwatched":
    default: {
      const unwatched =
        unwatchedList(rec);

      if (!unwatched.length) {
        const url =
          channelBaseUrl(rec.channelId);

        if (url) {
          log(
            "press: no unwatched — opening channel home"
          );

          await openUrlSmart(rec, url);
        }

        break;
      }

      const target =
        unwatched[unwatched.length - 1];

      await openVideoSmart(
        rec,
        target.url
      );

      markWatched(rec, target.id);

      rec.unwatchedCount =
        unwatchedList(rec).length;

      notifyConsumers(rec);

      break;
    }
  }

  saveDb();
}

/* ------------------------------------------------------------------ */
/* Encoder (D200X)                                                     */
/* ------------------------------------------------------------------ */

function rotateBy(message, direction) {
  const view = getInstance(
    message.context
  );

  if (view.isHub) {
    rotateHubBy(view, direction);
    return;
  }

  const rec = view.rec;

  if (!rec) {
    return;
  }

  const list = getNavList(rec);
  const wasBrowsing = view.browsing;

  view.browsing = true;
  view.lastInteraction = Date.now();

  if (!list.length) {
    log(
      `knob → 0 items [${rec.channelId}]`
    );

    scheduleIdle(view);
    return;
  }

  const total = list.length;

  if (!wasBrowsing) {
    view.encoderIndex =
      direction > 0 ? 0 : total - 1;
  } else {
    view.encoderIndex =
      (
        view.encoderIndex +
        direction +
        total
      ) % total;
  }

  const video =
    list[view.encoderIndex];

  log(
    `knob → [${view.encoderIndex}] ${video.title}`
  );

  scheduleIdle(view);

  renderEncoder(view);
}

function rotateHubBy(view, direction) {
  const list = hubNavList(view);

  view.hubNavTotal = list.length;

  const wasBrowsing = view.browsing;

  view.browsing = true;
  view.lastInteraction = Date.now();

  if (!list.length) {
    log(
      `hub knob → 0 items (hubChannels="${view.hubChannels}", records=${hubRecords(view).length})`
    );

    scheduleIdle(view);
    return;
  }

  const total = list.length;

  /*
   * Entry after idle: "video" mode enters
   * at position 1; "last" mode KEEPS the
   * frozen position — the list stays where
   * the user stopped, and rotation continues
   * from there (clamped if the list shrank).
   */
  const resumeFrozen =
    !wasBrowsing &&
    view.hubIdleImage === "last" &&
    view.encoderIndex >= 0 &&
    view.encoderIndex < total;

  if (resumeFrozen || wasBrowsing) {
    view.encoderIndex =
      (
        view.encoderIndex +
        direction +
        total
      ) % total;
  } else {
    view.encoderIndex =
      direction > 0 ? 0 : total - 1;
  }

  let entry =
    list[view.encoderIndex];

  if (!entry) {
    view.encoderIndex = 0;
    entry = list[0];
  }

  log(
    `hub knob → [${view.encoderIndex}] ${entry.video.title}`
  );

  scheduleIdle(view);

  renderEncoderHub(view);
}

/*
 * Hub-knob press: ALWAYS plays the video
 * shown on screen. The 4 press-rule options
 * apply to the hub BUTTON only.
 *  - browsing: the video at the current
 *    position;
 *  - idle + "last": the frozen video;
 *  - idle + "video" (default): the first
 *    video of the list (what idle shows).
 */
async function dialHubDown(view) {
  const nav = hubNavList(view);

  /*
   * Idle with nothing new: pressing forces
   * a refresh of all hub channels (while
   * browsing, press keeps opening the
   * video on screen).
   */
  if (
    !view.browsing &&
    (view.hubStarCount || 0) === 0
  ) {
    await flashRefreshIcon(view);
    await refreshHubChannels(view);
    return;
  }

  if (!nav.length) {
    return;
  }

  const index =
    view.browsing ||
    view.hubIdleImage === "last"
      ? view.encoderIndex
      : 0;

  const entry =
    nav[index] || nav[0];

  if (!entry) {
    return;
  }

  await openVideoSmart(
    entry.rec,
    entry.video.url
  );

  markWatched(
    entry.rec,
    entry.video.id
  );

  entry.rec.unwatchedCount =
    unwatchedList(entry.rec).length;

  view.browsing = false;

  if (view.idleTimer) {
    clearTimeout(view.idleTimer);
    view.idleTimer = null;
  }

  await renderHubView(view);

  notifyConsumers(entry.rec);

  refreshHubs();
  saveDb();

  log(
    `hub dial opened: ${entry.rec.channelName || entry.rec.channelId} → ${entry.video.title}`
  );
}

if (typeof $UD.onDialRotate === "function") {
  $UD.onDialRotate((message) => {
    getInstance(
      message.context
    ).controller = "dial";

    const event =
      message.rotateEvent || "";

    const direction =
      event.includes("left")
        ? -1
        : 1;

    rotateBy(message, direction);
  });
}

if (typeof $UD.onDialDown === "function") {
  let lastDialAction = 0;

  $UD.onDialDown(async (message) => {
    const view = getInstance(
      message.context
    );

    view.controller = "dial";

    log(
      `dial down RAW: ${JSON.stringify(redactSecrets(message))}`
    );

    const now = Date.now();

    if (now - lastDialAction < 800) {
      log("dial down ignored (debounce)");
      return;
    }

    lastDialAction = now;

    if (view.isHub) {
      await dialHubDown(view);
      return;
    }

    const rec = view.rec;

    if (!rec) {
      return;
    }

    if (
      rec.pressAction === "smart" &&
      (await smartPressRefresh(view, rec))
    ) {
      return;
    }

    const nav = getNavList(rec);

    let video = null;

    if (
      rec.livePriorityOpen &&
      rec.isLive &&
      rec.liveVideo
    ) {
      video = rec.liveVideo;
    } else if (
      view.browsing &&
      nav[view.encoderIndex]
    ) {
      video = nav[view.encoderIndex];
    } else if (
      rec.displayMode === "latest"
    ) {
      video = rec.videos[0] || null;
    } else {
      const unwatched =
        unwatchedList(rec);

      if (!unwatched.length) {
        const url =
          channelBaseUrl(rec.channelId);

        if (url) {
          log(
            "dial: no new videos — opening channel page"
          );

          await openUrlSmart(rec, url);
        }

        view.browsing = false;

        if (view.idleTimer) {
          clearTimeout(view.idleTimer);
          view.idleTimer = null;
        }

        return;
      }

      video =
        unwatched[unwatched.length - 1];
    }

    if (!video) {
      const url =
        channelBaseUrl(rec.channelId);

      if (url) {
        log(
          "dial: nothing to open — opening channel home"
        );

        await openUrlSmart(rec, url);
      }

      return;
    }

    await openVideoSmart(
      rec,
      video.url
    );

    markWatched(rec, video.id);

    rec.unwatchedCount =
      unwatchedList(rec).length;

    /*
     * The watched flag lives on the shared
     * channel record — re-render EVERY view
     * bound to it (e.g. the keypad button of
     * the same channel), not just this dial.
     */
    notifyConsumers(rec);

    view.browsing = false;

    if (view.idleTimer) {
      clearTimeout(view.idleTimer);
      view.idleTimer = null;
    }

    await renderButton(view);

    refreshHubs();
    saveDb();

    log(`dial opened: ${video.title}`);
  });
}

if (typeof $UD.onDialUp === "function") {
  $UD.onDialUp((message) => {
    log(`dial up: ${message.context}`);
  });
}

/* ------------------------------------------------------------------ */
/* Global settings communication (PI ↔ main)                           */
/* ------------------------------------------------------------------ */

function pushGlobalSettings(context) {
  try {
    if (
      typeof $UD.sendToPropertyInspector ===
      "function"
    ) {
      const { apiKey, ...settings } = globalSettings;

      settings.apiKeySet = Boolean(apiKey);

      $UD.sendToPropertyInspector(
        {
          type: "global-settings",
          settings
        },
        context
      );
    }
  } catch (error) {
    log(
      `failed to push globals to PI: ${error.message}`,
      "error"
    );
  }
}

function pushChannelConfig(
  context,
  channelId
) {
  try {
    if (
      typeof $UD.sendToPropertyInspector ===
      "function"
    ) {
      const rec =
        findRecord(channelId);

      log(
        `request-channel: "${channelId}" → ${rec ? `found (${recordKey(rec)})` : "not found"} (${db.channels.size} record(s))`
      );

      $UD.sendToPropertyInspector(
        {
          type: "channel-config",
          channelId,
          exists: Boolean(rec),
          config: rec
            ? channelConfigSnapshot(rec)
            : null,
          lastError: rec ? rec.lastError : null,
          managedBy: rec ? rec.managedBy : null,
          unwatchedCount: rec
            ? rec.unwatchedCount
            : 0,
          videosCount: rec
            ? rec.videos.length
            : 0,
          lastFetch: rec
            ? rec.lastFetch
            : 0,
          avatarUrl: rec
            ? rec.avatarUrl
            : null,
          recordKey: rec
            ? recordKey(rec)
            : null,
          displayMode: rec
            ? rec.displayMode
            : null,
          displayTarget: rec
            ? pickDisplayVideo(rec)
              ? "video"
              : "avatar"
            : null,
          lastRenderError: rec
            ? rec.lastRenderError
            : null,
          learned: rec
            ? learnedSummary(rec)
            : "",
          refreshAuto: rec
            ? Boolean(rec.refreshMinutesAuto)
            : true,
          /*
           * Is THIS view (the key whose PI is
           * open) actually bound to the record?
           * "no" reveals orphan/duplicate keys.
           */
          bound: rec
            ? rec.consumers.has(context)
            : false,
          timerActive: rec
            ? Boolean(rec.timer)
            : false,
          failCount: rec ? rec.failCount : 0,
          context,
          /*
           * Self-diagnosis shown in the PI
           * status when not found.
           */
          dbSize: db.channels.size,
          dbKeys: [...db.channels.keys()].slice(
            0,
            5
          )
        },
        context
      );
    }
  } catch (error) {
    log(
      `failed to push channel config: ${error.message}`,
      "error"
    );
  }
}

/* ------------------------------------------------------------------ */
/* Ulanzi events                                                       */
/* ------------------------------------------------------------------ */

$UD.onConnected(() => {
  log("connected to Ulanzi Studio");
});

$UD.onAdd(async (message) => {
  const view = getInstance(
    message.context
  );

  if (message.controller) {
    view.controller =
      message.controller === "Encoder"
        ? "dial"
        : "key";
  }

  /*
   * Physical position as reported by the
   * host (e.g. "2_2") — shown in the GUI
   * to help locate each key.
   */
  if (message.key) {
    view.position = message.key;
  }



  log(
    `added: ${view.context} (${view.controller})`
  );

  if (message.param) {
    applyViewSettings(
      view,
      message.param,
      true
    );

    log(
      `onAdd settings applied: ${JSON.stringify(
        message.param
      )}`
    );
  }

  /*
   * GUI-edited hub settings live in our
   * own db (the host only persists PI
   * params) — restore them on top of the
   * host params so they survive restarts.
   */
  if (view.isHub) {
    const saved = db.hubs[hubPositionKey(view)];

    if (saved) {
      applyViewSettings(view, saved, true);
    }
  }

  if (view.isHub) {
    await renderHubIdle(view);
  } else if (view.isLive) {
    await renderLiveView(view);
  } else if (view.rec) {
    await renderButton(view);
  }
});

$UD.onDidReceiveSettings(
  async (message) => {
    const view = getInstance(
      message.context
    );

    applyViewSettings(
      view,
      message.settings,
      true
    );

    log(
      `didReceiveSettings: ${JSON.stringify(
        message.settings
      )}`
    );

    if (view.isHub) {
      await renderHubIdle(view);
    } else if (view.isLive) {
      await renderLiveView(view);
    } else if (view.rec) {
      await renderButton(view);
    }
  }
);

$UD.onParamFromPlugin(
  async (message) => {
    const view = getInstance(
      message.context
    );

    log(
      `onParamFromPlugin: ${JSON.stringify(
        message.param
      )}`
    );

    if (!message.param) {
      return;
    }

    const globalChanged =
      extractGlobals(message.param);

    applyViewSettings(
      view,
      message.param
    );
    persistHubSettings(view);


    resetBrowsing(view);

    if (globalChanged) {
      refreshAllChannels();
      refreshHubs();
      renderAllLives();
      saveDb();
    }

    if (view.isHub) {
      await renderHubIdle(view);
    } else if (view.isLive) {
      await renderLiveView(view);
    } else if (view.rec) {
      await renderButton(view);
    }
  }
);

$UD.onSendToPlugin(
  async (message) => {
    const view = getInstance(
      message.context
    );

    log(
      `onSendToPlugin RAW: ${JSON.stringify(
        redactSecrets(message)
      )}`
    );

    const param =
      (message.param &&
      typeof message.param === "object"
        ? message.param
        : null) ||
      message.payload ||
      message.data ||
      null;

    if (!param) {
      return;
    }

    if (param.type === "request-global") {
      pushGlobalSettings(
        view.context
      );
      return;
    }

    if (param.type === "open-config-gui") {
      openConfigGui();
      return;
    }

    if (
      param.type === "request-channel"
    ) {
      pushChannelConfig(
        view.context,
        param.channelId
      );
      return;
    }

    if (
      param.type === "request-hub-icon"
    ) {
      try {
        if (
          typeof $UD.sendToPropertyInspector ===
          "function"
        ) {
          $UD.sendToPropertyInspector(
            {
              type: "hub-icon",
              value:
                view.hubIcon ||
                db.hubIcons[
                  hubPositionKey(view)
                ] ||
                ""
            },
            view.context
          );
        }
      } catch (_) {}


      pushHubSettingsToPI(view);
      return;
    }

    if (
      param.type === "request-live"
    ) {
      pushLiveConfig(view);
      return;
    }

    if (
      param.type === "save-global" &&
      param.settings
    ) {
      extractGlobals(
        {
          globalApiKey:
            param.settings.apiKey,
          globalBrowser:
            param.settings.browser,
          globalSafariWindow:
            param.settings.safariWindow,
          globalHours:
            param.settings.hours,
          globalDays:
            param.settings.days,
          globalAvatarDays:
            param.settings.avatarDays,
          globalVideoCount:
            param.settings.videoCount,
          globalWatchedDays:
            param.settings.watchedDays
        },
        true
      );

      pushGlobalSettings(
        view.context
      );

      refreshAllChannels();
      refreshHubs();

      return;
    }

    const globalChanged =
      extractGlobals(param);

    applyViewSettings(view, param);

    resetBrowsing(view);

    if (globalChanged) {
      refreshAllChannels();
      renderAllLives();
    }

    if (view.isHub) {
      await renderHubIdle(view);
    } else if (view.isLive) {
      await renderLiveView(view);
    } else if (view.rec) {
      await renderButton(view);
    }

    saveDb();
  }
);

$UD.onRun(runPressAction);

$UD.onClear((message) => {
  if (!message.param) {
    return;
  }

  for (const item of message.param) {
    const view = instances.get(
      item.context
    );

    if (view) {
      resetBrowsing(view);
      unsubscribeView(view);
      instances.delete(item.context);
    }

    log(`removed: ${item.context}`);
  }

  saveDb();
});

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

loadDb();

/*
 * B) Weekly rolling backup of the
 * database — one copy, cheap insurance
 * against corruption.
 */
try {
  const BACKUP_FILE = DB_FILE.replace(
    /\.json$/,
    ".backup.json"
  );

  const backupAge = fs.existsSync(BACKUP_FILE)
    ? Date.now() -
      fs.statSync(BACKUP_FILE).mtimeMs
    : Infinity;

  if (
    backupAge >
    7 * 24 * 60 * 60 * 1000
  ) {
    fs.copyFileSync(
      DB_FILE,
      BACKUP_FILE
    );

    log("db backup created/rotated");
  }
} catch (error) {
  log(
    `db backup failed: ${error.message}`,
    "error"
  );
}

importLegacyCache();

/*
 * Learn dynamic windows for existing
 * records at boot (publish history is
 * persisted in the db).
 */
for (const rec of db.channels.values()) {
  /*
   * One-time migration: pre-feature
   * records hold the old built-in
   * defaults (10 / 7) — treat them as
   * unset so the new globals govern.
   * Explicit non-default values are
   * kept as per-channel overrides.
   */
  if (!rec.globalsV2) {
    rec.globalsV2 = true;

    if (rec.videoCount === 10) {
      rec.videoCount = "";
    }

    if (rec.watchedDays === 7) {
      rec.watchedDays = "";
    }
  }

  /*
   * Seed the publish history from the
   * persisted video list (one time) so
   * existing channels don't start
   * learning from scratch.
   */
  if (
    !rec.publishTimes.length &&
    rec.videos.length
  ) {
    for (const video of rec.videos) {
      if (video.publishedAt) {
        rec.publishTimes.push(
          video.publishedAt
        );
      }
    }

    rec.publishTimes =
      rec.publishTimes.slice(-300);
  }

  learnChannel(rec);

  if (
    rec.refreshMinutesAuto &&
    rec.learnConfidence === "high"
  ) {
    const auto =
      computeAutoIntervalMin(rec);

    if (auto) {
      rec.refreshMinutes = auto;
    }
  }
}

/*
 * Cleanup: records that NEVER had a single
 * successful refresh and are older than 24h
 * never existed (typo'd handle, dead channel
 * at registration time). Records that were
 * ever healthy keep hibernating untouched.
 */
const CLEANUP_AFTER_MS =
  7 * 24 * 60 * 60 * 1000;

function cleanupNeverHealthy() {
  let removed = 0;

  for (const [key, rec] of db.channels) {
    /*
     * Never fetched AND never imported:
     * a record that completed even the
     * history import has real data (and
     * cost 6 quota units) — it hibernates
     * instead of being deleted.
     */
    const neverFetched =
      !rec.lastFetch &&
      rec.historyImported !== true;

    const oldEnough =
      Date.now() -
        (rec.createdAt || 0) >
      CLEANUP_AFTER_MS;

    if (neverFetched && oldEnough) {
      db.channels.delete(key);
      removed += 1;
    }
  }

  if (removed) {
    saveDb();

    log(
      `cleanup: removed ${removed} record(s) that never had a successful registration`
    );
  }
}

cleanupNeverHealthy();

log("step 4/6: channel service ready");
log("step 5/6: handlers registered");

/*
 * Instant boot: render every view from the
 * persisted records before the first API
 * cycle completes.
 */
for (const view of instances.values()) {
  if (view.isHub) {
    renderHubView(view);
  } else if (view.isLive) {
    renderLiveView(view);
  } else if (view.rec) {
    renderButton(view);
  }
}

log("step 6/6: boot complete");

/* ------------------------------------------------------------------ */
/* Config GUI — localhost web editor (read + edit)                     */
/* ------------------------------------------------------------------ */

let configGuiStarted = false;
let configGuiUrl = "";

/* ------------------------------------------------------------------ */
/* Config GUI authentication                                           */
/* ------------------------------------------------------------------ */

const GUI_TOKEN_FILE = path.join(
  ROOT_DIR,
  "gui-token"
);

const GUI_URL_FILE = path.join(
  ROOT_DIR,
  "gui-url.txt"
);

function loadGuiToken() {
  try {
    const stored = fs
      .readFileSync(GUI_TOKEN_FILE, "utf8")
      .trim();

    if (/^[a-f0-9]{64}$/i.test(stored)) {
      try {
        fs.chmodSync(GUI_TOKEN_FILE, 0o600);
      } catch (_) {}

      return stored.toLowerCase();
    }
  } catch (_) {}

  const token = crypto
    .randomBytes(32)
    .toString("hex");

  try {
    fs.writeFileSync(
      GUI_TOKEN_FILE,
      `${token}\n`,
      { mode: 0o600 }
    );

    fs.chmodSync(GUI_TOKEN_FILE, 0o600);
  } catch (error) {
    log(
      `failed to save GUI token: ${error.message}`,
      "error"
    );
  }

  return token;
}

const GUI_TOKEN = loadGuiToken();
const GUI_COOKIE = "ytflow_gui";

function constantTimeEqual(a, b) {
  const left = Buffer.from(String(a || ""), "utf8");
  const right = Buffer.from(String(b || ""), "utf8");

  return (
    left.length === right.length &&
    crypto.timingSafeEqual(left, right)
  );
}

function requestCookies(req) {
  const out = {};
  const raw = String(req.headers.cookie || "");

  for (const part of raw.split(";")) {
    const index = part.indexOf("=");

    if (index === -1) {
      continue;
    }

    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();

    try {
      out[name] = decodeURIComponent(value);
    } catch (_) {
      out[name] = value;
    }
  }

  return out;
}

function guiAuthorized(req, url) {
  const header = req.headers["x-ytflow-token"];

  if (
    typeof header === "string" &&
    constantTimeEqual(header, GUI_TOKEN)
  ) {
    return true;
  }

  const query = url.searchParams.get("token");

  if (query && constantTimeEqual(query, GUI_TOKEN)) {
    return true;
  }

  const cookie = requestCookies(req)[GUI_COOKIE];

  return Boolean(
    cookie && constantTimeEqual(cookie, GUI_TOKEN)
  );
}

function guiHostAllowed(req, port) {
  const host = String(req.headers.host || "")
    .trim()
    .toLowerCase();

  return (
    host === `127.0.0.1:${port}` ||
    host === `localhost:${port}`
  );
}

function guiOriginAllowed(req, port) {
  const origin = req.headers.origin;

  if (!origin) {
    return true;
  }

  const value = String(origin)
    .trim()
    .toLowerCase();

  return (
    value === `http://127.0.0.1:${port}` ||
    value === `http://localhost:${port}`
  );
}

function jsonResponse(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer"
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";

    req.on("data", (chunk) => {
      raw += chunk;

      if (raw.length > 200000) {
        reject(new Error("body too large"));
        req.destroy();
      }
    });

    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(error);
      }
    });

    req.on("error", reject);
  });
}

function publicGlobals() {
  const { apiKey, ...safe } = globalSettings;

  safe.apiKeySet = Boolean(apiKey);

  return safe;
}

function directoryStats(dir) {
  let files = 0;
  let bytes = 0;

  try {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);

      try {
        const stat = fs.statSync(full);

        if (stat.isFile()) {
          files += 1;
          bytes += stat.size;
        }
      } catch (_) {}
    }
  } catch (_) {}

  return { files, bytes };
}

function guiState() {
  let dbBytes = 0;

  try {
    dbBytes = fs.statSync(DB_FILE).size;
  } catch (_) {}

  return {
    ok: true,
    meta: {
      version: appVersion,
      build: appBuild,
      platform: process.platform,
      arch: process.arch,
      node: process.version,
      pid: process.pid,
      uptimeSeconds: Math.round(process.uptime()),
      apiKeySet: Boolean(globalSettings.apiKey),
      dbBytes,
      blobs: directoryStats(BLOBS_DIR)
    },
    globals: publicGlobals(),
    channels: [...db.channels.values()].map(
      (rec) => ({
        key: recordKey(rec),
        channelId: rec.channelId,
        channelUC: rec.channelUC,
        channelName: rec.channelName,
        managedBy: rec.managedBy,
        config: channelConfigSnapshot(rec),
        meta: {
          unwatchedCount: rec.unwatchedCount,
          videosCount: rec.videos.length,
          lastFetch: rec.lastFetch,
          lastError: rec.lastError,
          failCount: rec.failCount || 0,
          learned: learnedSummary(rec),
          confidence: rec.learnConfidence,
          historyImported: rec.historyImported,
          refreshAuto: rec.refreshMinutesAuto,
          quality: rec.qualityStatus || null,
          avatar: Boolean(
            rec.avatarUrl ||
            rec.avatarBase64 ||
            rec.avatarBlobOk
          ),
          avatarVersion: rec.avatarFetchedAt || 0,
          bindings: [...rec.bindings.values()].map(
            (b) => ({ ...b })
          )
        }
      })
    ),
    lives: [...db.lives.values()].map(
      (rec) => ({
        key: rec.key,
        liveUrl: rec.liveUrl,
        videoId: rec.videoId,
        videoTitle: rec.videoTitle,
        config: liveConfigSnapshot(rec),
        meta: {
          isOffline: rec.isOffline,
          lastFetch: rec.lastFetch,
          lastError: rec.lastError,
          hasThumb: Boolean(rec.thumbBase64),
          bindings: [...rec.bindings.values()].map(
            (b) => ({ ...b })
          )
        }
      })
    ),

    hubs: [...instances.values()]
      .filter((v) => v.isHub)
      .map((v) => ({
        context: v.context,
        position: v.position || null,
        controller: v.controller,
        channels: hubChannelsList(v).length,
        settings: hubSettingsSnapshot(v)
      }))
  };
}

async function handleGuiApi(req, res, pathname) {
  if (
    req.method === "GET" &&
    pathname === "/api/state"
  ) {
    jsonResponse(res, 200, guiState());
    return true;
  }

  if (
    req.method === "GET" &&
    pathname === "/api/channel/avatar"
  ) {
    const query = new URL(
      req.url,
      "http://localhost"
    ).searchParams;
    const key = query.get("key");
    const rec =
      db.channels.get(key) ||
      findRecord(key);

    if (!rec) {
      res.writeHead(404, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store"
      });
      res.end("not found\n");
      return true;
    }

    let data =
      rec.avatarBase64 ||
      readBlobFile(avatarBlobFile(rec));

    if (!data) {
      data = await avatarBase64(rec);
    }

    if (!data) {
      res.writeHead(404, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store"
      });
      res.end("not found\n");
      return true;
    }

    const raw = String(data);
    const match = raw.match(
      /^data:(image\/[a-z0-9.+-]+);base64,/i
    );
    const mime = match
      ? match[1]
      : "image/jpeg";
    const base64 = raw.replace(
      /^data:[^,]+,/,
      ""
    );
    const buffer = Buffer.from(
      base64,
      "base64"
    );

    res.writeHead(200, {
      "Content-Type": mime,
      "Content-Length": buffer.length,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff"
    });
    res.end(buffer);
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/channel"
  ) {
    const body = await readBody(req);
    const rec =
      db.channels.get(body.key) ||
      findRecord(body.key);

    if (!rec) {
      jsonResponse(res, 404, {
        ok: false,
        error: "channel not found"
      });
      return true;
    }

    const fields = body.fields || {};

    const dataAffected =
      applyChannelFields(rec, fields);

    if (dataAffected) {
      rec.listStale = true;
    }

    learnChannel(rec);
    restartChannelTimer(rec);
    notifyConsumers(rec);
    saveDb();

    jsonResponse(res, 200, {
      ok: true,
      dataAffected
    });
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/channel/preset"
  ) {
    const body = await readBody(req);
    const name = presetName(body.name);
    const rec =
      db.channels.get(body.key) ||
      findRecord(body.key);

    if (!rec) {
      jsonResponse(res, 404, {
        ok: false,
        error: "channel not found"
      });
      return true;
    }

    if (!hasPreset(name, "channel")) {
      jsonResponse(res, 404, {
        ok: false,
        error: "preset not found"
      });
      return true;
    }

    applyChannelFields(
      rec,
      defaultPresets[name]
    );
    rec.configured = true;
    rec.listStale = true;
    learnChannel(rec);
    restartChannelTimer(rec);
    notifyConsumers(rec);
    saveDb();

    jsonResponse(res, 200, {
      ok: true,
      name
    });
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/channel/preset-bulk"
  ) {
    const body = await readBody(req);
    const name = presetName(body.name);
    const keys = Array.isArray(body.keys)
      ? body.keys.slice(0, 500)
      : [];

    if (!hasPreset(name, "channel")) {
      jsonResponse(res, 404, {
        ok: false,
        error: "preset not found"
      });
      return true;
    }

    let applied = 0;

    for (const key of keys) {
      const rec =
        db.channels.get(key) ||
        findRecord(key);

      if (!rec) {
        continue;
      }

      applyChannelFields(
        rec,
        defaultPresets[name]
      );
      rec.configured = true;
      rec.listStale = true;
      learnChannel(rec);
      restartChannelTimer(rec);
      notifyConsumers(rec);
      applied += 1;
    }

    saveDb();

    jsonResponse(res, 200, {
      ok: true,
      name,
      applied
    });
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/live/preset"
  ) {
    const body = await readBody(req);
    const name = presetName(body.name);
    const rec =
      db.lives.get(body.key) ||
      findLiveRecord(body.key);

    if (!rec) {
      jsonResponse(res, 404, {
        ok: false,
        error: "live not found"
      });
      return true;
    }

    if (!hasPreset(name, "live")) {
      jsonResponse(res, 404, {
        ok: false,
        error: "preset not found"
      });
      return true;
    }

    applyLiveFields(rec, livePresets[name]);
    rec.configured = true;
    restartLiveTimer(rec);
    refreshLive(rec);
    saveDb();

    jsonResponse(res, 200, {
      ok: true,
      name
    });
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/live/preset-bulk"
  ) {
    const body = await readBody(req);
    const name = presetName(body.name);
    const keys = Array.isArray(body.keys)
      ? body.keys.slice(0, 500)
      : [];

    if (!hasPreset(name, "live")) {
      jsonResponse(res, 404, {
        ok: false,
        error: "preset not found"
      });
      return true;
    }

    let applied = 0;

    for (const key of keys) {
      const rec =
        db.lives.get(key) ||
        findLiveRecord(key);

      if (!rec) {
        continue;
      }

      applyLiveFields(rec, livePresets[name]);
      rec.configured = true;
      restartLiveTimer(rec);
      refreshLive(rec);
      applied += 1;
    }

    saveDb();

    jsonResponse(res, 200, {
      ok: true,
      name,
      applied
    });
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/hub/preset"
  ) {
    const body = await readBody(req);
    const name = presetName(body.name);
    const view = instances.get(body.context);

    if (!view || !view.isHub) {
      jsonResponse(res, 404, {
        ok: false,
        error: "hub not found"
      });
      return true;
    }

    if (!hasPreset(name, "hub")) {
      jsonResponse(res, 404, {
        ok: false,
        error: "preset not found"
      });
      return true;
    }

    applyViewSettings(view, hubPresets[name]);
    persistHubSettings(view);
    pushHubSettingsToPI(view);
    resetBrowsing(view);
    await renderHubIdle(view);
    saveDb();

    jsonResponse(res, 200, {
      ok: true,
      name
    });
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/hub/preset-bulk"
  ) {
    const body = await readBody(req);
    const name = presetName(body.name);

    if (!hasPreset(name, "hub")) {
      jsonResponse(res, 404, {
        ok: false,
        error: "preset not found"
      });
      return true;
    }

    const contexts = Array.isArray(body.contexts)
      ? body.contexts.slice(0, 500)
      : [];

    let applied = 0;

    for (const context of contexts) {
      const view = instances.get(context);

      if (!view || !view.isHub) {
        continue;
      }

      applyViewSettings(view, hubPresets[name]);
      persistHubSettings(view);
      pushHubSettingsToPI(view);
      resetBrowsing(view);
      await renderHubIdle(view);
      applied += 1;
    }

    saveDb();

    jsonResponse(res, 200, {
      ok: true,
      name,
      applied
    });
    return true;
  }

  if (
    req.method === "GET" &&
    pathname === "/api/defaults"
  ) {
    jsonResponse(res, 200, {
      ok: true,
      active: defaultsActive,
      activeLive: liveDefaultsActive,
      activeHub: hubPresetsActive,
      defaults: defaultsSnapshot(channelDefaults),
      liveDefaults: liveDefaultsSnapshot(liveDefaults),
      hubDefaults: hubDefaultsSnapshot(hubPresetDefaults),
      presets: Object.entries(defaultPresets).map(
        ([name, config]) => ({
          name,
          config: defaultsSnapshot(config)
        })
      ),
      livePresets: Object.entries(livePresets).map(
        ([name, config]) => ({
          name,
          config: liveDefaultsSnapshot(config)
        })
      ),
      hubPresets: Object.entries(hubPresets).map(
        ([name, config]) => ({
          name,
          config: hubDefaultsSnapshot(config)
        })
      )
    });
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/defaults"
  ) {
    const body = await readBody(req);
    const kind = presetKind(body.kind);
    const store = presetMap(kind);
    const name =
      presetName(body.name) || presetActive(kind);

    if (!hasPreset(name, kind)) {
      jsonResponse(res, 404, {
        ok: false,
        error: "preset not found"
      });
      return true;
    }

    const fields = body.fields || {};

    /*
     * Each preset is a COMPLETE set — never
     * a sparse diff: merge over the code
     * fallbacks, the current preset and the
     * submitted fields, then persist.
     */
    const merged = {
      ...presetBase(kind),
      ...store[name],
      ...fields
    };

    const clean = {};

    for (const key of presetFieldList(kind)) {
      if (merged[key] !== undefined) {
        clean[key] = merged[key];
      }
    }

    store[name] = clean;

    if (name === presetActive(kind)) {
      setPresetActive(kind, name);
    }

    saveDefaultsFile();

    log(
      `defaults ${kind} preset saved via GUI: ${name} ` +
      `(${Object.keys(clean).join(", ") || "(empty)"})`
    );

    jsonResponse(res, 200, {
      ok: true,
      kind,
      name
    });
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/defaults/create"
  ) {
    const body = await readBody(req);
    const kind = presetKind(body.kind);
    const store = presetMap(kind);
    const name = presetName(body.name);

    if (!name) {
      jsonResponse(res, 400, {
        ok: false,
        error: "preset name is required"
      });
      return true;
    }

    if (hasPreset(name, kind)) {
      jsonResponse(res, 409, {
        ok: false,
        error: "preset already exists"
      });
      return true;
    }

    let base = {
      ...presetBase(kind)
    };

    if (
      body.copyFrom &&
      hasPreset(body.copyFrom, kind)
    ) {
      base = {
        ...presetBase(kind),
        ...store[body.copyFrom]
      };
    }

    store[name] = base;
    saveDefaultsFile();

    jsonResponse(res, 200, {
      ok: true,
      kind,
      name
    });
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/defaults/rename"
  ) {
    const body = await readBody(req);
    const kind = presetKind(body.kind);
    const store = presetMap(kind);
    const from = presetName(body.from);
    const to = presetName(body.to);

    if (!from || !to) {
      jsonResponse(res, 400, {
        ok: false,
        error: "from and to are required"
      });
      return true;
    }

    if (!hasPreset(from, kind)) {
      jsonResponse(res, 404, {
        ok: false,
        error: "preset not found"
      });
      return true;
    }

    if (to !== from && hasPreset(to, kind)) {
      jsonResponse(res, 409, {
        ok: false,
        error: "preset already exists"
      });
      return true;
    }

    store[to] = store[from];
    delete store[from];

    if (presetActive(kind) === from) {
      setPresetActive(kind, to);
    }

    saveDefaultsFile();

    jsonResponse(res, 200, {
      ok: true,
      kind,
      name: to
    });
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/defaults/delete"
  ) {
    const body = await readBody(req);
    const kind = presetKind(body.kind);
    const store = presetMap(kind);
    const name = presetName(body.name);

    if (Object.keys(store).length <= 1) {
      jsonResponse(res, 400, {
        ok: false,
        error: "at least one preset is required"
      });
      return true;
    }

    if (!hasPreset(name, kind)) {
      jsonResponse(res, 404, {
        ok: false,
        error: "preset not found"
      });
      return true;
    }

    delete store[name];

    if (presetActive(kind) === name) {
      setPresetActive(kind, Object.keys(store)[0]);
    }

    saveDefaultsFile();

    jsonResponse(res, 200, {
      ok: true,
      kind,
      active: presetActive(kind)
    });
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/defaults/active"
  ) {
    const body = await readBody(req);
    const kind = presetKind(body.kind);
    const name = presetName(body.name);

    if (!hasPreset(name, kind)) {
      jsonResponse(res, 404, {
        ok: false,
        error: "preset not found"
      });
      return true;
    }

    setPresetActive(kind, name);
    saveDefaultsFile();

    jsonResponse(res, 200, {
      ok: true,
      kind,
      active: presetActive(kind)
    });
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/global"
  ) {
    const body = await readBody(req);
    const f = body.fields || {};

    extractGlobals(
      {
        globalApiKey: f.apiKey,
        globalBrowser: f.browser,
        globalSafariWindow: f.safariWindow,
        globalHours: f.hours,
        globalDays: f.days,
        globalAvatarDays: f.avatarDays,
        globalVideoCount: f.videoCount,
        globalWatchedDays: f.watchedDays,
        globalLiveOffline: f.liveOffline
      },
      true
    );

    refreshAllChannels();

    jsonResponse(res, 200, { ok: true });
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/live"
  ) {
    const body = await readBody(req);
    const rec =
      db.lives.get(body.key) ||
      findLiveRecord(body.key);

    if (!rec) {
      jsonResponse(res, 404, {
        ok: false,
        error: "live not found"
      });
      return true;
    }

    const changed = applyLiveFields(
      rec,
      body.fields || {}
    );

    if (changed) {
      restartLiveTimer(rec);
      refreshLive(rec);
      saveDb();
    }

    jsonResponse(res, 200, {
      ok: true,
      changed
    });
    return true;
  }

  /*
   * Manual record deletion (GUI): the
   * plugin never auto-deletes bound or
   * hibernating records — but test
   * entries should be removable. If a
   * key still references the record, it
   * re-registers on the next add/boot.
   */
  if (
    req.method === "POST" &&
    pathname === "/api/hub"
  ) {
    const body = await readBody(req);
    const view = instances.get(body.context);

    if (!view || !view.isHub) {
      jsonResponse(res, 404, {
        ok: false,
        error: "hub not found"
      });
      return true;
    }

    applyViewSettings(view, body.fields || {});
    persistHubSettings(view);
    pushHubSettingsToPI(view);
    resetBrowsing(view);
    await renderHubIdle(view);

    jsonResponse(res, 200, { ok: true });
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/channel/delete"
  ) {
    const body = await readBody(req);

    let rec = db.channels.get(body.key);
    let mapKey = body.key;

    if (!rec) {
      rec = findRecord(body.key);

      if (rec) {
        mapKey = [...db.channels.keys()].find(
          (k) => db.channels.get(k) === rec
        );
      }
    }

    if (!rec) {
      jsonResponse(res, 404, {
        ok: false,
        error: "channel not found"
      });
      return true;
    }

    for (const [ctx] of rec.consumers) {
      const view = instances.get(ctx);

      if (view && view.rec === rec) {
        view.rec = null;
      }
    }

    rec.consumers.clear();
    db.channels.delete(mapKey);
    saveDb();

    jsonResponse(res, 200, { ok: true });
    return true;
  }

  if (
    req.method === "POST" &&
    pathname === "/api/live/delete"
  ) {
    const body = await readBody(req);

    const rec =
      db.lives.get(body.key) ||
      findLiveRecord(body.key);

    if (!rec) {
      jsonResponse(res, 404, {
        ok: false,
        error: "live not found"
      });
      return true;
    }

    for (const [ctx] of rec.consumers) {
      const view = instances.get(ctx);

      if (view && view.liveRec === rec) {
        view.liveRec = null;
      }
    }

    if (rec.timer) {
      clearTimeout(rec.timer);
      rec.timer = null;
    }

    rec.consumers.clear();
    db.lives.delete(rec.key);
    saveDb();

    jsonResponse(res, 200, { ok: true });
    return true;
  }

  return false;
}

async function openConfigGui() {
  if (!configGuiUrl) {
    log(
      "config GUI is not ready yet",
      "error"
    );
    return;
  }

  try {
    $UD.openUrl(configGuiUrl);
    log("config GUI opened in browser");
  } catch (error) {
    log(
      `failed to open config GUI: ${error.message}`,
      "error"
    );
  }
}

function rememberGuiUrl(url) {
  configGuiUrl = url;

  try {
    fs.writeFileSync(
      GUI_URL_FILE,
      `${url}\n`,
      { mode: 0o600 }
    );

    fs.chmodSync(GUI_URL_FILE, 0o600);
  } catch (error) {
    log(
      `failed to save GUI URL: ${error.message}`,
      "error"
    );
  }
}

async function startConfigGui() {
  if (configGuiStarted) {
    return;
  }

  configGuiStarted = true;

  let guiHtml = null;

  try {
    guiHtml = fs.readFileSync(
      path.join(ROOT_DIR, "gui.html"),
      "utf8"
    );
  } catch (_) {
    log(
      "config GUI disabled: gui.html not found in the plugin folder",
      "error"
    );
    return;
  }

  /*
   * The HTML below is only the startup
   * validation. Each request re-reads
   * gui.html from disk so UI tweaks apply
   * without restarting the plugin process
   * (Studio keeps it alive across edits).
   */

  try {
    const http = await import("node:http");

    const server = http.createServer(
      async (req, res) => {
        try {
          const url = new URL(
            req.url,
            "http://localhost"
          );
          const pathname = url.pathname;
          const port =
            (server.address() &&
              server.address().port) ||
            req.socket.localPort;

          /*
           * Host allowlist defeats DNS
           * rebinding: a page served from
           * evil.example cannot make the
           * browser reach a 127.0.0.1 server
           * while keeping its own Host header.
           */
          if (!guiHostAllowed(req, port)) {
            res.writeHead(403, {
              "Content-Type":
                "text/plain; charset=utf-8",
              "Cache-Control": "no-store"
            });
            res.end("Forbidden\n");
            return;
          }

          const authorized = guiAuthorized(
            req,
            url
          );

          if (pathname.startsWith("/api/")) {
            if (!authorized) {
              jsonResponse(res, 401, {
                ok: false,
                error: "unauthorized"
              });
              return;
            }

            if (
              req.method !== "GET" &&
              req.method !== "HEAD"
            ) {
              if (!guiOriginAllowed(req, port)) {
                jsonResponse(res, 403, {
                  ok: false,
                  error: "bad origin"
                });
                return;
              }

              /*
               * JSON-only bodies: a cross-site
               * HTML form cannot send this
               * Content-Type without a CORS
               * preflight, which this server
               * never grants.
               */
              const contentType = String(
                req.headers["content-type"] || ""
              ).toLowerCase();

              if (
                !contentType.startsWith(
                  "application/json"
                )
              ) {
                jsonResponse(res, 415, {
                  ok: false,
                  error:
                    "expected application/json"
                });
                return;
              }
            }
          }

          if (
            await handleGuiApi(
              req,
              res,
              pathname
            )
          ) {
            return;
          }

          if (
            req.method === "GET" &&
            pathname === "/"
          ) {
            if (!authorized) {
              res.writeHead(401, {
                "Content-Type":
                  "text/plain; charset=utf-8",
                "Cache-Control": "no-store"
              });
              res.end(
                "YouTube Flow: abre o URL com ?token=… " +
                  "(vê o log do plugin).\n"
              );
              return;
            }

            const headers = {
              "Content-Type":
                "text/html; charset=utf-8",
              "Cache-Control": "no-store",
              "X-Content-Type-Options": "nosniff",
              "Referrer-Policy": "no-referrer"
            };

            if (
              !requestCookies(req)[GUI_COOKIE]
            ) {
              headers["Set-Cookie"] =
                `${GUI_COOKIE}=${GUI_TOKEN}; ` +
                "Max-Age=31536000; HttpOnly; " +
                "SameSite=Strict; Path=/";
            }

            res.writeHead(200, headers);
            let html = guiHtml;

            try {
              html = fs.readFileSync(
                path.join(ROOT_DIR, "gui.html"),
                "utf8"
              );
            } catch (_) {}

            res.end(html);
            return;
          }

          jsonResponse(res, 404, {
            ok: false
          });
        } catch (error) {
          jsonResponse(res, 500, {
            ok: false,
            error: error.message
          });
        }
      }
    );

    /*
     * Fixed port so the URL is known
     * without reading the logs; falls
     * back to a random port if busy.
     */
    const GUI_PORT = 47123;

    server.on("error", (error) => {
      if (error.code === "EADDRINUSE") {
        server.listen(0, "127.0.0.1", () => {
          const port = server.address().port;

          rememberGuiUrl(
            `http://127.0.0.1:${port}/?token=${GUI_TOKEN}`
          );

          log(
            `config GUI → ${configGuiUrl} ` +
            `(port ${GUI_PORT} busy, random port assigned)`
          );
        });

        return;
      }

      log(
        `config GUI failed: ${error.message}`,
        "error"
      );
    });

    server.listen(GUI_PORT, "127.0.0.1", () => {
      rememberGuiUrl(
        `http://127.0.0.1:${GUI_PORT}/?token=${GUI_TOKEN}`
      );

      log(
        `config GUI → ${configGuiUrl}`
      );
    });
  } catch (error) {
    log(
      `config GUI failed to start: ${error.message}`,
      "error"
    );
  }
}

startConfigGui();
