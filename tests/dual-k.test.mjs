import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Group, Vector3 } from "three";
import { Match, prepare, CHARGE_TICKS } from "../web/combat.js";
import { Cpu } from "../web/ai.js";
import { skillCombatInfo } from "../web/armament-hud.js";
import { actionPhase } from "../web/move-style.js";
import { scoreFor, sequenceAt } from "../web/skill-choreography.js";
import { loadRig } from "../scripts/character-rsi-rig.mjs";
import { poseFighter } from "../web/choreography.js";
import { placeGear } from "../web/held-gear.js";
import { weaponArt } from "../web/weapon-art.js";
import { metal, plasma, holoTech } from "../web/projectile-surface.js";
import { particleFamilies } from "../web/shot-particles.js";
import { View, disposeTransient } from "../web/view.js";
import { buildImpact, triggerImpact } from "../web/hit-impact.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const duel=(distance=35)=>new Match(data,["dual_k","caster_a"],{
  radius:100,P1Spawn:[0,0,0],EnemySpawn:[0,0,distance],
});
const orbitInput={z:-1,press:["sub_shot"]};

test("neutral K keeps the delayed crescent and confirms a blue thrust directly into one airborne black-sword knockdown",()=>{
  for (const cancel of [false,true]) {
    const w=duel(20), [a,b]=w.f, hits=[], fires=[];
    w.tick([{press:["special_shot"]}]);
    const cast=a.move;
    until(w,()=>w.weapons.some(s=>s.swordOwner===a));
    const blade=w.weapons.find(s=>s.swordOwner===a), launched=w.frame;
    assert.ok(blade.locked && blade.pos.x<0 && blade.dir.x<0);
    let peak=0;
    for (let tick=0;tick<145;tick++) {
      w.tick([cancel && tick===0 ? {press:["boost"],x:1} : {}]);
      if (w.events.some(e=>e.type==="fire" && e.move===cast)) fires.push(w.frame-launched);
      for(const e of w.events.filter(e=>e.type==="hit")) {
        hits.push(e);
        if(e.move.variant==="spiritThrust") {
          assert.equal(a.move.variant,"nightfallCut"); assert.equal(a.frame,0);
          assert.equal(a.castOpponent,b);
        }
        if(e.move.variant==="nightfallCut") {
          assert.equal(e.delivery,"contact"); assert.ok(!a.ground && !b.ground && b.down);
          assert.ok(b.vel.y>=8 && Math.hypot(b.vel.x,b.vel.z)>=27);
        }
      }
      if(a.move?.variant==="nightfallCut") peak=Math.max(peak,a.pos.y);
    }
    assert.deepEqual(fires,cancel ? [] : [5]);
    assert.deepEqual(hits.map(e=>e.move.damage),cancel ? [48,152] : [84,48,152]);
    assert.deepEqual(hits.map(e=>e.correction),cancel ? [100,94] : [100,92,86]);
    assert.equal(hits.at(-1).kind,"knockdown");
    assert.ok(peak>2.5 && !w.weapons.length);
    assert.equal(a.ammo.special_shot.n,0);
    assert.ok(!cast.branch.spiritSword && !a.ultimate.nextStage.nextStage.spiritSword);
  }
});
test("the airborne finisher raises the black sword above his head and chops forward with the off hand empty",async()=>{
  const cur=await loadRig("dual_k"), w=duel(20), [a]=w.f, sword=cur.gear[1].group;
  w.tick([{press:["special_shot"]}]);
  until(w,()=>a.move?.variant==="nightfallCut");
  for (const frame of [8,17]) {
    until(w,()=>a.frame===frame);
    cur.root.position.copy(a.pos);
    cur.root.rotation.y=Math.atan2(a.face.x,a.face.z);
    poseFighter(cur,a); placeGear(cur,a);
    const hand=sword.getWorldPosition(new Vector3()), head=cur.rig.head.getWorldPosition(new Vector3());
    const edge=sword.localToWorld(new Vector3(0,1,0)).sub(hand).normalize();
    assert.ok(sword.visible && !cur.gear[0].group.visible);
    if(frame===8) assert.ok(hand.y>head.y+.15 && edge.y>.9);
    else assert.ok(hand.y<head.y-.15 && edge.y<0 && edge.dot(a.face)>.8);
  }
});

test("the detached blade circles on three distinct bearings; a broken lock keeps all three passes committed",()=>{
  for(const confirmPass of [0,2,3]) {
    const w=duel(25),[a,b]=w.f;
    w.tick([{press:["special_shot"]}]); until(w,()=>w.weapons.some(s=>s.swordOwner));
    const sword=w.weapons.find(s=>s.swordOwner);
    w.tick([{press:["boost"],x:1},{press:["boost"],held:{boost:true},x:1}]);
    assert.equal(sword.locked,false);
    const centre=sword.flight.centre.clone(), angles=[], hits=[];let traces=0, returned=false;
    for(let tick=0;tick<220;tick++) {
      const f=sword.flight;
      if(f.phase==="thrust" && !f.tick && !sword.returning) {
        angles.push(f.angle);
        if(f.pass===confirmPass) { b.pos.copy(centre);b.pos.y--;b.vel.set(0,0,0); }
      }
      w.tick([{}, angles.length<confirmPass || !confirmPass ? {x:1} : {}]);
      assert.ok(f.centre.distanceTo(centre)<.0001);
      traces+=w.events.filter(e=>e.type==="tracer" && e.move===sword.m && e.tint===0x398eff).length;
      returned ||= sword.returning;
      hits.push(...w.events.filter(e=>e.type==="hit"));
    }
    assert.equal(angles.length,confirmPass || 3);
    for(let i=1;i<angles.length;i++)assert.ok(Math.cos(angles[i]-angles[i-1])<0);
    assert.ok(traces>12 && returned && !w.weapons.includes(sword));
    assert.deepEqual(hits.map(e=>e.move.variant),confirmPass ? ["spiritThrust","nightfallCut"] : []);
  }
});

test("the automatic leap follows the struck opponent after switching locks, and obeys walls and interruptions",()=>{
  for(const mode of ["switch","wall","interrupted"]) {
    const w=new Match(data,["dual_k","caster_a","melody","rin"],{radius:90,P1Spawn:[0,0,0],EnemySpawn:[0,0,20]});
    const [a,b,,other]=w.f;other.pos.set(22,0,-5);
    w.tick([{press:["special_shot"]}]); until(w,()=>w.weapons.some(s=>s.swordOwner));
    w.tick([{press:["boost","lock"],x:1}]); assert.equal(a.opponent,other);
    const blade=w.weapons.find(s=>s.swordOwner);
    until(w,()=>blade.flight.phase==="thrust");
    if(mode==="interrupted") w.hit(other,a,{...other.kit.main_shot,hitstun_ticks_override:100});
    until(w,()=>w.events.some(e=>e.type==="hit" && e.move.variant==="spiritThrust"));
    if(mode==="interrupted") { assert.notEqual(a.move?.variant,"nightfallCut"); continue; }
    assert.equal(a.castOpponent,b);
    if(mode==="wall"){
      const z=(a.pos.z+b.pos.z)/2;
      w.terrain.slide=(old,p)=>{if(old.z<z)p.z=Math.min(p.z,z-.4);};
      w.terrain.clip=(p,d,n)=>d.z>.01&&p.z<z ? Math.min(n,(z-p.z)/d.z) : n;
    }
    const hits=[];
    for(let i=0;i<65;i++){w.tick();hits.push(...w.events.filter(e=>e.move?.variant==="nightfallCut" && e.type==="hit"));}
    assert.deepEqual(hits.map(e=>e.a.slot),mode==="wall"?[]:[b.slot]);
  }
});
function until(w,condition,limit=180) {
  for(let i=0;i<limit && !condition();i++) w.tick();
  assert.ok(condition(),"expected combat state within "+limit+" ticks");
}
function heldCharge(w) {
  for(let i=0;i<CHARGE_TICKS;i++) w.tick([{held:{main_shot:true}}]);
  w.tick();
  assert.equal(w.f[0].move,w.f[0].kit.charge_shot);
}

test("back sub selects the two-round magazine's pincer and all three cancels work on the first recovery frame",()=>{
  for (const key of ["special_shot","special_melee","main_shot"]) {
    const w=duel(), [a]=w.f, base=a.kit.sub_shot;
    w.tick([orbitInput]);
    const m=a.move;
    assert.equal(m,base.branch);
    assert.equal(m.variant,"orbitBlades");
    assert.deepEqual([m.startup_ticks,m.active_ticks,m.recovery_ticks],[16,9,26]);
    assert.deepEqual([m.damage,m.down_value,m.projectile_speed_mps,m.homing_turn_rate_rad_per_sec],[58,20,34,2.1]);
    assert.deepEqual(m.cancel_routes,["special_shot","special_melee","main_shot"]);
    assert.deepEqual([m.ammo_max,m.burst_count,m.burst_interval_ticks,m.burst_spread_angle_deg],[2,2,3,24]);
    assert.ok(m.burst_spread_angle_deg>base.burst_spread_angle_deg);
    assert.match(skillCombatInfo(m),/25–50 F → 特射／特格／主射/);
    until(w,()=>a.frame===m.startup_ticks-1);
    assert.equal(a.ammo.sub_shot.n,2);
    w.tick();
    assert.equal(a.ammo.sub_shot.n,1);
    assert.ok(w.events.some(e=>e.type==="fire" && e.move===m));
    for(let t=1;t<m.burst_interval_ticks;t++) {
      w.tick();assert.ok(!w.events.some(e=>e.type==="fire"));
    }
    w.tick();
    assert.ok(w.events.some(e=>e.type==="fire" && e.move===m));
    until(w,()=>a.frame===m.cancel_window_start-1);
    const blades=w.weapons.filter(s=>s.type==="bolt");
    assert.equal(blades.length,2);
    assert.equal(blades[0].age-blades[1].age,3);
    assert.ok(blades[0].dir.x<-.12 && blades[1].dir.x>.12);
    const input=key==="main_shot" ? {releaseShot:true} : {press:[key]};
    w.tick([input]);
    assert.equal(a.move,m);
    w.tick();
    assert.equal(a.move,a.kit[key]);
    assert.equal(a.ammo.sub_shot.n,1);
    assert.equal(w.weapons.filter(s=>blades.includes(s)).length,2);
  }
  for (const input of [{},{z:1},{x:1}]) {
    const w=duel();
    w.tick([{...input,press:["sub_shot"]}]);
    assert.equal(w.f[0].move,w.f[0].kit.sub_shot);
  }
});

test("both orbit blades bank inward on tick 24, cross the firing line, and catch their moving owner",()=>{
  const w=duel(), [a]=w.f;
  w.tick([orbitInput]);
  until(w,()=>w.weapons.filter(s=>s.type==="bolt").length===2);
  const blades=w.weapons.filter(s=>s.type==="bolt"), crossed=new Set(), caught=new Set();
  const sign=s=>s.index ? 1 : -1;
  for (let t=0;t<95;t++) {
    w.tick([t>34 ? {x:.65} : {}]);
    for (const s of blades) {
      if (s.age===24) {
        assert.equal(s.returning,false);
        assert.ok(sign(s)*s.pos.x>2);
      }
      if (s.age===25) assert.equal(s.returning,true);
      if (s.returning && s.age<47 && sign(s)*s.pos.x<-.30) crossed.add(s);
      if (!caught.has(s) && !w.weapons.includes(s)) {
        assert.ok(s.returning && s.pos.distanceTo(a.pos.clone().add(new Vector3(0,1,0)))<1);
        caught.add(s);
      }
    }
  }
  assert.equal(crossed.size,2);
  assert.equal(caught.size,2);
});

test("a previously landed blade can damage the same opponent once again on its return",()=>{
  const w=duel(9), [a,b]=w.f;
  w.tick([orbitInput]);
  until(w,()=>a.hitCount===2);
  const blade=w.weapons.find(s=>s.type==="bolt" && !s.index);
  assert.ok(blade.hit && !blade.returning);
  until(w,()=>blade.returning);
  assert.equal(blade.hit,false);
  // Step into the swept segment on the crossed lane.
  b.pos.copy(blade.pos).addScaledVector(blade.dir,.25).y=0;
  w.tick();
  assert.ok(w.events.some(e=>e.type==="hit" && e.delivery==="shot" && e.move.variant==="orbitBlades"));
  assert.ok(blade.hit);
  const hp=b.hp;
  b.pos.copy(blade.pos).y=0;
  w.tick();
  assert.equal(b.hp,hp);
});

test("a released CS buffers blink until the recovery cancel and the CPU follows a confirmed flash",()=>{
  const w=duel(8), [a]=w.f;
  heldCharge(w);
  assert.deepEqual(a.move.cancel_routes,["special_shot","special_melee"]);
  until(w,()=>a.frame===a.move.cancel_window_start-1);
  w.tick([{press:["special_melee"]}]);
  assert.equal(a.move,a.kit.charge_shot);
  w.tick();
  assert.equal(a.move,a.kit.special_melee);
  const ai=duel(13), [actor,opponent]=ai.f, cpu=new Cpu(4,()=>.9);
  heldCharge(ai);
  until(ai,()=>actor.frame>=actor.move.cancel_window_start && opponent.stun && !actor.stop);
  const input=cpu.sample(ai,actor);
  assert.deepEqual(input.press,["special_melee"]);
  ai.tick([input]);
  assert.equal(actor.move,actor.kit.special_melee);

  const flank=duel(13);
  flank.f[1].vel.x=5;
  flank.tick([new Cpu(4,()=>.9).sample(flank,flank.f[0])]);
  assert.equal(flank.f[0].move.variant,"orbitBlades");
});

function wakeView() {
  return Object.assign(Object.create(View.prototype),{scene:new Group(),fx:[],models:[]});
}
test("星轨折光 releases three dimensional wakes and lands two crossing contacts into the crescent",()=>{
  const w=duel(8), [a]=w.f, view=wakeView(), deliveries=[], releases=[], flight=[];
  a.aw=a.def.awaken_max;
  w.tick([{held:{awaken:true}}]);
  w.tick();
  w.tick([{held:{awaken:true}}]);
  for (let tick=0;tick<200;tick++) {
    w.tick();
    const wave=w.weapons.find(s=>s.type==="bolt" && s.m===a.ultimate.nextStage.nextStage);
    if (wave) flight.push(wave.age);
    for (const e of w.events.filter(e=>e.move?.ultimateName==="星轨折光")) {
      if (e.type==="moveRelease") {
        releases.push(e.move);
        view.events([e]);
      }
      if (e.type==="hit") deliveries.push(e.delivery);
    }
  }
  assert.deepEqual(deliveries,["contact","contact","shot"]);
  assert.deepEqual(releases,[a.ultimate,a.ultimate.nextStage,a.ultimate.nextStage.nextStage]);
  assert.ok(releases[2].arc_visual && flight.length>=3,"crescent travels clear of the second pass");
  assert.equal(view.fx.length,3);
  view.updateEffects(w.frame+1,1,1);
  assert.equal(view.scene.children.length,0);
});

test("blink and four confirmed rush accents shed paired wakes with shared shapes and disposable opacity",()=>{
  const w=duel(15), [a]=w.f, view=wakeView(), beats=[];
  a.begin("special_melee");
  let shape;
  for(let tick=0;tick<190;tick++) {
    w.tick();
    for(const e of w.events.filter(e=>e.type==="warp" || e.type==="hit")) {
      view.events([e]);
      const wake=view.fx.find(f=>f.style);
      if (e.move?.rushClimax) beats.push(a.frame-e.move.startup_ticks);
      assert.equal(!!wake,e.type==="warp" || !!e.move?.rushClimax);
      if (wake) {
        const [cyan,violet]=wake.mesh.children;
        assert.equal(cyan.geometry,violet.geometry);
        assert.equal(cyan.geometry,shape ??= cyan.geometry);
        assert.deepEqual([cyan,violet].map(x=>x.material.color.getHex()),[0x70edff,0xb18aff]);
        let released=0;
        cyan.material.addEventListener("dispose",()=>released++);
        view.updateEffects(tick,1,1);
        assert.equal(released,1);
      }
    }
  }
  assert.equal(a.hitCount,16);
  assert.deepEqual(beats,[36,65,99,112]);
  assert.equal(view.scene.children.length,0);
});

test("four sculpted projectiles share only like geometry and expose their authored finishes and wake motifs",()=>{
  const kit=duel().f[0].kit, bodies=new Set(), edges=new Set(), silhouettes=new Set();
  for (const [key,finish,family] of [
    ["main_shot",plasma,"lightning"],["charge_shot",holoTech,"lightning"],
    ["sub_shot",holoTech,"lightning"],["special_shot",plasma,"crescent"],
  ]) {
    const shot={type:"bolt",pos:new Vector3(),index:0,m:kit[key]};
    const group=weaponArt(shot), copy=weaponArt(shot);
    const [body,edge,dust]=group.children;
    const u=dust.material.uniforms;
    assert.equal(body.geometry,copy.children[0].geometry);
    assert.equal(edge.material,copy.children[1].material);
    assert.ok(body.geometry.userData.reusable && edge.geometry.userData.reusable);
    assert.ok(body.material.userData.reusable && edge.material.userData.reusable);
    assert.ok(edge.material.transparent && !body.material.transparent);
    assert.ok(body.geometry.attributes.finish.array.includes(finish));
    if (key==="sub_shot") assert.ok(body.geometry.attributes.finish.array.includes(metal));
    assert.equal(u.family.value,particleFamilies[family]);
    assert.ok(u.spiral.value>0 && !u.dye.value.equals(u.coreColor.value));
    assert.equal(u.starWake.value,key==="charge_shot" ? 1 : 0);
    bodies.add(body.geometry); edges.add(edge.geometry);
    body.geometry.computeBoundingBox();
    silhouettes.add(body.geometry.boundingBox.getSize(new Vector3()).toArray().map(x=>x.toFixed(2)).join("/"));
    assert.notEqual(dust.material,copy.userData.particles.material);
    disposeTransient(copy); disposeTransient(group);
  }
  assert.deepEqual([bodies.size,edges.size,silhouettes.size],[4,4,4]);
});

test("electric splinters and the second shock collar reset when the next hit comes from another fighter",()=>{
  const fx=buildImpact(), [a,b]=duel().f, original=fx.sparks.geometry;
  const strike={type:"hit",kind:"heavy",delivery:"contact",pos:b.pos,direction:a.face,attacker:a};
  triggerImpact(fx,strike,10);
  assert.notEqual(fx.sparks.geometry,original);
  assert.ok(fx.sparks.geometry.userData.reusable && fx.secondCollar.visible);
  triggerImpact(fx,{...strike,attacker:b},40);
  assert.equal(fx.sparks.geometry,original);
  assert.equal(fx.secondCollar.visible,false);
});

test("all body accents affect the pose and the released skeleton stays planted and still in hitstop",()=>{
  const kit=duel().f[0].kit;
  const moves=[...Object.values(kit),kit.sub_shot.branch,kit.special_melee.onHitRush,kit.special_melee.branch,kit.special_shot.branch,...Object.values(kit.melee.branches)];
  for(const m of moves) {
    const score=scoreFor("dual_k",m), frame=m.startup_ticks*.44;
    const stroke=rig=>sequenceAt(score,m,frame,actionPhase(m,frame),0,rig);
    assert.notEqual(stroke("dual_k").ribPitch,stroke("unaccented").ribPitch,m.variant || m.move_id);
  }
  const tmp=mkdtempSync(join(tmpdir(),"dual-k-rig-"));
  try {
    const out=join(tmp,"audit.json");
    execFileSync(process.execPath,[fileURLToPath(new URL("../scripts/audit-character-rsi.mjs",import.meta.url)),
      "--fighter","dual_k","--out",out]);
    const report=JSON.parse(readFileSync(out));
    assert.deepEqual(report.vfx.particleOnly,[]);
    assert.equal(report.vfx.beamDyes.coverage,"15/15");
    const {motion,kit:book}=report.forms.dual_k;
    assert.equal(book.baseMoves,8);
    assert.equal(book.accents.reachableCount,17);
    assert.ok(motion.headGazeErrorDeg.p95<1,motion.headGazeErrorDeg.p95);
    assert.ok(motion.maxBoneError<=.001 && motion.holdComparisons>0);
    assert.equal(motion.maxHoldDrift,0);
    assert.ok(motion.clavicleRangeDeg>10 && motion.spineScurveRangeDeg>30);
    assert.ok(motion.p95WristJerk<.268);
  } finally { rmSync(tmp,{recursive:true,force:true}); }
});

test("mirage vault cuts existing guidance on frame four, throws from its apex and shares the blink clock",()=>{
  for (const key of ["main_shot","sub_shot","special_shot"]) {
    const w=duel(18), [a,b]=w.f;
    b.begin("main_shot");
    until(w,()=>w.weapons.some(s=>s.type==="bolt" && s.a===b));
    const incoming=w.weapons.find(s=>s.a===b), epoch=a.trackEpoch;
    w.tick([{z:-1,press:["special_melee"]}]);
    const m=a.move;
    assert.equal(m.variant,"mirageBackflip");
    until(w,()=>a.frame===m.startup_ticks-1);
    assert.ok(incoming.locked && a.trackEpoch===epoch);
    assert.equal(a.ammo.special_melee.cd,0);
    w.tick();
    assert.equal(a.frame,4);
    assert.equal(a.trackEpoch,epoch+1);
    assert.equal(a.broken,0);
    assert.equal(incoming.locked,false);
    assert.equal(a.ammo.special_melee.cd,a.kit.special_melee.cooldown_ticks);
    assert.ok(a.vel.y>0 && a.pos.z<0 && !a.ground);
    until(w,()=>w.events.some(e=>e.type==="fire" && e.move===m));
    assert.equal(a.frame,m.startup_ticks+Math.floor(m.active_ticks/2));
    const pair=w.weapons.filter(s=>s.m===m && s.type==="bolt");
    assert.ok(a.pos.y>2.8 && a.pos.z< -2);
    assert.equal(pair.length,2);
    assert.ok(pair.every(s=>s.dir.y<-.07));
    assert.ok(pair[0].pos.x<pair[1].pos.x && pair[0].dir.x>0 && pair[1].dir.x<0);
    until(w,()=>a.frame===m.cancel_window_start);
    assert.ok(a.vel.y<0 && a.pos.z< -5);
    w.tick([key==="main_shot" ? {releaseShot:true} : {press:[key]}]);
    assert.equal(a.canceledMove,m);
    assert.equal(a.move,a.kit[key]);
    assert.equal(a.available("special_melee"),false);
  }
  const w=duel(35), [a]=w.f;
  w.tick([{z:-1,press:["special_melee"]}]);
  const m=a.move;
  until(w,()=>a.frame===m.startup_ticks+m.active_ticks-1);
  assert.ok(Math.abs(a.pos.z+6.2)<1e-6 && a.pos.y<.01);
});

test("a lateral cross-cut travels 4.4 m and both fixed crescent lanes catch an actual Step after guidance breaks",()=>{
  for(const side of [-1,1]) {
    const w=duel(18), [a,b]=w.f;
    w.tick([{x:side,press:["special_shot"]}]);
    const m=a.move;
    assert.equal(m.variant,"crossCrescent");
    until(w,()=>w.weapons.filter(s=>s.type==="bolt").length===2);
    const pair=w.weapons.filter(s=>s.type==="bolt");
    assert.equal(a.ammo.special_shot.n,0);
    assert.ok(pair[1].pos.x>pair[0].pos.x);
    for (const bolt of pair) {
      const art=weaponArt(bolt);
      assert.ok(art.children[0].isMesh && art.children[1].isMesh && art.userData.particles);
      disposeTransient(art);
    }
    until(w,()=>a.frame===m.startup_ticks+m.active_ticks-1);
    assert.ok(Math.abs(a.pos.x-side*4.4)<.001);
    until(w,()=>pair[1].pos.x<pair[0].pos.x);
    until(w,()=>w.frame===m.startup_ticks+30);
    w.tick([{}, {x:side,press:["step"]}]);
    assert.equal(b.mobility,"step");
    assert.ok(pair.every(s=>!s.locked));
    until(w,()=>w.events.some(e=>e.type==="hit" && e.attacker===a && e.move===m));
    assert.ok(side*b.pos.x>1);
  }
  const w=duel(20),[a]=w.f;
  w.tick([{x:1,press:["special_shot"]}]);
  const m=a.move;
  until(w,()=>a.frame===m.cancel_window_start);
  w.tick([{press:["special_melee"]}]);
  assert.equal(a.canceledMove,m);
  assert.equal(a.move,a.kit.special_melee);
});

test("blink phantoms, directional flash planes and the final star-cross retire every owned material once",()=>{
  const w=duel(14),[a]=w.f,view=wakeView(), seen=new Map(), shapes=new Map();
  a.begin("special_melee");
  for(let i=0;i<200;i++) {
    w.tick();
    for(const e of w.events.filter(e=>e.type==="warp" || e.type==="hit")) {
      view.events([e]);
      const fx=view.fx.find(f=>f.kaiden);
      if(!fx) continue;
      const label=fx.mesh.name;
      seen.set(label,1+(seen.get(label)||0));
      if(e.type==="warp") {
        const ghosts=fx.mesh.children.filter(g=>g.name==="Phantom");
        assert.ok(ghosts.length>=3);
        const offsets=ghosts.map(g=>g.position.length());
        assert.ok(offsets.every((d,i)=>i===0 || d<offsets[i-1]));
      }
      const owned=new Set(); let releases=0;
      fx.mesh.traverse(child=>{
        if(!child.isMesh) return;
        const g=child.geometry;
        assert.equal(g.userData.reusable,true);
        assert.equal(g,shapes.get(child.name) ?? g);
        shapes.set(child.name,g);
        assert.ok(!owned.has(child.material)); owned.add(child.material);
        child.material.addEventListener("dispose",()=>releases++);
      });
      view.updateEffects(i,1/60,1);
      assert.ok(fx.life>0 && fx.life<fx.duration);
      view.updateEffects(i,1,1);
      assert.equal(releases,owned.size);
      assert.equal(view.scene.children.length,0);
    }
  }
  assert.deepEqual(Object.fromEntries(seen),{"Blink arrival":1,"Rush slash":14,"Twin-sword star-cross":1});
});

test("Kaiden CPU vaults a close approach and cuts across a longer one",()=>{
  for (const [gap,variant] of [[7,"mirageBackflip"],[16,"crossCrescent"]]) {
    const w=duel(gap), [a,b]=w.f;
    b.vel.z=-5;
    w.tick([new Cpu(4,()=>.9).sample(w,a)]);
    assert.equal(a.move?.variant,variant);
  }
});

test("three retired Kaiden mirrors keep GPU counts flat on WebGL2 and forced WebGL1",()=>{
  const tmp=mkdtempSync(join(tmpdir(),"dual-k-render-"));
  try {
    const out=join(tmp,"report.json"), sheet=join(tmp,"effects.webp");
    execFileSync(process.execPath,[fileURLToPath(new URL("../scripts/capture-character-rsi.cjs",import.meta.url)),
      "--fighter","dual_k","--mode","showcase","--effects-only","--check-webgl1","--out",out,"--sheet",sheet]);
    const report=JSON.parse(readFileSync(out));
    for(const [i,row] of [report.showcases[0],report.webgl1].entries()) {
      assert.match(row.version,i ? /WebGL 1/ : /WebGL 2/);
      assert.deepEqual([row.webglErrors,row.shaderErrors,row.failedPrograms,row.consoleErrors,row.pageErrors],[0,0,0,0,0]);
      assert.equal(row.kaidenResources.length,3);
      for(const reading of row.kaidenResources) assert.deepEqual(reading,row.kaidenResources[0]);
    }
  } finally { rmSync(tmp,{recursive:true,force:true}); }
});
