import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Match, prepare, v } from "../web/combat.js";
import { earMix, fighterLine, fighterLineCandidates, moonEffect } from "../web/fighter-audio.js";
import { wardBeamDistance, wardBolt } from "../web/court-magic.js";
import { Euler, Group, PerspectiveCamera, Quaternion } from "three";
import { ArenaTerrain } from "../web/arena-terrain.js";

import { Cpu } from "../web/ai.js";
import { createActionCamera, sampleActionCamera } from "../web/action-camera.js";
import { poseFighter } from "../web/choreography.js";
import { FighterMotion } from "../web/fighter-motion.js";
import { moonArray, poseMoonArray } from "../web/moon-blades.js";
import { placeWeapon, weaponArt } from "../web/weapon-art.js";
import { disposeTransient } from "../web/view.js";
import { loadRig } from "../scripts/character-rsi-rig.mjs";

const read = path => JSON.parse(readFileSync(new URL(path,import.meta.url)));
const data=prepare(read("../assets/game-data.json"));
function scene(range,height=0) {
  return new Match(data,["yura","rin"],{P1Spawn:[0,height,0],EnemySpawn:[range,height,0],radius:85});
}
test("one press crosses and returns in the air and on the ground, paying only for the opener",()=>{
  for (const height of [0,22]) {
    const w=scene(6,height), [a,b]=w.f, sides=[], down=[];
    for(let t=0;t<150;t++) {
      w.tick([t===0 ? {press:["special_melee"]} : {}]);
      for(const e of w.events) if(e.type==="hit") down.push([e.move.down_value,e.kind]);
      if (a.move && a.frame===1) sides.push(Math.sign(a.pos.x-b.pos.x));
    }
    assert.deepEqual(sides,[-1,1,-1]);
    assert.deepEqual(down.map(h=>h[0]),[15,20,65]);
    assert.equal(down[2][1],"knockdown");
    assert.equal(a.ammo.special_melee.n,0);
  }
  const w=scene(42),[a,b]=w.f;
  for(let t=0;t<90;t++){w.tick([t===0 ? {press:["special_melee"]}:{}]);assert.notEqual(a.move?.variant,"moonReturn");}
  assert.equal(b.hp,b.def.hp_max);
  assert.ok(a.pos.x<14);
});

test("the shield absorbs a forward bolt on active frames, leaving melee, rear shots and startup vulnerable",()=>{
  for (const [frame,delivery,sign,blocked] of [[9,"beam",-1,true],[39,"shot",-1,true],
    [8,"shot",-1,false],[40,"shot",-1,false],[15,"shot",1,false],[15,"contact",-1,false],[15,"wave",-1,false]]) {
    const w=scene(5),[a,b]=w.f;
    a.begin("sub_shot"); a.frame=frame;
    const ok=w.hit(b,a,b.kit.main_shot,delivery,v(sign,0,0));
    assert.equal(ok,!blocked);
    assert.equal(a.hp===a.def.hp_max,blocked);
  }
  const w=scene(5),[a,b]=w.f;
  a.begin("sub_shot"); a.frame=11;
  const shot={a:b,b:a,m:b.kit.main_shot,pos:v(2,1,0),dir:v(-1,0,0),radius:.2};
  assert.ok(wardBolt(w,shot,shot.pos.clone(),2));
  assert.ok(shot.absorbed);
  assert.equal(shot.a,b);
  assert.ok(w.events.some(e=>e.type==="wardImpact"));

  const rush=scene(2), [attacker,target]=rush.f;
  for (let t=1;t<=16;t++) {
    rush.tick([t===1 ? {press:["sub_shot"]} : {}]);
    assert.equal(attacker.pos.x,0);
    assert.equal(target.hp,target.def.hp_max);
  }
  rush.tick();
  assert.ok(attacker.pos.x>0);
  assert.equal(target.hp,target.def.hp_max-attacker.move.damage);
});

test("U banks to the chosen side, changes height and intercepts a strafing opponent from 24 metres",()=>{
  for (const side of [-1,1]) {
    const w=scene(24), [a,b]=w.f, corners=[], hits=[];
    for (let tick=0;tick<135;tick++) {
      const input=tick===0 ? {press:["special_melee"],specialMeleeAxis:{x:0,z:side}} : {};
      w.tick([input,{z:side}]);
      for (const e of w.events) {
        if (e.type==="moonTurn") {
          assert.equal(b.hp,b.def.hp_max);
          corners.push(e.pos);
        }
        if (e.type==="hit") hits.push(e.move.variant);
      }
    }
    assert.equal(corners.length,3);
    const [evade,bank,approach]=corners;
    assert.ok(evade.z*side>3 && evade.z*side<3.6);
    assert.ok(bank.z*side<-.8 && approach.z*side>1);
    for (const [from,to] of [[evade,bank],[bank,approach]])
      assert.ok(to.x-from.x>Math.abs(to.z-from.z),"each bank gains more ground than it sweeps sideways");
    assert.ok(evade.y>bank.y && approach.y>bank.y);
    assert.ok(Math.max(evade.y,approach.y)-bank.y<1.1);
    assert.ok(Math.abs(b.pos.z)>2);
    assert.deepEqual(hits,["moonPass","moonReturn","moonFinish"]);
    assert.equal(a.ammo.special_melee.n,0);
  }
});

test("the flight physically dodges an incoming shot and its committed thrust can be sidestepped",()=>{
  const stage={P1Spawn:[0,0,0],EnemySpawn:[24,0,0],radius:85};
  for (const dodge of [false,true]) {
    const w=new Match(data,["yura","melody"],stage),[a,b]=w.f;
    for (let t=0;t<135;t++) w.tick([t===10 && dodge ? {press:["special_melee"]} : {},{releaseShot:t===0}]);
    assert.equal(a.hp===a.def.hp_max,dodge);
    assert.equal(b.hp<b.def.hp_max,dodge);
  }
  const w=scene(24), [a,b]=w.f;
  for(let tick=0;tick<110;tick++) {
    const evade=tick===22 || tick===26 ? {z:1,directionTaps:[{id:"right",x:0,z:1}]} : {};
    w.tick([tick===0 ? {press:["special_melee"]} : {},evade]);
    assert.notEqual(a.move?.variant,"moonReturn");
  }
  assert.ok(b.trackEpoch>0 && b.hp===b.def.hp_max);
});

test("a late U banks off the firing line in either seat, including its short route",()=>{
  for (const gap of [6,12,24]) for (const slot of [0,1]) for (const side of [-1,1]) {
    function play(pressAt) {
      const w=new Match(data,slot?["melody","yura"]:["yura","melody"],
        {P1Spawn:[0,0,0],EnemySpawn:[gap,0,0],radius:85});
      const a=w.f[slot], b=w.f[1-slot],start=a.pos.clone();
      let hit, bank, angle;
      for (let t=1;t<=135;t++) {
        const fly=t===pressAt ? {press:["special_melee"],specialMeleeAxis:{x:0,z:side}} : {};
        const shot={releaseShot:t===1};
        w.tick(slot?[shot,fly]:[fly,shot]);
        if (bank===undefined && Math.abs(a.pos.z-start.z)>.1) {
          bank=t; angle=Math.atan2(side*(a.pos.z-start.z),Math.abs(a.pos.x-start.x))*180/Math.PI;
        }
        if (w.events.some(e=>e.type==="hit" && e.attacker===b)) hit??=t;
      }
      return {hit,bank,angle};
    }
    const baseline=play(0);
    assert.ok(baseline.hit);
    const pressAt=baseline.hit-4, evaded=play(pressAt);
    assert.equal(evaded.hit,undefined);
    assert.equal(evaded.bank,pressAt+2);
    assert.ok(evaded.angle>65);
  }
});

test("a tall wall stops the flight and a missed thrust spends its charge",()=>{
  const w=scene(24), [a,b]=w.f;
  w.terrain=new ArenaTerrain().setStage({cover:[[12,0,2,36,16]],crossings:[]});
  for(let t=0;t<100;t++) {
    w.tick([t===0 ? {press:["special_melee"]} : {}]);
    assert.ok(a.pos.x<11);
  }
  assert.equal(b.hp,b.def.hp_max);
  assert.equal(a.ammo.special_melee.n,0);
});

test("Moonstep cuts incoming guidance on input and travels left, right, up or down",()=>{
  for (const [x,z,height] of [[0,1,0],[0,-1,0],[1,0,0],[-1,0,20]]) {
    const w=scene(16,height),[a,b]=w.f;
    w.tick([{}, {releaseShot:true}]);
    until(w,()=>w.weapons.some(s=>s.a===b && s.locked));
    const incoming=w.weapons.find(s=>s.a===b && s.locked);
    const start=a.pos.clone(), epoch=a.trackEpoch;
    w.tick([{x,z,press:["special_shot"]}]);
    assert.equal(a.trackEpoch,epoch+1);
    assert.equal(incoming.locked,false);
    until(w,()=>a.frame===a.move.startup_ticks+a.move.active_ticks-1);
    assert.equal(a.trackEpoch,epoch+1);
    assert.equal(a.ammo.special_shot.n,1);
    if (z) assert.ok(Math.abs(a.pos.z-start.z-z*14)<.001);
    if (x>0) assert.ok(a.pos.y>start.y+8.5 && a.pos.x===start.x);
    if (x<0) assert.ok(a.ground && a.pos.y===0 && a.pos.x<start.x-6.9);
  }
});

test("the forced descent lands on a raised deck without bouncing or bursting on landing",()=>{
  const w=scene(20,12),[a]=w.f;
  w.terrain=new ArenaTerrain().setStage({cover:[[-3,0,15,8,4]]});
  w.tick([{x:-1,press:["special_shot"]}]);
  let lands=0,waves=0;
  for(let i=0;i<40;i++) {
    w.tick();
    lands+=w.events.filter(e=>e.type==="land" && e.a===a).length;
    waves+=w.events.filter(e=>e.type==="wave" && e.a===a).length;
    assert.ok(a.pos.y>=4);
    if (lands) assert.equal(a.pos.y,4);
  }
  assert.deepEqual([lands,waves],[1,1]);
});
test("Moonstep bursts once at the airborne input position and a wall shields a pursuer",()=>{
  for (const [gap,wall,hit] of [[2,false,true],[3.1,false,false],[2,true,false]]) {
    const w=scene(gap,6),[a,b]=w.f;
    if (wall) w.terrain=new ArenaTerrain().setStage({cover:[[1,0,.25,4,12]]});
    a.vel.set(0,6,8);
    const origin=a.pos.clone();
    let waves=0;
    for(let i=0;i<40;i++) {
      w.tick([i===0 ? {z:1,press:["special_shot"]} : {}]);
      for(const e of w.events) if(e.type==="wave"){
        waves++;
        assert.ok(e.pos.equals(origin) && !a.pos.equals(origin));
        assert.equal(e.radius,3);
        if(hit) assert.ok(b.stun>0);
      }
    }
    assert.equal(waves,1);
    assert.equal(b.def.hp_max-b.hp,hit?45:0);
  }
});

test("the vault gains height and can cancel from its apex into a descending confirmed pass",()=>{
  const w=scene(10),[a,b]=w.f;
  w.tick([{press:["special_shot"]}]);
  while(a.frame<15) w.tick();
  assert.ok(a.pos.y>2.5);
  w.tick([{press:["special_melee"]}]);
  assert.equal(a.move.variant,"moonPass");
  for(let t=0;t<135;t++) w.tick();
  assert.equal(a.hitCount,3);
  assert.ok(b.hp<b.def.hp_max);
});

test("all Yura attack, reaction and sortie voice cues are mastered and share the listeners' distance law",()=>{
  const index=read("../assets/audio/yura.json"), lines=read("../scripts/audio/yura-lines.json").lines;
  const w=scene(5),[a]=w.f;
  const moves=Object.values(a.kit).concat(Object.values(a.kit.melee.branches),
    a.kit.special_melee.nextStage,a.kit.special_melee.nextStage.nextStage);
  const cues=new Set();
  for(const move of moves) {
    const event={type:"active",a,move};
    cues.add(fighterLine({...event,type:"moveRelease"}));
    const effect=moonEffect(event) || moonEffect({...event,type:"fire"});
    assert.ok(index[effect],move.move_id);
  }
  for(const type of ["sortie","awaken","ultimate","wardImpact","respawn","ko","hit"])
    cues.add(fighterLine({type,a}));
  cues.add(fighterLine({type:"hit",a,kind:"knockdown"}));
  for (const type of ["select","victory","defeat","lowCost","awakenReady","killConfirm","allyDown"])
    cues.add(fighterLine({type,a}));
  for (const event of [{type:"moveRelease",move:a.kit.main_shot},{type:"moveRelease",move:a.kit.melee},
    {type:"hit"},{type:"hit",kind:"knockdown"}])
    for (const name of fighterLineCandidates({...event,a})) cues.add(name);
  assert.equal(cues.size,34);
  assert.deepEqual([...cues].sort(),Object.keys(lines).sort());
  assert.deepEqual(Object.keys(index).filter(k=>!k.startsWith("vo_")).sort(),
    ["claw_throw","pass","scissors","shield_hit","shield_open","twin_throw","vault"]);
  const wav=readFileSync(new URL("../assets/audio/yura.wav",import.meta.url));
  const rate=wav.readUInt32LE(24), samples=wav.subarray(wav.indexOf("data",36)+8);
  const onsets=[];
  for(const [cue,[offset,duration]] of Object.entries(index)) {
    assert.ok(duration>.12 && (offset+duration)*rate<=samples.length/2);
    const start=Math.round(offset*rate),end=start+Math.round(duration*rate);
    let peak=0, first;
    for(let i=start;i<end;i++) {
      const value=Math.abs(samples.readInt16LE(i*2));
      peak=Math.max(peak,value);
      if (first === undefined && value>=.015*32768) first=i;
    }
    assert.ok(peak>6000 && peak<.999*32768,cue);
    onsets.push(1000*(first-start)/rate);
  }
  onsets.sort((a,b)=>a-b);
  assert.ok(onsets[onsets.length>>1]<=4);
  const left=new PerspectiveCamera(),right=new PerspectiveCamera();
  right.position.set(80,0,0);right.updateMatrixWorld();
  assert.ok(earMix(v(9,0,0),[left]).level>earMix(v(40,0,0),[left]).level);
  assert.equal(earMix(v(78,0,0),[left,right]).level,1);
  assert.ok(earMix(v(78,0,0),[left,right]).pan<0);
});

const press=key=>key==="main_shot" ? {releaseShot:true} : {press:[key]};
const backWard={press:["sub_shot"],subAxis:{x:-1,z:0}};
function until(w,condition) {
  for(let i=0;i<240 && !condition();i++) w.tick();
  assert.ok(condition(),"condition missing on tick "+w.frame);
}

test("Lunar Ward Pulse shares the magazine and voice, recoils along a 3.2 m arc and pulses once at 3.4 m",()=>{
  const kit=data.roster.yura.moves, pulse=kit.sub_shot.branch;
  assert.equal(Object.keys(kit).length,8);
  assert.equal(Object.values(data.roster).reduce((n,d)=>n+Object.keys(d.moves).length+Object.keys(d.mecha).length,0),128);
  assert.equal(pulse.name,"月环瞬护");
  assert.deepEqual([pulse.input,pulse.move_id,pulse.variant,pulse.shield_radius_m],["back","sub_shot","crescentGuard",1.35]);
  assert.deepEqual([pulse.startup_ticks,pulse.active_ticks,pulse.recovery_ticks],[4,14,21]);
  assert.equal(Object.keys(read("../scripts/audio/yura-lines.json").lines).length,34);
  assert.equal(moonEffect({type:"active",move:pulse}),"shield_open");
  assert.equal(fighterLine({type:"moveRelease",move:pulse,a:scene(9).f[0]}),"sub_shot");
  for(const [range,cover,hit] of [[3.39,false,true],[3.41,false,false],[2.8,true,false]]) {
    const w=scene(range),[a,b]=w.f;
    if(cover) w.terrain=new ArenaTerrain().setStage({cover:[[1.4,0,.3,2,4]],crossings:[]});
    w.tick([backWard]);
    assert.equal(a.move,pulse);
    let waves=0, hits=0, arc=0;
    while(a.move) {
      w.tick();
      for(const e of w.events) {
        if(e.type==="wave") {waves++; assert.equal(e.radius,3.4);}
        if(e.type==="hit") {
          hits++; assert.equal(e.delivery,"wave"); assert.ok(b.stun>=24 && b.pos.x>range+.8);
        }
      }
      arc=Math.max(arc,Math.abs(a.pos.z));
      if(a.move && a.frame<pulse.startup_ticks+pulse.active_ticks) assert.ok(a.face.x>.98);
    }
    assert.deepEqual([waves,hits,a.ammo.sub_shot.n],[1,Number(hit),0]);
    assert.ok(arc>.5 && Math.abs(a.pos.x+3.2)<.001 && Math.abs(a.pos.z)<.001);
  }
});

test("the retreat ward marks its origin and gives the opponent twelve frames to leave or block",()=>{
  for(const response of ["wait","step","shield","interrupt"]) {
    const w=scene(2), [a,b]=w.f, origin=a.pos.clone();
    w.tick([backWard]);
    until(w,()=>w.weapons.some(s=>s.type==="wardCharge"));
    const warning=w.weapons.find(s=>s.type==="wardCharge"), visual=weaponArt(warning);
    assert.equal(w.frame,4);
    assert.ok(warning.pos.equals(origin));
    placeWeapon(visual,warning);
    assert.equal(visual.scale.x,warning.m.shockwave_radius_m);
    const initialOpacity=visual.children[0].material.opacity;
    until(w,()=>w.frame===11);
    placeWeapon(visual,warning);
    assert.ok(visual.children[0].material.opacity>initialOpacity);
    assert.ok(a.pos.distanceTo(origin)>0 && warning.pos.equals(origin));
    disposeTransient(visual);
    if(response==="interrupt") assert.ok(w.hit(b,a,b.kit.melee,"contact"));
    w.tick([{},response==="step"?{x:1,press:["step"]}:response==="shield"?{press:["shield"]}:{}]);
    until(w,()=>w.frame===15);
    assert.equal(b.hp,b.def.hp_max);
    w.tick();
    assert.ok(!w.weapons.some(s=>s.type==="wardCharge"));
    assert.equal(w.events.some(e=>e.type==="wave"),response!=="interrupt");
    assert.equal(w.events.some(e=>e.type==="shieldBlock"),response==="shield");
    assert.equal(b.hp<b.def.hp_max,response==="wait");
  }
});

test("the retreat ward absorbs only frontal bolts and beams during its active interval",()=>{
  for(const [frame,front,delivery,blocked] of [[3,true,"shot",false],[4,true,"shot",true],
      [17,true,"beam",true],[18,true,"beam",false],[9,false,"shot",false],[9,true,"contact",false]]) {
    const w=scene(6),[a,b]=w.f;
    w.tick([backWard]); a.frame=frame;
    const dir=v(front?-1:1,0,0);
    assert.equal(w.hit(b,a,b.kit.main_shot,delivery,dir),!blocked);
    assert.equal(a.hp===a.def.hp_max,blocked);
  }
  const w=scene(8),[a,b]=w.f;
  w.tick([backWard]); until(w,()=>a.moveSpent);
  const pos=a.pos.clone().add(v(4,1,1.25)), shot={a:b,b:a,m:b.kit.main_shot,pos,dir:v(-1,0,0),radius:.02};
  assert.ok(wardBeamDistance(w,shot,6,.02)>0);
  assert.ok(wardBolt(w,shot,pos.clone(),6) && shot.absorbed);
  assert.equal(shot.a,b);
  assert.equal(a.wardLocalAt,a.time);
  assert.ok(Math.abs(a.wardRipple[0])>.85);
  shot.pos.copy(a.pos).add(v(4,1,1.5));
  assert.equal(wardBeamDistance(w,shot,6,.02),null);
});

test("each lunar cancel route accepts player input in its paced window",()=>{
  for(const [source,routes] of [
    ["main_shot",["sub_shot","special_shot","special_melee"]],
    ["charge_shot",["special_melee","sub_shot"]],
    ["special_shot",["special_melee","main_shot","sub_shot"]],
    ["ward",["special_shot","special_melee","main_shot"]],
  ]) for(const route of routes) {
    const w=scene(18),[a]=w.f;
    if(source==="ward") w.tick([backWard]);
    else if(source==="charge_shot") {
      for(let t=0;t<60;t++) w.tick([{held:{main_shot:true}}]);
      w.tick();
    } else w.tick([press(source)]);
    const move=a.move;
    until(w,()=>a.frame===move.cancel_window_start);
    w.tick([press(route)]);
    assert.equal(a.canceledMove,move,source+" -> "+route);
    assert.equal(a.move,a.kit[route]);
  }
});

test("Expert Yura converts her vault into a pass and inputs the retreat ward against a rush",()=>{
  const w=scene(10),[a]=w.f, expert=new Cpu(3,()=>.8);
  for(let t=0;t<80 && a.move!==a.kit.special_melee;t++) w.tick([expert.sample(w,a),{}]);
  assert.equal(a.canceledMove,a.kit.special_shot);
  assert.equal(a.move,a.kit.special_melee);
  const rush=scene(3),[pilot,enemy]=rush.f;
  assert.ok(enemy.begin("melee"));
  rush.tick([new Cpu(3,()=>.8).sample(rush,pilot),{}]);
  assert.equal(pilot.move,pilot.kit.sub_shot.branch);
});

test("all Yura joints keep their lengths, hold contact and spot the lock through the audit and windups",async()=>{
  const root=fileURLToPath(new URL("../",import.meta.url)), dir=mkdtempSync(join(root,".yura-audit-"));
  try {
    const out=join(dir,"audit.json");
    execFileSync(process.execPath,[join(root,"scripts/audit-character-rsi.mjs"),"--fighter","yura","--out",out]);
    const {skeleton,motion,kit}=JSON.parse(readFileSync(out)).forms.yura;
    assert.equal(skeleton.jointCount,16); assert.deepEqual(skeleton.undrivenJoints,[]);
    assert.ok(kit.accents.reachableCount>=11 && kit.accents.reachable.includes("wardPulse"));
    // A pass can carry the target directly behind or under the shoulders.
    // Keep those frames in the full audit, and require precise aim in front.
    assert.ok(motion.headGazeErrorDeg.samples>0 && motion.headGazeErrorDeg.median<=5);
    assert.ok(motion.frontalGazeErrorDeg.samples>300 && motion.frontalGazeErrorDeg.p95<=5);
    assert.ok(motion.maxBoneError<=.001 && motion.holdComparisons>0 && motion.maxHoldDrift<=.0001);
  } finally {rmSync(dir,{recursive:true,force:true});}
  const cur=await loadRig("yura"), {head,gazeAxis}=cur.rig, errors=[];
  const kit=data.roster.yura.moves;
  for(const m of [...Object.values(kit),kit.sub_shot.branch,...Object.values(kit.melee.branches)]) {
    const w=scene(9),[a,b]=w.f; b.pos.set(3,2,8);
    assert.ok(a.begin(m.move_id,m));
    for(let i=0;i<m.startup_ticks;i++) {
      poseFighter(cur,a);
      const gaze=gazeAxis.clone().applyQuaternion(head.getWorldQuaternion(new Quaternion()));
      const target=b.pos.clone().add(v(0,1,0)).sub(head.getWorldPosition(v()));
      errors.push(gaze.angleTo(target)*180/Math.PI);
      w.tick();
    }
  }
  assert.ok(errors.sort((a,b)=>a-b)[Math.ceil(errors.length*.95)-1]<=5);
});

test("Yura keeps her head upright on the shoulders through confirmed chains and airborne cross-ups", async()=>{
  const cur=await loadRig("yura");
  const relative=new Quaternion(), previousHead=new Quaternion(), bindInverse=cur.rig.headBind.clone().invert();
  const up=v(0,1,0), shoulderUp=v();
  const angles=new Euler(0,0,0,"YXZ");
  const routes=[
    ["neutral",{},2,3], ["front",{x:1},5,5], ["left",{z:-1},5,5], ["right",{z:1},5,5], ["back",{x:-1},2,4],
    ["U left",{specialMeleeAxis:{x:0,z:-1}},6,3], ["U right",{specialMeleeAxis:{x:0,z:1}},22,3],
  ];
  for (const height of [0,12]) for (const [name,axis,range,stages] of routes) {
    const w=scene(range,height), [a]=w.f, motion=new FighterMotion(a);
    const pass=!!axis.specialMeleeAxis, started=new Set(), queued=new Set();
    let heldFrames=0;
    for(let tick=0;tick<300;tick++) {
      motion.capture(a);
      let input={};
      if(!tick) input={...axis,press:[pass ? "special_melee" : "melee"]};
      else if(!pass && a.stop && !queued.has(a.move) && started.size<stages) {
        input={press:["melee"]}; queued.add(a.move);
      }
      w.tick([input]);
      if(!a.move) break;
      started.add(a.move);
      for (const alpha of [.5,1]) {
        const pose=motion.sample(a,alpha,false);
        cur.root.position.copy(pose.pos);
        poseFighter(cur,pose);
        angles.setFromQuaternion(relative.copy(bindInverse).multiply(cur.rig.head.quaternion));
        const where=name+" at "+height+" m, tick "+tick+", alpha "+alpha;
        assert.ok(Math.abs(angles.z)<.18, where+" head roll "+angles.z);
        assert.ok(Math.abs(angles.x)<.68, where+" head pitch "+angles.x);
        const chestTilt=shoulderUp.copy(up).applyQuaternion(cur.rig.chest.quaternion).angleTo(up);
        assert.ok(chestTilt < (pass ? .90 : 1.15), where+" chest tilt "+chestTilt);
        if(cur.poseHeld) {
          assert.ok(previousHead.angleTo(cur.rig.head.quaternion)<1e-6, where+" drift during hitstop");
          heldFrames++;
        }
        previousHead.copy(cur.rig.head.quaternion);
      }
    }
    assert.equal(started.size,stages,name);
    assert.ok(heldFrames>0,name);
  }
});

test("each mirror owns its crystal phase and ward impact while lunar bolts share baked meshes",()=>{
  const cur={root:new Group()}, other={root:new Group()};
  cur.moons=moonArray(cur.root); other.moons=moonArray(other.root);
  const [a]=scene(9).f, [b]=scene(9).f;
  a.charge=60; poseMoonArray(cur,a); poseMoonArray(other,b);
  const crystal=cur.moons.blades[0].material, veil=cur.moons.veil;
  assert.equal(cur.moons.blades.length,4);
  assert.ok(crystal.isShaderMaterial && cur.moons.blades.every(x=>x.material===crystal));
  assert.ok(crystal.uniforms.phase.value>other.moons.blades[0].material.uniforms.phase.value);
  assert.ok(veil.material.isShaderMaterial && veil.material.transparent && !veil.material.depthWrite);
  a.begin("sub_shot",a.kit.sub_shot.branch); a.frame=a.move.startup_ticks;
  a.time=20; a.wardLocalAt=18; a.wardRipple=[.27,.34]; poseMoonArray(cur,a);
  assert.ok(veil.visible && !other.moons.veil.visible);
  assert.equal(veil.material.uniforms.impactAge.value,2);
  assert.deepEqual(veil.material.uniforms.impactPoint.value.toArray(),a.wardRipple);
  for(const key of ["main_shot","charge_shot"]) {
    const shot={type:"bolt",a,b,m:a.kit[key],pos:v(),index:0};
    const first=weaponArt(shot),second=weaponArt(shot);
    assert.equal(first.children[0].geometry,second.children[0].geometry);
    assert.deepEqual(new Set(first.children[0].geometry.attributes.finish.array),new Set([4,5]));
    assert.ok(first.children[1].material.uniforms.speed);
    const dust=first.userData.particles.material;
    assert.deepEqual(new Set([dust.uniforms.family.value,dust.uniforms.secondaryFamily.value]),new Set([5,6]));
    assert.notEqual(dust,second.userData.particles.material);
    let freed=0; dust.addEventListener("dispose",()=>freed++); disposeTransient(first); disposeTransient(second); assert.equal(freed,1);
  }
  let freed=0; for(const m of [crystal,veil.material]) m.addEventListener("dispose",()=>freed++);
  disposeTransient(cur.root); disposeTransient(other.root); assert.equal(freed,2);
});

test("Yura's mirror cameras distinguish a miss, her three confirmed stages, finishers, ward absorption and self Awakening",()=>{
  function mirror(gap) {
    const w=new Match(data,["yura","yura"],{radius:80,P1Spawn:[0,0,0],EnemySpawn:[gap,0,0]});
    const view={actionCameraEnabled:true,reducedMotion:{matches:false},models:[{},{}],clip:(_p,_d,n)=>n};
    const seats=w.f.map(a=>({slot:a.slot,actionCam:createActionCamera(),look:v(),camera:new PerspectiveCamera(46,1.6,.12,650)}));
    for(const seat of seats) seat.camera.position.set(0,2,-6);
    const modes=()=>w.f.map((a,i)=>{
      sampleActionCamera(seats[i],a,a.opponent,1/60,w.frame,true,w.f,view);
      return seats[i].actionCam.mode;
    });
    return {w,seats,modes,view};
  }
  for(const gap of [24,44]) {
    const {w,modes,view}=mirror(gap),[a,b]=w.f, hits=[];
    w.tick([press("special_melee")]);
    while(a.move) {
      const hit=w.events.find(e=>e.type==="hit" && e.attacker===a);
      if(hit) {hits.push(hit.move.variant); view.models[1].impact={...hit,attackerSlot:a.slot};}
      const [own,opposing]=modes();
      if(hit) assert.equal(own,"rushOrbit");
      if(!a.struckAt.size) assert.equal(own,null);
      assert.equal(opposing,null);
      w.tick();
    }
    assert.deepEqual(hits,gap===24?["moonPass","moonReturn","moonFinish"]:[]);
    assert.equal(b.hp===b.def.hp_max,gap===44);
  }
  for(const directional of [false,true]) {
    const {w,modes}=mirror(2),[a,b]=w.f;
    const m=directional?a.kit.melee.branches.finish:a.kit.melee_3;
    assert.ok(a.begin(m.move_id,m)); assert.deepEqual(modes(),[null,null]);
    until(w,()=>a.struckAt.has(b.slot)); assert.deepEqual(modes(),["clashCloseup",null]);
  }
  for(const input of [press("sub_shot"),backWard]) {
    const {w,modes}=mirror(10),[a,b]=w.f;
    w.tick([input]); until(w,()=>a.moveSpent);
    assert.deepEqual(modes(),[null,null]);
    const shot={a:b,b:a,m:b.kit.main_shot,pos:a.pos.clone().add(v(3,1,0)),dir:v(-1,0,0),radius:.1};
    assert.ok(wardBolt(w,shot,shot.pos.clone(),4)); assert.deepEqual(modes(),["parrySnap",null]);
  }
  const {w,seats,modes}=mirror(3),[victim,attacker]=w.f;
  attacker.awaken(); assert.ok(attacker.begin("ultimate"));
  for(const beat of [1,2]) {
    if(beat===2) until(w,()=>attacker.move===attacker.ultimate.nextStage);
    assert.deepEqual(modes(),[null,"finisherCutin"]);
    assert.equal(seats[1].actionCam.beat,beat); assert.equal(seats[1].actionCam.actorSlot,attacker.slot);
  }
  assert.equal(victim.slot,0);
});

test("WebGL2 and forced WebGL1 draw the moon dance and release three mirror passes at constant GPU counts",()=>{
  const report=read("../media/character-rsi-w14-gpu.json");
  for(const [i,runs] of [report.showcases,report.webgl1Showcases].entries()) {
    const r=runs.find(row=>row.form==="yura");
    assert.match(r.version,i?/^WebGL 1/:/^WebGL 2/);
    for(const k of ["webglErrors","shaderErrors","failedPrograms","consoleErrors","pageErrors"]) assert.equal(r[k],0,k);
    assert.equal(r.yuraResources.length,3);
    for(const reading of r.yuraResources) {
      assert.ok(reading.geometries>0 && reading.textures>0 && reading.programs>0);
      assert.deepEqual(reading,r.yuraResources[0]);
    }
    const live=r.tiles.filter(t=>t.mode);
    assert.ok(live.every(t=>t.cameraOwner===0 && t.frustum.vertices>0 && t.frustum.outside===0));
    assert.deepEqual(live.filter(t=>t.mode==="rushOrbit" && t.confirmed).map(t=>t.move),["moonPass","moonReturn","moonFinish"]);
    assert.ok(live.some(t=>t.mode==="parrySnap" && t.wardAge>=0 && t.wardAge<13));
    assert.deepEqual(live.filter(t=>t.mode==="finisherCutin").map(t=>t.beat),[1,2]);
    assert.deepEqual(r.tiles.filter(t=>t.phantom).map(t=>t.corner),[1,2,3]);
    assert.deepEqual(r.tiles.filter(t=>t.projectile).map(t=>t.projectile),["lunar_claw","lunar_pair"]);
    assert.ok(r.tiles.some(t=>t.branch==="月环瞬护" && t.retreat<0));
  }
});
