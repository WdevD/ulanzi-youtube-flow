/*
 * Publish-history learning. Pure functions:
 * given timestamps and options, return the
 * derived schedule. No I/O, no globals.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function median(values) {
  if (!values.length) {
    return null;
  }

  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function sortedPublishTimes(times) {
  return (times || [])
    .map((value) => new Date(value).getTime())
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);
}

/*
 * Plugin-managed outside-window interval
 * (30 min – 12 h): 1/8 of the median publish
 * interval, clamped. Manual edits of
 * "Refresh (min)" override it until cleared.
 */
export function autoIntervalMinutes(times) {
  const sorted = sortedPublishTimes(times);
  const gaps = [];

  for (let i = 1; i < sorted.length; i += 1) {
    gaps.push(sorted[i] - sorted[i - 1]);
  }

  const gap = median(gaps);

  if (!gap) {
    return null;
  }

  const duration = Math.min(
    12 * HOUR_MS,
    Math.max(30 * 60 * 1000, gap / 8)
  );

  return Math.max(
    1,
    Math.round(duration / 60000)
  );
}

/*
 * Re-derives dynamic windows from a publish
 * history. Recency matters: only the last 180
 * days shape the clusters, so a channel that
 * changed its schedule is re-learned within a
 * couple of months.
 *
 * Phases: <10 samples no windows; >=10
 * windows; >=25 high confidence. Sparse
 * channels (median gap >= 10 days) get a
 * predicted next publish instead.
 */
export function deriveWindows(
  times,
  {
    dynamicWindows = true,
    now = Date.now()
  } = {}
) {
  let learnedWindows = [];
  let nextPredictedAt = null;
  let learnConfidence = "low";

  if (!dynamicWindows) {
    return {
      learnedWindows,
      nextPredictedAt,
      learnConfidence
    };
  }

  const all = sortedPublishTimes(times);

  if (all.length < 3) {
    return {
      learnedWindows,
      nextPredictedAt,
      learnConfidence
    };
  }

  const cutoff = now - 180 * DAY_MS;

  let sample = all.filter(
    (value) => value >= cutoff && value <= now
  );

  if (sample.length < 6) {
    sample = all;
  }

  const gaps = [];

  for (let i = 1; i < all.length; i += 1) {
    gaps.push(all[i] - all[i - 1]);
  }

  const medianGap = median(gaps);

  learnConfidence =
    sample.length >= 25
      ? "high"
      : sample.length >= 10
        ? "medium"
        : "low";

  /*
   * Interval model: sparse channels get a
   * predicted window around the next expected
   * publish.
   */
  if (medianGap && medianGap >= 10 * DAY_MS) {
    nextPredictedAt = all[all.length - 1] + medianGap;

    return {
      learnedWindows,
      nextPredictedAt,
      learnConfidence
    };
  }

  if (sample.length < 10) {
    return {
      learnedWindows,
      nextPredictedAt,
      learnConfidence
    };
  }

  const byDay = {};

  for (const value of sample) {
    const date = new Date(value);
    const weekday = date.getDay();

    (byDay[weekday] = byDay[weekday] || []).push({
      min: date.getHours() * 60 + date.getMinutes(),
      t: value
    });
  }

  const windows = [];

  /*
   * Cross-day clusters: a daily pattern needs
   * proof — the time band must contain
   * publishes on at least 3 distinct weekdays,
   * otherwise a weekly channel with a
   * consistent hour would wrongly get a daily
   * window.
   */
  const allEntries = sample
    .map((value) => {
      const date = new Date(value);

      return {
        min: date.getHours() * 60 + date.getMinutes(),
        wd: date.getDay(),
        t: value
      };
    })
    .sort((a, b) => a.min - b.min);

  const dailySupport = Math.max(
    3,
    Math.ceil(sample.length * 0.3)
  );

  let cluster = [allEntries[0]];

  for (let i = 1; i <= allEntries.length; i += 1) {
    if (
      i === allEntries.length ||
      allEntries[i].min - allEntries[i - 1].min > 90
    ) {
      const perDay = {};

      for (const entry of cluster) {
        perDay[entry.wd] = (perDay[entry.wd] || 0) + 1;
      }

      const qualifyingDays = Object.values(perDay).filter(
        (count) => count >= 2
      ).length;

      /*
       * A true daily pattern is tight: all days
       * publish within a narrow band. Different
       * days at different hours belong to
       * per-day windows instead.
       */
      const bandSpan =
        cluster[cluster.length - 1].min - cluster[0].min;

      if (
        cluster.length >= dailySupport &&
        qualifyingDays >= 4 &&
        bandSpan <= 90
      ) {
        windows.push({
          day: -1, // every day
          startMin: Math.min(1439, cluster[0].min + 3),
          endMin: Math.min(
            1439,
            cluster[cluster.length - 1].min + 60
          ),
          lastAt: Math.max(
            ...cluster.map((entry) => entry.t)
          )
        });
      }

      cluster = [];

      if (i < allEntries.length) {
        cluster.push(allEntries[i]);
      }
    } else {
      cluster.push(allEntries[i]);
    }
  }

  for (const [weekday, entries] of Object.entries(byDay)) {
    entries.sort((a, b) => a.min - b.min);

    let dayCluster = [entries[0]];

    for (let i = 1; i <= entries.length; i += 1) {
      if (
        i === entries.length ||
        entries[i].min - entries[i - 1].min > 90
      ) {
        if (dayCluster.length >= 2) {
          windows.push({
            day: Number(weekday),
            /*
             * Start a few minutes after the
             * earliest observed publish: a channel
             * that always posts at 10:00 never
             * posts before 10:00, and +3 min
             * absorbs YouTube's broadcast delays.
             */
            startMin: Math.min(
              1439,
              dayCluster[0].min + 3
            ),
            endMin: Math.min(
              1439,
              dayCluster[dayCluster.length - 1].min + 60
            ),
            lastAt: Math.max(
              ...dayCluster.map((entry) => entry.t)
            )
          });
        }

        dayCluster = [];

        if (i < entries.length) {
          dayCluster.push(entries[i]);
        }
      } else {
        dayCluster.push(entries[i]);
      }
    }
  }

  /*
   * An every-day window supersedes per-weekday
   * windows it fully covers.
   */
  const daily = windows.filter((window) => window.day === -1);

  learnedWindows = windows.filter(
    (window) =>
      window.day === -1 ||
      !daily.some(
        (covered) =>
          covered.startMin <= window.startMin &&
          covered.endMin >= window.endMin
      )
  );

  return {
    learnedWindows,
    nextPredictedAt,
    learnConfidence
  };
}
