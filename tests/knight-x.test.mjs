import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Group, PerspectiveCamera, Quaternion } from "three";
import { createActionCamera, sampleActionCamera } from "../web/action-camera.js";
import capture from "../scripts/capture-character-rsi.cjs";
import { Match, prepare, v } from "../web/combat.js";
import { Cpu } from "../web/ai.js";
import { selectSkill } from "../web/skill-travel.js";
import { skillCombatInfo } from "../web/armament-hud.js";
import { ArenaTerrain } from "../web/arena-terrain.js";
import { disposeTransient, View } from "../web/view.js";
import { weaponArt, placeWeapon } from "../web/weapon-art.js";
import { darkRunic, metal, plasma, light } from "../web/projectile-surface.js";
import { buildSkillFx, placeSkillFx } from "../web/skill-fx.js";
import { fighterPalette } from "../web/fighter-material.js";
import { placeGear } from "../web/held-gear.js";
import { poseFighter } from "../web/choreography.js";
import { loadRig } from "../scripts/character-rsi-rig.mjs";
import { chloeArmament, placeChloeArmament } from "../web/chloe-art.js";
import { cleaverImpact, placeCleaverImpact } from "../web/chloe-fx.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const kit=data.roster.knight_x.moves, step=kit.sub_shot.branch;
const duel=(range=14)=>new Match(data,["knight_x","dual_k"],{radius:90,P1Spawn:[0,0,0],EnemySpawn:[0,0,range]});
const press=key=>key==="main_shot" ? {releaseShot:true} : {press:[key]};
function until(w,predicate) {
  for(let i=0;i<240 && !predicate();i++) w.tick();
  assert.ok(predicate(),"condition missing at tick "+w.frame);
}
function burstFor(event) {
  const view={scene:new Group(),fx:[],models:[]};
  View.prototype.events.call(view,[event]);
  assert.equal(view.fx.length,1);
  return view.fx[0];
}

test("front selection uses lock-relative dominance, with strict dead zone and diagonal ties",()=>{
  const [a]=duel().f;
  a.face.set(1,0,0);
  assert.equal(step.name,"绯影突袭");
  for(const [x,z,want] of [[0,1,step],[.5,.8,step],[-.5,.8,step],[.6,.6,kit.sub_shot],
    [0,.45,kit.sub_shot],[0,.451,step],[1,0,kit.sub_shot],[0,-1,kit.sub_shot],[0,0,kit.sub_shot]])
    assert.equal(selectSkill(kit.sub_shot,a,v(x,0,z)),want);
  a.lock=false;
  assert.equal(selectSkill(kit.sub_shot,a,v(1,0,0)),step);
  assert.equal(selectSkill(kit.sub_shot,a,v(0,0,1)),kit.sub_shot);
});

test("a tapped angled step cuts tracking once and covers 8.5 m along its sampled bearing in seventeen ticks",()=>{
  const w=duel(26), [a]=w.f, origin=a.pos.clone(), epoch=a.trackEpoch;
  w.tick([{x:.40,z:.90,...press("sub_shot")}]);
  assert.deepEqual([step.startup_ticks,step.active_ticks,step.recovery_ticks],[5,17,20]);
  assert.equal(a.move,step);
  const heading=a.castAxis.clone().normalize();
  until(w,()=>a.frame===4);
  assert.equal(a.ammo.sub_shot.n,2);
  const strides=[];
  for(let i=0;i<step.active_ticks;i++) {
    const previous=a.pos.clone();
    w.tick([{x:-1}]);
    strides.push(previous.distanceTo(a.pos));
    assert.equal(a.trackEpoch,epoch+1);
    assert.equal(a.broken,0);
    assert.equal(a.ammo.sub_shot.n,1);
    assert.equal(w.weapons.length,0);
    if(!i) {
      const event=w.events.find(e=>e.type==="active" && e.move===step);
      assert.ok(event.pos.equals(origin));
      const fx=burstFor(event);
      assert.ok(fx.mesh.children.some(child=>child.name==="tethers"));
      assert.ok(fx.mesh.position.distanceTo(origin)<.1);
    }
  }
  assert.ok(strides[0]>strides.at(-1)*3);
  assert.ok(a.pos.distanceTo(origin.addScaledVector(heading,8.5))<1e-8);
});

test("shadow step protects frames 2 through 10 inclusive and all three recovery cancels share its magazine",()=>{
  for(const frame of [1,2,10,11]) {
    const w=duel(), [a,b]=w.f;
    w.tick([{z:1,...press("sub_shot")}]);
    until(w,()=>a.frame===frame);
    assert.equal(w.hit(b,a,b.kit.main_shot),frame===1 || frame===11);
  }
  assert.deepEqual(step.cancel_routes,["melee","special_melee","main_shot"]);
  for(const to of step.cancel_routes) {
    const w=duel(), [a]=w.f;
    w.tick([{subAxis:{x:0,z:1},...press("sub_shot")}]);
    until(w,()=>a.frame===step.cancel_window_start);
    w.tick([press(to)]);
    assert.equal(a.canceledMove,step);
    assert.equal(a.move,kit[to]);
    assert.equal(a.ammo.sub_shot.n,1);
  }
  const w=duel(), [a]=w.f;
  a.ammo.sub_shot.n=0;
  w.tick([{z:1,...press("sub_shot")}]);
  assert.equal(a.move,null);
});

test("neutral, back and side cast a stationary trap that arms once, tethers at its origin and hits once",()=>{
  for(const [x,z] of [[0,0],[0,-1],[1,0],[-1,0]]) {
    const w=duel(22), [a,b]=w.f, origin=a.pos.clone();
    w.tick([{x,z,...press("sub_shot")}]);
    assert.equal(a.move,kit.sub_shot);
    until(w,()=>w.weapons.length===1);
    const seal=w.weapons[0];
    assert.equal(seal.type,"trap");
    b.pos.copy(origin);
    until(w,()=>a.frame===kit.sub_shot.startup_ticks+kit.sub_shot.active_ticks-1);
    assert.ok(seal.pos.equals(origin));
    assert.ok(a.pos.distanceTo(origin.clone().add(v(x*7,0,(z || (x ? 0 : -1))*7)))<.001);
    until(w,()=>seal.age===kit.sub_shot.trap_arm_ticks);
    assert.equal(b.hp,b.def.hp_max);
    w.tick();
    const hit=w.events.find(e=>e.type==="hit" && e.delivery==="trap");
    assert.ok(hit);
    const fx=burstFor(w.events.find(e=>e.type==="wave"));
    assert.equal(fx.mesh.children.filter(n=>n.name==="tethers").length,2);
    assert.ok(fx.mesh.position.distanceTo(origin)<.1);
    assert.equal(w.weapons.length,0);
    for(let i=0;i<60;i++) w.tick();
    assert.equal(b.hp,b.def.hp_max-kit.sub_shot.trap_damage);
    assert.equal(a.ammo.sub_shot.n,1);
  }
});

test("main converts into the flank and confirmed flank inputs survive hitstop until the flank cancel opens",()=>{
  assert.deepEqual(kit.main_shot.cancel_routes,["sub_shot","special_shot","special_melee"]);
  assert.deepEqual(kit.special_melee.cancel_routes,["special_shot","melee"]);
  assert.match(skillCombatInfo(kit.special_melee),/28–55.*特射／格一/);
  const main=duel(), [pilot]=main.f;
  main.tick([press("main_shot")]);
  until(main,()=>pilot.frame===kit.main_shot.cancel_window_start);
  main.tick([press("special_melee")]);
  assert.equal(pilot.move,kit.special_melee);
  assert.equal(pilot.canceledMove,kit.main_shot);
  for(const route of kit.special_melee.cancel_routes) {
    const w=duel(), [a,b]=w.f;
    a.hp-=120;
    w.tick([press("special_melee")]);
    until(w,()=>a.stop && a.confirmedMelee());
    assert.ok(a.hp>a.def.hp_max-120);
    w.tick([press(route)]);
    assert.equal(a.bufferedBranch.move,kit[route]);
    until(w,()=>a.move!==kit.special_melee);
    assert.equal(a.canceledFrame,kit.special_melee.cancel_window_start);
    assert.equal(a.move,kit[route]);
    const hp=b.hp;
    until(w,()=>b.hp<hp);
  }
});

test("a missed flank still accepts a late cancel on the last frame of the window",()=>{
  const end=kit.special_melee.cancel_window_end;
  for(const f of [end-1,end]) {
    const w=duel(48), [a]=w.f;
    w.tick([press("special_melee")]);
    until(w,()=>a.frame===f);
    assert.equal(a.struckAt.size,0);
    w.tick([press("special_shot")]);
    assert.equal(a.move,f<end ? kit.special_shot : kit.special_melee);
  }
});

test("CPU closes with Crimson Shadow Step and converts its flank into a ready beam or melee",()=>{
  for(const hasBeam of [true,false]) {
    const w=duel(), [a]=w.f, cpu=new Cpu(3,()=>.9), route=[];
    if(!hasBeam) a.ammo.special_shot.n=0;
    for(let i=0;i<100 && route.length<3;i++) {
      const from=a.move;
      w.tick([cpu.sample(w,a)]);
      if(a.move && a.move!==from) route.push(a.move);
    }
    assert.deepEqual(route,[step,kit.special_melee,hasBeam ? kit.special_shot : kit.melee]);
  }
});

test("a second awakening press releases one overhead oath blade and heals on actual damage",()=>{
  const w=duel(12), [a,b]=w.f, button={held:{awaken:true}};
  a.aw=a.def.awaken_max; a.hp-=200;
  w.tick([button]); assert.equal(a.awake,900);
  w.tick([button]); assert.equal(a.move,null);
  while(w.burstCutIn?.remaining) w.tick([button]);
  w.tick(); w.tick([button]);
  assert.equal(a.move,a.ultimate);
  assert.equal(a.move.ultimateName,"绯翼断潮");
  const hits=[], stages=new Set();
  for(let i=0;i<170;i++) {
    if(a.move) stages.add(a.move);
    w.tick();
    hits.push(...w.events.filter(e=>e.type==="hit" && e.attacker===a));
  }
  assert.deepEqual([...stages],[a.ultimate]);
  assert.equal(hits.length,1);
  assert.equal(hits[0].delivery,"contact");
  assert.equal(hits[0].kind,"knockdown");
  assert.equal(hits[0].healed,Math.round(hits[0].hpLost*.20));
  assert.equal(b.hp,b.def.hp_max-hits.reduce((sum,e)=>sum+e.damage,0));
  assert.equal(a.hp,a.def.hp_max-200+hits.reduce((sum,e)=>sum+e.healed,0));
  assert.ok(a.hp>a.def.hp_max-160);
  assert.equal(a.available("ultimate"),false);
});

test("the oath blade tapers on clipping and its ground light ends at actual contact",()=>{
  const [a]=duel().f, cur={gear:[{group:new Group()}]},m=a.ultimate;
  const s={type:"horizon",m,a,pos:v(),base:v(0,0,1),side:v(0,-1,0),dir:v(0,0,1),length:42};
  const art=chloeArmament(s,cur);
  placeChloeArmament(art,s,cur);
  const width=art.scale.x;
  s.length=4;
  placeChloeArmament(art,s,cur);
  assert.equal(art.scale.y,4);
  assert.ok(art.scale.x<width*.15);
  disposeTransient(art);

  a.pos.set(3,0,-4);
  const contact=v(10,0,8),event={type:"cleaverGround",frame:40,pos:contact,move:m,a};
  const first=cleaverImpact(event),second=cleaverImpact(event);
  const tip=first.mesh.localToWorld(v(0,0,1));
  assert.ok(Math.hypot(tip.x-contact.x,tip.z-contact.z)<1e-5);
  assert.ok(placeCleaverImpact(first,51));
  assert.equal(second.oathGroundTime.value,0);
  assert.equal(placeCleaverImpact(first,80),false);
  disposeTransient(first.mesh);disposeTransient(second.mesh);
});

test("the oath blade sweeps a wide vertical lane once per enemy, with cover and lateral escape",()=>{
  for (const [wall,side,depth,expected] of [[false,6.4,27,[1,3]],[false,6.6,27,[1]],[false,0,46,[1]],[true,5.5,27,[]]]) {
    const stage={radius:90,P1Spawn:[0,0,0],EnemySpawn:[0,0,30]};
    const terrain=new ArenaTerrain().setStage({cover:wall?[[0,11,12,1,10]]:[],crossings:[]});
    const w=new Match(data,["knight_x","dual_k","knight_x","dual_k"],stage,terrain);
    const [a,b,ally,other]=w.f, hits=[];
    a.pos.set(0,0,0);b.pos.set(0,0,30);ally.pos.set(-1,0,18);other.pos.set(side,0,depth);
    a.awake=650;
    w.tick([{press:["awaken"]}]);
    for(let i=0;i<150;i++) {
      w.tick();
      hits.push(...w.events.filter(e=>e.type==="hit" && e.move===a.ultimate).map(e=>e.a.slot));
    }
    assert.deepEqual(hits.sort(),expected);
    assert.equal(ally.hp,ally.def.hp_max);
  }
});

test("runic swords have distinct cached silhouettes, independent two-tone wakes and a winged halo on Judgment",()=>{
  const [a]=duel().f, shapes=[];
  for(const [i,m] of [kit.main_shot,kit.charge_shot].entries()) {
    const shot={type:"bolt",a,m,index:0,age:5,radius:1,pos:v(),dir:v(0,0,1)};
    const first=weaponArt(shot), twin=weaponArt(shot);
    const blade=first.children[0], dust=first.userData.particles;
    assert.equal(blade.geometry,twin.children[0].geometry);
    assert.equal(blade.material,twin.children[0].material);
    assert.ok(blade.material.userData.reusable && blade.geometry.userData.reusable);
    const finish=new Set(blade.geometry.attributes.finish.array);
    assert.ok(finish.has(metal) && finish.has(darkRunic));
    if(i) assert.ok(finish.has(plasma) && finish.has(light));
    blade.geometry.computeBoundingBox();
    shapes.push(blade.geometry);
    const u=dust.material.uniforms;
    assert.deepEqual([u.family.value,u.secondaryFamily.value],[5,3]);
    assert.equal(u.spiral.value>0,Boolean(i));
    assert.ok(u.coreColor.value.g>u.dye.value.g);
    let materialDisposals=0;
    dust.material.addEventListener("dispose",()=>materialDisposals++);
    disposeTransient(first); disposeTransient(twin);
    assert.equal(materialDisposals,1);
  }
  assert.notEqual(shapes[0],shapes[1]);
  const [small,large]=shapes.map(g=>g.boundingBox.getSize(v()));
  assert.ok(large.x>small.x && large.z>small.z);
});

test("concurrent etched sigils sample their own arm ticks and sweeping beams share their gothic muzzle geometry",()=>{
  const [a]=duel().f;
  const trap={a,m:kit.sub_shot,type:"trap",pos:v(),radius:3.6,age:35};
  const first=weaponArt(trap), second=weaponArt(trap);
  placeWeapon(first,trap); placeWeapon(second,{...trap,age:36});
  const [sigil,armed]=[first,second].map(obj=>obj.children[0]);
  assert.equal(first.children.length,1); assert.ok(sigil.material.isShaderMaterial);
  assert.equal(sigil.geometry,armed.geometry); assert.ok(sigil.geometry.userData.reusable);
  assert.equal(sigil.material.uniforms.armed.value,0); assert.equal(armed.material.uniforms.armed.value,1);
  assert.equal(armed.material.uniforms.age.value,36);
  let releases=0; sigil.material.addEventListener("dispose",()=>releases++);
  disposeTransient(first); assert.equal(releases,1);
  disposeTransient(second);
  const ray={a,type:"beam",m:kit.special_shot,pos:v(),dir:v(0,0,1),age:9,length:11,radius:1.6};
  const beam=weaponArt(ray), twin=weaponArt(ray);
  placeWeapon(beam,ray);
  assert.equal(beam.userData.beam.material.defines.CRIMSON_BEAM,1);
  assert.equal(beam.userData.beam.material.uniforms.span.value,11);
  assert.equal(beam.userData.muzzleRings.geometry,twin.userData.muzzleRings.geometry);
  assert.notEqual(beam.userData.muzzleRings.rotation.y,0);
  disposeTransient(beam); disposeTransient(twin);
});

test("Mareel unfolds shared shoulder blades for the step, flank, sweep and oath blade",async()=>{
  const w=duel(), [a]=w.f, cur=await loadRig("knight_x");
  cur.skillFx=buildSkillFx("knight_x"); cur.palette=fighterPalette(); cur.root.add(cur.skillFx.root);
  const show=()=>{poseFighter(cur,a);placeSkillFx(cur,a,cur,w);};
  for(const m of [step,kit.special_melee,kit.special_shot,a.ultimate]) {
    a.startMove(m,a.axis,a.opponent); a.frame=1; show();
    const [right,left]=cur.skillFx.wings, folded=Math.abs(right.scale.x);
    a.frame=m.startup_ticks; show();
    assert.ok(left.visible && right.visible && left.scale.x>folded);
    assert.equal(left.geometry,right.geometry); assert.equal(left.material,right.material);
    assert.ok(left.geometry.userData.reusable && left.material.userData.reusable && left.material.transparent);
    assert.equal(left.scale.x,-right.scale.x);
    assert.ok(left.position.distanceTo(right.position)>.05);
  }
  a.startMove(kit.sub_shot,a.axis,a.opponent); show(); assert.ok(cur.skillFx.wings.every(n=>!n.visible));
  a.move=null; a.awake=800; show(); assert.ok(cur.skillFx.wings.every(n=>n.visible));
  a.awake=0; show(); assert.equal(cur.skillFx.root.visible,false);
  const ribbon=cur.gear[0].ribbon;
  a.begin("melee");
  for(a.frame=0;a.frame<=kit.melee.startup_ticks;a.frame++){
    a.time=a.frame;poseFighter(cur,a);placeGear(cur,a);
  }
  assert.ok(ribbon.mesh.visible && ribbon.mesh.geometry.drawRange.count>=6);
  const count=ribbon.count;
  a.frame--; a.stop=3;
  for(let i=0;i<5;i++){poseFighter(cur,a);placeGear(cur,a);}
  assert.equal(ribbon.count,count);
  a.move=null;placeGear(cur,a);assert.ok(!ribbon.mesh.visible && ribbon.count===0);
});

test("live RSI audit reaches every authored accent with sub-degree lock gaze and exact hitstop holds",()=>{
  const dir=mkdtempSync(join(tmpdir(),"seraphina-rsi-"));
  try {
    const out=join(dir,"audit.json");
    const script=fileURLToPath(new URL("../scripts/audit-character-rsi.mjs",import.meta.url));
    execFileSync(process.execPath,[script,"--fighter","knight_x","--out",out]);
    const {motion,kit:report}=JSON.parse(readFileSync(out)).forms.knight_x;
    assert.deepEqual(new Set(report.accents.reachable),new Set([...Object.keys(kit),"crimsonStep","crimsonDive","runicSwordSalvo","left","right","finish"]));
    assert.ok(report.accents.reachableCount>=12);
    assert.ok(motion.headGazeErrorDeg.samples>0 && motion.headGazeErrorDeg.p95<1);
    assert.ok(motion.holdComparisons>0);
    assert.ok(motion.maxBoneError<=.001);
    assert.equal(motion.maxHoldDrift,0);
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
});

const dive=kit.special_melee.branch, salvo=kit.special_shot.branch;
test("a committed Blood Moon spirals fourteen metres, pays the flank cooldown and never cancels a whiff",()=>{
  const w=duel(45), [a]=w.f;
  const def=a.def;
  assert.deepEqual([def.cost,def.hp_max,Object.keys(kit).length],[2500,1970,8]);
  assert.equal(Object.values(data.roster).reduce((n,d)=>n+Object.keys(d.moves).length+Object.keys(d.mecha).length,0),128);
  assert.deepEqual([dive.startup_ticks,dive.active_ticks,dive.recovery_ticks],[17,27,34]);
  assert.deepEqual([dive.super_armor_start_tick,dive.super_armor_end_tick],[5,43]);
  w.tick([{z:1,...press("special_melee")}]);
  assert.equal(a.move,dive);
  until(w,()=>a.frame===dive.startup_ticks);
  assert.equal(a.ammo.special_melee.cd,kit.special_melee.cooldown_ticks);
  let high=0, side=0;
  for(let i=1;i<dive.active_ticks;i++) {
    w.tick([press(i%2 ? "melee" : "special_shot")]);
    high=Math.max(high,a.pos.y); side=Math.max(side,Math.abs(a.pos.x));
    assert.ok(!w.events.some(e=>e.type==="warp" || e.type==="wave"));
    assert.equal(a.move,dive);
  }
  assert.ok(high>1 && side>.5);
  assert.ok(a.pos.distanceTo(v(0,0,14))<1e-8);
  until(w,()=>!a.move);
  assert.equal(a.available("special_melee",kit.special_melee),false);
  for(const frame of [4,5,43,44]) {
    const w=duel(45), [a,b]=w.f;
    w.tick([{z:1,...press("special_melee")}]); until(w,()=>a.frame===frame);
    assert.ok(w.hit(b,a,b.kit.main_shot));
    assert.ok(a.hp<def.hp_max);
    assert.equal(a.move===dive,frame===5 || frame===43);
  }
});

test("the first dive contact alone detonates a 5.2 m wave that respects team, cover and yellow lock",()=>{
  for(const mode of ["edge","outside","cover","wake","down","overkill","blocked entry"]) {
    const w=new Match(data,Array(4).fill("knight_x"),{radius:100,P1Spawn:[0,0,0],EnemySpawn:[0,0,13]});
    const [a,b,ally,other]=w.f;
    a.pos.set(0,0,0); b.pos.set(0,0,13); ally.pos.copy(b.pos);
    other.pos.copy(b.pos); other.pos.x=mode==="outside" ? 5.201 : 5.2;
    if(mode==="wake") other.wake=100;
    if(mode==="down") other.down=100;
    if(mode==="cover" || mode==="blocked entry") w.terrain.clip=(_p,d,n)=>
      (mode==="cover" ? d.x>.9 : d.z>.5) ? 0 : n;
    if(mode==="blocked entry") w.terrain.slide=(_old,to)=>{ to.z=Math.min(to.z,9.5); };
    if(mode==="overkill") other.hp=7;
    a.hp-=200;
    const initial=a.hp;
    w.tick([{z:1,...press("special_melee")}]);
    const hits=[], waves=[];
    for(let i=0;i<100;i++) {
      hits.push(...w.events.filter(e=>e.type==="hit"));
      waves.push(...w.events.filter(e=>e.type==="wave"));
      w.tick();
    }
    const blocked=mode==="blocked entry";
    assert.equal(waves.length,blocked ? 0 : 1,mode);
    if(!blocked) {
      assert.equal(waves[0].radius,5.2);
      assert.equal(hits.filter(e=>e.delivery==="contact").length,1);
      assert.ok(hits.some(e=>e.delivery==="wave" && e.a===b));
    }
    assert.equal(hits.some(e=>e.a===ally),false);
    const splash=hits.find(e=>e.a===other);
    assert.equal(!!splash,mode==="edge" || mode==="overkill",mode);
    for(const e of hits) assert.equal(e.healed,Math.round((mode==="overkill" && e.a===other ? 7 : e.damage)*dive.lifesteal_pct));
    assert.equal(a.hp,initial+hits.reduce((sum,e)=>sum+e.healed,0));
  }
});

test("a buffered dive confirm converts to melee or beam and cannot pursue a fallen target",()=>{
  for(const route of ["melee","special_shot"]) {
    const w=duel(13), [a,b]=w.f;
    w.tick([{z:1,...press("special_melee")}]); until(w,()=>a.stop && a.confirmedMelee());
    const hp=b.hp;
    w.tick([press(route)]);
    assert.equal(a.bufferedBranch.move,kit[route]);
    until(w,()=>a.move===kit[route]);
    assert.equal(a.canceledMove,dive);
    until(w,()=>b.hp<hp);
  }
  const w=duel(13),[a,b]=w.f;
  b.dv=85;
  w.tick([{z:1,...press("special_melee")}]); until(w,()=>b.down);
  w.tick([press("melee")]);
  assert.equal(a.bufferedBranch,null); assert.equal(a.move,dive);
});

test("three overhead runic blades hover for eight ticks then launch in order out of the same magazine",()=>{
  for(const side of [-1,1]) {
    const w=duel(23),[a,b]=w.f;
    w.tick([{x:side,...press("special_shot")}]);
    assert.equal(a.move,salvo);
    assert.deepEqual([salvo.startup_ticks,salvo.active_ticks,salvo.recovery_ticks],[8,8,35]);
    until(w,()=>a.frame===salvo.startup_ticks);
    for(let i=0;i<8;i++) {
      const swords=w.weapons;
      assert.deepEqual(swords.map(s=>s.type),Array(3).fill("hoverSword"));
      assert.ok(swords[0].pos.x<a.pos.x && swords[2].pos.x>a.pos.x);
      assert.ok(swords[1].pos.y>swords[0].pos.y && swords.every(s=>s.pos.y>a.pos.y+2 && s.pos.z<a.pos.z));
      if(i===7) assert.ok(a.pos.distanceTo(v(side*4.2,0,0))<1e-8);
      w.tick();
    }
    const fires=[], hits=[];
    while(a.move || w.weapons.length || w.events.some(e=>e.type==="hit")) {
      fires.push(...w.events.filter(e=>e.type==="fire").map(e=>[a.frame,e.index]));
      hits.push(...w.events.filter(e=>e.type==="hit"));
      for(const bolt of w.weapons.filter(s=>s.type==="bolt" && s.age===0)) {
        assert.ok(bolt.locked && bolt.dir.dot(b.pos.clone().add(v(0,1,0)).sub(bolt.pos).normalize())>.999);
      }
      w.tick();
    }
    assert.deepEqual(fires,[[16,0],[20,1],[24,2]]);
    assert.equal(hits.length,3); assert.equal(a.ammo.special_shot.n,0);
    assert.equal(a.available("special_shot",kit.special_shot),false);
  }
  const w=duel(24),[a,b]=w.f;
  w.tick([{x:1,...press("special_shot")}]); until(w,()=>w.weapons.length===3);
  b.trackEpoch++;
  until(w,()=>w.weapons.some(s=>s.type==="bolt"));
  assert.equal(w.weapons.find(s=>s.type==="bolt").locked,false);
  w.hit(b,a,b.kit.main_shot); w.tick();
  assert.ok(w.weapons.every(s=>s.type!=="hoverSword"));
});

test("CPU selects the armored dive into a cast and the sword fan against a strafing red lock",()=>{
  for(const [range,next] of [[13,dive],[22,salvo]]) {
    const w=duel(range), [a,b]=w.f;
    if(next===dive) b.begin("main_shot");
    else b.vel.x=8;
    w.tick([new Cpu(3,()=>.9).sample(w,a)]);
    assert.equal(a.move,next);
  }
});

test("the four directional routes retain their beats and the finishing blade cuts from overhead to the ground",async()=>{
  const routes=kit.melee.branches;
  assert.deepEqual(["front","left","right","back"].map(key=>routes[key].chainLength),[4,4,4,3]);
  const w=duel(5),[a]=w.f, cur=await loadRig("knight_x"), names=[];
  w.tick([{z:1,held:{melee:true}}]);
  const axis=new Quaternion(), tip=v(), pitch=[];
  let rune;
  for(let i=0;i<260 && a.move;i++) {
    const m=a.move;
    if(names.at(-1)!==m.name) names.push(m.name);
    poseFighter(cur,a); placeGear(cur,a);
    if(m.swordStroke==="guillotine") {
      cur.gear[0].group.getWorldQuaternion(axis);
      pitch.push(tip.set(0,1,0).applyQuaternion(axis).y);
      const hit=w.events.find(e=>e.type==="hit");
      if(hit) {
        rune=burstFor(hit);
        assert.equal(rune.mesh.name,"GuillotineRune");
        assert.ok(cur.gear[0].ribbon.mesh.visible);
      }
    }
    w.tick([{held:{melee:true}}]);
  }
  assert.deepEqual(names,["黑翼贯阵","猩红升翼斩","黑翼钩斩","绯翼落剑"]);
  assert.ok(Math.max(...pitch)>.75 && Math.min(...pitch)<-.65);
  assert.ok(rune);
  disposeTransient(rune.mesh);
});

test("only the owner's current dive, flank or guillotine contact can drive its camera",()=>{
  const w=new Match(data,Array(4).fill("knight_x"),{radius:60,P1Spawn:[0,0,0],EnemySpawn:[0,0,3]});
  const [a,b,ally]=w.f, models=w.f.map(()=>({})), camera=new PerspectiveCamera(46,1.6,.1,160);
  const seat={slot:a.slot,actionCam:createActionCamera(),camera,look:v()};
  const view={models,actionCameraEnabled:true,reducedMotion:{matches:false},clip:(_p,_d,n)=>n};
  camera.position.copy(a.pos).add(v(-4,2,0));
  const sample=()=>sampleActionCamera(seat,a,b,1/60,w.frame,false,w.f,view);
  for(const m of [dive,kit.special_melee,kit.melee.branches.finish]) {
    a.startMove(m,a.axis,b); a.frame=4; a.stop=0;
    assert.equal(sample(),false);
    a.frame=m.startup_ticks+(m.impactTick ?? 0);
    models[b.slot].impact={attackerSlot:ally.slot,move:m,delivery:"contact",frame:w.frame};
    assert.equal(sample(),false);
    models[b.slot].impact.attackerSlot=a.slot;
    assert.equal(sample(),false,"old impact with a reused move definition");
    assert.ok(w.hit(a,b,m,"contact")); a.struckAt.set(b.slot,a.frame);
    assert.equal(sample(),true); assert.equal(seat.actionCam.mode,"clashCloseup");
    assert.ok(Math.abs(seat.actionCam.roll)<=3.5*Math.PI/180);
    seat.slot=ally.slot; assert.equal(sample(),false);
    seat.slot=a.slot; models[a.slot].impact={attackerSlot:b.slot,frame:w.frame};
    assert.equal(sample(),false); delete models[a.slot].impact;
    b.down=b.dv=0;
  }
});

test("warp bursts open at both endpoints and each confirmed siphon owns its material",()=>{
  const w=duel(),[a]=w.f; a.hp-=100;
  w.tick([{x:1,...press("special_melee")}]);
  until(w,()=>w.events.some(e=>e.type==="warp"));
  const warp=w.events.find(e=>e.type==="warp"), hit=w.events.find(e=>e.type==="hit");
  const fx=burstFor(warp);
  assert.equal(fx.ends.length,2);
  for(const [i,end] of fx.ends.entries()) {
    assert.equal(end.feathers.length,8);
    assert.equal(end.root.position.x,(i ? warp.end : warp.pos).x);
    assert.equal(end.pair[0].geometry,fx.ends[0].pair[1].geometry);
  }
  assert.equal(fx.ends[1].root.children.filter(n=>n.name==="CrossSlash").length,2);
  const one=burstFor(hit),two=burstFor(hit);
  assert.equal(one.mesh.name,"CrimsonLifesteal");
  assert.ok(one.thread.geometry.userData.reusable && one.thread.material!==two.thread.material);
  let retired=0; one.thread.material.addEventListener("dispose",()=>retired++);
  for(const f of [fx,one,two]) disposeTransient(f.mesh);
  assert.equal(retired,1);
});

test("WebGL2 and forced WebGL1 retire three pairs of Seraphina effects at constant GPU counts",async()=>{
  const runs=await capture.checkSeraphinaMirrors();
  for(const [i,run] of runs.entries()) {
    assert.match(run.version,i ? /^WebGL 1/ : /^WebGL 2/);
    for(const key of ["webglErrors","shaderErrors","failedPrograms","pageErrors","consoleErrors"]) assert.equal(run[key],0);
    const rows=run.crimsonResources;
    assert.equal(rows.length,3);
    assert.ok(rows[0].geometries>0 && rows[0].materialsCreated>0);
    assert.equal(rows[0].materialsRemaining,0);
    for(const row of rows) assert.deepEqual(row,rows[0]);
  }
});
