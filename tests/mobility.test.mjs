import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PerspectiveCamera } from "three";
import { Match, prepare, v } from "../web/combat.js";
import { Controls, defaults, keyLabel, preferences, save } from "../web/input.js";
import { dispatch, advanceWeapons } from "../web/weapons.js";
import { boostDashCost } from "../web/locomotion.js";
import { arenas } from "../web/arena-layouts.js";

const data = prepare(
  JSON.parse(
    readFileSync(new URL("../assets/game-data.json", import.meta.url)),
  ),
);
const match = (ids = ["dual_k", "caster_a"]) =>
  new Match(data, ids, {
    radius: 58,
    P1Spawn: [-10, 0, 0],
    EnemySpawn: [10, 0, 0],
  });
const advance = (w, n, c = {}) => {
  for (let i = 0; i < n; i++) w.tick([c, {}]);
};
function keyboard(w, camera = new PerspectiveCamera()) {
  const input = new Controls({ binds: defaults });
  const frame = () => {
    w.tick([input.get(0, true, camera), input.get(1, true, camera)]);
    input.endFrame();
  };
  return {
    input,
    frame,
    key: (code, down) => {
      if (down) input.down(code);
      else input.up(code);
      frame();
    },
  };
}
test("a single O switches Lily and the next U kicks, including quick key taps", () => {
  const w=match(["mecha_s","dual_k"]), cam=new PerspectiveCamera();
  cam.lookAt(1,0,0);
  const {input,frame}=keyboard(w,cam), [a]=w.f;
  input.down(defaults[0].sub_shot);
  input.up(defaults[0].sub_shot);
  frame();
  assert.equal(a.move.variant,"roseForm");
  assert.equal(a.axis.length(),0);
  advance(w,40);
  input.down(defaults[0].special_melee);
  input.up(defaults[0].special_melee);
  frame();
  assert.equal(a.move.variant,"meteorKick");
});
test("P1 uses the right-hand cluster for weapons, target switching and direct boost", () => {
  for (const [code, action] of [
    ["KeyJ", "main_shot"], ["KeyI", "melee"], ["KeyU", "special_melee"],
    ["KeyO", "sub_shot"], ["KeyK", "special_shot"],
  ]) {
    const w = match(), {key} = keyboard(w);
    key(code, true);
    key(code, false);
    assert.equal(w.f[0].move?.move_id, action, code);
  }
  const w = new Match(data, ["dual_k","caster_a","dual_k","caster_a"], {
    radius:58, P1Spawn:[-10,0,0], EnemySpawn:[10,0,0],
  }), {key,frame} = keyboard(w), [a, first,, second] = w.f;
  key("KeyQ", true);
  assert.equal(a.opponent, first);
  key("KeyL", true);
  assert.equal(a.opponent, second);
  assert.equal(a.mobility, "free");
  a.aw = a.def.awaken_max;
  key("KeyP", true);
  assert.ok(a.awake);
  while(w.burstCutIn?.remaining) frame();
  assert.ok(!Object.values(defaults[0]).includes("KeyM"));
  key("KeyM", true);
  key("KeyM", false);
  assert.equal(a.mobility, "free");
  key("Comma", true);
  assert.equal(a.mobility, "bd");
  assert.equal(keyLabel("Comma"), ",");
  assert.equal(keyLabel("Period"), ".");
  assert.equal(keyLabel("Semicolon"), ";");
  assert.equal(keyLabel("BracketLeft"), "[");
});
test("pressing L in a duel keeps the only opponent locked", () => {
  const w = match(), [player, opponent] = w.f, { key } = keyboard(w);
  for (let tap = 0; tap < 3; tap++) {
    key("KeyL", true);
    assert.equal(player.lock, true);
    assert.equal(player.opponent, opponent);
    key("KeyL", false);
  }
});
test("saved bindings upgrade legacy defaults once and respect custom keys on every seat", t => {
  let stored = null;
  const prior = Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  Object.defineProperty(globalThis,"localStorage",{configurable:true, value:{
    getItem: () => stored, setItem: (_key,value) => { stored=value; },
  }});
  t.after(() => {
    if (prior) Object.defineProperty(globalThis,"localStorage",prior);
    else delete globalThis.localStorage;
  });
  const legacy = {
    ...defaults[0], jump:"Space", boost:"KeyL", lock:"KeyQ", main_shot:"KeyI",
    melee:"KeyJ", sub_shot:"KeyU", special_melee:"KeyO", special_shot:"KeyK", awaken:"KeyP",
  };
  delete legacy.jump_alt;
  delete legacy.jump_alt2;
  delete legacy.boost_alt;
  stored = JSON.stringify({binds:[legacy,defaults[1]], music:0.18});
  const upgraded = preferences();
  assert.deepEqual(upgraded.binds, defaults);
  assert.equal(upgraded.music, 0.18);
  upgraded.binds[0].lock = "KeyQ";
  save(upgraded);
  assert.equal(preferences().binds[0].lock, "KeyQ");

  stored = JSON.stringify({binds:[{...legacy, main_shot:"KeyF"}, {...defaults[1], jump:"KeyM"}]});
  const [one,two] = preferences().binds;
  assert.equal(one.main_shot, "KeyF");
  assert.equal(one.melee, "KeyI");
  assert.equal(one.jump, "Space");
  assert.equal(one.jump_alt, "KeyN");
  assert.equal(two.jump, "KeyM");
  assert.equal(one.boost, "Comma");
  assert.equal(one.lock, "KeyL");
  stored = JSON.stringify({bindingVersion:2,binds:[{jump:"KeyM"},{view:"Space"}]});
  const custom = preferences();
  assert.ok(!Object.values(custom.binds[0]).includes("Space"));
  assert.equal(custom.binds[1].view, "Space");
  stored = JSON.stringify({bindingVersion:2,binds:[{},{main_shot:"Period"}]});
  const occupied = preferences();
  assert.equal(occupied.binds[0].jump_alt2, "");
  assert.equal(occupied.binds[0].boost, "Comma");
  assert.equal(occupied.binds[1].main_shot, "Period");
  assert.equal(JSON.parse(stored).bindingVersion, 6);
  stored = JSON.stringify({bindingVersion:2,binds:[{boost:"KeyB"},{view:"Comma"}]});
  const remapped = preferences();
  assert.equal(remapped.binds[0].boost, "KeyB");
  assert.equal(remapped.binds[0].jump_alt2, "");
  assert.equal(remapped.binds[1].view, "Comma");

  const v3 = {jump:"KeyM", jump_alt:"Space", jump_alt2:"Comma", boost:"Period",
    main_shot:"KeyJ", special_shot:"KeyK", lock:"KeyL", melee:"KeyI",
    special_melee:"KeyU", sub_shot:"KeyO", awaken:"KeyP"};
  stored = JSON.stringify({bindingVersion:3, binds:[v3]});
  assert.deepEqual(preferences().binds, defaults);
  assert.deepEqual(preferences().binds, defaults);
  const v4 = {...v3, jump:"Comma", jump_alt2:"", main_shot:"KeyK", melee:"KeyO",
    special_shot:"KeyL", special_melee:"KeyI", lock:"Semicolon", sub_shot:"KeyP", awaken:"BracketLeft"};
  stored = JSON.stringify({bindingVersion:4,binds:[v4]});
  assert.deepEqual(preferences().binds, defaults);
  stored = JSON.stringify({bindingVersion:4,binds:[{...v4, melee:"KeyF", jump_alt2:"KeyV"}, {view:"KeyJ"}]});
  const [migrated, other] = preferences().binds;
  assert.equal(migrated.jump, "Space");
  assert.equal(migrated.jump_alt, "KeyV");
  assert.equal(migrated.melee, "KeyF");
  assert.equal(migrated.main_shot, "KeyK");
  assert.equal(migrated.special_shot, "KeyL");
  assert.equal(migrated.lock, "Semicolon");
  assert.equal(other.view, "KeyJ");
  stored = JSON.stringify({bindingVersion:3,binds:[v3,{left:"KeyN"}]});
  const reservedN = preferences();
  assert.ok(!Object.values(reservedN.binds[0]).includes("KeyN"));
  assert.equal(reservedN.binds[1].left, "KeyN");
  const v5 = {jump:"Space", jump_alt:"Comma", jump_alt2:"KeyN", boost:"KeyM", boost_alt:"Period"};
  stored = JSON.stringify({bindingVersion:5, binds:[v5]});
  assert.deepEqual(preferences().binds, defaults);
  assert.equal(JSON.parse(stored).bindingVersion, 6);
  assert.deepEqual(preferences().binds, defaults);
  stored = JSON.stringify({bindingVersion:5, binds:[{...v5, jump_alt:""}, {left:"Comma"}]});
  const [p1, p2] = preferences().binds;
  assert.equal(p2.left, "Comma");
  assert.ok(!Object.values(p1).includes("Comma"));
  assert.ok(!Object.values(p1).includes("KeyM"));
  assert.equal(p1.boost, "Period");
  stored = JSON.stringify({bindingVersion:5, binds:[{...v5, boost:"KeyB", jump_alt2:""}]});
  const [customBoost] = preferences().binds;
  assert.equal(customBoost.boost, "KeyB");
  assert.equal(customBoost.boost_alt, "Comma");
  assert.ok(!Object.values(customBoost).includes("KeyN"));
});
test("keyboard directions use two edges of the same physical key in twelve ticks, including short taps", () => {
  const w = match(),
    [a] = w.f,
    { key, input, frame } = keyboard(w);
  key("KeyD", true);
  for (let i = 0; i < 6; i++) frame();
  assert.equal(a.trackEpoch, 0);
  key("KeyD", false);
  key("KeyA", true);
  assert.equal(a.trackEpoch, 0);
  key("KeyA", false);
  for (let i = 0; i < 13; i++) frame();
  key("KeyA", true);
  assert.equal(a.trackEpoch, 0);
  key("KeyA", false);
  input.down("KeyA");
  input.up("KeyA");
  frame();
  assert.equal(a.mobility, "step");
  assert.equal(a.trackEpoch, 1);
  assert.ok(a.vel.x < 0);
  assert.equal(a.boost, a.def.boost_max - 41);
  advance(w, 20);
  assert.equal(a.mobility, "free");
  assert.equal(a.trackEpoch, 1);
});
test("gamepad neutral and repeated stick flick enter the same camera-relative Step for P2", () => {
  const w = match(),
    { frame } = keyboard(w);
  let axes = [1, 0];
  const old = Object.getOwnPropertyDescriptor(navigator, "getGamepads");
  Object.defineProperty(navigator, "getGamepads", {
    configurable: true,
    value: () => [{ axes, buttons: [] }],
  });
  try {
    frame();
    frame();
    axes = [0, 0];
    frame();
    axes = [1, 0];
    frame();
    assert.equal(w.f[1].mobility, "step");
    assert.equal(w.f[0].trackEpoch, 0);
  } finally {
    if (old) Object.defineProperty(navigator, "getGamepads", old);
    else delete navigator.getGamepads;
  }
});
test("two jump presses start BD, holding sustains it, the next press launches a ballistic inertia jump", () => {
  const w = match(),
    [a] = w.f,
    { key, frame, input } = keyboard(w);
  key("KeyD", true);
  key("KeyN", true);
  assert.ok(a.vel.y > 6);
  key("KeyN", false);
  key("KeyN", true);
  assert.equal(a.mobility, "bd");
  assert.equal(a.trackEpoch, 0);
  for (let i = 0; i < 16; i++) frame();
  const tank = a.boost,
    dx = a.vel.x;
  input.up("KeyD");
  key("KeyN", false);
  assert.equal(a.mobility, "coast");
  key("KeyN", true);
  assert.equal(a.mobility, "inertiaJump");
  assert.equal(a.trackEpoch, 0);
  assert.ok(a.vel.x > dx * 0.87);
  assert.ok(a.vel.y > 9);
  const origin = a.pos.clone();
  key("KeyN", false);
  for (let i = 0; i < 24; i++) frame();
  assert.ok(a.pos.x > origin.x + 3);
  assert.ok(a.pos.y > origin.y + 2);
  assert.equal(a.boost, tank - 12);
});
test("N and Space double taps boost during a held charge and preserve it for a later release", () => {
  for (const [first,second] of [["KeyN","KeyN"],["Space","Space"],["KeyN","Space"]]) {
    const w=match(), [a]=w.f, {key,frame}=keyboard(w);
    key("KeyJ",true);
    for (let i=0;i<60;i++) frame();
    key(first,true);
    assert.ok(a.vel.y>0);
    key(first,false);
    key(second,true);
    for (let i=0;i<15;i++) frame();
    assert.equal(a.mobility,"bd");
    assert.equal(a.charge,60);
    key("KeyJ",false);
    assert.equal(a.move?.move_id,"charge_shot");
  }
});
test("two short jump taps up to 350 ms apart boost from the ground during charge", () => {
  for (const [jump, chargeFrames, interval, strafe] of [
    ["KeyN", 8, 15, false], ["KeyN", 60, 21, true],
    ["Space", 8, 21, false], ["KeyN", 60, 22, false],
  ]) {
    const w = match(), [a] = w.f, { input, frame } = keyboard(w);
    if (strafe) input.down("KeyD");
    input.down("KeyJ");
    for (let i = 0; i < chargeFrames; i++) frame();
    input.down(jump);
    for (let i = 0; i < 4; i++) frame();
    input.up(jump);
    for (let i = 4; i < interval; i++) frame();
    input.down(jump);
    input.up(jump);
    frame();
    assert.equal(a.mobility, interval <= 21 ? "bd" : "free", `${jump} at ${interval} ticks`);
    assert.equal(a.charge, Math.min(60, chargeFrames + interval + 1));
    assert.equal(a.move, null);
  }
});
test("holding J and any WASD direction while pressing comma once boosts along that direction", () => {
  for (const keys of ["W", "WA", "A", "AS", "S", "SD", "D", "DW"]) {
    const w = match(), [a] = w.f, { key, input, frame } = keyboard(w);
    input.down("KeyJ");
    for (const letter of keys) input.down("Key" + letter);
    for (let i = 0; i < 60; i++) frame();
    const start = a.pos.clone(), tank = a.boost;
    const direction = v(Number(keys.includes("D")) - Number(keys.includes("A")), 0,
      Number(keys.includes("S")) - Number(keys.includes("W"))).normalize();
    const cost = boostDashCost(a,direction);
    key("Comma", true);
    assert.equal(a.mobility, "bd", keys);
    assert.equal(a.boost, tank - cost, keys);
    assert.ok(a.impulse.clone().normalize().dot(direction) > .99, keys);
    key("Comma", false);
    for (let i = 0; i < 7; i++) frame();
    assert.ok(a.pos.clone().sub(start).dot(direction) > 1, keys);
    assert.equal(a.charge, 60, keys);
    key("KeyJ", false);
    assert.equal(a.move?.move_id, "charge_shot", keys);
  }
});
test("a directional Step overlapping either Space tap cannot swallow a charged directional boost", () => {
  for (const retap of ["first", "between", "second"]) {
    const w = match(), [a] = w.f, { input, frame, key } = keyboard(w);
    input.down("KeyJ");
    for (let i = 0; i < 60; i++) frame();
    key("KeyW", true);
    key("KeyW", false);
    if (retap === "first") input.down("KeyW");
    key("Space", true);
    if (retap === "between") input.down("KeyW");
    key("Space", false);
    if (retap === "second") input.down("KeyW");
    key("Space", true);
    assert.equal(a.mobility, "bd", retap);
    assert.equal(a.trackEpoch, retap === "second" ? 0 : 1, retap);
    for (let i = 0; i < 7; i++) frame();
    assert.equal(a.mobility, "bd", retap);
    assert.ok(a.impulse.z < 0, retap);
    assert.equal(a.charge, 60, retap);
  }
});
test("a keyboard Step can redirect into BD on the next tick, paying for both actions", () => {
  const w = match(["melody","rin"]), [a] = w.f, {input,key,frame} = keyboard(w);
  key("KeyA",true);
  key("KeyA",false);
  key("KeyA",true);
  assert.equal(a.mobility,"step");
  assert.ok(a.vel.x < 0);
  assert.equal(a.boost,a.def.boost_max - 38);
  input.up("KeyA");
  input.down("KeyD");
  key("Comma",true);
  assert.equal(a.mobility,"bd");
  assert.ok(a.impulse.x > 0);
  assert.equal(a.trackEpoch,1);
  assert.equal(a.boost,a.def.boost_max - 38 - 34);
  for (let i=0;i<5;i++) frame();
  assert.ok(a.vel.x > 0);
});
test("Step into BD spends exact remaining boost or continues the Step when one point short", () => {
  for (const fuel of [71,72]) {
    const w = match(["melody","rin"]), [a] = w.f;
    a.ground = false;
    a.pos.y = 6;
    a.boost = fuel;
    w.tick([{z:1,press:["step"]}]);
    w.tick([{z:-1,press:["boost"]}]);
    const dashed = fuel === 72;
    assert.equal(a.mobility,dashed ? "bd" : "step");
    assert.equal(a.boost,dashed ? 0 : 33);
    assert.equal(a.hot,dashed);
    assert.equal(a.trackEpoch,1);
  }
});
test("a held charge allows single comma or period boost and double Space or N boost", () => {
  for (const boostKey of ["Space", "KeyN", "Comma", "Period"]) {
    const w = match(), [a] = w.f, { input, key, frame } = keyboard(w);
    input.down("KeyA");
    input.down("KeyJ");
    for (let i = 0; i < 60; i++) frame();
    key("KeyM", true);
    key("KeyM", false);
    assert.equal(a.mobility, "free");
    assert.equal(a.ground, true);
    assert.equal(a.boost, a.def.boost_max);
    if (["Space", "KeyN"].includes(boostKey)) {
      key(boostKey, true);
      assert.equal(a.mobility, "free");
      assert.ok(a.vel.y > 0);
      key(boostKey, false);
    }
    const fuel = a.boost, cost = boostDashCost(a,a.axis);
    key(boostKey, true);
    assert.equal(a.mobility, "bd");
    assert.equal(a.boost, fuel - cost);
    assert.ok(a.impulse.x < 0);
    assert.equal(a.charge, 60);
    key(boostKey, false);
    for (let i = 0; i < 6; i++) frame();
    key("KeyJ", false);
    assert.equal(a.move?.move_id, "charge_shot");
  }
});
test("double jump cancels a moving CS during boost coast, or wins over a simultaneous CS release", () => {
  for (const code of ["KeyN","Space"]) for (const release of ["coasting","simultaneous"]) {
    const w=match(), [a]=w.f, {input,key,frame}=keyboard(w);
    key("KeyJ",true);
    for (let i=0;i<60;i++) frame();
    if (release==="coasting") {
      key("Period",true);
      for (let i=0;i<8;i++) frame();
      input.up("Period");
      key("KeyJ",false);
      assert.equal(a.move?.move_id,"charge_shot");
      assert.equal(a.mobility,"coast");
    }
    key(code,true);
    key(code,false);
    if (release==="simultaneous") input.up("KeyJ");
    key(code,true);
    for (let i=0;i<9;i++) frame();
    assert.equal(a.mobility,"bd");
    assert.equal(a.move,null);
    assert.equal(a.queue.has("charge_shot"),false);
  }
});
test("overlapping Space and N holds one jump across the handoff", () => {
  const w=match(), [a]=w.f, {input,key,frame}=keyboard(w);
  key("Space",true);
  key("KeyN",true);
  key("Space",false);
  frame();
  assert.equal(a.trackEpoch,0);
  assert.equal(a.held.jump,true);
  assert.ok(!("jump_alt" in a.held));
  assert.ok(!("jump_alt2" in a.held));
  input.up("KeyN");
  frame();
  assert.equal(a.held.jump,false);
});
test("holding comma and changing to period sustains the same dash", () => {
  const w = match(), [a] = w.f, { key, frame } = keyboard(w);
  key("Comma", true);
  for (let i = 0; i < 14; i++) frame();
  key("Period", true);
  key("Comma", false);
  assert.equal(a.mobility, "bd");
  assert.equal(a.trackEpoch, 0);
  assert.equal(a.held.boost, true);
  key("Period", false);
  assert.equal(a.mobility, "coast");
});
test("holding jump never counts as a second press; depleted BD ends in uncancellable overheat landing", () => {
  const w = match(),
    [a] = w.f;
  advance(w, 17, { held: { jump: true } });
  assert.equal(a.mobility, "free");
  assert.ok(a.pos.y > 2);
  a.boost = boostDashCost(a,v(1,0,0)) + 2;
  advance(w, 38, { held: { boost: true }, x: 1 });
  assert.ok(a.hot);
  for (let i = 0; i < 180 && !a.land; i++) w.tick();
  assert.ok(a.land > 8);
  const rem = a.land;
  advance(w, 2, { press: ["boost", "melee"], x: 1 });
  assert.equal(a.mobility, "free");
  assert.equal(a.move, null);
  assert.equal(a.land, rem - 2);
  advance(w, 80);
  assert.equal(a.hot, false);
  assert.equal(a.boost, a.def.boost_max);
});
test("lateral movement can evade a locked round in either slot and only Step breaks its guidance", () => {
  for (const defender of [0, 1])
    for (const [evade, delay, sustain] of [["",0,0], ["step",0,0], ["boost",0,20], ["boost",5,0]]) {
      const w = match(["dual_k", "dual_k"]),
        b = w.f[defender],
        a = w.enemy(b);
      a.begin("main_shot");
      advance(w, a.move.startup_ticks+1);
      const shot = w.weapons.find((s) => s.type === "bolt");
      assert.ok(shot?.locked);
      // A held BD crosses the whole approach. A point dash must still be
      // moving when the guided round arrives.
      advance(w, delay);
      const inputs = [{}, {}];
      if (evade) inputs[defender] = {press:[evade], z:1, held:{boost:!!sustain}};
      w.tick(inputs);
      let dashes=w.events.filter(e=>e.type==="dash" && e.a===b).length;
      assert.equal(shot.locked, evade!=="step");
      for (let f=1; f<=55; f++) {
        inputs[defender] = f<sustain ? {z:1,held:{boost:true}} : {};
        w.tick(inputs);
        dashes+=w.events.filter(e=>e.type==="dash" && e.a===b).length;
      }
      assert.equal(dashes, evade==="boost" ? 1 : 0);
      assert.equal(b.hp === b.def.hp_max, !!evade);
      if (evade) {
        assert.equal(b.mobility, "free");
        assert.equal(shot.locked, evade!=="step");
        dispatch(w, a, b, a.kit.main_shot);
        assert.ok(w.weapons.at(-1).locked);
      }
    }
});
test("Step cuts startup, burst siblings, sustained beam tracking and flagged rounds while preserving physical hits", () => {
  const w = match(["caster_a", "dual_k"]),
    [a, b] = w.f;
  a.begin("main_shot");
  w.tick();
  w.tick([{}, { press: ["step"], z: 1 }]);
  advance(w, a.move.startup_ticks + 2*a.move.burst_interval_ticks - a.frame);
  assert.equal(w.weapons.filter((s) => s.type === "bolt").length, 3);
  assert.ok(w.weapons.every((s) => s.type !== "bolt" || !s.locked));
  assert.ok(w.hit(a, b, a.kit.main_shot, "shot"));
  const w2 = match(["caster_a", "dual_k"]),
    [caster, runner] = w2.f;
  // A wall blocks damage at beam entry while the shooter still holds red lock.
  w2.terrain.clip = (_origin, _dir, distance) => Math.min(8, distance);
  caster.begin("special_shot");
  advance(w2, caster.move.startup_ticks);
  const beam = w2.weapons.find((s) => s.type === "beam"),
    before = beam.base.clone();
  w2.tick([{}, { press: ["step"], z: 1 }]);
  advance(w2, 10);
  assert.equal(beam.locked, false);
  assert.ok(beam.base.distanceTo(before) < 1e-8);
  const immune = {
    ...caster.kit.main_shot,
    burst_count: 1,
    homing_break_immune: true,
  };
  dispatch(w2, caster, runner, immune);
  const bolt = w2.weapons.at(-1);
  runner.trackEpoch++;
  advanceWeapons(w2);
  assert.equal(bolt.locked, false);
});
test("deployed funnels freeze aim through Step and follow ordinary BD across volleys", () => {
  for (const evade of ["step", "boost"]) {
    const w = match(["caster_a", "dual_k"]), [a,b] = w.f;
    dispatch(w, a, b, a.kit.sub_shot);
    advance(w, a.kit.sub_shot.wingArray.deploy+1);
    const funnel = w.weapons.find(s => s.type === "funnel");
    const last = funnel.lastAim.clone();
    const opening = new Map(w.weapons.filter(s => s.type === "bolt").map(s => [s,s.dir.clone()]));
    assert.equal(opening.size,2);
    w.tick([{}, {press:[evade], z:1}]);
    for (const [shot,dir] of opening) {
      assert.equal(shot.locked,evade==="boost");
      if(evade==="step")assert.ok(shot.dir.equals(dir));
    }
    b.pos.z += 7;
    advance(w, a.kit.sub_shot.funnel_volley_interval_ticks-1);
    assert.equal(last.equals(funnel.lastAim),evade==="step");
    const bolts = w.weapons.filter(s => s.type === "bolt" && s.age===0);
    assert.equal(bolts.length,2);
    assert.ok(bolts.every(s => s.locked===(evade==="boost")));
    assert.ok(bolts.every(s => s.dir.dot(funnel.lastAim.clone().sub(s.pos).normalize()) > .98));
  }
});
test("jumping out of a low shot succeeds; bolts have a tighter pitch budget than yaw; a large height gap defeats lunges", () => {
  const w = match(),
    [a, b] = w.f;
  dispatch(w, a, b, a.kit.main_shot);
  for (let i = 0; i < 40; i++) w.tick([{}, { held: { jump: true } }]);
  assert.ok(b.pos.y > 4);
  assert.equal(b.hp, b.def.hp_max);
  const w2 = match(),
    [c, d] = w2.f;
  d.pos.set(c.pos.x + 5, 0, 0);
  dispatch(w2, c, d, c.kit.main_shot);
  const shot = w2.weapons[0],
    pitch = Math.asin(shot.dir.y);
  d.pos.add(v(0, 10, 4));
  advanceWeapons(w2);
  assert.ok(Math.abs(Math.asin(shot.dir.y) - pitch) <= 0.38 / 60 + 1e-6);
  w2.tick([{ press: ["melee"] }, {}]);
  assert.ok(c.vel.y <= 0);
  d.pos.set(c.pos.x + 1, 10, 0);
  dispatch(w2, c, d, { ...c.kit.main_shot, burst_count: 1 });
  assert.ok(Math.abs(Math.asin(w2.weapons.at(-1).dir.y) - 55*Math.PI/180) < 1e-6);
});
test("rainbow Step cancels contact moves; shooting recovery gates jump and Step, permits BD and routed cancels in-window", () => {
  const w = match(),
    [a] = w.f;
  a.begin("melee");
  w.tick([{ press: ["step"], z: 1 }, {}]);
  assert.equal(a.move, null);
  assert.equal(a.mobility, "step");
  w.tick([{ press: ["main_shot"], releaseShot: true }, {}]);
  assert.equal(a.move, null);
  const shotWorld = match(),
    f = shotWorld.f[0];
  f.begin("special_shot");
  shotWorld.tick([{ press: ["step", "jump"], z: 1 }, {}]);
  shotWorld.tick();
  assert.equal(f.move.move_id, "special_shot");
  assert.equal(f.mobility, "free");
  assert.equal(f.pos.y, 0);
  w.f[0].stun = 20;
  w.tick([{ press: ["boost"] }, {}]);
  assert.notEqual(w.f[0].mobility, "bd");
  shotWorld.tick([{ press: ["boost"], x: 1 }, {}]);
  assert.equal(f.move, null);
  assert.equal(f.mobility, "bd");
  const chain = match(),
    c = chain.f[0];
  c.begin("main_shot");
  chain.tick([{ press: ["sub_shot"] }, {}]);
  const window = c.move.cancel_window_start;
  advance(chain, window - 1);
  assert.equal(c.move.move_id, "main_shot");
  chain.tick([{ press: ["sub_shot"] }, {}]);
  assert.equal(c.move.move_id, "sub_shot");
});
test("scenery and radius expand together on all eight maps; the two spawn points remain in engagement range", () => {
  const previousRadius = [66, 56, 78, 60, 70, 64, 62, 52];
  Object.values(arenas).forEach((s, i) => {
    assert.ok((2*s.radius)**2 >= 1.98*Math.PI*previousRadius[i]**2);
    assert.ok([8,10].includes(s.cover.length));
    assert.ok(s.cover.some(([, , , , height]) => height >= 4));
    assert.ok(v(...s.P1Spawn).distanceTo(v(...s.EnemySpawn)) <= 38);
    assert.ok(s.cover.some(([x, z]) => Math.hypot(x, z) > s.radius * 0.46));
  });
});

test("Step can jump out of its brake window and a last-fuel inertia jump keeps unpowered horizontal travel", () => {
  const dash = match(),
    a = dash.f[0];
  dash.tick([{ press: ["step"], z: 1 }, {}]);
  advance(dash, 9);
  assert.equal(a.mobility, "stepBrake");
  dash.tick([{ press: ["jump"] }, {}]);
  assert.equal(a.ground, true);
  advance(dash, 3);
  assert.equal(a.mobility, "free");
  assert.ok(!a.ground && a.vel.y > 8 && a.vel.z > 1);
  const w = match(),
    b = w.f[0];
  b.boost = boostDashCost(b,v(0,0,1)) + 12;
  w.tick([{ press: ["boost"], z: 1 }, {}]);
  w.tick([{ press: ["jump"], held: { jump: true } }, {}]);
  assert.ok(b.hot && b.mobility === "inertiaJump");
  assert.ok(b.vel.y > 10 && b.vel.z > 5);
  const start = b.pos.clone();
  advance(w, 40, { held: { jump: true } });
  assert.ok(b.pos.z > start.z + 3 && b.vel.y < 0);
});

test("locked ground and air movement face actual travel, while charging, stopping and vertical lift keep the free heading", () => {
  for (const slot of [0, 1]) {
    const w = match(),
      a = w.f[slot],
      b = w.enemy(a);
    const tick = (c = {}) => {
      const input = [{}, {}];
      input[slot] = c;
      w.tick(input);
    };
    for (const [x, z] of [
      [0, 1],
      [-1, 0],
      [0, -1],
      [1, 0],
      [1, 1],
    ]) {
      for (let i = 0; i < 36; i++) tick({ x, z, held: { main_shot: true } });
      assert.ok(a.face.dot(v(x, 0, z).normalize()) > 0.998);
      assert.equal(a.move, null);
    }
    // Keep holding the primary to avoid a release attack.
    for (let i = 0; i < 16; i++) tick({ held: { main_shot: true } });
    const stopped = a.face.clone();
    b.pos.copy(a.pos).addScaledVector(stopped, -7);
    for (let i = 0; i < 14; i++)
      tick({ held: { jump: true, main_shot: true } });
    assert.ok(a.pos.y > 1);
    assert.ok(a.face.distanceTo(stopped) < 1e-6);
    for (let i = 0; i < 32; i++)
      tick({ x: -1, held: { jump: true, main_shot: true } });
    assert.ok(a.face.x < -0.998);
  }
});
test("mobile primaries carry BD through either rear diagonal and plant for a rear turn",()=>{
  for(const id of ["noel","melody","rin","chloe","pyro_f","caster_a"])
    for(const side of [-1,1]) for(const angle of [135,145,146,180]) {
      const w=match([id,"melody"]),[a,b]=w.f;
      w.tick([{press:["boost"],z:1}]);
      for(let i=0;i<6;i++) w.tick([{z:1}]);
      const bearing=a.face.clone().applyAxisAngle(v(0,1,0),side*angle*Math.PI/180);
      b.pos.copy(a.pos).addScaledVector(bearing,16); b.pos.y=0;
      w.tick([{releaseShot:true}]);
      const label=[id,side,angle].join("/");
      assert.equal(a.move,a.kit.main_shot,label);
      assert.equal(a.turnShotTicks>0,angle>145,label);
      assert.equal(Math.hypot(a.vel.x,a.vel.z)>10,angle<=145,label);
      for(let i=0;i<45 && !a.moveSpent;i++) w.tick();
      assert.ok(a.moveSpent,label);
    }
});

test("mobile rifles aim up and down at a 45-degree target and cap near-vertical fire at 55 degrees",()=>{
  for(const id of ["noel","melody","dual_k"]) for(const side of [-1,1]) for(const steep of [false,true]) {
    const w=match([id,"melody"]),[a,b]=w.f;
    const height=steep ? 18 : 8, gap=steep ? 2 : 8;
    a.pos.set(0,side<0 ? height : 0,0); b.pos.set(gap,side>0 ? height : 0,0);
    w.terrain.height=pos=>((pos.x>gap/2)===(side>0) ? height : 0);
    a.face.set(1,0,0);
    w.tick([{releaseShot:true}]);
    let shot;
    for(let i=0;i<20 && !shot;i++) {
      w.tick();
      shot=w.weapons.find(s=>s.a===a && s.type==="bolt");
    }
    assert.ok(shot?.locked,id);
    const pitch=side*Math.asin(shot.dir.y)*180/Math.PI;
    if(steep) assert.ok(Math.abs(pitch-55)<.01,id);
    else assert.ok(pitch>40 && pitch<52,id);
  }
});

test("a rearward locked primary visibly pivots before firing; manual fire keeps its heading and green fire uses a single bearing", () => {
  for (const [behind, lock, distance, fireFrame] of [
    [false, true, 14, 7],
    [true, true, 14, 10],
    [true, false, 14, 7],
    [true, true, 45, 7],
  ]) {
    const w = match(),
      [a, b] = w.f;
    b.pos.copy(a.pos).add(v(distance, 0, 0));
    a.face.set(behind ? -1 : 1, 0, 0);
    a.lock = lock;
    for (let i = 1; i <= fireFrame; i++) {
      if (distance === 45 && i === 2) b.pos.z += 14;
      const previous = a.face.clone();
      w.tick([i === 1 ? { releaseShot: true } : {}, {}]);
      assert.ok(a.face.angleTo(previous) <= 0.481);
      assert.equal(
        w.events.some((e) => e.type === "fire"),
        i === fireFrame,
      );
    }
    const shot = w.weapons[0];
    assert.equal(shot.locked, lock && distance < 35);
    assert.ok(a.face.dot(shot.dir) > 0.99);
    if (shot.locked) {
      advance(w, 30);
      assert.ok(b.hp < b.def.hp_max);
    } else assert.ok(lock ? shot.dir.x > 0.99 : shot.dir.x < -0.99);
  }
});
test("drive builds speed and banks into a curve, then coasts and launches at its attained horizontal speed", () => {
  const w = match(),
    [a] = w.f;
  const speeds = [];
  for (let i = 0; i < 14; i++) {
    w.tick([{ z: 1, held: { boost: true } }, {}]);
    speeds.push(a.vel.z);
  }
  assert.ok(speeds[0] > 0.2 * speeds[13] && speeds[0] < 0.5 * speeds[13]);
  assert.ok(speeds[4] > 0.75 * speeds[13] && speeds[4] < speeds[13]);
  assert.ok(a.face.z > 0.99 && a.thrust > 0.9);
  const first = a.vel.clone().setY(0);
  w.tick([{ x: 1, held: { boost: true } }, {}]);
  assert.ok(first.angleTo(a.vel.clone().setY(0)) < 0.03);
  advance(w, 13, { x: 1, held: { boost: true } });
  assert.ok(a.vel.x > 3 && a.vel.z > 3 && a.bank > 0.5);
  w.tick();
  w.tick();
  assert.equal(a.mobility, "coast");
  const speed = Math.hypot(a.vel.x, a.vel.z),
    power = a.thrust,
    dir = a.vel.clone().setY(0).normalize();
  w.tick([{ press: ["jump"] }, {}]);
  assert.equal(a.mobility, "inertiaJump");
  assert.ok(a.thrust < power);
  assert.ok(speed - Math.hypot(a.vel.x, a.vel.z) < 0.5);
  assert.ok(a.vel.clone().setY(0).normalize().dot(dir) > 0.999);
});
test("turning to shoot during lateral BD preserves lateral momentum and resumes travel facing in recovery", () => {
  const w = match(),
    [a, b] = w.f;
  a.pos.y = b.pos.y = 4;
  a.ground = b.ground = false;
  for (let i = 0; i < 14; i++)
    w.tick([{ z: 1, held: { boost: true } }, { held: {} }]);
  const start = a.pos.clone(),
    speed = a.vel.z;
  assert.ok(a.face.z > 0.98);
  let fired = false;
  for (let i = 0; i < a.kit.main_shot.startup_ticks+2; i++) {
    w.tick([{ z: 1, releaseShot: i === 0 }, {}]);
    if (w.events.some((e) => e.type === "fire")) {
      assert.ok(
        a.face.dot(b.pos.clone().sub(a.pos).setY(0).normalize()) > 0.985,
      );
      // Coasting loses at most 3.8% per tick throughout the longer windup.
      assert.ok(a.vel.z >= speed * .962 ** (i+1) - 1e-6 && Math.abs(a.vel.x) < 0.01);
      fired = true;
    }
  }
  assert.ok(fired && a.pos.z > start.z + 1);
  advance(w, 47, { z: 1 });
  assert.ok(a.face.z > 0.99);
});
test("Selene retreats facing her lock while a defensive stance preserves its heading", () => {
  const w = match(["caster_a", "polearm_z"]),
    [a, b] = w.f;
  b.pos.copy(a.pos).add(v(10, 0, 0));
  a.face.set(-1, 0, 0);
  a.begin("special_melee");
  advance(w, a.move.startup_ticks + 1);
  assert.ok(a.vel.x < 0 && a.face.x > 0.99);
  b.face.set(0, 0, 1);
  b.begin("sub_shot");
  advance(w, 12);
  assert.ok(b.face.z > 0.999);
});
test("fighter-specific escape paths preserve their range, payload at origin and steering input", () => {
  for (const [id,slot] of [["caster_a","special_melee"],
    ["pyro_f","sub_shot"],["knight_x","sub_shot"]]) {
    const w=match([id,"dual_k"]),[a]=w.f;
    const start=a.pos.clone(), m=a.kit[slot], positions=[];
    a.begin(slot);
    for(let t=0;t<m.startup_ticks+m.active_ticks-1;t++){
      w.tick([{z:1},{}]);
      if(t>=m.startup_ticks-1) positions.push(a.pos.clone().sub(start));
    }
    const end=positions.at(-1), heading=end.clone().normalize();
    assert.ok(Math.abs(end.length()-m.dash_distance_m)<.001,id);
    const bow=Math.max(...positions.map(p=>Math.abs(p.x*heading.z-p.z*heading.x)));
    assert.ok(m.travel.arc ? bow>.85 : bow<.001,id);
    assert.ok(positions[0].length()<m.dash_distance_m*.25,id);
    if (m.dash_direction_mode==="back") assert.ok(end.x<0);
    else assert.ok(end.z>0);
    if(m.places_trap) assert.ok(w.weapons.find(s=>s.type==="trap").pos.equals(start));
    if(m.funnel_count) assert.ok(w.weapons.filter(s=>s.type==="funnel").every(s=>s.origin.x===start.x));
  }
});
test("blink arrivals offer two selectable flanks and a frontal seal", () => {
  for(const side of [-1,1]) for(const id of ["dual_k","knight_x","pyro_f"]){
    const w=match([id,"dual_k"]),[a,b]=w.f;
    b.pos.x=a.pos.x+12;
    a.begin("special_melee");
    const m=a.move;
    advance(w,m.startup_ticks,{z:-side});
    const gap=a.pos.clone().sub(b.pos);
    assert.ok(Math.abs(gap.length()-m.teleport_strike_gap_m)<.001,id);
    assert.ok(a.face.dot(gap.clone().normalize())<-.99,id);
    if(id==="pyro_f")assert.ok(Math.abs(gap.z)<.001);
    else assert.ok(-gap.z*side>(id==="knight_x"?2:1),id);
  }
});

test("Yukino's U preserves each camera-relative blink bearing and selects the vault on straight back", () => {
  for (const forward of [v(0,0,-1), v(.6,0,.8)]) {
    const right = v(-forward.z,0,forward.x);
    const camera = new PerspectiveCamera();
    camera.lookAt(forward);
    for (let x=-1; x<=1; x++) for (let z=-1; z<=1; z++) {
      const w = match(["pyro_f","dual_k"]), [a,b] = w.f;
      b.pos.copy(a.pos).addScaledVector(forward,12);
      const {input,frame} = keyboard(w,camera);
      const keys = [x<0?"KeyA":x>0?"KeyD":null,z<0?"KeyS":z>0?"KeyW":null].filter(Boolean);
      for (const key of keys) input.down(key);
      input.down("KeyU");
      frame();
      const m = a.kit.special_melee;
      if (x===0 && z===-1) {
        assert.equal(a.move.variant,"frostFanVault");
        for (const key of [...keys,"KeyU"]) input.up(key);
        for(let t=1;t<a.move.startup_ticks+a.move.active_ticks-1;t++) frame();
        assert.ok(a.pos.clone().sub(b.pos).dot(forward)<-18.39);
        continue;
      }
      assert.equal(a.move,m);
      // Releasing or changing direction during startup must not steer the arrival.
      for (const key of [...keys,"KeyU"]) input.up(key);
      input.down(keys.includes("KeyD")?"KeyA":"KeyD");
      for (let t=1; t<m.startup_ticks; t++) frame();
      const expected = keys.length ? right.clone().multiplyScalar(x).addScaledVector(forward,z).normalize()
        : forward.clone().negate();
      const end = w.events.find(e=>e.type==="warp")?.end;
      assert.ok(end && end.distanceTo(b.pos.clone().addScaledVector(expected,m.teleport_strike_gap_m))<1e-5,
        keys.join("+") || "neutral U");
      assert.ok(a.face.dot(expected)<-.9999);
      assert.equal(b.def.hp_max-b.hp,m.damage);
      assert.ok(b.frozen && b.stun);
    }
  }
});

test("Yukino spends U on a short unguided blink when tracking fails, and stays inside the arena", () => {
  for (const scenario of ["step","range","edge","protected","unlocked"]) {
    const w=match(["pyro_f","dual_k"]), [a,b]=w.f, m=a.kit.special_melee;
    a.pos.x=scenario==="edge" ? 44 : 0;
    b.pos.x=scenario==="edge" ? 57 : scenario==="range" ? 30 : scenario==="unlocked" ? 18 : 12;
    if(scenario==="protected") b.spawnGuard=45;
    if(scenario==="unlocked") a.lock=false;
    const origin=a.pos.clone();
    const input=scenario==="edge" ? {x:1} : scenario==="unlocked" ? {} : {z:-1};
    w.tick([{...input,press:["special_melee"]},{}]);
    for(let t=1;t<m.startup_ticks;t++)
      w.tick([{},scenario==="step" && t===3 ? {z:1,press:["step"]} : {}]);
    const end=w.events.find(e=>e.type==="warp")?.end;
    assert.ok(end && a.ammo.special_melee.cd>0);
    if(scenario==="edge"){
      assert.ok(end.x===w.stage.radius && a.face.x<-.99);
    } else {
      const direction=scenario==="unlocked" ? v(1,0,0) : v(0,0,-1);
      assert.ok(end.distanceTo(origin.addScaledVector(direction,m.max_distance_m))<.001,scenario);
      assert.equal(b.hp,b.def.hp_max);
    }
  }
});

test("a brief direction + U survives a simultaneous Step and the end of Yukino's cooldown", () => {
  for (const scenario of ["quick","step","cooldown","tooEarly"]) {
    const w=match(["pyro_f","dual_k"]), [a,b]=w.f;
    b.pos.copy(a.pos).add(v(0,0,-12));
    const {input,frame}=keyboard(w);
    if(scenario==="step") {input.down("KeyD"); frame(); input.up("KeyD"); frame();}
    if(scenario==="cooldown" || scenario==="tooEarly") a.ammo.special_melee.cd=scenario==="cooldown"?4:60;
    input.down("KeyD"); input.down("KeyU"); input.up("KeyD"); input.up("KeyU");
    let warps=0, steps=0;
    for(let i=0;i<80;i++) {
      frame();
      for(const event of w.events) {
        if(event.type==="step") steps++;
        if(event.type==="warp") {
          warps++;
          assert.ok(event.end.distanceTo(b.pos.clone().add(v(2.5,0,0)))<.001,scenario);
        }
      }
    }
    assert.equal(warps,scenario==="tooEarly"?0:1,scenario);
    assert.equal(steps,scenario==="step"?1:0,scenario);
  }
});

test("Yukino reaches an elevated red lock while a wall or overhead deck can block the seal", () => {
  for(const terrain of ["open","wall","roof"]) {
    const w=match(["pyro_f","dual_k"]), [a,b]=w.f;
    a.pos.set(0,0,0); b.pos.set(12,7,0); b.ground=true;
    w.terrain.height=p=>p.x===12 && p.z===0 ? 7 : 0;
    w.terrain.slide=(origin,p)=>{
      if(terrain==="wall" && origin.x<6) p.x=Math.min(6,p.x);
      if(terrain==="roof" && p.y>origin.y) p.y=Math.min(2,p.y);
    };
    w.tick([{z:1,press:["special_melee"]},{}]);
    advance(w,a.move.startup_ticks-1);
    const end=w.events.find(e=>e.type==="warp").end;
    assert.equal(end.y,terrain==="open"?7:terrain==="wall"?0:2);
    assert.equal(!!b.frozen,terrain==="open");
  }
});

test("Seraphina's Boost Dash accelerates to her wing speed from ground and air at standard boost cost", () => {
  for (const airborne of [false,true]) {
    const w=match(["knight_x","dual_k"]), [a]=w.f;
    if (airborne) { a.ground=false; a.pos.y=6; }
    const cost=boostDashCost(a,v(1,0,0));
    const speed=(airborne? a.def.move_speed_air : a.def.move_speed_ground)*4.55;
    w.tick([{x:1,held:{boost:true},press:["boost"]},{}]);
    assert.ok(Math.abs(a.vel.x-.49*speed)<.001);
    assert.equal(a.boost,a.def.boost_max-cost);
    advance(w,8,{x:1,held:{boost:true}});
    assert.ok(a.vel.x>.99*speed);
    assert.equal(a.trackEpoch,0);
  }
});
test("wall sliding faces the tangent and a neutral re-boost keeps a mobile shooter's existing line", () => {
  const w = match(),
    [a] = w.f;
  w.terrain.slide = (old, pos) => {
    pos.x = old.x;
  };
  advance(w, 25, { x: 1, z: 1 });
  assert.ok(a.face.z > 0.998);
  delete w.terrain.slide;
  advance(w, 15, { z: 1, held: { boost: true } });
  w.tick([{ z: 1, releaseShot: true }, {}]);
  advance(w, 4, { z: 1 });
  assert.ok(a.face.x > 0.9 && a.vel.z > 5);
  w.tick([{ press: ["boost"] }, {}]);
  assert.equal(a.mobility, "bd");
  assert.ok(Math.abs(a.vel.x) < 0.01 && a.vel.z > 5);
});

test("every projectile primary hits a stationary target at 15 m and allows a late lateral Step through the whole volley", () => {
  for (const [id, alt] of [...Object.keys(data.roster).map(id => [id,false]), ["mecha_s",true]]) {
    for (const dodge of [false,true]) {
      const w = new Match(data,[id,"polearm_z"],{P1Spawn:[0,0,0],EnemySpawn:[15,0,0],radius:100});
      const [a,b] = w.f;
      if (alt) a.transform(true);
      if (a.kit.main_shot.is_beam) continue; // Sustained illumination is covered in eleanor.test.mjs.
      let muzzleFrame, firstHit;
      for (let tick=0;tick<180;tick++) {
        const stepAt = muzzleFrame+15;
        w.tick([{held:{main_shot:tick===0}},{
          z:dodge && tick>=stepAt ? 1 : 0,
          press:dodge && tick===stepAt ? ["step"] : [],
        }]);
        if (muzzleFrame===undefined && w.events.some(e=>e.type==="fire")) muzzleFrame=tick;
        if (firstHit===undefined && w.events.some(e=>e.type==="hit")) firstHit=tick;
      }
      assert.ok(muzzleFrame!==undefined,id);
      if (dodge) assert.equal(b.hp,b.def.hp_max,id);
      else assert.ok(firstHit-muzzleFrame>=23 && firstHit-muzzleFrame<=30,id);
    }
  }
});

test("flank attacks travel continuously around the locked player in either seat",()=>{
  for(const id of ["dual_k","knight_x","pyro_f"]) for(const slot of [0,1]) {
    const ids=["dual_k","dual_k"]; ids[slot]=id;
    const w=match(ids),a=w.f[slot],b=a.opponent;
    const forward=b.pos.clone().sub(a.pos).setY(0).normalize();
    const axes=id==="pyro_f" ? forward : v(-forward.z,0,forward.x);
    a.begin("special_melee",a.kit.special_melee,axes);
    const m=a.move,initialAmmo=a.ammo.special_melee.n;
    let moved=0,turn=0,hits=0;
    for(let frame=1;frame<=m.startup_ticks;frame++){
      const old=a.pos.clone(),bearing=old.clone().sub(b.pos);
      w.tick();
      if(old.distanceTo(a.pos)>.0001)moved++;
      assert.ok(a.pos.distanceTo(old)<1.5,id+" frame "+frame);
      const angle=bearing.angleTo(a.pos.clone().sub(b.pos))*180/Math.PI;
      assert.ok(angle<=10.01,id+" bearing change "+angle);
      turn+=angle;
      hits+=w.events.filter(e=>e.type==="hit" && e.attacker===a).length;
      assert.equal(hits,Number(frame===m.startup_ticks));
    }
    assert.equal(moved,m.blinkTravelTicks);
    assert.equal(a.ammo.special_melee.n,initialAmmo-Number(m.ammo_max>0));
    assert.ok(a.ammo.special_melee.cd>0);
    if(id==="pyro_f")assert.ok(turn>179 && turn<181);
  }
});

test("cancelling a paid flank leaves the pilot at the current position without an arrival strike",()=>{
  const w=match(["pyro_f","dual_k"]),[a,b]=w.f,origin=a.pos.clone();
  w.tick([{x:1,press:["special_melee"]}]);
  while(!a.moveSpent) w.tick();
  assert.ok(a.pos.distanceTo(origin)>0 && a.ammo.special_melee.n===0);
  w.tick([{z:1,press:["boost"]}]);
  assert.equal(a.move,null);
  for(let i=0;i<70;i++) {
    w.tick();assert.ok(!w.events.some(e=>e.type==="warp" && e.a===a));
  }
  assert.equal(b.hp,b.def.hp_max);
});

test("short forward weapon dashes bank past a nearby lock without flipping its bearing",()=>{
  const moves=[
    ["knight_x","sub_shot","front"], ["pyro_f","sub_shot","front"],
    ["rin","special_shot"], ["suzune","special_melee","front"], ["yura","special_shot"],
  ];
  for(const [id,key,branch] of moves) {
    const w=match([id,"dual_k"]),[a,b]=w.f;
    b.pos.copy(a.pos).add(v(4,0,0));
    const base=a.kit[key];
    const m=branch ? [base.branch,...base.extraBranches??[]].find(x=>x?.input===branch) : base;
    assert.ok(a.begin(key,m,id==="yura" ? v() : v(1,0,0)),id);
    let total=0, peak=0;
    // Horizontal lock bearing, including for the somersault overhead.
    while(a.move===m) {
      const before=a.pos.clone().sub(b.pos).setY(0);
      w.tick();
      const after=a.pos.clone().sub(b.pos).setY(0);
      const turn=before.angleTo(after)*180/Math.PI;
      total+=turn; peak=Math.max(peak,turn);
    }
    assert.ok(total>=175 && peak<31,id+" bearing "+[total,peak]);
  }
});

test("BD duration, landing lag and the first legal Step keep each fighter's handling", () => {
  for (const [id, cruise, shortDashes, firstStep, light, empty] of [
    ["polearm_z",212,6,12,24,45], ["melody",251,7,12,22,43], ["noel",252,6,11,21,42],
    ["mecha_s",316,9,12,22,43],
  ]) {
    const arena = {radius:400, P1Spawn:[0,0,0], EnemySpawn:[200,0,0]};
    const scene = () => new Match(data,[id,"rin"],arena);
    const w = scene(), [a] = w.f;
    for (let frame=1;frame<=cruise;frame++) {
      w.tick([{x:1,held:{boost:true}}]);
      assert.equal(a.hot,frame===cruise,id);
    }
    const taps = scene();
    let paid=0;
    for (let frame=0;frame<100;frame++) {
      taps.tick([{z:1,press:frame%6===0 ? ["boost"] : []}]);
      if (taps.f[0].land) break;
      if (taps.events.some(e=>e.type==="dash")) paid++;
    }
    assert.equal(paid,shortDashes,id);
    for (const ratio of [0,1]) {
      const land = scene(), [actor] = land.f;
      actor.ground=false; actor.pos.y=.01; actor.vel.y=-1;
      actor.boost=ratio*actor.def.boost_max; actor.hot=ratio===0;
      land.tick();
      assert.equal(actor.land,ratio ? light : empty,id);
    }
    for (const jump of [false,true]) {
      const dash = scene(), [actor] = dash.f;
      dash.tick([{x:1,press:["boost"]}]);
      for (let frame=2;frame<=firstStep;frame++) {
        dash.tick([frame===2 && jump ? {press:["jump"]} : {z:1,press:["step"]}]);
        assert.equal(actor.trackEpoch,frame===firstStep ? 1 : 0,id);
      }
      assert.equal(actor.mobility,"step",id);
    }
  }
});

test("backward BD spends more boost and an aligned stick extends an inertia jump", () => {
  const arena = {radius:400, P1Spawn:[0,0,0], EnemySpawn:[200,0,0]};
  for (const id of ["melody","knight_x","polearm_z"]) {
    function dash(direction) {
      const w = new Match(data,[id,"rin"],arena), [a] = w.f;
      w.tick([{x:direction,held:{boost:true}}]);
      const cost=a.def.boost_max-a.boost;
      advance(w,25,{x:direction,held:{boost:true}});
      return {cost,speed:Math.abs(a.vel.x)};
    }
    const front=dash(1), back=dash(-1);
    assert.ok(back.cost>front.cost && Math.abs(back.speed/front.speed-.86)<.001,id);
    function distance(stick) {
      const w=new Match(data,[id,"rin"],arena), [a]=w.f;
      w.tick([{z:1,press:["boost"]}]);
      advance(w,11,{z:1});
      const origin=a.pos.z;
      w.tick([{z:stick,press:["jump"]}]);
      for (let frame=0;frame<100 && !a.ground;frame++) w.tick([{z:stick}]);
      assert.ok(a.ground,id);
      return a.pos.z-origin;
    }
    const [neutral, slight, half, full]=[0,.1,.5,1].map(distance);
    assert.ok(neutral<slight && slight<half && half<full,id);
    assert.ok(full>neutral*1.15,id);
  }
});

test("Step pays a premium over a lateral BD and cuts guidance only when the cost is available", () => {
  for(const id of ["dual_k","rin","melody","mecha_s"]){
    const dash=match([id,"caster_a"]);
    dash.tick([{z:1,press:["boost"]}]);
    const cost=dash.f[0].def.boost_max-dash.f[0].boost+4;
    for(const fuel of [cost-1,cost,cost+1]){
      const w=match([id,"caster_a"]),[a]=w.f;
      a.pos.y=5;a.ground=false;
      a.boost=fuel;
      w.tick([{z:1,press:["step"]}]);
      assert.equal(a.trackEpoch,fuel>=cost ? 1 : 0,id);
      assert.equal(a.boost,fuel>=cost ? fuel-cost : fuel,id);
    }
  }
});
