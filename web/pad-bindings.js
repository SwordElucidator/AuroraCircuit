import { t } from "./i18n.js";
export const padDefaults = Object.freeze({
  left:14, right:15, up:12, down:13,
  jump:0, boost:6, lock:1, view:10,
  main_shot:2, sub_shot:5, special_shot:7, melee:3, special_melee:4, awaken:11,
});
const previousDefaults = {...padDefaults, boost:7, lock:6, view:11,
  main_shot:5, sub_shot:1, special_shot:3, melee:2, awaken:10};

const labels = [
  "× / A", "○ / B", "□ / X", "△ / Y",
  "L1 / LB", "R1 / RB", "L2 / LT", "R2 / RT", "Create / View", "Options / Menu",
  "L3", "R3", "方向键 ↑", "方向键 ↓", "方向键 ←", "方向键 →",
];

export function padLabel(button) {
  return t(labels[button]) ?? t("按键 {0}", button + 1);
}

export function bindableButton(button) {
  return Number.isSafeInteger(button) && button >= 0 && button !== 9 && button !== 16;
}

export function padBindings(saved, legacy = false) {
  const binds = {...(legacy ? previousDefaults : padDefaults)};
  for (const action of Object.keys(binds))
    if (bindableButton(saved?.[action])) binds[action] = saved[action];
  const buttons = Object.values(binds);
  if (legacy && Object.keys(binds).every(action => binds[action] === previousDefaults[action])) return {...padDefaults};
  return new Set(buttons).size === buttons.length ? binds : {...padDefaults};
}

export function bindPadButton(binds, action, button) {
  if (!Object.hasOwn(padDefaults, action) || !bindableButton(button)) return;
  const other = Object.keys(binds).find(key => binds[key] === button);
  if (other) binds[other] = binds[action];
  binds[action] = button;
}

// Snapshot booleans because browsers can update the same Gamepad object in place.
export function watchPadButtons(pads) {
  const snapshot = devices => Array.from(devices, pad => pad?.buttons.map(b => b.pressed));
  let previous = snapshot(pads);
  return devices => {
    const current = snapshot(devices);
    const before = previous;
    previous = current;
    for (const [slot, buttons] of current.entries()) {
      const index = buttons?.findIndex((down, i) => down && !before[slot]?.[i] && i !== 16);
      if (index >= 0) return index;
    }
  };
}
