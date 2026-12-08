/*
 * Pure hub navigation/selection logic.
 *
 * The plugin passes its own unwatchedList() and channel-normalization
 * helpers so this module can be tested without the plugin runtime.
 */

export const HUB_NEWEST_MODES = ["newest-all", "newest-priority"];

export function isNewestHubMode(mode) {
  return HUB_NEWEST_MODES.includes(mode);
}

export function sortHubRecords(records, options) {
  const priority = Boolean(options && options.priority);
  const order = (options && options.order) || [];
  const normalize = (options && options.normalize) || ((value) => value);

  const list = [...records];

  if (!priority) {
    return list.sort((a, b) => (b.unwatchedCount || 0) - (a.unwatchedCount || 0));
  }

  const indexOf = (rec) => {
    const id = normalize(rec.channelId);

    let index = order.indexOf(id);

    if (index === -1 && rec.channelUC) {
      index = order.indexOf(rec.channelUC);
    }

    return index === -1 ? 999 : index;
  };

  return list.sort((a, b) => indexOf(a) - indexOf(b));
}

export function pickHubVideoFromRecords(records, options) {
  const newest = Boolean(options && options.newest);
  const priority = Boolean(options && options.priority);
  const unwatchedList = options && options.unwatchedList;

  const lives = records.filter((rec) => rec.livePriorityOpen && rec.isLive && rec.liveVideo);

  if (lives.length) {
    return {
      rec: lives[0],
      video: lives[0].liveVideo
    };
  }

  if (priority) {
    for (const rec of records) {
      const unwatched = unwatchedList(rec);

      if (!unwatched.length) {
        continue;
      }

      return {
        rec,
        video: newest ? unwatched[0] : unwatched[unwatched.length - 1]
      };
    }

    return null;
  }

  let best = null;

  for (const rec of records) {
    for (const video of unwatchedList(rec)) {
      const time = new Date(video.publishedAt || 0).getTime();

      if (!best || (newest ? time > best.time : time < best.time)) {
        best = { rec, video, time };
      }
    }
  }

  return best ? { rec: best.rec, video: best.video } : null;
}

export function buildHubNavList(records, options) {
  const newest = Boolean(options && options.newest);
  const priority = Boolean(options && options.priority);
  const unwatchedList = options && options.unwatchedList;

  const entries = [];

  const byPublished = (a, b) =>
    newest
      ? Date.parse(b.video.publishedAt || 0) - Date.parse(a.video.publishedAt || 0)
      : Date.parse(a.video.publishedAt || 0) - Date.parse(b.video.publishedAt || 0);

  if (priority) {
    for (const rec of records) {
      const unwatched = unwatchedList(rec);

      // playlist order is newest -> oldest
      const ordered = newest ? unwatched : [...unwatched].reverse();

      for (const video of ordered) {
        entries.push({ video, rec });
      }
    }
  } else {
    const merged = [];

    for (const rec of records) {
      for (const video of unwatchedList(rec)) {
        merged.push({ video, rec });
      }
    }

    merged.sort(byPublished);

    for (const entry of merged) {
      entries.push(entry);
    }
  }

  const starredCount = entries.length;

  for (const rec of records) {
    const unwatched = new Set(unwatchedList(rec).map((video) => video.id));

    for (const video of rec.videos || []) {
      if (!unwatched.has(video.id)) {
        entries.push({ video, rec });
      }
    }
  }

  const liveEntries = records
    .filter((rec) => rec.livePriorityOpen && rec.isLive && rec.liveVideo)
    .map((rec) => ({
      video: rec.liveVideo,
      rec,
      live: true
    }));

  return {
    entries: [...liveEntries, ...entries],
    starredCount,
    liveCount: liveEntries.length
  };
}

export function hubNavFooterText(index, counts) {
  const liveCount = (counts && counts.liveCount) || 0;
  const starred = (counts && counts.starred) || 0;
  const total = (counts && counts.total) || 0;

  if (index < liveCount) {
    return `LIVE ${index + 1}/${liveCount}`;
  }

  const i = index - liveCount;

  if (i < starred) {
    return `*${i + 1} of ${starred}`;
  }

  const restCount = total - liveCount - starred;

  return `${i - starred + 1} of ${restCount}`;
}
