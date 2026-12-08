/*
 * YouTube Data API transport and playlist mapping.
 * Network calls stay here so the plugin entrypoint only owns records
 * and refresh orchestration.
 */

const FETCH_TIMEOUT_MS = 12000;
const API_MIN_GAP_MS = 400;

let lastApiCallAt = 0;

export async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    return await fetch(url, {
      signal: controller.signal
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(`request timed out after ${FETCH_TIMEOUT_MS}ms`);
    }

    /*
     * Node's fetch reports only "fetch failed"; the useful DNS/TLS
     * reason is in error.cause.
     */
    const cause = error.cause;
    const detail = cause ? [cause.code, cause.message].filter(Boolean).join(" ") : "";
    const wrapped = new Error(detail ? `fetch failed: ${detail}` : error.message);

    wrapped.cause = error;
    throw wrapped;
  } finally {
    clearTimeout(timer);
  }
}

export async function throttleApi() {
  const wait = lastApiCallAt + API_MIN_GAP_MS - Date.now();

  if (wait > 0) {
    await new Promise((resolve) => setTimeout(resolve, wait));
  }

  lastApiCallAt = Date.now();
}

export function buildYoutubeUrl(endpoint, params, apiKey) {
  const url = new URL(`https://www.googleapis.com/youtube/v3/${endpoint}`);

  Object.entries(params || {}).forEach(([key, value]) => {
    url.searchParams.set(key, value);
  });

  url.searchParams.set("key", apiKey);

  return url;
}

export async function youtube(endpoint, params, apiKey) {
  await throttleApi();

  const response = await fetchWithTimeout(buildYoutubeUrl(endpoint, params, apiKey));

  if (!response.ok) {
    const error = await response.text();

    throw new Error(`YouTube API ${response.status}: ${error}`);
  }

  return response.json();
}

export function mapPlaylistItem(item) {
  const thumbs = item.snippet.thumbnails || {};
  const thumbnail =
    thumbs.maxres?.url || thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url;
  const videoId = item.snippet.resourceId?.videoId;

  if (!videoId || !thumbnail) {
    return null;
  }

  return {
    id: videoId,
    title: item.snippet.title,
    description: item.snippet.description || "",
    thumbnail,
    publishedAt: item.snippet.publishedAt,
    url: `https://www.youtube.com/watch?v=${videoId}`
  };
}
