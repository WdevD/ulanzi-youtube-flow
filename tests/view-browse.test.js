import test from "node:test";
import assert from "node:assert/strict";

import {
  idleSeconds,
  resetBrowsing,
  scheduleIdle
} from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/view-browse.js";

test("idleSeconds: hub and channel defaults", () => {
  assert.equal(idleSeconds({ isHub: true }), 30);
  assert.equal(
    idleSeconds({
      isHub: true,
      hubIdleSeconds: 0
    }),
    0
  );
  assert.equal(idleSeconds({ rec: { idleSeconds: 45 } }), 45);
  assert.equal(idleSeconds({}), 30);
});

test("resetBrowsing: clears browsing and timer", () => {
  let cleared = false;
  const view = {
    browsing: true,
    idleTimer: 123
  };

  const oldClear = globalThis.clearTimeout;
  globalThis.clearTimeout = () => {
    cleared = true;
  };

  try {
    resetBrowsing(view);
  } finally {
    globalThis.clearTimeout = oldClear;
  }

  assert.equal(view.browsing, false);
  assert.equal(view.idleTimer, null);
  assert.equal(cleared, true);
});

test("scheduleIdle: disabled at zero", () => {
  const view = {
    rec: { idleSeconds: 0 }
  };

  scheduleIdle(view, () => {
    throw new Error("should not run");
  });

  assert.equal(view.idleTimer, undefined);
});

test("scheduleIdle: fires the callback", async () => {
  const view = {
    rec: { idleSeconds: 0.01 }
  };
  let fired = 0;

  scheduleIdle(view, (target) => {
    assert.equal(target, view);
    fired += 1;
  });

  assert.ok(view.idleTimer);

  await new Promise((resolve) => setTimeout(resolve, 40));

  assert.equal(fired, 1);
});
