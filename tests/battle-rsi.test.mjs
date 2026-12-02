import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PerspectiveCamera,Quaternion, Euler} from "three";
import {Match,prepare} from "../web/combat.js";
import {battleTelemetry,costTrail,energyPhase,lockPhase} from "../web/battle-hud.js";
import {buildGuardField,placeGuardField} from "../web/guard-field.js";
import {buildEventBurst,tickEventBurst} from "../web/event-burst.js";
import {steadyLens} from "../web/steady-lens.js";
import {createFinishShot} from "../web/finish-shot.js";
import {sampleWingContacts} from "../web/attack-radar.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const match=(ids=["dual_k","rin"])=>new Match(data,ids,{radius:80,P1Spawn:[0,0,0],EnemySpawn:[12,0,0]});
const stick=(...dirs)=>({directionTaps:dirs.map(id=>({id,x:1,z:0}))});
for(const [label,input,motion] of [["BD",{press:["boost"]},"bd"],["Step",stick("left","left"),"step"],["shield",stick("down","up"),"shield"]]){
  test(label+" buffered on first hitstop tick resolves exactly once after 16 stopped ticks",()=>{
    const w=match(),[a]=w.f;
    if(motion!=="shield")assert.ok(a.begin("melee"));
    a.stop=16;
    let cancels=0;
    for(let i=0;i<=16;i++){
      w.tick([i===0?input:{},{}]);cancels+=w.events.filter(e=>e.type==="cancelSnap").length;
      if(i<16)assert.notEqual(a.mobility,motion);
    }
    assert.equal(a.mobility,motion);assert.equal(cancels,motion==="shield"?0:1);
    assert.equal(a.queue.size,0);
  });
}
test("hitstun suppresses buffered movement and normal hitstop grants no free shield cancel",()=>{
 for(const stunned of [true,false]){
  const w=match(),[a]=w.f;
  a.begin("special_shot");a.stop=16;if(stunned)a.stun=40;
  w.tick([stunned?{press:["boost"]}:stick("down","up"),{}]);
  for(let i=0;i<27;i++)w.tick([{},{}]);
  assert.notEqual(a.mobility,"shield");assert.notEqual(a.mobility,"bd");assert.equal(a.queue.size,0);
 }
});
test("half burst consumes proportional duration while only full gauge escapes stun",()=>{
 for(const [portion,stun,phase,active] of [[.49,0,"charging",false],[.5,0,"half",true],[.5,10,"half",false],[1,10,"full",true]]){
  const w=match(),[a]=w.f;a.aw=a.def.awaken_max*portion;a.stun=stun;
  assert.equal(energyPhase(a),phase);w.tick([{press:["awaken"]},{}]);assert.equal(!!a.awake,active);
  if(active){assert.equal(energyPhase(a),"active");assert.equal(a.awake,Math.round(a.def.awaken_duration_ticks*portion));assert.equal(a.aw,0);}
 }
});
test("victim chain uses actual HP loss and previous correction, distinct simultaneous announcements queue independently",()=>{
 const t=battleTelemetry(),w=match(),[attacker,a]=w.f;
 const hit=(n,lost,rate)=>t.observe({type:"hit",a,attacker,damage:90,hpLost:lost,comboHits:n,correction:rate},2);
 hit(1,90,100);hit(2,5,80);t.observe({type:"shieldBlock",a},2);t.observe({type:"awaken",a},2);
 assert.deepEqual([t.reads.get(0).hits,t.reads.get(0).damage,t.reads.get(0).rate],[2,95,80]);
 assert.equal(t.visible("contact",2).who,attacker.def.display_name);assert.equal(t.visible("contact",2).label,"FIRST STRIKE");assert.equal(t.visible("burst",2).label,"EX BURST!");
 assert.equal(t.visible("contact",75).label,"SHIELD GUARD!");hit(1,3,100);assert.equal(t.reads.get(0).damage,3);
});
test("main shot reticle pulses belong to the shooter and the exact target in a team fight",()=>{
 const hud=battleTelemetry(),[first,victim,ally,other]=match(["dual_k","rin","melody","caster_a"]).f;
 const hit={type:"hit",delivery:"shot",move:{move_id:"main_shot"},damage:12,comboHits:1};
 hud.observe({...hit,a:victim,attacker:first},18);
 hud.observe({...hit,delivery:"beam",a:victim,attacker:ally},19);
 hud.observe({...hit,type:"shieldBlock",a:other,attacker:first},20);
 assert.equal(hud.mainShotFrame(first.slot,victim.slot),18);
 assert.equal(hud.mainShotFrame(ally.slot,victim.slot),19);
 assert.equal(hud.mainShotFrame(first.slot,other.slot),-Infinity);
});
test("team damage trail holds, decays and accepts another knockout before it settles",()=>{
 const s={hp:6000,from:6000,at:0};assert.equal(costTrail(s,4000,100),6000);assert.equal(costTrail(s,4000,112),6000);
 const half=costTrail(s,4000,130);assert.equal(half,4500);assert.equal(costTrail(s,2000,130),half);
 assert.equal(costTrail(s,2000,200),2000);assert.equal(costTrail(s,6000,201),6000);
 assert.deepEqual([lockPhase(true,true),lockPhase(false,true),lockPhase(false,false)],["immune","engaged","search"]);
});
test("steady lens bounds a moving target and removes roll from every rendered frame",()=>{
 const camera=new PerspectiveCamera(),lens=camera.clone(),state={},old=new Quaternion();
 for(let t=0;t<100;t++){
   lens.quaternion.setFromEuler(new Euler(.1,1,.12,"YXZ"));lens.position.set(2,1,0);
   steadyLens(state,lens,camera,1/60,t===0,"steady");
   assert.ok(Math.abs(new Euler().setFromQuaternion(lens.quaternion,"YXZ").z)<1e-12);
   assert.ok(lens.quaternion.angleTo(old)*180/Math.PI<1.62);old.copy(lens.quaternion);
 }
});
test("shield sits forward and its impact ring expires; cancel burst geometries are shared",()=>{
 const first=buildGuardField(),second=buildGuardField(),w=match(),[a]=w.f;a.face.set(1,0,0);a.mobility="shield";
 placeGuardField(first,{},a,0,4,true);assert.ok(first.root.visible);assert.ok(first.root.position.x>a.pos.x);
 assert.equal(first.surface.geometry,second.surface.geometry);assert.equal(first.ripple.visible,false);
 first.hit=2;placeGuardField(first,{},a,4,4,true);assert.ok(first.ripple.visible);
 a.mobility="free";placeGuardField(first,{},a,15,4,true);assert.equal(first.root.visible,false);
 const event={type:"cancelSnap",a,pos:a.pos};const burst=buildEventBurst(event),other=buildEventBurst(event);
 assert.equal(burst.mesh.children.length,2);assert.equal(burst.mesh.children[0].geometry,other.mesh.children[0].geometry);
 assert.equal(tickEventBurst(burst,.2),false);
});
test("direction contacts follow the observing seat and hide cloaked secondary targets",()=>{
 const w=match(["dual_k","rin","melody","caster_a"]),[a,,friend,foe]=w.f,c=new PerspectiveCamera();c.updateMatrixWorld();
 a.pos.set(0,0,0);friend.pos.set(4,0,0);foe.pos.set(0,0,-5);const out=[];sampleWingContacts(out,w.f,a,c);
 assert.equal(out[0],2);assert.equal(out[1],0);foe.cloak=6;sampleWingContacts(out,w.f,a,c);assert.equal(out[1],-1);
});
test("three-frame knockout accent never appears in timeout ceasefire",()=>{
 const w=match(),[a,b]=w.f;b.hp=1;b.cost=b.def.cost;w.hit(a,b,a.kit.melee,"contact");w.tick([{},{}]);
 const ko=createFinishShot(w);assert.ok(ko.impactFrame);ko.advance(2/60);assert.ok(ko.impactFrame);ko.advance(1/60);assert.equal(ko.impactFrame,false);
 const timeout=match();timeout.frame=timeout.timeLimitFrames-1;timeout.tick([{},{}]);assert.equal(createFinishShot(timeout).impactFrame,false);
});

test("each simultaneous cut-in retains its own activation tier after both gauges empty",()=>{
  for(const portion of [.5,.999,1]){
    const w=match(),[a,b]=w.f;
    a.aw=a.def.awaken_max*portion;b.aw=b.def.awaken_max;
    w.tick([{press:["awaken"]},{press:["awaken"]}]);
    assert.deepEqual(w.burstCutIn.casts.map(c=>c.full),[portion===1,true]);
    assert.equal(a.aw,0);assert.equal(b.aw,0);
    w.tick();assert.equal(w.burstCutIn.casts[0].full,portion===1);
  }
});

test("armor and counter contacts keep distinct, full-size early crests with shared geometry",()=>{
  const [a]=match().f;
  const armor=buildEventBurst({type:"hit",kind:"armor",a,pos:a.pos});
  const counter=buildEventBurst({type:"counter",a,pos:a.pos});
  assert.notDeepEqual(armor.mesh.children.map(m=>m.name),counter.mesh.children.map(m=>m.name));
  const fronts=counter.mesh.children.filter(m=>m.name==="front");
  assert.equal(fronts.length,2);assert.equal(fronts[0].geometry,fronts[1].geometry);
  assert.ok(fronts.every(m=>m.scale.x>1.5 && m.material.vertexColors));
  assert.equal(buildEventBurst({type:"hit",kind:"light",a,pos:a.pos}),null);
});

test("finish slash clocks match when the same display time is split into different advances",()=>{
  const w=match(),[a,b]=w.f;b.hp=1;b.cost=b.def.cost;w.hit(a,b,a.kit.melee,"contact");w.tick([{},{}]);
  const first=createFinishShot(w),second=createFinishShot(w),position=b.pos.clone(),frame=w.frame;
  assert.equal(first.slashProgress,0);
  first.advance(.2);second.advance(.05);second.advance(.15);
  assert.equal(first.slashProgress,second.slashProgress);
  first.advance(.2);assert.equal(first.slashProgress,1);
  assert.deepEqual(b.pos,position);assert.equal(w.frame,frame);
});

test("a team damage share handles zero damage, assists, ties and scoring against another team",async()=>{
  const {resultRating}=await import("../web/result-board.js");
  const rows=[{team:0,damage:90,kills:1,mvp:true},{team:0,damage:10,kills:0},{team:1,damage:200,kills:0}];
  assert.deepEqual(rows.map(row=>resultRating(row,rows)),[{grade:"S",share:.9},{grade:"B",share:.1},{grade:"A",share:1}]);
  for(const row of rows)Object.assign(row,{damage:0,mvp:false});
  assert.ok(rows.every(row=>resultRating(row,rows).share===0 && resultRating(row,rows).grade==="B"));
  for(const row of rows.slice(0,2))Object.assign(row,{damage:20,mvp:true});
  assert.ok(rows.slice(0,2).every(row=>resultRating(row,rows).share===.5 && resultRating(row,rows).grade==="S"));
});

test("sustained awakening flames share the mesh and hide as soon as the actor leaves burst",async()=>{
  const {Group,Color}=await import("three");
  const {awakeningWake,placeAwakeningWake}=await import("../web/emissive-glow.js");
  const a={awakeningWake:awakeningWake(new Group()),auraDye:new Color(0x4ce3ff),glowAwake:true};
  const b=awakeningWake(new Group());
  assert.equal(a.awakeningWake.geometry,b.geometry);assert.notEqual(a.awakeningWake.material,b.material);
  placeAwakeningWake(a,200,4,true);
  assert.equal(a.awakeningWake.rotation.y,0);assert.ok(a.awakeningWake.visible);
  assert.ok(a.awakeningWake.material.color.equals(a.auraDye));
  a.glowAwake=false;placeAwakeningWake(a,201,4,true);assert.equal(a.awakeningWake.visible,false);
});

test("dash silhouettes prepare a coarse mesh before combat and freeze it once per launch",async()=>{
  const {Bone,SphereGeometry,Float32BufferAttribute,Group,MeshBasicMaterial,Skeleton,SkinnedMesh,Uint16BufferAttribute}=await import("three");
  const root=new Group(),model=new Group(),g=new SphereGeometry(1,120,80),count=g.attributes.position.count;
  const weights=new Float32Array(count*4);
  for(let i=0;i<count;i++)weights[i*4]=1;
  g.setAttribute("skinIndex",new Uint16BufferAttribute(new Uint16Array(count*4),4));
  g.setAttribute("skinWeight",new Float32BufferAttribute(weights,4));
  const skin=new SkinnedMesh(g,new MeshBasicMaterial()),bone=new Bone();
  skin.add(bone);skin.bind(new Skeleton([bone]));model.add(skin);root.add(model);
  const cur={model,root},fx=buildGuardField(cur),[a]=match().f;
  const ghost=cur.motionEcho.ghost, buffer=ghost.geometry.attributes.position;
  assert.ok(buffer.count < count/10);
  assert.ok(ghost.geometry.index.count < g.index.count/10);
  assert.equal(fx.echo.visible,false);
  a.mobility="bd";a.motionFrame=0;a.impulse.set(1,0,0);
  placeGuardField(fx,cur,a,10,1,false);
  const version=buffer.version;
  const first=buffer.getX(0);bone.position.x=1;
  placeGuardField(fx,cur,a,11,1,false);
  assert.equal(buffer.getX(0),first);assert.equal(buffer.version,version);assert.equal(ghost.count,2);
  a.stun=4;placeGuardField(fx,cur,a,12,1,false);assert.ok(!fx.echo.visible);
  a.stun=0;placeGuardField(fx,cur,a,20,4,false);
  assert.equal(cur.motionEcho.ghost,ghost);assert.equal(ghost.count,1);
  assert.ok(Math.abs(buffer.getX(0)-first-1)<1e-6);assert.equal(fx.echo.children.length,1);
  placeGuardField(fx,cur,a,21,4,true);assert.ok(!fx.echo.visible);
});
