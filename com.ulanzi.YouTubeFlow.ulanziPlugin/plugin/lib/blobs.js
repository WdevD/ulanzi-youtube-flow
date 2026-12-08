/*
 * Blob storage helpers for avatars and live thumbnails.
 * Blobs are base64 text files named from a hash of their source URL/id.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export function blobFile(blobsDir, prefix, key) {
  const digest = crypto
    .createHash("sha1")
    .update(String(key || "unknown"))
    .digest("hex");

  return path.join(blobsDir, `${prefix}-${digest}.b64`);
}

export function avatarBlobFile(rec, blobsDir, fallbackKey) {
  return blobFile(blobsDir, "avatar", rec.avatarUrl || fallbackKey);
}

export function liveBlobFile(rec, blobsDir) {
  return blobFile(blobsDir, "live", rec.videoId || rec.liveUrl);
}

export function readBlobFile(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (_) {
    return null;
  }
}

/*
 * One-time migration: older DB versions embedded the base64 in db.json.
 * Move it to the blob directory and remember whether it is safely
 * persisted, so serialization can keep the fallback only if it is not.
 */
export function hydrateRecordBlob(rec, file, field, flag, log) {
  const logger = typeof log === "function" ? log : () => {};

  if (rec[field]) {
    try {
      fs.writeFileSync(file, rec[field], "utf8");
      rec[flag] = true;
      return true;
    } catch (error) {
      rec[flag] = false;

      logger(`blob migration failed (${path.basename(file)}): ${error.message}`, "error");

      return false;
    }
  }

  const stored = readBlobFile(file);

  if (stored) {
    rec[field] = stored;
    rec[flag] = true;
  }

  return false;
}

export async function writeBlobFile(file, base64, log) {
  const logger = typeof log === "function" ? log : () => {};

  try {
    await fs.promises.writeFile(file, base64, "utf8");

    return true;
  } catch (error) {
    logger(`blob write failed (${path.basename(file)}): ${error.message}`, "error");

    return false;
  }
}
