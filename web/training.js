// Training ground: a single fighter, a respawning dummy, and live readouts that
// answer "does this move feel right?" without a second player.
//
// Everything here is presentation and bookkeeping. The simulation stays in
// combat.js: a training match is an ordinary Match whose dummy seat receives a
// scripted input each tick. Nothing in this file may write to a Fighter's
// combat state except through the documented helpers below.
import { t } from "./i18n.js";
import { skillRows, skillCombatInfo, skillResources } from "./armament-hud.js";
import { actionPhase } from "./move-style.js";
import { contactMove } from "./move-style.js";

// ---------------------------------------------------------------- settings

// Every knob the debug menu exposes. Persisted separately from the main
// preferences so a training session never changes a real match's rules.
export const trainingDefaults = {
  target: true,         // spawn a lockable training target
  dummy: "still",       // still | walk | jump | random | mirror
  dummyHp: "infinite",  // infinite | normal
  refill: true,         // top up boost and ammo every frame
  regen: true,          // respawn the dummy immediately after a knockdown
  guard: "none",        // none | always   (dummy holds a guard/counter stance)
  slow: 1,              // 1 | 0.5 | 0.25   simulation time scale
  showBoxes: false,     // draw melee and projectile volumes
  showFrames: true,     // draw the frame bar
  showTelemetry: true,  // draw the numeric readout
  showInput: true,      // draw the live input monitor
  record: false,        // latched: capture input->frame traces for comparison
};

export const dummyModes = ["still", "walk", "jump", "random", "mirror"];
export const guardModes = ["none", "always"];
export const slowChoices = [1, 0.5, 0.25];

const STORE_KEY = "aurora-training-v1";

// A browser can expose `localStorage` as a throwing getter (private mode or
// disabled site data). Resolving it inside a default parameter would escape the
// function's own try/catch, so the lookup happens defensively here.
function readableStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function loadTrainingSettings(storage = readableStorage()) {
  let saved = null;
  try { saved = JSON.parse(storage?.getItem(STORE_KEY) ?? "null"); } catch { saved = null; }
  const out = { ...trainingDefaults };
  if (saved && typeof saved === "object")
    for (const key of Object.keys(trainingDefaults))
      if (saved[key] !== undefined && typeof saved[key] === typeof trainingDefaults[key]) out[key] = saved[key];
  if (!dummyModes.includes(out.dummy)) out.dummy = trainingDefaults.dummy;
  if (!guardModes.includes(out.guard)) out.guard = trainingDefaults.guard;
  if (!slowChoices.includes(out.slow)) out.slow = trainingDefaults.slow;
  return out;
}

export function saveTrainingSettings(settings, storage = readableStorage()) {
  try { storage?.setItem(STORE_KEY, JSON.stringify(settings)); } catch { /* private mode */ }
  return settings;
}

// ------------------------------------------------------------- dummy brain

// A dummy produces the same input shape Controls.get() returns, so the match
// cannot tell it apart from a human seat. It is a pure function of the world so
// the trace is reproducible: no Math.random unless the caller passes it in.
export function dummyInput(world, actor, settings, random = Math.random) {
  const empty = { held: {}, press: [], x: 0, z: 0, directionTaps: [] };
  if (!actor || actor.dead) return empty;
  const guard = settings.guard === "always" ? guardInput(world, actor) : null;
  if (guard) return guard;
  switch (settings.dummy) {
    case "walk": {
      // Slide toward and away from the player on a slow cycle so the dummy
      // crosses the player's ranged sweet spot instead of standing in one place.
      const phase = (world.frame % 240) / 240;
      return { ...empty, z: phase < 0.5 ? 0.55 : -0.55 };
    }
    case "jump": {
      const hop = world.frame % 96 === 0;
      return { ...empty, held: hop ? { jump: true } : {}, press: hop ? ["jump"] : [] };
    }
    case "random": {
      // Re-roll a small table every 24 frames. Movement stays continuous
      // between rolls so the dummy does not teleport its stick.
      const roll = Math.floor(world.frame / 24);
      const pick = Math.abs(hash32(roll * 2654435761)) % 7;
      if (pick === 0) return { ...empty, x: 0.8 };
      if (pick === 1) return { ...empty, x: -0.8 };
      if (pick === 2) return { ...empty, z: 0.6 };
      if (pick === 3) return { ...empty, z: -0.6 };
      if (pick === 4) return { ...empty, held: { jump: true }, press: ["jump"] };
      if (pick === 5) return { ...empty, held: { melee: true }, press: ["melee"] };
      return empty;
    }
    case "mirror": {
      // Fire the same slot the player last used, one beat later. Good for
      // checking whether a trade is fair when both sides commit.
      const replay = actor.trainingLastPlayerMove;
      if (!replay) return empty;
      return { ...empty, held: { [replay]: true }, press: [replay] };
    }
    default:
      return empty;
  }
}

// Hold a guard stance. Counter moves open only inside their own window, so the
// input is re-sent every frame rather than latched.
function guardInput(world, actor) {
  const guardSlot = ["sub_shot", "special_melee", "melee"].find(key => {
    const m = actor.kit[key];
    return m && (m.counter_stun_ticks || m.shield_radius_m || m.wardPulse || m.variant === "crescentGuard");
  });
  if (!guardSlot) return null;
  return { held: { [guardSlot]: true }, press: [], x: 0, z: 0, directionTaps: [] };
}

// Deterministic 32-bit hash. Used instead of Math.random so a recorded trace
// replays identically on the next run.
export function hash32(value) {
  let x = value | 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x | 0;
}

// ------------------------------------------------------------ lock readout

// What the lock system is actually doing this frame. The player's reticle can
// look identical in three different states (green / yellow / red), so the panel
// spells out which one applies and why.
//
// redReticle() in combat.js picks the range from the move that is out when it
// can be guided, and falls back to main_shot otherwise. This mirrors that exact
// choice so the panel can never contradict the reticle.
export function lockState(player, target) {
  if (!player || !target) return null;
  const distance = player.pos.distanceTo(target.pos);
  const m = player.move;
  const firingAtTarget = m && player.castOpponent === target &&
    (m.move_id.endsWith("_shot") || m.faceLockOnCast);
  const useMoveRange = firingAtTarget || m?.travel?.directionalBlink || m?.wingArray ||
    m?.variant === "roseSnipe" || m?.variant === "meteorKick";
  const rangeMove = useMoveRange && m ? m : player.kit?.main_shot;
  const range = lockRangeFor(player, rangeMove);
  const aimed = player.lock && player.opponent === target;
  const yellow = !!(
    target.down || target.wake || target.spawnGuard || target.escapeGuard ||
    target.cloak || (target.move?.chimeraCast && target.frame <= target.move.startup_ticks)
  );
  const broken = !!(target.broken || target.move?.sustainedLockBreak);
  const inRange = distance <= range;
  const red = aimed && !yellow && !broken && inRange;
  return {
    distance,
    range: Number.isFinite(range) ? range : Infinity,
    rangeFrom: rangeMove?.move_id ?? "",
    aimed,
    yellow,
    broken,
    inRange,
    red,
    state: !aimed ? "lost" : yellow ? "immune" : broken ? "broken" : inRange ? "engaged" : "search",
  };
}

// Mirrors the engine's own range resolution so the panel never disagrees with
// the reticle. Kept local to avoid importing the whole combat module here.
function lockRangeFor(actor, move) {
  if (!move) return 18;
  const base = move.red_lock_range_m ||
    { main_shot: 35, charge_shot: 42, sub_shot: 32, special_shot: 46, special_melee: 20 }[move.move_id] ||
    18;
  return base * (actor.awake ? 1.15 : 1) * (actor.distracted ? 1 : 1);
}



// The three phases of the move the player currently has out, plus every window
// the engine will actually honour. Reads only settled fields, so it is safe to
// call mid-move.
export function frameMeter(move) {
  if (!move) return null;
  const startup = Math.max(1, move.startup_ticks | 0);
  const active = Math.max(0, move.active_ticks | 0);
  const recovery = Math.max(0, move.recovery_ticks | 0);
  const total = startup + active + recovery;
  return {
    total,
    startup,
    active,
    recovery,
    cancelFrom: move.cancel_window_start > 0 ? move.cancel_window_start : null,
    cancelTo: move.cancel_window_end > 0 ? move.cancel_window_end : null,
    armorFrom: move.super_armor_start_tick > 0 ? move.super_armor_start_tick : null,
    armorTo: move.super_armor_end_tick > 0 ? move.super_armor_end_tick : null,
    invulnFrom: move.invincible_start_tick > 0 ? move.invincible_start_tick : null,
    invulnTo: move.invincible_end_tick > 0 ? move.invincible_end_tick : null,
    impact: move.impactTick > 0 ? move.impactTick : null,
    routes: [...(move.cancel_routes ?? [])],
    confirmedRoutes: [...(move.confirmedCancelRoutes ?? [])],
    kind: contactMove(move) ? "melee" : move.is_beam ? "beam" : "shot",
  };
}

// 0..1 through the whole move, or null when nothing is out. Used by the bar fill.
export function moveProgress(actor) {
  const move = actor?.move;
  if (!move) return null;
  const meter = frameMeter(move);
  const frame = actor.frame | 0;
  return { frame, ratio: Math.min(1, frame / Math.max(1, meter.total)), meter, phase: actionPhase(move, frame) };
}

// --------------------------------------------------------------- bookkeeping

// Per-tick numbers the panel shows. Kept out of combat.js so the simulation
// stays free of presentation state.
export function createProbe() {
  return {
    lastFrame: -1,
    hits: 0,
    damage: 0,
    combo: 0,
    maxCombo: 0,
    lastMoveId: "",
    // Rolling frame cost of each slot: how many frames from the input being
    // accepted to that slot's move being able to act again.
    cost: new Map(),
    // Recovery frames actually observed, keyed by move_id.
    recovery: new Map(),
    history: [],
  };
}

// Fold one simulation tick's worth of events into the probe. Pure with respect
// to the world: only reads.
export function probeTick(probe, world, player, settings) {
  if (world.frame === probe.lastFrame) return probe;
  probe.lastFrame = world.frame;
  if (!player) return probe;
  const move = player.move;
  if (move && move.move_id !== probe.lastMoveId) {
    probe.lastMoveId = move.move_id;
    const meter = frameMeter(move);
    probe.history.push({ frame: world.frame, move_id: move.move_id, total: meter.total, kind: meter.kind });
    if (probe.history.length > 64) probe.history.shift();
  }
  if (!move) probe.lastMoveId = "";
  for (const event of world.events) {
    if (event.type !== "hit" || event.attacker !== player) continue;
    probe.hits++;
    probe.damage += event.damage | 0;
    probe.combo = event.comboHits | 0;
    probe.maxCombo = Math.max(probe.maxCombo, probe.combo);
    const id = event.move?.move_id;
    if (id) {
      const prev = probe.cost.get(id) ?? { count: 0, total: 0 };
      probe.cost.set(id, { count: prev.count + 1, total: prev.total + (event.move?.startup_ticks ?? 0) });
    }
  }
  if (!settings.record && world.frame % 1 === 0) { /* no-op: keeps the branch readable */ }
  return probe;
}

// ------------------------------------------------------------ hitboxes

// The engine keeps melee reach on the move, not on a collider, so the box is
// reconstructed from the same three fields the hit test reads. Returns null when
// the current move has no live melee window.
export function meleeVolume(actor) {
  const move = actor?.move;
  if (!move || !contactMove(move)) return null;
  const frame = actor.frame | 0;
  if (frame < move.startup_ticks || frame >= move.startup_ticks + move.active_ticks) return null;
  const radius = move.melee_hitbox_radius_m ?? 0.9;
  const forward = move.melee_hitbox_forward_m ?? 0.9;
  return {
    center: {
      x: actor.pos.x + actor.face.x * forward,
      y: actor.pos.y + 1,
      z: actor.pos.z + actor.face.z * forward,
    },
    radius,
    forward,
  };
}

// ------------------------------------------------------------ hitbox visual

// A wireframe stand-in for the melee volume the hit test actually uses. It is
// added to the live scene but carries no gameplay meaning, so it is built once
// and only repositioned.
export async function createBoxVisual() {
  const T = await import("three");
  const group = new T.Group();
  group.name = "training-hitboxes";
  const melee = new T.Mesh(
    new T.SphereGeometry(1, 14, 10),
    new T.MeshBasicMaterial({ color: 0xffb26b, wireframe: true, depthTest: false, transparent: true, opacity: 0.55 }),
  );
  const reach = new T.Mesh(
    new T.SphereGeometry(1, 12, 8),
    new T.MeshBasicMaterial({ color: 0xff7487, wireframe: true, depthTest: false, transparent: true, opacity: 0.4 }),
  );
  melee.renderOrder = reach.renderOrder = 999;
  group.add(melee, reach);
  group.visible = false;
  return {
    object: group,
    // volumes: array of {center:{x,y,z}, radius, forward}
    update(volumes) {
      group.visible = volumes.length > 0;
      if (!volumes.length) return;
      const v = volumes[0];
      melee.visible = true;
      melee.position.set(v.center.x, v.center.y, v.center.z);
      melee.scale.setScalar(v.radius);
    },
    dispose() {
      melee.geometry.dispose(); melee.material.dispose();
      reach.geometry.dispose(); reach.material.dispose();
      group.removeFromParent();
    },
  };
}

// ------------------------------------------------------------ tuning table

// A flat, sortable view of every slot for the currently selected fighter. The
// list is what the debug panel scrolls through; entries are read-only snapshots.
export function slotTable(actor) {
  if (!actor) return [];
  const rows = skillRows(actor.def.character_id ?? "", false);
  return rows.map(([slot, label]) => {
    const move = actor.kit?.[slot];
    if (!move) return { slot, label, missing: true };
    const meter = frameMeter(move);
    // Beams store damage per tick in a different field, and some skills carry
    // their damage in a sub-table. Report whichever field this move actually
    // uses so a beam never reads as a zero-damage move.
    const damage = move.damage > 0 ? move.damage
      : move.beam_damage_per_tick > 0 ? move.beam_damage_per_tick
      : move.shockwave_damage > 0 ? move.shockwave_damage
      : move.counter_riposte_damage > 0 ? move.counter_riposte_damage
      : 0;
    return {
      slot,
      label,
      move_id: move.move_id,
      damage,
      damageSuffix: move.is_beam && move.damage <= 0 ? "/跳" : "",
      down: move.down_value ?? 0,
      meter,
      info: skillCombatInfo(move),
      resources: skillResources(move, actor.def, false),
      ammo: actor.ammo?.[slot] ?? null,
    };
  });
}

// --------------------------------------------------------------- DOM panel

// Builds the training overlay. Returns a controller with update()/dispose();
// the caller owns the element's lifetime.
export function createTrainingPanel(host) {
  const root = document.createElement("section");
  root.className = "training-hud";
  root.setAttribute("aria-label", t("训练场调试面板"));
  root.innerHTML = `
    <div class="tr-row tr-readout">
      <div class="tr-block"><small>${t("招式")}</small><strong data-tr="move">—</strong></div>
      <div class="tr-block"><small>${t("帧")}</small><strong data-tr="frame">0</strong></div>
      <div class="tr-block"><small>${t("阶段")}</small><strong data-tr="phase">—</strong></div>
      <div class="tr-block"><small>${t("命中")}</small><strong data-tr="hits">0</strong></div>
      <div class="tr-block"><small>${t("伤害")}</small><strong data-tr="damage">0</strong></div>
      <div class="tr-block"><small>${t("最大连段")}</small><strong data-tr="combo">0</strong></div>
    </div>
    <div class="tr-row tr-lock" data-tr="lockrow">
      <b class="tr-lamp"></b>
      <span data-tr="lockstate">—</span>
      <span data-tr="lockrange"></span>
    </div>
    <div class="tr-bar" data-tr="bar" hidden>
      <div class="tr-seg tr-startup"></div>
      <div class="tr-seg tr-active"></div>
      <div class="tr-seg tr-recovery"></div>
      <div class="tr-mark tr-cancel"></div>
      <div class="tr-mark tr-armor"></div>
      <div class="tr-head"></div>
    </div>
    <div class="tr-row tr-input" data-tr="input"></div>
  `;
  host.append(root);

  const refs = {};
  for (const node of root.querySelectorAll("[data-tr]")) refs[node.dataset.tr] = node;
  const bars = {
    startup: root.querySelector(".tr-startup"),
    active: root.querySelector(".tr-active"),
    recovery: root.querySelector(".tr-recovery"),
    cancel: root.querySelector(".tr-cancel"),
    armor: root.querySelector(".tr-armor"),
    head: root.querySelector(".tr-head"),
    wrap: refs.bar,
  };
  let last = {};
  function set(key, value) {
    if (last[key] === value) return;
    last[key] = value;
    refs[key].textContent = value;
  }

  return {
    root,
    // settings controls are global; the panel only renders state
    update({ actor, probe, settings, inputState, lock }) {
      const progress = moveProgress(actor);
      set("move", progress ? progress.meter.kind + " · " + progress.frame + "F" : "—");
      set("frame", String(progress ? progress.frame : 0));
      set("phase", progress ? phaseLabel(actor) : "—");
      set("hits", String(probe?.hits ?? 0));
      set("damage", String(probe?.damage ?? 0));
      set("combo", String(probe?.maxCombo ?? 0));
      const showBar = settings.showFrames && progress;
      if (bars.wrap.hidden === !!showBar) bars.wrap.hidden = !showBar;
      if (showBar) {
        const m = progress.meter;
        const total = Math.max(1, m.total);
        bars.startup.style.width = (100 * m.startup) / total + "%";
        bars.active.style.width = (100 * m.active) / total + "%";
        bars.recovery.style.width = (100 * m.recovery) / total + "%";
        bars.cancel.style.left = m.cancelFrom !== null ? (100 * (m.cancelFrom - 1)) / total + "%" : "-10px";
        bars.cancel.style.width = m.cancelFrom !== null ? (100 * (m.cancelTo - m.cancelFrom + 1)) / total + "%" : "0";
        bars.armor.style.left = m.armorFrom !== null ? (100 * (m.armorFrom - 1)) / total + "%" : "-10px";
        bars.armor.style.width = m.armorFrom !== null ? (100 * (m.armorTo - m.armorFrom + 1)) / total + "%" : "0";
        bars.head.style.left = (100 * Math.min(1, progress.ratio)) + "%";
        refs.bar.dataset.kind = m.kind;
      }
      if (settings.showInput) renderInput(refs.input, inputState);
      if (lock) {
        const stateText = {
          engaged: t("红锁 · 可导引"),
          immune: t("黄锁 · 无敌/受身"),
          broken: t("断锁 · 诱导失效"),
          search: t("绿锁 · 射程外"),
          lost: t("未锁定"),
        }[lock.state] ?? lock.state;
        set("lockstate", stateText);
        set("lockrange", lock.state === "lost"
          ? ""
          : `${lock.distance.toFixed(1)} m / ${Number.isFinite(lock.range) ? lock.range.toFixed(0) : "∞"} m`);        if (last.lockLamp !== lock.state) {
          last.lockLamp = lock.state;
          refs.lockrow.dataset.state = lock.state;
        }
      }
    },
    dispose() { root.remove(); },
  };
}

function phaseLabel(actor) {
  const move = actor.move;
  if (!move) return "—";
  const frame = actor.frame | 0;
  const end = move.startup_ticks + move.active_ticks;
  if (frame < move.startup_ticks) return t("出招前摇");
  if (frame < end) return t("判定帧");
  return t("收招");
}

// The live input monitor doubles as the record of what the engine received,
// which is the fastest way to tell a dropped input from a late one.
// `state` can be an empty object: sampleSeat() returns {} during the sortie
// hold, so every field has to be read defensively.
function renderInput(node, state) {
  if (!node) return;
  if (!state) { node.replaceChildren(); return; }
  const parts = [];
  const x = Number.isFinite(state.x) ? state.x : 0;
  const z = Number.isFinite(state.z) ? state.z : 0;
  const axis = `x ${x.toFixed(2)}  z ${z.toFixed(2)}`;
  parts.push(`<b>${axis}</b>`);
  const held = Object.keys(state.held ?? {}).filter(k => state.held[k]);
  if (held.length) parts.push(`<span>${held.join(" · ")}</span>`);
  if (state.press?.length) parts.push(`<em>${state.press.join(" · ")}</em>`);
  const html = parts.join("");
  if (node.innerHTML !== html) node.innerHTML = html;
}

export { STORE_KEY };
