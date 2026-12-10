/*
 * Render composition layer for channel keys/knobs, hub keys/knobs and
 * live keys. The pure decisions live in render-text, hub-image and
 * view-browse; this module wires them to the host ($UD) and the view
 * instances. Dependencies are injected so the module stays testable and
 * does not reach into app.js globals.
 */

import crypto from "node:crypto";

import { hubNavFooterText as hubFooterText } from "./hub-nav.js";

import { chooseHubButtonImage, chooseHubIdleImage } from "./hub-image.js";

import {
  navFooterText as navFooterTextFor,
  pickDisplayVideo as pickDisplayVideoFor,
  staleDataPrefix,
  statusText
} from "./render-text.js";

import {
  idleSeconds as idleSecondsForView,
  resetBrowsing as resetBrowsingView,
  scheduleIdle as scheduleIdleView
} from "./view-browse.js";

export function createRenderers(deps) {
  const $UD = deps.$UD;
  const log = deps.log;
  const instances = deps.instances;
  const unwatchedList = deps.unwatchedList;
  const getNavList = deps.getNavList;
  const hubRecords = deps.hubRecords;
  const hubNavList = deps.hubNavList;
  const thumbBase64 = deps.thumbBase64;
  const avatarBase64 = deps.avatarBase64;
  const minInterval = deps.minInterval;
  const defaultInterval = deps.defaultInterval;

  let titleApiMissing = false;

  function navFooterText(rec, index) {
    return navFooterTextFor(rec, index, unwatchedList);
  }

  function hubNavFooterText(view, index) {
    return hubFooterText(index, {
      liveCount: view.hubLiveCount || 0,
      starred: view.hubStarCount || 0,
      total: view.hubNavTotal || 0
    });
  }

  async function setFooterText(view, text) {
    if (typeof $UD.setTitle !== "function") {
      if (!titleApiMissing) {
        titleApiMissing = true;

        log("$UD.setTitle not available — update libs/plugin-common-node", "error");
      }

      return;
    }

    if (view.lastFooterText === text) {
      return;
    }

    if (text === "" && !view.hasSetFooter) {
      return;
    }

    view.hasSetFooter = true;
    view.lastFooterText = text;

    try {
      await $UD.setTitle(view.context, text);

      /*
       * A title change may make Studio repaint the key icon; force
       * the next hub image send even when the thumb itself did not
       * change.
       */
      view.hubImageKey = null;
      view.iconKey = null;

      log(`footer set: "${text}"`);
    } catch (error) {
      log(`setTitle failed: ${error.message}`, "error");
    }
  }

  /*
   * Key icons are sent through the host only when the data actually
   * changes. A footer/title change clears iconKey so the host can
   * repaint a user icon and the next render restores the image.
   */
  async function sendIcon(view, data, text) {
    if (!data) {
      return false;
    }

    const key =
      crypto.createHash("sha1").update(String(data)).digest("hex") + "|" + String(text || "");

    if (view.iconKey === key) {
      return false;
    }

    await $UD.setBaseDataIcon(view.context, data, text || "");

    view.iconKey = key;
    view.lastIconData = data;
    return true;
  }

  /*
   * Flash a temporary icon (the smart-refresh symbol) and restore the
   * normal view afterwards. The host icon is replaced behind the
   * renderers' back, so the cached keys must be cleared: otherwise a
   * channel whose image did not change would be skipped and the flash
   * would stay on screen. If the restore render has nothing to send
   * (idle hub with no content, channel without image), the icon that
   * was on screen before the flash is sent back.
   */
  async function flashIcon(view, data, ms = 1600) {
    if (!data) {
      return false;
    }

    await $UD.setBaseDataIcon(view.context, data, "");

    view.iconKey = null;
    view.hubImageKey = null;

    const token = (view.flashToken || 0) + 1;

    view.flashToken = token;

    setTimeout(async () => {
      if (view.flashToken !== token) {
        return;
      }

      if (view.isHub) {
        await renderHubIdle(view);
      } else {
        await renderButton(view);
      }

      if (view.iconKey === null && view.hubImageKey === null && view.lastIconData) {
        await $UD.setBaseDataIcon(view.context, view.lastIconData, "");
      }
    }, ms);

    return true;
  }

  async function renderButton(view) {
    const rec = view.rec;

    if (!rec) {
      return;
    }

    try {
      const video = pickDisplayVideoFor(rec, unwatchedList);

      let image = null;

      if (video) {
        image = await thumbBase64(rec, video);
      }

      if (!image) {
        image = await avatarBase64(rec);
      }

      /*
       * Footer: normal status; when there is no image at all and a
       * known error, show "!" so the key asks for attention.
       */
      let footer = statusText(rec) || (!image && rec.lastError ? "!" : "");

      const stalePrefix = staleDataPrefix(rec, {
        minInterval,
        defaultInterval
      });

      if (stalePrefix && !footer.startsWith("!")) {
        footer = (stalePrefix + footer).slice(0, 16);
      }

      await setFooterText(view, footer);

      /*
       * Icon LAST (user icons re-render on title change). When there
       * is no image, do NOT send an empty icon — a blank overrides the
       * host's "?" placeholder with black; leaving it untouched keeps
       * the "?" visible.
       */
      if (image) {
        await sendIcon(view, `data:image/jpeg;base64,${image}`, "");

        rec.lastRenderError = null;
      }
    } catch (error) {
      rec.lastRenderError = `render: ${error.message}`;

      log(`render error: ${error.message}`, "error");
    }
  }

  async function renderEncoder(view) {
    const rec = view.rec;

    if (!rec) {
      return;
    }

    const list = getNavList(rec);

    const video = list[view.encoderIndex];

    if (!video) {
      await renderButton(view);
      return;
    }

    try {
      const image = await thumbBase64(rec, video);

      await setFooterText(view, navFooterText(rec, view.encoderIndex));

      await sendIcon(view, `data:image/jpeg;base64,${image}`, "");
    } catch (error) {
      log(`encoder render error: ${error.message}`, "error");
    }
  }

  /*
   * Sends an image through the host, skipping repaints when the same
   * data was already sent. Returns false when nothing was sent.
   */
  async function sendHubImage(view, data, text) {
    if (!data) {
      return false;
    }

    const key =
      crypto.createHash("sha1").update(String(data)).digest("hex") + "|" + String(text || "");

    if (view.hubImageKey === key) {
      return false;
    }

    await $UD.setBaseDataIcon(view.context, data, text || "");

    view.hubImageKey = key;
    view.lastIconData = data;
    return true;
  }

  async function sendConfiguredImage(view) {
    if (!view.hubIcon) {
      return false;
    }

    await sendHubImage(view, view.hubIcon, "");

    return true;
  }

  async function sendEntryThumb(view, entry, errorLabel) {
    try {
      const image = await thumbBase64(entry.rec, entry.video);

      await sendHubImage(view, `data:image/jpeg;base64,${image}`, "");

      return true;
    } catch (error) {
      log(`${errorLabel}: ${error.message}`, "error");

      return false;
    }
  }

  async function renderHubIdle(view) {
    await renderHubView(view);

    if (view.controller === "dial") {
      const choice = chooseHubIdleImage(view, hubNavList(view));

      if (choice.type === "none") {
        return;
      }

      if (choice.type === "configured") {
        await sendConfiguredImage(view);
        return;
      }

      const label = view.hubIdleImage === "new" ? "hub idle thumb failed" : "hub idle image error";

      const sent = await sendEntryThumb(view, choice.entry, label);

      if (!sent && view.hubIdleImage === "new") {
        await sendConfiguredImage(view);
      }

      return;
    }

    const choice = chooseHubButtonImage(view, hubNavList(view));

    if (choice.type === "configured") {
      const sent = await sendConfiguredImage(view);

      const chosenTitle =
        choice.reason === "configured image"
          ? sent
            ? "configured image"
            : "icon stays"
          : sent
            ? `${choice.reason} — configured image`
            : `${choice.reason} — icon stays`;

      if (view.hubImageLogged !== chosenTitle) {
        view.hubImageLogged = chosenTitle;

        log(`hub button image: ${chosenTitle} [${view.context}]`);
      }

      return;
    }

    if (choice.type === "none") {
      if (view.hubImageLogged !== choice.reason) {
        view.hubImageLogged = choice.reason;

        log(`hub button image: ${choice.reason} [${view.context}]`);
      }

      return;
    }

    const entry = choice.entry;

    /*
     * Log only when the chosen video changes — otherwise every
     * channel cycle would repeat the same line for every hub.
     */
    const chosenTitle = entry.video.title;

    if (view.hubImageLogged !== chosenTitle) {
      view.hubImageLogged = chosenTitle;

      log(`hub button image: ${chosenTitle} [${view.context}]`);
    }

    let image = null;

    try {
      image = await thumbBase64(entry.rec, entry.video);
    } catch (error) {
      log(`hub button thumb failed: ${error.message}`, "error");
    }

    if (!image) {
      try {
        image = await avatarBase64(entry.rec);
      } catch (error) {
        log(`hub button avatar failed: ${error.message}`, "error");
      }
    }

    if (image) {
      await sendHubImage(view, `data:image/jpeg;base64,${image}`, "");
    }
  }

  async function renderHubView(view) {
    const records = hubRecords(view);

    const total = records.reduce((sum, rec) => sum + (rec.unwatchedCount || 0), 0);

    const anyLive = records.some((rec) => rec.isLive);

    const text = anyLive ? "LIVE" : total > 0 ? `${total} New` : view.hubIdleTitle || "";

    await setFooterText(view, text.slice(0, 16));
  }

  async function renderEncoderHub(view) {
    const list = hubNavList(view);

    view.hubNavTotal = list.length;

    const entry = list[view.encoderIndex];

    if (!entry) {
      await renderHubView(view);
      return;
    }

    try {
      const image = await thumbBase64(entry.rec, entry.video);

      await setFooterText(view, hubNavFooterText(view, view.encoderIndex));

      await sendHubImage(view, `data:image/jpeg;base64,${image}`, "");
    } catch (error) {
      log(`hub encoder render error: ${error.message}`, "error");
    }
  }

  function refreshHubs() {
    for (const view of instances.values()) {
      if (view.isHub) {
        if (view.browsing) {
          renderHubView(view);
        } else {
          renderHubIdle(view);
        }
      }
    }
  }

  function resetBrowsing(view) {
    resetBrowsingView(view);
  }

  function scheduleIdle(view) {
    scheduleIdleView(view, finishBrowsing);
  }

  async function finishBrowsing(view) {
    view.browsing = false;
    view.idleTimer = null;

    log(`knob idle — returning to default (${idleSecondsForView(view)} s)`);

    if (view.isHub) {
      await renderHubIdle(view);
      return;
    }

    await renderButton(view);
  }

  return {
    setFooterText,
    sendIcon,
    flashIcon,
    renderButton,
    renderEncoder,
    sendHubImage,
    sendConfiguredImage,
    sendEntryThumb,
    renderHubIdle,
    renderHubView,
    renderEncoderHub,
    refreshHubs,
    resetBrowsing,
    scheduleIdle,
    finishBrowsing
  };
}
