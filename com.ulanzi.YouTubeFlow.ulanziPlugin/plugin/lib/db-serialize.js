/*
 * Pure DB serialization. Runtime-only fields (timers, in-flight loads,
 * thumb caches, session consumers, diagnostics) never reach db.json.
 */

export function safeBindingsEntries(bindings) {
  if (!bindings) {
    return [];
  }

  if (bindings instanceof Map) {
    return [...bindings.entries()];
  }

  if (typeof bindings === "object") {
    return Object.entries(bindings);
  }

  return [];
}

export function serializeChannelRecord(rec, options) {
  const capWatched = options && options.capWatched;
  const maxWatched = (options && options.maxWatched) || 400;

  const {
    timer,
    inflight,
    thumbCache,
    avatarBase64,
    avatarBlobOk,
    qualityStatus,
    closeChatStatus,
    openStatus,
    ...serializable
  } = rec;

  /*
   * Blobs live in blobs/. Only fall back to embedding the base64 when
   * the blob could not be persisted (e.g. disk error), so no image is
   * ever lost.
   */
  if (avatarBase64 && !avatarBlobOk) {
    serializable.avatarBase64 = avatarBase64;
  }

  const watched = capWatched ? capWatched(rec.watched, maxWatched) : rec.watched || [];

  return {
    ...serializable,
    watched: [...watched],
    consumers: {},
    bindings: Object.fromEntries(
      safeBindingsEntries(rec.bindings).map(([ctx, binding]) => [ctx, { ...binding, seen: false }])
    )
  };
}

export function serializeLiveRecord(rec) {
  const { timer, inflight, thumbBase64, thumbBlobOk, ...serializable } = rec;

  if (thumbBase64 && !thumbBlobOk) {
    serializable.thumbBase64 = thumbBase64;
  }

  return {
    ...serializable,
    consumers: {},
    bindings: Object.fromEntries(
      safeBindingsEntries(rec.bindings).map(([ctx, binding]) => [ctx, { ...binding, seen: false }])
    )
  };
}

export function serializeDb(db, options) {
  const channels = {};

  for (const [key, rec] of db.channels) {
    channels[key] = serializeChannelRecord(rec, options);
  }

  const lives = {};

  for (const [key, rec] of db.lives) {
    lives[key] = serializeLiveRecord(rec);
  }

  return JSON.stringify(
    {
      version: 2,
      migrated: db.migrated,
      hubIcons: db.hubIcons,
      hubs: db.hubs,
      channels,
      lives
    },
    null,
    2
  );
}
