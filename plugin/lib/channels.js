/*
 * Channel identifier helpers. Pure
 * functions shared with the unit tests.
 */

export function normalizeChannelInput(raw) {
  let value = String(raw || "").trim();

  const match = value.match(
    /youtube\.com\/(channel\/|@|user\/|c\/)?([^/?&#\s]+)/i
  );

  if (match) {
    if (match[1] === "channel/") {
      value = match[2];
    } else if (match[1]) {
      value =
        match[1] === "@"
          ? "@" + match[2]
          : match[2];
    } else {
      value = "@" + match[2];
    }
  }

  /*
   * YouTube handles are case-insensitive:
   * normalize to lowercase so "@KimPaim" and
   * "@kimpaim" always meet the same record.
   * UC ids are case-sensitive and stay as-is.
   */
  if (value && !value.startsWith("UC")) {
    value = value.toLowerCase();
  }

  return value;
}

export function channelBaseUrl(channelId) {
  if (!channelId) {
    return null;
  }

  if (channelId.startsWith("UC")) {
    return `https://www.youtube.com/channel/${channelId}`;
  }

  return `https://www.youtube.com/${
    channelId.startsWith("@") ? channelId : "@" + channelId
  }`;
}
