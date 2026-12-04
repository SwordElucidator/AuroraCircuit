import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildPlumes, placePlumes } from "../web/boost-plume.js";
import { buildMobilityFx, placeMobilityFx, recordStep, startMobilityFx } from "../web/mobility-fx.js";
import {
  anchorImpact,
  applyImpactKick,
  buildImpact,
  placeImpact,
  triggerImpact,
} from "../web/hit-impact.js";
import { buildGear, placeGear } from "../web/held-gear.js";
import { mountIronAngel, alignCannons } from "../web/rose-mecha.js";
import { Box3, Group, Line3, PerspectiveCamera, Sprite, Vector2, Vector3 } from "three";
import { prepare, Match, v } from "../web/combat.js";
import { dispatch, advanceWeapons } from "../web/weapons.js";
import { arenas } from "../web/arena-layouts.js";
import { slideAgainstCover } from "../web/arena-collision.js";
import { View } from "../web/view.js";
import { FighterMotion } from "../web/fighter-motion.js";
import { fighterPalette, fighterTint } from "../web/fighter-material.js";
import { buildShadow, placeShadow } from "../web/fighter-shadow.js";
import { poseFighter, rigFor } from "../web/choreography.js";
import { buildSkillFx, placeSkillFx, buildPressureWave, placePressureWave } from "../web/skill-fx.js";
import { actionPhase, contactMove, motionFor } from "../web/move-style.js";
import {
  attackCue,
  showCue,
  weaponArt,
  placeWeapon,
} from "../web/weapon-art.js";

const data = prepare(
  JSON.parse(
    readFileSync(new URL("../assets/game-data.json", import.meta.url)),
  ),
);
const forms = ["caster_a", "dual_k", "polearm_z", "knight_x", "pyro_f", "mecha_s_human", "mecha_s_mecha"];
const characterId = form => form.startsWith("mecha_s") ? "mecha_s" : form;

test("Lily's airborne blast raises dust only where its expanding radius reaches the floor", () => {
  const s = {type:"blast", pos:v(4,13,-2), radius:6, age:7, m:data.roster.mecha_s.moves.special_shot};
  const obj = weaponArt(s,5);
  const {ball,front} = obj.userData.blast;
  placeWeapon(obj,s);
  assert.ok(obj.position.equals(s.pos));
  assert.equal(ball.scale.x,6);
  assert.equal(front.visible,false);
  s.radius=10;
  s.age=21;
  placeWeapon(obj,s);
  assert.equal(front.visible,true);
  assert.equal(front.scale.x,6);
  assert.ok(Math.abs(obj.position.y+front.position.y-5)<.05);
  assert.equal(ball.material.uniforms.age.value,21/s.m.blast_ticks);
  assert.equal(front.material.uniforms.age.value,ball.material.uniforms.age.value);
});
const duel = (id, enemy = "dual_k", terrain = {}) =>
  new Match(
    data,
    [id, enemy],
    { radius: 40, P1Spawn: [-8, 0, 0], EnemySpawn: [8, 0, 0] },
    terrain,
  );

test("defensive tells follow the actual guard, armour, paralysis and cancel windows", () => {
  const w=duel("polearm_z"), [a]=w.f, cur=loadRig("polearm_z");
  Object.assign(cur,{skillFx:buildSkillFx(),palette:fighterPalette(),gear:[],muzzles:[]});
  cur.root.add(cur.skillFx.root);
  const fx=cur.skillFx, update=()=>placeSkillFx(cur,a,cur,w);
  fx.root.traverse(mesh=>{
    if (mesh.geometry) assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  });
  a.begin("sub_shot");
  a.frame=a.move.counter_window_end;
  update();
  assert.ok(fx.guard.visible);
  a.riposteAt=a.time;
  update();
  assert.ok(!fx.guard.visible);
  a.riposteAt=-Infinity;
  a.frame++;
  update();
  assert.ok(!fx.guard.visible);
  a.move=null;
  a.begin("special_melee");
  a.frame=a.move.super_armor_start_tick-1;
  update();
  assert.equal(cur.palette.skillRim.value.w,0);
  a.frame++;
  update();
  assert.ok(cur.palette.skillRim.value.w>.5 && fx.glint.visible);
  a.move=null;
  update();
  assert.equal(cur.palette.skillRim.value.w,0);
  assert.ok(!fx.root.visible && !fx.glint.visible);
  cur.paralyzedUntil=a.time+10;
  cur.paralyzedAt=a.time;
  a.stun=15;
  update();
  assert.ok(fx.bind.visible);
  const binding=fx.bind.material;
  const initialAngle=fx.bind.rotation.y;
  a.time+=8;
  cur.thunderBind=true;
  update();
  assert.equal(fx.bind.position.y,1);
  assert.ok(Math.abs(fx.bind.rotation.y-initialAngle-8*.16)<1e-10);
  assert.equal(binding.uniforms.tick.value,8);
  assert.equal(binding.uniforms.cold.value,1);
  assert.ok(binding.uniforms.strength.value>0 && binding.uniforms.strength.value<1);
  placeSkillFx(cur,a,cur,w,a,true);
  assert.equal(binding.uniforms.tick.value,0);
  assert.equal(fx.bind.rotation.y,0);
  assert.equal(fx.bind.scale.x,1);
  a.frozen=2;
  update();
  assert.ok(fx.frost.visible && !fx.bind.visible);
  a.frozen=0; a.time+=2;
  update();
  assert.ok(!fx.bind.visible);
});

test("flank charge ports mark the terrain-clipped beam origins and pressure marks the full release radius", () => {
  const cur=loadRig("caster_a"), w=duel("caster_a","dual_k",{clip:(_p,_d,dist)=>Math.min(1.9,dist)});
  Object.assign(cur,{skillFx:buildSkillFx(),palette:fighterPalette(),gear:[],muzzles:[]});
  cur.root.add(cur.skillFx.root);
  const [a,b]=w.f;
  a.move=a.kit.sub_shot.branch;
  a.frame=a.move.startup_ticks-1;
  cur.root.position.copy(a.pos);
  poseFighter(cur,a);
  placeSkillFx(cur,a,cur,w);
  const ports=cur.skillFx.emitters.map(p=>{
    assert.ok(p.visible);return p.getWorldPosition(v());
  });
  a.frame++;
  dispatch(w,a,b,a.move);
  for (const [i,ray] of w.weapons.entries()) assert.ok(ports[i].distanceTo(ray.pos)<1e-7);
  placeSkillFx(cur,a,cur,w);
  assert.ok(cur.skillFx.emitters.every(p=>!p.visible));
  const pulse=buildPressureWave(a.pos,4.4,56);
  assert.ok(placePressureWave(pulse,56));
  assert.equal(pulse.mesh.scale.x,4.4);
  const initial=pulse.front.scale.x;
  assert.ok(placePressureWave(pulse,65) && pulse.front.scale.x>initial);
  assert.equal(placePressureWave(pulse,75),false);
});

test("mirror fighters have independent status colours and a fading flash keeps its hue", () => {
  const actor = { awake: 0, frozen: 0 };
  const left = fighterPalette(data.roster.dual_k);
  const right = fighterPalette(data.roster.dual_k);
  fighterTint(left, actor, { kind: "hit" }, 1);
  const peak = left.stateTint.value.clone();
  fighterTint(left, actor, { kind: "hit" }, 0.25);
  const fade = left.stateTint.value;
  assert.deepEqual(fade.toArray().slice(0, 3), peak.toArray().slice(0, 3));
  assert.equal(fade.w, peak.w / 4);
  assert.equal(right.stateTint.value.w, 0);
  actor.frozen = 10;
  fighterTint(right, actor, {}, 0);
  assert.ok(right.stateTint.value.z > right.stateTint.value.x);
  fighterTint(left, actor, { kind: "armor" }, 1);
  assert.ok(left.stateTint.value.y > peak.y);
});
const terrainFor = (s) =>
  Object.assign(Object.create(View.prototype), {
    floorBase: 0,
    solids: s.cover.map(
      ([x, z, w, d, h]) =>
        new Box3(v(x - w / 2, 0, z - d / 2), v(x + w / 2, h, z + d / 2)),
    ),
  });

test("all eight authored arenas have clear opposing spawns, fair cover, landable tops and blocking walls", () => {
  assert.equal(Object.keys(arenas).length, 8);
  const layouts = new Set();
  for (const [id, s] of Object.entries(arenas)) {
    layouts.add(JSON.stringify(s.cover));
    const terrain = terrainFor(s),
      start = v(...s.P1Spawn).add(v(0, 1, 0)),
      end = v(...s.EnemySpawn).add(v(0, 1, 0)),
      ray = end.clone().sub(start);
    const dist = ray.length();
    assert.equal(terrain.clip(start, ray.normalize(), dist), dist, id);
    for (const [x, z, w, d, h] of s.cover) {
      assert.ok(
        s.cover.some(
          (b) =>
            b[0] === -x &&
            b[1] === -z &&
            b[2] === w &&
            b[3] === d &&
            b[4] === h,
        ),
        id,
      );
      assert.ok(
        Math.hypot(Math.abs(x) + w / 2, Math.abs(z) + d / 2) < s.radius,
      );
      assert.equal(terrain.height(v(x, h, z), v(x, h + 0.3, z)), h, id);
      assert.equal(terrain.height(start, start), 0);
    }
  }
  assert.equal(layouts.size, 8);
});
test("fast diagonal moves stop on the first face, slide tangentially, and clear cover from above", () => {
  const wall = [new Box3(v(-1, 0, -4), v(1, 2, 4))];
  const end = v(10, 0, 3);
  slideAgainstCover(wall, v(-10, 0, 0), end);
  assert.ok(Math.abs(end.x + 1.32) < 1e-8);
  assert.ok(Math.abs(end.z - 3) < 1e-8);
  const up = v(10, 2.1, 3);
  slideAgainstCover(wall, v(-10, 2.1, 0), up);
  assert.equal(up.x, 10);
});
test("blink preserves the caster's height, cannot cross cover or bypass broken tracking", () => {
  const terrain = terrainFor({ cover: [[0, 0, 2, 5, 4]] }),
    w = duel("dual_k", "pyro_f", terrain),
    [a, b] = w.f;
  const m = a.kit.special_melee;
  b.pos.y = 3;
  a.vel.x = 30;
  dispatch(w, a, b, m);
  assert.ok(a.pos.x < -1);
  assert.equal(a.pos.y, 0);
  assert.equal(a.vel.x, 0);
  assert.ok(w.events.find((e) => e.type === "active").pos.equals(a.pos));
  b.broken = 10;
  a.pos.copy(a.spawn);
  dispatch(w, a, b, m);
  assert.ok(a.pos.equals(a.spawn));
});
test("Selene's retreat deploys two flankers, two roamers and ranged rounds that cannot trigger a melee counter", () => {
  const w = duel("caster_a", "polearm_z"),
    [a, b] = w.f;
  const m = a.kit.special_melee;
  a.launchDir = a.face.clone();
  dispatch(w, a, b, m);
  for (let i = 0; i <= 15 + m.funnel_volley_interval_ticks; i++)
    advanceWeapons(w);
  const bots = w.weapons.filter((s) => s.type === "funnel"),
    shots = w.weapons.filter((s) => s.type === "bolt");
  assert.equal(bots.length, 4);
  assert.equal(shots.length, 4);
  assert.ok(bots[0].pos.distanceTo(bots[2].pos) > 0.05);
  b.begin("sub_shot");
  b.frame = 15;
  const s = shots[0];
  s.pos.copy(b.pos).add(v(0, 1, 0));
  w.weapons = [s];
  advanceWeapons(w);
  assert.ok(b.hp < b.def.hp_max);
  assert.equal(a.stun, 0);
  assert.equal(a.stop, 0);
  assert.ok(!contactMove(m));
});
test("boost cancel discards unfired burst shots; a hitstop holds the remaining cadence", () => {
  const w = duel("caster_a"),
    [a] = w.f;
  a.begin("main_shot");
  for (let i=0;i<a.move.startup_ticks;i++) w.tick();
  assert.equal(w.weapons.filter((s) => s.type === "pending").length, 2);
  a.stop = 8;
  for (let i = 0; i < 8; i++) {
    w.tick();
    assert.ok(!w.events.some((e) => e.type === "fire"));
  }
  w.tick([{ press: ["boost"] }, {}]);
  assert.equal(a.move,a.kit.main_shot);
  for(let t=0;t<3;t++)w.tick();
  assert.ok(w.events.some(e=>e.type==="dash"));
  assert.ok(!w.weapons.some((s) => s.type === "pending"));
  for (let i = 0; i < 16; i++) {
    w.tick();
    assert.ok(!w.events.some((e) => e.type === "fire"));
  }
});
test("configured impact beams produce exactly one splash during repeated damage ticks", () => {
  for (const id of ["polearm_z", "knight_x"]) {
    const w = duel(id),
      [a, b] = w.f;
    b.pos.set(a.pos.x + 2, 0, 0);
    a.begin("special_shot");
    let waves = 0,
      hits = 0;
    for (let i = 0; i < 110; i++) {
      w.tick();
      waves += w.events.filter((e) => e.type === "wave").length;
      hits += w.events.filter((e) => e.delivery === "beam").length;
    }
    assert.ok(hits > 0, id);
    assert.equal(waves, 1, id);
  }
});
test("a blocked rush cannot hit through the wall; counter stops the attacker's active move", () => {
  const terrain = terrainFor({ cover: [[0, 0, 0.55, 6, 3]] }),
    w = duel("polearm_z", "polearm_z", terrain),
    [a, b] = w.f;
  a.pos.x = -1;
  b.pos.x = 1;
  a.begin("special_melee");
  for (let i = 0; i < 32; i++) w.tick();
  assert.equal(b.hp, b.def.hp_max);
  assert.ok(a.pos.x < 0);
  b.begin("sub_shot");
  b.frame = 12;
  a.begin("melee");
  assert.equal(w.hit(a, b, a.move), false);
  assert.equal(a.move, null);
});

// Read actual bind transforms from every shipped GLB, including the alternative mecha rig.
function loadRig(id) {
  const mecha = id === "mecha_s_mecha";
  const raw = readFileSync(
    new URL("../assets/fighters/" + (mecha ? "iron_angel" : id) + ".glb", import.meta.url),
  );
  const doc = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)));
  const nodes = doc.nodes.map((node) => {
    const o = new Group();
    o.name = node.name;
    if (node.matrix) {
      o.matrix.fromArray(node.matrix);
      o.matrix.decompose(o.position, o.quaternion, o.scale);
    }
    if (node.translation) o.position.fromArray(node.translation);
    if (node.rotation) o.quaternion.fromArray(node.rotation);
    if (node.scale) o.scale.fromArray(node.scale);
    return o;
  });
  doc.nodes.forEach((obj, i) =>
    obj.children?.forEach((k) => nodes[i].add(nodes[k])),
  );
  const root = new Group(),
    body = new Group(),
    model = new Group();
  doc.scenes[doc.scene || 0].nodes.forEach((i) => model.add(nodes[i]));
  root.add(body);
  body.add(model);
  if (mecha) mountIronAngel(model);
  return { root, body, model, rig: rigFor(model, id) };
}
test("Rin swings both arms with the sword sheathed and reaches for it on the draw", () => {
  const cur = loadRig("rin"), w = duel("rin"), [a] = w.f;
  cur.gear = buildGear(cur.root, cur.model, "rin");
  const [sword] = cur.gear;
  const socket = cur.model.getObjectByName("RinSayaMount");
  assert.equal(socket.parent, cur.rig.hips);
  assert.equal(sword.sheathed.parent, socket);
  const [right,left] = [1,5].map(i => cur.rig.limbs[i].tip);
  function sample() {
    cur.root.position.copy(a.pos);
    poseFighter(cur,a);
    placeGear(cur,a);
    assert.notEqual(sword.group.visible, sword.sheathed.visible);
    const hilt = sword.sheathed.getWorldPosition(v());
    return [right,left].map(hand => hand.getWorldPosition(v()).sub(hilt));
  }
  w.tick();
  const idle = sample();
  assert.ok(idle.every(hand => hand.length()>.23 && hand.y<-.15));
  const swings = [[],[]];
  for (let t=0;t<90;t++) {
    w.tick([{x:1},{}]);
    const hands = sample();
    if (t>20) hands.forEach((hand,i)=>swings[i].push(hand.dot(a.face)));
  }
  for (const steps of swings) assert.ok(Math.max(...steps)-Math.min(...steps)>.15);
  for (let t=0;t<30;t++) w.tick();
  w.tick([{press:["special_melee"]},{}]);
  while (a.frame<4) w.tick();
  assert.ok(sample()[0].length()<.06);
  while (a.frame<a.move.startup_ticks) w.tick();
  sample();
  assert.ok(sword.group.visible && socket.visible);
  while (a.move) w.tick();
  assert.ok(sample().every(hand => hand.length()>.23 && hand.y<-.15));
  assert.ok(sword.sheathed.visible);
});

test("Iron Angel extends the striking boot ahead of the hip and opposite boot in the meteor kick", () => {
  const w=duel("mecha_s"), a=w.f[0], cur=loadRig("mecha_s_mecha");
  Object.assign(cur,{skillFx:buildSkillFx(),palette:fighterPalette(),gear:[],muzzles:[]});
  cur.root.add(cur.skillFx.root);
  a.transform(true);
  a.begin("special_melee");
  a.ground=false;
  const [hip,boot,trailing]=[cur.rig.limbs[2].bone,cur.rig.limbs[3].tip,cur.rig.limbs[7].tip];
  const projection=(node)=>node.getWorldPosition(v()).sub(hip.getWorldPosition(v())).dot(a.face);
  a.frame=a.move.startup_ticks-6;
  poseFighter(cur,a);
  const tucked=projection(boot);
  a.frame=a.move.startup_ticks+8;
  poseFighter(cur,a);
  const extended=projection(boot);
  assert.ok(extended>.40 && extended-tucked>.20 && extended-projection(trailing)>.50,
    JSON.stringify({extended,tucked,trailing:projection(trailing)}));
  a.vel.copy(a.launchDir).multiplyScalar(110);
  placeSkillFx(cur,a,cur,w);
  const plume=cur.skillFx.meteor;
  assert.ok(plume.visible && plume.scale.z===1);
  assert.ok(plume.getWorldPosition(v()).distanceTo(boot.getWorldPosition(v()))<.001);
  const fx=buildImpact(), camera=new PerspectiveCamera(60,1,.1,100);
  camera.position.z=12;
  camera.updateMatrixWorld();
  const hit={kind:"knockdown",delivery:"contact",move:a.move,direction:a.launchDir,pos:w.f[1].pos};
  triggerImpact(fx,hit,40);
  placeImpact(fx,40,camera,720);
  assert.ok(fx.kickRings[0].visible && !fx.kickRings[1].visible);
  placeImpact(fx,46,camera,720);
  assert.ok(fx.kickRings[1].visible && fx.kickRings[0].scale.x>fx.kickRings[1].scale.x);
  triggerImpact(fx,{...hit,move:{}},65);
  placeImpact(fx,65,camera,720);
  assert.ok(fx.kickRings.every(r=>!r.visible));
  a.move=null;
  placeSkillFx(cur,a,cur,w);
  assert.ok(!plume.visible);
});
test("all 128 move resources pose their own rig; attack peaks align with active entry and sampling a held frame is stable", () => {
  let count = 0;
  for (const [id, ch] of Object.entries(data.roster)) {
    for (const [alt, set] of [
      [false, ch.moves],
      [true, ch.mecha],
    ]) {
      if (!Object.keys(set).length) continue;
      const rid =
        id !== "mecha_s" ? id : alt ? "mecha_s_mecha" : "mecha_s_human";
      const cur = loadRig(rid),
        a = duel(id).f[0];
      assert.ok(cur.rig.limbs.every(Boolean));
      cur.root.position.copy(a.pos);
      a.ground = true;
      const cue = attackCue(),
        poses = [];
      for (const m of Object.values(set)) {
        count++;
        a.move = m;
        a.frame = m.startup_ticks;
        assert.equal(actionPhase(m, a.frame).strike, 1, m.move_id);
        poseFighter(cur, a);
        const hands = () =>
          ["RightHand", "LeftHand"].flatMap((n) =>
            cur.model
              .getObjectByName(n)
              .getWorldPosition(new Vector3())
              .toArray(),
          );
        const first = hands();
        poseFighter(cur, a);
        assert.ok(
          hands().every(
            (x, i) => Number.isFinite(x) && Math.abs(x - first[i]) < 0.0001,
          ),
          rid,
        );
        if (["melee", "melee_2", "melee_3"].includes(m.move_id))
          poses.push(first.map((n) => n.toFixed(2)).join(","));
        showCue(cue, a, motionFor(rid, m), contactMove(m));
        if (m.directional_dash && !m.dash_multi_hit)
          assert.ok(!cue.children[0].visible && !cue.children[1].visible);
      }
      assert.equal(new Set(poses).size, 3, rid);
    }
  }
  assert.equal(count, 128);
});
test("beam art matches the actual segment for each barrel and payload silhouettes follow weapon resources", () => {
  const w = duel("mecha_s"),
    [a, b] = w.f;
  a.transform(true);
  a.begin("special_shot");
  a.frame = a.move.startup_ticks;
  dispatch(w, a, b, a.move);
  advanceWeapons(w);
  assert.equal(w.weapons.length, 2);
  assert.ok(w.weapons[0].pos.distanceTo(w.weapons[1].pos) > 0.6);
  const rig = loadRig("mecha_s_mecha");
  rig.root.position.copy(a.pos);
  rig.root.rotation.y = Math.atan2(a.face.x, a.face.z);
  poseFighter(rig, a, w.weapons);
  const sockets = ["RightMuzzle", "LeftMuzzle"].map((name) =>
    rig.model.getObjectByName(name),
  );
  alignCannons(sockets, w.weapons);
  sockets.forEach((socket, i) => {
    const beam = w.weapons[i];
    assert.ok(socket.getWorldPosition(v()).distanceTo(beam.pos) < 1e-6);
    const sleeve = beam.pos.clone().addScaledVector(beam.dir, -.16);
    const forearm = rig.rig.limbs[i * 4 + 1];
    const wrist = forearm.tip.getWorldPosition(v());
    assert.ok(wrist.distanceTo(sleeve) < .10, "the firing sleeve must touch its gauntlet");
    const axis = wrist.clone().sub(forearm.bone.getWorldPosition(v())).normalize();
    assert.ok(axis.dot(beam.dir) > .60, "the elbow must brace the cannon from behind");
  });
  for (const s of w.weapons) {
    const mesh = weaponArt(s);
    placeWeapon(mesh, s);
    mesh.updateWorldMatrix(true, false);
    const start = mesh.localToWorld(v(0, -0.5, 0)),
      end = mesh.localToWorld(v(0, 0.5, 0));
    assert.ok(start.distanceTo(s.pos) < 1e-5);
    assert.ok(
      end.distanceTo(s.pos.clone().addScaledVector(s.dir, s.length)) < 1e-5,
    );
  }
  for (const [id, k, style] of [
    ["pyro_f", "charge_shot", "lance"],
    ["dual_k", "sub_shot", "blade"],
    ["mecha_s", "charge_shot", "rose"],
    ["dual_k", "special_shot", "crescent"],
  ]) {
    const m = data.roster[id].moves[k];
    assert.equal(
      weaponArt({ type: "bolt", m, index: 0 }).userData.shape,
      style,
    );
  }
});

test("locked forward, backward and side steps, BD, inertia jump and landing produce distinct repeatable leg poses", () => {
  for (const id of forms) {
    const cur = loadRig(id),
      a = duel(characterId(id)).f[0];
    a.face.set(0, 0, 1);
    const poses = new Set();
    for (const [mode, vx, vz, onGround, land] of [
      ["free", 0, 7, true, 0],
      ["free", 0, -7, true, 0],
      ["free", 7, 0, true, 0],
      ["free", -7, 0, true, 0],
      ["step", 21, 0, true, 0],
      ["bd", 0, 21, false, 0],
      ["inertiaJump", 0, 15, false, 0],
      ["free", 0, 0, true, 8],
    ]) {
      a.mobility = mode;
      a.motionFrame = 6;
      a.ground = onGround;
      a.land = land;
      a.landingLength = 10;
      a.gaitCycle = 0.17;
      a.gaitSpeed = onGround && !land && mode === "free" ? 1 : 0;
      a.vel.set(vx, mode === "inertiaJump" ? 9 : 0, vz);
      cur.root.position.copy(a.pos);
      const sample = () => {
        poseFighter(cur, a);
        return cur.rig.feet
          .flatMap((b) =>
            b
              .getWorldPosition(v())
              .toArray()
              .map((n) => n.toFixed(4)),
          )
          .join(" ");
      };
      const feet = sample();
      assert.equal(sample(), feet, id);
      assert.ok(!poses.has(feet), id + " " + mode + " " + vx + " " + vz);
      poses.add(feet);
    }
  }
});

test("four air headings, rising, falling and directional flinches read differently on human and mecha skeletons", () => {
  for (const id of forms) {
    const cur = loadRig(id),
      w = duel(characterId(id)),
      [a, b] = w.f;
    a.face.set(0, 0, 1);
    a.ground = false;
    a.flightBlend = 1;
    const capture = () => {
      poseFighter(cur, a);
      return [
        ...cur.rig.feet,
        ...cur.rig.limbs
          .filter((_, i) => i === 1 || i === 5)
          .map((l) => l.bone),
      ]
        .flatMap((b) =>
          b
            .getWorldPosition(v())
            .toArray()
            .map((n) => n.toFixed(4)),
        )
        .join(" ");
    };
    const poses = new Set();
    for (const [x, y, z] of [
      [0, 0, 8],
      [0, 0, -8],
      [8, 0, 0],
      [-8, 0, 0],
      [0, 8, 0],
      [0, -8, 0],
    ]) {
      a.vel.set(x, y, z);
      const pose = capture();
      assert.equal(capture(), pose);
      poses.add(pose);
    }
    assert.equal(poses.size, 6, id);
    const flinches = new Set();
    for (const direction of [
      v(1, 0, 0),
      v(-1, 0, 0),
      v(0, 0, 1),
      v(0, 0, -1),
    ]) {
      w.hit(b, a, { ...b.kit.main_shot, down_value: 0 }, "shot", direction);
      const impact = capture();
      flinches.add(impact);
      while (a.stop) w.tick();
      for (let i = 0; i < 8; i++) w.tick();
      assert.notEqual(capture(), impact);
    }
    assert.equal(flinches.size, 4, id);
  }
});

test("Lily's rose whip stays in her hand, extends on the active frame and curls back at rest", () => {
  const cur = loadRig("mecha_s_human"),
    a = duel("mecha_s").f[0];
  cur.gear = buildGear(cur.root, cur.model, cur.rig.id);
  const [whip] = cur.gear;
  const length = () => {
    poseFighter(cur, a);
    placeGear(cur, a);
    assert.ok(
      whip.group
        .getWorldPosition(v())
        .distanceTo(whip.hand.getWorldPosition(v())) < 1e-6,
    );
    return whip.links[0]
      .getWorldPosition(v())
      .distanceTo(whip.links.at(-1).getWorldPosition(v()));
  };
  const rest = length();
  a.begin("melee");
  a.frame = a.move.startup_ticks;
  const reach = length();
  assert.ok(reach > rest + 0.45);
  assert.equal(length(), reach);
  a.move = null;
  assert.equal(length(), rest);
  // The finish camera can brake a pilot who was already idle.
  a.poseTransition = {from: Object.assign(Object.create(a), {beams: []}), duration: 4};
  assert.ok(Math.abs(length() - rest) < 1e-8);
});

test("Lily's ready stance stacks the head above the hips, frees the off hand and staggers the feet", () => {
  const cur = loadRig("mecha_s_human"), a = duel("mecha_s").f[0];
  a.face.set(0,0,1);
  const p = name => cur.model.getObjectByName(name).getWorldPosition(v());
  for (const time of [0, 32, 62, 98]) {
    a.time = time;
    poseFighter(cur,a);
    const head = p("Head"), hips = p("Hips");
    assert.ok(Math.abs(head.z - hips.z) < .18 * (head.y - hips.y));
    assert.ok(Math.abs(p("headfront").sub(head).normalize().y) < .10);
    assert.ok(p("LeftHand").y < p("LeftArm").y - .18);
    assert.ok(p("LeftFoot").z - p("RightFoot").z > .12);
  }
});

test("Lily leans into a run, alternates her hands and brakes back into her ready stance", () => {
  const cur = loadRig("mecha_s_human"), world = duel("mecha_s"), [actor] = world.f;
  const point = name => cur.model.getObjectByName(name).getWorldPosition(v());
  const along = (offset) => offset.dot(actor.face);
  const legLength = cur.rig.legLengths[0].reduce((sum, n) => sum+n, 0);
  const hands = [];
  actor.face.set(1,0,0);
  let lastPitch;
  for (let tick = 0; tick < 110; tick++) {
    world.tick([tick > 6 && tick < 85 ? {x:1} : {}, {}]);
    cur.root.position.copy(actor.pos);
    poseFighter(cur, actor);
    const torso = point("LeftArm").lerp(point("RightArm"), .5).sub(point("Hips"));
    const pitch = Math.atan2(along(torso), torso.y) * 180 / Math.PI;
    if (tick > 25 && tick < 85) {
      assert.ok(pitch > 12 && pitch < 23, "shoulders over support foot");
      const split = along(point("LeftFoot").sub(point("RightFoot")));
      assert.ok(Math.abs(split) < 1.35 * legLength, "compact reach");
      hands.push(along(point("LeftHand").sub(point("RightHand"))));
    }
    if (tick > 103) assert.ok(Math.abs(pitch) < 3, "upright after stopping");
    if (lastPitch !== undefined) assert.ok(Math.abs(pitch-lastPitch) < 4, "smooth weight transfer");
    lastPitch = pitch;
  }
  assert.ok(Math.min(...hands) < -.15 && Math.max(...hands) > .15);
});

test("boot and binder exhaust stays at both outlets, trails the world velocity during a pivot and fades in coast", () => {
  for (const id of forms) {
    const cur = loadRig(id),
      w = duel(characterId(id)),
      [a] = w.f;
    const sockets = cur.rig.binders.length
      ? cur.rig.binders.map((b) => b.userData.outlet)
      : cur.rig.feet;
    cur.plumes = buildPlumes(cur.root, sockets);
    a.face.set(1, 0, 0);
    a.vel.set(0, 0, 16);
    a.thrust = 1;
    a.ground = false;
    cur.root.position.copy(a.pos);
    poseFighter(cur, a);
    placePlumes(cur, a);
    const length = cur.plumes[0].plume.scale.z;
    for (const { socket, plume } of cur.plumes) {
      assert.ok(plume.visible);
      const origin = plume.getWorldPosition(v()),
        end = plume.localToWorld(v(0, 0, 1));
      assert.ok(origin.distanceTo(socket.getWorldPosition(v())) < 0.08);
      assert.ok(end.sub(origin).normalize().z < -0.95);
    }
    a.thrust = 0.2;
    placePlumes(cur, a);
    assert.ok(cur.plumes[0].plume.scale.z < length * 0.22);
    a.thrust = 0;
    placePlumes(cur, a);
    assert.ok(cur.plumes.every((s) => !s.plume.visible));
  }
});

test("a step traces simulation positions across skipped draws, tapers at the origin and expires during braking", () => {
  const w = duel("dual_k"), [a] = w.f, fx = buildMobilityFx(new Sprite());
  const origin = a.pos.clone();
  for (let i = 0; i < 7; i++) {
    recordStep(fx, a, w.frame);
    w.tick([i ? {} : { z: 1, press: ["step"] }, {}]);
    for (const e of w.events) if (e.type === "step") startMobilityFx(fx, e);
  }
  placeMobilityFx(fx, a, w.frame);
  assert.ok(fx.sweep.visible && !fx.flare.visible);
  const { position, color } = fx.sweep.geometry.attributes;
  const first = v().fromBufferAttribute(position, 1);
  const last = v().fromBufferAttribute(position, position.count * 7 / 13 + 1);
  assert.ok(first.setY(0).distanceTo(origin) < .001);
  assert.ok(last.setY(0).distanceTo(a.pos) < .001);
  assert.equal(color.getW(1), 0);
  assert.ok(color.getW(10) > 0);
  for (let i = 0; i < 10; i++) {
    recordStep(fx, a, w.frame);
    w.tick([{}, {}]);
  }
  placeMobilityFx(fx, a, w.frame);
  assert.equal(fx.sweep.visible, false);
  w.tick([{ z: -1, press: ["boost"] }, {}]);
  startMobilityFx(fx, w.events.find(e => e.type === "dash"));
  placeMobilityFx(fx, a, w.frame);
  assert.ok(fx.flare.visible && fx.glint.visible && !fx.sweep.visible);
  assert.ok(v(0, 0, 1).applyQuaternion(fx.flare.quaternion).dot(a.impulse) < 0);
  a.cloak = 1;
  placeMobilityFx(fx, a, w.frame);
  assert.ok(fx.root.children.every(piece => !piece.visible));
});

test("the active viewport gets the dash lens and projects its reticle through it; controls and idle seats use their own camera", () => {
  const w = duel("dual_k"), [a,b] = w.f;
  const state = () => ({ camera: new PerspectiveCamera(46, 1, .12, 650),
    heading: v(), look: v(), mobilityLens: new Vector2() });
  const seats = [state(), state()];
  let rendered;
  const view = Object.assign(Object.create(View.prototype), { cameras: seats, solids: [],
    reducedMotion: {matches: false}, renderCamera: seats[0].camera.clone(),
    models: w.f.map(() => ({impact: buildImpact()})),
    renderer: {render: (_, lens) => { rendered = lens; }},
  });
  const draw = (slot, subject, target, snap = false) =>
    view.drawPerspective(seats[slot], subject, target, 1/60, w.frame, 480, 540, snap);
  w.tick([{x: 1, held: {boost: true}}, {}]);
  const reticle = draw(0, a, b, true);
  assert.equal(rendered.fov,48.9);
  assert.equal(seats[0].mobilityLens.y, 0);
  assert.ok(reticle.distanceTo(b.pos.clone().add(v(0,1,0)).project(rendered)) < 1e-9);
  assert.equal(view.cameraFor(0).fov, 46);
  draw(1, b, a, true);
  assert.equal(rendered, view.cameraFor(1));
  view.reducedMotion.matches = true;
  draw(0, a, b);
  assert.equal(rendered, view.cameraFor(0));
  assert.equal(seats[0].mobilityLens.lengthSq(), 0);
  view.reducedMotion.matches = false;
  w.tick([{}, {z: 1, press: ["step"]}]);
  draw(1, b, a, true);
  const launchRoll = seats[1].mobilityLens.y;
  assert.ok(Math.abs(launchRoll) > .001 && Math.abs(launchRoll) <= .011);
  assert.equal(rendered.fov, 46);
  for (let i = 0; i < 15; i++) {
    w.tick([{},{}]); draw(1, b, a);
    assert.ok(seats[1].mobilityLens.y * launchRoll >= 0, "braking returns to level without overshoot");
  }
  assert.ok(Math.abs(seats[1].mobilityLens.y) < Math.abs(launchRoll) * .15);
  for (let i = 0; i < 30; i++) { w.tick([{},{}]); draw(1, b, a); }
  assert.equal(rendered, view.cameraFor(1));
});

test("ground stagger compresses then releases the knees on every rig while the supporting foot stays grounded", () => {
  for (const form of forms) {
    const cur = loadRig(form), w = duel(characterId(form)), [a, b] = w.f;
    a.face.set(0,0,1);
    w.hit(b, a, {...b.kit.main_shot, hitstun_ticks_override: 36}, "shot", v(1,0,0));
    const sample = () => {
      poseFighter(cur, a);
      const [thigh, shin] = cur.rig.limbs.slice(2,4);
      const axis = limb => limb.tip.getWorldPosition(v()).sub(limb.bone.getWorldPosition(v()));
      return {hip:cur.rig.hips.getWorldPosition(v()).y, bend:axis(thigh).angleTo(axis(shin)),
        sole:Math.min(...cur.rig.feet.map(foot => foot.getWorldPosition(v()).y)) - cur.rig.soles};
    };
    while (a.stop || a.time - a.reactionAt < 7) w.tick();
    const loaded = sample();
    while (a.stun > 3) w.tick();
    const released = sample();
    assert.ok(released.hip > loaded.hip + .025, form + " hip " + JSON.stringify([loaded,released]));
    assert.ok(loaded.bend > released.bend + .15, form + " knee flexion");
    assert.ok(Math.max(Math.abs(loaded.sole),Math.abs(released.sole)) < .002, form + " support");
  }
});
test("flinches snap on contact, hold through hitstop and settle before control returns on every rig", () => {
  for (const id of Object.keys(data.roster)) {
    const forms = id === "mecha_s" ? ["mecha_s_human", "mecha_s_mecha"] : [id];
    for (const form of forms) {
      const cur = loadRig(form),
        w = duel(id),
        [victim, attacker] = w.f;
      victim.face.set(0, 0, 1);
      victim.intervalCooldown=150; // Exercise the flinch after a spatial guard has been spent.
      w.hit(attacker, victim, attacker.kit.main_shot, "shot", v(1, 0, 0));
      const roll = () => {
        poseFighter(cur, victim);
        return cur.body.rotation.z;
      };
      const impact = roll();
      assert.ok(impact < -0.6, form);
      while (victim.stop) {
        w.tick();
        assert.equal(roll(), impact, form);
      }
      while (victim.stun > 6) w.tick();
      assert.ok(roll() < -0.32 && roll() > impact, form);
      while (victim.stun) w.tick();
      assert.ok(Math.abs(roll()) < 0.001, form);
      w.hit(attacker, victim, data.roster.eleanor.moves.main_shot, "shot", v(-1, 0, 0));
      assert.equal(victim.hitKind, "knockdown");
      assert.ok(roll() > 0.7, form);
      for (let i = 0; i < 100 && victim.downLandedAt===null; i++) w.tick();
      for(let i=0;i<8;i++) w.tick();
      assert.ok(roll() > 1.2, form);
    }
  }
});

test("impact flash opens on the same frame at the posed torso, disperses once and stays put", () => {
  const cur = loadRig("dual_k"),
    w = duel("dual_k"),
    [a, b] = w.f;
  cur.root.position.copy(b.pos);
  w.hit(a, b, a.kit.main_shot, "beam", v(1, 0, 0));
  const e = w.events.at(-1),
    fx = buildImpact();
  const camera = new PerspectiveCamera(46, 1.6, 0.12, 200);
  camera.position.set(8, 2, 14);
  camera.lookAt(b.pos);
  camera.updateMatrixWorld();
  triggerImpact(fx, e, e.frame);
  poseFighter(cur, b);
  anchorImpact(fx, cur);
  const shoulderMid = cur.rig.limbs[0].bone
    .getWorldPosition(v())
    .lerp(cur.rig.limbs[4].bone.getWorldPosition(v()), 0.5);
  assert.ok(shoulderMid.distanceTo(fx.at) < 0.22);
  placeImpact(fx, e.frame, camera, 500);
  assert.ok(fx.root.visible && fx.pieces[0].material.opacity === 1);
  const position = fx.root.position.clone(),
    edge = fx.pieces[0].scale.x;
  cur.root.position.x += 3;
  triggerImpact(fx, e, e.frame + 3);
  anchorImpact(fx, cur);
  placeImpact(fx, e.frame + 7, camera, 500);
  assert.ok(fx.root.position.equals(position));
  assert.equal(fx.frame, e.frame);
  assert.ok(fx.pieces[2].material.opacity > fx.pieces[0].material.opacity);
  placeImpact(fx, e.frame + fx.duration, camera, 500);
  assert.equal(fx.root.visible, false);
  triggerImpact(fx, { ...e, kind: "knockdown" }, e.frame + 8);
  anchorImpact(fx, cur);
  placeImpact(fx, fx.frame, camera, 500);
  assert.ok(fx.root.visible && fx.pieces[0].scale.x > 1.6 * edge);
});

test("each fallen form rests its torso and limbs on the platform after a cardinal or diagonal hit", () => {
  for (const id of Object.keys(data.roster)) {
    for (const form of id === "mecha_s"
      ? ["mecha_s_human", "mecha_s_mecha"]
      : [id]) {
      const cur = loadRig(form);
      const unit = cur.rig.legLengths[0].reduce((a, b) => a + b) / 0.85;
      for (const [x, z] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [0.71, -0.71],
      ]) {
        const floor = 2.3,
          w = duel(id, "dual_k", { height: () => floor });
        const [victim, attacker] = w.f;
        victim.pos.y = attacker.pos.y = floor;
        victim.face.set(0, 0, 1);
        victim.intervalCooldown=150;
        w.hit(attacker, victim, data.roster.eleanor.moves.main_shot, "shot", v(x, 0, z));
        for (let t = 0; t < 52; t++) w.tick();
        cur.root.position.copy(victim.pos);
        assert.equal(poseFighter(cur, victim), 1);
        const height = (bone) => (bone.getWorldPosition(v()).y - floor) / unit;
        const hip = height(cur.rig.hips),
          chest = height(cur.rig.chest);
        assert.ok(hip > 0.06 && hip < 0.3, form + " hip " + hip);
        assert.ok(chest > 0.07 && chest < 0.38, form + " chest " + chest);
        for (const bone of [
          ...cur.rig.feet,
          cur.model.getObjectByName("RightHand"),
          cur.model.getObjectByName("LeftHand"),
        ]) {
          const h = height(bone);
          assert.ok(h > 0.02 && h < 0.18, form + " " + bone.name + " " + h);
        }
        const p = cur.rig.hips.getWorldPosition(v());
        poseFighter(cur, victim);
        assert.ok(cur.rig.hips.getWorldPosition(v()).distanceTo(p) < 1e-7);
      }
    }
  }
});

test("airborne knockdown lands only at the platform, settles there, and lifts the weapon and shadow with the get-up", () => {
  const platform = new Box3(v(-12, 0, -2), v(-4, 2.3, 2)),
    floor = platform.max.y;
  const w = duel("polearm_z", "dual_k", { height: () => floor }),
    [a, b] = w.f;
  const cur = loadRig("polearm_z"),
    shadow = buildShadow();
  cur.gear = buildGear(cur.root, cur.model, cur.rig.id);
  a.pos.y = floor + 5;
  a.ground = false;
  a.face.set(0, 0, 1);
  w.hit(b, a, data.roster.eleanor.moves.main_shot, "shot", v(1, 0, 0));
  function sample() {
    cur.root.position.copy(a.pos);
    const prone = poseFighter(cur, a);
    placeShadow(shadow, cur.rig, a, prone, platform, 0);
    placeGear(cur, a, prone);
    return cur.rig.hips.getWorldPosition(v());
  }
  while (!a.ground) {
    assert.equal(a.downLandedAt, null);
    w.tick();
  }
  const landed = sample(),
    touchdown = a.downLandedAt;
  assert.equal(touchdown, a.time);
  // Crossing the contact plane does not teleport the torso to a new pose.
  a.ground = false;
  assert.ok(sample().distanceTo(landed) < 1e-6);
  a.ground = true;
  for (let i = 0; i < 10; i++) w.tick();
  sample();
  assert.equal(touchdown, a.downLandedAt);
  assert.ok(
    Math.abs(shadow.position.y - floor) < 0.02 &&
      shadow.scale.y > shadow.scale.x,
  );
  assert.deepEqual(
    shadow.material.uniforms.bounds.value.toArray(),
    [-12, -2, -4, 2],
  );
  const gear = cur.gear[0];
  assert.ok(
    Math.abs(v(0, 1, 0).applyQuaternion(gear.group.quaternion).y) < 1e-6,
  );
  assert.ok(
    gear.group
      .getWorldPosition(v())
      .distanceTo(gear.hand.getWorldPosition(v())) < 1e-6,
  );
  while (a.down) w.tick();
  sample();
  assert.equal(a.wake, 72);
  assert.equal(shadow.scale.x, shadow.scale.y);
  assert.ok(v(0, 1, 0).applyQuaternion(gear.group.quaternion).y > 0.1);
});

test("at running speed the supporting foot stays near its contact point across all seven rigs", () => {
  for (const id of Object.keys(data.roster)) {
    for (const form of id === "mecha_s"
      ? ["mecha_s_human", "mecha_s_mecha"]
      : [id]) {
      const cur = loadRig(form),
        w = duel(id),
        [a] = w.f;
      if (form === "mecha_s_mecha") a.transform(true);
      let before = null;
      const slips = [];
      for (let tick = 0; tick < 96; tick++) {
        const previousX = a.pos.x;
        w.tick([{ x: 1 }, {}]);
        cur.root.position.copy(a.pos);
        poseFighter(cur, a);
        const feet = cur.rig.feet.map((foot) => foot.getWorldPosition(v()));
        const support = feet[0].y < feet[1].y ? 0 : 1;
        if (tick > 20)
          slips.push(
            Math.abs(feet[support].x - before[support].x) /
              (a.pos.x - previousX),
          );
        before = feet;
      }
      slips.sort((a, b) => a - b);
      assert.ok(
        slips[Math.floor(slips.length / 2)] < 0.23,
        form + " median foot slip " + slips[Math.floor(slips.length / 2)],
      );
    }
  }
});

test("render subframes cover walk, ascent and BD evenly without advancing either fighter", () => {
  for (const command of [{ x: 1 }, { held: { jump: true } }, { x: 1, held: { boost: true } }]) {
    const w = duel("dual_k"), [a] = w.f;
    for (let i = 0; i < 5; i++) w.tick([command, {}]);
    const history = new FighterMotion(a), start = a.pos.clone(), clock = a.time;
    w.tick([command, {}]);
    const end = a.pos.clone(), step = end.distanceTo(start);
    assert.ok(step > 0.04);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const display = history.sample(a, t, false);
      assert.ok(display.pos.distanceTo(start.clone().lerp(end, t)) < 1e-9);
      assert.equal(display.time, clock + t);
      assert.equal(display.move, a.move);
      assert.ok(a.pos.equals(end));
    }
    assert.equal(a.time, clock + 1);
  }
});

test("turn interpolation crosses the angle seam and cuts instantly on warp, hitstop, respawn and form change", () => {
  const [a] = duel("mecha_s").f;
  a.face.set(Math.sin(3.1), 0, Math.cos(3.1));
  const history = new FighterMotion(a);
  a.face.x *= -1;
  assert.ok(history.sample(a, 0.5, false).face.z < -0.9999);
  a.pos.x += 18;
  assert.equal(history.sample(a, 0, true), a);
  a.stop = 4;
  assert.equal(history.sample(a, 0.5, false), a);
  a.stop = 0;
  a.reactionAt = a.time;
  assert.equal(history.sample(a, 0.5, false), a);
  a.dead = 1;
  history.capture(a);
  a.dead = 0;
  assert.equal(history.sample(a, 0.25, false), a);
  history.capture(a);
  a.transform(true);
  assert.equal(history.sample(a, 0.25, false), a);
});

test("running elbows stay under the shoulders and powered flight pivots around the pelvis", () => {
  for (const id of ["dual_k", "caster_a", "polearm_z", "knight_x", "pyro_f", "mecha_s_human", "mecha_s_mecha"]) {
    const cur = loadRig(id);
    const a = duel(id.startsWith("mecha_s") ? "mecha_s" : id).f[0];
    a.pos.set(0, 0, 0);
    a.face.set(0, 0, 1);
    a.vel.set(0, 0, 6);
    a.gaitSpeed = 1;
    for (let tick = 0; tick < 36; tick++) {
      a.gaitCycle += 1 / 40;
      poseFighter(cur, a);
      for (const index of [0, 4]) {
        const upper = cur.rig.limbs[index];
        const elbow = upper.tip.getWorldPosition(v()).sub(upper.bone.getWorldPosition(v())).normalize();
        assert.ok(elbow.y < -0.72 && Math.abs(elbow.x) < 0.43, id);
      }
    }
    a.ground = false;
    a.gaitSpeed = 0;
    a.flightBlend = 1;
    a.mobility = "bd";
    a.vel.set(0, 0, 17);
    a.thrust = 0;
    poseFighter(cur, a);
    const hip = cur.rig.hips.getWorldPosition(v());
    a.thrust = 1;
    poseFighter(cur, a);
    assert.ok(hip.distanceTo(cur.rig.hips.getWorldPosition(v())) < 0.045, id);
  }
});

test("Long Yan keeps the spearhead on the same end through strikes, cancels and recovery", () => {
  const w = duel("polearm_z"),
    [a] = w.f,
    cur = loadRig("polearm_z");
  cur.gear = buildGear(cur.root, cur.model, cur.rig.id);
  const { hand, group } = cur.gear[0],
    front = cur.model.getObjectByName("LeftHand");
  const sample = () => {
    cur.root.position.copy(a.pos);
    poseFighter(cur, a);
    placeGear(cur, a);
    return v(0, 1, 0).applyQuaternion(group.quaternion);
  };
  let previous = sample();
  const readyGrip = cur.root.worldToLocal(front.getWorldPosition(v()))
    .sub(cur.root.worldToLocal(hand.getWorldPosition(v())));
  assert.ok(readyGrip.length() > .16 && readyGrip.angleTo(previous) < .025);
  for (const k of [
    "melee",
    "melee_2",
    "melee_3",
    "main_shot",
    "special_shot",
  ]) {
    if (k === "main_shot") a.move = null;
    assert.ok(a.begin(k));
    const m = a.move,
      start = m.startup_ticks;
    const end =
      k === "melee" || k === "melee_2"
        ? m.cancel_window_start + 2
        : start + m.active_ticks + m.recovery_ticks;
    for (a.frame = 0; a.frame <= end; a.frame++) {
      const axis = sample();
      assert.ok(previous.angleTo(axis) < 0.99, k + " frame " + a.frame);
      if (a.frame === start) {
        const grip = cur.root
          .worldToLocal(front.getWorldPosition(v()))
          .sub(cur.root.worldToLocal(hand.getWorldPosition(v())));
        assert.ok(
          grip.length() > 0.16 && grip.angleTo(axis) < 0.025,
          k +
            " supporting hand off shaft " +
            grip.length() +
            " / " +
            grip.angleTo(axis),
        );
        assert.ok(axis.z > 0.95, k + " point not directed forward on contact");
      }
      assert.ok(axis.distanceTo(sample()) < 1e-7);
      previous = axis;
    }
    a.frame = end;
  }
});

test("Kaiden turns through the advancing cuts and the striking blade crosses the target on each follow-up",()=>{
  const cur=loadRig("dual_k"), w=duel("dual_k"), [a,b]=w.f;
  cur.gear=buildGear(cur.root,cur.model,"dual_k");
  b.pos.copy(a.pos).x+=18;
  a.begin("special_melee");
  let previous=0,forward=0,reverse=0,contacts=0;
  for(let t=0;t<180;t++) {
    w.tick(); cur.root.position.copy(a.pos); poseFighter(cur,a); placeGear(cur,a);
    if(a.move?.variant!=="twinRush") continue;
    const yaw=cur.body.rotation.y;
    const delta=Math.atan2(Math.sin(yaw-previous),Math.cos(yaw-previous));
    forward+=Math.max(0,delta); reverse+=Math.max(0,-delta); previous=yaw;
    const hit=w.events.find(e=>e.type==="hit" && e.move.variant==="twinRush");
    if(!hit) continue;
    const target=b.pos.clone().add(v(0,1,0));
    for(const i of (hit.move.rushHand===0 ? [0,1] : [hit.move.rushHand>0 ? 1 : 0])) {
      const gear=cur.gear[i];
      const line=new Line3(gear.group.getWorldPosition(v()),gear.group.localToWorld(v(0,gear.ribbon.high,0)));
      assert.ok(line.closestPointToPoint(target,true,v()).distanceTo(target)<.50);
    }
    contacts++;
  }
  assert.equal(contacts,15);
  assert.ok(forward>2*Math.PI && reverse>2*Math.PI);
});
test("a faster touchdown loads the knees more and rebounds while landing recovery is still active", () => {
  const cur = loadRig("dual_k");
  const measure = (speed) => {
    const w = duel("dual_k"),
      [a] = w.f;
    a.pos.y = 0.002;
    a.ground = false;
    a.vel.y = -speed;
    a.boost = 15;
    w.tick();
    assert.ok(a.landingSpeed >= speed && a.ground);
    const length = a.land,
      heights = [];
    for (let i = 0; i <= length; i++) {
      cur.root.position.copy(a.pos);
      poseFighter(cur, a);
      heights.push(cur.rig.hips.getWorldPosition(v()).y);
      w.tick();
    }
    const lowest = Math.min(...heights);
    assert.ok(heights.indexOf(lowest) >= 2 && heights.indexOf(lowest) <= 7);
    assert.ok(heights[18] > lowest && length > 18);
    return { depth: heights.at(-1) - lowest, length };
  };
  const light = measure(1.5),
    heavy = measure(13);
  assert.equal(heavy.length, light.length);
  assert.ok(heavy.depth > light.depth + 0.09);
});

test("single-weapon return cuts move the weapon wrist through the stroke on all four rigs", () => {
  for (const id of ["caster_a", "knight_x", "pyro_f", "mecha_s_human"]) {
    const cur = loadRig(id), a = duel(characterId(id)).f[0];
    a.face.set(0,0,1);
    a.begin("melee_2");
    const relativeWrist = index => cur.rig.limbs[index+1].tip.getWorldPosition(v())
      .sub(cur.rig.limbs[index].bone.getWorldPosition(v()));
    a.frame = a.move.startup_ticks * .4;
    poseFighter(cur,a);
    const right = relativeWrist(0), left = relativeWrist(4);
    a.frame = a.move.startup_ticks;
    poseFighter(cur,a);
    const stroke = relativeWrist(0).distanceTo(right);
    const offhand = relativeWrist(4).distanceTo(left);
    assert.ok(stroke > offhand + .12, id + " stroke=" + stroke + " offhand=" + offhand);
  }
});

test("every rig carries its outgoing pose into a step and interpolates live attack frames", () => {
  for (const form of forms) {
    const cur = loadRig(form), w = duel(characterId(form)), [a] = w.f;
    if (form === "mecha_s_mecha") a.transform(true);
    a.begin("melee");
    a.frame = a.move.startup_ticks;
    const history = new FighterMotion(a);
    const wrist = actor => {
      cur.root.position.copy(actor.pos);
      poseFighter(cur,actor);
      return cur.root.worldToLocal(cur.rig.limbs[1].tip.getWorldPosition(v()));
    };
    const start = wrist(a);
    history.capture(a);
    w.tick([{z:1,press:["step"]},{}]);
    assert.equal(a.mobility,"step");
    const displayed = history.sample(a,0,false);
    assert.ok(displayed.poseTransition);
    assert.ok(wrist(displayed).distanceTo(start)<1e-5, form);
    for (let i=0;i<7;i++) { history.capture(a); w.tick(); }
    assert.equal(history.sample(a,1,false),a);
    const next = duel(characterId(form)).f[0];
    next.begin("melee");
    next.frame = 4;
    const motion = new FighterMotion(next);
    motion.capture(next);
    next.frame++;
    assert.equal(motion.sample(next,.25,false).frame,4.25);
    assert.equal(motion.sample(next,.75,false).frame,4.75);
    assert.equal(next.frame,5);
  }
});

test("the spear support hand stays on the shaft through walk, ascent and boost", () => {
  const cur = loadRig("polearm_z"), w = duel("polearm_z"), [a] = w.f;
  cur.gear = buildGear(cur.root,cur.model,"polearm_z");
  const arm = cur.rig.limbs;
  for (let t=0;t<95;t++) {
    const command = t<35 ? {x:1} : t<60 ? {x:1,held:{jump:true}} : {z:1,held:{boost:true}};
    w.tick([command,{}]);
    cur.root.position.copy(a.pos);
    poseFighter(cur,a);
    placeGear(cur,a);
    const shaft = v(0,1,0).applyQuaternion(cur.gear[0].group.getWorldQuaternion(cur.root.quaternion.clone()));
    const grips = arm[5].tip.getWorldPosition(v()).sub(arm[1].tip.getWorldPosition(v()));
    assert.ok(grips.dot(shaft) > .15 && grips.cross(shaft).length() < .002, "tick " + t);
  }
});

test("Kaiden's consecutive hits keep the blades out and Selene's staff leads each contact", () => {
  const a = duel("dual_k").f[0], cur = loadRig("dual_k");
  const wrist = cur.rig.limbs[1].tip, length = cur.rig.limbs[0].length + cur.rig.limbs[1].length;
  for (const key of ["melee","melee_2"]) {
    const m = a.kit[key];
    a.move = m;
    let previous = null;
    for (a.frame=m.startup_ticks; a.frame<=m.startup_ticks+m.active_ticks; a.frame++) {
      poseFighter(cur,a);
      const p = wrist.getWorldPosition(v());
      if (previous) assert.ok(p.distanceTo(previous) < length * .55, key);
      previous = p;
    }
  }
  const caster = duel("caster_a").f[0], mage = loadRig("caster_a");
  mage.gear = buildGear(mage.root,mage.model,"caster_a");
  for (const key of ["melee","melee_2","melee_3"]) {
    caster.move = caster.kit[key];
    caster.frame = caster.move.startup_ticks;
    poseFighter(mage,caster);
    placeGear(mage,caster);
    const axis = v(0,1,0).applyQuaternion(mage.gear[0].group.quaternion);
    assert.ok(axis.z>.60 && Math.abs(axis.y)<.30,key);
  }
});

test("every base slot and directional branch has a distinct full-body phrase on the ground and in flight", () => {
  for (const form of forms) {
    const cur = loadRig(form), a = duel(characterId(form)).f[0];
    if (form === "mecha_s_mecha") a.transform(true);
    const poses = [[],[]];
    const moves=Object.values(a.kit).flatMap(m=>m.branch ? [m,m.branch] : [m]);
    for (const move of moves) {
      const key=move.variant || move.move_id;
      a.move = move;
      const paths=[];
      for (const air of [0,1]) {
        a.ground=!air;
        a.flightBlend=air;
        const samples=[];
        for (const t of [.40,1,1+move.active_ticks*.65/move.startup_ticks]) {
          a.frame=move.startup_ticks*t;
          cur.root.position.copy(a.pos);
          poseFighter(cur,a);
          for (const bone of [cur.rig.chest,cur.rig.head,...[1,5,2,6,3,7].map(i=>cur.rig.limbs[i].tip)])
            samples.push(cur.root.worldToLocal(bone.getWorldPosition(v())));
        }
        const difference = previous => samples.reduce((sum,p,i)=>sum+p.distanceTo(previous[i]),0)/samples.length;
        for (const prior of poses[air]) assert.ok(difference(prior.samples)>.035,form+"/"+key+" resembles "+prior.key);
        if (air) assert.ok(difference(paths[0])>.12,form+"/"+key+" air difference "+difference(paths[0]));
        poses[air].push({key,samples});
        paths.push(samples);
      }
    }
    assert.deepEqual(poses.map(p=>p.length),[moves.length,moves.length],form);
  }
});

test("an airborne attack hands its full-body pose to a legal cancel without a lingering strike", () => {
  for (const form of forms) {
    const cur=loadRig(form);
    cur.gear=buildGear(cur.root,cur.model,form);
    for (const route of ["step","boost"]) {
      const w=duel(characterId(form)),[a,b]=w.f;
      if(form==="mecha_s_mecha") a.transform(true);
      for(const f of [a,b]){f.pos.y=8;f.ground=false;f.flightBlend=1;}
      const key=route==="step"?"melee_2":"charge_shot";
      assert.ok(a.begin(key));
      a.frame=a.move.startup_ticks;
      const history=new FighterMotion(a);
      const joints=actor=>{
        cur.root.position.copy(actor.pos);
        poseFighter(cur,actor);
        placeGear(cur,actor);
        return [cur.rig.head,cur.rig.chest,...cur.rig.feet,...cur.rig.limbs.map(s=>s.tip)]
          .map(b=>cur.root.worldToLocal(b.getWorldPosition(v())));
      };
      const from=joints(a);
      history.capture(a);
      w.tick([{x:1,press:[route]},{}]);
      assert.equal(a.ground,false);
      assert.equal(a.mobility,route==="step"?"step":"bd",form+"/"+route);
      assert.equal(a.move,null);
      const joined=joints(history.sample(a,0,false));
      for(let i=0;i<from.length;i++) assert.ok(joined[i].distanceTo(from[i])<1e-5,form+"/"+key+" joint "+i);
      assert.ok(cur.gear.every(g=>!g.ribbon.mesh.visible));
    }
  }
});
test("Yukino's lateral roll turns through the shoulder and lands upright facing the same opponent", () => {
  for(const direction of [-1,1]) {
    const w=duel("pyro_f"),a=w.f[0],cur=loadRig("pyro_f");
    const up=()=>cur.rig.head.getWorldPosition(v()).sub(cur.rig.hips.getWorldPosition(v())).normalize();
    const sample=()=>{
      cur.root.position.copy(a.pos);
      poseFighter(cur,a);
      assert.ok(cur.rig.head.getWorldPosition(v()).y>.02);
      return up();
    };
    const start=sample(),facing=a.face.clone();
    w.tick([{z:direction,press:["sub_shot"]},{}]);
    const m=a.move;
    let lowest=1;
    while(a.frame<m.startup_ticks+m.active_ticks+4) {
      w.tick();lowest=Math.min(lowest,sample().y);
    }
    assert.ok(lowest<-.8 && sample().dot(start)>.9);
    assert.ok(facing.dot(a.face)>.99);
  }
});

test("BD preserves both wrists on the last live crossbeam bearings and retracts its sleeves", () => {
  const w=duel("mecha_s"),[a,b]=w.f, cur=loadRig("mecha_s_mecha");
  a.transform(true);
  for(const f of [a,b]){f.pos.y=9;f.ground=false;f.flightBlend=1;}
  a.begin("special_shot");
  a.frame=a.move.startup_ticks+9;
  dispatch(w,a,b,a.move);
  advanceWeapons(w);
  const sockets=["RightMuzzle","LeftMuzzle"].map(n=>cur.model.getObjectByName(n));
  cur.root.position.copy(a.pos);
  poseFighter(cur,a,w.weapons);
  alignCannons(sockets,w.weapons,a);
  const points=()=>[cur.rig.limbs[1].tip,cur.rig.limbs[5].tip,...sockets].map(n=>n.getWorldPosition(v()));
  const from=points(), history=new FighterMotion(a);
  history.capture(a,w.weapons);
  w.tick([{x:1,press:["boost"]},{}]);
  const next=history.sample(a,0,false);
  cur.root.position.copy(next.pos);
  poseFighter(cur,next);
  alignCannons(sockets,[],next);
  for(const [i,p] of points().entries()) assert.ok(p.distanceTo(from[i])<1e-5,"beam mount "+i);
});

test("a blade ribbon uses moving edge samples, holds in hitstop and clears on cancel", () => {
  const w=duel("knight_x"),[a]=w.f,cur=loadRig("knight_x");
  cur.gear=buildGear(cur.root,cur.model,"knight_x");
  a.begin("melee");
  const m=a.move, trail=cur.gear[0].ribbon;
  for(a.frame=0;a.frame<=m.startup_ticks;a.frame++){
    a.time=a.frame;poseFighter(cur,a);placeGear(cur,a);
  }
  assert.ok(trail.mesh.visible && trail.mesh.geometry.drawRange.count>=6);
  const count=trail.count;
  a.frame--;a.stop=3;
  for(let t=0;t<5;t++){poseFighter(cur,a);placeGear(cur,a);}
  assert.equal(trail.count,count);
  a.move=null;placeGear(cur,a);
  assert.ok(!trail.mesh.visible && !trail.count);
});

test("the weight transfer of a grounded cut stays over planted feet", () => {
  for(const form of forms){
    const cur=loadRig(form), a=duel(characterId(form)).f[0];
    a.face.set(0,0,1);
    const points=b=>b.getWorldPosition(v());
    a.move=a.kit.melee;
    a.frame=a.move.startup_ticks*.44;
    cur.root.position.copy(a.pos);
    poseFighter(cur,a);
    const feet=cur.rig.feet.map(points), hips=points(cur.rig.hips);
    a.frame=a.move.startup_ticks;
    poseFighter(cur,a);
    const travel=points(cur.rig.hips).distanceTo(hips);
    assert.ok(travel>.075,form+" hip travel "+travel);
    for(const [i,bone] of cur.rig.feet.entries()) {
      const drift=feet[i].distanceTo(points(bone));
      assert.ok(drift<.012,form+" planted foot "+drift);
    }
  }
});

test("each run cycle contains a planted step, a tucked heel and a suspension phase on both feet", () => {
  for (const form of forms) {
    const cur=loadRig(form), w=duel(characterId(form)), a=w.f[0];
    if (form==="mecha_s_mecha") a.transform(true);
    a.pos.set(0,0,0); a.face.set(0,0,1); a.vel.set(0,0,a.def.move_speed_ground);
    a.ground=true; a.gaitSpeed=1;
    const leg=cur.rig.legLengths[0].reduce((s,n)=>s+n,0);
    const travel=[[],[]];
    for (let i=0;i<80;i++) {
      a.gaitCycle=i/80;
      poseFighter(cur,a);
      cur.rig.feet.forEach((foot,side)=>travel[side].push((foot.getWorldPosition(v()).y-cur.rig.soles)/leg));
    }
    for (const foot of travel) {
      assert.ok(Math.min(...foot)<.002 && Math.max(...foot)>.32,form);
    }
    assert.ok(travel[0].filter((h,i)=>Math.min(h,travel[1][i])>.025).length>=6,form);
  }
});

test("all seven forms jog at a readable cadence with a planted support foot and an early heel recovery", () => {
  for (const form of forms) {
    const cur = loadRig(form), w = duel(characterId(form)), a = w.f[0];
    if (form === "mecha_s_mecha") a.transform(true);
    a.face.set(0,0,1);
    for (let i=0; i<24; i++) w.tick([{z:1}, {}]);
    const start = a.gaitCycle, startZ = a.pos.z;
    const length = cur.rig.legLengths[0].reduce((sum,n) => sum+n, 0);
    const feet = cur.rig.feet.map(() => ({ last: null, planted: 0, tucked: false }));
    for (let i=0; i<120; i++) {
      w.tick([{z:1}, {}]);
      cur.root.position.copy(a.pos);
      poseFighter(cur,a);
      const hip = cur.rig.hips.getWorldPosition(v());
      cur.rig.feet.forEach((bone,side) => {
        const foot = bone.getWorldPosition(v()), record = feet[side];
        const phase = (a.gaitCycle + side*.5) % 1;
        if (phase > .025 && phase < .12) {
          if (record.last) {
            assert.ok(Math.abs(foot.z - record.last.z) < .022, form + " support drift");
            record.planted++;
          }
          record.last = foot;
        } else record.last = null;
        if (foot.z < hip.z - .24*length && foot.y - cur.rig.soles > .38*length) record.tucked = true;
      });
    }
    const stepsPerMinute = (a.gaitCycle-start)*60;
    assert.ok(stepsPerMinute >= 169 && stepsPerMinute <= 186, form + " cadence " + stepsPerMinute);
    assert.ok(Math.abs(a.pos.z-startZ - 2*a.def.move_speed_ground)<1e-6);
    assert.ok(feet.every(f => f.planted>=4 && f.tucked), form + " support and trailing heel");
  }
});

test("rapid rounds share an impact accent, a finisher overrides it, and the camera kick settles", () => {
  const fx=buildImpact(), cam=new PerspectiveCamera();
  const base={kind:"light",delivery:"shot",type:"hit",pos:v(),direction:v(1,0,0),move:{move_id:"main_shot"}};
  triggerImpact(fx,base,10);
  const first=cam.clone();applyImpactKick(first,fx,10);
  triggerImpact(fx,base,12);
  assert.equal(fx.frame,10);
  triggerImpact(fx,{...base,delivery:"contact",move:{move_id:"melee_3"}},13);
  const heavy=cam.clone();applyImpactKick(heavy,fx,13);
  assert.ok(heavy.position.distanceTo(cam.position)>first.position.distanceTo(cam.position)*2);
  assert.ok(heavy.quaternion.equals(cam.quaternion));
  assert.ok(first.quaternion.equals(cam.quaternion));
  for (const [kick,strength] of [[first,.34],[heavy,1]]) {
    const previous=cam.clone();
    previous.rotateX(-.014*strength); previous.rotateY(-.019*strength); previous.rotateZ(-.009*strength);
    assert.ok(kick.quaternion.angleTo(cam.quaternion)<=.55*previous.quaternion.angleTo(cam.quaternion));
  }
  applyImpactKick(cam,fx,27);
  assert.equal(cam.position.length(),0);
  assert.equal(cam.rotation.y,0);
});

test("each district provides solid cover against live shots and beams, with a clear flank and air route", () => {
  for(const [id,s] of Object.entries(arenas)) {
    const terrain=terrainFor(s);
    const [x,z,width,depth,roof]=s.cover.find(p=>p[5]==="station");
    // Probe the two faces of an actual station. The short sight line stays local
    // to this structure, so a different part of the map cannot mask a failure.
    const cast=(key,side,height)=>{
      const w=duel("caster_a","dual_k",terrain),[a,b]=w.f;
      a.pos.set(x-width/2-2,height,z+side);
      b.pos.set(x+width/2+2,height,z+side);
      a.face.set(1,0,0); a.begin(key);
      a.frame=a.move.startup_ticks;
      dispatch(w,a,b,a.move);
      for (let tick=0; tick<105; tick++) {
        a.frame++; advanceWeapons(w);
      }
      return b.hp<b.def.hp_max;
    };
    for(const key of ["main_shot","special_shot"]) {
      assert.equal(cast(key,0,0),false,id+"/"+key+" behind wall");
      assert.equal(cast(key,depth/2+1.4,0),true,id+"/"+key+" flanking");
      assert.equal(cast(key,0,roof+.2),true,id+"/"+key+" above roof");
    }
  }
});

test("planters and survey huts leave both entrances beneath the campus crossings clear", () => {
  for (const stage of [arenas.verdant_vault, arenas.tidal_lock]) {
    const field = terrainFor(stage);
    for (const [x,z,w] of stage.crossings) {
      const start = v(x-w/2-.6,0,z), end = v(x+w/2+.6,0,z), destination = end.clone();
      field.slide(start,destination);
      assert.ok(destination.distanceTo(end)<1e-8,stage.name);
      assert.equal(field.clip(start.clone().setY(1),v(1,0,0),end.x-start.x),end.x-start.x);
    }
  }
});

test("an elevated crossing has an open lane, a solid ceiling and a landable roof", () => {
  for (const stage of Object.values(arenas)) {
    for (const [x,z,w,d,under,thickness] of stage.crossings) {
      const roof = under + thickness;
      const field = Object.create(View.prototype);
      field.floorBase = 0;
      field.solids = [new Box3(v(x-w/2,under,z-d/2), v(x+w/2,roof,z+d/2))];
      const entrance = v(x-w,0,z), exit = v(x+w,0,z);
      field.slide(entrance, exit);
      assert.equal(exit.x, x+w);
      assert.equal(field.height(v(x,0,z),v(x,0,z)),0);
      const jump = v(x,roof+1,z);
      field.slide(v(x,0,z),jump);
      assert.ok(Math.abs(jump.y+1.6-under)<1e-6);
      assert.equal(field.height(v(x,roof-.03,z),v(x,roof+.2,z)),roof);
      assert.equal(field.clip(v(x-w,1,z),v(1,0,0),w*2),w*2);
      assert.ok(Math.abs(field.clip(v(x-w,under+.2,z),v(1,0,0),w*2)-w/2)<1e-6);
    }
  }
});

test("Selene's free flyers level out over a roof, fire there, and can pass under a raised deck",()=>{
  const terrain=terrainFor({cover:[[8,0,12,18,5]]});
  const w=duel("caster_a","dual_k",terrain),[a,b]=w.f;
  a.pos.set(0,7,0); b.pos.set(16,0,0);
  a.launchDir=a.face.clone();
  dispatch(w,a,b,a.kit.special_melee);
  const skim=[], volleys=[];
  for(let i=0;i<125;i++) {
    w.events.length=0;
    advanceWeapons(w);
    for(const s of w.weapons.filter(s=>s.type==="funnel" && s.pos.x>3 && s.pos.x<13)) {
      assert.ok(!terrain.solids[0].containsPoint(s.pos));
      if(s.pos.y<6) skim.push(s.pos.x);
    }
    for(const e of w.events) if(e.type==="fire" && e.pos.x>3 && e.pos.x<13) volleys.push(e.pos.y);
  }
  assert.ok(Math.max(...skim)-Math.min(...skim)>1);
  assert.ok(volleys.some(y=>y>=5.74 && y<6));
  terrain.solids[0].min.y=3;
  a.pos.set(5,0,0);
  w.weapons=[];
  dispatch(w,a,b,a.kit.sub_shot);
  for(let i=0;i<35;i++)advanceWeapons(w);
  const under=w.weapons.filter(s=>s.type==="funnel" && s.pos.x>2.5 && s.pos.x<13);
  assert.ok(under.length);
  assert.ok(under.every(s=>s.pos.y>0 && s.pos.y<3));
});

test("a high Selene pod aims down at the target independently of its level flight path",()=>{
  const w=duel("caster_a","dual_k"),[a,b]=w.f;
  a.pos.set(0,9,0); b.pos.set(3,0,0);
  dispatch(w,a,b,a.kit.sub_shot);
  for(let i=0;i<=a.kit.sub_shot.wingArray.deploy;i++) advanceWeapons(w);
  const rounds=w.weapons.filter(s=>s.type==="bolt");
  assert.equal(rounds.length,2);
  for(const round of rounds) {
    assert.ok(round.dir.y<-.75);
    assert.ok(round.dir.dot(b.pos.clone().add(v(0,1,0)).sub(round.pos).normalize())>.999);
  }
});

test("overlapping volleys share baked geometry and preserve alternate shot colours", () => {
  const mage = data.roster.caster_a.moves, swords = data.roster.dual_k.moves;
  const bolt = (m, index = 0) => weaponArt({type:"bolt", m, index}).children[0];
  const first = bolt(mage.main_shot), next = bolt(mage.main_shot, 1);
  assert.equal(first.geometry, next.geometry);
  assert.equal(first.material, next.material);
  assert.ok(first.geometry.userData.reusable && first.material.userData.reusable);
  assert.notEqual(first.geometry, bolt(mage.charge_shot).geometry);

  const bright = bolt(swords.sub_shot), dark = bolt(swords.sub_shot, 1);
  assert.equal(bright.geometry, dark.geometry);
  assert.notEqual(bright.material, dark.material);
  assert.deepEqual(bright.material.uniforms.tint.value.toArray(), swords.sub_shot.visual_color.slice(0,3));
  assert.deepEqual(dark.material.uniforms.tint.value.toArray(), swords.sub_shot.burst_alt_visual_color.slice(0,3));
});

test("particle trails stay on the travelled path through a turn and repeated split-screen samples", () => {
  const shot = {
    type:"bolt", m:data.roster.caster_a.moves.main_shot, index:0,
    pos:v(), dir:v(0,0,1), radius:.35, age:0,
  };
  const mesh=weaponArt(shot);
  const other=weaponArt({...shot,index:1});
  const dust=mesh.userData.particles;
  assert.equal(dust.geometry,other.userData.particles.geometry);
  assert.notEqual(dust.material,other.userData.particles.material);
  assert.ok(mesh.children[0].material.transparent);
  placeWeapon(mesh,shot);
  shot.pos.set(0,0,2); shot.age=2;
  placeWeapon(mesh,shot);
  shot.dir.set(1,0,0); shot.pos.set(1,0,2); shot.age++;
  placeWeapon(mesh,shot);
  placeWeapon(mesh,shot);
  const path=dust.material.uniforms.path.value;
  assert.deepEqual(path.slice(0,4).map(p=>p.toArray()),[[1,0,2],[0,0,2],[0,0,1],[0,0,0]]);
  assert.ok(dust.boundingSphere.radius*shot.radius>=shot.pos.distanceTo(path[3]));
});

test("Rin's thunder spray outlives its crest and bursts at the muzzle, victim or wall", () => {
  for (const wall of [false,true]) {
    const terrain=wall ? {clip:(p,d,n)=>d.x>0 ? Math.min(n,Math.max(0,-p.x/d.x)) : n} : {};
    const w=duel("rin","dual_k",terrain), [a,b]=w.f;
    const scene=new Group(), view={scene,models:[{},{}],fx:[]};
    let wave,contact;
    a.begin("sub_shot");
    for(let i=0;i<55;i++) {
      w.tick();
      const hit=w.events.find(e=>e.type==="hit" && e.a===b);
      if(hit) contact=hit.contactPoint;
      View.prototype.events.call(view,w.events);
      const shot=w.weapons.find(s=>s.type==="bolt");
      if(shot) {
        wave??=weaponArt(shot);
        placeWeapon(wave,shot);
      }
    }
    assert.ok(wave);
    const dust=wave.userData.particles;
    scene.add(wave);
    scene.attach(dust); wave.removeFromParent();
    const head=dust.material.uniforms.path.value[0];
    assert.ok(head.distanceTo(dust.material.uniforms.path.value[6])>2);
    assert.equal(dust.parent,scene);
    assert.equal(view.fx.length,2);
    const [launch,impact]=view.fx;
    assert.ok(impact.releasedAt>launch.releasedAt);
    assert.ok(wall ? Math.abs(impact.mesh.position.x)<.001 : impact.mesh.position.distanceTo(contact)<.001);
    assert.equal(!!view.models[b.slot].thunderBind,!wall);
  }
});

test("a forward blink draws both streaks with the move colour",()=>{
  const view=Object.assign(Object.create(View.prototype),{models:[{mobilityFx:{}}],scene:new Group(),fx:[],sprite:()=>new Sprite()});
  view.events([{type:"warp",a:{slot:0,travelSide:1},pos:v(1,0,2),end:v(4,0,2),color:[.3,.6,1],move:{travel:{forwardBlink:true}}}]);
  assert.equal(view.fx.filter(f=>f.mesh.geometry?.type==="OctahedronGeometry").length,2);
  assert.deepEqual(view.fx[0].mesh.material.color.toArray(),[.3,.6,1]);
});
