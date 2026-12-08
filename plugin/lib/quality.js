/*
 * Video quality parsing. Pure functions so
 * the Premium/60fps target can be tested
 * without the browser automation.
 */

export const VIDEO_QUALITIES = [
  "auto",
  "144",
  "240",
  "360",
  "480",
  "720",
  "1080",
  "1080p60",
  "1440",
  "2160"
];

export function normalizeVideoQuality(value) {
  let quality = String(
    value === undefined || value === null
      ? ""
      : value
  )
    .trim()
    .toLowerCase();

  /*
   * Premium/60fps is a distinct target: it
   * must never silently become plain 1080p.
   */
  if (
    quality === "1080p60" ||
    quality === "1080p-60" ||
    quality === "1080premium" ||
    quality === "1080-premium"
  ) {
    return "1080p60";
  }

  quality = quality.replace(/p$/, "");

  return VIDEO_QUALITIES.includes(quality)
    ? quality
    : "auto";
}

export function parseQualityTarget(value) {
  const quality = normalizeVideoQuality(value);

  if (quality === "auto") {
    return { height: 0, marker: null };
  }

  if (quality === "1080p60") {
    return { height: 1080, marker: "premium60" };
  }

  return {
    height: Number(quality) || 0,
    marker: null
  };
}

/*
 * Pure option picker used by the in-page
 * automation. It is serialized with
 * Function#toString, so it must stay
 * self-contained and avoid double quotes.
 *
 * Returns { index, fallback } or null.
 * `fallback` is true only when a Premium/60fps
 * target had to settle for a plain quality.
 */
export function pickQualityOption(options, target) {
  const height =
    target && target.height ? target.height : 0;
  const marker =
    target && target.marker ? target.marker : null;

  const list = options
    .map((option, index) => ({
      index,
      height: option.height,
      text: String(option.text || '').toLowerCase()
    }))
    .filter(
      (option) =>
        typeof option.height === 'number' &&
        !isNaN(option.height)
    );

  if (height <= 0) {
    const auto = options
      .map((option, index) => ({
        index,
        text: String(option.text || '').toLowerCase()
      }))
      .find((option) => option.text.indexOf('auto') !== -1);

    return auto
      ? { index: auto.index, fallback: false }
      : null;
  }

  const plain = list.filter(
    (option) =>
      option.text.indexOf('premium') === -1 &&
      option.text.indexOf('60') === -1
  );

  if (marker) {
    const premium = list.find(
      (option) =>
        option.height === height &&
        (option.text.indexOf('60') !== -1 ||
          option.text.indexOf('premium') !== -1)
    );

    if (premium) {
      return { index: premium.index, fallback: false };
    }

    const exact = plain.find(
      (option) => option.height === height
    );

    if (exact) {
      return { index: exact.index, fallback: true };
    }

    const pool = plain.length ? plain : list;
    const lower = pool
      .filter((option) => option.height <= height)
      .sort((a, b) => b.height - a.height)[0];
    const upper = pool
      .filter((option) => option.height >= height)
      .sort((a, b) => a.height - b.height)[0];
    const nearest = lower || upper || null;

    return nearest
      ? { index: nearest.index, fallback: true }
      : null;
  }

  const exact =
    plain.find((option) => option.height === height) ||
    list.find((option) => option.height === height);

  if (exact) {
    return { index: exact.index, fallback: false };
  }

  const pool = plain.length ? plain : list;
  const lower = pool
    .filter((option) => option.height <= height)
    .sort((a, b) => b.height - a.height)[0];
  const upper = pool
    .filter((option) => option.height >= height)
    .sort((a, b) => a.height - b.height)[0];
  const nearest = lower || upper || null;

  return nearest
    ? { index: nearest.index, fallback: false }
    : null;
}
