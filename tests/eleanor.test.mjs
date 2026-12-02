import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, mkdtempSync, rmSync} from "node:fs";
import {Match,prepare,CHARGE_TICKS,v} from "../web/combat.js";
import {dispatch} from "../web/weapons.js";
import {wardCenter, courtBurst, advanceCourtBurst, foilTipGlint} from "../web/court-magic.js";
import { Group, PerspectiveCamera } from "three";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { skillCombatInfo } from "../web/armament-hud.js";
import { Cpu } from "../web/ai.js";
import { createActionCamera, sampleActionCamera } from "../web/action-camera.js";
import { weaponArt, placeWeapon } from "../web/weapon-art.js";
import { disposeTransient } from "../web/view.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
function duel(range=15,foe="eleanor",terrain={}) {
  return new Match(data,["eleanor",foe],{P1Spawn:[0,0,0],EnemySpawn:[range,0,0],radius:80},terrain);
}
function charge(w) {
  for(let i=0;i<CHARGE_TICKS;i++) w.tick([{held:{main_shot:true}},{}]);
  w.tick();
}
function openWard(w,a) {
  assert.ok(a.begin("sub_shot"));
  for(let i=0;i<a.kit.sub_shot.startup_ticks;i++)w.tick();
}
test("Eleanor's moving heavy ray knocks down on first contact and ends on boost cancel",()=>{
  for(const how of ["stay","evade","cancel"]) {
    const w=duel(),[a,b]=w.f;let hits=0, first, covered=0;
    for(let i=0;i<66;i++) {
      const step=how==="evade" && i===6;
      w.tick([{held:{main_shot:i===0},z:.6,press:how==="cancel" && i===a.kit.main_shot.startup_ticks+7?["boost"]:[]},
        {z:how==="evade" && i>=6 ? 1 : 0,press:step?["step"]:[]}]);
      if(w.weapons.some(s=>s.type==="beam")) {first??=i;covered++;}
      hits+=w.events.filter(e=>e.type==="hit").length;
    }
    assert.equal(first,a.kit.main_shot.startup_ticks);
    assert.ok(a.pos.z>.5);
    assert.equal(a.ammo.main_shot.n,3);
    if(how==="stay") assert.ok(hits>=1 && covered===24);
    if(how==="evade") assert.equal(b.hp,b.def.hp_max);
    if(how==="cancel") assert.ok(covered<24);
  }
  const w=duel();w.tick([{held:{main_shot:true}},{}]);
  const hits=[];for(let i=0;i<65;i++){w.tick();hits.push(...w.events.filter(e=>e.type==="hit"));}
  assert.equal(hits.length,1);
  assert.equal(hits[0].kind,"knockdown");
  assert.equal(w.f[1].def.hp_max-w.f[1].hp,145);
});
test("ordinary lateral movement can clear the heavy ray once its muzzle commits",()=>{
  for (const shooter of [0,1]) for (const side of [-1,1]) for (const start of [1,11,26]) {
    const w=duel(20),a=w.f[shooter],b=w.f[1-shooter];
    let mark;
    for (let t=1;t<=55;t++) {
      const input=[];
      input[shooter]={releaseShot:t===1};
      input[1-shooter]={z:t>=start ? side : 0};
      w.tick(input);
      if (t===7) mark=a.aimPoint.clone();
      if (t===17) {
        const beam=w.weapons.find(s=>s.type==="beam");
        assert.ok(beam);
        const aimedAt=mark.clone().add(v(0,1,0)).sub(beam.pos).normalize();
        assert.ok(aimedAt.dot(beam.dir)>.99999);
        if(start<17) assert.ok(b.pos.distanceTo(mark)>.2);
      }
    }
    assert.equal(b.def.hp_max-b.hp,start===26 ? 145 : 0);
  }
});
test("charged barrage releases three staggered fans of thirteen with a fixed bearing and no CS cooldown",()=>{
  const w=duel(),[a,b]=w.f;
  charge(w); assert.equal(a.move.variant,"starBall");
  const seen=new Set(),waves=[];
  for(let i=0;i<95;i++){
    w.tick();
    const fresh=w.weapons.filter(s=>s.type==="bolt" && !seen.has(s));
    if(fresh.length) {
      waves.push(fresh);
      for(const s of fresh)seen.add(s);
      if(waves.length===1){b.trackEpoch++;b.pos.z+=15;}
    }
  }
  assert.deepEqual(waves.map(g=>g.length),[13,13,13]);
  assert.deepEqual(waves.map(g=>g[0].speed),[19,23,27]);
  assert.ok([...seen].every(s=>!s.locked && s.turnRate===0));
  assert.ok(waves[1][6].dir.dot(waves[0][6].dir)<.9999);
  assert.equal(a.ammo.charge_shot.cd,0);
});
test("the mirror reflects the same projectile with new ownership and can damage its caster",()=>{
  const w=duel(8,"dual_k"),[shield,shooter]=w.f;
  openWard(w,shield);
  dispatch(w,shooter,shield,{...shooter.kit.main_shot,burst_count:1,homing_turn_rate_rad_per_sec:0});
  const shot=w.weapons.find(s=>s.type==="bolt");
  for(let i=0;i<60;i++)w.tick();
  assert.equal(shot.a,shield);assert.equal(shot.b,shooter);
  assert.equal(shield.hp,shield.def.hp_max);assert.ok(shooter.hp<shooter.def.hp_max);
  assert.equal(shield.stats.damage, shooter.def.hp_max - shooter.hp);
  assert.equal(shooter.stats.damage, 0);
});
test("ward clips the rendered beam, repels a frontal sword, and leaves the rear exposed",()=>{
  const w=duel(5),[guard,attacker]=w.f;
  openWard(w,guard);
  attacker.begin("main_shot");
  for(let i=0;i<attacker.kit.main_shot.startup_ticks+2;i++)w.tick();
  const beam=w.weapons.find(s=>s.type==="beam");
  assert.ok(beam && beam.pos.clone().addScaledVector(beam.dir,beam.length).distanceTo(wardCenter(guard))<.5);
  assert.equal(guard.hp,guard.def.hp_max);
  attacker.pos.x=2;const x=attacker.pos.x;
  assert.equal(w.hit(attacker,guard,attacker.kit.melee,"contact"),false);
  assert.ok(attacker.stun>=20 && attacker.pos.x>x);
  attacker.pos.x=-1.5;
  assert.equal(w.hit(attacker,guard,attacker.kit.melee,"contact"),true);
});
test("a frontal beam or blade earns one aimed return per mirror, intercepted by solid cover",()=>{
  for(const delivery of ["beam","contact"]) for(const covered of [false,true]){
    const w=duel(delivery==="beam" ? 15 : 2),[guard,source]=w.f;
    openWard(w,guard);
    if(delivery==="beam"){
      assert.ok(source.begin("main_shot"));
      for(let i=0;i<source.kit.main_shot.startup_ticks;i++)w.tick();
      assert.ok(!w.weapons.some(s=>s.type==="mirrorReturn"));
      for(let i=0;i<10 && !w.weapons.some(s=>s.type==="mirrorReturn");i++)w.tick();
    } else assert.equal(w.hit(source,guard,source.kit.melee,delivery),false);
    assert.equal(w.weapons.filter(s=>s.type==="mirrorReturn").length,1);
    assert.equal(w.hit(source,guard,source.kit.main_shot,"beam"),false);
    if(covered) w.terrain.clip=(_p,_d,n)=>Math.min(.2,n);
    let returns=0;
    for(let i=0;i<26;i++){
      w.tick();returns+=w.events.filter(e=>e.type==="tracer" && e.move.variant==="mirrorReturn").length;
    }
    assert.equal(returns,1);assert.equal(guard.hp,guard.def.hp_max);
    assert.equal(source.def.hp_max-source.hp,covered ? 0 : 105);
  }
});
test("black sun stays put after release, pulls and damages repeatedly, and cover cuts off both",()=>{
  for(const covered of [false,true]){
    const w=duel(15),[a,b]=w.f;
    a.begin("special_shot");
    while(!w.weapons.length)w.tick();
    const well=w.weapons.find(s=>s.type==="gravityWell");assert.ok(well);
    const anchor=well.pos.clone();
    b.pos.z=3.5;
    if(covered)w.terrain.clip=(p,d,n)=>Math.min(n,.1);
    a.move=null;let hits=0,collapse=0,finish=0,closest=Infinity;
    for(let i=0;i<170;i++){
      w.tick();
      hits+=w.events.filter(e=>e.type==="hit" && e.delivery==="field").length;
      collapse+=w.events.filter(e=>e.type==="gravityCollapse").length;
      finish+=w.events.filter(e=>e.type==="hit" && e.kind==="knockdown").length;
      closest=Math.min(closest,Math.abs(b.pos.z-anchor.z));
      assert.ok(well.pos.equals(anchor));
    }
    if(covered){assert.equal(hits,0);assert.equal(b.pos.z,3.5);}
    else {assert.equal(hits,8);assert.ok(closest<.1);}
    assert.equal(collapse,1);assert.equal(finish,covered ? 0 : 1);
    assert.equal(w.weapons.length,0);
  }
});
test("counterplay cancels unspent spells, and melee and field work against a ward from their defined angles",()=>{
  for(const key of ["sub_shot","special_shot","main_shot"]){
    const w=duel(),[a,b]=w.f;const initial=a.ammo[key].n;
    assert.ok(a.begin(key));w.tick();
    w.hit(b,a,b.kit.main_shot,"beam",v(-1,0,0));
    for(let i=0;i<40;i++)w.tick();
    assert.equal(a.ammo[key].n,initial);assert.equal(a.ammo[key].cd,0);assert.equal(w.weapons.length,0);
  }
  const w=duel(5),[a,b]=w.f;openWard(w,b);
  assert.equal(w.hit(a,b,a.kit.special_shot,"field"),true);
});
test("a teammate can intercept an untargeted beam, while a fighter in front of their mirror can still be hit",()=>{
  for(const targetX of [5,14]) {
    const w=new Match(data,["eleanor","chloe","dual_k","eleanor"],{P1Spawn:[0,0,0],EnemySpawn:[14,0,0],radius:80});
    const [caster,target,ally,guard]=w.f;
    caster.pos.set(0,0,0);target.pos.set(targetX,0,0);ally.pos.set(-10,0,8);guard.pos.set(9,0,0);
    guard.opponent=caster;guard.face.set(-1,0,0);
    openWard(w,guard);assert.ok(caster.begin("main_shot"));
    for(let i=0;i<30;i++) w.tick();
    assert.equal(guard.hp,guard.def.hp_max);
    assert.equal(target.hp<target.def.hp_max,targetX===5);
  }
});
test("Star Crown fires a ranged centre shot and two three-dimensional rings from one special-melee input",()=>{
  const w=duel(35,"dual_k"),[a,b]=w.f;
  const origin=a.pos.clone();
  w.tick([{press:["special_melee"]},{}]);
  while(a.frame<a.kit.special_melee.startup_ticks-1) {assert.equal(w.weapons.length,0);w.tick();}
  assert.equal(a.ammo.special_melee.n,1);
  w.tick();
  const bolts=w.weapons.filter(s=>s.type==="bolt"),core=bolts[0];
  assert.equal(bolts.length,21);
  assert.deepEqual([36,31,26].map(speed=>bolts.filter(s=>s.speed===speed).length),[1,8,12]);
  assert.ok(bolts.every(s=>!s.locked && !s.turnRate));
  assert.equal(a.ammo.special_melee.n,0);
  assert.ok(a.pos.distanceTo(origin)<.01);
  assert.equal(w.events.filter(e=>e.type==="fire").length,1);
  const impacts=bolts.map(s=>s.pos.clone().addScaledVector(s.dir,(35-s.pos.x)/s.dir.x));
  assert.ok(Math.min(...impacts.map(p=>p.y))>=.60);
  assert.ok(Math.max(...impacts.map(p=>p.y))>8);
  assert.ok(impacts.some(p=>p.z<-5) && impacts.some(p=>p.z>5));
  const dir=core.dir.clone();b.trackEpoch++;b.pos.z+=9;w.tick();
  assert.ok(core.dir.equals(dir));
});
test("Star Crown hits downrange, respects solid cover and costs nothing on a startup interrupt",()=>{
  for(const how of ["clear","cover","interrupt"]){
    const terrain=how==="cover" ? {clip:(p,d,n)=>d.x>0 ? Math.min(n,Math.max(0,(2-p.x)/d.x)) : n} : {};
    const w=duel(40,"dual_k",terrain),[a,b]=w.f;
    assert.ok(a.begin("special_melee"));
    if(how==="interrupt")w.hit(b,a,b.kit.main_shot,"shot");
    let contacts=0,bind=0;
    for(let i=0;i<175;i++){
      w.tick();contacts+=w.events.filter(e=>e.type==="hit" && e.delivery==="contact").length;
      if(w.events.some(e=>e.type==="hit" && e.move.variant==="starCrown")) bind=Math.max(bind,b.stun);
    }
    assert.equal(contacts,0);
    assert.equal(bind,how==="clear" ? 52 : 0);
    assert.equal(b.hp<b.def.hp_max,how==="clear");
    if(how==="interrupt"){assert.equal(a.ammo.special_melee.n,1);assert.equal(a.ammo.special_melee.cd,0);}
  }
});

test("Eleanor keeps eight slots and the 16 forms keep 128 base moves",()=>{
  assert.equal(data.roster.eleanor.cost,2500);
  assert.equal(data.roster.eleanor.hp_max,1720);
  assert.equal(Object.keys(data.roster.eleanor.moves).length,8);
  const forms=Object.values(data.roster).flatMap(d=>d.has_mecha_form ? [d.moves,d.mecha] : [d.moves]);
  assert.equal(forms.length,16);
  assert.deepEqual(forms.map(kit=>Object.keys(kit).length),Array(16).fill(8));
});

test("only a fresh ward block opens all three immediate ripostes, including a late recovery punish",()=>{
  for (const key of ["melee","special_melee","main_shot"]) {
    const w=duel(3),[a,b]=w.f;
    openWard(w,a);
    if (key==="special_melee") while (a.frame<a.move.startup_ticks+a.move.active_ticks-1) w.tick();
    assert.equal(w.hit(b,a,b.kit.melee,"contact"),false);
    if (key==="special_melee") w.tick(); // Mirror is now closed.
    w.tick([key==="main_shot" ? {releaseShot:true} : {press:[key]},{}]);
    if(a.move===a.kit.sub_shot)w.tick();
    assert.equal(a.move,a.kit[key]); assert.equal(a.canceledMove,a.kit.sub_shot);
  }
  for (const how of ["whiff","expired","empty","recast"]) {
    const w=duel(3),[a,b]=w.f;
    openWard(w,a);
    if (how!=="whiff") w.hit(b,a,b.kit.melee,"contact");
    if (how==="expired") for(let i=0;i<15;i++) w.tick();
    if (how==="empty") a.ammo.special_melee.n=0;
    if (how==="recast") { a.awaken(); openWard(w,a); }
    w.tick([{press:[how==="empty" ? "special_melee" : "melee"]},{}]);
    assert.equal(a.move,a.kit.sub_shot,how);
  }
  const w=duel(),[a]=w.f;
  openWard(w,a);
  while (a.frame<a.move.startup_ticks+a.move.active_ticks) w.tick();
  const anchor=a.pos.clone();
  w.tick([{x:1,releaseShot:true},{}]);
  assert.equal(a.move,a.kit.sub_shot);
  assert.ok(a.ground && a.pos.equals(anchor));
});

test("Astral Halo Sweep mirrors a nine-shot fixed fan, shares Crown ammo and can be jumped or reflected",()=>{
  for (const how of ["left","right","strafer","jump","ward","interrupt"]) {
    const w=duel(10),[a,b]=w.f, side=how==="left" ? -1 : 1;
    const bolts=new Map(),hits=[];
    const branch=a.kit.special_melee.branch;
    w.tick([{z:side,press:["special_melee"]},{}]);
    assert.equal(a.move,branch); assert.equal(branch.name,"星环扫射");
    assert.ok(branch.recovery_ticks>31 && branch.note!==a.kit.special_melee.note);
    if (how==="interrupt") w.hit(b,a,b.kit.melee,"contact");
    for (let i=1;i<100;i++) {
      const defend=how==="jump" && i>9 && i<40 ? {held:{jump:true}} :
        how==="ward" && i===1 ? {press:["sub_shot"]} : how==="strafer" ? {z:1} : {};
      w.tick([{},defend]);
      for (const s of w.weapons) if (s.type==="bolt" && !bolts.has(s))
        bolts.set(s,{yaw:Math.atan2(s.dir.z,s.dir.x),y:s.dir.y,frame:w.frame});
      hits.push(...w.events.filter(e=>e.type==="hit" && e.attacker===a));
    }
    if (how==="interrupt") { assert.equal(bolts.size,0); assert.equal(a.ammo.special_melee.n,1); continue; }
    const rays=[...bolts.values()];
    assert.equal(rays.length,9);
    for (let j=1;j<rays.length;j++) {
      assert.equal(rays[j].frame-rays[j-1].frame,2);
      assert.ok(side*(rays[j].yaw-rays[j-1].yaw)>.06);
      assert.ok(Math.abs(rays[j].y-rays[0].y)<1e-8);
    }
    assert.ok([...bolts.keys()].every(s=>!s.locked && !s.turnRate));
    assert.ok(side*a.pos.z>3.4 && !a.available("special_melee"));
    assert.ok(9*branch.down_value<100);
    assert.equal(hits.length>0,!["jump","ward"].includes(how),how);
    assert.ok(hits.every(e=>e.delivery==="shot" && e.kind!=="knockdown"));
    if (how==="ward") assert.ok([...bolts.keys()].some(s=>s.a===b));
  }
});

test("Expert Eleanor uses the side chord against a strafe and converts her own ward block",()=>{
  const w=duel(16),[a,b]=w.f, cpu=new Cpu(3,()=>.9);
  b.vel.z=4;
  w.tick([cpu.sample(w,a),{}]);
  assert.equal(a.move.variant,"astralSweep");
  const parry=duel(3),[guard,foe]=parry.f;
  openWard(parry,guard);
  parry.hit(foe,guard,foe.kit.melee,"contact");
  parry.tick([cpu.sample(parry,guard),{}]);
  if(guard.move===guard.kit.sub_shot)parry.tick();
  assert.equal(guard.move,guard.kit.melee);
  assert.equal(guard.canceledMove,guard.kit.sub_shot);
});

test("the released rig drives all joints and scores the reachable cast and foil accents on the combat clock",()=>{
  const root=fileURLToPath(new URL("../",import.meta.url));
  const dir=mkdtempSync(join(root,".eleanor-audit-"));
  try {
    const out=join(dir,"audit.json");
    execFileSync(process.execPath,["scripts/audit-character-rsi.mjs","--fighter","eleanor","--out",out],{cwd:root});
    const {forms,vfx}=JSON.parse(readFileSync(out));
    const {motion,skeleton,kit}=forms.eleanor;
    assert.equal(skeleton.drivenJoints.length,16);
    assert.equal(skeleton.undrivenJoints.length,0);
    assert.ok(motion.holdComparisons>0 && motion.maxHoldDrift<=.0001 && motion.maxBoneError<=.001);
    assert.ok(motion.headGazeErrorDeg.samples>100 && motion.headGazeErrorDeg.p95<1);
    assert.deepEqual(new Set(kit.accents.reachable),new Set(["giltRay","starBall","courtWard","blackSun","starCrown","astralSweep","starLungeRiposte",
      "melee","melee_2","melee_3","front","left","right","back","finish"]));
    for (const key of ["astral","crownStar"]) assert.ok(!vfx.nullBuilders.includes(key));
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test("armillary pearls and eight-point crown darts have shared solid bodies, moving rims and private particle wakes",()=>{
  const w=duel(),[a,b]=w.f;
  for (const key of ["charge_shot","special_melee"]) {
    const s={type:"bolt",a,b,m:a.kit[key],pos:v(),dir:v(0,0,1),radius:.35,age:1,index:0};
    const first=weaponArt(s), second=weaponArt(s);
    const [body,rim,dust]=first.children;
    assert.ok(body.isMesh && rim.isMesh && body.geometry!==rim.geometry);
    const finishes=new Set(body.geometry.attributes.finish.array);
    assert.ok(finishes.has(5) && finishes.has(1));
    assert.equal(body.geometry,second.children[0].geometry);
    assert.equal(rim.material,second.children[1].material);
    assert.notEqual(dust.material,second.userData.particles.material);
    assert.equal(dust.material.uniforms.family.value,3);
    placeWeapon(first,s); rim.updateWorldMatrix(true,false);
    const matrix=rim.matrixWorld.clone(); s.age=9; placeWeapon(first,s); rim.updateWorldMatrix(true,false);
    assert.ok(!matrix.equals(rim.matrixWorld));
    disposeTransient(first); disposeTransient(second);
  }
});

function seatLens(w,models=w.f.map(()=>({}))) {
  const states=w.f.map((a,slot)=>({slot,camera:new PerspectiveCamera(46,1.6,.12,650),
    look:v(),actionCam:createActionCamera()}));
  const view={actionCameraEnabled:true,reducedMotion:{matches:false},models,clip:(_p,_d,n)=>n};
  return (slot=0,snap=true)=>{
    const a=w.f[slot],state=states[slot];
    sampleActionCamera(state,a,a.opponent,1/60,w.frame,snap,w.f,view);
    return state.actionCam;
  };
}
test("camera follows the defender's confirmed ward and riposte, and frames only her own finishing contact",()=>{
  const w=duel(3),[a,b]=w.f, lens=seatLens(w);
  openWard(w,a); assert.equal(lens().mode,null);
  w.hit(b,a,b.kit.melee,"contact");
  assert.equal(lens().mode,"parrySnap"); assert.equal(lens(1).mode,null);
  w.tick([{press:["melee"]},{}]); assert.equal(lens().mode,"parrySnap");
  for (const how of ["hit","miss","incoming"]) {
    const fight=duel(how==="hit" ? 2 : 32),[f,foe]=fight.f, view=seatLens(fight);
    f.begin("melee_3"); let confirmed=false;
    for (let i=0;i<75;i++) {
      if (how==="incoming" && i===7) fight.hit(foe,f,foe.kit.melee_3,"contact");
      fight.tick();
      if(view().mode==="clashCloseup") {assert.ok(f.struckAt.has(foe.slot));confirmed=true;}
      assert.equal(view(1).mode,null);
    }
    assert.equal(confirmed,how==="hit");
  }
});
test("Awakening cut-in beats require Eleanor's field and star hits from the same cast",()=>{
  for (const how of ["hit","miss","foreign"]) {
    const w=duel(how==="hit" ? 9 : 75),[a,b]=w.f,lens=seatLens(w),beats=new Set();
    a.awaken(); a.begin("ultimate");
    if (how==="foreign") {
      b.awaken(); b.begin("ultimate");
      // A reflected projectile can belong to Eleanor but originate in the opposing cast.
      w.hit(a,b,{...b.ultimate.nextStage,eclipseCast:b.eclipseCast},"shot");
    }
    let beat=0;
    for (let i=0;i<130;i++) {
      w.tick();
      for (const e of w.events) if (e.type==="hit" && e.attacker===a && e.move.ultimateName)
        beat=Math.max(beat,e.delivery==="field" ? 1 : 2);
      const c=lens();
      if (c.mode) {
        assert.equal(c.mode,"finisherCutin"); assert.equal(c.beat,beat); assert.equal(c.actorSlot,a.slot);
        beats.add(c.beat);
      }
      assert.equal(lens(1).mode,null);
    }
    assert.deepEqual([...beats],how==="hit" ? [1,2] : []);
  }
});

test("each court effect owns its shader uniforms and releases its materials exactly once",()=>{
  for (const key of ["sub_shot","special_shot"]) {
    const w=duel(),[a,b]=w.f;
    a.begin(key);
    while (!w.weapons.length) w.tick();
    const s=w.weapons[0], first=weaponArt(s), mirror=weaponArt(s);
    placeWeapon(first,s);
    if (s.type==="ward") {
      assert.equal(first.children[0].material.uniforms.flash.value,0);
      w.hit(b,a,b.kit.main_shot,"beam",v(-1,0,0));
      placeWeapon(first,s);
      assert.equal(first.children[0].material.uniforms.flash.value,1);
      assert.equal(mirror.children[0].material.uniforms.flash.value,0);
    }
    const retired=[];
    for (const [i,child] of first.children.entries()) {
      assert.equal(child.geometry,mirror.children[i].geometry);
      assert.notEqual(child.material,mirror.children[i].material);
      child.material.addEventListener("dispose",()=>retired.push(i));
    }
    disposeTransient(first);
    assert.deepEqual(retired,first.children.map((_,i)=>i));
    placeWeapon(mirror,s); disposeTransient(mirror);
  }
});

test("both WebGL backends compile the court shaders and retire three mirrored passes without resource growth",()=>{
  const report=JSON.parse(readFileSync(new URL("../media/exvs2-k9-gpu.json",import.meta.url)));
  for (const [i,run] of [report.showcases[0],report.webgl1Showcases[0]].entries()) {
    assert.equal(run.form,"eleanor"); assert.match(run.version,i ? /^WebGL 1/ : /^WebGL 2/);
    for (const key of ["webglErrors","shaderErrors","failedPrograms","consoleErrors","pageErrors"]) assert.equal(run[key],0,key);
    assert.equal(run.eleanorResources.length,3);
    for (const pass of run.eleanorResources) {
      assert.ok(pass.geometries>0 && pass.textures>0 && pass.programs>0);
      assert.deepEqual(pass,run.eleanorResources[0]);
      assert.deepEqual(pass.effects,["Astrolabe detonation","Foil tip 1","Foil tip 2","Foil tip 3","Heel sigil","Propulsion rings"]);
    }
    for (const [label,mode] of [["星庭突刺 · Heel seal and propulsion",null],["礼剑连斩 · Confirmed thrust","clashCloseup"],
      ["星冠终刺 · Astrolabe contact","clashCloseup"]]) assert.equal(run.tiles.find(t=>t.label===label)?.mode,mode);
    assert.deepEqual(run.tiles.filter(t=>t.payload).map(t=>t.payload),["astral_pearl","crown_star"]);
    assert.deepEqual(run.tiles.filter(t=>t.mode==="finisherCutin").map(t=>t.beat),[1,2]);
    for (const mode of ["parrySnap","clashCloseup"]) assert.ok(run.tiles.some(t=>t.mode===mode));
  }
});

test("front special melee spends Crown's magazine on release and traces the full 10.5 m on a miss",()=>{
  const w=duel(35),[a,b]=w.f, origin=a.pos.clone();
  w.tick([{x:1,press:["special_melee"]}]);
  const m=a.move, crown=a.kit.special_melee;
  assert.equal(m,crown.extraBranches[0]);
  assert.deepEqual([crown.variant,crown.branch.variant,m.variant],["starCrown","astralSweep","starLungeRiposte"]);
  assert.deepEqual([m.name,m.input,m.dash_distance_m],["星庭突刺·礼剑连斩","front",10.5]);
  assert.deepEqual([m.startup_ticks,m.active_ticks,m.recovery_ticks,m.cancel_window_start,m.cancel_window_end],[10,20,28,14,43]);
  const seals=[],wakes=[];
  for(let i=0;i<45;i++) {
    if (a.frame<m.startup_ticks) {
      assert.equal(a.ammo.special_melee.n,1);
      assert.ok(a.pos.equals(origin));
    }
    w.tick([a.frame===m.cancel_window_start ? {press:["sub_shot"]} : a.frame===m.cancel_window_start+9 ? {press:["melee"]} : {}]);
    assert.equal(a.move,m); assert.equal(w.weapons.length,0);
    for (const e of w.events) {
      const fx=courtBurst(e,w.terrain);
      if (!fx) continue;
      if (e.type==="moveRelease") seals.push(fx.mesh.position.clone());
      else {
        assert.equal(fx.mesh.name,"Propulsion rings");
        assert.deepEqual(fx.mesh.children.map(o=>o.name),["Star ring","Inner halo"]);
        wakes.push(fx.mesh.position.x);
      }
      disposeTransient(fx.mesh);
    }
  }
  assert.equal(seals.length,1);
  assert.ok(seals[0].x<origin.x && seals[0].y>0 && seals[0].y<.06);
  assert.equal(wakes.length,7); assert.deepEqual(wakes,[...wakes].sort((x,y)=>x-y));
  assert.ok(Math.abs(a.pos.distanceTo(origin)-10.5)<1e-8);
  assert.equal(b.hp,b.def.hp_max); assert.equal(a.ammo.special_melee.n,0);
  for (const branch of [crown,crown.branch,m]) assert.equal(a.available("special_melee",branch),false);
  const other=duel(),[f,enemy]=other.f;
  other.tick([{x:1,press:["special_melee"]}]);
  other.hit(enemy,f,enemy.kit.main_shot,"beam");
  for(let i=0;i<55;i++){other.tick();assert.ok(!other.events.some(e=>e.type==="courtWake" || e.type==="moveRelease"));}
  assert.equal(f.ammo.special_melee.n,1);
});

test("the lunge staggers once, stops in fencing range and buffers either advertised cancel during hitstop",()=>{
  for (const key of ["melee","sub_shot","empty"]) {
    const w=duel(10),[a,b]=w.f;
    w.tick([{x:1,press:["special_melee"]}]);
    const m=a.move;
    assert.deepEqual(m.confirmedCancelRoutes,["melee","sub_shot"]);
    assert.match(skillCombatInfo(m),/命中接格一.*命中接副射/);
    for(let i=0;i<30 && !a.stop;i++)w.tick();
    assert.equal(a.hitCount,1); assert.ok(a.struckAt.has(b.slot));
    assert.ok(a.stop && b.stun>0 && b.stun<=30 && !b.down);
    assert.equal(w.events.find(e=>e.type==="hit")?.delivery,"contact");
    const stop=a.pos.clone();
    if (key==="empty") a.ammo.sub_shot.n=0;
    w.tick([{press:[key==="empty" ? "sub_shot" : key]}]);
    while(a.stop)w.tick();
    assert.ok(a.pos.equals(stop));
    w.tick();
    if (key==="empty") {assert.equal(a.move,m);continue;}
    assert.equal(a.move,a.kit[key]); assert.equal(a.canceledMove,m);
    assert.ok(b.stun>0 && a.ammo.special_melee.n===0);
    if (key==="melee") {
      for(let i=0;i<20 && a.hitCount<2;i++)w.tick();
      assert.equal(a.hitCount,2);
    }
  }
  const w=duel(10),[a]=w.f,cpu=new Cpu(3,()=>.9);
  w.tick([cpu.sample(w,a)]);
  assert.equal(a.move.variant,"starLungeRiposte");
  for(let i=0;i<45 && a.move?.move_id!=="melee";i++)w.tick([cpu.sample(w,a)]);
  assert.equal(a.canceledMove?.variant,"starLungeRiposte"); assert.equal(a.move.move_id,"melee");
});

test("the royal fencing routes reach each named beat and knock down only on the final contact",()=>{
  for (const [axis,names] of [
    [{x:1},["王庭进剑","王庭三连刺","星冠终刺"]],
    [{z:-1},["侧身邀剑","绕腕还剑","星纹回旋刺","星冠终刺"]],
    [{z:1},["金线换位","星纹回旋刺","星冠终刺"]],[{x:-1},["退礼还剑"]]
  ]) {
    const w=duel(names.length===1 ? 2 : 5),[a,b]=w.f,hits=[],bursts=[];
    for(let i=0;i<220 && !b.down;i++) {
      w.tick([{...(i===0 ? axis : {}),held:{melee:true}}]);
      for(const e of w.events) if(e.type==="hit") {
        hits.push(e.move.name); assert.equal(e.delivery,"contact");
        assert.equal(e.move.chainLength,names.length);
        const fx=courtBurst(e);
        if(fx) {
          bursts.push(fx.mesh.name);
          assert.equal(courtBurst({...e,delivery:"shot"}),null);
          assert.equal(courtBurst({...e,type:"moveRelease"}),null);
          const mirror=courtBurst(e);
          const retired=[];
          fx.mesh.children.forEach((child,index)=>{
            assert.ok(child.geometry.userData.reusable);
            assert.equal(child.geometry,mirror.mesh.children[index].geometry);
            assert.notEqual(child.material,mirror.mesh.children[index].material);
            child.material.addEventListener("dispose",()=>retired.push(index));
          });
          assert.equal(advanceCourtBurst(fx,e.frame+1),true);
          assert.equal(advanceCourtBurst(fx,e.frame+fx.ticks),false);
          disposeTransient(fx.mesh); disposeTransient(mirror.mesh);
          assert.deepEqual(retired,[0,1,2,3]);
        }
      }
    }
    assert.deepEqual(hits,names); assert.ok(b.down);
    assert.deepEqual(bursts,names.length===1 ? [] : ["Astrolabe detonation"]);
  }
});

test("three tip glints originate at the posed foil point and each extension emits just once through hitstop",()=>{
  const w=duel(),[a]=w.f, group=new Group(),cur={gear:[{group}]};
  const m=a.kit.melee.branches.front.nextMelee;
  a.begin(m.move_id,m);
  const flashes=[];
  for(let t=0;t<m.active_ticks;t++) {
    a.frame=m.startup_ticks+t;
    group.position.set(.2*t,1,-.1*t); group.rotation.z=t*.12;
    const fx=foilTipGlint(cur,a,100+t);
    if(!fx) continue;
    assert.ok(fx.mesh.position.distanceTo(group.localToWorld(v(0,1.98,0)))<1e-9);
    assert.equal(foilTipGlint(cur,a,101+t),null);
    flashes.push([t,fx.mesh.name]); disposeTransient(fx.mesh);
  }
  assert.deepEqual(flashes,[[2,"Foil tip 1"],[7,"Foil tip 2"],[12,"Foil tip 3"]]);
});

test("2v2 lunge and astrolabe closeups require this cast's own contact and leave all other seats in chase",()=>{
  for (const variant of ["starLungeRiposte","astrolabe"]) for (const scenario of ["hit","miss","foreign"]) {
    const w=new Match(data,Array(4).fill("eleanor"),{radius:80,P1Spawn:[0,0,0],EnemySpawn:[8,0,0]});
    const [a,b,ally,foe]=w.f;
    a.pos.set(0,0,0); b.pos.set(scenario==="hit" ? variant==="astrolabe" ? 4 : 10 : 35,0,0);
    ally.pos.set(-14,0,20); foe.pos.set(-14,0,23); a.opponent=b;
    const m=variant==="astrolabe" ? a.kit.melee.branches.finish : a.kit.special_melee.extraBranches[0];
    a.begin(m.move_id,m);
    const models=w.f.map(()=>({})),lens=seatLens(w,models);
    let cuts=0;
    for(let i=0;i<64;i++) {
      w.tick();
      // Surviving screen effects can refer to the same shared prepared move.
      if (scenario!=="hit") models[b.slot].impact={frame:w.frame,move:m,delivery:"contact",
        attackerSlot:scenario==="miss" ? a.slot : foe.slot};
      if (scenario==="foreign" && i===m.startup_ticks) w.hit(foe,ally,m,"contact");
      const c=lens(0,false);
      if(c.mode) {
        assert.equal(c.mode,"clashCloseup");assert.ok(a.struckAt.has(b.slot));
        assert.ok(a.frame>=m.startup_ticks && Math.abs(c.roll)<=3.5*Math.PI/180);
        assert.equal(c.actorSlot,0);cuts++;
      } else if (a.move===m) assert.equal(c.weight,0);
      for(const slot of [1,2,3])assert.equal(lens(slot,false).weight,0);
    }
    assert.equal(cuts>0,scenario==="hit");
  }
});
