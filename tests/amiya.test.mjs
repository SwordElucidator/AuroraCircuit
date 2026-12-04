import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Match,prepare,yellowLock,redReticle} from "../web/combat.js";
import {artsSupport} from "../web/amiya.js";
import {buildYingxiao,placeYingxiao} from "../web/yingxiao.js";
import {addOriginium,placeChimeraColumn} from "../web/originium-art.js";
import {buildSkillFx,placeSkillFx} from "../web/skill-fx.js";
import {Group,Matrix4,Vector3,Vector4} from "three";
import {loadRig} from "../scripts/character-rsi-rig.mjs";
import {poseFighter} from "../web/choreography.js";
import {startShield} from "../web/shield.js";
import {checkOwnership} from "../web/package-schema.js";
const json=path=>JSON.parse(readFileSync(new URL("../"+path,import.meta.url)));
const pack="assets/packages/arknights/";
const raw=json("assets/game-data.json");
raw.roster.ak_amiya=json(pack+"fighters/ak_amiya/moves.json");
const data=prepare(raw);
function match(range=12,terrain={}) {
  return new Match(data,["ak_amiya","rin"],{P1Spawn:[0,0,0],EnemySpawn:[range,0,0],radius:Math.max(85,range+20)},terrain);
}
function step(w,n) {
  const events=[];
  for(let i=0;i<n;i++){w.tick();events.push(...w.events.map(e=>({...e,tick:w.frame})));}
  return events;
}
test("bundled Arknights reserves both content IDs and the former EX package ID",()=>{
  const pkg={...json(pack+"package.json"),official:true};
  assert.ok(json("assets/packages/catalog.json").packages.includes("arknights"));
  assert.deepEqual(pkg.fighters,["ak_amiya","gi_lumine"]);assert.deepEqual(pkg.stages,["ak_chernobog","gi_mondstadt"]);
  assert.throws(()=>checkOwnership({...pkg,official:false},[pkg],true),/包 ID/);
  for(const key of ["fighters","stages"])
    assert.throws(()=>checkOwnership({...pkg,id:"other",fighters:[],stages:[],[key]:pkg[key]},[pkg]),/代号/);
});
test("eight fixed shards release in two interruptible volleys; the last knocks down",()=>{
  const w=match(),[a,b]=w.f;
  assert.ok(a.begin("special_shot"));const events=step(w,55);
  const fire=events.filter(e=>e.type==="fire"),hits=events.filter(e=>e.type==="hit");
  assert.deepEqual(fire.map(e=>e.tick-fire[0].tick),[0,0,0,0,12,12,12,12]);
  assert.equal(hits.length,8);assert.equal(b.def.hp_max-b.hp,214);assert.ok(b.down);
  assert.equal(a.arts.emotion,0);assert.equal(a.ammo.special_shot.n,1);
  const cut=match(),[caster,enemy]=cut.f;caster.begin("special_shot");step(cut,20);
  assert.ok(cut.hit(enemy,caster,enemy.kit.main_shot,"shot"));
  assert.equal(step(cut,80).filter(e=>e.type==="fire").length,0);
});
test("emotion is awarded per successful input, and Chimera keeps the sightline and spell lock",()=>{
  const w=match(),[a,b]=w.f;
  assert.equal(a.begin("special_melee"),false);
  a.begin("main_shot");const cast=a.move;step(w,42);
  assert.equal(a.arts.emotion,1);
  w.hit(a,b,cast,"shot");assert.equal(a.arts.emotion,1);
  a.begin("main_shot");startShield(b);w.hit(a,b,a.move,"shot");assert.equal(a.arts.emotion,1);
  const u=match(),[caster,target]=u.f;caster.arts.emotion=3;
  assert.ok(caster.begin("special_melee"));assert.equal(caster.arts.emotion,0);
  step(u,10);const {dir,pos,end}=caster.chimeraRay;
  const targetEye=target.pos.clone();targetEye.y+=1;
  const originalBearing=targetEye.sub(pos).normalize();target.pos.z+=9;
  step(u,20);const shot=u.weapons.find(s=>s.type==="bolt");
  assert.ok(shot.dir.distanceTo(dir)<1e-6);assert.ok(end.clone().sub(pos).normalize().dot(originalBearing)>.99999);
  assert.equal(caster.available("main_shot"),false);assert.equal(caster.available("melee"),true);
  step(u,61);assert.ok(caster.available("main_shot"));assert.equal(target.hp,target.def.hp_max);
});
test("ordinary and awakened main shots require a full cast per trigger and reload the empty magazine",()=>{
  for(const awakened of [false,true]){
    const w=match(),[a,b]=w.f,shots=[],hits=[];
    if(awakened) a.awake=350;
    for(let n=0;n<120;n++){
      w.tick([[0,13,20,40,80].includes(n)?{releaseShot:true}:{},{}]);
      for(const e of w.events){
        if(e.type==="fire") shots.push([n,e.move.startup_ticks]);
        if(e.type==="hit") hits.push({down:!!b.down,dv:b.dv,stun:b.stun});
      }
    }
    assert.deepEqual(shots,[[8,9],[48,9],[88,9]]);
    assert.deepEqual(hits,[{down:false,dv:50,stun:26},{down:true,dv:0,stun:0}]);
    if(!awakened) assert.equal(b.def.hp_max-b.hp,173);
    step(w,140);assert.equal(a.ammo.main_shot.n,3);
    for(let i=0;i<3;i++){w.tick([{releaseShot:true},{}]);step(w,36);}
    assert.equal(a.ammo.main_shot.n,0);
    step(w,135);assert.equal(a.ammo.main_shot.n,6);
  }
});
test("support lasts four seconds followed by five seconds before recast",()=>{
  const w=match(),[a]=w.f;
  w.tick([{press:["sub_shot"]},{}]);
  assert.ok(artsSupport(a));
  step(w,239);assert.ok(artsSupport(a));assert.equal(a.available("sub_shot"),false);
  step(w,1);assert.equal(artsSupport(a),false);
  step(w,299);assert.equal(a.available("sub_shot"),false);
  step(w,1);assert.ok(a.available("sub_shot"));assert.equal(a.ammo.sub_shot.n,1);
});
test("the small main shard and growing Chimera column follow the simulated projectile scale and tip",()=>{
  const group=new Group(),small=new Group(),matrix=new Matrix4();
  addOriginium(small,"originium",{});const geo=small.children[0].geometry;geo.computeBoundingBox();
  const size=geo.boundingBox.getSize(small.position).multiplyScalar(.28);
  assert.ok(size.z>.55 && size.z<.80 && size.x>.13 && size.x<.21);
  addOriginium(group,"originiumSpear",{radius:.7,m:{projectile_range_m:70}});
  const column=group.userData.chimeraColumn;
  for(const distance of [0,.37,2.8,20,100]){
    placeChimeraColumn(column,distance);
    let tail=-distance;
    for(let i=0;i<column.count;i++){
      column.getMatrixAt(i,matrix);
      const center=matrix.elements[14],half=matrix.elements[10]/2;
      assert.ok(Math.abs(center-half-tail)<1e-5);
      tail=center+half;
    }
    assert.ok(Math.abs(tail)<1e-5);
  }
});
test("chant fixes its sight on F3, fires on F6 beyond normal range and roots the caster",()=>{
  const w=match(90),[a,b]=w.f;
  assert.equal(redReticle(a,b),false);w.tick([{press:["sub_shot"]},{}]);assert.ok(redReticle(a,b));
  step(w,15);w.tick([{releaseShot:true},{}]);
  for(let f=1;f<6;f++){
    assert.equal(w.weapons.some(s=>s.type==="bolt"),false,"F"+f);
    assert.equal(a.ammo.main_shot.n,6);w.tick();
  }
  const shot=w.weapons.find(s=>s.type==="bolt");
  assert.equal(shot.m.aim_commit_tick,3);assert.equal(shot.m.startup_ticks,6);assert.equal(shot.speed,145);assert.equal(shot.m.down_value,100);assert.equal(a.ammo.main_shot.n,5);
  assert.equal(a.move.supportShot,true);const cast=a.move;
  for(let i=0;i<23;i++){
    w.tick([{press:["boost","step","special_shot"],x:1},{}]);assert.equal(a.move,cast);
  }
  step(w,18);assert.equal(b.def.hp_max-b.hp,100);assert.ok(b.down);assert.equal(redReticle(a,b),false);
  while(b.down) w.tick();
  assert.equal(b.wake,72);
  for(let f=1;f<=72;f++) {assert.equal(redReticle(a,b),false);w.tick();}
  assert.equal(b.wake,0);
  assert.equal(redReticle(a,b),a.time<a.arts.chantUntil);
  step(w,250);assert.equal(redReticle(a,b),false);
  assert.equal(a.kit.main_shot.startup_ticks,9);
});
test("Chimera protects through release and each distinct knockdown restores exactly one Emotion",()=>{
  const w=match(),[a,b]=w.f;a.arts.emotion=3;a.begin("special_melee");
  const hit={...b.kit.main_shot,down_value:100};
  for(let n=0;n<=30;n++){assert.ok(yellowLock(a));assert.equal(w.hit(b,a,hit,"shot"),false);w.tick();}
  assert.equal(yellowLock(a),false);assert.ok(w.hit(b,a,hit,"shot"));assert.equal(a.arts.emotion,1);
  assert.equal(w.hit(b,a,hit,"shot"),false);assert.equal(a.arts.emotion,1);
});
test("side special fires a strafing volley and back Chimera pays for three divergent lances",()=>{
  for(const side of [-1,1]){
    const w=match(),[a]=w.f;const z=a.pos.z;
    assert.ok(a.begin("special_shot",undefined,a.face.clone().set(0,0,side)));
    assert.equal(a.move.variant,"artsCrossfire");const fire=step(w,34).filter(e=>e.type==="fire");
    assert.deepEqual(fire.map(e=>e.tick-fire[0].tick),[0,0,0,0,12,12,12,12]);assert.ok((a.pos.z-z)*side>2.2);assert.equal(a.ammo.special_shot.n,1);
  }
  const w=match(),[a,b]=w.f;const axis=a.pos.clone().sub(b.pos).normalize();
  assert.equal(a.begin("special_melee",undefined,axis),false);a.arts.emotion=3;
  assert.ok(a.begin("special_melee",undefined,axis));assert.equal(a.move.variant,"chimeraFan");
  step(w,19);const shots=w.weapons.filter(s=>s.type==="bolt");
  assert.equal(shots.length,3);assert.ok(shots[0].dir.dot(shots[2].dir)<.85);assert.equal(a.arts.emotion,0);
});
test("neutral and side special share two usable stocks with a per-round reload",()=>{
  const w=match(35),[a]=w.f;
  w.tick([{press:["special_shot"]},{}]);step(w,70);assert.equal(a.ammo.special_shot.n,1);
  assert.ok(a.begin("special_shot",undefined,new Vector3(0,0,1)));
  step(w,45);assert.equal(a.ammo.special_shot.n,0);assert.equal(a.available("special_shot"),false);
  const stock=a.ammo.special_shot;
  step(w,a.kit.special_shot.ammo_recover_ticks-stock.reload-1);assert.equal(stock.n,0);
  step(w,1);assert.equal(stock.n,1);assert.ok(a.available("special_shot"));
});
test("charged Emotion Flare fires five distinct bearings and stays live through an inertia jump",()=>{
  for(const jump of [false,true]){
    const w=match(30),[a,b]=w.f, release=[],offsets=[];
    for(let i=0;i<62;i++)w.tick([{held:{main_shot:true}},{}]);
    if(jump){
      w.tick([{z:1,press:["boost"],held:{main_shot:true,boost:true}},{}]);
      for(let i=0;i<7;i++)w.tick([{z:1,held:{main_shot:true,boost:true}},{}]);
    }
    w.tick([{releaseShot:true,held:jump?{boost:true}:{}},{}]);
    assert.equal(a.move.variant,"emotionFlare");
    for(let n=0;n<76;n++){
      w.tick([jump && n===5?{press:["jump"]}:{},{}]);
      if(jump && n===5){assert.equal(a.mobility,"inertiaJump");assert.ok(a.vel.y>8 && a.vel.z>1);}
      for(const e of w.events.filter(e=>e.type==="fire")){
        release.push(w.frame);
        const bolt=w.weapons.find(s=>s.type==="bolt" && s.index===e.index);
        const distance=(b.pos.x-e.pos.x)/bolt.dir.x;
        offsets.push(e.pos.z+distance*bolt.dir.z-b.pos.z);
      }
    }
    assert.deepEqual(release.map(f=>f-release[0]),[0,4,8,12,16]);
    assert.ok(Math.min(...offsets)<-1 && Math.max(...offsets)>1);
    assert.equal(a.arts.emotion,1);
  }
});
test("the V2 casting arm reaches along the shot on the normal, charged and Chimera release frames",async()=>{
  const cur=await loadRig("ak_amiya",pack+"fighters/ak_amiya/models/standard/ak_amiya.glb");
  for(const move of ["main_shot","charge_shot","special_shot","special_melee"]){
    const w=match(16),[a]=w.f;a.arts.emotion=3;a.begin(move);
    for(let i=0;i<=a.kit[move].startup_ticks+a.kit[move].active_ticks;i++){
      w.tick();cur.root.position.copy(a.pos);poseFighter(cur,a);
      const fire=w.events.find(e=>e.type==="fire");
      if(!fire)continue;
      const [arm,fore]=cur.rig.limbs;
      const wrist=fore.tip.getWorldPosition(new Vector3());
      const ray=wrist.clone().sub(arm.bone.getWorldPosition(new Vector3()));
      assert.ok(ray.length()/(arm.length+fore.length)>.98,move+" elbow extension");
      const shot=w.weapons.find(s=>s.type==="bolt" && s.index===fire.index);
      if(shot) assert.ok(ray.normalize().dot(shot.dir)>.94,move+" aim direction");
    }
  }
});
test("the palm tell follows the striking hand and the Chimera crest clears between casts",()=>{
  const root=new Group(), fx=buildSkillFx("ak_amiya");
  const limbs=Array.from({length:6},()=>({tip:new Group()}));
  limbs[1].tip.position.x=-.4;limbs[5].tip.position.x=.4;
  root.add(fx.root,limbs[1].tip,limbs[5].tip);
  const cur={root,rig:{id:"ak_amiya",limbs},skillFx:fx,palette:{skillRim:{value:new Vector4()}},gear:[],muzzles:[]};
  const w=match(1.4),[a]=w.f;
  function draw(){placeSkillFx(cur,a,{},w);}
  a.arts.emotion=3;a.begin("melee");step(w,9);draw();
  assert.ok(fx.palmTrace.group.visible && fx.palmTrace.group.position.x>0);
  assert.equal(fx.glint.visible,false);
  assert.equal(fx.artsCrystals[0].material.color.getHex(),0x665064);
  for(let i=0;i<40 && (!a.confirmedMelee() || a.stop);i++)w.tick();
  assert.ok(a.begin("melee_2"));step(w,4);draw();
  assert.ok(fx.palmTrace.group.visible && fx.palmTrace.group.position.x<0);
  step(w,75);draw();assert.equal(fx.palmTrace.group.visible,false);
  let spread;
  for(const fan of [false,true]){
    a.arts.emotion=3;
    assert.ok(a.begin("special_melee",undefined,fan ? a.face.clone().negate() : undefined));
    step(w,a.move.startup_ticks-1);draw();
    const {crest,rings}=fx.artsField;
    assert.ok(crest.root.visible && crest.root.position.z<0);
    assert.ok(rings.every(ring=>!ring.visible));
    assert.equal(fx.glint.visible,false);
    const opening=crest.wings[1].wing.position.x;
    if(fan)assert.ok(opening>spread);
    spread=opening;
    step(w,75);a.arts.chantUntil=a.time+2;draw();
    assert.equal(crest.root.visible,false);
    assert.ok(rings.every(ring=>ring.visible));
  }
});
test("the palm string requires contact at each link and only the third palm knocks down",()=>{
  const w=match(1.5),[a,b]=w.f;
  assert.ok(a.begin("melee"));assert.equal(a.begin("melee_2"),false);
  for(let i=0;i<40 && (!a.confirmedMelee() || a.stop);i++) w.tick();
  assert.ok(a.begin("melee_2"));assert.equal(a.begin("melee_3"),false);
  for(let i=0;i<40 && (!a.confirmedMelee() || a.stop);i++) w.tick();
  assert.equal(b.down,0);assert.ok(a.begin("melee_3"));step(w,36);
  assert.equal(b.def.hp_max-b.hp,144);assert.ok(b.down);
});
test("Yingxiao keeps its steel point, heats the spine on draw and sheds sparks only on a stroke",()=>{
  const hand=new Group(),fire=buildYingxiao(hand),other=buildYingxiao(new Group());
  const steel=hand.getObjectByName("YingxiaoSteel");
  steel.geometry.computeBoundingBox();
  assert.ok(Math.abs(steel.geometry.boundingBox.max.y-2.275)<1e-5);
  const w=match(9),[a]=w.f;a.awake=400;a.begin("ultimate");
  const u=fire.material.uniforms;
  const strokes=new Set();
  let held=0;
  for(let i=0;i<210;i++){
    const frozen=a.stop,clock=u.clock.value;
    w.tick();
    placeYingxiao(fire,a);
    if(!fire.visible) continue;
    if(a.frame<a.move.startup_ticks)assert.equal(u.stroke.value,0);
    if(u.stroke.value>0)strokes.add(a.move.swordBeat);
    if(frozen){assert.equal(u.clock.value,clock);held++;}
  }
  assert.deepEqual([...strokes],[1,2,3,4,5,6,7,8,9,10]);
  assert.ok(held>0);
  assert.equal(fire.visible,false);
  assert.equal(u.heat.value,0);
  assert.equal(other.material.uniforms.clock.value,0);
});
test("shadow sword confirms ten hits for 303 and armors only the entry",()=>{
  const w=match(9),[a,b]=w.f;a.awake=400;assert.ok(a.begin("ultimate"));
  step(w,21);assert.equal(a.frame,21);
  const incoming={...b.kit.main_shot,damage:15,down_value:2};
  assert.ok(w.hit(b,a,incoming,"shot"));assert.ok(a.hp<a.def.hp_max);
  assert.equal(a.stun,0);assert.equal(a.move.swordBeat,1);
  const hits=step(w,180).filter(e=>e.type==="hit");
  assert.deepEqual(hits.map(e=>e.move.swordBeat),[1,2,3,4,5,6,7,8,9,10]);
  assert.equal(b.def.hp_max-b.hp,303);
  for(const route of ["guard","step","wall","hardDown","interrupt"]){
    const terrain=route==="wall"?{slide:(_old,pos)=>{pos.x=Math.min(pos.x,3);}}:{};
    const m=match(9,terrain),[caster,target]=m.f;caster.awake=400;caster.begin("ultimate");step(m,21);
    if(route==="guard") startShield(target);
    if(route==="step") target.pos.z=7;
    if(route==="hardDown") m.hit(target,caster,{...incoming,down_value:100},"shot");
    if(route==="interrupt"){
      while(caster.move?.swordBeat===1)m.tick();
      assert.equal(caster.move?.swordBeat,2);
      assert.ok(m.hit(target,caster,incoming,"shot"));assert.equal(caster.move,null);
    }
    const rest=step(m,100);
    assert.equal(rest.filter(e=>e.type==="hit" && e.a===caster).length,0,route);
    if(route!=="interrupt")assert.equal(target.hp,target.def.hp_max,route);
  }
});
