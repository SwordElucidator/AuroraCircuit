import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { loadRig } from "../scripts/character-rsi-rig.mjs";
import { auditForm } from "../scripts/audit-motion.js";
import { Match, prepare, v } from "../web/combat.js";
import { gripArm } from "../web/arm-grip.js";
import { FighterMotion } from "../web/fighter-motion.js";
import { placeGear } from "../web/held-gear.js";
import { poseFighter } from "../web/choreography.js";
import { actionPhase } from "../web/move-style.js";
import { scoreFor, sequenceAt } from "../web/skill-choreography.js";
import { phrase } from "../web/pose-phrases.js";
import * as surface from "../web/projectile-surface.js";
import { particleFamilies, shotParticles, sampleShotParticles } from "../web/shot-particles.js";
import { beamDyes } from "../web/projectile-beam.js";
import { weaponArt, placeWeapon } from "../web/weapon-art.js";
import { ribbonStyles, buildRibbon } from "../web/weapon-ribbon.js";
import { characterElements, impactThemes, buildImpact, triggerImpact, placeImpact } from "../web/hit-impact.js";
import { eventBurstStyles } from "../web/event-burst.js";
import { awakeningTint } from "../web/emissive-glow.js";
import { fighterPalette } from "../web/fighter-material.js";
import { disposeTransient, View } from "../web/view.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const ids=Object.keys(data.roster);
const stage={radius:100,P1Spawn:[0,0,0],EnemySpawn:[0,0,8]};
const duel=id=>new Match(data,[id,"dual_k"],stage);
const tint=new T.Color(0xd5f4ff);
const rotation=bone=>bone.quaternion.clone().normalize();
const difference=(bone,bind)=>rotation(bone).angleTo(bind.clone().normalize());
const ray=rig=>rig.gazeAxis.clone().applyQuaternion(rig.head.getWorldQuaternion(new T.Quaternion())).normalize();

test("Lily's clavicles follow the strike, and optional joints blend from the exact outgoing pose",async()=>{
  const cur=await loadRig("mecha_s_human"), {rig}=cur;
  const w=duel("mecha_s"), [a]=w.f, history=new FighterMotion(a);
  a.begin("melee");
  a.time=a.frame=a.move.startup_ticks*.42;
  poseFighter(cur,a);
  const chamber=rig.clavicles.map(rotation);
  a.time=a.frame=a.move.startup_ticks;
  poseFighter(cur,a);
  assert.ok(rig.clavicles.every((b,i)=>difference(b,chamber[i])>.04));
  const optional=[...rig.clavicles,rig.neck,...rig.toes], strike=optional.map(rotation);
  history.capture(a);
  w.tick([{x:1,press:["boost"]},{}]);
  const blend=history.sample(a,0,false);
  assert.ok(blend.poseTransition);
  poseFighter(cur,blend);
  for(const [i,b] of optional.entries()){
    assert.ok(cur.savedPose.some(p=>p.bone===b));
    assert.ok(difference(b,strike[i])<1e-5,b.name);
  }
});

test("both toes flex at push-off, point in flight and compress on landing",async()=>{
  const cur=await loadRig("mecha_s_human"), [a]=duel("mecha_s").f;
  const {rig}=cur;
  a.gaitSpeed=1; a.vel.z=6;
  for(const [i,toe] of rig.toes.entries()) {
    const bend=phase=>{
      a.gaitCycle=(phase+i*.5)%1;
      poseFighter(cur,a);
      return difference(toe,rig.optionalBinds.get(toe));
    };
    assert.ok(bend(.29)>bend(.04)+.12,toe.name);
  }
  a.gaitSpeed=0; a.vel.z=0; a.flightBlend=1; a.ground=false;
  poseFighter(cur,a);
  const flight=rig.toes.map(rotation);
  a.flightBlend=0; a.ground=true; a.landingLength=25; a.land=21; a.landingSpeed=9;
  poseFighter(cur,a);
  for(const [i,toe] of rig.toes.entries()) {
    assert.ok(difference(toe,rig.optionalBinds.get(toe))>.06);
    assert.ok(difference(toe,flight[i])>.22);
  }
});

test("short spines share forward pitch and counter-bend above planted hips",async()=>{
  for(const form of ["yura","rin","melody","eleanor","chloe","suzune","mecha_s_mecha"]){
    const cur=await loadRig(form), {rig}=cur, [a]=duel(form==="mecha_s_mecha"?"mecha_s":form).f;
    if(form==="mecha_s_mecha") a.transform(true);
    assert.ok(!rig.waist && !rig.neck && rig.clavicles.every(b=>b===null));
    a.gaitSpeed=1; a.vel.z=7; a.gaitCycle=.2;
    poseFighter(cur,a);
    assert.ok(difference(rig.chest,rig.chestBind)>.015,form+" running ribs");
    // Rin's neutral cut steps through contact. Her sheathed sword-wave release uses planted footing.
    a.gaitSpeed=0; a.vel.z=0; a.begin(form==="rin" ? "main_shot" : "melee");
    a.frame=.44*a.move.startup_ticks;
    poseFighter(cur,a);
    const feet=rig.feet.map(b=>b.getWorldPosition(v()));
    const hip=rig.hips.getWorldPosition(v());
    // Short rigs use the model's +X lateral axis in the bind pose.
    const lowerPitch=new T.Euler().setFromQuaternion(rig.spine.bone.quaternion).x;
    const upperPitch=new T.Euler().setFromQuaternion(rig.chest.quaternion).x;
    assert.ok(lowerPitch*upperPitch<0,form+" opposing spine pitch");
    a.frame=a.move.startup_ticks;
    poseFighter(cur,a);
    assert.ok(rig.hips.getWorldPosition(v()).distanceTo(hip)>.075,form);
    assert.ok(rig.feet.every((b,i)=>b.getWorldPosition(v()).distanceTo(feet[i])<.012),form);
  }
});

test("locked gaze turns toward the real opponent on both rig families and freezes on the combat clock",async()=>{
  for(const form of ["rin","mecha_s_human"]){
    const cur=await loadRig(form), {rig}=cur, [a,b]=duel(form==="rin"?"rin":"mecha_s").f;
    b.pos.set(10,.6,9);
    const error=()=>ray(rig).angleTo(b.pos.clone().add(v(0,1,0)).sub(rig.head.getWorldPosition(v())));
    a.lock=false; poseFighter(cur,a);
    const original=error(), head=rotation(rig.head), neck=rig.neck && rotation(rig.neck);
    a.lock=true; poseFighter(cur,a);
    assert.ok(error()<original-.36);
    const headTravel=difference(rig.head,head);
    if(neck) assert.ok(Math.abs(difference(rig.neck,neck)/headTravel-.35/.65)<.01);
    a.stop=4; poseFighter(cur,a);
    const frozen=cur.bones.map(b=>b.joint.quaternion.toArray());
    b.pos.set(-20,10,3);
    for(let n=0;n<4;n++) poseFighter(cur,a);
    assert.deepEqual(cur.bones.map(b=>b.joint.quaternion.toArray()),frozen);
    a.stop=0; poseFighter(cur,a);
    assert.ok(ray(rig).x<0);
    if(form==="rin"){
      a.begin("special_melee"); a.frame=4; poseFighter(cur,a);
      const hilt=rig.hips.localToWorld(v(.136,.219,.202));
      assert.ok(rig.limbs[1].tip.getWorldPosition(v()).distanceTo(hilt)<.06);
    }
  }
});

test("rigid weapon batches retain per-vertex finish and Rin's drawn wrist stays fixed through gear placement",async()=>{
  const cur=await loadRig("rin"), [a,b]=duel("rin").f, gear=cur.gear[0];
  const batch=gear.group.children.find(mesh=>mesh.material?.defines?.BAKED_WEAPON);
  assert.ok(batch.geometry.attributes.gearEmission.count===batch.geometry.attributes.color.count);
  assert.ok(batch.geometry.attributes.gearEmission.array.some(value=>value>0));
  assert.equal(gear.blade.parent,gear.group);
  a.begin("melee");
  a.time=a.frame=a.move.startup_ticks+3;
  a.stop=4;
  poseFighter(cur,a);
  placeGear(cur,a);
  assert.ok(gear.group.visible);
  const frozen=cur.bones.map(({joint})=>joint.quaternion.toArray());
  b.pos.x+=4;
  for(let i=0;i<3;i++){
    poseFighter(cur,a);placeGear(cur,a);
    assert.deepEqual(cur.bones.map(({joint})=>joint.quaternion.toArray()),frozen);
  }
});

test("Lily's live combat replay preserves upright hover, bone lengths and exact hitstop",async()=>{
  const cur=await loadRig("mecha_s_human");
  cur.alt=await loadRig("mecha_s_mecha");
  const runs=Object.values(auditForm(data,cur,"mecha_s",false));
  assert.ok(runs.some(row=>row.states.includes("ascent")));
  assert.ok(runs.some(row=>row.states.includes("hitstop")));
  assert.ok(Math.max(...runs.map(r=>r.maxBoneError))<=.001);
  assert.equal(Math.max(...runs.map(r=>r.maxHoldDrift)),0);
});

test("optional phrase timing sharpens the strike and settles the overshoot on the action clock",()=>{
  const m=data.roster.knight_x.moves.melee, base=scoreFor("knight_x",m);
  const make=options=>phrase(...base.hands.map(hand=>hand.join(" ")),base.ground,base.air,base.side,base.power,options);
  const sample=(score,frame)=>sequenceAt(score,m,frame,actionPhase(m,frame),0,"knight_x");
  const timed=make({snap:.8,overshoot:.16,clavicle:.12});
  const frame=m.startup_ticks*.73;
  assert.deepEqual(sample(make({}),frame),sample(base,frame));
  assert.notEqual(sample(timed,frame).wrist,sample(base,frame).wrist);
  const release=m.startup_ticks+2;
  assert.ok(sample(timed,release).ribPitch>sample(base,release).ribPitch);
  assert.ok(sample(timed,release).clavicle>0);
  assert.equal(sample(timed,release+80).clavicle,0);
});

test("variant accents win and new variants inherit an authored slot accent",()=>{
  const m=data.roster.caster_a.moves.sub_shot;
  const frame=m.startup_ticks*.75, phase=actionPhase(m,frame), score=scoreFor("caster_a",m);
  const sample=(rig,move)=>sequenceAt(score,move,frame,phase,0,rig);
  const base=sample("caster_a",m), inherited=sample("caster_a",{...m,variant:"futureVariant"});
  assert.deepEqual(base,inherited);
  assert.notEqual(base.ribPitch,sample("unaccented",m).ribPitch);
  for(const form of ["mecha_s_human","mecha_s_mecha"]){
    const [a]=duel("mecha_s").f;
    if(form==="mecha_s_mecha") a.transform(true);
    const move=a.kit.special_melee, keys=scoreFor(form,move);
    const sample=rig=>sequenceAt(keys,move,frame,actionPhase(move,frame),0,rig);
    assert.notEqual(sample(form).ribPitch,sample("unaccented").ribPitch,move.variant);
  }
});

test("an elbow guide crossing the arm chord keeps a continuous pole and fixed segment lengths",async()=>{
  const cur=await loadRig("rin");
  const arm=cur.rig.limbs[0], forearm=cur.rig.limbs[1];
  const shoulder=cur.root.worldToLocal(arm.bone.getWorldPosition(v()));
  const grip=shoulder.clone().add(v(0,0,(arm.length+forearm.length)*.80));
  let previous;
  for(const x of [-.001,-.0001,0,.0001,.001]){
    const segments=[];
    gripArm(cur,0,grip,1,new T.Quaternion(),(_,x,y,z)=>segments.push(v(x,y,z)),
      shoulder.clone().add(v(x,0,arm.length)));
    assert.ok(Math.abs(segments[0].length()-arm.length)<1e-8);
    assert.ok(Math.abs(segments[1].length()-forearm.length)<1e-8);
    if (previous) assert.ok(previous.angleTo(segments[0])<.035);
    previous=segments[0];
  }
});

test("all eight baked finishes use the animated district light and reusable energy edges",()=>{
  const finishes=["enamel","metal","ice","light","plasma","crystalGlow","darkRunic","holoTech"];
  const model=new surface.ProjectileModel();
  finishes.forEach((key,i)=>{
    assert.equal(surface[key],i);
    model.part(new T.OctahedronGeometry(1),0x72dfff,surface[key]);
  });
  const geo=model.build();
  assert.deepEqual([...new Set(geo.attributes.finish.array)],finishes.map(k=>surface[k]));
  assert.ok(geo.userData.reusable);
  const body=surface.bodyMaterial(tint), edge=surface.energyEdgeMaterial(tint);
  assert.equal(body,surface.bodyMaterial(tint.clone()));
  assert.equal(edge,surface.energyEdgeMaterial(tint.clone()));
  assert.notEqual(edge,surface.energyEdgeMaterial(tint,{speed:2}));
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),key=v(0,1,0);
  scene.userData.districtSky={keyDir:{value:key},disk:{value:tint}};
  for(const mat of [body,edge]){
    assert.ok(mat.isShaderMaterial && mat.userData.reusable);
    for(const t of [1,1.5]) {
      scene.userData.presentationTime=t;
      mat.onBeforeRender(null,scene,camera);
      assert.equal(mat.uniforms.time.value,t);
    }
  }
  assert.ok(body.uniforms.keyDirection.value.equals(key) && body.uniforms.keyTint.value.equals(tint));
  assert.ok(body.extensions.derivatives && edge.transparent && !edge.depthWrite && !edge.toneMapped);
  assert.equal(edge.side,T.DoubleSide);
});

test("all nine wakes share one billboard mesh and retain per-shot path, spiral and two-tone uniforms",()=>{
  const shot={pos:v(),dir:v(0,0,1),radius:.2,age:0};
  const old=shotParticles(shot,tint,[0x33aaff,6,.7,.5,0,0]);
  assert.equal(old.material.uniforms.spiral.value,0);
  assert.deepEqual(Object.values(particleFamilies),[0,1,2,3,4,5,6,7,8]);
  for(const family of Object.values(particleFamilies)){
    const dust=shotParticles(shot,tint,[0xffdabc,7,.7,.5,0,family,{edgeColor:0x5139ff,spiral:1.3}]);
    const u=dust.material.uniforms;
    assert.equal(dust.geometry,old.geometry);
    assert.ok(dust.isMesh && dust.children.length===0 && dust.geometry.userData.reusable);
    assert.notEqual(u.path.value,old.material.uniforms.path.value);
    assert.ok(!u.dye.value.equals(u.coreColor.value));
    assert.ok(u.dye.value.equals(new T.Color(0x5139ff).multiply(tint)));
    assert.equal(u.spiral.value,1.3); assert.equal(u.family.value,family);
    sampleShotParticles(dust,shot);
    assert.equal(u.lifetime.value,7); assert.equal(u.radius.value,shot.radius); assert.equal(u.offTime.value,0);
  }
});

test("all character beams use profiled filaments and correctly scaled source and contact geometry",()=>{
  assert.deepEqual(Object.keys(beamDyes).sort(),[...ids].sort());
  for(const id of ids){
    const s={type:"beam",pos:v(3,0,4),dir:v(.4,.3,.6).normalize(),radius:.32,length:18,age:6,
      a:{def:{character_id:id}},m:{visual_color:[.3,.4,1]}};
    const obj=weaponArt(s), u=obj.userData.beam.material.uniforms, profile=beamDyes[id];
    assert.equal(u.dye.value.getHex(),profile.dye); assert.equal(u.edge.value.getHex(),profile.edge);
    assert.equal(u.spiralSpeed.value,profile.spiralSpeed); assert.equal(u.arcFreq.value,profile.arcFreq);
    const {muzzleRings,impactCorona}=obj.userData, other=weaponArt(s);
    assert.equal(other.userData.muzzleRings.geometry,muzzleRings.geometry);
    for (const length of [.08,18,45]){
      s.length=length;placeWeapon(obj,s);
      assert.equal(u.span.value,length); assert.equal(u.age.value,s.age);
      assert.ok(muzzleRings.getWorldPosition(v()).distanceTo(s.pos)<1e-6);
      assert.ok(impactCorona.getWorldPosition(v()).distanceTo(s.pos.clone().addScaledVector(s.dir,length))<1e-6);
      assert.ok(Math.abs(impactCorona.getWorldScale(v()).y-s.radius)<1e-6);
    }
  }
});

test("slash profiles supply a UV-driven shader and independent dynamic strips for every fighter",()=>{
  for(const id of ids){
    const form=id==="mecha_s"?"mecha_s_human":id;
    const a=buildRibbon(new T.Group(),form,0).mesh,b=buildRibbon(new T.Group(),form,1).mesh;
    assert.equal(a.material,b.material); assert.notEqual(a.geometry,b.geometry);
    assert.ok(a.material.isShaderMaterial && a.material.userData.reusable && a.material.transparent && !a.material.depthWrite);
    assert.equal(a.material.uniforms.ink.value.getHex(),ribbonStyles[id].ink);
    assert.equal(a.material.uniforms.frequency.value,ribbonStyles[id].frequency);
    assert.equal(a.geometry.attributes.position.count,a.geometry.attributes.uv.count);
    assert.equal(a.geometry.attributes.color.itemSize,4);
  }
});

test("typed contacts color their rings and accent light and change the actual spark fan",()=>{
  const fx=buildImpact(), cam=new T.PerspectiveCamera(45,1,.1,100);
  cam.position.z=5;cam.updateMatrixWorld();
  const positions=new Set();
  for(const id of ids) {
    const e={type:"hit",kind:"heavy",delivery:"contact",pos:v(),direction:v(1,0,0),attacker:{def:{character_id:id}}};
    triggerImpact(fx,e,60);placeImpact(fx,64,cam,720);
    assert.equal(fx.theme,impactThemes[characterElements[id]]);
    assert.equal(fx.pieces[3].geometry.attributes.color.itemSize,4);
    assert.equal(fx.pieces[1].material.color.getHex(),fx.theme.glow);
    const matrix=new T.Matrix4();fx.sparks.getMatrixAt(2,matrix);
    positions.add(matrix.elements[12].toFixed(6));
  }
  assert.equal(positions.size,14);
  triggerImpact(fx,{type:"hit",kind:"heavy",direction:v(1,0,0),pos:v(),move:{projectile_visual_style:"thunder_wave"}},100);
  assert.equal(fx.theme,impactThemes.electric);
});

test("events build distinct animated layers and retire owned materials exactly once",()=>{
  for (const style of ["cancelSnap","deflect","sonicRing"]) assert.ok(eventBurstStyles[style]);
  for(const type of Object.keys(eventBurstStyles)){
    const mock={scene:new T.Scene(),fx:[]},e={type,pos:v(),end:v(1,0,3),a:{slot:0},move:{directional_dash:true}};
    if(type==="coverBreak") {
      Object.assign(e,{coverIndex:0,hp:0,maxHp:210,size:v(7,2.8,4)});
      Object.assign(mock,{setCoverHp:()=>true,coverSlots:new Map()});
    }
    View.prototype.events.call(mock,[e]);
    assert.equal(mock.fx.length,1);
    const fx=mock.fx[0];
    assert.ok(fx.mesh.isGroup && fx.mesh.children.length>=2);
    if(type==="warp") assert.equal(fx.mesh.position.z,e.end.z);
    let geometries=0, materials=0;
    const size=fx.mesh.children[0].scale.x;
    for(const child of fx.mesh.children){
      assert.ok(child.geometry.userData.reusable);
      child.geometry.addEventListener("dispose",()=>geometries++);
      child.material.addEventListener("dispose",()=>materials++);
    }
    View.prototype.updateEffects.call(mock,7,.12,1);
    assert.ok(mock.fx.length===1 && fx.mesh.children[0].scale.x>size);
    View.prototype.updateEffects.call(mock,60,1,1);
    assert.equal(mock.fx.length,0);
    View.prototype.updateEffects.call(mock,61,.01,1);
    assert.ok(!fx.mesh.parent);assert.equal(geometries,0);assert.equal(materials,fx.mesh.children.length);
  }
  const group=new T.Group(), geo=new T.BoxGeometry(), owned=new T.MeshBasicMaterial(), cached=surface.energyEdgeMaterial(tint);
  group.add(new T.Mesh(geo,[owned,cached]),new T.Mesh(geo,owned));
  let released=0;
  for(const item of [geo,owned,cached]) item.addEventListener("dispose",()=>released++);
  disposeTransient(group);assert.equal(released,2);
});

test("awakening motes use the active skill rim and fall back to the fighter's signature color",()=>{
  const hues=new Set();
  for(const id of ids){
    const palette=fighterPalette(data.roster[id]), out=new T.Color();
    hues.add(awakeningTint(palette,out).getHex());
    assert.ok(out.equals(palette.rimDye.value));
    palette.skillRim.value.set(.2,.6,.8,.4);
    assert.deepEqual(awakeningTint(palette,out).toArray(),[.2,.6,.8]);
  }
  assert.ok(hues.size>5);
});
