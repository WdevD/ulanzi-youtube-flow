/*
 * Watched-history pruning. The newest
 * entries are kept; insertion order is
 * preserved.
 */
export function capWatched(watched, max = 400) {
  const limit = Math.max(
    0,
    Math.floor(Number(max) || 0)
  );

  const values =
    watched instanceof Set
      ? [...watched]
      : [...(watched || [])];

  if (limit === 0) {
    return new Set();
  }

  return new Set(values.slice(-limit));
}
