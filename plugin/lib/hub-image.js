/*
 * Pure hub image decisions. The renderer still fetches thumbs/avatars
 * and sends them; this module only decides what should be shown.
 */

export function chooseHubIdleImage(view, list) {
  if (view.hubIdleImage === "last") {
    return { type: "none", reason: "last browsed" };
  }

  if (view.hubIdleImage === "image") {
    return { type: "configured", reason: "configured image" };
  }

  if (view.hubIdleImage === "new") {
    if ((view.hubStarCount || 0) > 0) {
      const entry = list[view.hubLiveCount || 0] || null;

      if (entry) {
        return { type: "entry", entry };
      }
    }

    return { type: "configured", reason: "no new" };
  }

  const entry = list[0] || null;

  return entry ? { type: "entry", entry } : { type: "none", reason: "nothing to show" };
}

export function chooseHubButtonImage(view, list) {
  if (view.hubButtonImage === "icon") {
    return { type: "configured", reason: "configured image" };
  }

  if (view.hubButtonImage === "new") {
    if ((view.hubStarCount || 0) > 0) {
      const entry = list[view.hubLiveCount || 0] || null;

      if (entry) {
        return { type: "entry", entry };
      }
    }

    return { type: "configured", reason: "no new" };
  }

  if (view.hubButtonImage === "list") {
    if ((view.hubLiveCount || 0) > 0 || (view.hubStarCount || 0) > 0) {
      const entry = list[0] || null;

      if (entry) {
        return { type: "entry", entry };
      }
    }

    return {
      type: "configured",
      reason: "no live/new"
    };
  }

  return { type: "none", reason: "nothing to show" };
}
