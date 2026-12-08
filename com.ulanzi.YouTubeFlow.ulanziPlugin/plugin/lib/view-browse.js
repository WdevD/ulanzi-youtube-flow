/*
 * Knob browsing/idle helpers. Kept separate from the renderer so the
 * timer rules are easy to test.
 */

export function idleSeconds(view) {
  return view.isHub ? (view.hubIdleSeconds ?? 30) : (view.rec?.idleSeconds ?? 30);
}

export function resetBrowsing(view) {
  view.browsing = false;

  if (view.idleTimer) {
    clearTimeout(view.idleTimer);
    view.idleTimer = null;
  }
}

export function scheduleIdle(view, onIdle) {
  if (view.idleTimer) {
    clearTimeout(view.idleTimer);
    view.idleTimer = null;
  }

  const seconds = idleSeconds(view);

  if (seconds <= 0) {
    return;
  }

  view.idleTimer = setTimeout(() => onIdle(view), seconds * 1000);
}
