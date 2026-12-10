/*
 * Demo data and a tiny API server for the GUI smoke test and the store
 * screenshots. Everything here is fictional — never use real channels.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN = path.join(ROOT, "com.ulanzi.YouTubeFlow.ulanziPlugin");

function readLocale(lang) {
  return JSON.parse(
    fs.readFileSync(path.join(PLUGIN, "resources", "locales", `gui.${lang}.json`), "utf8")
  );
}

function channelConfig(overrides = {}) {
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
    apiKeySet: false,
    ...overrides
  };
}

function channel(key, id, name, unwatched, scan) {
  return {
    key,
    channelId: id,
    channelUC: key,
    channelName: name,
    managedBy: "action",
    config: channelConfig(),
    meta: {
      unwatchedCount: unwatched,
      videosCount: 30,
      lastFetch: Date.now() - 18 * 60 * 1000,
      lastError: null,
      failCount: 0,
      learned: "learning",
      confidence: "medium",
      historyImported: true,
      refreshAuto: false,
      quality: null,
      avatar: false,
      avatarVersion: 0,
      bindings: [{ position: "1_0", controller: "key", seen: true }],
      scan: scan || {
        pages: 1,
        shorts: 0,
        upcoming: 0,
        target: 30,
        kept: 30,
        capped: false,
        backoff: false,
        at: Date.now() - 18 * 60 * 1000
      },
      closeChat: {
        at: Date.now() - 18 * 60 * 1000,
        browser: "chrome",
        final: "closed"
      },
      open: {
        at: Date.now() - 18 * 60 * 1000,
        browser: "chrome",
        source: "script",
        windowId: 1234,
        tab: 5,
        unsupported: false,
        error: null
      }
    }
  };
}

export function stateFixture() {
  const now = Date.now();

  return {
    ok: true,
    meta: {
      version: "0.9.14",
      build: "demo",
      platform: "darwin",
      arch: "arm64",
      node: "v20",
      pid: 1,
      uptimeSeconds: 86_400,
      apiKeySet: true,
      dbBytes: 2_400_000,
      blobs: { files: 12, bytes: 350_000 },
      memory: { rss: 34_000_000, heapUsed: 12_000_000, external: 2_000_000 },
      thumbCache: { size: 120, limit: 300 }
    },
    globals: {
      browser: "chrome",
      safariWindow: "active",
      hours: "07:00-23:00",
      days: "mon-fri",
      avatarDays: "30",
      videoCount: "30",
      watchedDays: "30",
      liveOffline: "Offline",
      apiKeySet: true
    },
    channels: [
      channel("UC_DEMO_TECH", "@techexplained", "Tech Explained", 8, {
        pages: 3,
        shorts: 42,
        upcoming: 0,
        target: 30,
        kept: 30,
        capped: false,
        backoff: false,
        at: now - 18 * 60 * 1000
      }),
      channel("UC_DEMO_CREATOR", "@creatorstudio", "Creator Studio", 3),
      channel("UC_DEMO_SCIENCE", "@dailyscience", "Daily Science", 12, {
        pages: 2,
        shorts: 28,
        upcoming: 0,
        target: 30,
        kept: 30,
        capped: false,
        backoff: false,
        at: now - 20 * 60 * 1000
      }),
      channel("UC_DEMO_MUSIC", "@musiclive", "Music Live", 0)
    ],
    lives: [
      {
        key: "demo_live_launch",
        liveUrl: "https://www.youtube.com/watch?v=demo0000001",
        videoId: "demo0000001",
        videoTitle: "Launch Live — Product Deep Dive",
        config: {
          liveUrl: "https://www.youtube.com/watch?v=demo0000001",
          idleTitle: "Launch Live",
          thumbMinutes: 60,
          videoQuality: "1080p60",
          autoFullscreen: false,
          browser: "system"
        },
        meta: {
          isOffline: false,
          lastFetch: now - 4 * 60 * 1000,
          lastError: null,
          hasThumb: false,
          bindings: [{ position: "2_0", controller: "key", seen: true }]
        }
      },
      {
        key: "demo_live_qa",
        liveUrl: "https://www.youtube.com/watch?v=demo0000002",
        videoId: "demo0000002",
        videoTitle: "Weekly Q&A",
        config: {
          liveUrl: "https://www.youtube.com/watch?v=demo0000002",
          idleTitle: "Weekly Q&A",
          thumbMinutes: 60,
          videoQuality: "1080",
          autoFullscreen: false,
          browser: "system"
        },
        meta: {
          isOffline: true,
          lastFetch: now - 2 * 60 * 60 * 1000,
          lastError: null,
          hasThumb: false,
          bindings: []
        }
      }
    ],
    hubs: [
      {
        context: "demo___hub_learning",
        position: "3_0",
        controller: "key",
        channels: 2,
        settings: {
          hubChannels: "@techexplained,@dailyscience",
          hubPress: "oldest-all",
          hubIdleTitle: "Learning Hub",
          idleSeconds: 30,
          defVideoCount: 20,
          defWatchedDays: 30,
          defRefreshMinutes: 60,
          defIgnoreShorts: true,
          defCheckLive: true,
          hubButtonImage: "list",
          hubKnobPress: "screen",
          hubIdleImage: "video",
          hubIcon: ""
        }
      },
      {
        context: "demo___hub_news",
        position: "3_1",
        controller: "dial",
        channels: 2,
        settings: {
          hubChannels: "@creatorstudio,@musiclive",
          hubPress: "newest-all",
          hubIdleTitle: "Creator News",
          idleSeconds: 45,
          defVideoCount: 10,
          defWatchedDays: 14,
          defRefreshMinutes: 30,
          defIgnoreShorts: true,
          defCheckLive: true,
          hubButtonImage: "new",
          hubKnobPress: "screen",
          hubIdleImage: "new",
          hubIcon: ""
        }
      }
    ]
  };
}

export function defaultsFixture() {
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

export function startFixtureServer(posts = []) {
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
