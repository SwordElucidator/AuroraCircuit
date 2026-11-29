import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Group, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { Match, prepare } from "../web/combat.js";
import { Cpu } from "../web/ai.js";
import { ArenaTerrain } from "../web/arena-terrain.js";
import { skinFrustum } from "../scripts/capture-action-camera.js";
import { loadRig } from "../scripts/character-rsi-rig.mjs";
import { poseFighter } from "../web/choreography.js";
import { chloeArmament, chloeParts, placeChloeArmament } from "../web/chloe-art.js";
import { cleaverImpact, placeCleaverImpact } from "../web/chloe-fx.js";
import { cleaverGlow } from "../web/chloe.js";
import { fighterPalette, fighterTint } from "../web/fighter-material.js";
import { weaponArt } from "../web/weapon-art.js";
import { crystalGlow, holoTech, plasma } from "../web/projectile-surface.js";
import { particleFamilies } from "../web/shot-particles.js";
import { disposeTransient } from "../web/view.js";
import { applyActionCamera, createActionCamera, sampleActionCamera } from "../web/action-camera.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const kit=data.roster.chloe.moves;
const vertical=kit.special_melee, sweep=vertical.branch;
const sidestep=kit.sub_shot.branch;
function duel(range=3,terrain={}) {
  return new Match(data,["chloe","dual_k"],{radius:100,P1Spawn:[0,0,0],EnemySpawn:[0,0,range]},terrain);
}
function until(w,condition) {
  for(let i=0;i<300 && !condition();i++) w.tick();
  assert.ok(condition(),"condition missing at tick "+w.frame);
}

test("Chloe retains eight base slots and both forms across the roster sum to 128",()=>{
  assert.equal(data.roster.chloe.cost,2500);
  assert.equal(data.roster.chloe.hp_max,1820);
  assert.equal(Object.keys(kit).length,8);
  assert.equal(Object.values(data.roster).reduce((n,d)=>n+Object.keys(d.moves).length+Object.keys(d.mecha).length,0),128);
  for(const mask of [0,1,4,8,63]) {
    for(const [z,move] of [[0,kit.sub_shot],[-1,sidestep]]) {
      const w=duel(),[a]=w.f;
      a.partsAway=mask;
      w.tick([{z,press:["sub_shot"]}]);
      assert.equal(a.move,move===sidestep && (mask&12) ? null : move);
      assert.equal(a.ammo.sub_shot.n,1);
    }
  }
});

test("Veil Sidestep commits to its buffered bearing, spends on release, and stops at cover",()=>{
  for(const blocked of [false,true]) {
    const terrain=new ArenaTerrain().setStage({cover:blocked ? [[0,-2.82,6,1,3]] : [],crossings:[]});
    const w=duel(12,terrain);
    const [a,b]=w.f;
    w.tick([{subAxis:{x:0,z:-1},press:["sub_shot"]}]);
    assert.equal(a.move,sidestep);
    until(w,()=>a.frame===sidestep.startup_ticks-1);
    const p=a.pos.clone(),epoch=a.trackEpoch;
    assert.equal(a.cloak,0); assert.equal(a.ammo.sub_shot.n,1);
    w.tick();
    assert.equal(a.cloak,48); assert.equal(a.trackEpoch,epoch+1);
    assert.equal(a.ammo.sub_shot.n,0);
    until(w,()=>a.frame===sidestep.startup_ticks+sidestep.active_ticks-1);
    assert.ok(Math.abs(a.pos.z-(blocked ? -2 : p.z-4.8))<1e-6);
    assert.equal(a.pos.x,p.x); assert.equal(b.hp,b.def.hp_max); assert.equal(b.dv,0);
    assert.ok(!a.available("sub_shot"));
    until(w,()=>w.events.some(e=>e.type==="veilExit")); assert.equal(a.cloak,0);
  }
  const w=duel(),[a,b]=w.f;
  w.tick([{z:-1,press:["sub_shot"]}]);
  assert.ok(w.hit(b,a,b.kit.melee,"contact",b.face));
  assert.equal(a.move,null); assert.equal(a.cloak,0); assert.equal(a.ammo.sub_shot.n,1);
});

test("both confirmed neutral cuts buffer Veil and Horizon completes its cleave before disengaging",()=>{
  for(const second of [false,true]) {
    const w=duel(),[a]=w.f;
    w.tick([{press:["melee"]}]); until(w,()=>a.confirmedMelee());
    if(second) {
      w.tick([{press:["melee"]}]); until(w,()=>a.move===kit.melee_2 && a.confirmedMelee());
    }
    const from=a.move;
    w.tick([{press:["sub_shot"],subAxis:{x:0,z:second ? -1 : 0}}]);
    until(w,()=>a.move===(second ? sidestep : kit.sub_shot));
    assert.equal(a.canceledMove,from);
  }
  const w=duel(18),[a]=w.f;
  w.tick([{x:1,press:["special_melee"]}]);
  until(w,()=>a.frame===sweep.cancel_window_start-3);
  assert.equal(w.weapons.some(s=>s.type==="horizon"),false);
  w.tick([{press:["sub_shot"]}]); until(w,()=>a.move===kit.sub_shot);
  assert.equal(a.canceledMove,sweep);
  assert.equal(a.canceledFrame,sweep.cancel_window_start);
});

test("Veil cancels into each offensive option and expires once at release or its duration limit",()=>{
  for(const z of [0,-1]) for(const next of ["melee","special_melee","special_shot","main_shot"]) {
    const w=duel(9),[a]=w.f;
    w.tick([{z,press:["sub_shot"]}]); const veil=a.move;
    until(w,()=>a.frame===veil.cancel_window_start);
    w.tick([next==="main_shot" ? {releaseShot:true} : {press:[next]}]);
    assert.equal(a.move,kit[next]); assert.equal(a.canceledMove,veil); assert.ok(a.cloak>0);
    const remaining=a.cloak;
    let exits=0;
    for(let tick=1;tick<=kit[next].startup_ticks+a.turnShotTicks+5 && !a.moveSpent;tick++) {
      w.tick();
      exits+=w.events.filter(e=>e.type==="veilExit").length;
      assert.equal(a.cloak,a.moveSpent ? 0 : Math.max(0,remaining-tick));
    }
    assert.ok(a.moveSpent); assert.equal(exits,1);
  }
});

test("a Step through the melee startup denies the hit-confirmed cloak route",()=>{
  const w=duel(4.5),[a,b]=w.f;
  w.tick([{press:["melee"]}]); until(w,()=>a.frame===5);
  w.tick([{}, {x:1,press:["step"]}]);
  until(w,()=>a.frame===kit.melee.cancel_window_start);
  w.tick([{press:["sub_shot"]}]);
  assert.equal(a.move,kit.melee); assert.equal(b.hp,b.def.hp_max);
  until(w,()=>!a.move);
  assert.equal(a.ammo.sub_shot.n,1); assert.equal(a.cloak,0);
});

test("Veil keeps the direction of a melee cancel tapped before its window",()=>{
  const w=duel(8),[a]=w.f;
  w.tick([{press:["sub_shot"]}]); until(w,()=>a.frame===10);
  w.tick([{z:1,press:["melee"]}]);
  until(w,()=>a.move!==kit.sub_shot);
  assert.equal(a.move?.meleeBranch,"front");
});

test("CPU Chloe retreats on a low-boost confirmed hit and deploys satellites from cloak at range",()=>{
  const cpu=new Cpu(4),w=duel(),[a]=w.f;
  w.tick([{press:["melee"]}]); until(w,()=>a.confirmedMelee()); a.boost=15;
  w.tick([cpu.sample(w,a)]); until(w,()=>a.move===sidestep);
  const ranged=duel(18),[pilot]=ranged.f;
  ranged.tick([{press:["sub_shot"]}]); until(ranged,()=>pilot.frame===pilot.move.cancel_window_start);
  ranged.tick([cpu.sample(ranged,pilot)]);
  assert.equal(pilot.move,kit.special_shot);
});

test("the live Chloe skeleton drives 16 joints with sharp locked gaze, exact holds and reachable accents",()=>{
  const dir=mkdtempSync(join(tmpdir(),"chloe-rsi-"));
  try {
    const out=join(dir,"audit.json");
    execFileSync(process.execPath,[fileURLToPath(new URL("../scripts/audit-character-rsi.mjs",import.meta.url)),
      "--fighter","chloe","--out",out]);
    const {kit,skeleton,motion}=JSON.parse(readFileSync(out)).forms.chloe;
    assert.equal(skeleton.jointCount,16); assert.deepEqual(skeleton.undrivenJoints,[]);
    assert.ok(kit.accents.reachableCount>=14);
    assert.ok(motion.headGazeErrorDeg.samples>0 && motion.headGazeErrorDeg.p95<1);
    assert.ok(motion.maxBoneError<=.001 && motion.holdComparisons>0 && motion.maxHoldDrift<=.0001);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test("Chloe spots an offset lock at rest, in boost, on launch, in cloak, and through the sword arc",async()=>{
  const cur=await loadRig("chloe");
  for(const slot of ["stance","boost","main_shot","sub_shot","melee","special_melee"]) {
    const w=duel(12),[a,b]=w.f;
    b.pos.set(9,1.5,12);
    if(slot==="boost") w.tick([{x:-1,press:["boost"]}]);
    else if(slot!=="stance") {
      assert.ok(a.begin(slot));
      until(w,()=>a.moveSpent);
    }
    for(let i=0;i<5;i++) {
      poseFighter(cur,a);
      const head=cur.rig.head;
      const gaze=cur.rig.gazeAxis.clone().applyQuaternion(head.getWorldQuaternion(new Quaternion()));
      const target=b.pos.clone().add(new Vector3(0,1,0)).sub(head.getWorldPosition(new Vector3()));
      assert.ok(gaze.angleTo(target)<15*Math.PI/180,slot);
      if(slot==="special_melee") {
        const hands=[1,5].map(j=>cur.rig.limbs[j].tip.getWorldPosition(new Vector3()));
        assert.ok(Math.abs(hands[0].distanceTo(hands[1])-.14)<.012,"two hands on the hilt");
      }
      w.tick();
    }
  }
});

test("flank and overhead shots have distinct cached solids, energy lips and two-tone spark wakes",()=>{
  const [a]=duel().f, shapes=new Set();
  for(const [variant,finish] of [["satellitePulse",plasma],["overheadPulse",crystalGlow]]) {
    const s={type:"bolt",a,index:0,pos:new Vector3(),m:{...kit.special_shot,variant,projectile_visual_style:"vulcan_round"}};
    const art=weaponArt(s),mirror=weaponArt(s),[body,lip,wake]=art.children;
    assert.ok(body.geometry.attributes.position.count>100 && body.material.isShaderMaterial);
    shapes.add(body.geometry);
    const finishes=new Set(body.geometry.attributes.finish.array);
    assert.ok(finishes.has(holoTech) && finishes.has(finish));
    assert.ok(lip.material.isShaderMaterial && lip.material.transparent && lip.material.uniforms.speed);
    assert.equal(body.geometry,mirror.children[0].geometry);
    assert.equal(lip.geometry,mirror.children[1].geometry);
    assert.equal(wake.material.uniforms.family.value,particleFamilies.sparks);
    assert.ok(!wake.material.uniforms.coreColor.value.equals(wake.material.uniforms.dye.value));
    assert.notEqual(wake.material,mirror.children[2].material);
    disposeTransient(art); disposeTransient(mirror);
  }
  assert.equal(shapes.size,2);
});

test("the cleaver layers share their clipped axis and each cast retires its own shader materials",()=>{
  const w=duel(18),[a]=w.f;
  w.tick([{x:1,press:["special_melee"]}]); until(w,()=>w.weapons.some(s=>s.type==="horizon"));
  const s=w.weapons.find(w=>w.type==="horizon"),cur={gear:[{group:new Group()}]};
  cur.gear[0].group.position.set(.25,1,.05);
  const art=chloeArmament(s,cur),mirror=chloeArmament(s,cur);
  let freed=0,geometries=0;
  for(const [i,layer] of art.children.entries()) {
    assert.ok(layer.material.isShaderMaterial && layer.geometry.userData.reusable);
    assert.equal(layer.geometry,mirror.children[i].geometry); assert.notEqual(layer.material,mirror.children[i].material);
    layer.geometry.addEventListener("dispose",()=>geometries++);
    for(const group of [art,mirror]) group.children[i].material.addEventListener("dispose",()=>freed++);
  }
  assert.equal(art.children.length,3);
  for(const length of [40,1.75,0]) {
    s.length=length; placeChloeArmament(art,s,cur);
    assert.equal(art.visible,length>0);
    if(length) {
      const endpoint=art.localToWorld(new Vector3(0,1,0));
      assert.ok(endpoint.distanceTo(s.pos.clone().addScaledVector(s.dir,length))<1e-7);
      assert.equal(art.userData.tick.value,a.frame);
    }
  }
  disposeTransient(art); disposeTransient(mirror);
  assert.equal(freed,6); assert.equal(geometries,0);
});

test("the returning limb seats its bind anchor on the live posed joint",async()=>{
  const cur=await loadRig("chloe"); cur.parts=chloeParts(cur.model);
  const w=duel(8),[a]=w.f;
  w.tick([{press:["special_shot"]}]); until(w,()=>a.partsAway===63);
  poseFighter(cur,a);
  for(const s of w.weapons.filter(s=>s.type==="limb")) {
    const obj=chloeArmament(s,cur), source=cur.parts[s.index];
    const side=s.index%2 ? "Left" : "Right";
    const joint=source.skeleton.bones.findIndex(b=>b.name===side+(s.index<2 ? "ForeArm" : s.index<4 ? "Leg" : "UpLeg"));
    const bone=source.skeleton.bones[joint];
    bone.getWorldPosition(s.pos); s.phase="return";
    const dock=bone.matrixWorld.clone().multiply(source.skeleton.boneInverses[joint]);
    placeChloeArmament(obj,s,cur); obj.updateMatrixWorld(true);
    const part=obj.children[0].children[0];
    assert.ok(part.matrixWorld.elements.every((n,i)=>Math.abs(n-dock.elements[i])<1e-6));
    let disposed=false; source.geometry.addEventListener("dispose",()=>disposed=true);
    disposeTransient(obj); assert.ok(!disposed);
  }
});

test("Horizon widens across the sweep, directional clashes and both finisher beats frame the torso",async()=>{
  const w=duel(24),[a,b]=w.f,cur=await loadRig("chloe");
  const seat={actionCam:createActionCamera(),camera:new PerspectiveCamera(46,1.6,.12,650),look:new Vector3(0,1,0)};
  seat.camera.position.set(0,2,-6);
  const view={models:[{},{}],actionCameraEnabled:true,reducedMotion:{matches:false},clip:(_p,_d,n)=>n};
  function lens(m,frame,mode,beat=0) {
    a.startMove(m,a.axis,b); a.frame=frame; poseFighter(cur,a);
    if(mode==="clashCloseup") a.struckAt.set(b.slot,frame);
    assert.equal(sampleActionCamera(seat,a,b,1/60,w.frame,true,w.f,view),!!mode);
    if (!mode) { assert.equal(seat.actionCam.weight,0); return; }
    const c=seat.actionCam;
    assert.equal(c.mode,mode); assert.equal(c.beat,beat);
    const camera=seat.camera.clone(); applyActionCamera(camera,c);
    const skin=skinFrustum(cur.model,camera);
    assert.ok(skin.vertices>0 && !skin.outside,mode+" outside "+skin.outside);
    return c.radius;
  }
  lens(sweep,12,null);
  assert.ok(lens(sweep,sweep.startup_ticks+10,"clashCloseup")>12);
  b.pos.z=4;
  for(const m of [kit.melee_3,kit.melee.branches.left]) lens(m,m.startup_ticks,"clashCloseup");
  lens(a.ultimate,12,"finisherCutin",1);
  lens(a.ultimate.nextStage,12,"finisherCutin",2);
});

test("WebGL2 and forced WebGL1 retire both Chloe seats' weapons across three passes",()=>{
  const report=JSON.parse(readFileSync(new URL("../media/character-rsi-w9-gpu.json",import.meta.url)));
  for(const [i,run] of [report.showcases[0],report.webgl1Showcases[0]].entries()) {
    assert.match(run.version,i ? /^WebGL 1/ : /^WebGL 2/);
    assert.equal(run.form,"chloe");
    for(const key of ["shaderErrors","failedPrograms","webglErrors","consoleErrors","pageErrors"]) assert.equal(run[key],0,key);
    assert.equal(run.chloeResources.length,3);
    for(const pass of run.chloeResources) {
      assert.ok(pass.geometries>0 && pass.textures>0 && pass.programs>0);
      assert.deepEqual(pass,run.chloeResources[0]);
    }
    assert.deepEqual(run.tiles.filter(t=>t.payload).map(t=>t.payload),["satellitePulse","overheadPulse"]);
    assert.ok(run.tiles.some(t=>t.dockedParts===0 && t.detachedFrusta.length===6));
    assert.deepEqual(run.tiles.filter(t=>t.mode==="finisherCutin").map(t=>t.beat),[1,2]);
    for(const t of run.tiles.filter(t=>t.frustum)) {
      for(const f of [t.frustum,...t.detachedFrusta]) assert.ok(f.vertices>0 && !f.outside,t.label);
    }
    if(i) assert.equal(run.legacyAuraMotes,6);
  }
  assert.ok(report.fourSeatBudget.passed);
  assert.ok(report.benchmarks.four.gpuP50>0 && report.benchmarks.four.gpuP50<=6.5);
  assert.ok(report.benchmarks.four.triangles<=1420000);
});

test("both Horizon cuts take rifle damage during startup and still strike back",()=>{
  for(const x of [0,1]) {
    const w=duel(10),[a,b]=w.f, cut=x ? sweep : vertical;
    const hits=[];
    for(let tick=0;tick<100;tick++) {
      w.tick([tick===16 ? {specialMeleeAxis:{x,z:0},press:["special_melee"]} : {},
        tick===0 ? {releaseShot:true} : {}]);
      for(const e of w.events.filter(e=>e.type==="hit")) {
        hits.push(e.move);
        if(e.attacker===b) {
          assert.equal(e.kind,"armor");
          assert.equal(a.move,cut);
          assert.ok(a.frame<cut.startup_ticks && a.hp<a.def.hp_max);
        }
      }
    }
    assert.deepEqual(hits,[b.kit.main_shot,cut]);
    assert.ok(b.hp<b.def.hp_max);
  }
});

test("Horizon armor lasts from input to the last blade frame and yields to knockdown",()=>{
  for(const x of [0,1]) {
    const cut=x ? sweep : vertical, recovery=cut.startup_ticks+cut.active_ticks;
    for(const [frame,forcedDown] of [[0,false],[recovery-1,false],[recovery,false],[0,true]]) {
      const w=duel(60),[a,b]=w.f, shot=b.kit.main_shot;
      assert.ok(a.begin("special_melee",undefined,new Vector3(x,0,0)));
      assert.equal(a.move,cut);
      until(w,()=>a.frame===frame);
      if(forcedDown) a.dv=100-shot.down_value;
      assert.ok(w.hit(b,a,shot,"shot",b.face));
      assert.equal(a.move,frame<recovery && !forcedDown ? cut : null);
      assert.equal(a.down>0,forcedDown);
      assert.equal(a.stun>0,frame===recovery);
    }
  }
  const finisher=data.roster.chloe.ultimate;
  assert.ok([finisher,finisher.nextStage].every(m=>m.variant==="horizon" && m.sword_length_m===40));
  assert.equal(finisher.nextStage.reverseSweep,true);
  assert.equal(finisher.super_armor_end_tick,0);
  assert.equal(finisher.nextStage.super_armor_end_tick,0);
});

test("neutral U cleaves vertically and left or right U sweeps with the same magazine and docked arm",()=>{
  assert.equal(vertical.variant,"horizonVertical");
  assert.equal(sweep.variant,"horizon");
  assert.equal(sweep.sword_length_m,40);
  assert.equal(vertical.name,"地平线纵劈");
  assert.equal(vertical.requiredParts,1);
  assert.equal(vertical.sword_length_m,30);
  assert.deepEqual([vertical.startup_ticks,vertical.active_ticks,vertical.recovery_ticks,
    vertical.cancel_window_start,vertical.cancel_window_end],[18,20,39,40,67]);
  for(const mask of [0,1,2,8,63]) for(const x of [-1,0,1]) {
    const w=duel(35),[a]=w.f, m=x ? sweep : vertical;
    a.partsAway=mask;
    w.tick([{x,press:["special_melee"]}]);
    assert.equal(a.move,(mask&1) ? null : m);
    assert.equal(a.ammo.special_melee.n,1);
    if(mask&1) continue;
    until(w,()=>a.frame===m.startup_ticks-1);
    assert.equal(a.ammo.special_melee.n,1);
    w.tick();
    assert.equal(a.ammo.special_melee.n,0);
    for(const other of [vertical,sweep]) assert.equal(a.available("special_melee",other),false);
    until(w,()=>a.frame===m.cancel_window_start-2);
    w.tick([{press:["sub_shot"]}]);
    until(w,()=>a.move===kit.sub_shot);
    assert.equal(a.canceledMove,m);
    assert.equal(a.canceledFrame,m.cancel_window_start);
  }
});

test("both U cuts light the body red through the swing and lose the glow on recovery or interruption",()=>{
  const w=duel(60),[a,b]=w.f, palette=fighterPalette(a.def,"polar_dock");
  for (const m of [vertical,sweep]) {
    a.startMove(m,a.axis,b);
    function glowAt(frame) {
      a.frame=frame;
      const glow=cleaverGlow(a);
      fighterTint(palette,a,{},0,glow);
      return glow;
    }
    assert.ok(glowAt(0)>0);
    assert.equal(glowAt(m.startup_ticks),1);
    const body=palette.stateTint.value;
    assert.ok(body.x>1 && body.y<.1 && body.z<.1 && body.w>.3);
    const end=m.startup_ticks+m.active_ticks;
    assert.equal(glowAt(end-1),1);
    assert.ok(glowAt(end+2)>0 && cleaverGlow(a)<1);
    assert.equal(glowAt(end+8),0);
    assert.equal(body.w,0);
    a.frame=1; a.cloak=12; assert.equal(cleaverGlow(a),0);
    a.cloak=0; a.move=null; assert.equal(cleaverGlow(a),0);
  }
  for (const move of [kit.melee,a.ultimate,a.ultimate.nextStage,b.kit.special_melee]) {
    assert.equal(cleaverGlow({move,frame:12}),0);
  }
});

test("vertical blade sweeps the release plane from overhead to the floor and intercepts jumps once",()=>{
  for(const [range,cover,offPlane,expected] of [[23,false,false,1],[23,true,false,0],[33,false,false,0],[23,false,true,0]]) {
    const terrain=new ArenaTerrain().setStage({cover:cover ? [[0,8,10,1,18]] : [],crossings:[]});
    const w=duel(range,terrain),[a,b]=w.f;
    const hits=[],samples=[],floor=[];
    for(let i=0;i<120;i++) {
      if(offPlane && a.frame===vertical.startup_ticks) b.pos.x=4;
      w.tick([i ? {} : {press:["special_melee"]},
        {held:{jump:true},press:i ? [] : ["jump"]}]);
      const blade=w.weapons.find(s=>s.type==="horizon");
      if(blade) samples.push({dir:blade.dir.clone(),length:blade.length});
      for(const e of w.events) {
        if(e.type==="cleaverGround") floor.push(e.pos.y);
        if(e.type==="hit") { assert.equal(e.move,vertical); assert.equal(e.delivery,"contact"); hits.push(b.pos.y); }
      }
    }
    assert.equal(hits.length,expected); assert.ok(hits.every(y=>y>4));
    assert.ok(samples[0].dir.y>.999 && samples.at(-1).dir.y<0);
    assert.ok(samples.every((s,i)=>Math.abs(s.dir.x)<1e-8 && s.length<=30 && (!i || s.dir.y<=samples[i-1].dir.y)));
    if(cover) assert.ok(samples.some(s=>s.dir.z>.9 && s.dir.y>0 && s.length<9));
    assert.equal(floor.length,1); assert.ok(Math.abs(floor[0])<1e-7);
  }
});

test("side melee sends the rocket sword arm around both flanks and seats it before the finishing cut",()=>{
  const branches=kit.melee.branches;
  assert.deepEqual(["front","left","right","back"].map(k=>branches[k].chainLength),[3,3,3,1]);
  assert.deepEqual([branches.front.name,branches.front.nextMelee.name,branches.front.nextMelee.nextMelee.name],
    ["甲刃破门","撬甲上挑","断层落刃"]);
  assert.equal(branches.back.name,"坠锚截剑");
  const retreat=duel(2);
  retreat.tick([{z:-1,press:["melee"]}]);
  until(retreat,()=>retreat.f[1].down);
  assert.equal(retreat.f[0].hitCount,1); assert.equal(retreat.f[0].move.nextMelee,undefined);
  for(const x of [-1,1]) {
    const w=duel(4),[a,b]=w.f;
    w.tick([{x,press:["melee"]}]);
    const opener=a.move;
    assert.ok(["月面犁刃","折轴过肩"].includes(opener.name));
    until(w,()=>a.confirmedMelee()); w.tick([{press:["melee"]}]);
    until(w,()=>a.move===opener.nextMelee);
    const m=a.move;
    assert.equal(m.name,"旋臂断潮"); assert.equal(m.orbitSign,m.meleeBranch==="left" ? 1 : -1);
    until(w,()=>a.partsAway===1);
    const arm=w.weapons.find(s=>s.m===m);
    assert.equal(arm.index,0);
    const bearings=[];
    let buffered=false;
    for(let i=0;i<90 && a.move===m;i++) {
      if(a.partsAway) {
        bearings.push(arm.swordDir.clone());
        assert.equal(a.available("special_melee"),false);
      }
      const tap=!buffered && a.confirmedMelee();
      w.tick([tap ? {press:["melee"]} : {}]); buffered ||= tap;
    }
    assert.ok(buffered && arm.trail.length===6 && bearings.length>=m.active_ticks-1);
    assert.ok(bearings.some(v=>v.dot(bearings[0])<-.8));
    assert.ok(Math.abs(arm.dockBlend-1)<1e-12); assert.equal(a.partsAway,0);
    assert.equal(w.weapons.includes(arm),false);
    assert.equal(a.move.name,"断层落刃"); until(w,()=>b.down);
    assert.equal(a.hitCount,3);
  }
});

test("a high lock draws the CPU's vertical cleave",()=>{
  const w=duel(14),[a,b]=w.f;
  b.pos.y=8; b.ground=false;
  w.tick([new Cpu(4,()=>.5).sample(w,a)]);
  assert.equal(a.move,vertical);
});

test("only the striking seat frames a current vertical or finishing contact in doubles",()=>{
  for(const [m,range] of [[vertical,16],[kit.melee.branches.left.nextMelee.nextMelee,3]]) {
    const w=new Match(data,["chloe","rin","chloe","rin"],{radius:100,P1Spawn:[0,0,0],EnemySpawn:[0,0,range]});
    const [a,b,ally,other]=w.f;
    other.pos.x=40;
    a.startMove(m,a.axis,b);
    const seats=w.f.map(actor=>({slot:actor.slot,actionCam:createActionCamera(),camera:new PerspectiveCamera(46,1.6,.12,650),look:new Vector3()}));
    const view={models:w.f.map(()=>({})),actionCameraEnabled:true,reducedMotion:{matches:false},clip:(_p,_d,n)=>n};
    function draw(seat,actor=w.f[seat.slot]) {
      return sampleActionCamera(seat,actor,actor.opponent,1/60,w.frame,false,w.f,view);
    }
    // A recent hit by this ally using the same prepared move cannot confirm this cast.
    view.models[b.slot].impact={move:m,attackerSlot:ally.slot,delivery:"contact",frame:w.frame};
    for(let tick=0;tick<120 && !a.struckAt.size && a.move;tick++) {
      assert.equal(draw(seats[0]),false); w.tick();
    }
    assert.ok(a.struckAt.has(b.slot));
    assert.equal(draw(seats[0]),true); assert.equal(seats[0].actionCam.mode,"clashCloseup");
    assert.ok(Math.abs(seats[0].actionCam.roll)<=3.5*Math.PI/180);
    for(const seat of seats.slice(1)) assert.equal(draw(seat),false);
    assert.equal(draw(seats[ally.slot],a),false);
    // Recast and move the lock out of reach while the old impact is still live.
    b.pos.z=68;
    view.models[b.slot].impact={move:m,attackerSlot:a.slot,delivery:"contact",frame:w.frame};
    a.startMove(m,a.axis,b);
    for(let tick=0;tick<120 && a.move;tick++) { assert.equal(draw(seats[0]),false); w.tick(); }
    assert.equal(a.move,null);
    assert.equal(a.struckAt.size,0);
  }
});

test("vertical blade, both wakes and contact sparks retain their geometry and retire instance materials",async()=>{
  const cur=await loadRig("chloe"); cur.parts=chloeParts(cur.model);
  const w=duel(),[a,b]=w.f;
  const orbit=kit.melee.branches.left.nextMelee;
  a.startMove(orbit,a.axis,b);
  until(w,()=>w.weapons.some(s=>s.m===orbit));
  const limb=w.weapons.find(s=>s.m===orbit);
  const pair=f=>[f(),f()];
  const burst=()=>cleaverImpact({type:"cleaverGround",pos:new Vector3(),frame:10});
  const f=burst(); assert.ok(placeCleaverImpact(f,15)); assert.equal(placeCleaverImpact(f,24),false);
  disposeTransient(f.mesh);
  for(const [one,two] of [pair(()=>chloeArmament({type:"horizon",m:vertical},cur)),
    pair(()=>chloeArmament(limb,cur)),pair(()=>burst().mesh)]) {
    const meshes=o=>{const result=[]; o.traverse(n=>{if(n.isMesh) result.push(n);}); return result;};
    const first=meshes(one),second=meshes(two);
    const owned=new Set();
    let freed=0,geometries=0;
    for(const [i,layer] of first.entries()) {
      assert.ok(layer.geometry.userData.reusable || layer.userData.borrowedGeometry);
      assert.equal(layer.geometry,second[i].geometry);
      assert.notEqual(layer.material,second[i].material);
      layer.geometry.addEventListener("dispose",()=>geometries++);
      owned.add(layer.material); owned.add(second[i].material);
    }
    for(const mat of owned) mat.addEventListener("dispose",()=>freed++);
    disposeTransient(one); disposeTransient(two);
    assert.equal(freed,owned.size); assert.equal(geometries,0);
  }
});

test("K10 showcase renders the new attacks on both GL backends with stable three-pass mirror counts",()=>{
  const report=JSON.parse(readFileSync(new URL("../media/exvs2-k10-gpu.json",import.meta.url)));
  for(const [index,r] of [report.showcases[0],report.webgl1Showcases[0]].entries()) {
    assert.match(r.version,index ? /^WebGL 1/ : /^WebGL 2/);
    for(const key of ["shaderErrors","failedPrograms","webglErrors","consoleErrors","pageErrors"]) assert.equal(r[key],0,key);
    assert.equal(r.chloeResources.length,3);
    for(const pass of r.chloeResources) {
      assert.ok(pass.geometries>0 && pass.textures>0 && pass.programs>0);
      assert.deepEqual(pass,r.chloeResources[0]);
    }
    for(const label of ["地平线纵劈 · Air intercept","断层落刃 · Impact"]) {
      const tile=r.tiles.find(t=>t.label===label);
      assert.equal(tile.mode,"clashCloseup");
      assert.equal(tile.frustum.outside,0);
      assert.ok(Math.abs(tile.rollDeg)<=3.5);
    }
    assert.ok(r.tiles.some(t=>t.move==="horizonVertical" && t.label.includes("Overhead edge")));
    assert.ok(r.tiles.some(t=>t.move==="orbitCut" && t.weapons.includes("limb")));
    assert.ok(r.tiles.some(t=>t.move==="orbitCut" && t.label.includes("Sword-arm return")));
  }
});

test("Vertical Horizon cleaves each enemy in the lane once and passes through its ally",()=>{
  const w=new Match(data,["chloe","rin","chloe","rin"],{radius:100,P1Spawn:[0,0,0],EnemySpawn:[0,0,17]});
  const [a,b,ally,other]=w.f;
  a.pos.set(0,0,0); b.pos.set(0,0,17); ally.pos.set(0,0,9); other.pos.set(0,0,24);
  const hits=[];
  for(let tick=0;tick<110;tick++) {
    w.tick([tick ? {} : {press:["special_melee"]}]);
    hits.push(...w.events.filter(e=>e.type==="hit" && e.move===vertical).map(e=>e.a.slot));
  }
  assert.deepEqual(hits.sort(),[b.slot,other.slot]);
  assert.equal(ally.hp,ally.def.hp_max);
});

test("interrupting the orbit recalls the real arm and prevents lingering blade contacts",()=>{
  const w=duel(8),[a,b]=w.f;
  a.startMove(kit.melee.branches.left.nextMelee,a.axis,b);
  until(w,()=>w.weapons.some(s=>s.m.variant==="orbitCut" && s.trail.length===6));
  const arm=w.weapons.find(s=>s.m.variant==="orbitCut"),before=b.hp;
  assert.ok(w.hit(b,a,b.kit.main_shot,"shot"));
  w.tick();
  assert.ok(!w.weapons.includes(arm) || arm.phase==="return");
  until(w,()=>!a.partsAway);
  assert.equal(w.weapons.includes(arm),false); assert.equal(b.hp,before);
});
