/*
 * Headless GUI smoke test.
 *
 * Serves gui.html with a small API fixture, drives Chrome through the
 * DevTools protocol and checks the main interactions that have broken
 * before (tabs, filters, bulk selection, locale and validation).
 *
 * Run: node tests/gui-smoke.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const WebSocket = require("../com.ulanzi.YouTubeFlow.ulanziPlugin/node_modules/ws");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN = path.join(ROOT, "com.ulanzi.YouTubeFlow.ulanziPlugin");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function readLocale(lang) {
  return JSON.parse(
    fs.readFileSync(path.join(PLUGIN, "resources", "locales", `gui.${lang}.json`), "utf8")
  );
}

function channelConfig() {
  return {
    refreshMinutes: 60,
    activeHours: "",
    activeDays: "",
    videoCount: 30,
    watchedDays: 90,
    ignoreShorts: true,
    shortsMaxMinutes: 3,
    ignoreKeywords: "",
    idleTitle: "",
    dynamicWindows: true,
    windowIntervalMin: 15,
    checkLive: true,
    displayMode: "unwatched",
    pressAction: "open-unwatched",
    livePriorityImage: true,
    livePriorityOpen: false,
    showCount: true,
    navMode: "new-then-latest",
    idleSeconds: 30,
    playbackSpeed: 1,
    videoQuality: "1080",
    autoLike: false,
    autoFullscreen: false,
    browser: "system",
    apiKeySet: false
  };
}

function stateFixture() {
  const now = Date.now();

  return {
    ok: true,
    meta: {
      version: "0.0.0-test",
      build: "test",
      platform: "darwin",
      arch: "arm64",
      node: "v20",
      pid: 1,
      uptimeSeconds: 1,
      apiKeySet: true,
      dbBytes: 0,
      blobs: { files: 0, bytes: 0 }
    },
    globals: {
      browser: "system",
      safariWindow: "active",
      hours: "",
      days: "",
      avatarDays: "30",
      videoCount: "30",
      watchedDays: "30",
      liveOffline: "Offline",
      apiKeySet: true
    },
    channels: [
      {
        key: "UC1",
        channelId: "@alpha",
        channelUC: "UC1",
        channelName: "Alpha Channel",
        managedBy: "action",
        config: channelConfig(),
        meta: {
          unwatchedCount: 2,
          videosCount: 3,
          lastFetch: now,
          lastError: null,
          failCount: 0,
          learned: "learning",
          confidence: "low",
          historyImported: true,
          refreshAuto: false,
          quality: null,
          avatar: false,
          avatarVersion: 0,
          bindings: [{ position: "1_0", controller: "key", seen: true }],
          scan: {
            pages: 3,
            shorts: 20,
            upcoming: 0,
            target: 30,
            kept: 30,
            capped: false,
            at: now
          }
        }
      }
    ],
    lives: [
      {
        key: "live1",
        liveUrl: "https://www.youtube.com/watch?v=abcdefghijk",
        videoId: "abcdefghijk",
        videoTitle: "Live Channel",
        config: {
          idleTitle: "",
          thumbMinutes: 60,
          videoQuality: "1080",
          autoFullscreen: false,
          browser: "system"
        },
        meta: {
          isOffline: false,
          lastFetch: now,
          lastError: null,
          hasThumb: false,
          bindings: [{ position: "2_0", controller: "key", seen: true }]
        }
      }
    ],
    hubs: [
      {
        context: "ctx___hub",
        position: "3_0",
        controller: "key",
        channels: 1,
        settings: {
          hubChannels: "@alpha",
          hubPress: "oldest-all",
          hubIdleTitle: "News Hub",
          idleSeconds: 30,
          defVideoCount: 10,
          defWatchedDays: 7,
          defRefreshMinutes: 60,
          defIgnoreShorts: true,
          defCheckLive: true,
          hubButtonImage: "list",
          hubKnobPress: "screen",
          hubIdleImage: "video",
          hubIcon: ""
        }
      }
    ]
  };
}

function defaultsFixture() {
  return {
    ok: true,
    active: "Channel default",
    presets: [{ name: "Channel default", config: channelConfig() }],
    activeLive: "Live default",
    livePresets: [
      {
        name: "Live default",
        config: {
          idleTitle: "",
          thumbMinutes: 60,
          videoQuality: "1080",
          autoFullscreen: false,
          browser: "system"
        }
      }
    ],
    activeHub: "Hub default",
    hubPresets: [
      {
        name: "Hub default",
        config: {
          hubPress: "oldest-all",
          hubIdleTitle: "",
          idleSeconds: 30,
          defVideoCount: 10,
          defWatchedDays: 7,
          defRefreshMinutes: 60,
          defIgnoreShorts: true,
          defCheckLive: true,
          hubButtonImage: "list",
          hubKnobPress: "screen",
          hubIdleImage: "video"
        }
      }
    ]
  };
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function startFixtureServer(posts) {
  const guiHtml = fs.readFileSync(path.join(PLUGIN, "gui.html"), "utf8");
  const locales = {
    en: readLocale("en"),
    pt_PT: readLocale("pt_PT"),
    pt_BR: readLocale("pt_BR")
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const send = (status, data) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
      });
      res.end(JSON.stringify(data));
    };

    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store"
      });
      res.end(guiHtml);
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/locales") {
      send(200, { ok: true, locales });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/state") {
      send(200, stateFixture());
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/defaults") {
      send(200, defaultsFixture());
      return;
    }

    if (req.method === "POST") {
      let body = "";

      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        try {
          posts.push({ path: url.pathname, body: JSON.parse(body || "{}") });
        } catch (_) {
          posts.push({ path: url.pathname, body: null });
        }

        send(200, { ok: true, changed: true, applied: 1 });
      });
      return;
    }

    send(404, { ok: false });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function chromePath() {
  const candidates = [
    process.env.CHROME_BIN,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser"
  ];

  return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || null;
}

async function cdpJson(port, method, urlPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path: urlPath }, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => {
        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(error);
        }
      });
    });
    req.on("error", reject);
    req.end();
  });
}

async function main() {
  const posts = [];
  const { server, port: httpPort } = await startFixtureServer(posts);
  const debugPort = await freePort();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ytflow-smoke-"));
  const binary = chromePath();

  if (!binary) {
    server.close();
    throw new Error("Google Chrome not found; set CHROME_BIN");
  }

  const chrome = spawn(
    binary,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      `--remote-debugging-port=${debugPort}`,
      "--remote-allow-origins=*",
      `--user-data-dir=${profile}`,
      "about:blank"
    ],
    { stdio: "ignore" }
  );

  try {
    let version = null;

    for (let i = 0; i < 40 && !version; i += 1) {
      try {
        version = await cdpJson(debugPort, "GET", "/json/version");
      } catch (_) {
        await sleep(250);
      }
    }

    assert.ok(version, "Chrome DevTools did not start");

    const tab = await cdpJson(debugPort, "PUT", "/json/new?about:blank");
    const ws = new WebSocket(tab.webSocketDebuggerUrl);

    let id = 0;
    const pending = new Map();
    const errors = [];

    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);

      if (message.id && pending.has(message.id)) {
        pending.get(message.id)(message);
        pending.delete(message.id);
      }

      if (message.method === "Runtime.exceptionThrown") {
        errors.push(
          message.params.exceptionDetails.exception?.description ||
            message.params.exceptionDetails.text
        );
      }

      if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
        errors.push(message.params.args.map((arg) => arg.value || arg.description).join(" "));
      }
    };

    const send = (method, params = {}) =>
      new Promise((resolve) => {
        const messageId = ++id;
        pending.set(messageId, resolve);
        ws.send(JSON.stringify({ id: messageId, method, params }));
      });

    const evaluate = async (expression) => {
      const result = await send("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true
      });

      if (result.result?.exceptionDetails) {
        throw new Error(JSON.stringify(result.result.exceptionDetails));
      }

      return result.result?.result?.value;
    };

    const waitFor = async (expression, label) => {
      for (let i = 0; i < 60; i += 1) {
        if (await evaluate(expression)) {
          return;
        }

        await sleep(100);
      }

      throw new Error(`timeout waiting for ${label}`);
    };

    await new Promise((resolve) => (ws.onopen = resolve));
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    });
    await send("Page.navigate", { url: `http://127.0.0.1:${httpPort}/` });
    await waitFor("document.querySelectorAll('#ch-list .ch-item').length > 0", "channel list");

    assert.equal(await evaluate("document.querySelector('h1').textContent"), "YouTube Flow Config");
    assert.equal(
      await evaluate("document.getElementById('tab-btn-channels').textContent"),
      "Channels"
    );

    // Locale switch.
    assert.equal(
      await evaluate(`(function () {
        var select = document.getElementById('lang');
        select.value = 'pt_BR';
        select.onchange({ target: select });
        return document.getElementById('tab-btn-channels').textContent;
      })()`),
      "Canais"
    );
    assert.equal(
      await evaluate("document.querySelector('h1').textContent"),
      "Configuração do YouTube Flow"
    );
    assert.equal(await evaluate("document.documentElement.lang"), "pt-BR");

    await evaluate(`(function () {
      var select = document.getElementById('lang');
      select.value = 'en';
      select.onchange({ target: select });
    })()`);

    // Hubs: bulk fields and filter.
    await evaluate("document.getElementById('tab-btn-hubs').click()");
    await waitFor("document.querySelectorAll('#hub-list .ch-item').length === 1", "hub list");
    assert.ok(
      await evaluate(
        "Array.from(document.querySelectorAll('#bulk-field option')).some((o) => o.value === 'hubChannels')"
      ),
      "hub bulk fields"
    );
    assert.equal(
      await evaluate(`(function () {
        var input = document.getElementById('hub-search');
        input.value = 'no-such-hub';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return document.querySelectorAll('#hub-list .ch-item').length;
      })()`),
      0
    );
    assert.equal(
      await evaluate(`(function () {
        var input = document.getElementById('hub-search');
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return document.querySelectorAll('#hub-list .ch-item').length;
      })()`),
      1
    );

    // Lives: bulk fields.
    await evaluate("document.getElementById('tab-btn-lives').click()");
    await waitFor("document.querySelectorAll('#live-list .ch-item').length === 1", "live list");
    assert.ok(
      await evaluate(
        "Array.from(document.querySelectorAll('#bulk-field option')).some((o) => o.value === 'liveUrl')"
      ),
      "live bulk fields"
    );

    // Channels: selection count and preset button state.
    await evaluate("document.getElementById('tab-btn-channels').click()");
    const selection = await evaluate(`(function () {
      var checkbox = document.querySelector('#ch-list .ch-item input[type=checkbox]');
      checkbox.checked = true;
      checkbox.onclick({ stopPropagation: function () {} });
      var selected = document.getElementById('bulk-count').textContent;
      var enabled = !document.getElementById('bulk-preset-apply').disabled;
      document.getElementById('sel-clear').click();
      return {
        selected: selected,
        enabled: enabled,
        cleared: document.getElementById('bulk-count').textContent,
        disabledAfterClear: document.getElementById('bulk-preset-apply').disabled
      };
    })()`);
    assert.equal(selection.selected, "1");
    assert.equal(selection.enabled, true);
    assert.equal(selection.cleared, "0");
    assert.equal(selection.disabledAfterClear, true);

    // Validation: 100 must be rejected, 51 must be saved.
    await evaluate(`(function () {
      document.querySelector('#ch-list .ch-item').click();
    })()`);
    await waitFor(
      "document.querySelector('#detail [data-field-key=\"videoCount\"]') !== null",
      "videoCount field"
    );
    const invalid = await evaluate(`(function () {
      var input = document.querySelector('#detail [data-field-key="videoCount"]');
      input.value = '100';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      var error = document.querySelector('#detail .ferror');
      return error ? error.textContent : null;
    })()`);
    assert.match(invalid || "", /99/);

    await evaluate(`(function () {
      var input = document.querySelector('#detail [data-field-key="videoCount"]');
      input.value = '51';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(700);
    assert.equal(await evaluate("document.querySelector('#detail .ferror') ? 1 : 0"), 0);
    assert.ok(
      posts.some(
        (post) =>
          post.path === "/api/channel" &&
          post.body?.key === "UC1" &&
          String(post.body?.fields?.videoCount) === "51"
      ),
      "51 should be posted"
    );

    // Diagnostics must surface the adaptive scan cost.
    await evaluate("document.getElementById('tab-btn-diagnostics').click()");
    await sleep(300);
    const diagnostics = await evaluate("document.getElementById('diagnostics-pane').textContent");
    assert.match(diagnostics, /Scan cost/);
    assert.match(diagnostics, /Alpha Channel/);

    assert.deepEqual(errors, []);
    ws.close();
    console.log("gui smoke: ok");
  } finally {
    chrome.kill("SIGTERM");
    server.close();

    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
    } catch (_) {}
  }
}

main().catch((error) => {
  console.error("gui smoke failed:", error.message);
  process.exit(1);
});
