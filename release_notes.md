## What's new

- New plugin icon plus a Community Store cover and screenshots generated from fictional demo data.
- Community Store layout: the plugin now lives in `com.ulanzi.YouTubeFlow.ulanziPlugin/`.
- Adaptive upload scanning for channels dominated by Shorts, with a 99-video list limit.
- English, Portuguese (Portugal) and Portuguese (Brazil) UI with automatic language detection.
- Filters and bulk edit for channels, hubs and lives.
- Improved diagnostics with scan cost and quota-aware backoff.
- Reduced long-running memory: bounded global thumbnail cache, icon deduplication, video
  descriptions pruned, and plugin memory/cache stats in Diagnostics.
- New option to close the live/replay chat panel automatically after opening (macOS,
  Chrome/Brave/Edge/Safari), with the last result shown in Diagnostics.
- Fixed bulk edit so Hubs and Lives apply to the active tab instead of always using channels.
- Fixed tab targeting on Chrome, Brave and Edge: tabs are now matched by their text id, so
  close-chat, auto-like and 1080p automation run in the exact tab that was opened.
- Chat auto-close no longer depends on localized button labels and retries while the chat
  panel is still loading.
- Fixed the smart-refresh flash: the channel icon returns to the channel image instead of
  keeping the refresh icon (the icon cache is now invalidated when the flash is shown).
- Videos now open in the browser window that is active when the button is pressed, even after
  switching windows across Spaces or displays. The window is read before activating the app.
- Diagnostics shows the last open (window, tab, source) and the front/on-screen windows when
  they differ, so a wrong window can be identified without logs.
- Videos open in the browser window that is active when the button is pressed. When another app is in
  front, the last window where the plugin opened a video is used. With multiple displays the window in
  front on the pointer display decides; the browser is never brought forward.
- The README, GUI help, Property Inspector help and compatibility notes now document the window
  behaviour explicitly.
- Playback speed is now applied through page JavaScript in the exact browser tab that received the
  video, so it works even when another app is in front instead of sending keystrokes to that app.
  Fullscreen and the Firefox speed fallback only send keys when their browser is the frontmost app.
- Playback speed now also works on YouTube Shorts: the visible Shorts player is used instead of the
  hidden main player.
