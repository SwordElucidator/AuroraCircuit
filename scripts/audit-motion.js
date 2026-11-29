// Run in the development page. Uses the same GLBs, animation tracks, gear and combat clock as a match.
import { Vector3 } from "three";
import { View } from "../web/view.js";
import { contactMove } from "../web/move-style.js";
import { Match, prepare } from "../web/combat.js";
import { poseFighter } from "../web/choreography.js";
import { FighterMotion } from "../web/fighter-motion.js";
import { placeGear } from "../web/held-gear.js";
import { alignCannons } from "../web/rose-mecha.js";

const directions = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];
const pt = () => new Vector3();
const stats = () => ({
  samples: 0,
  maxBoneError: 0,
  maxWristStep: 0,
  worstFrame: 0,
  maxHoldDrift: 0,
  states: new Set(),
});

// The callback receives the posed live actor, so a browser runner can record frames or inspect the mesh.
export function auditForm(data, base, id, alt, onFrame = () => {}) {
  const stage = { radius: 100, P1Spawn: [0, 0, 0], EnemySpawn: [0, 0, 12] };
  const results = {};
  function sequence(label, setup, input, length) {
    const w = new Match(data, [id, "dual_k"], stage),
      [a, b] = w.f;
    if (alt) a.transform(true);
    const history = new FighterMotion(a);
    setup(a, b, w);
    const result = stats(),
      previous = [pt(), pt()],
      origin = pt(),
      end = pt();
    let lastForm,
      lastTime,
      lastReaction,
      lastFrame = -1;
    for (let tick = 0; tick < length; tick++) {
      history.capture(
        a,
        a.move?.is_beam
          ? w.weapons.filter((s) => s.type === "beam" && s.a === a && s.m.variant !== "flankBeams")
          : [],
      );
      w.tick([input(tick, a, w), {}]);
      for (const alpha of [0.5, 1]) {
        const actor = history.sample(
          a,
          alpha,
          w.events.some((e) => e.type === "warp" && e.a === a),
        );
        const cur = actor.form && base.alt ? base.alt : base;
        const beams = actor.move?.is_beam
          ? w.weapons.filter((s) => s.type === "beam" && s.a === a && s.m.variant !== "flankBeams")
          : [];
        cur.root.position.copy(actor.pos);
        const prone = poseFighter(cur, actor, beams);
        placeGear(cur, actor, prone);
        alignCannons(cur.muzzles, beams, actor);
        result.samples++;
        if (cur.rig.id === "mecha_s_human" && actor.flightBlend>.9 && !actor.move &&
            !actor.ground && !actor.stun && !actor.down && Math.hypot(actor.vel.x,actor.vel.z)<.5) {
          const neck=cur.rig.head.getWorldPosition(end);
          const back=neck.sub(cur.rig.hips.getWorldPosition(origin));
          const tilted=Math.abs(back.dot(actor.face))>back.y*.30;
          const gaze=cur.model.getObjectByName("headfront").getWorldPosition(origin)
            .sub(cur.rig.head.getWorldPosition(end)).normalize();
          if (Math.abs(gaze.y)>.24 || tilted)
            throw Error("Lily lost her upright flight posture on "+label+" at "+tick);
        }
        for (const limb of cur.rig.limbs) {
          const length = limb.bone
            .getWorldPosition(origin)
            .distanceTo(limb.tip.getWorldPosition(end));
          if (!Number.isFinite(length))
            throw Error(cur.rig.id + "/" + label + " nonfinite at " + tick);
          result.maxBoneError = Math.max(
            result.maxBoneError,
            Math.abs(length - limb.length),
          );
        }
        if (alpha === 1) {
          for (const [i, arm] of [1, 5].entries()) {
            cur.root.worldToLocal(cur.rig.limbs[arm].tip.getWorldPosition(end));
            const step = end.distanceTo(previous[i]);
            if (
              actor.stop &&
              lastForm === cur &&
              lastTime === actor.time &&
              lastReaction === actor.reactionAt
            )
              result.maxHoldDrift = Math.max(result.maxHoldDrift, step);
            if (lastForm === cur && step > result.maxWristStep) {
              result.maxWristStep = step;
              result.worstFrame = tick;
            }
            previous[i].copy(end);
          }
          if (!actor.ground && !actor.down && Math.abs(actor.vel.y) > 0.1)
            result.states.add(actor.vel.y > 0 ? "ascent" : "descent");
          if (actor.hot) result.states.add("overheat");
          if (actor.charge >= 60) result.states.add("charged");
          if (actor.awake) result.states.add("awake");
          if (actor.spawnGuard) result.states.add("respawn");
          if (actor.dead) result.states.add("dead");
          if (actor.stop) result.states.add("hitstop");
          result.states.add(
            actor.down
              ? "down"
              : actor.stun
                ? "stun"
                : actor.wake
                  ? "wake"
                  : actor.stop
                    ? "hitstop"
                    : actor.land
                      ? "land"
                      : actor.move?.move_id || actor.mobility,
          );
          const frame = actor.frame;
          onFrame({
            label,
            tick,
            frame,
            actor,
            cur,
            world: w,
            firstAtFrame: frame !== lastFrame,
          });
          lastFrame = frame;
          lastTime = actor.time;
          lastReaction = actor.reactionAt;
          lastForm = cur;
        }
      }
    }
    if (result.maxBoneError > 0.001)
      throw Error(
        id + "/" + label + " changed limb length by " + result.maxBoneError,
      );
    if (result.maxHoldDrift > 0.0001)
      throw Error(id + "/" + label + " moved during hitstop");
    results[label] = { ...result, states: [...result.states] };
  }
  const kit = alt
    ? { ...data.roster[id].moves, ...data.roster[id].mecha }
    : data.roster[id].moves;
  // Start above the arena, both fighters already airborne. Gravity, action
  // frames, hitstop, tracking and cancels then run through the normal match.
  function airborne(a, b) {
    for (const actor of [a, b]) {
      actor.pos.y = 16;
      actor.vel.y = 3.6;
      actor.ground = false;
      actor.flightBlend = 1;
    }
  }
  const beginInAir = (key) => (a, b) => {
    airborne(a, b);
    if (!a.begin(key)) throw Error("Unavailable aerial action " + key);
  };
  for (const m of Object.values(kit).flatMap(base => base.branch ? [base,base.branch] : [base])) {
    const key = m.move_id, name = m.variant || key;
    const begin = a => {
      if (m.input === "side") a.axis.set(1,0,0);
      if (m.input === "back") a.axis.set(0,0,-1);
      if (!a.begin(key) || a.move !== m) throw Error("Unavailable " + id + "/" + name);
    };
    const inAir = (a,b) => { airborne(a,b); begin(a); };
    sequence(
      name,
      begin,
      () => ({}),
      m.startup_ticks + m.active_ticks + m.recovery_ticks + 12,
    );
    sequence(
      "air_" + name,
      inAir,
      () => ({}),
      m.startup_ticks + m.active_ticks + m.recovery_ticks + 12,
    );
    for (const route of contactMove(m) ? ["bd", "step"] : ["bd"]) {
      const label = "air_" + route + "_" + name;
      const cancelAt = m.triggers_mecha_form_toggle
        ? m.startup_ticks - 2
        : m.startup_ticks + 1;
      let canceled = false;
      sequence(
        label,
        inAir,
        (t, a) => {
          if (
            a.move?.move_id === key &&
            a.frame >= cancelAt &&
            !a.stop &&
            !canceled
          ) {
            if (a.ground)
              throw Error(id + "/" + label + " landed before cancel");
            canceled = true;
            return { x: 1, press: [route === "bd" ? "boost" : "step"] };
          }
          return {};
        },
        cancelAt + 50,
      );
      if (!canceled || !results[label].states.includes(route))
        throw Error("Missed " + id + "/" + label);
    }
  }
  if (kit.sub_shot.followup) {
    for (const [label, setup] of [["snipe", () => {}], ["air_snipe", airborne]]) {
      let fired = false;
      sequence(label, setup, (t, a) => {
        if (a.move?.variant === "guardSnipe" && a.frame === a.move.startup_ticks) fired = true;
        return t === 0 || t === 18 ? {press:["sub_shot"]} : {};
      }, 75);
      if (!fired) throw Error("Guard follow-up did not fire on " + label);
    }
  }
  sequence(
    "air_chain",
    beginInAir("melee"),
    (t, a) =>
      a.move &&
      ["melee", "melee_2"].includes(a.move.move_id) &&
      a.frame === a.move.cancel_window_start
        ? { press: ["melee"] }
        : {},
    145,
  );
  for (const [i, [x, z]] of directions.entries()) {
    sequence(
      "travel_" + i,
      () => {},
      (t) => {
        if (t < 35) return { x, z };
        if (t === 43) return { x, z, press: ["step"] };
        if (t >= 70 && t < 90) return { x, z, held: { jump: true } };
        if (t >= 105 && t < 125) return { x, z, held: { boost: true } };
        if (t === 126) return { x, z, press: ["jump"] };
        return {};
      },
      250,
    );
    sequence(
      "impact_" + i,
      (a, b, w) =>
        w.hit(
          b,
          a,
          { ...b.kit.main_shot, down_value: 0 },
          "shot",
          new Vector3(x, 0, z),
        ),
      (t, a, w) => {
        if (t === 55)
          w.hit(
            w.f[1],
            a,
            { ...w.f[1].kit.main_shot, down_value: 100 },
            "shot",
            new Vector3(x, 0, z),
          );
        return {};
      },
      195,
    );
  }
  // The same button that started the chain is tapped again inside each real cancel window.
  sequence(
    "chain",
    (a) => a.begin("melee"),
    (t, a) =>
      a.move &&
      ["melee", "melee_2"].includes(a.move.move_id) &&
      a.frame === a.move.cancel_window_start
        ? { press: ["melee"] }
        : {},
    165,
  );
  sequence(
    "shot_route",
    (a) => a.begin("main_shot"),
    (t, a) =>
      a.move?.move_id === "main_shot" && a.frame === a.move.cancel_window_start
        ? { press: ["sub_shot"] }
        : {},
    165,
  );
  sequence(
    "step_cancel",
    (a) => a.begin("melee"),
    (t, a) =>
      a.move?.move_id === "melee" && a.frame === a.move.cancel_window_start
        ? { x: 1, press: ["step"] }
        : {},
    100,
  );
  sequence(
    "bd_cancel",
    (a) => a.begin("main_shot"),
    (t, a) =>
      a.move?.move_id === "main_shot" && a.frame === a.move.cancel_window_start
        ? { x: 1, held: { boost: true } }
        : {},
    145,
  );
  sequence(
    "charge_awaken",
    (a) => {
      a.aw = a.def.awaken_max;
    },
    (_tick, _actor, world) => ({
      held: { main_shot: world.frame < 74 },
      press: world.frame === 3 ? ["awaken"] : [],
    }),
    170,
  );
  sequence(
    "overheat",
    (a) => {
      a.boost = 26;
    },
    (t) => (t < 60 ? { z: 1, held: { boost: true } } : {}),
    180,
  );
  sequence(
    "ko_respawn",
    (a, b, w) => w.hit(b, a, { ...b.kit.main_shot, damage: 10000 }, "shot"),
    () => ({}),
    210,
  );
  const expected = {
    chain: ["melee", "melee_2", "melee_3"],
    air_chain: ["melee", "melee_2", "melee_3"],
    step_cancel: ["step"],
    bd_cancel: ["bd"],
    travel_0: [
      "step",
      "stepBrake",
      "ascent",
      "descent",
      "bd",
      "coast",
      "inertiaJump",
      "land",
    ],
    impact_0: ["stun", "down", "wake", "hitstop"],
    charge_awaken: ["charged", "awake", "charge_shot"],
    ko_respawn: ["dead", "respawn"],
    overheat: ["overheat", "land"],
    shot_route: ["sub_shot"],
  };
  for (const [label, states] of Object.entries(expected))
    for (const state of states)
      if (!results[label].states.includes(state))
        throw Error(id + "/" + label + " missed " + state);
  return results;
}

// From the running game's developer console:
// const report = await (await import("/scripts/audit-motion.js")).auditCast()
export async function auditCast() {
  const data = prepare(
    await fetch("/assets/game-data.json").then((r) => r.json()),
  );
  const view = new View(document.createElement("canvas"));
  const report = {};
  try {
    for (const id of Object.keys(data.roster)) {
      await view.load(data, [id, "dual_k"], "polar_dock");
      for (const alt of id === "mecha_s" ? [false, true] : [false]) {
        const base = view.models[0];
        report[(alt ? base.alt : base).rig.id] = auditForm(data, base, id, alt);
      }
    }
    return report;
  } finally {
    view.reset();
    view.renderer.dispose();
    view.renderer.forceContextLoss();
  }
}
