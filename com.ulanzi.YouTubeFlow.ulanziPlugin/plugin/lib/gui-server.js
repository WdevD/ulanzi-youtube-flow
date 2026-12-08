/*
 * Local configuration GUI server and its authentication helpers.
 *
 * The server only listens on loopback, checks Host/Origin, requires a
 * token (header, query or HttpOnly cookie), and accepts JSON-only POSTs.
 * Route handling stays in app.js via the `handleApi` callback.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

export function jsonResponse(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer"
  });
  res.end(JSON.stringify(data));
}

export function readBody(req) {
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

export function requestCookies(req) {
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

export function constantTimeEqual(a, b) {
  const left = Buffer.from(String(a || ""), "utf8");
  const right = Buffer.from(String(b || ""), "utf8");

  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function guiAuthorized(req, url, token, cookieName) {
  const header = req.headers["x-ytflow-token"];

  if (typeof header === "string" && constantTimeEqual(header, token)) {
    return true;
  }

  const query = url.searchParams.get("token");

  if (query && constantTimeEqual(query, token)) {
    return true;
  }

  const cookie = requestCookies(req)[cookieName];

  return Boolean(cookie && constantTimeEqual(cookie, token));
}

export function guiHostAllowed(req, port) {
  const host = String(req.headers.host || "")
    .trim()
    .toLowerCase();

  return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}

export function guiOriginAllowed(req, port) {
  const origin = req.headers.origin;

  if (!origin) {
    return true;
  }

  const value = String(origin).trim().toLowerCase();

  return value === `http://127.0.0.1:${port}` || value === `http://localhost:${port}`;
}

export function startGuiServer(options) {
  const requestedPort = Number(options.port) || 0;
  const host = options.host || "127.0.0.1";
  const token = options.token;
  const cookie = options.cookie;
  const rootDir = options.rootDir;
  const handleApi = options.handleApi;
  const onStarted = typeof options.onStarted === "function" ? options.onStarted : null;
  const log = typeof options.log === "function" ? options.log : () => {};

  const guiFile = path.join(rootDir, "gui.html");

  try {
    fs.readFileSync(guiFile, "utf8");
  } catch (_) {
    const error = new Error("gui.html not found in the plugin folder");

    log(`config GUI disabled: ${error.message}`, "error");
    return Promise.reject(error);
  }

  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url, "http://localhost");
        const pathname = url.pathname;
        const port = (server.address() && server.address().port) || req.socket.localPort;

        /*
         * Host allowlist defeats DNS rebinding: a page from
         * evil.example cannot reach 127.0.0.1 while keeping its
         * own Host header.
         */
        if (!guiHostAllowed(req, port)) {
          res.writeHead(403, {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store"
          });
          res.end("Forbidden\n");
          return;
        }

        const authorized = guiAuthorized(req, url, token, cookie);

        if (pathname.startsWith("/api/")) {
          if (!authorized) {
            jsonResponse(res, 401, {
              ok: false,
              error: "unauthorized"
            });
            return;
          }

          if (req.method !== "GET" && req.method !== "HEAD") {
            if (!guiOriginAllowed(req, port)) {
              jsonResponse(res, 403, {
                ok: false,
                error: "bad origin"
              });
              return;
            }

            /*
             * JSON-only bodies: a cross-site HTML form cannot
             * send this Content-Type without a CORS preflight,
             * which this server never grants.
             */
            const contentType = String(req.headers["content-type"] || "").toLowerCase();

            if (!contentType.startsWith("application/json")) {
              jsonResponse(res, 415, {
                ok: false,
                error: "expected application/json"
              });
              return;
            }
          }
        }

        if (await handleApi(req, res, pathname, url)) {
          return;
        }

        if (req.method === "GET" && pathname === "/") {
          if (!authorized) {
            res.writeHead(401, {
              "Content-Type": "text/plain; charset=utf-8",
              "Cache-Control": "no-store"
            });
            res.end("YouTube Flow: open the URL with ?token=… " + "(see the plugin log).\n");
            return;
          }

          const headers = {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer"
          };

          if (!requestCookies(req)[cookie]) {
            headers["Set-Cookie"] =
              `${cookie}=${token}; ` + "Max-Age=31536000; HttpOnly; " + "SameSite=Strict; Path=/";
          }

          res.writeHead(200, headers);

          let html = "";

          try {
            html = fs.readFileSync(guiFile, "utf8");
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
    });

    const listen = (port, random) => {
      server.once("error", (error) => {
        if (error.code === "EADDRINUSE" && !random) {
          listen(0, true);
          return;
        }

        reject(error);
      });

      server.listen(port, host, () => {
        const actualPort = server.address().port;
        const info = {
          server,
          port: actualPort,
          url: `http://${host}:${actualPort}/?token=${token}`,
          randomPort: random
        };

        if (onStarted) {
          try {
            onStarted(info);
          } catch (_) {}
        }

        resolve(info);
      });
    };

    listen(requestedPort, false);
  });
}
