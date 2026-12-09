/*
 * Image download and blob persistence pipeline for key/knob art.
 * `download` and `retryDelayMs` are injectable for tests.
 */

import { fetchWithTimeout, throttleApi } from "./youtube.js";
import { avatarBlobFile, writeBlobFile } from "./blobs.js";

/*
 * One bounded LRU thumbnail cache for the whole plugin. The old
 * per-channel cache allowed 50 images × every channel and could grow
 * into hundreds of MB on large setups.
 */
const THUMB_CACHE_LIMIT = 300;
const thumbCache = new Map();

export function clearThumbCache() {
  thumbCache.clear();
}

export function thumbCacheStats() {
  return { size: thumbCache.size, limit: THUMB_CACHE_LIMIT };
}

export function createImagePipeline(options) {
  const blobsDir = options.blobsDir;
  const log = typeof options.log === "function" ? options.log : () => {};
  const recordKey = typeof options.recordKey === "function" ? options.recordKey : () => "";
  const injectedDownload = options.download;
  const retryDelayMs = options.retryDelayMs === undefined ? 3000 : options.retryDelayMs;

  async function downloadBase64(url) {
    if (injectedDownload) {
      return injectedDownload(url);
    }

    await throttleApi();

    const response = await fetchWithTimeout(url);

    if (!response.ok) {
      throw new Error(`Failed to download image (HTTP ${response.status}).`);
    }

    const buffer = Buffer.from(await response.arrayBuffer());

    return buffer.toString("base64");
  }

  /*
   * Thumbnail with a fallback chain: stored URL first, then YouTube's
   * id-based defaults (hq/mq). Live VODs and fresh uploads can lose
   * their original resolutions.
   */
  async function thumbBase64(rec, video) {
    const cacheKey = `${recordKey(rec) || rec.channelId || rec.liveUrl || ""}:${video.id}:${video.thumbnail || ""}`;

    if (thumbCache.has(cacheKey)) {
      const cached = thumbCache.get(cacheKey);

      /* Refresh insertion order so frequently used thumbs survive. */
      thumbCache.delete(cacheKey);
      thumbCache.set(cacheKey, cached);

      return cached;
    }

    const candidates = [
      video.thumbnail,
      `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`,
      `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`
    ].filter(Boolean);

    let lastError = null;

    for (const url of candidates) {
      try {
        const base64 = await downloadBase64(url);

        if (thumbCache.size >= THUMB_CACHE_LIMIT) {
          const first = thumbCache.keys().next().value;
          thumbCache.delete(first);
        }

        thumbCache.set(cacheKey, base64);

        return base64;
      } catch (error) {
        lastError = error;
      }
    }

    rec.lastRenderError = `thumb download: ${lastError.message}`;

    throw lastError;
  }

  async function avatarBase64(rec) {
    if (rec.avatarBase64) {
      return rec.avatarBase64;
    }

    if (!rec.avatarUrl) {
      return null;
    }

    let lastError = null;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const base64 = await downloadBase64(rec.avatarUrl);

        rec.avatarBase64 = base64;

        rec.avatarBlobOk = await writeBlobFile(
          avatarBlobFile(rec, blobsDir, recordKey(rec)),
          base64,
          log
        );

        rec.lastRenderError = null;

        return rec.avatarBase64;
      } catch (error) {
        lastError = error;

        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        }
      }
    }

    rec.lastRenderError = `avatar download: ${lastError.message}`;

    log(`failed to download avatar: ${lastError.message}`, "error");

    /*
     * Fall back to the last good avatar so a transient failure never
     * blanks the key.
     */
    return rec.avatarBase64 || null;
  }

  return {
    downloadBase64,
    thumbBase64,
    avatarBase64
  };
}
