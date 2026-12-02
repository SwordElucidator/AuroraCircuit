import test from "node:test";
import assert from "node:assert/strict";
import {Sprite, Vector3} from "three";
import {projectileDuel} from "../scripts/measure-projectiles.mjs";
import {loadRig} from "../scripts/character-rsi-rig.mjs";
import {buildPlumes, placePlumes} from "../web/boost-plume.js";
import {poseFighter} from "../web/choreography.js";
import {firstCast,landingExchange} from "../scripts/measure-neutral.mjs";
import {buildEventBurst} from "../web/event-burst.js";
import {boostDashCost} from "../web/locomotion.js";
import {buildMobilityFx, startMobilityFx, placeMobilityFx} from "../web/mobility-fx.js";

const attackers = ["melody","rin","chloe","ak_amiya","noel","sylvie","suzune","yura"];
const distances = [15,25], sides = [-1,1];
const pressures = id => id !== "rin" && id !== "ak_amiya";

test("15/25 m neutral: walking, cutting guidance and outpacing a main shot are distinct choices", () => {
  for (const id of attackers) for (const d of distances) for (const side of sides) {
    const walk = firstCast(id,d,side);
    const label = [id,d,side].join("/");
    assert.equal(walk.red, !(id === "rin" && d === 25), label);
    assert.equal(walk.damage > 0, pressures(id), label);
    for (const evade of ["step","boost"]) {
      for (const delay of (d === 15 ? [7,8,9] : [19,20,21])) {
        assert.equal(firstCast(id,d,side,{evade,delay}).damage,0,label);
      }
    }
  }
});

test("both lateral directions against Melody's rifle preserve the fast walker's matchup", () => {
  for (const defender of attackers) for (const d of distances) for (const side of sides) {
    assert.equal(firstCast("melody",d,side,{defender}).damage > 0, defender !== "rin", defender);
    for (const evade of ["step","boost"]) {
      const trial = firstCast("melody",d,side,{defender,evade,delay:d === 15 ? 8 : 20});
      assert.equal(trial.damage,0,defender);
    }
  }
});

test("a 12-frame dash spent immediately at 25 m can run out before a guided rifle arrives", () => {
  for (const id of ["melody","noel","sylvie"]) for (const side of sides) {
    assert.ok(firstCast(id,25,side,{evade:"boost",delay:1}).damage > 0,id);
    assert.equal(firstCast(id,25,side,{evade:"step",delay:1}).damage,0,id);
  }
});

test("charged volleys, straight spreads and delayed satellites have weapon-specific escape routes", () => {
  // Walk pressure at 15/25 m, followed by one action which clears the entire cast.
  const cases = [
    ["melody","charge_shot",true,true,"boost"],
    ["rin","sub_shot",true,false,"step"],
    ["chloe","special_shot",true,true,"step"],
    ["ak_amiya","charge_shot",true,false,"step"],
    ["ak_amiya","special_shot",false,false,"boost"],
    ["suzune","sub_shot",true,false,"boost"],
    ["yura","charge_shot",true,true,"boost"],
  ];
  for (const [id,slot,near,far,evade] of cases) for (const d of distances) for (const side of sides) {
    const walk = firstCast(id,d,side,{slot}), label = [id,slot,d,side].join("/");
    assert.ok(walk.red,label);
    assert.equal(walk.damage > 0,d === 15 ? near : far,label);
    const trial = firstCast(id,d,side,{slot,evade,delay:d === 15 ? 8 : 20,diagonal:id === "suzune" && d === 15});
    assert.equal(trial.damage,0,label);
  }
});

// Inclusive, common to BOTH strafe directions. Each value is a second trigger
// relative to actual touchdown, not the frame the second projectile hits.
// Columns: 15 m low fuel / overheat, then 25 m low fuel / overheat.
const punishes = {
  melody:   ["sub_shot", [-15,7], [-15,18], [-15,1],  [-15,12]],
  rin:      ["sub_shot", [-35,-10],[-28,1],  [-28,-26],[-28,-14]],
  chloe:    ["main_shot",[-23,-9],[-23,2],  [-28,-27],[-28,-15]],
  ak_amiya: ["main_shot",[-22,5], [-16,16], [-22,-6],[-16,6]],
  noel:     ["sub_shot", [-22,4], [-16,11], [-16,3],  [-16,15]],
  sylvie:   ["main_shot",[-23,-3],[-23,7],  [-28,-21],[-28,-9]],
  suzune:   ["main_shot",[-23,-6],[-23,5],  [-28,-23],[-28,-11]],
  yura:     ["main_shot",[-23,-7],[-23,3],  [-28,-24],[-28,-13]],
};

test("a held follow-up punishes actual low-fuel and overheated recovery after a clean first dodge", () => {
  for (const id of attackers) for (const [i,d] of distances.entries()) for (const hot of [false,true]) for (const side of sides) {
    const label = [id,d,hot ? "overheat" : "low",side].join("/");
    const control = landingExchange(id,d,side,hot,punishes[id][0]);
    const {frame:L, recovery, fuel} = control.landing;
    assert.equal(control.dash,control.firstRelease + (d === 15 ? 9 : 20),label);
    assert.equal(control.firstHit,undefined,label);
    assert.equal(control.releases.length,1,label);
    assert.equal(recovery,hot ? 43 : 31,label);
    assert.equal(fuel,hot ? 0 : 7,label);
    assert.equal(control.overheated,hot ? L - 15 : undefined,label);
    assert.equal(control.recovered,L + recovery,label);
    const [start,end] = punishes[id][1 + 2*i + Number(hot)];
    for (let offset = start; offset <= end; offset++) {
      const r = landingExchange(id,d,side,hot,punishes[id][0],L + offset), evidence = label + " L" + offset;
      assert.ok(r.accepted,evidence);
      assert.deepEqual(r.landing,control.landing,evidence);
      assert.equal(r.releases.length,2,evidence);
      assert.ok(r.firstHit?.hp > 0 && r.firstHit.remaining > 0,evidence);
      assert.equal(r.firstHit.move,r.releases[1].move,evidence);
      assert.ok(r.firstHit.frame >= r.releases[1].frame,evidence);
      assert.ok(r.firstHit.frame >= L && r.firstHit.frame < L + recovery,evidence);
    }
  }
});

test("exhaust cuts out on the overheat tick; equal-speed landings communicate the size of the opening", async () => {
  const cur = await loadRig("melody"), w = projectileDuel("melody",25), b = w.f[1];
  cur.plumes = buildPlumes(cur.root,cur.rig.feet);
  const fx = buildMobilityFx(new Sprite());
  b.boost = boostDashCost(b,new Vector3(1,0,0)) + 1;
  let ignited = false, cutoff = false;
  for (let t = 0; t < 22; t++) {
    w.tick([{}, {x:1,held:{boost:true},press:t === 0 ? ["boost"] : []}]);
    for (const e of w.events) if (e.type === "dash" && e.a === b) startMobilityFx(fx,e);
    placeMobilityFx(fx,b,w.frame);
    placePlumes(cur,b);
    if (cur.plumes[0].plume.visible && fx.flare.visible) ignited = true;
    const event = w.events.find(e => e.type === "overheat" && e.a === b);
    if (event) {
      assert.ok(ignited && !b.ground && b.thrust > 0);
      assert.ok(!fx.flare.visible && cur.plumes.every(p => !p.plume.visible));
      const burst = buildEventBurst(event);
      assert.ok(burst.mesh.getObjectByName("cinders").material.opacity > .5);
      cutoff = true;
    }
  }
  assert.ok(cutoff);

  const poses = [b.def.boost_max,7,0].map(fuel => {
    const match = projectileDuel("melody",25), target = match.f[1];
    Object.assign(target,{boost:fuel,hot:fuel === 0,ground:false});
    target.pos.y = .002;
    target.vel.y = -4;
    match.tick();
    const touch = match.events.find(e => e.type === "land" && e.a === target);
    const ring = buildEventBurst(touch).mesh.getObjectByName("ring").scale.x;
    const length = target.land;
    for (let t = 0; t < 4; t++) match.tick();
    cur.root.position.copy(target.pos);
    poseFighter(cur,target);
    return {ring,length,hip:cur.rig.hips.getWorldPosition(new Vector3()).y};
  });
  assert.deepEqual(poses.map(p => p.length),[22,31,43]);
  assert.ok(poses[1].ring > 2 * poses[0].ring);
  assert.ok(poses[1].hip < poses[0].hip - .035 && poses[2].hip < poses[1].hip - .035);
});
