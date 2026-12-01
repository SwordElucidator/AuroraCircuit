// Training-only launch mode.
//
// The training ground is normally one row inside the main menu, which keeps the
// whole roster and every stage reachable. This module turns the same page into a
// dedicated launcher: it is opened with `?mode=training`, it starts on the
// training setup screen, the map is pinned to the whitebox blockout, and the
// only selectable fighter is Selene.
//
// Nothing here duplicates the match rules. The pinned values are written into
// the same module state `main.js` already uses (`ids`/`stage`), so a training
// session still runs the real 60 Hz simulation.
export const TRAINING_MODE_PARAM = "mode";
export const TRAINING_MODE_VALUE = "training";

// Selene is the only seat in a training-only build. The id is the roster key;
// the display name lives in i18n (`caster_a` -> 塞雷妮).
export const TRAINING_FIGHTER = "caster_a";
export const TRAINING_STAGE = "whitebox_trial";

export function isTrainingMode(search = globalThis.location?.search ?? "", doc = globalThis.document) {
  // The launcher server pins the mode with a meta tag so that editing the URL
  // cannot walk back into the full menu; the query flag keeps a plain static
  // page usable without any server support.
  if (doc?.querySelector?.('meta[name="training-only"]')) return true;
  const params = new URLSearchParams(search);
  return params.get(TRAINING_MODE_PARAM) === TRAINING_MODE_VALUE;
}

// A launcher link keeps the mode flag and nothing else, so a bookmarked or
// re-opened URL can never fall back into the full menu by accident.
export function trainingModeUrl(href = globalThis.location?.href ?? "") {
  try {
    const url = new URL(href);
    url.search = "";
    url.hash = "";
    url.searchParams.set(TRAINING_MODE_PARAM, TRAINING_MODE_VALUE);
    return url.href;
  } catch {
    return href;
  }
}

// The training-only build never lets the player leave the pinned values:
// whatever the caller asks for, a session runs Selene on the blockout. The
// dummy seat is Selene too, because the launcher advertises one selectable
// fighter and a mirror readout is the honest thing to show.
export function pinTrainingSeats(ids, roster = []) {
  const own = roster.includes(TRAINING_FIGHTER) ? TRAINING_FIGHTER : ids?.[0] ?? TRAINING_FIGHTER;
  return [own, own];
}
