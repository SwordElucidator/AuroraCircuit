import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Box3, Group, PerspectiveCamera, Quaternion } from "three";
import { CHARGE_TICKS, Match, prepare, v } from "../web/combat.js";
import { ArenaTerrain } from "../web/arena-terrain.js";
import { Cpu } from "../web/ai.js";
import { BURST_STOP_TICKS } from "../web/awakening.js";
import { skillCombatInfo } from "../web/armament-hud.js";
import { beamSweepProgress } from "../web/move-style.js";
import { weaponArt } from "../web/weapon-art.js";
import { View, disposeTransient } from "../web/view.js";
import { metal, plasma, light, holoTech } from "../web/projectile-surface.js";
import { loadRig } from "../scripts/character-rsi-rig.mjs";
import { createActionCamera, sampleActionCamera } from "../web/action-camera.js";
import { placeSpearFx, dragonImpact, advanceDragonImpact } from "../web/longyan-fx.js";
import { poseFighter, sightPolearm } from "../web/choreography.js";
import { placeGear } from "../web/held-gear.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const kit=data.roster.polearm_z.moves;
const duel=(distance,terrain={})=>new Match(data,["polearm_z","caster_a"],
  {radius:90,P1Spawn:[0,0,0],EnemySpawn:[0,0,distance]},terrain);
function until(w,predicate,limit=180) {
  for(let i=0;i<limit && !predicate();i++) w.tick();
  assert.ok(predicate(),"condition not reached by tick "+w.frame);
}
const press=key=>({press:[key]});
const degrees=dir=>Math.atan2(dir.x,dir.z)*180/Math.PI;

test("either side selects the 38 m fixed dragon sweep, clips each bearing and consumes one cannon round",()=>{
  const sweep=kit.special_shot.branch;
  assert.equal(sweep.variant,"dragonSweep");
  assert.deepEqual([sweep.startup_ticks,sweep.active_ticks,sweep.recovery_ticks,sweep.beam_length_m,
    sweep.beam_radius_m,sweep.beam_tick_interval,sweep.beam_damage_per_tick,sweep.down_value],
    [27,22,44,38,1.05,5,52,28]);
  assert.deepEqual([sweep.super_armor_start_tick,sweep.super_armor_end_tick,sweep.beam_tracks_target,
    sweep.beam_blocked_by_terrain,sweep.is_ashidome,sweep.cancel_routes],[7,29,false,true,true,[]]);
  for(const wall of [false,true]) for(const side of [-1,1]) {
    const clip=(p,dir,n)=>dir.z>0 ? Math.min(n,Math.max(0,(10-p.z)/dir.z)) : n;
    const w=duel(26,wall ? {clip} : {}), [a,b]=w.f;
    w.tick([{x:side,...press("special_shot")}]);
    assert.equal(a.move,sweep);
    until(w,()=>a.frame===sweep.startup_ticks-1);
    assert.equal(a.ammo.special_shot.n,1);
    const bearings=[];
    for(let i=0;i<22;i++) {
      w.tick();
      const ray=w.weapons.find(s=>s.type==="beam");
      assert.ok(ray);
      bearings.push(degrees(ray.dir)-degrees(ray.base));
      assert.ok(i===0 || bearings[i]>=bearings[i-1]);
      if(i===0 || i===21) assert.ok(Math.abs(bearings[i]-(i===0 ? -28 : 28))<1e-8);
      const front=Math.min(38,i*sweep.beam_extend_mps/60);
      if(wall) assert.ok(ray.length<=clip(ray.pos,ray.dir,front)+1e-8);
      else assert.ok(Math.abs(ray.length-front)<1e-8);
      // Move off the original aim line. A fixed sweep reaches the new lane late.
      if(!i) b.pos.x=9;
      assert.ok(Math.abs(degrees(ray.base))<.001);
      if(i<15) assert.equal(b.hp,b.def.hp_max);
    }
    assert.equal(a.ammo.special_shot.n,0);
    assert.equal(b.hp<b.def.hp_max,!wall);
    w.tick();
    assert.equal(w.weapons.length,0);
  }
});

test("the sweep catches a dodge into its path while lateral movement clears the straight cannon",()=>{
  for(const evade of ["step","boost"]) for(const sweep of [false,true]) {
    const w=duel(16), hits=[];
    for(let i=0;i<60;i++) {
      const attack=i===0 ? {x:sweep ? 1 : 0,...press("special_shot")} : {};
      const defend=i<kit.special_shot.branch.startup_ticks-16 ? {} : {x:1,held:{[evade]:true}};
      w.tick([attack,defend]);
      hits.push(...w.events.filter(e=>e.type==="hit" && e.delivery==="beam"));
    }
    assert.equal(hits.length>0,sweep,evade);
  }
});

test("the straight 90 m cannon still pulses exactly once across repeated beam contacts",()=>{
  const w=duel(24), [a]=w.f;
  w.tick([press("special_shot")]);
  assert.equal(a.move,kit.special_shot);
  assert.equal(a.move.beam_length_m,90);
  const hits=[], waves=[];
  for(let i=0;i<70;i++) {
    w.tick();
    hits.push(...w.events.filter(e=>e.delivery==="beam" && e.type==="hit"));
      waves.push(...w.events.filter(e=>e.type==="wave"));
  }
  assert.ok(hits.length>=2);
  assert.equal(waves.length,1);
  assert.equal(waves[0].move,kit.special_shot);
});

test("spear-bolt stagger converts directly into the armored drill using its own cooldown",()=>{
  const w=duel(7), [a,b]=w.f;
  w.tick([{releaseShot:true}]);
  until(w,()=>b.stun && a.frame>=kit.main_shot.cancel_window_start);
  assert.match(skillCombatInfo(kit.main_shot),/特格/);
  w.tick([press("special_melee")]);
  assert.equal(a.canceledMove,kit.main_shot);
  assert.equal(a.move,kit.special_melee);
  until(w,()=>b.down);
  assert.ok(a.struckAt.has(b.slot));
  assert.equal(a.ammo.main_shot.n,kit.main_shot.ammo_max-1);
  assert.ok(a.ammo.special_melee.cd>0);
});

test("drill hitstop buffers either follow-up to the cancel window, including guard into a fresh snipe",()=>{
  const drill=kit.special_melee;
  assert.deepEqual(drill.cancel_routes,["melee","sub_shot"]);
  assert.deepEqual([drill.cancel_window_start,drill.cancel_window_end],[24,54]);
  for(const route of drill.cancel_routes) {
    const w=duel(5), [a,b]=w.f;
    w.tick([press("special_melee")]);
    until(w,()=>a.stop && b.stun===drill.applies_stun_ticks);
    w.tick([press(route)]);
    assert.equal(a.bufferedBranch?.move,kit[route]);
    until(w,()=>a.move!==drill);
    assert.equal(a.move,kit[route]);
    assert.equal(a.canceledFrame,drill.cancel_window_start);
    if(route==="melee") {
      const hp=b.hp;
      until(w,()=>b.hp<hp);
    } else {
      w.tick([press(route)]);
      until(w,()=>a.move===kit.sub_shot.followup);
      until(w,()=>w.weapons.some(s=>s.m.variant==="guardSnipe"));
      assert.equal(a.ammo.sub_shot.n,0);
    }
  }
});

test("an unconfirmed drill accepts the late cancel until the window closes",()=>{
  const end=kit.special_melee.cancel_window_end;
  for(const frame of [end-1,end]) {
    const w=duel(40), [a]=w.f;
    w.tick([press("special_melee")]);
    until(w,()=>a.frame===frame);
    assert.equal(a.struckAt.size,0);
    w.tick([press("melee")]);
    assert.equal(a.move,frame<end ? kit.melee : kit.special_melee);
  }
});

test("back charge still releases Dragon Pressure and a frame-12 counter ends the snipe option",()=>{
  const w=duel(4.3), [a,b]=w.f;
  for(let i=0;i<CHARGE_TICKS;i++) w.tick([{held:{main_shot:true}}]);
  w.tick([{z:-1}]);
  assert.equal(a.move,kit.charge_shot.branch);
  assert.equal(a.move.variant,"pressure");
  until(w,()=>w.events.some(e=>e.type==="wave"));
  assert.equal(b.stun,kit.charge_shot.branch.applies_stun_ticks);
  assert.equal(w.events.find(e=>e.type==="wave").radius,4.4);
  until(w,()=>!a.move);
  w.tick([press("sub_shot")]);
  until(w,()=>a.frame===12);
  assert.equal(w.hit(b,a,b.kit.melee,"contact"),false);
  assert.equal(b.stun,74);
  assert.equal(a.canFollowUp("sub_shot"),false);
});

test("double awakening at 16 m produces one contact-centered dragon eruption and retires its materials",()=>{
  for(const wall of [false,true]) {
    const terrain=new ArenaTerrain();
    if (wall) terrain.solids.push(new Box3(v(-5,0,7),v(5,5,8)));
    const w=duel(16,terrain), [a,b]=w.f;
    a.aw=a.def.awaken_max;
    w.tick([press("awaken")]);
    for(let i=0;i<BURST_STOP_TICKS;i++) w.tick();
    w.tick([press("awaken")]);
    const finisher=a.move;
    assert.equal(finisher.ultimateName,"地龙贯阵");
    assert.deepEqual([finisher.move_id,finisher.aiRange,finisher.nextStage,finisher.shockwave_at,
      finisher.shockwave_radius_m,finisher.shockwave_damage,finisher.shockwave_down_value],
      ["special_melee",21,null,"impact",8,127,100]);
    const waves=[]; let contactPoint;
    for(let i=0;i<125;i++) {
      w.tick();
      if(w.events.some(e=>e.type==="wave"))contactPoint=b.pos.clone();
      waves.push(...w.events.filter(e=>e.type==="wave"));
    }
    assert.equal(a.move,null);
    assert.equal(waves.length,wall ? 0 : 1);
    if(wall) { assert.equal(b.hp,b.def.hp_max); continue; }
    assert.equal(waves[0].move.impactFx,"dragonFinisher");
    assert.ok(waves[0].pos.distanceTo(contactPoint)<.001);
    const cur=Object.create(View.prototype);
    cur.scene=new Group(); cur.fx=[]; cur.solids=[]; cur.floorBase=0;
    cur.events(waves);
    assert.equal(cur.fx.length,2);
    const burst=cur.fx.find(f=>f.style), pulse=cur.fx.find(f=>f.front);
    assert.ok(burst.mesh.getObjectByName("earthDragon"));
    assert.equal(pulse.mesh.scale.x,8);
    const retired=[];
    cur.scene.traverse(n=>{
      if(n.material) {
        assert.equal(n.geometry.userData.reusable,true);
        const entry={count:0};
        n.material.addEventListener("dispose",()=>entry.count++);
        retired.push(entry);
      }
    });
    cur.updateEffects(w.frame,1,0);
    assert.equal(cur.fx.length,0);
    assert.equal(cur.scene.children.length,0);
    assert.ok(retired.every(r=>r.count===1));
  }
});

test("CPU enters the sweep against lateral travel, converts a bolt stagger and confirms a neutral melee",()=>{
  const cpu=new Cpu(4,()=>.99);
  const sweep=duel(25), [shooter,runner]=sweep.f;
  runner.vel.x=5;
  sweep.tick([cpu.sample(sweep,shooter)]);
  assert.equal(shooter.move,kit.special_shot.branch);

  const w=duel(7), [a]=w.f, gunner=new Cpu(4,()=>.99);
  for(let i=0;i<60 && a.move!==kit.special_melee;i++) w.tick([gunner.sample(w,a)]);
  assert.equal(a.move,kit.special_melee);
  assert.equal(a.canceledMove,kit.main_shot);
  const close=duel(5), [lancer]=close.f;
  close.tick([press("special_melee")]);
  until(close,()=>lancer.confirmedMelee());
  const input=cpu.sample(close,lancer);
  assert.deepEqual(input.press,["melee"]);
  close.tick([input]);
  until(close,()=>lancer.move===kit.melee);
});

test("three sculpted projectile bodies have different silhouettes and finishes, with owned trail materials",()=>{
  const [a]=duel(30).f;
  const moves=[kit.main_shot,kit.charge_shot,kit.sub_shot.followup];
  const bodies=[], bounds=[];
  for(const [i,m] of moves.entries()) {
    const s={type:"bolt",a,m,index:0,age:5,radius:1,pos:v(),dir:v(0,0,1)};
    const first=weaponArt(s), twin=weaponArt(s);
    const body=first.children[0], dust=first.userData.particles;
    assert.equal(body.geometry,twin.children[0].geometry);
    assert.equal(body.material,twin.children[0].material);
    assert.ok(body.geometry.userData.reusable && body.material.userData.reusable);
    bodies.push(body.geometry);
    body.geometry.computeBoundingBox();
    bounds.push(body.geometry.boundingBox.getSize(v()));
    const finishes=new Set(body.geometry.attributes.finish.array);
    assert.deepEqual(finishes,i<2 ? new Set([plasma,metal]) : new Set([metal,light,holoTech]));
    const u=dust.material.uniforms;
    assert.equal(u.family.value,i<2 ? 8 : 1);
    assert.ok(!u.coreColor.value.equals(u.dye.value));
    if(i<2) assert.equal(u.secondaryFamily.value,1);
    if(i===1) assert.ok(u.spiral.value>0);
    if(i===2) assert.ok(u.spread.value<.25);
    const retired=[];
    for(const item of [body.geometry,body.material,dust.geometry,dust.material,twin.userData.particles.material])
      item.addEventListener("dispose",()=>retired.push(item));
    disposeTransient(first);
    assert.deepEqual(retired,[dust.material]);
    disposeTransient(twin);
    assert.deepEqual(retired,[dust.material,twin.userData.particles.material]);
  }
  assert.equal(new Set(bodies).size,3);
  assert.ok(bounds[1].y>bounds[0].y && bounds[2].z>bounds[1].z);
});

test("both wrists track the sweep through windup, ignition and recovery, and the tassel freezes on the action clock",async()=>{
  const cur=await loadRig("polearm_z"), [a]=duel(25).f;
  const gear=cur.gear[0], limbs=cur.rig.limbs, m=kit.special_shot.branch;
  const shaft=()=>v(0,1,0).applyQuaternion(gear.group.getWorldQuaternion(new Quaternion()));
  for(const air of [0,1]) {
    a.flightBlend=air; a.ground=!air; a.startMove(m,a.axis,a.opponent);
    a.canceledMove=null;
    let previous;
    for(let t=0;t<=m.startup_ticks+m.active_ticks+m.recovery_ticks;t++) {
      a.frame=a.time=t;
      poseFighter(cur,a);placeGear(cur,a);
      const axis=shaft(), grips=limbs[5].tip.getWorldPosition(v()).sub(limbs[1].tip.getWorldPosition(v()));
      assert.ok(grips.dot(axis)>.16 && grips.cross(axis).length()<.002);
      if(previous) assert.ok(axis.angleTo(previous)<.55);
      previous=axis;
      if(t>=m.startup_ticks && t<m.startup_ticks+m.active_ticks)
        assert.ok(Math.abs(degrees(axis)-(-28+56*beamSweepProgress(t-m.startup_ticks,m.active_ticks)))<.02);
    }
  }
  a.vel.set(0,0,14);
  a.frame=a.time=15;
  placeGear(cur,a);
  const fast=gear.tassel.quaternion.clone();
  placeGear(cur,a);
  assert.deepEqual(gear.tassel.quaternion.toArray(),fast.toArray());
  a.vel.set(0,0,0);placeGear(cur,a);
  assert.ok(gear.tassel.quaternion.angleTo(fast)>.2);
});

test("the live Long Yan audit reaches all twelve accents and preserves bone lengths and exact hitstop",()=>{
  const temp=mkdtempSync(join(tmpdir(),"long-yan-rig-"));
  try {
    const out=join(temp,"audit.json");
    execFileSync(process.execPath,[fileURLToPath(new URL("../scripts/audit-character-rsi.mjs",import.meta.url)),
      "--fighter","polearm_z","--out",out]);
    const audit=JSON.parse(readFileSync(out));
    const {kit:report,motion}=audit.forms.polearm_z;
    assert.equal(report.baseMoves,8);
    assert.deepEqual(audit.vfx.particleOnly,[]);
    assert.equal(audit.vfx.beamDyes.coverage,"15/15");
    assert.ok(motion.headGazeErrorDeg.p95<1,JSON.stringify(motion.headGazeErrorDeg));
    assert.deepEqual(new Set(report.accents.reachable),new Set([...Object.keys(kit),"dragonSweep","pressure","guardSnipe","dragonVaultSlam"]));
    assert.equal(report.accents.reachableCount,12);
    assert.ok(motion.maxBoneError<=.001);
    assert.ok(motion.holdComparisons>0);
    assert.equal(motion.maxHoldDrift,0);
  } finally { rmSync(temp,{recursive:true,force:true}); }
});

const slam=kit.special_melee.branch;
const vault=(w,side=1)=>w.tick([{specialMeleeAxis:{x:side,z:0},...press("special_melee")}]);

test("the lateral vault cuts guidance on lift, reaches a 3.4 m apex and armors only the plunge",()=>{
  for (const side of [-1,1]) {
    const w=duel(12),[a,b]=w.f;
    vault(w,side);
    assert.equal(a.move,slam);
    assert.deepEqual([slam.startup_ticks,slam.active_ticks,slam.super_armor_start_tick,slam.super_armor_end_tick],
      [8,24,20,31]);
    until(w,()=>a.frame===slam.startup_ticks-1);
    assert.equal(a.trackEpoch,0);
    w.tick();
    assert.equal(a.trackEpoch,1);
    assert.ok(a.pos.y>0 && !a.ground);
    assert.equal(a.ammo.special_melee.cd,kit.special_melee.cooldown_ticks);
    assert.ok(!a.available("special_melee",slam) && !a.available("special_melee",kit.special_melee));
    until(w,()=>a.frame===slam.super_armor_start_tick-1);
    assert.ok(Math.abs(a.pos.y-3.4)<1e-8 && Math.abs(a.pos.x-side*3.2)<1e-8);
    w.tick();
    assert.ok(a.vel.y<0);
    assert.ok(w.hit(b,a,b.kit.main_shot,"shot"));
    assert.equal(a.move,slam);
    assert.equal(a.stun,0);
    until(w,()=>w.events.some(e=>e.type==="wave"));
    assert.equal(w.events.find(e=>e.type==="wave").radius,5.4);
    assert.ok(a.ground && Math.abs(a.pos.z-11)<1e-8);
    assert.equal(a.trackEpoch,1);
    until(w,()=>!a.move);
    assert.ok(!a.available("special_melee"));
  }
  const w=duel(10),[a,b]=w.f;
  vault(w);
  until(w,()=>!a.ground);
  w.hit(b,a,b.kit.main_shot,"shot");
  assert.equal(a.move,null);
  for (let t=0;t<100;t++) { w.tick(); assert.ok(!w.events.some(e=>e.type==="wave")); }
});

test("ground rupture tests the exact radius and cover, hits once and converts only on confirmation",()=>{
  for (const [distance,wall,delivery] of [[12,false,"contact"],[16.39,false,"wave"],[16.41,false,null],[15,true,null]]) {
    for (const route of ["melee","sub_shot"]) {
      const terrain=new ArenaTerrain();
      if (wall) terrain.solids.push(new Box3(v(-3,0,13),v(3,4,13.5)));
      const w=duel(distance,terrain),[a,b]=w.f;
      vault(w);
      until(w,()=>w.events.some(e=>e.type==="wave"));
      const hits=w.events.filter(e=>e.type==="hit" && e.attacker===a);
      assert.equal(hits.length,delivery ? 1 : 0);
      if (delivery) assert.equal(hits[0].delivery,delivery);
      assert.equal(!!a.confirmedMelee(),!!delivery);
      w.tick([press(route)]);
      if (delivery) {
        until(w,()=>a.move!==slam);
        assert.equal(a.move,route==="melee" ? kit.melee : kit.sub_shot.followup);
        assert.equal(a.canceledMove,slam);
        if (route==="sub_shot") {
          until(w,()=>w.events.some(e=>e.type==="fire" && e.move===kit.sub_shot.followup));
          assert.equal(a.ammo.sub_shot.n,0);
        }
      } else {
        until(w,()=>a.frame===slam.cancel_window_end-2);
        w.tick([press(route)]);
        assert.equal(a.move,slam);
        assert.equal(b.hp,b.def.hp_max);
      }
    }
  }
});

test("vault CPU selects an attack side against air or fire and snipes a wave-only stagger",()=>{
  for (const air of [false,true]) {
    const w=duel(13),[a,b]=w.f,cpu=new Cpu(4,()=>.99);
    if (air) {b.pos.y=2.4; b.ground=false;}
    else b.begin("main_shot");
    w.tick([cpu.sample(w,a)]);
    assert.equal(a.move,slam);
  }
  const w=duel(15),[a]=w.f,cpu=new Cpu(4,()=>.99);
  vault(w); until(w,()=>a.confirmedMelee());
  w.tick([cpu.sample(w,a)]);
  until(w,()=>a.move!==slam);
  assert.equal(a.move,kit.sub_shot.followup);
});

test("vault, drill and impale compose only the seat's own contact, including in a four-seat match",()=>{
  const world=new Match(data,["polearm_z","caster_a","polearm_z","caster_a"],
    {radius:90,P1Spawn:[0,0,0],EnemySpawn:[0,0,12]});
  const [a,b,ally,other]=world.f;
  const view={models:world.f.map(()=>({})),actionCameraEnabled:true,reducedMotion:{matches:false},clip:(_p,_d,n)=>n};
  function camera(seat,actor) {
    const actionCam=createActionCamera();
    sampleActionCamera({slot:seat,actionCam,look:v(),camera:new PerspectiveCamera()},actor,actor.opponent,
      1/60,world.frame,true,world.f,view);
    assert.ok(Math.abs(actionCam.roll)<=3.5*Math.PI/180);
    return actionCam.mode;
  }
  for (const m of [slam,kit.special_melee,kit.melee.branches.finish]) {
    a.startMove(m,a.axis,b);
    for (const t of [m.super_armor_start_tick,m.startup_ticks]) {
      a.frame=t;
      assert.equal(camera(a.slot,a),null);
    }
    const impact={move:m,frame:world.frame,kind:"heavy",attackerSlot:ally.slot,delivery:"contact"};
    view.models[b.slot].impact=impact;
    assert.equal(camera(a.slot,a),null);
    impact.attackerSlot=a.slot; impact.delivery="wave";
    assert.equal(camera(a.slot,a),null);
    impact.delivery="contact";
    assert.equal(camera(a.slot,a),"clashCloseup");
    for (const spectator of [b,ally,other]) {
      assert.equal(camera(spectator.slot,a),null);
      assert.equal(camera(spectator.slot,spectator),null);
    }
    view.models[b.slot].impact=null;
  }
});

test("the sixteen forms keep 128 base slots and the spear routes have four/four/four/three earned beats",()=>{
  const kits=Object.values(data.roster).flatMap(def=>def.has_mecha_form ? [def.moves,def.mecha] : [def.moves]);
  assert.equal(kits.length,16);
  assert.ok(kits.every(k=>Object.keys(k).length===8));
  const {front,left,right,back}=kit.melee.branches;
  function names(m) { const beats=[]; for (;m;m=m.nextMelee) beats.push(m.name); return beats; }
  assert.deepEqual(names(front),["探龙枪","盘尾回挑","连环龙刺","贯云送枪"]);
  assert.deepEqual(names(left),["盘龙扫","换把送枪","盘尾回挑","贯云送枪"]);
  assert.deepEqual(names(right),["游龙过隙","换把送枪","蛇矛穿林","贯云送枪"]);
  assert.deepEqual(names(back),["回马枪","换把送枪","贯云送枪"]);
  assert.equal(front.skillCancel,"special_melee");
  assert.equal(left.skillCancel,"sub_shot");
});

test("the spear-bound cone and axial rings freeze, share geometry and retire their own materials",()=>{
  const scene=new Group(),[a]=duel(20).f,cur={gear:[{group:new Group()}]};
  const gear=cur.gear[0].group;
  gear.position.set(1,2,3); gear.rotation.x=Math.PI*.38;
  const m=kit.special_melee;
  a.startMove(m,a.axis,a.opponent);
  const draw=()=>placeSpearFx(cur,a,scene,disposeTransient);
  a.frame=m.startup_ticks-1; draw(); assert.equal(scene.children.length,0);
  let geometries;
  for (let pass=0;pass<3;pass++) {
    a.frame=m.startup_ticks+1; draw();
    const fx=cur.spearFx;
    assert.ok(fx.cone.position.distanceTo(gear.localToWorld(v(0,1.7,0)))<1e-8);
    assert.equal(fx.rings.length,4);
    const first=fx.rings[0].position.clone();
    draw();
    assert.deepEqual(fx.rings[0].position,first);
    const originalSize=fx.rings[0].scale.x;
    a.frame++; draw();
    assert.ok(fx.rings[0].scale.x>originalSize);
    assert.ok(fx.rings[0].position.clone().sub(first).normalize().dot(a.launchDir)<-.999);
    const parts=[fx.cone,fx.dragon,...fx.rings], disposed=[];
    if (geometries) parts.forEach((mesh,i)=>assert.equal(mesh.geometry,geometries[i]));
    geometries=parts.map(mesh=>mesh.geometry);
    for (const mesh of parts) {
      assert.equal(mesh.geometry.userData.reusable,true);
      mesh.material.addEventListener("dispose",()=>disposed.push(mesh.material));
    }
    a.frame=m.startup_ticks+m.active_ticks; draw();
    assert.equal(scene.children.length,0);
    assert.equal(new Set(disposed).size,parts.length);
    assert.equal(disposed.length,parts.length);
  }
  const fx=dragonImpact({type:"wave",move:slam,pos:v(),frame:100,radius:5.4});
  assert.deepEqual(fx.mesh.children.map(n=>n.name),["Faults","Halo","Dome"]);
  const initial=fx.mesh.scale.x;
  assert.ok(advanceDragonImpact(fx,116));
  assert.ok(fx.mesh.scale.x>initial && fx.mesh.scale.x<5.4);
  assert.equal(advanceDragonImpact(fx,126),false);
  disposeTransient(fx.mesh);
});

test("WebGL2 and forced WebGL1 retire three Long Yan mirror pairs without resource growth",()=>{
  const temp=mkdtempSync(join(tmpdir(),"longyan-mirrors-"));
  try {
    let out=new URL("../media/exvs2-k3-mirrors.json",import.meta.url);
    if (process.env.LONGYAN_LIVE_GPU==="1") {
      out=join(temp,"mirrors.json");
      execFileSync(process.execPath,[fileURLToPath(new URL("../scripts/capture-character-rsi.cjs",import.meta.url)),
        "--fighter","polearm_z","--mode","mirrors","--out",out]);
    }
    const result=JSON.parse(readFileSync(out));
    for (const [row,version] of [[result.webgl2,/^WebGL 2/],[result.webgl1,/^WebGL 1/]]) {
      assert.match(row.version,version);
      for (const key of ["webglErrors","shaderErrors","failedPrograms","consoleErrors","pageErrors"])
        assert.equal(row[key],0,key);
      assert.equal(row.dragonResources.length,3);
      assert.ok(row.dragonResources[0].geometries>0);
      for (const counts of row.dragonResources) assert.deepEqual(counts,row.dragonResources[0]);
    }
  } finally { rmSync(temp,{recursive:true,force:true}); }
});

test("the world gaze solver sights through a rotating chest and a displaced neck pivot",()=>{
  const root=new Group(),chest=new Group(),neck=new Group(),head=new Group(),headfront=new Group();
  root.add(chest); chest.add(neck); neck.add(head); head.add(headfront);
  chest.position.set(.1,1.2,-.05); neck.position.set(.08,.32,.04);
  head.position.set(.02,.15,.09); headfront.position.set(-.03,.02,.16);
  const errors=[];
  for (let i=0;i<240;i++) {
    const t=i*Math.PI/45;
    root.rotation.y=t; chest.rotation.set(.8*Math.sin(t),.9*Math.cos(t),.15*t);
    neck.rotation.set(.15,.25,-.12); head.rotation.set(-.1,.2,.3);
    const target=v(2*Math.sin(t),2.1*Math.cos(t),-2);
    sightPolearm({head,headfront,neck},target);
    const origin=head.getWorldPosition(v());
    errors.push(headfront.getWorldPosition(v()).sub(origin).angleTo(target.add(v(0,1,0)).sub(origin))*180/Math.PI);
  }
  errors.sort((a,b)=>a-b);
  assert.ok(errors[Math.ceil(.95*errors.length)-1]<1e-4);
});

test("the released rig keeps both hands on the shaft on every beat, including the full horizontal revolution",async()=>{
  const cur=await loadRig("polearm_z"),[a,b]=duel(8).f, {limbs}=cur.rig;
  const {front,left,right,back}=kit.melee.branches;
  const beats=new Set([kit.special_melee,slam]);
  for (let entry of [front,left,right,back])
    for (;entry;entry=entry.nextMelee) beats.add(entry);
  for (const m of beats) {
    a.startMove(m,a.axis,b);
    a.canceledMove=null;
    let lastYaw,turn=0;
    for (let t=0;t<m.startup_ticks+m.active_ticks;t++) {
      a.time=a.frame=t;
      poseFighter(cur,a); placeGear(cur,a);
      const axis=v(0,1,0).applyQuaternion(cur.gear[0].group.getWorldQuaternion(new Quaternion()));
      const grip=limbs[5].tip.getWorldPosition(v()).sub(limbs[1].tip.getWorldPosition(v()));
      assert.ok(grip.dot(axis)>.16 && grip.cross(axis).length()<.002,m.name+" frame "+t);
      const yaw=Math.atan2(axis.x,axis.z);
      if (lastYaw!==undefined && t>m.startup_ticks*.4)
        turn+=Math.atan2(Math.sin(yaw-lastYaw),Math.cos(yaw-lastYaw));
      lastYaw=yaw;
    }
    if (m.spearStroke==="wheel") assert.ok(turn>Math.PI*1.85,"sweep radians "+turn);
  }
});

test("a live locked bolt loses the vault on lift-off and an airborne cast lands on the supporting deck",()=>{
  const w=duel(23),[a,b]=w.f;
  w.tick([{}, {releaseShot:true}]);
  until(w,()=>w.weapons.some(s=>s.type==="bolt" && s.a===b));
  const bolt=w.weapons.find(s=>s.type==="bolt");
  assert.ok(bolt.locked);
  vault(w);
  until(w,()=>a.frame===slam.startup_ticks-1);
  assert.ok(bolt.locked);
  w.tick();
  assert.equal(bolt.locked,false);
  assert.equal(a.trackEpoch,1);

  const terrain=new ArenaTerrain();
  terrain.solids.push(new Box3(v(-5,0,7),v(5,2,14)));
  const raised=duel(30,terrain),[jumper]=raised.f;
  jumper.pos.y=5; jumper.ground=false;
  vault(raised,-1);
  until(raised,()=>raised.events.some(e=>e.type==="wave"));
  const wave=raised.events.find(e=>e.type==="wave");
  assert.equal(wave.pos.y,2);
  assert.equal(wave.radius,5.4);
  assert.ok(jumper.ground && jumper.pos.z>=7 && jumper.pos.z<=14);
  while (jumper.move) {raised.tick(); assert.ok(!raised.events.some(e=>e.type==="wave"));}
});
