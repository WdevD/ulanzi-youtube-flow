/*
 * Pure upload filtering shared by the refresh pipeline: drop Shorts
 * (when enabled), upcoming premieres and keyword matches.
 */

export function filterVideos(videos, options) {
  const ignored = new Set([
    ...(options.ignoreShorts ? options.shorts || [] : []),
    ...(options.upcoming || [])
  ]);

  const keywords = options.keywords || [];

  return (videos || []).filter((video) => {
    if (ignored.has(video.id)) {
      return false;
    }

    if (!keywords.length) {
      return true;
    }

    const title = String(video.title || "").toLowerCase();
    const description = String(video.description || "").toLowerCase();

    return !keywords.some((keyword) => title.includes(keyword) || description.includes(keyword));
  });
}
