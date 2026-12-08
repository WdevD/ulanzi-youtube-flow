import test from "node:test";
import assert from "node:assert/strict";

import {
  chooseHubIdleImage,
  chooseHubButtonImage
} from "../com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/hub-image.js";

const entry = (id) => ({ video: { id }, rec: {} });

test("chooseHubIdleImage: image, last, new and video", () => {
  assert.deepEqual(chooseHubIdleImage({ hubIdleImage: "last" }, [entry("a")]), {
    type: "none",
    reason: "last browsed"
  });

  assert.deepEqual(chooseHubIdleImage({ hubIdleImage: "image" }, [entry("a")]), {
    type: "configured",
    reason: "configured image"
  });

  assert.deepEqual(
    chooseHubIdleImage(
      {
        hubIdleImage: "new",
        hubStarCount: 1,
        hubLiveCount: 0
      },
      [entry("new")]
    ),
    { type: "entry", entry: entry("new") }
  );

  assert.deepEqual(
    chooseHubIdleImage(
      {
        hubIdleImage: "new",
        hubStarCount: 0
      },
      [entry("watched")]
    ),
    { type: "configured", reason: "no new" }
  );

  assert.deepEqual(chooseHubIdleImage({ hubIdleImage: "video" }, [entry("first")]), {
    type: "entry",
    entry: entry("first")
  });
});

test("chooseHubButtonImage: watched fallback is never selected", () => {
  assert.deepEqual(
    chooseHubButtonImage(
      {
        hubButtonImage: "list",
        hubStarCount: 0,
        hubLiveCount: 0
      },
      [entry("watched")]
    ),
    {
      type: "configured",
      reason: "no live/new"
    }
  );

  assert.deepEqual(
    chooseHubButtonImage(
      {
        hubButtonImage: "list",
        hubStarCount: 1,
        hubLiveCount: 0
      },
      [entry("new"), entry("watched")]
    ),
    { type: "entry", entry: entry("new") }
  );

  assert.deepEqual(
    chooseHubButtonImage(
      {
        hubButtonImage: "new",
        hubStarCount: 0
      },
      [entry("watched")]
    ),
    { type: "configured", reason: "no new" }
  );

  assert.deepEqual(chooseHubButtonImage({ hubButtonImage: "icon" }, [entry("anything")]), {
    type: "configured",
    reason: "configured image"
  });
});

test("chooseHubButtonImage: live is preferred for list", () => {
  assert.deepEqual(
    chooseHubButtonImage(
      {
        hubButtonImage: "list",
        hubLiveCount: 1,
        hubStarCount: 2
      },
      [entry("live"), entry("new")]
    ),
    { type: "entry", entry: entry("live") }
  );
});
