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
 * "Premium" is a distinct YouTube label. A
 * standard 1080p60 entry is still a
 * conventional quality and must not be
 * mistaken for the Premium option.
 *
 * Returns { index, fallback } or null.
 * `fallback` is true only when a Premium/60fps
 * target had to settle for a conventional
 * quality.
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

  const isPremium = (option) =>
    option.text.indexOf('premium') !== -1;
  const is60 = (option) =>
    option.text.indexOf('60') !== -1;

  const plain = list.filter(
    (option) => !isPremium(option)
  );

  const nearestPlain = () => {
    const lower = plain
      .filter((option) => option.height <= height)
      .sort((a, b) => b.height - a.height)[0];
    const upper = plain
      .filter((option) => option.height >= height)
      .sort((a, b) => a.height - b.height)[0];

    return lower || upper || null;
  };

  const nearestAny = () => {
    const lower = list
      .filter((option) => option.height <= height)
      .sort((a, b) => b.height - a.height)[0];
    const upper = list
      .filter((option) => option.height >= height)
      .sort((a, b) => a.height - b.height)[0];

    return lower || upper || null;
  };

  if (marker) {
    const premium = list.find(
      (option) =>
        option.height === height && isPremium(option)
    );

    if (premium) {
      return { index: premium.index, fallback: false };
    }

    const sixty = plain.find(
      (option) =>
        option.height === height && is60(option)
    );

    if (sixty) {
      return { index: sixty.index, fallback: true };
    }

    const exact = plain.find(
      (option) => option.height === height
    );

    if (exact) {
      return { index: exact.index, fallback: true };
    }

    const nearest = nearestPlain() || nearestAny();

    return nearest
      ? { index: nearest.index, fallback: true }
      : null;
  }

  const exactPlain = plain.filter(
    (option) => option.height === height
  );

  if (exactPlain.length) {
    const best =
      exactPlain.find((option) => !is60(option)) ||
      exactPlain[0];

    return { index: best.index, fallback: false };
  }

  const premiumHere = list.find(
    (option) =>
      option.height === height && isPremium(option)
  );

  if (premiumHere) {
    const nearest = nearestPlain();

    return nearest
      ? { index: nearest.index, fallback: false }
      : null;
  }

  const nearest = nearestAny();

  if (!nearest) {
    return null;
  }

  const atHeight = list.filter(
    (option) => option.height === nearest.height
  );
  const best =
    atHeight.find(isPremium) ||
    atHeight.find(is60) ||
    atHeight[0];

  return { index: best.index, fallback: false };
}
