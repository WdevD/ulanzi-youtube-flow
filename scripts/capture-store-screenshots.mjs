/*
 * Capture Community Store screenshots from the config GUI using the
 * fictional fixture data from tests/gui-fixtures.mjs. No real channels,
 * avatars or API keys are involved.
 *
 * Run: node scripts/capture-store-screenshots.mjs
 */
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { startFixtureServer } from "../tests/gui-fixtures.mjs";

const require = createRequire(import.meta.url);
const WebSocket = require("../com.ulanzi.YouTubeFlow.ulanziPlugin/node_modules/ws");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "resources");
const CHROME =
  process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function cdpJson(port, method, urlPath) {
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

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  const { server, port: httpPort } = await startFixtureServer([]);
  const debugPort = await freePort();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ytflow-shot-"));
  const chrome = spawn(
    CHROME,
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

    if (!version) {
      throw new Error("Chrome DevTools did not start");
    }

    const tab = await cdpJson(debugPort, "PUT", "/json/new?about:blank");
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    let id = 0;
    const pending = new Map();

    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);

      if (message.id && pending.has(message.id)) {
        pending.get(message.id)(message);
        pending.delete(message.id);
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

    const capture = async (name) => {
      const shot = await send("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: false
      });
      fs.writeFileSync(path.join(OUT, name), Buffer.from(shot.result.data, "base64"));
      console.log(`saved resources/${name}`);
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
    await sleep(4000);

    await evaluate(`(function () {
      document.documentElement.dataset.theme = 'light';
      var rows = Array.prototype.slice.call(document.querySelectorAll('#ch-list .ch-item'));
      var row = rows.find(function (item) { return item.textContent.indexOf('Tech Explained') !== -1; });
      if (row) row.click();
    })()`);
    await sleep(600);
    await capture("screenshot-channels.png");

    await evaluate(`(function () {
      document.getElementById('tab-btn-hubs').click();
      var rows = Array.prototype.slice.call(document.querySelectorAll('#hub-list .ch-item'));
      var row = rows.find(function (item) { return item.textContent.indexOf('Learning Hub') !== -1; });
      if (row) row.click();
    })()`);
    await sleep(600);
    await capture("screenshot-hubs.png");

    await evaluate(`(function () {
      document.getElementById('tab-btn-lives').click();
      var rows = Array.prototype.slice.call(document.querySelectorAll('#live-list .ch-item'));
      var row = rows.find(function (item) { return item.textContent.indexOf('Launch Live') !== -1; });
      if (row) row.click();
    })()`);
    await sleep(600);
    await capture("screenshot-lives.png");

    await evaluate(`document.getElementById('tab-btn-defaults').click()`);
    await sleep(600);
    await capture("screenshot-defaults.png");

    await evaluate(`document.getElementById('tab-btn-diagnostics').click()`);
    await sleep(600);
    await capture("screenshot-diagnostics.png");

    ws.close();
  } finally {
    chrome.kill("SIGTERM");
    server.close();

    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
    } catch (_) {}
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
