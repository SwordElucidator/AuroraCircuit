import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, readFileSync, rmSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {Group, PerspectiveCamera} from "three";
import {CHARGE_TICKS, Match, prepare, redReticle, v} from "../web/combat.js";
import {Cpu} from "../web/ai.js";
import {dispatch} from "../web/weapons.js";
import {createActionCamera, sampleActionCamera} from "../web/action-camera.js";
import {buildSpectrumWings, fingerPosition, placeSpectrumWings} from "../web/melody-art.js";
import {fingerPort} from "../web/melody.js";
import {wingCrossImpact, sampleWingCrossImpact} from "../web/melody-fx.js";
import {weaponArt} from "../web/weapon-art.js";
import {crystalGlow, holoTech} from "../web/projectile-surface.js";
import {disposeTransient} from "../web/view.js";
import {loadRig} from "../scripts/character-rsi-rig.mjs";
import {poseFighter} from "../web/choreography.js";
import capture from "../scripts/capture-character-rsi.cjs";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
function duel(terrain) {
  return new Match(data,["melody","dual_k"],{P1Spawn:[0,0,0],EnemySpawn:[28,0,0],radius:80},terrain);
}
function release(world,key) {
  const a=world.f[0];
  assert.ok(a.begin(key));
  for(let i=0;i<a.move.startup_ticks;i++) world.tick();
}
test("Melody brakes for a rear red-lock shot and keeps lateral BD momentum inside the firing arc",()=>{
  for (const rear of [true,false]) {
    const w=duel(), [a,b]=w.f, input=rear ? {x:-1} : {z:1};
    // Leave room to cancel in the air, before landing recovery takes priority.
    a.pos.y=b.pos.y=3;
    a.ground=b.ground=false;
    // Give the retreat time to turn beyond the mobile rear diagonal.
    const lockAngle=()=>a.face.angleTo(b.pos.clone().sub(a.pos).setY(0).normalize())*180/Math.PI;
    for (let i=0;i<24 && (i<9 || (rear && lockAngle()<155));i++) w.tick([{...input,held:{boost:true,jump:true}}]);
    assert.equal(lockAngle()>145,rear);
    const from=a.pos.clone();
    let fired=0;
    for (let i=1;i<=a.kit.main_shot.startup_ticks+9;i++) {
      w.tick([{...input,releaseShot:i===1}]);
      const muzzle=w.events.find(e=>e.type==="fire");
      if (!muzzle) continue;
      fired=i;
      const shot=w.weapons.find(s=>s.type==="bolt");
      assert.ok(shot.locked && shot.dir.dot(b.pos.clone().add(v(0,1,0)).sub(muzzle.pos).normalize())>.999);
      break;
    }
    assert.equal(fired,a.kit.main_shot.startup_ticks+(rear ? 5 : 0));
    const drift=Math.hypot(a.pos.x-from.x,a.pos.z-from.z);
    assert.ok(rear ? drift<.001 : drift>1.5);
    if (rear) {
      w.tick([{x:-1,press:["boost"]}]);
      assert.equal(a.move,a.kit.main_shot);
      for(let t=0;t<3;t++)w.tick([{x:-1}]);
      assert.equal(a.mobility,"bd");
      assert.equal(a.move,null);
    }
  }
});
test("a primary leaving red range before release uses the last acquired point at muzzle height",()=>{
  const w=duel(), [a,b]=w.f;
  b.pos.set(26,6,5);
  w.tick([{releaseShot:true}]);
  const mark=a.aimPoint.clone().add(v(0,1,0));
  b.pos.set(55,0,-20);
  for(let i=1;i<a.kit.main_shot.startup_ticks;i++) w.tick();
  const fire=w.events.find(e=>e.type==="fire"),shot=w.weapons.find(s=>s.type==="bolt");
  assert.ok(fire && shot && !shot.locked);
  assert.ok(shot.dir.dot(mark.sub(fire.pos).normalize())>.9999);
});
test("the reticle follows the current cast's valid lock and the selected enemy after switching",()=>{
  const w=new Match(data,["melody","dual_k","caster_a","chloe"],{P1Spawn:[0,0,0],EnemySpawn:[28,0,0],radius:80});
  const [a,b,,other]=w.f;
  assert.ok(redReticle(a,b));
  b.broken=3;
  assert.equal(redReticle(a,b),false);
  b.broken=0;
  w.tick([{releaseShot:true}]);
  w.tick([{}, {x:1,press:["boost"]}]);
  assert.ok(redReticle(a,b));
  while(b.time<b.bdStepReadyAt) w.tick();
  w.tick([{}, {z:1,press:["step"]}]);
  assert.equal(redReticle(a,b),false);
  w.tick([{press:["lock"]}]);
  assert.equal(a.opponent,other);
  assert.equal(a.castOpponent,b);
  assert.ok(redReticle(a,other));
});
test("Nightmare and Normal launch directional BD, spend boost, and start weapons during the dash",()=>{
  for (const level of [1,4]) {
    const w=duel(), [a,b]=w.f;
    b.pos.x=18;
    let seed=102;
    const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
    const cpus=w.f.map(()=>new Cpu(level,rng));
    let boosts=0, attacks=0, overheats=0;
    for(let i=0;i<2400 && w.result===null;i++){
      const fromDash=a.mobility==="bd" && !a.move;
      w.tick(w.f.map((f,n)=>cpus[n].sample(w,f)));
      if(fromDash && a.move) attacks++;
      for(const e of w.events) if(e.a===a){
        if(e.type==="dash"){
          boosts++;assert.ok(a.boost<a.def.boost_max);
          // Same-tick contact can interrupt an otherwise valid paid dash.
          if(!w.events.some(hit=>hit.type==="hit" && hit.a===a)) assert.ok(a.impulse.length()>5);
        }
        if(e.type==="overheat")overheats++;
      }
    }
    assert.ok(boosts>=4 && attacks>=2,{boosts,attacks});
    assert.ok(overheats<boosts/2);
  }
});
test("Melody's charge splits at the finger, while the rail pair launches together from independent ports",()=>{
  for(const [key,count] of [["charge_shot",3],["sub_shot",2]]) {
    const w=duel(), [a,b]=w.f;
    release(w,key);
    const bolts=w.weapons.filter(s=>s.type==="bolt");
    assert.equal(bolts.length,count);
    if(key==="sub_shot") {
      assert.equal(a.ammo.sub_shot.n,1);
      assert.ok(Math.abs(bolts[0].pos.z-bolts[1].pos.z)>1.3);
      const trails=w.events.filter(e=>e.type==="tracer");
      assert.equal(new Set(trails.map(e=>e.tint)).size,2);
      assert.ok(trails.every((e,i)=>e.end.equals(bolts[i].pos) && e.end.distanceTo(e.pos)>1));
    } else {
      assert.ok(bolts[1].dir.z*bolts[2].dir.z<0);
      assert.ok(Math.abs(bolts[0].dir.z)<.02);
    }
    const bearings=bolts.map(s=>s.dir.clone());
    b.pos.z+=4; b.trackEpoch++; w.tick();
    assert.ok(bolts.every((s,i)=>s.dir.distanceTo(bearings[i])<1e-6));
  }
});
const wall={clip:(pos,dir,length)=>dir.x>0 ? Math.min(length,Math.max(0,(7-pos.x)/dir.x)) : length};
function atTargetPlane(beam, x) {
  return beam.pos.clone().addScaledVector(beam.dir,(x-beam.pos.x)/beam.dir.x);
}
test("full spectrum converges from five emitter heights and sides and respects cover",()=>{
  for(const covered of [true,false]){
    const w=duel(covered ? wall : {}),[a,b]=w.f;
    release(w,"special_shot");
    assert.equal(a.ammo.special_shot.n,0);
    const beams=w.weapons.filter(s=>s.type==="beam");
    assert.equal(beams.length,5);
    const sides=beams.map(s=>s.pos.z.toFixed(2)), heights=beams.map(s=>s.pos.y.toFixed(2));
    assert.equal(new Set(sides).size,5); assert.equal(new Set(heights).size,3);
    for(const s of beams) {
      assert.ok(atTargetPlane(s,28).distanceTo(v(28,1,0))<.01);
      if(covered) assert.ok(s.pos.x+s.dir.x*s.length<=7.001);
    }
    for(let i=0;i<70;i++)w.tick();
    assert.ok(covered ? b.hp===b.def.hp_max : b.def.hp_max-b.hp>150);
    assert.equal(w.weapons.length,0);
  }
});
test("the five rays ease toward one point, limit pitch and yaw, then hold their final bearings",()=>{
  const w=duel(wall),[a,b]=w.f;
  release(w,"special_shot");
  const beams=w.weapons.slice(), m=a.move;
  b.pos.z=5; b.pos.y=4;
  let last=v(28,1,0);
  for(let t=1;t<m.active_ticks;t++){
    w.tick();
    const point=atTargetPlane(beams[0],28);
    assert.ok(beams.every(s=>atTargetPlane(s,28).distanceTo(point)<1e-6));
    if(t<=m.beam_track_ticks){
      assert.ok(point.z>last.z && point.z-last.z<.19);
      if(t===1) assert.ok(point.y>1 && point.y<1.06);
    } else assert.ok(point.distanceTo(last)<1e-8);
    last=point;
  }
});
test("full spectrum catches a strafing target leaving cover, tracking survives ordinary BD and Step cuts the whole volley",()=>{
  // The wall ends just short of the defender. Walking out clears it after
  // the defender is already wider than the original beam's hit radius.
  const corner={clip(pos,dir,length){
    if(dir.x<=0) return length;
    const distance=(25-pos.x)/dir.x;
    return distance>=0 && distance<length && pos.z+dir.z*distance<=.8 ? distance : length;
  }};
  for(const evade of ["","step","boost"]){
    const w=duel(corner),[a,b]=w.f;
    release(w,"special_shot");
    const beams=w.weapons.slice();
    for(let t=1;t<a.move.active_ticks;t++){
      const before=beams.map(s=>s.dir.clone());
      w.tick([{}, {z:1,press:t===5 && evade ? [evade] : []}]);
      if(evade==="boost" && t===5) assert.ok(beams.every(s=>s.locked));
      if(evade==="step" && t>=5) assert.ok(beams.every((s,i)=>!s.locked && s.dir.equals(before[i])));
    }
    if(evade) assert.equal(b.hp,b.def.hp_max);
    else {
      assert.ok(b.pos.z>.8);
      assert.ok(b.hp<b.def.hp_max);
    }
  }
});
test("full spectrum cannot acquire across green lock or reacquire after a target leaves red lock",()=>{
  for(const startGreen of [true,false]){
    const w=duel(wall),[,b]=w.f;
    if(startGreen) b.pos.x=60;
    release(w,"special_shot");
    const beams=w.weapons.slice(), bearings=beams.map(s=>s.dir.clone());
    b.pos.x=60; w.tick();
    b.pos.set(28,0,3); w.tick();
    assert.ok(beams.every((s,i)=>!s.locked && s.dir.equals(bearings[i])));
  }
});
test("vector roll obeys the chosen side, cuts tracking once, fires mid-roll and cancels into rail guns",()=>{
  for(const z of [-1,0,1]){
    const w=duel(),[a]=w.f,epoch=a.trackEpoch;
    w.tick([{z,press:["special_melee"]},{}]);
    let fired=0;
    while(a.frame<20) {
      w.tick();
      fired+=w.events.filter(e=>e.type==="fire").length;
    }
    assert.equal(fired,1); assert.equal(a.trackEpoch,epoch+1);
    assert.equal(a.ammo.special_melee.n,1);
    assert.ok(Math.abs(a.pos.x)<.15 && a.pos.z*(z || 1)>4);
    w.tick([{press:["sub_shot"]},{}]);
    assert.equal(a.move.move_id,"sub_shot");
    until(w,()=>a.moveSpent);
    assert.equal(a.ammo.sub_shot.n,1);
  }
});
test("interrupting Melody before release preserves the magazine and removes any unreleased payload",()=>{
  for(const key of ["sub_shot","special_shot","special_melee"]){
    const w=duel(),[a,b]=w.f, rounds=a.ammo[key].n;
    w.tick([{press:[key]},{}]);
    w.hit(b,a,b.kit.main_shot,"shot");
    for(let i=0;i<55;i++)w.tick();
    assert.equal(a.ammo[key].n,rounds);
    assert.equal(w.weapons.length,0);
    assert.equal(b.hp,b.def.hp_max);
  }
});
test("the full lateral and retreat rolls cover their advertised distances",()=>{
  for (const [x,z,metres] of [[0,1,9.4],[0,-1,9.4],[-1,0,8.4]]) {
    const w=duel(), [a]=w.f;
    w.tick([{x,z,press:["special_melee"]}]);
    const m=a.move;
    until(w,()=>a.frame===m.startup_ticks+m.active_ticks);
    assert.ok(Math.abs(x*a.pos.x+z*a.pos.z-metres)<.05);
  }
});

function until(world,predicate,command=()=>({})) {
  for (let i=0;i<240 && !predicate();i++) world.tick([command(),{}]);
  assert.ok(predicate(),"condition not reached at tick "+world.frame);
}

test("Vaulting Roll breaks live guidance on input, retreats over an arc and fires an unguided covering pair",()=>{
  const w=duel(), [a,b]=w.f, epoch=a.trackEpoch, ammo=a.ammo.special_melee.n;
  dispatch(w,b,a,b.kit.main_shot);
  const incoming=w.weapons.find(s=>s.type==="bolt");
  assert.ok(incoming.locked);
  w.tick([{x:-1,press:["special_melee"]},{}]);
  const m=a.move;
  assert.equal(m,a.kit.special_melee.branch);
  assert.equal(m.name,"跃升翻滚");
  assert.equal(a.trackEpoch,epoch+1);
  assert.equal(incoming.locked,false);
  assert.equal(a.ammo.special_melee.n,ammo);
  const own=()=>w.weapons.filter(s=>s.a===a && s.type==="bolt");
  until(w,()=>own().length===2);
  assert.equal(a.frame,m.startup_ticks+Math.floor(m.active_ticks/2));
  assert.ok(a.pos.x< -2 && a.pos.y>2.4 && Math.abs(a.pos.z)<.001);
  assert.equal(a.ammo.special_melee.n,ammo-1);
  const [left,right]=own();
  assert.ok(left.dir.y<0 && right.dir.y<0 && left.dir.z*right.dir.z<0);
  assert.ok(own().every(s=>s.turnRate===0 && s.m.projectile_visual_style==="pulse_needle"));
  const bearings=own().map(s=>s.dir.clone());
  b.pos.z+=4; b.trackEpoch++; w.tick();
  assert.ok(own().every((s,i)=>s.dir.distanceTo(bearings[i])<1e-8));
  until(w,()=>a.frame===m.startup_ticks+m.active_ticks-1);
  assert.ok(a.pos.y<.02 && Math.abs(a.pos.x+m.dash_distance_m)<.05);
  assert.equal(a.trackEpoch,epoch+1);
});

test("Vaulting Roll can be interrupted before payment or before the covering pair leaves",()=>{
  for (const fired of [false,true]) {
    const w=duel(),[a,b]=w.f, ammo=a.ammo.special_melee.n;
    w.tick([{x:-1,press:["special_melee"]}]);
    if (fired) until(w,()=>a.moveSpent);
    assert.ok(w.hit(b,a,b.kit.main_shot,"shot"));
    for(let i=0;i<50;i++) w.tick();
    assert.equal(a.ammo.special_melee.n,ammo-Number(fired));
    assert.equal(w.weapons.length,0); assert.equal(b.hp,b.def.hp_max);
  }
});

test("front special melee breaks guidance on input and can be interrupted before payment",()=>{
  const w=duel(), [a,b]=w.f, epoch=a.trackEpoch;
  dispatch(w,b,a,b.kit.main_shot);
  const incoming=w.weapons[0];
  w.tick([{x:1,press:["special_melee"]}]);
  const m=a.move;
  assert.equal(m,a.kit.special_melee.extraBranches[0]);
  assert.equal(m.variant,"wingCrossBlitz"); assert.equal(m.name,"星翼交错闪");
  assert.deepEqual([m.input,m.dash_direction_mode,m.dash_distance_m,m.travel.roll],["front","forward",11.5,true]);
  assert.deepEqual([m.applies_lock_break,m.lock_break_duration_ticks,a.trackEpoch,incoming.locked],[true,0,epoch+1,false]);
  assert.ok(w.hit(b,a,b.kit.main_shot,"shot"));
  assert.equal(a.move,null); assert.equal(a.ammo.special_melee.n,2);
});

test("the prepared barrel roll covers 11.5 m on its release bearing and spends from the shared magazine",()=>{
  const w=duel(), [a,b]=w.f, epoch=a.trackEpoch;
  w.tick([{x:1,press:["special_melee"]}]);
  const m=a.move;
  assert.deepEqual([m.startup_ticks,m.active_ticks,m.recovery_ticks,m.cancel_window_start,m.cancel_window_end],[10,22,28,14,53]);
  assert.deepEqual(m.confirmedCancelRoutes,["melee","sub_shot","special_shot"]);
  until(w,()=>a.frame===m.startup_ticks-1);
  assert.equal(a.ammo.special_melee.n,2);
  w.tick(); assert.equal(a.ammo.special_melee.n,1);
  until(w,()=>a.frame===m.startup_ticks+Math.floor(m.active_ticks/2));
  assert.ok(a.pos.y>.72); assert.equal(a.trackEpoch,epoch+1);
  b.pos.z+=5;
  until(w,()=>a.frame===m.startup_ticks+m.active_ticks-1);
  assert.ok(a.pos.distanceTo(v(11.5,0,0))<.00001);
  assert.equal(a.hitCount,0); assert.ok(w.weapons.every(s=>s.a!==a));
  until(w,()=>!a.move);
  assert.equal(a.available("special_melee"),false);
  until(w,()=>a.ammo.special_melee.cd===1);
  w.tick([{z:1,press:["special_melee"]}]);
  assert.equal(a.move.variant,"vectorRoll");
  until(w,()=>a.moveSpent); assert.equal(a.ammo.special_melee.n,0);
  until(w,()=>!a.move && a.ammo.special_melee.cd===0);
  w.tick([{x:-1,press:["special_melee"]}]); assert.equal(a.move,null);
});

test("blitz accepts three hitstop-buffered routes and commits to recovery on a miss",()=>{
  for (const to of ["melee","sub_shot","special_shot"]) for (const hit of [false,true]) {
    const w=duel(), [a,b]=w.f;
    b.pos.x=hit ? 9 : 30;
    w.tick([{x:1,press:["special_melee"]}]);
    const m=a.move;
    until(w,()=>hit ? a.struckAt.has(b.slot) : a.frame===m.startup_ticks+7);
    const where=a.pos.clone();
    if (hit) { assert.ok(a.stop); assert.ok(b.stun); }
    w.tick([{z:1,press:[to]}]);
    until(w,()=>a.move!==m);
    assert.equal(a.hitCount,Number(hit));
    if (hit) {
      assert.equal(a.canceledMove,m);
      assert.equal(a.move,to==="melee" ? a.kit.melee.branches.right : a.kit[to]);
      assert.ok(where.distanceTo(a.pos)<.05);
    } else assert.equal(a.move,null);
    assert.equal(a.ammo.special_melee.n,1);
  }
});

test("directional saber inputs link distinct scissor beats and leave the back knockdown at one contact",()=>{
  for (const [axis,names] of [
    [{x:1},["并翼刺","星羽双切","双翼合剪"]],
    [{z:-1},["左翼展弧","棱光交斩","双翼合剪"]],
    [{z:1},["剪翼穿行","展翼反挑","棱光交斩","双翼合剪"]],
    [{x:-1},["逆羽托刃"]],
  ]) {
    const w=duel(), [a,b]=w.f, strikes=[];
    b.pos.x=names.length===1 ? 2 : 5;
    for (let t=0;t<220 && !b.down;t++) {
      w.tick([{...(t ? {} : axis),held:{melee:true}}]);
      for (const e of w.events) if (e.type==="hit") strikes.push(e.move.name);
    }
    assert.deepEqual(strikes,names);
    assert.ok(b.down); assert.equal(a.move.down_value,100);
  }
});

test("Hi-MAT cancels dispatch through the input buffer and preserve the eight slots per form",()=>{
  const definitions=Object.values(data.roster);
  assert.ok(definitions.every(d=>Object.keys(d.moves).length===8));
  assert.equal(definitions.reduce((n,d)=>n+Object.keys(d.moves).length+Object.keys(d.mecha).length,0),128);
  const kit=data.roster.melody.moves;
  assert.deepEqual([data.roster.melody.cost,data.roster.melody.hp_max],[2500,1680]);
  assert.deepEqual(["front","left","right","back"].map(key=>kit.melee.branches[key].chainLength),[3,3,4,1]);
  for (const [from,routes] of [["main_shot",["special_melee"]],["charge_shot",["sub_shot","special_melee"]],
    ["sub_shot",["special_shot","special_melee"]],["special_melee",["sub_shot","special_shot","charge_shot"]],
    ["vaultRoll",["sub_shot","special_shot","charge_shot"]],["melee",["special_melee"]]]) {
    for (const to of routes) {
      const w=duel(),[a]=w.f;
      const held=to==="charge_shot" ? {main_shot:true} : {};
      if (held.main_shot || from==="charge_shot")
        for (let i=0;i<CHARGE_TICKS;i++) w.tick([{held:{main_shot:true}}]);
      if (from==="main_shot" || from==="charge_shot") w.tick([{releaseShot:true}]);
      else w.tick([{press:[from==="vaultRoll" ? "special_melee" : from],x:from==="vaultRoll" ? -1 : 0,held}]);
      const m=a.move;
      assert.equal(m,from==="vaultRoll" ? kit.special_melee.branch : kit[from]);
      assert.ok(m.cancel_routes.includes(to));
      until(w,()=>a.frame===m.cancel_window_start,()=>({held}));
      w.tick([to==="charge_shot" ? {} : {press:[to]}]);
      assert.equal(a.canceledMove,m); assert.equal(a.move,kit[to]);
    }
  }
});

test("Expert Melody plays the four-cast pressure route and vaults away from a close attack",()=>{
  const w=duel(),[a,b]=w.f, cpu=new Cpu(3,()=>.99);
  b.pos.x=18;
  const releases=[];
  for (let i=0;i<160 && releases.length<4;i++) {
    w.tick([cpu.sample(w,a)]);
    for (const e of w.events) if(e.type==="moveRelease" && e.a===a) releases.push(e.move);
  }
  assert.deepEqual(releases,[a.kit.main_shot,a.kit.special_melee,a.kit.sub_shot,a.kit.special_shot]);
  const close=duel(),[pilot,enemy]=close.f;
  enemy.pos.x=4; assert.ok(enemy.begin("melee"));
  close.tick([new Cpu(3,()=>.99).sample(close,pilot)]);
  assert.equal(pilot.move,pilot.kit.special_melee.branch);
});

test("Expert Melody punishes a landing with the blitz and buffers a forward saber on contact",()=>{
  const w=duel(),[a,b]=w.f, cpu=new Cpu(3,()=>.99);
  b.pos.x=9; b.land=15;
  w.tick([cpu.sample(w,a)]);
  const m=a.move;
  assert.equal(m.variant,"wingCrossBlitz");
  until(w,()=>a.move!==m,()=>cpu.sample(w,a));
  assert.equal(a.canceledMove,m); assert.equal(a.move,a.kit.melee.branches.front);
});

test("the released skeleton drives all sixteen joints and keeps the fingertip at its simulation port",async()=>{
  const tmp=mkdtempSync(fileURLToPath(new URL("../media/.melody-rsi-",import.meta.url)));
  try {
    const path=tmp+"/audit.json";
    execFileSync(process.execPath,[fileURLToPath(new URL("../scripts/audit-character-rsi.mjs",import.meta.url)),"--fighter","melody","--out",path]);
    const {forms,vfx}=JSON.parse(readFileSync(path));
    const {skeleton,kit,motion}=forms.melody;
    assert.equal(skeleton.jointCount,16); assert.deepEqual(skeleton.undrivenJoints,[]);
    assert.ok(kit.accents.reachableCount>=14);
    assert.ok(motion.headGazeErrorDeg.samples>0 && motion.headGazeErrorDeg.p95<1);
    assert.ok(motion.maxBoneError<=.001 && motion.holdComparisons>0 && motion.maxHoldDrift<=.0001);
    for (const id of ["pulse","pulseNeedle","chordPrism","railFlechette"])
      assert.ok(vfx.art[id].builder && vfx.art[id].hasBody,id);
  } finally { rmSync(tmp,{recursive:true,force:true}); }
  const cur=await loadRig("melody");
  for (const key of ["main_shot","charge_shot"]) {
    const w=duel(),[a]=w.f;
    release(w,key);
    cur.root.rotation.y=Math.atan2(a.face.x,a.face.z); poseFighter(cur,a);
    const actual=cur.root.worldToLocal(fingerPosition(cur,v()));
    assert.ok(actual.distanceTo(v(...fingerPort))<=.001,key);
  }
});

test("Pulse, Pulse Needle and Chord Prism have distinct cached bodies, holographic fins and translucent energy rims",()=>{
  const [a]=duel().f, geometries=new Set();
  for (const style of ["pulse","pulse_needle","chord_prism"]) {
    const shot={type:"bolt",a,index:0,pos:v(),m:{...a.kit.main_shot,projectile_visual_style:style}};
    const art=weaponArt(shot), mirror=weaponArt(shot), [body,rim,wake]=art.children;
    const finishes=new Set(body.geometry.attributes.finish.array);
    assert.ok(finishes.has(crystalGlow) && finishes.has(holoTech));
    assert.ok(body.geometry.attributes.position.count>50 && !body.material.transparent);
    assert.equal(body.geometry,mirror.children[0].geometry); geometries.add(body.geometry);
    assert.ok(rim.material.transparent && rim.material.uniforms.speed && rim.material.uniforms.time);
    assert.notEqual(wake.material,mirror.children[2].material);
    disposeTransient(art); disposeTransient(mirror);
  }
  assert.equal(geometries.size,3);
});

function optics() {
  const root=new Group(),body=new Group();
  root.add(body);
  return {root,body,spectrum:buildSpectrumWings(root)};
}

test("the pilot and all four wing collars bank around the forward axis for one revolution",async()=>{
  const cur=await loadRig("melody"), w=duel(), [a]=w.f;
  cur.spectrum=buildSpectrumWings(cur.root);
  w.tick([{x:1,press:["special_melee"]}]);
  const move=a.move, upright={...move,travel:{...move.travel,roll:false}};
  for (const age of [0,4,9,14,18]) {
    until(w,()=>a.frame===move.startup_ticks+age);
    cur.root.position.copy(a.pos);
    poseFighter(cur,{...a,move:upright});
    const reference=cur.body.quaternion.clone();
    poseFighter(cur,a);
    const bank=cur.body.quaternion.clone().multiply(reference.invert());
    const t=age/move.active_ticks, angle=2*Math.PI*t*t*(3-2*t);
    const expected=v(Math.cos(angle),Math.sin(angle),0);
    assert.ok(v(0,0,1).applyQuaternion(bank).distanceTo(v(0,0,1))<.001);
    assert.ok(v(1,0,0).applyQuaternion(bank).distanceTo(expected)<.001);
    placeSpectrumWings(cur,a,[],w);
    for (const {mount} of cur.spectrum.mounts)
      assert.ok(v(1,0,0).applyQuaternion(mount.quaternion).distanceTo(expected)<.001);
  }
  disposeTransient(cur.root);
});

test("four skirt-mounted blades unfold in opposing pairs, hold in hitstop and retire per pilot",()=>{
  const w=new Match(data,["melody","melody"],{P1Spawn:[0,0,0],EnemySpawn:[0,0,9],radius:60});
  const models=w.f.map(optics);
  for (const a of w.f) {
    assert.ok(a.begin("special_melee",undefined,a.face));
    a.frame=a.move.startup_ticks;
  }
  const sample=i=>placeSpectrumWings(models[i],w.f[i],[],w);
  const blades=i=>models[i].spectrum.mounts.map(p=>p.phaseBlade);
  sample(0); sample(1);
  const pair=blades(0), materials=new Set([...pair,...blades(1)].map(b=>b.material));
  const edge=pair[0].geometry;
  assert.equal(materials.size,8); assert.equal(edge.userData.reusable,true);
  let retired=0, evicted=0;
  const onEvict=()=>evicted++;
  edge.addEventListener("dispose",onEvict);
  for (const mat of materials) mat.addEventListener("dispose",()=>retired++);
  for (const socket of models[0].spectrum.mounts) {
    const blade=socket.phaseBlade;
    assert.equal(blade.geometry,edge); assert.equal(blade.parent,socket.mount);
    const tip=blade.localToWorld(v(0,1,0)), delta=tip.clone().sub(socket.mount.getWorldPosition(v()));
    assert.equal(Math.sign(delta.x),socket.side);
    assert.equal(Math.sign(delta.y),socket.high ? 1 : -1);
    w.f[0].stop=4; sample(0);
    assert.ok(blade.localToWorld(v(0,1,0)).distanceTo(tip)<.0001);
  }
  w.f[0].move=null; sample(0); sample(0);
  assert.equal(retired,4); assert.ok(blades(0).every(b=>!b)); assert.ok(blades(1).every(b=>b));
  disposeTransient(models[1].root); disposeTransient(models[0].root);
  edge.removeEventListener("dispose",onEvict);
  assert.equal(retired,8); assert.equal(evicted,0);
});

test("only confirmed wing cuts create the X burst, with separate materials and cached facets and chord arcs",()=>{
  const w=duel(),[a]=w.f;
  for (const m of [a.kit.special_melee.extraBranches[0],a.kit.melee.branches.finish]) {
    const event={type:"hit",delivery:"contact",move:m,pos:v(),frame:10,direction:v(1,0,0)};
    for (const change of [{type:"active"},{type:"counter"},{delivery:"shot"},{move:a.kit.melee}])
      assert.equal(wingCrossImpact({...event,...change}),undefined);
    const f=wingCrossImpact(event), mirror=wingCrossImpact(event);
    assert.equal(f.mesh.children.length,m.impactFx==="wingChord" ? 6 : 4);
    let retired=0;
    for (const light of [...f.lights,...mirror.lights]) light.addEventListener("dispose",()=>retired++);
    for (const [i,part] of f.mesh.children.entries()) {
      assert.equal(part.geometry.userData.reusable,true); assert.equal(part.geometry,mirror.mesh.children[i].geometry);
      assert.notEqual(part.material,mirror.mesh.children[i].material);
    }
    assert.ok(sampleWingCrossImpact(f,27)); assert.equal(sampleWingCrossImpact(f,28),false);
    disposeTransient(f.mesh); assert.equal(retired,2);
    disposeTransient(mirror.mesh); assert.equal(retired,4);
  }
});

test("five independent animated emitters sight one lock, clip at cover, and hand off to five live beams",()=>{
  for (const covered of [false,true]) {
    const w=duel(covered ? wall : {}),[a,b]=w.f, cur=optics();
    const place=()=>{
      cur.root.position.copy(a.pos);cur.root.rotation.y=Math.atan2(a.face.x,a.face.z);
      const beams=w.weapons.filter(s=>s.type==="beam");
      placeSpectrumWings(cur,a,beams,w);
      return beams;
    };
    w.tick([{press:["special_shot"]}]);
    until(w,()=>a.frame===a.move.startup_ticks-3);
    const {sights,iris,mounts}=cur.spectrum;
    const origins=[iris,...mounts.map(p=>p.mount)];
    const attrs=sights.geometry.attributes.position;
    for (let i=0;i<5;i++) {
      const beams=place();
      assert.equal(attrs.count,10); assert.equal(sights.visible,i<3);
      assert.equal(beams.length,i<3 ? 0 : 5);
      for (let n=0;n<5;n++) {
        if(beams.length) {
          assert.ok(origins[n].getWorldPosition(v()).distanceTo(beams[n].pos)<.00001);
          continue;
        }
        const start=cur.root.localToWorld(v().fromBufferAttribute(attrs,n*2));
        const end=cur.root.localToWorld(v().fromBufferAttribute(attrs,n*2+1));
        assert.ok(start.distanceTo(origins[n].getWorldPosition(v()))<.00001);
        if (covered) assert.ok(Math.abs(end.x-7)<.00001);
        else assert.ok(end.distanceTo(b.pos.clone().add(v(0,1,0)))<.00001);
      }
      w.tick();
    }
    until(w,()=>a.frame>=a.move.startup_ticks+3);place();
    assert.equal(sights.visible,false);
    disposeTransient(cur.root);
  }
});

test("lock breaks and interruptions retire only the affected pilot's sights and dispose owned buffers once",()=>{
  const w=new Match(data,["melody","melody"],{P1Spawn:[0,0,0],EnemySpawn:[0,0,20],radius:80});
  const models=w.f.map(optics);
  for (const a of w.f) assert.ok(a.begin("special_shot"));
  for(let i=0;i<8;i++) w.tick();
  const draw=()=>w.f.forEach((a,i)=>placeSpectrumWings(models[i],a,[],w));
  draw();
  assert.ok(models.every(cur=>cur.spectrum.sights.visible));
  w.f[1].trackEpoch++; draw();
  assert.deepEqual(models.map(cur=>cur.spectrum.sights.visible),[false,true]);
  assert.ok(w.hit(w.f[0],w.f[1],w.f[0].kit.main_shot,"shot")); draw();
  assert.ok(models.every(cur=>!cur.spectrum.sights.visible));
  const counts=[0,0];
  models.forEach((cur,i)=>{
    const sights=cur.spectrum.sights;
    for (const obj of [sights,sights.children[0]])
      for (const item of [obj.geometry,obj.material]) item.addEventListener("dispose",()=>counts[i]++);
  });
  disposeTransient(models[0].root); assert.deepEqual(counts,[4,0]);
  disposeTransient(models[1].root); assert.deepEqual(counts,[4,4]);
});

test("only the attacking seat gets a confirmed saber close-up or its own two-beat Awakening",()=>{
  for (const key of ["melee_3","front","left","right","back","whiff","ultimate"]) {
    const w=new Match(data,["melody","melody"],{P1Spawn:[0,0,0],EnemySpawn:[0,0,key==="whiff" ? 38 : 2.1],radius:80});
    const [a,b]=w.f;
    const view={models:[{},{}],reducedMotion:{matches:false},actionCameraEnabled:true,clip:(_p,_d,n)=>n};
    const seats=w.f.map(actor=>({slot:actor.slot,actionCam:createActionCamera(),camera:new PerspectiveCamera(46,1.6,.12,650),look:v(0,1,0)}));
    function shot(slot) {
      const actor=w.f[slot], seat=seats[slot];
      sampleActionCamera(seat,actor,actor.opponent,1/60,w.frame,true,w.f,view);
      return seat.actionCam;
    }
    if (key==="ultimate") {
      a.awaken(); assert.ok(a.begin(key));
      assert.equal(shot(0).mode,"finisherCutin"); assert.equal(shot(0).beat,1);
      const near=shot(0).radius;
      until(w,()=>a.move===a.ultimate.nextStage && w.weapons.some(s=>s.type==="beam"));
      const c=shot(0);
      assert.equal(c.mode,"finisherCutin"); assert.equal(c.beat,2); assert.ok(c.radius>near);
      assert.equal(shot(1).mode,null);
      continue;
    }
    let finisher=a.kit.melee.branches[key] ?? a.kit.melee_3;
    while (finisher.nextMelee) finisher=finisher.nextMelee;
    a.startMove(finisher,a.axis,b);
    let hits=0;
    for(let i=0;i<120 && a.move;i++) {
      const c=shot(0);
      if (!a.struckAt.size) assert.equal(c.mode,null,key);
      else if (a.stop) {assert.equal(c.mode,"clashCloseup",key); hits++;}
      assert.equal(shot(1).mode,null);
      w.tick();
    }
    assert.equal(hits>0,key!=="whiff",key);
  }
});

test("WebGL2 and forced WebGL1 show the five-port handoff and stable three-pass mirror retirement",()=>{
  const r=JSON.parse(readFileSync(new URL("../media/character-rsi-w11-gpu.json",import.meta.url)));
  for(const [i,run] of [r.showcases[0],r.webgl1Showcases[0]].entries()) {
    assert.match(run.version,i ? /^WebGL 1/ : /^WebGL 2/);
    for(const key of ["shaderErrors","failedPrograms","webglErrors","pageErrors","consoleErrors"]) assert.equal(run[key],0);
    assert.equal(run.melodyResources.length,3);
    assert.ok(run.melodyResources[0].geometries>0);
    for (const pass of run.melodyResources) assert.deepEqual(pass,run.melodyResources[0]);
    assert.ok(run.tiles.some(t=>t.sights===5 && !t.beams && t.move==="fullSpectrum"));
    assert.ok(run.tiles.some(t=>t.sights===0 && t.beams===5));
    assert.ok(run.tiles.some(t=>t.mode==="clashCloseup" && t.confirmed));
    for (const beat of [1,2]) assert.ok(run.tiles.some(t=>t.mode==="finisherCutin" && t.beat===beat &&
      t.frustum.outside===0 && t.wingExtent>0 && t.wingExtent<1));
  }
});

test("a mirror pilot's impact cannot confirm Melody's matching finisher on another seat",()=>{
  const w=new Match(data,["melody","melody","melody","melody"],{P1Spawn:[0,0,0],EnemySpawn:[0,0,14],radius:80});
  const [a,b,ally]=w.f, m=a.kit.melee_3;
  a.startMove(m,a.axis,b); a.frame=m.startup_ticks;
  const seat={slot:a.slot,actionCam:createActionCamera(),camera:new PerspectiveCamera(),look:v()};
  const models=w.f.map(()=>({}));
  const view={models,reducedMotion:{matches:false},actionCameraEnabled:true,clip:(_p,_d,n)=>n};
  for (const other of [ally,b]) {
    models[b.slot].impact={attackerSlot:other.slot,frame:w.frame,delivery:"contact",move:m};
    assert.equal(sampleActionCamera(seat,a,b,1/60,w.frame,true,w.f,view),false);
    assert.equal(seat.actionCam.mode,null);
  }
  // A genuine contact on the teammate's seat is also rejected by the seat guard.
  ally.startMove(m,ally.axis,b); ally.frame=m.startup_ticks; ally.struckAt.set(b.slot,ally.frame);
  assert.equal(sampleActionCamera(seat,ally,b,1/60,w.frame,true,w.f,view),false);
  assert.equal(seat.actionCam.mode,null);
});

test("the blitz and closing scissor only frame their own current contact in a four-Melody match",()=>{
  for (const blitz of [true,false]) for (const whiff of [true,false]) {
    const w=new Match(data,Array(4).fill("melody"),{P1Spawn:[0,0,0],EnemySpawn:[0,0,9],radius:80});
    const [a,b,ally,other]=w.f;
    a.pos.set(0,0,0); b.pos.set(0,0,whiff ? 28 : blitz ? 10 : 2);
    ally.pos.set(-25,0,-20); other.pos.set(25,0,20);
    const m=blitz ? a.kit.special_melee.extraBranches[0] : a.kit.melee.branches.finish;
    a.startMove(m,v(0,0,1),b);
    const seats=w.f.map(pilot=>({slot:pilot.slot,actionCam:createActionCamera(),camera:new PerspectiveCamera(),look:v()}));
    const models=w.f.map(()=>({}));
    const view={models,reducedMotion:{matches:false},actionCameraEnabled:true,clip:(_p,_d,n)=>n};
    function draw(seat,pilot=w.f[seat.slot]) {
      return sampleActionCamera(seat,pilot,pilot.opponent,1/60,w.frame,false,w.f,view);
    }
    let frames=0;
    while (a.move) {
      // Simulate a lingering impact from this same move object. Neither its
      // age nor a matching attacker ID can confirm the current cast.
      models[b.slot].impact={attackerSlot:a.slot,frame:w.frame,delivery:"contact",move:m};
      const camera=seats[0].actionCam;
      if (a.struckAt.has(b.slot) && a.stop) {
        assert.ok(draw(seats[0])); assert.equal(camera.mode,"clashCloseup"); frames++;
        assert.ok(Math.abs(camera.roll)*180/Math.PI<=3.5);
      } else if (!a.struckAt.size) {
        assert.equal(draw(seats[0]),false); assert.equal(camera.weight,0);
      }
      for (const seat of seats.slice(1)) {
        assert.equal(draw(seat),false);
        assert.equal(draw(seat,a),false);
      }
      w.tick();
    }
    assert.equal(frames>0,!whiff);
  }
});

test("live WebGL2 and forced WebGL1 retire the four-wing blitz and closing chord on both mirror seats",async()=>{
  const runs=await capture.checkMelodyMirrors();
  for (const [i,run] of runs.entries()) {
    assert.match(run.version,i ? /^WebGL 1/ : /^WebGL 2/);
    for (const key of ["shaderErrors","failedPrograms","webglErrors","pageErrors","consoleErrors"]) assert.equal(run[key],0,key);
    assert.equal(run.melodyResources.length,3);
    for (const pass of run.melodyResources) {
      assert.deepEqual(pass,run.melodyResources[0]);
      assert.ok(pass.geometries>0 && pass.textures>0 && pass.programs>0);
      assert.equal(pass.wingMaterials,16); assert.equal(pass.retiredWingMaterials,pass.wingMaterials);
    }
  }
});
