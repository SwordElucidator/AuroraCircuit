import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PerspectiveCamera } from "three";
import { Match, prepare, v } from "../web/combat.js";
import { createFinishShot } from "../web/finish-shot.js";
import { ArenaTerrain } from "../web/arena-terrain.js";
import { poseFighter } from "../web/choreography.js";
import { DOWN_LIMIT } from "../web/ranged-rules.js";
import { loadRig } from "../scripts/character-rsi-rig.mjs";

const data = prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json", import.meta.url))));
const match = () => new Match(data, ["rin","chloe","caster_a","yura"], data.stages.tidal_lock, new ArenaTerrain());
function ko(a, b, final = true) {
  if (final) b.cost = b.def.cost;
  b.takeDamage(a, b.hp);
}

test("Rin follows the same airborne KO pose whether the killing shot also filled the down gauge or not", async () => {
  const rig = await loadRig("rin");
  const landmarks = [rig.rig.hips, rig.rig.chest, rig.rig.head, ...rig.rig.feet];
  function finish(direction, downValue) {
    const world = match(), [rin, attacker] = world.f;
    rin.ground = false;
    rin.pos.y += 2;
    rin.hp = 1;
    rin.cost = rin.def.cost;
    rin.dv = downValue;
    assert.ok(world.hit(attacker, rin, attacker.kit.main_shot, "shot", direction));
    world.tick();
    return createFinishShot(world);
  }
  function sample(shot, dt) {
    shot.advance(dt);
    const pose = shot.actors[0];
    rig.root.position.copy(pose.pos);
    poseFighter(rig, pose);
    return landmarks.map(bone => bone.getWorldPosition(v()).sub(pose.pos));
  }
  for (const direction of [v(0,0,1), v(1,0,0), v(0,0,-1)]) {
    const hit = finish(direction, 0), down = finish(direction, DOWN_LIMIT - 1);
    const victim = hit.decisive.victim, originalStun = victim.stun;
    assert.ok(originalStun > 0);
    assert.equal(down.decisive.victim.stun, 0);
    for (const dt of [0, .14, ...Array(12).fill(1 / (60 * .22))]) {
      const actual = sample(hit, dt), expected = sample(down, dt);
      for (const [i, point] of actual.entries())
        assert.ok(point.distanceTo(expected[i]) < 1e-5, landmarks[i].name + " at tick " + hit.ticks);
    }
    assert.equal(victim.stun, originalStun);
  }
});

test("a non-terminal KO on the time limit shows the ceasefire and selects surviving teammates", () => {
  const world = match(), [a,b] = world.f;
  ko(a,b,false);
  world.tick();
  assert.equal(createFinishShot(world), null);
  world.frame = 10799;
  ko(world.f[3],a,false);
  world.tick();
  assert.notEqual(world.result, null);
  const shot = createFinishShot(world);
  assert.equal(shot.decisive, undefined);
  assert.deepEqual(shot.seats,[2,3]);
  assert.equal(shot.actors[0].dead, a.dead);
});

test("TIME UP blends both attacks to idle and brakes on a separate clock", () => {
  const world = match(), [a,b] = world.f;
  world.frame = 10799;
  a.cost = 3500;
  assert.ok(a.begin("melee"));
  assert.ok(b.begin("main_shot"));
  world.tick();
  assert.equal(world.result, 1);
  const scores = world.scorecard(), frame = world.inputFrame;
  const beam = {type:"beam", a:b, m:b.move};
  world.weapons.push(beam);
  a.vel.set(9,0,0);
  a.gaitSpeed = 1;
  const original = a.pos.clone(), shot = createFinishShot(world,3);
  assert.deepEqual(shot.seats,[2,3]);
  assert.deepEqual(shot.field.weapons,[]);
  for (const actor of [a,b]) {
    const pose = shot.actors[actor.slot];
    assert.equal(pose.poseTransition.from.move,actor.move);
    assert.equal(pose.move,null);
  }
  assert.deepEqual(shot.actors[1].poseTransition.from.beams,[beam]);
  assert.equal(shot.advance(.14),0);
  assert.deepEqual(shot.actors[0].pos,original);
  shot.advance(.5);
  assert.ok(shot.actors[0].pos.x > original.x);
  assert.ok(shot.actors[0].gaitSpeed > 0 && shot.actors[0].gaitSpeed < 1);
  assert.ok(shot.actors[0].time > a.time && shot.actors[0].vel.x < a.vel.x);
  shot.advance(.5);
  const stopped = shot.actors[0].pos.clone();
  assert.equal(shot.actors[0].vel.length(),0);
  assert.equal(shot.actors[1].poseTransition,null);
  shot.advance(2);
  assert.equal(shot.done,true);
  assert.deepEqual(shot.actors[0].pos,stopped);
  assert.deepEqual(a.pos,original);
  assert.equal(a.vel.x,9);
  assert.deepEqual(world.weapons,[beam]);
  assert.ok(a.move && b.move);
  assert.equal(world.inputFrame,frame);
  assert.deepEqual(world.scorecard(),scores);
});

test("a time-limit draw uses steady opposing views in reduced motion and a decisive buzzer KO takes priority", () => {
  const world = match(), [a,b,c,d] = world.f;
  world.frame = 10799;
  b.hp = a.hp = c.hp = d.hp = 100;
  world.tick();
  assert.equal(world.result,-1);
  a.vel.set(30,0,0);
  const shot = createFinishShot(world,0,true), camera = new PerspectiveCamera();
  const eye = actor => {
    shot.placeCamera(camera,.8,world.terrain,true,actor.pos.clone().add(v(0,1,0)),actor.slot);
    return camera.position.clone();
  };
  const left = eye(a), right = eye(b);
  assert.ok(left.distanceTo(right) > 5);
  shot.advance(.9);
  assert.deepEqual(shot.actors[0].pos,a.pos);
  assert.deepEqual(eye(a),left);
  assert.deepEqual(eye(b),right);
  const last = match();
  last.frame = 10799;
  ko(last.f[0],last.f[1]);
  last.tick();
  assert.equal(createFinishShot(last).decisive.victim,last.f[1]);
});

test("point-blank fighters brake clear of each other and release the last hit reaction", () => {
  const world = match(), [a,b] = world.f;
  world.frame = 10799;
  world.tick();
  a.pos.set(0,0,0); b.pos.set(2,0,0);
  a.vel.set(32,0,0); b.vel.set(-20,0,0); b.stun = 35;
  const shot = createFinishShot(world);
  shot.advance(2);
  const [left,right] = shot.actors;
  assert.ok(right.pos.x-left.pos.x >= 1.35-1e-6);
  assert.equal(right.stun,0);
  assert.equal(b.stun,35);
});

test("the decisive enemy and credited killer own the shot even on a simultaneous ally loss", () => {
  const world = match(), [a,b,c,d] = world.f;
  ko(d,a,false);
  ko(c,b);
  world.tick();
  const shot = createFinishShot(world), finalScores = world.scorecard(), pos = b.pos.clone();
  assert.equal(shot.decisive.a, c);
  assert.equal(shot.decisive.victim, b);
  assert.equal(shot.actors[b.slot].dead, 0);
  assert.equal(shot.advance(.12), 0);
  assert.deepEqual(shot.actors[b.slot].pos, pos);
  assert.ok(shot.advance(.52) > 0);
  assert.ok(shot.actors[b.slot].pos.distanceTo(pos) > .5);
  let bursts = 0;
  while (!shot.done) {
    shot.advance(1/60);
    if (shot.breaking) bursts++;
  }
  assert.equal(bursts, 1);
  assert.ok(shot.actors[b.slot].dead);
  assert.deepEqual(b.pos, pos);
  assert.equal(b.dead,180);
  assert.equal(world.frame,1);
  assert.deepEqual(world.scorecard(),finalScores);
});

test("a mutual final KO keeps both victims and a steady, subject-centred reduced-motion lens", () => {
  const world = match(), [a,b] = world.f;
  ko(a,b); ko(b,a); world.tick();
  const shot = createFinishShot(world);
  assert.equal(world.result,-1);
  assert.deepEqual(shot.kills.map(e=>e.victim.slot),[0,1]);
  const camera = new PerspectiveCamera();
  shot.placeCamera(camera,.7,world.terrain,true,a.pos.clone().add(v(0,1,0)));
  const eye = camera.position.clone();
  shot.advance(.8);
  shot.placeCamera(camera,.7,world.terrain,true,shot.actors[0].pos.clone().add(v(0,1,0)));
  assert.deepEqual(camera.position,eye);
  const torso = shot.actors[0].pos.clone().add(v(0,1,0)).project(camera);
  assert.ok(Math.abs(torso.x)<1 && Math.abs(torso.y)<1);
});

test("the cut chooses an open shoulder and visual projectiles stop at cover without ticking combat", () => {
  const world = match(), [a,b] = world.f;
  ko(a,b); world.tick();
  const origin = v(1,2,3);
  const bolt = {type:"bolt",pos:origin.clone(),dir:v(1,0,0),speed:32,age:2,lifetime:40};
  world.weapons.push(bolt);
  world.terrain.clip = (pos,dir,distance) => pos.equals(origin) ? .8 : dir.z > 0 ? .3 : distance;
  const shot = createFinishShot(world), lens = new PerspectiveCamera(), chest = b.pos.clone().add(v(0,1,0));
  shot.placeCamera(lens,16/9,world.terrain,false,chest);
  assert.ok(lens.position.z < chest.z && lens.position.distanceTo(chest) > 3);
  shot.advance(1.14);
  assert.equal(shot.breaking,true);
  assert.equal(shot.bolts.get(bolt).expired,true);
  shot.ignite(chest);
  assert.deepEqual(world.weapons,[bolt]);
  assert.deepEqual(bolt.pos,origin);
});
