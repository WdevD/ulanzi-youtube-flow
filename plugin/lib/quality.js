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
