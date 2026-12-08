import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";

import {
  jsonResponse,
  readBody,
  requestCookies,
  guiAuthorized,
  guiHostAllowed,
  guiOriginAllowed,
  startGuiServer
} from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/gui-server.js";

test("requestCookies: parses and decodes", () => {
  assert.deepEqual(
    requestCookies({
      headers: {
        cookie: "a=1; b=hello%20world; c"
      }
    }),
    {
      a: "1",
      b: "hello world"
    }
  );
});

test("guiAuthorized: header, query and cookie", () => {
  const token = "abc123";
  const url = new URL("http://127.0.0.1:47123/api/state?token=abc123");

  assert.equal(
    guiAuthorized(
      { headers: { "x-ytflow-token": token } },
      new URL("http://127.0.0.1:47123/"),
      token,
      "c"
    ),
    true
  );

  assert.equal(guiAuthorized({ headers: {} }, url, token, "c"), true);

  assert.equal(
    guiAuthorized(
      { headers: { cookie: "c=abc123" } },
      new URL("http://127.0.0.1:47123/"),
      token,
      "c"
    ),
    true
  );

  assert.equal(
    guiAuthorized({ headers: {} }, new URL("http://127.0.0.1:47123/"), token, "c"),
    false
  );
});

test("Host and Origin allowlists", () => {
  assert.equal(guiHostAllowed({ headers: { host: "127.0.0.1:47123" } }, 47123), true);
  assert.equal(guiHostAllowed({ headers: { host: "evil.example" } }, 47123), false);
  assert.equal(
    guiOriginAllowed(
      {
        headers: {
          origin: "http://localhost:47123"
        }
      },
      47123
    ),
    true
  );
  assert.equal(guiOriginAllowed({ headers: { origin: "https://evil.example" } }, 47123), false);
});

test("readBody: JSON and empty body", async () => {
  assert.deepEqual(await readBody(Readable.from([JSON.stringify({ ok: true })])), { ok: true });

  assert.deepEqual(await readBody(Readable.from([])), {});
});

test("jsonResponse: JSON headers and body", () => {
  let status = null;
  let headers = null;
  let body = null;

  jsonResponse(
    {
      writeHead(nextStatus, nextHeaders) {
        status = nextStatus;
        headers = nextHeaders;
      },
      end(value) {
        body = value;
      }
    },
    200,
    { ok: true }
  );

  assert.equal(status, 200);
  assert.equal(headers["Content-Type"], "application/json; charset=utf-8");
  assert.equal(body, '{"ok":true}');
});

test("startGuiServer: auth, cookie and API callback", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ytflow-gui-"));
  fs.writeFileSync(path.join(root, "gui.html"), "<h1>GUI</h1>");

  const info = await startGuiServer({
    port: 0,
    token: "secret",
    cookie: "ytflow_gui",
    rootDir: root,
    handleApi: async (req, res, pathname) => {
      if (pathname === "/api/state") {
        jsonResponse(res, 200, { ok: true });
        return true;
      }

      return false;
    }
  });

  try {
    const noToken = await fetch(`http://127.0.0.1:${info.port}/`);

    assert.equal(noToken.status, 401);

    const html = await fetch(info.url);

    assert.equal(html.status, 200);
    assert.match(html.headers.get("set-cookie"), /ytflow_gui=secret/);
    assert.match(await html.text(), /GUI/);

    const api = await fetch(`http://127.0.0.1:${info.port}/api/state`, {
      headers: { "x-ytflow-token": "secret" }
    });

    assert.equal(api.status, 200);
    assert.deepEqual(await api.json(), { ok: true });
  } finally {
    await new Promise((resolve) => info.server.close(resolve));
    fs.rmSync(root, {
      recursive: true,
      force: true
    });
  }
});
