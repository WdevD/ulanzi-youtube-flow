import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeChannelInput,
  channelBaseUrl
} from "../plugin/lib/channels.js";

test("normalizeChannelInput: handles are lowercased", () => {
  assert.equal(normalizeChannelInput("@KimPaim"), "@kimpaim");
  assert.equal(normalizeChannelInput("  @KimPaim  "), "@kimpaim");
  assert.equal(normalizeChannelInput("KimPaim"), "kimpaim");
});

test("normalizeChannelInput: UC ids keep their case", () => {
  const id = "UC1QfiqkRwy8GAsV4LQOMPDQ";
  assert.equal(normalizeChannelInput(id), id);
});

test("normalizeChannelInput: channel URLs", () => {
  assert.equal(
    normalizeChannelInput(
      "https://www.youtube.com/channel/UC1QfiqkRwy8GAsV4LQOMPDQ"
    ),
    "UC1QfiqkRwy8GAsV4LQOMPDQ"
  );

  assert.equal(
    normalizeChannelInput(
      "https://www.youtube.com/@KimPaim/videos"
    ),
    "@kimpaim"
  );

  assert.equal(
    normalizeChannelInput(
      "https://youtube.com/user/SomeUser"
    ),
    "someuser"
  );

  assert.equal(
    normalizeChannelInput(
      "https://youtube.com/c/SomeChannel"
    ),
    "somechannel"
  );
});

test("normalizeChannelInput: empty input", () => {
  assert.equal(normalizeChannelInput(""), "");
  assert.equal(normalizeChannelInput(null), "");
  assert.equal(normalizeChannelInput(undefined), "");
});

test("channelBaseUrl: UC id and handle URLs", () => {
  assert.equal(
    channelBaseUrl("UC1QfiqkRwy8GAsV4LQOMPDQ"),
    "https://www.youtube.com/channel/UC1QfiqkRwy8GAsV4LQOMPDQ"
  );

  assert.equal(
    channelBaseUrl("@kimpaim"),
    "https://www.youtube.com/@kimpaim"
  );

  assert.equal(
    channelBaseUrl("kimpaim"),
    "https://www.youtube.com/@kimpaim"
  );

  assert.equal(channelBaseUrl(""), null);
});
