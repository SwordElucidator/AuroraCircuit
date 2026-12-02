// Headless audit of the released assets, combat clock and procedural pose solver.
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import * as T from "three";
import { loadRig } from "./character-rsi-rig.mjs";
import { Match, prepare, v, canAimAt } from "../web/combat.js";
import { FighterMotion } from "../web/fighter-motion.js";
import { poseFighter } from "../web/choreography.js";
import { placeGear } from "../web/held-gear.js";
import { alignCannons } from "../web/rose-mecha.js";
import { buildRibbon } from "../web/weapon-ribbon.js";
import * as surfaces from "../web/projectile-surface.js";
import { particleFamilies, shotParticles } from "../web/shot-particles.js";
import { beamDyes } from "../web/projectile-beam.js";
import { installEmissiveGlow } from "../web/emissive-glow.js";
import { impactThemes } from "../web/hit-impact.js";
import { View } from "../web/view.js";
import { weaponArt, payloadShape } from "../web/weapon-art.js";

const forms = [
  "caster_a",
  "dual_k",
  "polearm_z",
  "mecha_s_human",
  "mecha_s_mecha",
  "knight_x",
  "pyro_f",
  "chloe",
  "eleanor",
  "melody",
  "rin",
  "suzune",
  "yura",
  "noel",
  "sylvie",
];
const rosterId = (form) => (form.startsWith("mecha_s_") ? "mecha_s" : form);
const read = (path, encoding) => readFileSync(new URL("../" + path, import.meta.url), encoding);
const data = prepare(JSON.parse(read("assets/game-data.json", "utf8")));
const directions = ["front", "left", "right", "back"];
const focus = [
  "LeftShoulder",
  "RightShoulder",
  "neck",
  "Spine02",
  "LeftToeBase",
  "RightToeBase",
  "LeftBinder",
  "RightBinder",
];
const stage = { radius: 100, P1Spawn: [0, 0, 0], EnemySpawn: [0, 0, 8] };
const rad = 180 / Math.PI,
  epsilon = 1e-5; // radians, after quaternion normalization
const angle = (a, b) =>
  2 * Math.acos(Math.min(1, Math.abs(a.dot(b)) / Math.sqrt(a.lengthSq() * b.lengthSq())));
const uniq = (items) => [...new Set(items)];
const sorted = (items) => [...items].sort((a, b) => a - b);
const percentile = (values, p) => {
  assert(values.length);
  return values[Math.ceil(values.length * p) - 1];
};
const quantiles = (values) => {
  const s = sorted(values);
  return { median: percentile(s, 0.5), p95: percentile(s, 0.95), samples: s.length };
};
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
function duel(form) {
  const world = new Match(data, [rosterId(form), "dual_k"], stage);
  if (form === "mecha_s_mecha") world.f[0].transform(true);
  return world;
}

function moveBook(a) {
  const entries = [],
    seen = new Set();
  function visit(m, key, kind) {
    if (!m || seen.has(m)) return;
    seen.add(m);
    entries.push({ m, key, kind });
    visit(m.branch, key + "/branch", "branches");
    for (const branch of m.extraBranches ?? []) visit(branch, key + "/" + branch.variant, "branches");
    visit(m.followup, key + "/followup", "followups");
    visit(m.onHitRush, key + "/rush", "onHitRush");
    visit(m.nextMelee, key + "/next", "routeFollowups");
    visit(m.nextStage, key + "/stage", kind === "ultimateStages" ? "ultimateStages" : "skillStages");
    for (const [dir, branch] of Object.entries(m.branches || {}))
      visit(branch, "melee/" + dir, dir === "finish" ? "directionalFinisher" : "directionalOpeners");
  }
  for (const [key, m] of Object.entries(a.kit)) visit(m, key, "baseMoves");
  visit(a.ultimate, "ultimate", "ultimateStages");
  return entries;
}

// Inspect module-private registries without patching game modules on disk.
// These are local source modules; resolve their imports against their original file.
async function registry(file, names) {
  const url = new URL("../web/" + file, import.meta.url);
  const src = readFileSync(url, "utf8").replace(
    /(\bfrom\s+)["']([^"']+)["']/g,
    (_, from, id) =>
      from + JSON.stringify(id.startsWith(".") ? new URL(id, url).href : import.meta.resolve(id)),
  );
  return import(
    "data:text/javascript;base64," +
      Buffer.from(src + "\nexport {" + names.join(",") + "};").toString("base64")
  );
}
const { accents } = await registry("skill-choreography.js", ["accents"]);
const source = (name) => read("web/" + name + ".js", "utf8");
const weaponArtSource = source("weapon-art"),
  skillFxSource = source("skill-fx");
const literals = (src) => uniq([...src.matchAll(/"([A-Za-z_][\w]*)"/g)].map((m) => m[1]));
const hasLiteral = (src, key) => key && literals(src).includes(key);

async function inventory() {
  const {styles}=await import("../web/bolt-shape.js");
  const { art, energyEdge, projectileModel } = await registry("projectile-models.js", [
    "art",
    "energyEdge",
  ]);

  const tint = new T.Color(0xffffff),
    byBuilder = new Map(),
    rows = {};
  const overrides = {
    singleBuster: {variant:"butterflyBuster",projectile_visual_style:"butterfly_pulse"},
    moon: { arc_visual: true },
    nightMoon: { arc_visual:true, spiritSword:true },
    satellite: { variant: "satellitePulse" },
    overhead: { variant: "overheadPulse" },
    pulse: {},
  };
  for (const [kind, [build, palette]] of Object.entries(art)) {
    const alias = Object.keys(styles).find((k) => styles[k] === kind);
    assert(alias || kind in overrides, "Unmapped projectile " + kind);
    const group = new T.Group(),
      shot = { type: "bolt", pos: v(), radius: .4, m: { projectile_range_m: 45, projectile_visual_style: alias, ...overrides[kind] } };
    projectileModel(group, shot, tint);
    if (build) {
      if (!byBuilder.has(build)) byBuilder.set(build, []);
      byBuilder.get(build).push(kind);
    }
    const body = group.children.filter((child) => child !== group.userData.particles);
    rows[kind] = {
      style: alias || null,
      builder: build ? build.name || build.toString() : null,
      hasBody: body.length > 0,
      bodyMaterials: body.map((b) => b.material?.type || b.type),
      particleFamilyIndex: palette[5],
    };
  }
  const particles = shotParticles({ pos: v() }, tint, art.pulse[1]).material;
  const colorUniforms = Object.keys(particles.uniforms).filter((k) => particles.uniforms[k].value?.isColor);
  const burstLayers={}, ringEvents=[];
  for (const type of ["wave","warp","form","awaken","ultimate","inertiaJump","land","respawn","counter","active"]) {
    const mock={scene:new T.Group(),fx:[],models:[]};
    View.prototype.events.call(mock,[{type,pos:v(),a:{slot:0},move:{directional_dash:true}}]);
    const root=mock.fx[0]?.mesh;
    assert(root, "Missing event burst: "+type);
    burstLayers[type]=root.children.map(child=>child.name);
    if (root.geometry?.type==="TorusGeometry") ringEvents.push(type);
  }
  const nullBuilders = Object.keys(rows).filter((k) => rows[k].builder === null);
  const impact = source("hit-impact"),
    glow = source("emissive-glow");
  const moveStyles = new Map();
  for (const form of forms)
    for (const { m } of moveBook(duel(form).f[0]))
      if (m.projectile_visual_style) moveStyles.set(m.projectile_visual_style, m);
  const declared = [...moveStyles.keys()];
  // A dedicated renderer may still provide its own dust mesh (e.g. thunder).
  // Identify the stock shader itself, rather than the presence of any particles.
  const bypass = declared.filter((k) => {
    const obj = weaponArt({ type: "bolt", m: moveStyles.get(k), pos: v(), index: 0 });
    return obj.userData.particles?.material.vertexShader !== particles.vertexShader;
  });
  const legacyView={renderer:{capabilities:{isWebGL2:false}},scene:new T.Scene(),models:[]};
  const releaseGlow=installEmissiveGlow(legacyView);
  const legacyAwakeningMotes=!!legacyView.scene.getObjectByName("AwakeningMotes");
  releaseGlow?.();
  const finishes = Object.keys(surfaces).filter((k) => typeof surfaces[k] === "number");
  const present = Object.keys(beamDyes),
    missing = Object.keys(data.roster).filter((id) => !(id in beamDyes));
  return {
    artStyleCount: Object.keys(rows).length,
    totalVisualStyleCount: Object.keys(rows).length + bypass.filter((k) => !(k in styles)).length,
    styleAliasCount: Object.keys(styles).length,
    styles,
    art: rows,
    declaredMoveStyles: declared,
    distinctNamedVisualStyles: uniq([...Object.keys(styles), ...declared]).length,
    nullBuilders,
    particleOnly: nullBuilders.filter((k) => !rows[k].hasBody),
    iceCrystalFallback: nullBuilders.filter((k) => rows[k].hasBody),
    sharedCachedGeometry: Object.fromEntries(
      [...byBuilder].filter(([, ks]) => ks.length > 1).map(([fn, ks]) => [fn.name, ks]),
    ),
    sharedModelingFunctions: Object.fromEntries(
      ["ordnance", "crescentGeometry"].map((fn) => [
        fn,
        Object.keys(art).filter((k) => art[k][0]?.toString().includes(fn + "(")),
      ]),
    ),
    bypassShotParticles: bypass,
    surfaceFinishes: finishes,
    surfaceFinishCount: finishes.length,
    energyEdge: energyEdge(tint).type,
    bodyMaterial: surfaces.bodyMaterial(tint).type,
    particleFamilies,
    particleFamilyCount: Object.keys(particleFamilies).length,
    particleColorUniforms: colorUniforms,
    dualColorGradient: colorUniforms.length >= 2,
    beamDyes: { present, missing, coverage: present.length + "/" + Object.keys(data.roster).length },
    ribbonMaterial: buildRibbon(new T.Group(), "dual_k", 0).mesh.material.type,
    impact: {
      elementThemeCount: Object.keys(impactThemes).length,
      elementThemes: Object.keys(impactThemes),
      sourceColor: impact.includes("tint.fromArray(e.color)"),
      moveExceptions: literals(impact).filter((k) => ["twinRush", "meteorKick"].includes(k)),
      swordPass: impact.includes("travel?.swordPass"),
    },
    genericRingEvents: ringEvents,
    genericRingEventCount: ringEvents.length,
    genericRingGeometry: ringEvents.length ? "TorusGeometry" : null,
    burstLayers,
    emissiveGlow: {
      webgl2Only: !legacyAwakeningMotes,
      legacyAwakeningMotes,
      weaponTypes: uniq([...glow.matchAll(/s\.type==="(\w+)"/g)].map((m) => m[1])),
      sources: [
        "lamps",
        "tracerBatch",
        "glowAwake",
        "ribbon",
        "plumes",
        "binders",
        "muzzles",
        "districtSky",
      ].filter((k) => glow.includes(k)),
    },
  };
}

function kitReport(form, entries, weaponTypes) {
  const matches = (test) => entries.filter(({ m }) => test(m)).map((e) => e.key);
  const categories = [
    "baseMoves",
    "branches",
    "followups",
    "onHitRush",
    "directionalOpeners",
    "directionalFinisher",
    "routeFollowups",
    "skillStages",
    "ultimateStages",
  ];
  const counts = Object.fromEntries(categories.map((k) => [k, entries.filter((e) => e.kind === k).length]));
  // The prepare step clones a route beat for each predecessor. Group identical
  // playback/gameplay payloads separately from their distinct graph positions.
  const routing = new Set([
    "branch",
    "extraBranches",
    "branches",
    "nextMelee",
    "nextStage",
    "followup",
    "onHitRush",
    "chainStep",
    "chainLength",
  ]);
  const payloads = new Map();
  for (const { key, m } of entries) {
    const signature = JSON.stringify(m, (k, v) => {
      if (routing.has(k)) return undefined;
      return v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((field) => [field, v[field]]),
          )
        : v;
    });
    if (!payloads.has(signature)) payloads.set(signature, []);
    payloads.get(signature).push(key);
  }
  const predicates = {
    counter: (m) => m.counter_stun_ticks,
    armor: (m) => m.super_armor_end_tick,
    invincible: (m) => m.invincible_end_tick,
    shield: (m) => m.shield_radius_m || m.variant === "courtWard",
    cloak: (m) => m.cloak_ticks,
    blink: (m) => m.teleport_strike,
    weave: (m) => m.travel?.weave,
  };
  const effects = {
    freeze: (m) => m.applies_freeze,
    stun: (m) => m.applies_stun_ticks || m.counter_stun_ticks || m.entry_stun_ticks,
    lifesteal: (m) => m.lifesteal_pct,
    distract: (m) => m.distracted_ticks,
    dispirited: (m) => m.dispirited_ticks,
    lockBreak: (m) => m.applies_lock_break || m.cloak_ticks,
    gravityPull: (m) => m.variant === "blackSun",
    burn: (m) => m.burn_ticks,
    dot: (m) => m.dot_damage,
  };
  const selectors = entries.map(({ m }) => m.variant || m.move_id);
  const usedAccents = entries.map(({m}) => m.wardPulse ? "wardPulse" :
    accents[form]?.[m.meleeBranch] ? m.meleeBranch : m.variant && accents[form]?.[m.variant] ? m.variant : m.move_id);
  const authored = Object.keys(accents[form] || {}),
    reachable = authored.filter((k) => usedAccents.includes(k));
  const styles = uniq(entries.map((e) => e.m.projectile_visual_style).filter(Boolean));
  const hooks = (src) => uniq([...selectors, ...styles].filter((k) => hasLiteral(src, k)));
  const weaponArtHooks = uniq([
    ...hooks(weaponArtSource).filter(
      (k) =>
        !["melee_3", "special_melee", "main_shot", "charge_shot", "sub_shot", "special_shot"].includes(k),
    ),
    ...[...weaponTypes].filter((k) => hasLiteral(weaponArtSource, k) && !["beam", "bolt"].includes(k)),
    ...(weaponTypes.has("horizon") || weaponTypes.has("limb") ? ["chloeArmament (View)"] : []),
  ]);
  const skillFxHooks = hooks(skillFxSource).filter(
    (k) =>
      !["melee", "melee_3", "main_shot", "special_melee", "charge_shot", "sub_shot", "special_shot"].includes(
        k,
      ),
  );
  if (hasLiteral(skillFxSource, form)) skillFxHooks.push(form);
  const statusHooks = [];
  for (const key of [
    "counter_stun_ticks",
    "lifesteal_pct",
    "applies_freeze",
    "applies_stun_ticks",
    "places_trap",
    "funnel_count",
    "triggers_mecha_form_toggle",
    "distracted_ticks",
    "dispirited_ticks",
  ])
    if (entries.some((e) => e.m[key])) statusHooks.push(key);
  const silhouettes = Object.fromEntries(
    entries
      .filter(({ m }) => m.arc_visual || m.projectile_visual_style)
      .map(({ m }) => [m.arc_visual ? "arc_visual" : m.projectile_visual_style, payloadShape(m)]),
  );
  return {
    ...counts,
    totalDefinitions: entries.length,
    distinctDefinitionCount: payloads.size,
    identicalPayloads: [...payloads.values()].filter((keys) => keys.length > 1),
    cancelRoutes: sum(entries.map((e) => e.m.cancel_routes?.length || 0)),
    baseCancelRoutes: sum(
      entries.filter((e) => e.kind === "baseMoves").map((e) => e.m.cancel_routes?.length || 0),
    ),
    flags: Object.fromEntries(Object.entries(predicates).map(([k, test]) => [k, matches(test).length > 0])),
    statusEffects: Object.keys(effects).filter((k) => matches(effects[k]).length),
    accents: { count: authored.length, authored, reachableCount: reachable.length, reachable },
    weaponArt: { hooks: weaponArtHooks, payloadShapeSelectors: silhouettes },
    projectileVisualStyles: styles,
    observedWeaponTypes: [...weaponTypes],
    skillFx: { bespokeHooks: skillFxHooks, statusAndResourceHooks: statusHooks },
    moves: entries.map(({ m, key, kind }) => ({
      key,
      kind,
      slot: m.move_id,
      name: m.name,
      variant: m.variant ?? null,
      meleeBranch: m.meleeBranch ?? null,
      cancelRoutes: m.cancel_routes ?? [],
      meleeFollowup: m.melee_followup ?? null,
    })),
  };
}

function pose(cur, a, beams = []) {
  cur.root.position.copy(a.pos);
  cur.root.rotation.y = Math.atan2(a.face.x, a.face.z);
  return poseFighter(cur, a, beams);
}
function equip(cur, a, beams, prone) {
  alignCannons(cur.muzzles, beams, a);
  placeGear(cur, a, prone);
}
const moveBeams = (w, a) =>
  a.move?.is_beam
    ? w.weapons.filter((s) => s.type === "beam" && s.a === a && s.m.variant !== "flankBeams")
    : [];
function airborne(a, b) {
  for (const f of [a, b]) {
    f.pos.y = 38;
    f.vel.y = 3.6;
    f.ground = false;
    f.flightBlend = 1;
  }
}

// Joint-angle distances avoid sign ambiguity in the quaternion double cover.
// Normalize launch direction, target and action phases for every pair, including interrupted moves.
function distinctness(form, cur, entries) {
  const bones = [
    "Hips",
    "Spine",
    "Spine01",
    "Head",
    ...["Left", "Right"].flatMap((s) => ["Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot"].map((n) => s + n)),
  ].map((n) => cur.model.getObjectByName(n));
  const result = {};
  for (const env of ["ground", "air"]) {
    const paths = [];
    for (const { m, key, kind } of entries.filter((e) =>
      ["baseMoves", "directionalOpeners"].includes(e.kind) || (form==="caster_a" && e.kind==="branches"),
    )) {
      const [a, b] = duel(form).f;
      if (env === "air") airborne(a, b);
      a.startMove(m, a.axis, b);
      const rotations = [];
      for (const frame of [0.4 * m.startup_ticks, m.startup_ticks, m.startup_ticks + 0.65 * m.active_ticks]) {
        a.frame = a.time = frame;
        equip(cur, a, [], pose(cur, a));
        rotations.push(...bones.map((b) => b.quaternion.clone()));
      }
      paths.push({ key, kind, rotations });
    }
    const pairs = [], branchPairs=[];
    for (const [i, p] of paths.entries())
      for (const q of paths.slice(i + 1)) {
        const distance =
          (sum(p.rotations.map((r, i) => angle(r, q.rotations[i]))) / p.rotations.length) * rad;
        const list = p.kind==="branches" || q.kind==="branches" ? branchPairs : pairs;
        list.push({ moves: [p.key, q.key], distance });
      }
    pairs.sort((a, b) => a.distance - b.distance);
    assert.equal(pairs.length, 66);
    result[env] = {
      poses: paths.filter(p=>p.kind!=="branches").length,
      pairs: pairs.length,
      min: pairs[0].distance,
      median: (pairs[32].distance + pairs[33].distance) / 2,
      closest: pairs[0].moves,
    };
    if (form==="suzune")
      result[env].chordStageSeparationDeg=pairs.find(p=>p.moves.includes("charge_shot") && p.moves.includes("special_shot")).distance;
    if (form==="caster_a") {
      const perSlot={};
      for (const {key,kind} of paths)
        if (kind==="baseMoves") perSlot[key]=quantiles(pairs.filter(p=>p.moves.includes(key)).map(p=>p.distance)).median;
      result[env].baseSlotMedians=perSlot;
      result[env].branchComparisons=branchPairs.length;
      result[env].closestBranchPair=branchPairs.sort((p,q)=>p.distance-q.distance)[0];
    }
  }
  return result;
}

async function audit(form) {
  const cur = await loadRig(form),
    entries = moveBook(duel(form).f[0]),
    weaponTypes = new Set();
  const bindMap = new Map(cur.bones.map((b) => [b.name, b]));
  const spine = ["Spine", "Spine01", "Spine02"]
    .filter((n) => bindMap.has(n))
    .map((n) => {
      const b = bindMap.get(n),
        basis = b.joint.getWorldQuaternion(new T.Quaternion()).normalize();
      return {
        b,
        basis,
        inverse: basis.clone().invert(),
        delta: new T.Quaternion(),
        bindInverse: b.bind.clone().invert(),
      };
    });
  const headfront = cur.model.getObjectByName("headfront"),
    head = cur.rig.head;
  const scenarioStats = {},
    states = new Set(),
    gaze = [],
    frontalGaze = [],
    activeNonRollGaze = [],
    jerk = [],
    slip = [];
  const metrics = {
    samples: 0,
    maxBoneError: 0,
    maxHoldDrift: 0,
    holdComparisons: 0,
    maxWristStep: 0,
    spineScurveRangeDeg: 0,
  };
  const identity = new T.Quaternion(),
    temp = v(),
    other = v();
  function sequence(label, ticks, setup = () => {}, input = () => ({})) {
    const world = duel(form),
      [a, b] = world.f;
    setup(a, b, world);
    const motion = new FighterMotion(a),
      row = { ticks, samples: 0, activeMoves: new Set(), states: new Set() };
    let previous = null,
      velocity = null,
      lastFeet = null;
    const moveKeys = new Map(entries.map((e) => [e.m, e.key]));
    const sampledMoves = new Set(),
      activePhaseMoves = new Set(),
      events = new Set();
    for (let tick = 0; tick < ticks; tick++) {
      motion.capture(a, moveBeams(world, a));
      world.tick([input(tick, a, b, world), {}]);
      for (const event of world.events) if (event.a === a) events.add(event.type);
      for (const s of world.weapons) if (s.a === a) weaponTypes.add(s.type);
      const warp = world.events.some((e) => e.a === a && e.type === "warp");
      if (!!a.form !== (form === "mecha_s_mecha")) {
        previous = velocity = lastFeet = null;
        continue;
      }
      for (const alpha of [0.5, 1]) {
        const actor = motion.sample(a, alpha, warp),
          beams = moveBeams(world, a);
        cur.swordArm = world.weapons.find((s) => s.a === a && s.swordDir);
        cur.horizon = world.weapons.find((s) => s.a === a && s.type === "horizon");
        const prone = pose(cur, actor, beams);
        row.samples++;
        metrics.samples++;
        for (const limb of cur.rig.limbs) {
          const length = limb.bone.getWorldPosition(temp).distanceTo(limb.tip.getWorldPosition(other));
          metrics.maxBoneError = Math.max(metrics.maxBoneError, Math.abs(length - limb.length));
        }
        const combat = !!actor.move;
        if (combat) {
          const key = moveKeys.get(actor.move) ?? actor.move.variant ?? actor.move.move_id;
          sampledMoves.add(key);
          if (
            actor.frame >= actor.move.startup_ticks &&
            actor.frame < actor.move.startup_ticks + actor.move.active_ticks
          )
            activePhaseMoves.add(key);
        }
        for (const b of cur.bones) {
          const distance = angle(b.bind, b.joint.quaternion);
          b.max = Math.max(b.max, distance);
          if (combat) b.combatMax = Math.max(b.combatMax, distance);
        }
        for (const s of spine)
          s.delta.copy(s.basis).multiply(s.bindInverse).multiply(s.b.joint.quaternion).multiply(s.inverse);
        for (let i = 0; i < spine.length; i++)
          for (let j = i + 1; j < spine.length; j++)
            metrics.spineScurveRangeDeg = Math.max(
              metrics.spineScurveRangeDeg,
              angle(spine[i].delta, spine[j].delta) * rad,
            );
        equip(cur, actor, beams, prone);
        if (alpha !== 1) continue;
        const m = actor.move;
        if (m)
          row.activeMoves.add(
            m.ultimateName ? "ultimate/" + (m.variant || m.move_id) : m.variant || m.name || m.move_id,
          );
        const state = actor.down ? "knockdown" : actor.stun ? "hitstun" : actor.mobility;
        for (const s of [state, ...(actor.stop ? ["hitstop"] : []), ...(actor.ground ? [] : ["air"])]) {
          row.states.add(s);
          states.add(s);
        }
        const hands = [1, 5].map((i) => cur.root.worldToLocal(cur.rig.limbs[i].tip.getWorldPosition(v())));
        if (previous && !warp) {
          const delta = hands.map((p, i) => p.clone().sub(previous.hands[i]));
          const step = Math.max(...delta.map((p) => p.length()));
          metrics.maxWristStep = Math.max(metrics.maxWristStep, step);
          if (velocity) jerk.push(...delta.map((p, i) => p.distanceTo(velocity[i])));
          velocity = delta;
          if (
            actor.stop &&
            previous.time === actor.time &&
            previous.reaction === actor.reactionAt &&
            previous.move === m &&
            previous.frame === actor.frame
          ) {
            metrics.holdComparisons++;
            metrics.maxHoldDrift = Math.max(metrics.maxHoldDrift, step);
          }
        } else velocity = null;
        previous = { hands, time: actor.time, reaction: actor.reactionAt, move: m, frame: actor.frame };
        const active = m && actor.frame >= m.startup_ticks && actor.frame < m.startup_ticks + m.active_ticks;
        if (!actor.stop && (active || label === "strafe") && canAimAt(actor, b, m || a.kit.main_shot)) {
          const at = head.getWorldPosition(v()),
            target = b.pos
              .clone()
              .add(v(0, 1, 0))
              .sub(at);
          const ray = headfront
            ? headfront.getWorldPosition(v()).sub(at)
            : v(0, 0, 1).applyQuaternion(head.getWorldQuaternion(identity));
          if (ray.lengthSq() > 1e-10 && target.lengthSq() > 1e-10) {
            const error = ray.angleTo(target) * rad;
            gaze.push(error);
            if ((form === "yura" || form === "pyro_f") && !m?.travel?.roll && target.length() >= 2) {
              // Use the rib cage before the neck turns to identify targets
              // within Frostblade's anatomical field of view.
              const frame = cur.rig.collarRestInverse
                ? cur.rig.neck.parent.getWorldQuaternion(identity).multiply(cur.rig.collarRestInverse)
                : head.parent.getWorldQuaternion(identity).multiply(cur.rig.headBind);
              const local = temp.copy(target).applyQuaternion(frame.invert());
              const yaw = Math.atan2(local.x, local.z), pitch = Math.atan2(local.y, Math.hypot(local.x, local.z));
              if (Math.abs(yaw) <= Math.PI / 4 && Math.abs(pitch) <= Math.PI / 6) frontalGaze.push(error);
            }
            if (form === "pyro_f" && active && !m.travel?.roll) activeNonRollGaze.push(error);
          }
        }
        if (label === "run" && actor.ground && tick >= 20) {
          const feet = cur.rig.feet.map((joint, side) => ({
            p: joint.getWorldPosition(v()),
            phase: (actor.gaitCycle + side * 0.5) % 1,
          }));
          const travel = lastFeet?.root.distanceTo(actor.pos);
          if (travel > 1e-6)
            for (const [i, foot] of feet.entries()) {
              const planted = (f) => f.phase > 0.025 && f.phase < 0.12;
              if (planted(foot) && planted(lastFeet.feet[i]))
                slip.push(foot.p.distanceTo(lastFeet.feet[i].p) / travel);
            }
          lastFeet = { feet, root: actor.pos.clone() };
        }
      }
    }
    assert(row.samples > 0, form + " missing " + label);
    scenarioStats[label] = {
      ...row,
      activeMoves: [...row.activeMoves],
      sampledDefinitions: [...sampledMoves],
      activePhaseDefinitions: [...activePhaseMoves],
      states: [...row.states],
      events: [...events],
    };
  }
  sequence("idle", 30);
  sequence("walk", 70, undefined, () => ({ z: 0.35 }));
  sequence("run", 160, undefined, () => ({ z: 1 }));
  sequence("strafe", 100, undefined, (t) => ({ x: t < 50 ? 1 : -1 }));
  sequence("flight", 105, airborne, (t) => ({ x: 0.4, held: { jump: t < 25 } }));
  sequence("boostDash", 60, undefined, (t) => ({ z: 1, held: { boost: t < 24 } }));
  sequence("step", 40, undefined, (t) => ({ x: 1, press: t === 0 ? ["step"] : [] }));
  sequence(
    "reaction",
    150,
    (a, b, w) => w.hit(b, a, { ...b.kit.main_shot, down_value: 0 }, "shot", v(1, 0, 0)),
    (t, a, b, w) => {
      if (t === 55) w.hit(b, a, { ...b.kit.main_shot, down_value: 100 }, "shot", v(0, 0, 1));
      return {};
    },
  );
  for (const e of entries) {
    const { key, kind, m } = e;
    for (const env of ["ground", "air"]) {
      const ticks = m.startup_ticks + m.active_ticks + m.recovery_ticks + 14;
      sequence(env + "/" + key, ticks, (a, b) => {
        if (env === "air") airborne(a, b);
        if (kind === "ultimateStages") a.awaken();
        // Isolate every prepared definition, even conditional stages that a whiff would skip.
        if (key === "ultimate") assert(a.begin("ultimate"));
        else if (kind === "onHitRush") {
          b.pos.copy(a.pos).add(v(0, 0, 1.25));
          b.stun = 18;
          a.startMove(m, a.axis, b, true);
          a.frame = m.startup_ticks;
        } else if (kind === "baseMoves") assert(a.begin(key));
        else a.startMove(m, a.axis, b, true);
        assert.equal(a.move, m, key);
      });
    }
  }
  // Also sample real transitions: held directional chains, a follow-up on the
  // second button edge, cancels with outgoing poses, and the cast's awakening.
  for (const opener of [
    "melee",
    ...entries.filter((e) => e.kind === "baseMoves" && e.m.melee_followup).map((e) => e.key),
  ]) {
    const label = "neutralChain/" + opener;
    sequence(
      label,
      190,
      (a) => assert(a.begin(opener)),
      (_tick, a) => {
        const m = a.move;
        if (!m || m.move_id === "melee_3") return {};
        const link = m.melee_followup
          ? a.canLinkMelee() || (m.melee_followup === "hit" && a.confirmedMelee())
          : a.frame === m.cancel_window_start;
        return link ? { press: ["melee"] } : {};
      },
    );
    for (const key of ["melee", "melee_2", "melee_3"])
      assert(scenarioStats[label].sampledDefinitions.includes(key), form + "/" + label + " missed " + key);
  }
  for (const [i, dir] of directions.entries()) {
    const [x, z] = [
      [0, 1],
      [1, 0],
      [-1, 0],
      [0, -1],
    ][i];
    sequence(
      "chain/" + dir,
      260,
      (a, b) => {
        b.pos.z = 2.1;
      },
      (t) => ({ x: t === 0 ? x : 0, z: t === 0 ? z : 0, held: { melee: true } }),
    );
  }
  sequence(
    "cancel/step",
    85,
    (a) => a.begin("melee"),
    (t, a) => (a.move && a.frame === a.move.cancel_window_start ? { x: 1, press: ["step"] } : {}),
  );
  sequence(
    "cancel/bd",
    85,
    (a) => a.begin("main_shot"),
    (t, a) => (a.move && a.frame === a.move.cancel_window_start ? { x: 1, press: ["boost"] } : {}),
  );
  if (entries.some((e) => e.kind === "followups"))
    sequence("guardFollowup", 80, undefined, (t) => ({ press: t === 0 || t === 18 ? ["sub_shot"] : [] }));
  sequence(
    "awakening",
    230,
    (a, b) => {
      a.aw = a.def.awaken_max;
      b.pos.z = 2.4;
    },
    (t) => ({ press: t === 0 || t === 4 ? ["awaken"] : [] }),
  );

  for (const state of ["hitstop", "hitstun", "knockdown", "step", "bd", "air"])
    assert(states.has(state), form + " missing " + state);
  assert(metrics.holdComparisons > 0);
  assert(metrics.maxBoneError <= 0.001, form + " bone error " + metrics.maxBoneError);
  assert(metrics.maxHoldDrift <= 0.0001, form + " hold drift " + metrics.maxHoldDrift);
  for (const { key } of entries)
    for (const env of ["ground", "air"])
      assert(
        scenarioStats[env + "/" + key].sampledDefinitions.includes(key),
        form + " did not pose " + env + "/" + key,
      );
  assert(cur.bones.every((b) => Number.isFinite(b.max)));
  const nameList = (pred) => cur.bones.filter(pred).map((b) => b.name);
  const inspected = Object.fromEntries(
    focus.map((k) => {
      const b = bindMap.get(k);
      return [
        k,
        {
          present: !!cur.model.getObjectByName(k),
          skinJoint: !!b,
          driven: !!b && b.max > epsilon,
          combatDriven: !!b && b.combatMax > epsilon,
          maxDeg: (b?.max || 0) * rad,
          combatMaxDeg: (b?.combatMax || 0) * rad,
        },
      ];
    }),
  );
  const wrist = quantiles(jerk),
    gazeStats = quantiles(gaze),
    foot = quantiles(slip);
  const skeleton = {
    file: cur.file,
    modelScale: cur.scale,
    jointCount: cur.bones.length,
    jointNames: nameList(() => true),
    hasAnimations: !!cur.clips.length,
    animations: { count: cur.clips.length, names: cur.clips },
    drivenJoints: nameList((b) => b.max > epsilon),
    undrivenJoints: nameList((b) => b.max <= epsilon),
    combatDrivenJoints: nameList((b) => b.combatMax > epsilon),
    combatUndrivenJoints: nameList((b) => b.combatMax <= epsilon),
    maxAngleFromBindDeg: Object.fromEntries(cur.bones.map((b) => [b.name, b.max * rad])),
    inspected,
  };
  return {
    skeleton,
    motion: {
      ...metrics,
      p95WristJerk: wrist.p95,
      maxWristJerk: sorted(jerk).at(-1),
      wristJerkSamples: jerk.length,
      clavicleRangeDeg: Math.max(inspected.LeftShoulder.maxDeg, inspected.RightShoulder.maxDeg),
      headGazeErrorDeg: gazeStats,
      ...(frontalGaze.length && { frontalGazeErrorDeg: quantiles(frontalGaze) }),
      ...(activeNonRollGaze.length && { activeNonRollGazeDeg: quantiles(activeNonRollGaze) }),
      gazeSource: headfront ? "Head to headfront" : "Head local +Z",
      footSlipRatio: foot.median,
      footSlipSamples: slip.length,
      poseDistinctness: distinctness(form, cur, entries),
      states: [...states],
      scenarios: scenarioStats,
    },
    kit: kitReport(form, entries, weaponTypes),
  };
}

const { values: options } = parseArgs({ options: { out: { type: "string" }, fighter: { type: "string" } } });
const selected = forms.filter(
  (f) => !options.fighter || f === options.fighter || rosterId(f) === options.fighter,
);
assert(selected.length, "Unknown fighter " + options.fighter);
options.out ??= "media/character-rsi-" + (options.fighter || "baseline") + ".json";
const report = {
  protocol: {
    tickHz: 60,
    subframes: [0.5, 1],
    drivenEpsilonRad: epsilon,
    maxBoneErrorLimitM: 0.001,
    maxHoldDriftLimitM: 0.0001,
    samples: "Both pose subframes on the selected form. Switch-away frames excluded.",
    skeleton:
      "Local quaternion distance from the released bind pose, including clips used by rigFor. combatDriven restricts to frames with an attack.",
    wrist:
      "First and second position differences in root-local metres per tick and metres per tick squared. Whole ticks only. No difference crosses a warp, form switch or sequence boundary.",
    spine:
      "Maximum same-frame pairwise angle between bind-relative spine joint rotations, expressed in a common bind-world basis.",
    gaze: "Whole non-hitstop ticks in active attacks or locked strafe replay with canAimAt. Aim point is the opponent's weapon targeting point (root + 1 m).",
    frontalGaze: "Yura and Yukishiro's non-rolling samples with the target at least 2 m from the head and within 45 degrees yaw and 30 degrees pitch of the shoulders.",
    slip: "3D world support-foot displacement / root displacement, steady grounded run. Both consecutive ticks in the .025–.12 planted phase from the presentation tests.",
    distinctness:
      "Mean local joint angular separation in degrees over 16 shared joints at 40% startup, active entry and 65% active. All 66 pairs per environment.",
    counting:
      "totalDefinitions counts prepared move objects. distinctDefinitionCount deduplicates equal move fields, excluding graph links and chain position/length. Route followups and non-ultimate skill stages are separate. cancelRoutes sums array lengths; baseCancelRoutes covers only base slots.",
    scenarios:
      "Each prepared move has isolated ground/air starts. Chain, awakening and cancel scenarios exercise normal transitions. activeMoves lists moves observed on any action frame.",
    percentiles: "Nearest rank except the even-sized median for pose pairs.",
  },
  forms: {},
  vfx: await inventory(),
};
for (const form of selected) report.forms[form] = await audit(form);
const rows = Object.entries(report.forms).map(([form, { skeleton: s, motion: m, kit: k }]) => ({
  form,
  joints: s.jointCount,
  unused: s.undrivenJoints.length,
  samples: m.samples,
  boneM: m.maxBoneError.toExponential(2),
  holdM: m.maxHoldDrift.toExponential(2),
  gazeP95: m.headGazeErrorDeg.p95.toFixed(1),
  moves: k.totalDefinitions,
  accents: k.accents.count,
}));
mkdirSync(dirname(options.out), { recursive: true });
writeFileSync(
  options.out,
  JSON.stringify(
    report,
    (_, n) => {
      if (typeof n === "number") assert(Number.isFinite(n));
      return n;
    },
    2,
  ) + "\n",
);
console.table(rows);
console.log(
  report.vfx.artStyleCount +
    " projectile art styles, " +
    report.vfx.particleOnly.length +
    " particle only; " +
    report.vfx.beamDyes.coverage +
    " beam dyes",
);
