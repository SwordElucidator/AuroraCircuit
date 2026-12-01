import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Vector3} from "three";
import {CHARGE_TICKS, Match, prepare} from "../web/combat.js";
import {loadOfficialPackages} from "../web/fighter-packages.js";
import {weaponArt,placeWeapon} from "../web/weapon-art.js";
import {chloeParts,chloeArmament,placeChloeArmament} from "../web/chloe-art.js";
import {loadRig} from "../scripts/character-rsi-rig.mjs";
import {incoming} from "../web/nightmare-awareness.js";

const root=new URL("../",import.meta.url);
const read=path=>JSON.parse(readFileSync(new URL(path,root)));
const packages=await loadOfficialPackages(read);
const roster=Object.fromEntries(packages.flatMap(pack=>pack.entries.map(e=>[e.id,e.definition])));
const data=prepare({defaults:read("assets/game-data.json").defaults,stages:{},roster},{legacyRoster:false});
const guns=[
  ["melody","special_shot"],["polearm_z","special_shot","side"],["polearm_z","special_shot"],
  ["caster_a","special_shot"],["caster_a","sub_shot","side"],["eleanor","main_shot"],
  ["chloe","charge_shot"],["chloe","special_shot","thighs"],["knight_x","special_shot"],
  ["mecha_s","special_shot","armor"],["meridian","charge_shot"]
];
function duel(id,distance,terrain={}) {
  const w=new Match(data,[id,"melody"],{radius:200,P1Spawn:[0,0,0],EnemySpawn:[0,0,distance]},terrain);
  for(let i=0;i<15;i++) w.tick();
  return w;
}
function sample([id,key,mode],distance,defense,at) {
  const w=duel(id,distance), [a,b]=w.f;
  if(mode==="armor") a.transform(true);
  if(key==="charge_shot") for(let i=0;i<CHARGE_TICKS;i++) w.tick([{held:{main_shot:true}}]);
  const attack=key==="main_shot" || key==="charge_shot" ? {releaseShot:true} :
    {press:[key],x:mode==="side" ? 1 : 0};
  let firstHit,fire,block=false;
  for(let f=1;f<=180;f++) {
    let input={};
    if(defense && f>=at) {
      const edge=f===at ? [defense] : [];
      input=defense==="shield" ? {press:edge,held:{up:true}} :
        {press:edge,x:-1,held:{boost:defense==="boost"}};
    }
    w.tick([f===1 ? attack : {},input]);
    // Isolate the two binding emitters from the four unrelated weapons in K.
    if(mode==="thighs") w.weapons=w.weapons.filter(s=>s.type!=="limb" || s.bindMove);
    if(w.weapons.some(s=>s.type==="beam" || s.phase==="bind")) fire??=f;
    for(const e of w.events) {
      if(e.type==="hit" && e.a===b && e.delivery==="beam") firstHit??=f;
      if(e.type==="shieldBlock") block=true;
    }
  }
  return {fire,firstHit,damage:b.def.hp_max-b.hp,block};
}
for(const gun of guns) test(gun.join(" ")+": distance delays contact and allows a reactive escape",()=>{
  let previous=0;
  for(const distance of [5,15,25,35]) {
    const {fire,firstHit}=sample(gun,distance);
    assert.ok(firstHit>fire && firstHit>previous,`${distance}m: fire ${fire}, hit ${firstHit}`);
    previous=firstHit;
    if(distance<25) continue;
    for(const defense of ["step","shield","boost"]) {
      // Adjacent input frames at ignition and one tick afterwards, normal game controls.
      for(const at of [fire,fire+1]) {
        const result=sample(gun,distance,defense,at);
        assert.equal(result.damage,0,`${distance}m ${defense} F${at}`);
        if(defense==="shield") assert.equal(result.block,true);
      }
    }
  }
});

test("F29 fixes one world point for all five ports, which ignite at F33 before following it",()=>{
  const w=duel("melody",25), [a,b]=w.f;
  let mark;
  for(let f=1;f<=33;f++) {
    if(f>=26) b.pos.x+=.35;
    w.tick([f===1 ? {press:["special_shot"]} : {},{}]);
    if(f===29) mark=a.aimPoint.clone();
    if(f>=29) assert.ok(a.aimPoint.equals(mark));
  }
  assert.equal(a.move.aim_commit_tick,29);
  const beams=w.weapons.filter(s=>s.type==="beam"), focus=beams[0].focus;
  assert.equal(beams.length,5);
  const chest=mark.add(new Vector3(0,1,0));
  for(const ray of beams) {
    assert.equal(ray.length,0);
    assert.equal(ray.focus,focus);
    assert.ok(ray.dir.dot(chest.clone().sub(ray.pos).normalize())>1-1e-10);
  }
  w.tick();
  assert.ok(focus.point.x>chest.x && focus.point.x<b.pos.x);
});

test("the rendered flat tip and hit plane agree every tick, including a wall that moves away",()=>{
  let wall=8;
  const terrain={clip(p,dir,n){return dir.z>0 ? Math.min(n,Math.max(0,(wall-p.z)/dir.z)) : n;}};
  const w=duel("eleanor",25,terrain), [a,b]=w.f;
  w.tick([{releaseShot:true}]);
  while(!w.weapons.some(s=>s.type==="beam")) w.tick();
  const ray=w.weapons.find(s=>s.type==="beam"), art=weaponArt(ray);
  let previous=0,hit=false;
  for(let t=0;t<21;t++) {
    if(t===7) wall=100;
    if(t) w.tick();
    placeWeapon(art,ray);art.updateMatrixWorld(true);
    const end=art.userData.beam.localToWorld(new Vector3(0,.5,0));
    assert.ok(end.distanceTo(ray.pos.clone().addScaledVector(ray.dir,ray.length))<1e-7);
    assert.equal(art.userData.beam.material.uniforms.span.value,ray.length);
    assert.ok(ray.length>=previous && ray.length<=previous+ray.m.beam_extend_mps/60+1e-8);
    assert.ok(end.z<=wall+1e-8);
    const crossed=end.z>=25-1e-8;
    if(!hit) assert.equal(b.hp<b.def.hp_max,crossed);
    hit ||= b.hp<b.def.hp_max;
    previous=ray.length;
  }
  assert.ok(hit);
});

test("four bind shafts share their visible tip with collision, and the released light can still bind at 135 m",async()=>{
  const w=duel("chloe",30),[a,b]=w.f;
  const cur=await loadRig("chloe");cur.parts=chloeParts(cur.model);
  for(let i=0;i<CHARGE_TICKS;i++)w.tick([{held:{main_shot:true}}]);
  w.tick([{releaseShot:true}]);
  while(!w.weapons.some(s=>s.phase==="bind"))w.tick();
  const parts=w.weapons.filter(s=>s.phase==="bind");
  assert.equal(parts.length,4);
  const objects=parts.map(s=>chloeArmament(s,cur)), shot=parts[0];
  const shotOrigin=shot.pos.clone();
  const marked=shot.pos.clone().addScaledVector(shot.dir,135);
  b.pos.copy(marked);b.pos.y-=1;
  let firstHit,tailArt,fullReach=false;
  for(let tick=0;tick<100;tick++) {
    if(tick)w.tick();
    for(const [i,s] of parts.entries()) if(s.phase==="bind") {
      const obj=objects[i];
      placeChloeArmament(obj,s,cur);obj.updateMatrixWorld(true);
      const tip=obj.userData.beam.localToWorld(new Vector3(0,0,1));
      assert.ok(tip.distanceTo(s.pos.clone().addScaledVector(s.dir,s.beamLength))<1e-6);
    }
    for(const tail of w.weapons.filter(s=>s.type==="beamTail" && s.index===shot.index)) {
      const end=tail.pos.clone().addScaledVector(tail.dir,tail.length);
      tailArt??=weaponArt(tail);
      placeWeapon(tailArt,tail);tailArt.updateMatrixWorld(true);
      assert.ok(end.distanceTo(tailArt.localToWorld(new Vector3(0,0,1)))<1e-6);
      const depth=end.sub(shotOrigin).dot(tail.dir);
      assert.ok(depth<=140+1e-7);
      fullReach ||= depth>=140-1e-7;
    }
    if(w.events.some(e=>e.type==="hit" && e.a===b))firstHit??=tick;
    if(tick===0) assert.ok(parts.every(s=>s.beamLength===0));
  }
  assert.ok(fullReach);assert.ok(firstHit>=Math.ceil(135/(shot.m.beam_extend_mps/60)));
  assert.equal(a.partsAway,0);
});

test("nightmare perceives an approaching beam before its visible tip touches the defender",()=>{
  const w=duel("melody",25),[a,b]=w.f;
  w.tick([{press:["special_shot"]}]);
  while(!w.weapons.some(s=>s.type==="beam")) w.tick();
  const atIgnition=incoming(w,b,a);
  assert.ok(atIgnition?.beam && atIgnition.eta>=9 && atIgnition.eta<=11);
  w.tick(); w.tick();
  assert.ok(Math.abs(incoming(w,b,a).eta-(atIgnition.eta-2))<.1);
});

test("a hand shield intercepts the real front and a newly opened lane regrows from the shield plane",()=>{
  const w=duel("meridian",25),[a,b]=w.f;
  for(let i=0;i<CHARGE_TICKS;i++)w.tick([{held:{main_shot:true}}]);
  w.tick([{releaseShot:true}]);
  while(!w.weapons.some(s=>s.type==="beam"))w.tick();
  const ray=w.weapons.find(s=>s.type==="beam");
  let intercept;
  for(let tick=1;tick<12;tick++) {
    w.tick([{}, {press:tick===1 ? ["shield"] : [],held:{up:true}}]);
    if(w.events.some(e=>e.type==="shieldBlock")){intercept=tick;break;}
    assert.ok(ray.pos.z+ray.dir.z*ray.length<b.pos.z-.88);
  }
  assert.ok(intercept>1);
  assert.ok(Math.abs(ray.pos.z+ray.dir.z*ray.length-(b.pos.z-.88))<1e-6);
  assert.equal(b.hp,b.def.hp_max);
  const prev=ray.length;
  b.pos.x+=8;
  w.tick();
  assert.ok(ray.length>=prev && ray.length<=prev+a.kit.charge_shot.beam_extend_mps/60+1e-7);
});

test("a short channel's detached light stops against cover and cannot reappear on the far side",()=>{
  let wall=100;
  const terrain={clip(p,dir,n){return dir.z>0 ? Math.min(n,Math.max(0,(wall-p.z)/dir.z)) : n;}};
  const w=duel("polearm_z",75,terrain),[,b]=w.f;
  w.tick([{press:["special_shot"]}]);
  while(!w.weapons.some(s=>s.type==="beamTail"))w.tick();
  wall=40;
  let sawWall=false;
  for(let i=0;i<90;i++){
    w.tick();
    for(const ray of w.weapons.filter(s=>s.type==="beamTail")){
      const tip=ray.pos.z+ray.dir.z*ray.length;
      assert.ok(tip<=wall+1e-7);
      sawWall ||= Math.abs(tip-wall)<1e-6;
    }
  }
  assert.ok(sawWall);
  assert.equal(b.hp,b.def.hp_max);
});

test("at 25 m charged landing recovery still loses to full spectrum while a light landing can Step",()=>{
  for(const overheated of [false,true]) {
    const w=duel("melody",25),[,b]=w.f;
    let hit,step;
    for(let f=1;f<=75;f++) {
      if(f===16){
        b.pos.y=.01;b.vel.y=-1;b.ground=false;
        b.boost=overheated ? 0 : b.def.boost_max;b.hot=overheated;
      }
      w.tick([f===1 ? {press:["special_shot"]} : {},f>16 ? {x:-1,press:["step"]} : {}]);
      if(w.events.some(e=>e.type==="hit" && e.a===b))hit??=f;
      if(w.events.some(e=>e.type==="step" && e.a===b))step??=f;
    }
    if(overheated){assert.equal(hit,44);assert.ok(!step || step>hit);}
    else {assert.ok(step<44);assert.equal(hit,undefined);}
  }
});
