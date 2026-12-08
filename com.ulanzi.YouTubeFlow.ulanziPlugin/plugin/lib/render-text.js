/*
 * Pure text/video selection helpers used by the key, knob and hub
 * renderers. Keeping them here makes the display rules testable.
 */

export function statusText(rec) {
  if (rec.isLive) {
    return "LIVE";
  }

  if (!rec.showCount) {
    return "";
  }

  if (rec.unwatchedCount > 0) {
    return `${rec.unwatchedCount} New`.slice(0, 16);
  }

  /*
   * Nothing new: the configured idle title (the Studio custom title
   * cannot be restored by the plugin once it has written the footer).
   */
  return rec.idleTitle || "";
}

export function pickDisplayVideo(rec, unwatchedList) {
  const unwatched = unwatchedList(rec);

  rec.unwatchedCount = unwatched.length;

  if (rec.livePriorityImage && rec.isLive && rec.liveVideo) {
    return rec.liveVideo;
  }

  if (rec.displayMode === "avatar") {
    return null;
  }

  if (rec.displayMode === "unwatched") {
    return unwatched.length ? unwatched[unwatched.length - 1] : null;
  }

  return rec.videos[0] || null;
}

export function navFooterText(rec, index, unwatchedList) {
  const unwatched = unwatchedList(rec);

  if (rec.navMode === "new-only") {
    return `${index + 1} of ${unwatched.length}`;
  }

  const restCount = rec.videos.length - unwatched.length;

  if (index < unwatched.length) {
    return `*${index + 1} of ${unwatched.length}`;
  }

  return `${index - unwatched.length + 1} of ${restCount}`;
}

export function staleDataPrefix(rec, options) {
  if (!rec.lastFetch) {
    return "";
  }

  const now = (options && options.now) || Date.now();
  const minInterval = (options && options.minInterval) || 1;
  const defaultInterval = (options && options.defaultInterval) || 60;

  const intervalMin = Math.max(minInterval, Number(rec.refreshMinutes) || defaultInterval);

  if (now - rec.lastFetch > intervalMin * 2 * 60 * 1000) {
    return "! ";
  }

  return "";
}
