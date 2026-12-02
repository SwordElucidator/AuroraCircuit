import test from "node:test";
import assert from "node:assert/strict";
import {Vector3} from "three";
import {projectileCasts,projectileDuel} from "../scripts/measure-projectiles.mjs";
import {sniperLanes} from "../web/weapons.js";

const up=new Vector3(0,1,0);
const roster=new Set(projectileCasts().map(c=>c.id));
test("every official fighter's primary fires toward the selected green or yellow mark while facing away",()=>{
  for(const id of roster) for(const mode of ["green","yellow"]) {
    const w=projectileDuel(id,25),[a,b]=w.f;
    a.face.set(-1,0,0);
    b.pos.set(mode==="green" ? 95 : 22,4,6);
    if(mode==="yellow") b.wake=150;
    const mark=b.pos.clone().add(up);
    w.tick([{releaseShot:true}]);
    assert.ok(a.move && !a.castRed,id);
    b.pos.z+=12;
    const isRound=s=>s.type==="bolt" || s.type==="beam" || s.type==="limb";
    for(let f=0;f<90 && !w.weapons.some(isRound);f++) w.tick();
    const rounds=w.weapons.filter(isRound);
    assert.ok(rounds.length,id);
    for(const s of rounds) {
      assert.equal(s.locked,false,id);
      // Allow the authored spread and the separation between paired ports.
      assert.ok((s.base ?? s.dir).dot(mark.clone().sub(s.pos).normalize())>.99,id);
    }
  }
});
for(const mode of ["green","yellow"]) {
  test(mode+" reticle supplies a fixed 3D mark to rifles, sniper ports, beams and floating guns",()=>{
    for(const [id,move,type,count] of [
      ["melody","main_shot","bolt",1],
      ["noel","sub_shot","bolt",2],
      ["melody","special_shot","beam",5],
      ["caster_a","sub_shot","funnel",8],
    ]) {
      const w=projectileDuel(id,25),[a,b]=w.f;
      b.pos.set(mode==="green" ? 85 : 18,5,7);
      if(mode==="yellow") b.wake=140;
      a.face.set(0,0,-1);
      const mark=b.pos.clone().add(up);
      w.tick([move==="main_shot" ? {releaseShot:true} : {press:[move]}]);
      assert.ok(a.move && !a.castRed);
      b.pos.z+=14;
      if(a.move.sniperSight) {
        for(const lane of sniperLanes(w,a,a.move))
          assert.ok(lane.dir.dot(mark.clone().sub(lane.pos).normalize())>.99999);
      }
      for(let f=0;f<90 && !w.weapons.some(s=>s.type===type);f++) w.tick();
      const weapons=w.weapons.filter(s=>s.type===type);
      assert.equal(weapons.length,count,id);
      for(const s of weapons) {
        assert.equal(s.locked,false);
        if(type==="funnel") assert.ok(s.lastAim.distanceTo(mark)<1e-6);
        else assert.ok((s.base ?? s.dir).dot(mark.clone().sub(s.pos).normalize())>.99999,id);
      }
      if(type==="funnel") {
        while(!w.weapons.some(s=>s.type==="bolt") && w.frame<120) w.tick();
        const round=w.weapons.find(s=>s.type==="bolt");
        assert.ok(round && !round.locked && round.dir.dot(mark.clone().sub(round.pos).normalize())>.99999);
      }
    }
  });
}
test("the same unguided rifle lane hits on green, crosses a protected target harmlessly, and follows the body in manual aim",()=>{
  for(const mode of ["green","yellow","manual"]) {
    const w=projectileDuel("melody",43),[a,b]=w.f;
    a.face.set(1,0,0);
    a.lock=mode!=="manual";
    if(mode==="yellow") b.spawnGuard=180;
    w.tick([{releaseShot:true}]);
    for(let f=0;f<30 && !w.weapons.length;f++) w.tick();
    const round=w.weapons.find(s=>s.type==="bolt");
    assert.ok(round && !round.locked);
    assert.ok((mode==="manual" ? round.dir.x : round.dir.z)>.999);
    for(let f=0;f<115;f++) w.tick();
    assert.equal(b.hp<b.def.hp_max,mode==="green");
  }
});

test("Amiya's second volley keeps the yellow startup mark after wake protection ends",()=>{
  const w=projectileDuel("ak_amiya",18),[a,b]=w.f;
  a.face.set(-1,0,0);
  b.pos.set(0,0,18); b.wake=4;
  const mark=b.pos.clone().add(up);
  w.tick([{press:["special_shot"]}]);
  b.pos.x=9;
  const seen=new Set();
  for(let f=0;f<60;f++){
    w.tick();
    for(const s of w.weapons.filter(s=>s.type==="bolt" && !seen.has(s))) {
      assert.ok(!s.locked && s.dir.dot(mark.clone().sub(s.pos).normalize())>.999);
      seen.add(s);
    }
  }
  assert.equal(seen.size,8);
  assert.equal(b.hp,b.def.hp_max);
});

test("Noel's escort marks an off-axis yellow target once before its first paired shot",()=>{
  const w=projectileDuel("noel",18),[a,b]=w.f;
  w.tick([{press:["special_melee"]}]);
  let mark,rounds;
  for(let f=0;f<270;f++) {
    b.wake=72;
    if(a.mepeTicks && !mark) {
      b.pos.copy(a.pos).addScaledVector(a.face,-18);
    }
    w.tick();
    const gun=a.rushClones?.find(clone=>clone.role==="gun");
    if(gun?.snipeMark && !mark) {
      mark=gun.snipeMark.clone();
      assert.ok(mark.distanceTo(b.pos.clone().add(up))<1e-6);
      b.pos.x+=12;
    }
    if(mark && gun?.snipeMark) assert.ok(gun.snipeMark.equals(mark));
    rounds=w.weapons.filter(s=>s.m.variant==="vsbrPair" && s.type==="bolt");
    if(rounds.length) break;
  }
  assert.equal(rounds.length,2);
  assert.ok(rounds.every(s=>!s.locked && s.dir.dot(mark.clone().sub(s.pos).normalize())>.99999));
});

test("a yellow rifle crosses the grounded torso at its snapshotted height without a hit reaction", () => {
  const world = projectileDuel("melody", 15);
  const [a, b] = world.f;
  const forward = b.pos.clone().sub(a.pos).normalize();
  world.hit(a, b, {...a.kit.main_shot, down_value: 100}, "shot", forward);
  for (let tick = 0; tick < 90 && !(b.down && b.ground && b.time - b.downLandedAt >= 7); tick++)
    world.tick();
  assert.ok(b.down > 40 && b.ground);
  const hp = b.hp;
  world.tick([{releaseShot: true}]);
  let crossed = false;
  for (let tick = 0; tick < 55; tick++) {
    const shot = world.weapons.find(s => s.a === a && s.type === "bolt");
    if (shot && shot.pos.z >= b.pos.z) {
      assert.equal(shot.locked, false);
      assert.ok(shot.pos.y - b.pos.y > 0 && shot.pos.y - b.pos.y < .30);
      crossed = true;
    }
    assert.equal(b.hp, hp);
    assert.ok(!world.events.some(e => e.a === b && e.type === "hit"));
    if (crossed) break;
    world.tick();
  }
  assert.ok(crossed && b.down > 0);
});
