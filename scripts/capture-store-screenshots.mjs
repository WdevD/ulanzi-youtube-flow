/*
 * Capture Community Store screenshots from the running config GUI.
 * Dev-only: requires Chrome and the plugin running locally.
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const WebSocket = require("../com.ulanzi.YouTubeFlow.ulanziPlugin/node_modules/ws");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "resources");
const CHROME =
  process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const TOKEN_FILE = path.join(
  os.homedir(),
  "Library/Application Support/Ulanzi/UlanziDeck/Plugins/com.ulanzi.YouTubeFlow.ulanziPlugin/gui-token"
);

function guiUrl() {
  if (process.env.YTFLOW_GUI_URL) {
    return process.env.YTFLOW_GUI_URL;
  }

  const token = fs.readFileSync(TOKEN_FILE, "utf8").trim();

  return `http://127.0.0.1:47123/?token=${token}`;
}

function httpJson(port, method, urlPath) {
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ytflow-shot-"));
  const port = 9333;
  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      `--remote-debugging-port=${port}`,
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
        version = await httpJson(port, "GET", "/json/version");
      } catch (_) {
        await sleep(250);
      }
    }

    if (!version) {
      throw new Error("Chrome DevTools did not start");
    }

    const tab = await httpJson(port, "PUT", "/json/new?about:blank");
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
    await send("Page.navigate", { url: guiUrl() });
    await sleep(4500);

    await evaluate(`(function () {
      document.documentElement.dataset.theme = 'light';
      var row = document.querySelector('#ch-list .ch-item');
      if (row) row.click();
    })()`);
    await sleep(700);
    await capture("screenshot-channels.png");

    await evaluate(`document.getElementById('tab-btn-hubs').click()`);
    await sleep(700);
    await capture("screenshot-hubs.png");

    await evaluate(`document.getElementById('tab-btn-defaults').click()`);
    await sleep(700);
    await capture("screenshot-defaults.png");

    ws.close();
  } finally {
    chrome.kill("SIGTERM");
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
    } catch (_) {}
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
