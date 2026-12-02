import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import capture from "../scripts/capture-character-rsi.cjs";
import { hudGlyph, skillCombatInfo } from "../web/armament-hud.js";
import { placeGuitarBeat } from "../web/cafe-music-fx.js";
import { Color, Group, PerspectiveCamera, Vector3 } from "three";
import { Cpu } from "../web/ai.js";
import { createActionCamera, sampleActionCamera } from "../web/action-camera.js";
import { placeWeapon, weaponArt } from "../web/weapon-art.js";
import { crystalGlow, holoTech, enamel } from "../web/projectile-surface.js";
import { particleFamilies, shotParticles } from "../web/shot-particles.js";
import { disposeTransient } from "../web/view.js";
import { loadRig } from "../scripts/character-rsi-rig.mjs";
import { poseFighter } from "../web/choreography.js";
import { Match, prepare, lockRange, canAimAt } from "../web/combat.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const stage={P1Spawn:[0,0,0],EnemySpawn:[15,0,0],radius:80};
function duel(terrain={}) { return new Match(data,["suzune","dual_k"],stage,terrain); }
function advance(w,n) { for(let i=0;i<n;i++) w.tick(); }

test("picked note shortens the victim's red lock, minor chord weakens damage, both expire independently",()=>{
  const w=duel(), [a,b]=w.f, fullRange=lockRange(b.kit.main_shot,b);
  a.begin("main_shot"); advance(w,43);
  assert.ok(b.distracted>0); assert.equal(lockRange(b.kit.main_shot,b),fullRange*.70);
  assert.equal(a.distracted,0);
  a.begin("charge_shot"); advance(w,a.move.startup_ticks+2);
  const bolts=w.weapons.filter(s=>s.type==="bolt"); assert.equal(bolts.length,3);
  assert.ok(bolts[1].dir.z*bolts[2].dir.z<0);
  advance(w,32); assert.ok(b.dispirited>0 && b.distracted>0);
  const hp=a.hp, damage=b.kit.main_shot.damage;
  w.hit(b,a,b.kit.main_shot); assert.equal(hp-a.hp,Math.ceil(damage*.75));
  b.pos.x=fullRange*.84;
  assert.equal(canAimAt(b,a,b.kit.main_shot),false);
  advance(w,b.distracted+b.stop); assert.ok(b.dispirited>0);
  assert.equal(canAimAt(b,a,b.kit.main_shot),true);
  advance(w,b.dispirited); assert.equal(b.dispirited,0);
});

test("cafe stage announces four beats at the cast location, checks cover and lets opponents leave between beats",()=>{
  let block=false;
  const w=duel({clip:(_p,_d,length)=>block?0:length}), [a,b]=w.f, hp=b.hp;
  a.begin("special_shot");advance(w,a.move.startup_ticks);
  const area=w.weapons.find(s=>s.type==="cafeStage"), anchor=area.pos.clone();
  assert.ok(anchor.x>14 && anchor.x<16);assert.equal(b.hp,hp);
  a.pos.z=10;
  const beats=[],hits=[];
  const lifetime=area.m.field_windup+area.m.beat_count*area.m.beat_interval;
  for(let i=0;i<lifetime;i++) {
    const next=area.age-area.m.field_windup;
    block=next>=72 && next<108;
    b.pos.z=next>=36 && next<72 ? 8 : 0;
    w.tick();
    if(w.events.some(e=>e.type==="stageBeat")) {
      beats.push(w.frame);hits.push(w.events.filter(e=>e.type==="hit").length);
      assert.ok(area.pos.equals(anchor));
    }
  }
  assert.equal(beats.length,4);
  assert.deepEqual(beats.slice(1).map((n,i)=>n-beats[i]),[36,36,36]);
  assert.deepEqual(hits,[1,0,0,1]);assert.ok(b.distracted>0 && b.dispirited>0);
  assert.equal(w.weapons.length,0);
});

test("the net gives a full second of visible warning, enough for a defender to react and leave",()=>{
  for(const response of ["stay","walk","step","boost"]) {
    const w=duel(),[a,b]=w.f, hp=b.hp;
    w.tick([{press:["special_shot"]}]); advance(w,a.kit.special_shot.startup_ticks-1);
    const area=w.weapons.find(s=>s.type==="cafeStage");
    assert.ok(area);const placed=w.frame,anchor=area.pos.clone();
    // Start walking near the rim; both mobility actions start from the marked center.
    if(response==="walk") b.pos.z=4;
    const hits=[];
    for(let i=1;i<=61;i++) {
      const reacting=i>15 && response!=="stay";
      const press=i===16 && ["step","boost"].includes(response) ? [response] : [];
      w.tick([{}, {z:reacting?1:0,press,held:{boost:reacting && response==="boost"}}]);
      assert.ok(area.pos.equals(anchor));
      for(const e of w.events.filter(e=>e.type==="hit")) hits.push(w.frame-placed);
    }
    if(response==="stay") {assert.deepEqual(hits,[60]);assert.ok(b.stun);}
    else {assert.deepEqual(hits,[]);assert.equal(b.hp,hp);assert.ok(b.pos.distanceTo(anchor)>6.5);}
  }
});

test("duet picks crossfire from opposite flanks, including after canceling into the net",()=>{
  const w=duel(), [a,b]=w.f;
  w.tick([{press:["sub_shot"]}]);
  advance(w,a.move.cancel_window_start-a.frame); w.tick([{press:["special_shot"]}]);
  assert.equal(a.move.move_id,"special_shot");
  const shots=[],hits=[],firstBeat=a.move.startup_ticks+a.move.field_windup;
  for(let i=0;i<=firstBeat;i++) {
    w.tick();
    for(const e of w.events) {
      if(e.type==="fire" && e.move.variant==="pickDuet") shots.push([w.frame,e.pos.clone()]);
      if(e.type==="hit") hits.push(e);
    }
  }
  assert.equal(shots.length,2);
  assert.equal(shots[1][0]-shots[0][0],10);
  assert.ok(shots[0][1].z*shots[1][1].z<0 && shots.every(([,p])=>Math.abs(p.z)>=5.9 && Math.abs(p.x-b.pos.x)<.8));
  assert.equal(hits.filter(e=>e.move.variant==="pickDuet").length,2);
  assert.ok(hits.some(e=>e.move.applies_stun_ticks===72));
  assert.ok(b.distracted && b.dispirited);
});

test("a solid wall intercepts both pick deployments and both shots; step breaks their last aim",()=>{
  const wall=5;
  const w=duel({clip:(p,d,n)=>d.x>0 ? Math.min(n,Math.max(0,(wall-p.x)/d.x)) : n});
  const [a,b]=w.f; a.begin("sub_shot"); let fires=0;
  for(let i=0;i<90;i++) {
    w.tick();
    for(const s of w.weapons.filter(s=>s.type==="duetPick")) assert.ok(s.pos.x<wall);
    for(const e of w.events.filter(e=>e.type==="fire")) {assert.ok(e.pos.x<wall);fires++;}
  }
  assert.equal(fires,2);assert.equal(b.hp,b.def.hp_max);
  const open=duel(), [caster,target]=open.f;
  caster.begin("sub_shot");advance(open,caster.move.startup_ticks);
  const picks=open.weapons.filter(s=>s.type==="duetPick"); assert.equal(picks.length,2);
  const snapshot=picks[0].lastAim.clone();
  open.tick([{}, {press:["step"],z:1}]);
  assert.notEqual(target.trackEpoch,picks[0].epoch);
  target.pos.z=11;advance(open,8);
  for(const pick of picks) assert.ok(pick.lastAim.equals(snapshot));
});

test("a late arrival in the net is paralyzed immediately; cover, allies, altitude and spawn guard are respected",()=>{
  const w=new Match(data,["suzune","dual_k","rin","chloe"],stage),[a,b,friend,other]=w.f;
  a.begin("special_shot");advance(w,a.move.startup_ticks);
  const area=w.weapons[0];friend.pos.copy(area.pos);other.pos.copy(area.pos);other.spawnGuard=95;
  b.pos.y=25;advance(w,area.m.field_windup+5);assert.equal(b.distracted,0);
  assert.equal(friend.distracted,0);assert.equal(other.distracted,0);
  b.pos.copy(area.pos);w.tick();
  assert.equal(b.stun,72);assert.ok(b.distracted && b.dispirited);
  const hp=b.hp;b.pos.z+=8;w.tick();b.pos.z-=8;w.tick();assert.equal(b.hp,hp);
  b.hp=0;w.tick();assert.equal(b.distracted+b.dispirited,0);
});

test("the self-centered encore catches the rear and overhead simultaneously, cuts guidance and permits a main confirm",()=>{
  const w=new Match(data,["suzune","dual_k","rin","chloe"],stage),[a,b,ally,air]=w.f;
  a.pos.set(0,0,0);a.face.set(1,0,0);b.pos.set(-7,0,0);ally.pos.set(-3,0,0);air.pos.set(0,8,0);air.ground=false;
  w.tick([{press:["special_melee"]}]);advance(w,a.move.startup_ticks-1);
  const dome=w.weapons.find(s=>s.type==="resonanceDome");
  assert.ok(dome);assert.equal(a.frame,a.move.startup_ticks);assert.equal(a.pivotFrames,0);
  assert.equal(a.trackEpoch,1);assert.ok(a.face.x>.99);
  advance(w,dome.m.dome_windup_ticks+11);
  assert.ok(b.stun>=62 && air.stun>=62);assert.equal(ally.hp,ally.def.hp_max);
  assert.equal(b.hp,b.def.hp_max-90);assert.equal(air.hp,air.def.hp_max-90);
  w.tick([{releaseShot:true}]);assert.equal(a.move.move_id,"main_shot");
  let confirm=false;
  for(let i=0;i<45;i++) {
    assert.ok(b.stun || confirm);
    w.tick();
    if(w.events.some(e=>e.type==="hit" && e.a===b && e.move.move_id==="main_shot")) confirm=true;
  }
  assert.ok(confirm);assert.equal(air.hp,air.def.hp_max-90);
});

test("one pressure wave holds each enemy for its own full window before Step",()=>{
  const w=new Match(data,["suzune","dual_k","rin","chloe"],stage);
  const [caster,near,ally,far]=w.f;
  caster.pos.set(0,0,0);near.pos.set(3,0,0);ally.pos.set(0,0,3);far.pos.set(-8,0,0);
  const hits=new Map(),steps=new Map();
  for(let tick=1;tick<=160;tick++){
    const inputs=w.f.map(a=>hits.has(a) ? {press:["step"],z:1} : {});
    if(tick===1)inputs[0]={press:["special_melee"]};
    w.tick(inputs);
    for(const e of w.events){
      if(e.type==="hit"){assert.ok(!hits.has(e.a));hits.set(e.a,tick);}
      if(e.type==="step" && !steps.has(e.a))steps.set(e.a,tick);
    }
  }
  assert.equal(hits.size,2);
  assert.ok(hits.get(far)>hits.get(near));
  for(const enemy of [near,far])assert.equal(steps.get(enemy)-hits.get(enemy),97);
  assert.equal(ally.hp,ally.def.hp_max);
});

test("Suzune holds a rest before the mask breaks on the first expanding frame",()=>{
  const w=duel(),[a]=w.f,events=[];
  const root=new Group(),head=new Group(),fx={root:new Group()};
  root.add(head,fx.root);
  const model={root,rig:{head},skillFx:fx};
  let openedDuringCancel=false;
  for(let i=0;i<65;i++){
    w.tick(i===0 ? [{press:["special_melee"]}] : i===16 ? [{releaseShot:true}] : undefined);
    const dome=w.weapons.find(s=>s.type==="resonanceDome"), radius=dome?.radius;
    placeGuitarBeat(model,a,disposeTransient,dome);
    if (a.move?.move_id==="main_shot" && fx.stageMask?.children[1].position.x>.5) openedDuringCancel=true;
    for(const e of w.events) if(e.move?.variant==="resonanceDome" && (e.type==="active" || e.type==="maskBreak"))
      events.push({type:e.type,frame:e.frame,radius});
  }
  assert.deepEqual(events.map(e=>e.type),["active","maskBreak"]);
  assert.equal(events[1].frame-events[0].frame,a.kit.special_melee.dome_windup_ticks);
  assert.equal(events[0].radius,0);assert.ok(events[1].radius>0);
  assert.ok(openedDuringCancel);assert.equal(fx.stageMask,null);
});
test("encore covers the full sphere without a target lock and respects its edge, terrain and invulnerability",()=>{
  for(const [xyz,block,guard,expected] of [
    [[0,0,9.8],false,false,true],[[0,0,-9.8],false,false,true],[[0,8,0],false,false,true],
    [[0,-8,0],false,false,true],[[7.3,0,7.3],false,false,false],
    [[-7,0,0],true,false,false],[[3,0,0],false,true,false],
  ]) {
    const w=duel({clip:(_p,_d,n)=>block?0:n}), [a,b]=w.f;
    a.lock=false;a.pos.set(0,18,0);b.pos.set(xyz[0],18+xyz[1],xyz[2]);a.ground=b.ground=false;
    if(guard) b.spawnGuard=80;
    a.begin("special_melee");
    const hits=[];
    for(let i=0;i<35;i++){w.tick();hits.push(...w.events.filter(e=>e.type==="hit"));}
    assert.equal(hits.length,expected?1:0,JSON.stringify([xyz,block,guard]));
    if(expected) assert.equal(hits[0].move.applies_stun_ticks,90);
  }
});

test("encore stops a rear boost dash entering the expanding sphere from outside its maximum reach",()=>{
  const w=duel(),[a,b]=w.f;
  a.face.set(1,0,0);b.pos.set(-12,0,0);
  w.tick([{press:["special_melee"]},{press:["boost"],x:1}]);
  assert.equal(b.mobility,"bd");
  while(w.frame<40 && !b.stun) w.tick([{}, {x:1,held:{boost:true}}]);
  assert.equal(b.stun,90);assert.equal(b.mobility,"free");
  assert.ok(b.pos.x < 0 && b.pos.distanceTo(a.pos)<=10);
  assert.ok(a.face.x>.99);
});

test("encore lights the core before it can strike and allows an outward step at the edge",()=>{
  for(const dodge of [false,true]) {
    const w=duel(),[a,b]=w.f;
    b.pos.set(8,0,0);
    w.tick([{press:["special_melee"]}]);
    advance(w,7);
    const dome=w.weapons.find(s=>s.type==="resonanceDome"), visual=weaponArt(dome);
    placeWeapon(visual,dome);
    assert.equal(dome.radius,0);
    assert.ok(visual.scale.x>0);
    advance(w,6);
    w.tick([{},dodge?{x:1,press:["step"]}:{}]);
    advance(w,12);
    assert.equal(b.hp,b.def.hp_max);
    w.tick();
    assert.equal(b.hp<b.def.hp_max,!dodge);
    placeWeapon(visual,dome);
    assert.equal(visual.scale.x,dome.radius);
    advance(w,40);
    assert.equal(b.hp<b.def.hp_max,!dodge);
    disposeTransient(visual);
  }
});

const press=key=>({press:[key]});
function faceOff(distance=15,foe="suzune",terrain={}) {
  return new Match(data,["suzune",foe],{...stage,EnemySpawn:[0,0,distance]},terrain);
}
function until(w,testState,limit=160) {
  for(let n=0;n<limit && !testState();n++) w.tick();
  assert.ok(testState(),"Unreached state at tick "+w.frame);
}

test("Glissando Spin occupies a side branch, slides either way and spends the encore magazine",()=>{
  assert.ok(Object.values(data.roster).every(d=>Object.keys(d.moves).length===8));
  assert.equal(Object.values(data.roster).reduce((n,d)=>n+Object.keys(d.moves).length+Object.keys(d.mecha).length,0),128);
  for(const x of [-1,1]) for(const route of ["main_shot","sub_shot"]) {
    const w=faceOff(),[a]=w.f, parent=a.kit.special_melee, m=parent.branch;
    w.tick([{x,...press("special_melee")}]);
    assert.equal(a.move,m);
    assert.deepEqual([m.input,m.name,m.variant,m.directional_dash,m.dash_direction_mode],
      ["side","滑音回旋","glissandoSpin",true,"lateral"]);
    const start=a.pos.clone();
    until(w,()=>w.weapons.some(s=>s.type==="bolt"));
    const bolts=w.weapons.filter(s=>s.type==="bolt"), dirs=bolts.map(s=>s.dir.clone());
    assert.equal(bolts.length,3);assert.deepEqual(bolts.map(s=>s.index),[0,1,2]);
    assert.ok(bolts.every(s=>s.m===m && s.m.projectile_visual_style==="cafe_note" && s.m.distracted_ticks>0));
    advance(w,5);
    for(const [i,s] of bolts.entries()) assert.ok(s.dir.angleTo(dirs[i])>.04,"curved lane "+i);
    until(w,()=>a.frame===m.startup_ticks+m.active_ticks);
    assert.ok(Math.abs(a.pos.x-start.x-x*m.dash_distance_m)<.02);
    assert.equal(a.ammo.special_melee.n,0);assert.equal(a.available("special_melee",parent),false);
    assert.ok(m.cancel_window_start-a.frame>=7);assert.ok(m.recovery_ticks>=30);
    until(w,()=>a.frame===m.cancel_window_start);
    w.tick([route==="main_shot"?{releaseShot:true}:press(route)]);
    assert.equal(a.move,a.kit[route]);
  }
});

test("glissando covers a lateral runner, can be jumped or shielded, and is stopped by terrain",()=>{
  for(const response of ["stand","run","jump","shield","wall","punish"]) {
    const terrain=response==="wall" ? {clip:(p,d,n)=>d.z>.1?Math.min(n,Math.max(0,(8-p.z)/d.z)):n} : {};
    const w=faceOff(15,"eleanor",terrain),[a,b]=w.f, events=[];
    for(let i=0;i<77;i++) {
      const guard=response==="shield" && i===25, retaliate=response==="punish" && i===12;
      const input=guard ? press("sub_shot") : retaliate ? {releaseShot:true} :
        response==="jump" ? {held:{jump:i>12 && i<50}} : {x:response==="run"?1:0};
      w.tick([i===0?{x:1,...press("special_melee")}:{},input]);
      events.push(...w.events);
    }
    assert.equal(events.filter(e=>e.type==="fire" && e.move.variant==="glissandoSpin").length,3);
    const hits=events.filter(e=>e.type==="hit" && e.attacker===a);
    if(["jump","shield","wall"].includes(response)) {
      assert.equal(hits.length,0,response);assert.equal(b.hp,b.def.hp_max);
      if(response==="shield") assert.ok(events.some(e=>e.type==="wardImpact"));
      if(response==="wall") assert.equal(events.filter(e=>e.type==="wall").length,3);
    } else if(response==="punish") {
      assert.ok(events.some(e=>e.type==="hit" && e.attacker===b && e.a===a));
      assert.ok(a.hp<a.def.hp_max);
    } else {
      assert.ok(hits.length>0 && b.distracted>0);
      assert.equal(b.dispirited,0);assert.equal(hits[0].delivery,"shot");
    }
  }
});

test("neutral strum contacts buffer Encore and detached picks survive each rhythmic cancel",()=>{
  for(const key of ["melee","melee_2"]) {
    const w=faceOff(2),[a,b]=w.f;
    a.begin(key);until(w,()=>a.struckAt.has(b.slot));
    w.tick([press("special_melee")]);until(w,()=>a.move===a.kit.special_melee);
    assert.equal(a.canceledMove,a.kit[key]);
  }
  for(const key of ["main_shot","special_shot","special_melee"]) {
    const w=faceOff(),[a]=w.f;
    w.tick([press("sub_shot")]);until(w,()=>a.frame===a.move.cancel_window_start);
    w.tick([key==="main_shot"?{releaseShot:true}:press(key)]);
    assert.equal(a.move,a.kit[key]);assert.equal(w.weapons.filter(s=>s.type==="duetPick").length,2);
  }
});

test("Expert Suzune skirmishes across a running lock and confirms only her own dome stun",()=>{
  const open=faceOff(18),[player,runner]=open.f, expert=new Cpu(3,()=>.99);
  runner.vel.x=-4;
  open.tick([expert.sample(open,player)]);
  assert.equal(player.move,player.kit.special_melee.branch);
  assert.ok(player.castAxis.x<-.9);
  for(const blocked of [false,true]) {
    const w=faceOff(6,"suzune",blocked?{clip:()=>0}:{}),[a,b]=w.f,cpu=new Cpu(3,()=>.99);
    w.tick([cpu.sample(w,a)]);assert.equal(a.move,a.kit.special_melee);
    let confirmed=false,converted=false;
    for(let i=0;i<34;i++) {
      if(blocked) b.stun=10; // A teammate's hitstun is not the dome's confirmation.
      w.tick([cpu.sample(w,a)]);
      if(w.events.some(e=>e.type==="hit" && e.move.variant==="resonanceDome")) confirmed=true;
      if(a.move===a.kit.main_shot) {converted=true;assert.ok(confirmed);break;}
    }
    assert.equal(converted,!blocked);
  }
});

test("each modeled note uses a faceted body, a luminous rim, five staff lines and the live dual-color GPU wake",()=>{
  const w=faceOff(),[a]=w.f,stock=shotParticles({pos:a.pos},new Color(0xffffff),[0xffffff,7,.5,.5,0,7]);
  const shots=["main_shot","charge_shot"].map(key=>{
    const s={type:"bolt",a,m:a.kit[key],pos:new Vector3(),dir:new Vector3(0,0,1),index:0,age:0,radius:.4};
    const obj=weaponArt(s), mirror=weaponArt(s), [body,edge]=obj.children, dust=obj.userData.particles;
    const g=body.geometry,finishes=new Set(g.attributes.finish.array);
    g.computeBoundingBox();
    assert.ok(g.boundingBox.max.z-g.boundingBox.min.z>.4);
    assert.ok(finishes.has(crystalGlow) && finishes.has(holoTech));
    if(key==="main_shot") assert.ok(finishes.has(enamel));
    assert.equal(body.geometry,mirror.children[0].geometry);
    assert.ok(edge.material.transparent && edge.geometry!==g && edge.material!==body.material);
    assert.equal(dust.material.vertexShader,stock.material.vertexShader);
    assert.equal(dust.material.uniforms.family.value,particleFamilies.notes);
    assert.equal(particleFamilies.notes,7);
    assert.notDeepEqual(dust.material.uniforms.dye.value,dust.material.uniforms.coreColor.value);
    const staff=obj.getObjectByName("HarmonicStaff");
    assert.equal(staff.material.uniforms.path,dust.material.uniforms.path);
    assert.equal(new Set(Array.from({length:staff.geometry.attributes.position.count},
      (_,i)=>staff.geometry.attributes.position.getY(i))).size,5);
    placeWeapon(obj,s);s.age=3;s.pos.set(.1,0,1.2);placeWeapon(obj,s);
    assert.ok(staff.material.uniforms.path.value[0].equals(s.pos));
    assert.ok(staff.material.uniforms.path.value[3].lengthSq()===0);
    assert.notEqual(dust.material,mirror.userData.particles.material);
    disposeTransient(obj);disposeTransient(mirror);
    return g;
  });
  assert.notEqual(...shots);
  assert.ok(shots[1].attributes.position.count>shots[0].attributes.position.count);
  disposeTransient(stock);
});

test("Suzune's released skeleton keeps the guitar grips, lock and distinct chord and stage silhouettes",async()=>{
  const root=fileURLToPath(new URL("../",import.meta.url)),dir=mkdtempSync(root+".suzune-audit-");
  try {
    const out=dir+"/audit.json";
    execFileSync(process.execPath,[root+"scripts/audit-character-rsi.mjs","--fighter","suzune","--out",out]);
    const report=JSON.parse(readFileSync(out)),{skeleton,motion,kit}=report.forms.suzune;
    assert.equal(skeleton.jointCount,16);assert.deepEqual(skeleton.combatUndrivenJoints,[]);
    assert.ok(kit.accents.reachableCount>=14);
    assert.ok(motion.headGazeErrorDeg.samples>0 && motion.headGazeErrorDeg.p95<1);
    assert.ok(motion.maxBoneError<=.001 && motion.holdComparisons>0 && motion.maxHoldDrift<=.0001);
    for(const env of ["ground","air"]) assert.ok(motion.poseDistinctness[env].chordStageSeparationDeg>=18);
    assert.ok(report.vfx.art.cafeNote.hasBody && !report.vfx.bypassShotParticles.includes("cafe_note"));
  } finally {rmSync(dir,{recursive:true,force:true});}
  const cur=await loadRig("suzune");
  for(const [key,fret] of [["charge_shot",.194],["special_shot",.413]]) {
    const w=faceOff(),[a]=w.f;a.begin(key);advance(w,a.move.startup_ticks);poseFighter(cur,a);
    const guitar=cur.rig.guitar;
    const wrist=i=>guitar.worldToLocal(cur.rig.limbs[i].tip.getWorldPosition(new Vector3()));
    assert.ok(wrist(5).distanceTo(new Vector3(fret,-.067,.038))<.001,key+" fret hand");
    const pick=wrist(1);
    assert.ok(Math.abs(pick.x+.047)<.001 && Math.abs(pick.z-.092)<.001,key+" picking hand");
  }
  const w=faceOff(),[a]=w.f;
  for(const m of [...Object.values(a.kit),a.kit.special_melee.branch,...a.kit.special_melee.extraBranches,
    a.kit.melee.branches.front.nextMelee,a.kit.melee.branches.left.nextMelee,...Object.values(a.kit.melee.branches)]) {
    a.startMove(m,a.axis,a.opponent);
    for(let t=0;t<m.startup_ticks+m.active_ticks+m.recovery_ticks;t++) {
      a.frame=a.time=t;
      poseFighter(cur,a);
      const age=t-m.startup_ticks;
      if(m.variant==="powerSlideStrum" && age>=0 && age<m.active_ticks) {
        const [lead,rear]=[3,7].map(i=>cur.rig.limbs[i].bone.getWorldPosition(new Vector3()).y-a.pos.y);
        assert.ok(rear>0 && rear<.12 && lead-rear>.35,"grounded rear knee "+t);
      }
      if(m.guitarBeat==="staffSpin" && age===m.active_ticks-1)
        assert.ok(Math.abs(cur.body.rotation.y-2*Math.PI)<.001,"full guitar-body turn");
      const [pick,fret]=[1,5].map(i=>
        cur.rig.guitar.worldToLocal(cur.rig.limbs[i].tip.getWorldPosition(new Vector3())));
      if (m.variant==="resonanceDome" && !m.ultimateName && t>0 && age<m.dome_windup_ticks+3) {
        assert.ok(Math.abs(pick.x+.047)<.001 && pick.z>.092,m.move_id+" held pick "+t);
        if (age===0) assert.ok(pick.z>.20,"clear of the strings during the rest");
      } else assert.ok(Math.hypot(pick.x+.047,pick.z-.092)<.001,m.move_id+" pick "+t);
      assert.ok(Math.hypot(fret.y+.067,fret.z-.038)<.001,m.move_id+" fret "+t);
    }
  }
});

function cameras(w,models=w.f.map(()=>({}))) {
  const view={actionCameraEnabled:true,reducedMotion:{matches:false},models,clip:(_p,_d,n)=>n};
  const seats=w.f.map(a=>({slot:a.slot,actionCam:createActionCamera(),camera:new PerspectiveCamera(46,1.6,.12,650),look:new Vector3()}));
  return (slot,snap=true)=>{
    const a=w.f[slot],seat=seats[slot];sampleActionCamera(seat,a,a.opponent,1/60,w.frame,snap,w.f,view);
    return seat.actionCam;
  };
}

test("only the confirming Suzune seat cuts to a neutral or directional finisher, including a mirror",()=>{
  for(const range of [2,45]) for(const key of ["neutral","front","left","right","back"]) {
    const w=faceOff(range),[victim,a]=w.f,lens=cameras(w);
    let m=key==="neutral" ? a.kit.melee_3 : a.kit.melee.branches[key];
    while(m.nextMelee) m=m.nextMelee;
    a.begin(m.move_id,m);let cut=false;
    for(let i=0;i<85;i++) {
      w.tick();assert.equal(lens(0).mode,null);
      const shot=lens(1);
      if(shot.mode) {
        assert.equal(shot.mode,"clashCloseup");assert.equal(shot.actorSlot,1);
        assert.ok(a.struckAt.has(victim.slot));cut=true;
      }
    }
    assert.equal(cut,range===2,key);
  }
});

test("Encore beats require dome and stage contact from the current musician's cast",()=>{
  for(const blocked of [false,true]) {
    const w=faceOff(7,"suzune",blocked?{clip:()=>0}:{}),[a]=w.f,lens=cameras(w),beats=new Set();
    a.awaken();assert.ok(a.begin("ultimate"));assert.equal(lens(0).mode,null);
    let confirmed=0;
    for(let i=0;i<115;i++) {
      w.tick();
      for(const e of w.events) if(e.type==="hit" && e.attacker===a)
        confirmed=e.delivery==="wave"?1:2;
      const c=lens(0);
      if(c.mode) {
        assert.equal(c.actorSlot,0);assert.equal(c.mode,"finisherCutin");assert.equal(c.beat,confirmed);
        beats.add(c.beat);
      }
      assert.equal(lens(1).mode,null);
    }
    assert.deepEqual([...beats],blocked?[]:[1,2]);
  }
});

test("captured Suzune showcases include both confirmed guitar impacts and the modeled chord effects",()=>{
  const report=JSON.parse(readFileSync(new URL("../media/exvs2-k7-gpu.json",import.meta.url)));
  for(const [i,run] of [report.showcases[0],report.webgl1Showcases[0]].entries()) {
    assert.equal(run.form,"suzune");assert.match(run.version,i?/^WebGL 1/:/^WebGL 2/);
    for(const k of ["webglErrors","shaderErrors","failedPrograms","consoleErrors","pageErrors"]) assert.equal(run[k],0,k);
    assert.equal(run.suzuneResources.length,3);
    for(const r of run.suzuneResources) {
      assert.ok(r.geometries>0 && r.textures>0 && r.programs>0);assert.deepEqual(r,run.suzuneResources[0]);
    }
    assert.deepEqual(run.tiles.filter(t=>t.particleFamily===7).map(t=>t.shape),["quaver","sixteenths"]);
    assert.equal(run.tiles.find(t=>t.move==="glissandoSpin").bolts,3);
    assert.deepEqual(run.tiles.filter(t=>t.mode).map(t=>[t.mode,t.beat]),[["clashCloseup",0],["clashCloseup",0],["clashCloseup",0],["finisherCutin",1],["finisherCutin",2]]);
    const impacts=run.tiles.filter(t=>t.targetFrustum);
    assert.deepEqual(impacts.map(t=>t.move),["powerSlideStrum","chordSmash"]);
    assert.ok(impacts.every(t=>t.targetFrustum.vertices>0 && !t.targetFrustum.outside));
    for(const beat of ["staffSpin","risingChord","chordSmash","powerSlideStrum"])
      assert.ok(run.tiles.some(t=>t.move===beat),beat);
    assert.deepEqual(run.tiles.filter(t=>t.mode==="clashCloseup").map(t=>t.move),["powerSlideStrum","chordSmash","melee_3"]);
    assert.ok(run.tiles.filter(t=>t.mode).every(t=>Math.abs(t.rollDeg)<=3.5));
    assert.ok(run.tiles.filter(t=>t.mode).every(t=>t.cameraOwner===0 && t.confirmed && !t.frustum.outside));
  }
});

test("front special glides 9.5 m, spends the encore magazine on release and links late on a miss",()=>{
  for(const route of ["melee","sub_shot",null]) {
    const w=faceOff(25),[a,b]=w.f,base=a.kit.special_melee;
    assert.deepEqual([a.def.cost,a.hp],[2000,1460]);
    w.tick([{z:1,...press("special_melee")}]);
    const m=a.move;
    assert.equal(m,base.extraBranches[0]);
    assert.deepEqual([m.variant,m.name,m.input,m.dash_direction_mode],
      ["powerSlideStrum","强音滑铲·重弦冲阵","front","forward"]);
    assert.deepEqual([m.startup_ticks,m.active_ticks,m.recovery_ticks,m.cancel_window_start,m.cancel_window_end],
      [9,18,28,24,49]);
    assert.deepEqual(m.cancel_routes,["melee","sub_shot"]);
    assert.notEqual(hudGlyph("special_melee",m),hudGlyph("special_melee",base));
    assert.match(skillCombatInfo(m),/24–48 F → 格一／副射/);
    const start=a.pos.clone();
    until(w,()=>a.frame===m.startup_ticks-1);assert.equal(a.ammo.special_melee.n,1);
    w.tick();assert.equal(a.ammo.special_melee.n,0);
    for(const branch of [base,base.branch,m]) assert.equal(a.available("special_melee",branch),false);
    until(w,()=>a.frame===m.cancel_window_start-1);
    assert.equal(a.weaponCancelRoutes(),undefined);
    w.tick();assert.deepEqual(a.weaponCancelRoutes(),["melee","sub_shot"]);
    if(route) {
      w.tick([press(route)]);assert.equal(a.move,a.kit[route]);
    } else {
      until(w,()=>!a.move);
      assert.ok(Math.abs(a.pos.z-start.z-9.5)<1e-6 && Math.abs(a.pos.x-start.x)<1e-6);
    }
    assert.equal(b.hp,b.def.hp_max);
  }
});

test("one sonic contact launches and holds the lock through either buffered follow-up",()=>{
  for(const range of [2,12]) for(const route of ["melee","sub_shot"]) {
    const w=faceOff(range),[a,b]=w.f;
    w.tick([{z:1,...press("special_melee")}]);const m=a.move;
    until(w,()=>a.struckAt.has(b.slot));
    assert.equal(w.events.find(e=>e.type==="hit").delivery,"contact");
    assert.equal(b.ground,false);assert.ok(b.vel.y>4 && b.stun>=28);
    assert.ok(a.frame<m.cancel_window_start && a.stop>0);
    assert.equal(a.confirmedMelee(),true);
    w.tick([press(route)]);assert.ok(a.bufferedBranch);
    until(w,()=>a.move===a.kit[route]);assert.ok(b.stun);
    until(w,()=>w.events.some(e=>e.type==="hit" && e.move===a.kit[route]));
    assert.equal(a.ammo.special_melee.n,0);
  }
  for(const [x,z,blocked] of [[1.9,8,false],[0,-2,false],[0,8,true]]) {
    const w=faceOff(20,"suzune",blocked?{clip:()=>0}:{}),[a,b]=w.f;
    a.lock=false;b.pos.set(x,0,z);a.face.set(0,0,1);
    w.tick([{z:1,...press("special_melee")}]);advance(w,60);
    assert.equal(b.hp,b.def.hp_max);
  }
});

test("guitar routes chain from directional inputs and reserve knockdown for their closing beat",()=>{
  for(const [axis,names] of [
    [{z:1},["踏拍闷弦","强音回摆","终止和弦"]],[{x:1},["摇摆切分","切分反扫","终止和弦"]],
    [{x:-1},["转台滑音","终止和弦"]],[{z:-1},["休止反拍"]]
  ]) {
    const w=faceOff(names.length===1 ? 2 : 4),[a,b]=w.f;
    w.tick([{...axis,...press("melee")}]);
    for(const [i,name] of names.entries()) {
      const m=a.move;
      assert.deepEqual([m.name,m.chainStep,m.chainLength],[name,i+1,names.length]);
      until(w,()=>a.struckAt.has(b.slot));assert.equal(a.hitCount,i+1);
      assert.equal(!!b.down,i===names.length-1);
      if(m.guitarBeat==="chordSmash") {
        assert.ok(a.pos.y>.65 && a.vel.y<0);
        assert.equal(a.frame,m.startup_ticks+m.impactTick);
      }
      if(i+1<names.length) {
        w.tick([press("melee")]);until(w,()=>a.move!==m);
      } else if(names.length===1) {
        until(w,()=>!a.move);assert.ok(a.pos.z<=-2.8+.01);
      }
    }
  }
});

test("a mirror teammate's impact, startup, and whiff keep each 2v2 spectator in chase",()=>{
  for(const key of ["slide","finish"]) for(const hit of [false,true]) {
    const w=new Match(data,Array(4).fill("suzune"),stage),[a,b,ally,other]=w.f;
    a.pos.set(0,0,0);b.pos.set(0,0,hit ? 2 : 35);a.face.set(0,0,1);
    ally.pos.set(30,0,0);other.pos.set(30,0,30);
    const m=key==="slide" ? a.kit.special_melee.extraBranches[0] : a.kit.melee.branches.finish;
    const models=w.f.map(()=>({})),lens=cameras(w,models);
    a.begin(m.move_id,m);let cut=false;
    for(let i=0;i<65;i++) {
      w.tick();
      models[b.slot].impact={attackerSlot:ally.slot,move:m,delivery:"contact",frame:w.frame};
      const c=lens(a.slot,false);
      if(c.mode) {
        assert.ok(a.struckAt.has(b.slot) && a.frame>=m.startup_ticks);
        assert.equal(c.actorSlot,a.slot);assert.equal(c.mode,"clashCloseup");cut=true;
        assert.ok(Math.abs(c.roll)<=3.5*Math.PI/180);
      } else if(!a.struckAt.size) assert.equal(c.weight,0);
      for(const spectator of [b,ally,other]) assert.equal(lens(spectator.slot,false).weight,0);
    }
    assert.equal(cut,hit);
    // A rapid recast reuses the same prepared object. A previous hit on the
    // same target must not frame this cast, even during its active frames.
    a.startMove(m,a.axis,b);a.frame=m.startup_ticks+1;
    models[b.slot].impact={attackerSlot:a.slot,move:m,delivery:"contact",frame:w.frame};
    assert.equal(lens(a.slot,false).weight,0);
  }
});

test("expert Suzune uses the rush on a midrange lock and spends her own contact on a follow-up",()=>{
  const w=faceOff(11),[a]=w.f,cpu=new Cpu(3,()=>.99);
  w.tick([cpu.sample(w,a)]);const rush=a.move;
  assert.equal(rush.variant,"powerSlideStrum");let confirmed=false;
  for(let i=0;i<60 && a.move===rush;i++) {
    confirmed ||= a.confirmedMelee();
    w.tick([cpu.sample(w,a)]);
  }
  assert.ok(confirmed);assert.ok(["melee","sub_shot"].includes(a.move?.move_id));
});

test("each guitar effect follows the action clock, shares geometry and retires its own materials",()=>{
  function musician() {
    const w=faceOff(),[a]=w.f,root=new Group(),guitar=new Group(),fxRoot=new Group();
    guitar.position.set(-.15,1.1,.25);root.add(guitar,fxRoot);
    return {a,root,rig:{guitar},skillFx:{root:fxRoot}};
  }
  for(const kind of ["powerSlideStrum","staffSpin","risingChord","chordSmash"]) {
    const mirrors=[musician(),musician()],geometries=[],materials=[];
    for(const cur of mirrors) {
      const {a}=cur,branches=a.kit.melee.branches;
      const m={powerSlideStrum:a.kit.special_melee.extraBranches[0],staffSpin:branches.front.nextMelee,
        risingChord:branches.left.nextMelee,chordSmash:branches.finish}[kind];
      a.begin(m.move_id,m);
      const onset=m.startup_ticks+(["chordSmash","risingChord"].includes(kind) ? m.impactTick : 0);
      a.frame=onset-1;placeGuitarBeat(cur,a,disposeTransient);
      assert.equal(cur.skillFx.root.children.length,0);
      a.frame=onset;placeGuitarBeat(cur,a,disposeTransient);
      const fx=cur.skillFx.guitarBeat;
      assert.equal(fx.name,kind);
      const meshes=[];fx.traverse(o=>{if(o.isMesh)meshes.push(o);});
      assert.ok(meshes.length>0 && meshes.every(o=>o.geometry.userData.reusable));
      geometries.push(meshes.map(o=>o.geometry));materials.push(new Set(meshes.map(o=>o.material)));
      if(kind==="chordSmash") {
        assert.equal(meshes.length,9);assert.ok(fx.getObjectByName("ChordRing").material.isShaderMaterial);
        assert.ok(meshes.slice(1).every(o=>o.geometry.parameters.options.bevelEnabled!==false));
      } else if(kind==="risingChord") assert.equal(meshes.length,4);
      else assert.ok(fx.material.isShaderMaterial);
      a.frame+=4;placeGuitarBeat(cur,a,disposeTransient);
      const pose=()=>meshes.map(o=>[...o.position.toArray(),...o.quaternion.toArray(),...o.scale.toArray(),
        o.material.uniforms?.clock?.value,o.material.opacity]);
      const before=pose();placeGuitarBeat(cur,a,disposeTransient);
      assert.deepEqual(pose(),before);
    }
    assert.equal(geometries[0].length,geometries[1].length);
    geometries[0].forEach((g,i)=>assert.equal(g,geometries[1][i]));
    assert.ok([...materials[0]].every(m=>!materials[1].has(m)));
    const disposed=new Map();
    for(const m of [...materials[0],...materials[1]]) m.addEventListener("dispose",()=>disposed.set(m,(disposed.get(m)??0)+1));
    for(const [i,cur] of mirrors.entries()) {
      if(i===0) cur.a.stun=10;
      else cur.a.move=null;
      placeGuitarBeat(cur,cur.a,disposeTransient);placeGuitarBeat(cur,cur.a,disposeTransient);
      assert.equal(cur.skillFx.root.children.length,0);
      for(const m of materials[i]) assert.equal(disposed.get(m),1);
      if(!i) for(const m of materials[1]) assert.ok(!disposed.has(m));
    }
  }
});

test("both GL backends draw and retire all four guitar effects in three live mirror matches",async()=>{
  const runs=await capture.checkSuzuneMirrors();
  assert.equal(runs.length,2);
  for(const [i,run] of runs.entries()) {
    assert.match(run.version,i ? /^WebGL 1/ : /^WebGL 2/);
    for(const key of ["webglErrors","shaderErrors","failedPrograms","consoleErrors","pageErrors"]) assert.equal(run[key],0,key);
    assert.equal(run.suzuneResources.length,3);
    for(const counts of run.suzuneResources) {
      assert.ok(counts.geometries>0 && counts.programs>0 && counts.textures>0);
      assert.deepEqual(counts,run.suzuneResources[0]);
    }
  }
});
