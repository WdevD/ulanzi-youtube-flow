/*
 * Small text/ISO helpers. Pure functions
 * shared with the unit tests.
 */

export function parseKeywordList(raw) {
  const list = [];

  for (const part of String(raw || "").split(",")) {
    const value = part.trim().toLowerCase();

    if (value) {
      list.push(value);
    }
  }

  return list;
}

export function isoDurationSeconds(iso) {
  const match = String(iso || "").match(
    /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/
  );

  if (!match) {
    return 0;
  }

  return (
    Number(match[1] || 0) * 3600 +
    Number(match[2] || 0) * 60 +
    Number(match[3] || 0)
  );
}
