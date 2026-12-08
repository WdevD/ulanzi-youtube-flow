/*
 * Atomic, debounced db.json persistence.
 *
 * Writes go to a temp file and are renamed into place, so a crash can
 * never leave a truncated database. The debounce coalesces bursts of
 * saves (clicks, cycles, hub interactions) into a single rewrite.
 */

import fs from "node:fs";

export function createDbStore(options) {
  const file = options.file;
  const serialize = options.serialize;
  const log = typeof options.log === "function" ? options.log : () => {};
  const debounceMs = options.debounceMs === undefined ? 1500 : options.debounceMs;
  const processRef = options.process || process;

  let timer = null;
  let pending = false;
  let running = false;
  let queued = false;

  async function write() {
    if (running) {
      queued = true;
      return;
    }

    running = true;

    try {
      const json = serialize();
      const tmpFile = `${file}.tmp`;

      /*
       * Atomic write: a crash mid-write can never leave a truncated
       * db.json. The write is async so a multi-MB snapshot does not
       * block the event loop.
       */
      await fs.promises.writeFile(tmpFile, json);

      await fs.promises.rename(tmpFile, file);
    } catch (error) {
      log(`db save failed: ${error.message}`, "error");
    } finally {
      running = false;

      if (queued) {
        queued = false;
        void write();
      }
    }
  }

  /*
   * Last-chance synchronous snapshot used only by the process "exit"
   * handler, where promises cannot be awaited.
   */
  function writeSync() {
    try {
      const tmpFile = `${file}.exit.tmp`;

      fs.writeFileSync(tmpFile, serialize());

      fs.renameSync(tmpFile, file);
    } catch (error) {
      log(`db save failed (exit): ${error.message}`, "error");
    }
  }

  function save() {
    pending = true;

    if (timer) {
      return;
    }

    timer = setTimeout(() => {
      timer = null;

      if (!pending) {
        return;
      }

      pending = false;

      void write();
    }, debounceMs);
  }

  function isDirty() {
    return pending || running || queued;
  }

  function flush() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }

    if (isDirty()) {
      pending = false;
      writeSync();
    }
  }

  processRef.on("exit", flush);

  return {
    save,
    write,
    writeSync,
    isDirty,
    flush
  };
}
