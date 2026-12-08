import test from "node:test";
import assert from "node:assert/strict";

import {
  PLATFORM,
  IS_MAC,
  IS_WINDOWS,
  CAPABILITIES
} from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/platform.js";

test("platform flags match the current runtime", () => {
  assert.equal(PLATFORM, process.platform);
  assert.equal(IS_MAC, process.platform === "darwin");
  assert.equal(IS_WINDOWS, process.platform === "win32");
  assert.equal(CAPABILITIES.speedControl, IS_MAC || IS_WINDOWS);
  assert.equal(CAPABILITIES.fullscreen, IS_MAC || IS_WINDOWS);
  assert.equal(CAPABILITIES.domAutomation, IS_MAC);
});
