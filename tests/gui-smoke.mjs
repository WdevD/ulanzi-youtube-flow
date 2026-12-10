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

const require = createRequire(import.meta.url);
const WebSocket = require("../com.ulanzi.YouTubeFlow.ulanziPlugin/node_modules/ws");

import { startFixtureServer } from "./gui-fixtures.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

  const chromeArgs = [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    `--remote-debugging-port=${debugPort}`,
    "--remote-allow-origins=*",
    `--user-data-dir=${profile}`,
    "about:blank"
  ];

  if (process.platform === "linux") {
    chromeArgs.unshift("--no-sandbox");
  }

  console.log(`chrome: ${binary}`);
  const chrome = spawn(binary, chromeArgs, { stdio: "ignore" });

  chrome.on("error", (error) => {
    console.error(`chrome spawn failed: ${error.message}`);
  });

  try {
    let version = null;

    for (let i = 0; i < 60 && !version; i += 1) {
      try {
        version = await cdpJson(debugPort, "GET", "/json/version");
      } catch (_) {
        await sleep(500);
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
    await waitFor("document.querySelectorAll('#hub-list .ch-item').length === 2", "hub list");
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
      2
    );

    // Lives: bulk fields.
    await evaluate("document.getElementById('tab-btn-lives').click()");
    await waitFor("document.querySelectorAll('#live-list .ch-item').length === 2", "live list");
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

    // Hubs: bulk apply must target hubs, not channels.
    await evaluate("document.getElementById('tab-btn-hubs').click()");
    await waitFor("document.querySelectorAll('#hub-list .ch-item').length === 2", "hub bulk list");
    const hubBulk = await evaluate(`(function () {
      window.__confirmMessages = [];
      window.confirm = function (message) {
        window.__confirmMessages.push(message);
        return true;
      };

      var checkbox = document.querySelector('#hub-list .ch-item input[type=checkbox]');
      checkbox.checked = true;
      checkbox.onclick({ stopPropagation: function () {} });

      var field = document.getElementById('bulk-field');
      field.value = 'hubIdleTitle';
      field.onchange();

      document.getElementById('bulk-value').value = 'Bulk Hub';
      document.getElementById('bulk-apply').click();

      return {
        count: document.getElementById('bulk-count').textContent,
        messages: window.__confirmMessages.slice()
      };
    })()`);
    await sleep(600);
    assert.equal(hubBulk.count, "1");
    assert.match(hubBulk.messages[0] || "", /hub/i);
    assert.ok(
      posts.some(
        (post) =>
          post.path === "/api/hub" &&
          post.body?.fields?.hubIdleTitle === "Bulk Hub" &&
          String(post.body?.context || "").startsWith("demo___hub")
      ),
      "hub bulk should POST /api/hub with a hub context"
    );
    await evaluate("document.getElementById('hub-sel-clear').click()");

    // Lives: bulk apply must target lives, not channels.
    await evaluate("document.getElementById('tab-btn-lives').click()");
    await waitFor(
      "document.querySelectorAll('#live-list .ch-item').length === 2",
      "live bulk list"
    );
    const liveBulk = await evaluate(`(function () {
      window.__confirmMessages = [];

      var checkbox = document.querySelector('#live-list .ch-item input[type=checkbox]');
      checkbox.checked = true;
      checkbox.onclick({ stopPropagation: function () {} });

      var field = document.getElementById('bulk-field');
      field.value = 'idleTitle';
      field.onchange();

      document.getElementById('bulk-value').value = 'Bulk Live';
      document.getElementById('bulk-apply').click();

      return {
        count: document.getElementById('bulk-count').textContent,
        messages: window.__confirmMessages.slice()
      };
    })()`);
    await sleep(600);
    assert.equal(liveBulk.count, "1");
    assert.match(liveBulk.messages[0] || "", /live/i);
    assert.ok(
      posts.some(
        (post) =>
          post.path === "/api/live" &&
          post.body?.fields?.idleTitle === "Bulk Live" &&
          String(post.body?.key || "").startsWith("demo_live")
      ),
      "live bulk should POST /api/live with a live key"
    );
    await evaluate("document.getElementById('live-sel-clear').click()");

    // Validation: 100 must be rejected, 51 must be saved.
    await evaluate("document.getElementById('tab-btn-channels').click()");
    await evaluate(`(function () {
      var rows = Array.prototype.slice.call(document.querySelectorAll('#ch-list .ch-item'));
      var row = rows.find(function (item) { return item.textContent.indexOf('Tech Explained') !== -1; });
      if (row) { row.click(); }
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
          post.body?.key === "UC_DEMO_TECH" &&
          String(post.body?.fields?.videoCount) === "51"
      ),
      "51 should be posted"
    );

    // Diagnostics must surface the adaptive scan cost.
    await evaluate("document.getElementById('tab-btn-diagnostics').click()");
    await sleep(300);
    const diagnostics = await evaluate("document.getElementById('diagnostics-pane').textContent");
    assert.match(diagnostics, /Scan cost/);
    assert.match(diagnostics, /Last open/);
    assert.match(diagnostics, /Close chat/);
    assert.match(diagnostics, /Tech Explained/);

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
