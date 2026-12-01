import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {Match,prepare,v,canAimAt,redReticle,yellowLock} from "../web/combat.js";
import {advanceWeapons,dispatch} from "../web/weapons.js";
import {startShield} from "../web/shield.js";
import {ArenaTerrain} from "../web/arena-terrain.js";
import {moveSpeed} from "../web/locomotion.js";
import {expressionPose} from "../web/hurt-face.js";
import {fighterLine} from "../web/fighter-audio.js";
import {MEPE_RELOAD,MEPE_TICKS} from "../web/noel.js";

const read=p=>readFileSync(new URL("../"+p,import.meta.url));
const json=p=>JSON.parse(read(p));
const data=prepare(json("assets/game-data.json"));
const scene=(distance=22,height=0,terrain={})=>new Match(data,["noel","noel"],{P1Spawn:[0,height,0],EnemySpawn:[distance,height,0],radius:100},terrain);
function model(file) {
  const bytes=read(file),size=bytes.readUInt32LE(12),doc=JSON.parse(bytes.subarray(20,20+size));
  function view(i) {
    const v=doc.bufferViews[i],at=28+size+(v.byteOffset??0);
    return bytes.subarray(at,at+v.byteLength);
  }
  const p=doc.meshes[0].primitives[0];
  const stream=(i,C)=>{const b=view(doc.accessors[i].bufferView);return new C(b.buffer,b.byteOffset,b.length/C.BYTES_PER_ELEMENT)};
  return {doc,p,view,stream};
}

test("Noel's shipped skin retains the native atlas, detached grip, closed islands and four normalized influences",()=>{
  const {doc,p,view,stream}=model("assets/fighters/noel.glb");
  const stats=json("media/rsi-noel/model/topology.json");
  const names=doc.skins[0].joints.map(n=>doc.nodes[n].name),pos=stream(p.attributes.POSITION,Float32Array);
  const joints=stream(p.attributes.JOINTS_0,Uint16Array),weights=stream(p.attributes.WEIGHTS_0,Float32Array);
  const raw=view(p.extras.sourceIslandBuffer),parts=new Uint16Array(raw.buffer,raw.byteOffset,raw.length/2);
  const indices=stream(p.indices,Uint32Array),png=view(doc.images[0].bufferView);
  assert.equal(names.length,24);assert.equal(doc.meshes[0].primitives.length,1);
  assert.ok(indices.length/3>=70000 && indices.length/3<=160000);
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[4096,4096]);
  const present=new Set(parts),weld=new Map(),remap=[],edgeCounts=new Map();
  for(const island of stats.swordIslands)assert.equal(present.has(island),false);
  const locks=new Map([[25,"RightHand"],[111,"LeftHand"],[33,"Head"],[146,"Head"],[32,"RightForeArm"]]);
  for(let i=175;i<=181;i++)locks.set(i,"Hips");
  for(let i=0;i<parts.length;i++){
    const xyz=pos.subarray(3*i,3*i+3),key=parts[i]+"/"+xyz.join(",");
    if(!weld.has(key))weld.set(key,weld.size);
    remap.push(weld.get(key));
    let sum=0;
    for(let j=0;j<4;j++){
      const w=weights[4*i+j];sum+=w;
      if(w>0 && locks.has(parts[i]))assert.equal(names[joints[4*i+j]],locks.get(parts[i]));
      if(w>.001 && xyz[1]<.1 && /Foot|ToeBase/.test(names[joints[4*i+j]]))
        assert.ok(names[joints[4*i+j]].startsWith(xyz[0]<-.018?"Right":"Left"));
    }
    assert.ok(Math.abs(sum-1)<1e-5);
  }
  for(let i=0;i<indices.length;i+=3){
    const tri=indices.subarray(i,i+3);
    for(let j=0;j<3;j++){
      const a=remap[tri[j]],b=remap[tri[(j+1)%3]];
      if(a===b)continue;
      const key=Math.min(a,b)*weld.size+Math.max(a,b);
      edgeCounts.set(key,(edgeCounts.get(key)||0)+1);
    }
  }
  assert.equal([...edgeCounts.values()].filter(n=>n===1).length,0);
  assert.ok(model("media/rsi-noel/model/rapier.glb").doc.accessors.some(a=>a.count>100));
  const lod=read("assets/fighters/noel.lod"),entries=JSON.parse(lod.subarray(4,4+lod.readUInt32LE(0)));
  assert.ok(entries[0].levels.length>0 && entries[0].protectedVertices>100);
  assert.equal(gunzipSync(read("assets/fighters/noel.weave")).subarray(0,4).toString(),"WRB2");
});
test("roster preparation is idempotent and eight moves retain the 2000-cost flight envelope",()=>{
  const d=prepare(data).roster.noel;
  assert.equal(d,data.roster.noel);
  assert.deepEqual([d.display_name,d.cost,d.hp_max,d.boost_max,d.move_speed_ground,d.move_speed_air,d.awaken_type,d.awaken_max,d.awaken_duration_ticks],
    ["Noel · 诺艾尔",2000,1590,248,5.55,6.45,"assault",100,600]);
  assert.equal(Object.keys(d.moves).length,8);
  for(const slot of Object.keys(d.moves)){const [a]=scene().f;assert.ok(a.begin(slot),slot)}
  assert.equal(d.moves.main_shot.ammo_max,6);
  for(const key of ["sub_shot","special_shot","special_melee"])assert.ok(d.moves.main_shot.cancel_routes.includes(key));
});
test("twin VSBR bolts leave separate barrels, slide with the input, penetrate a shield and can be stepped",()=>{
  for(const mode of ["shield","awakened","step","slide"]){
    const w=scene(27),[a,b]=w.f;let ports,launchZ;
    if(mode==="shield"||mode==="awakened")startShield(b);
    if(mode==="awakened")b.awake=400;
    for(let i=0;i<78;i++){
      const dodge=mode==="step" && (i===17||i===19);
      w.tick([i?{}:{press:["sub_shot"],subAxis:mode==="slide"?{x:0,z:1}:{}},
        dodge?{z:1,directionTaps:[{id:"right",x:0,z:1}]}:{held:{up:true}}]);
      if(!ports && w.weapons.length===2){ports=w.weapons.map(s=>s.pos.clone());launchZ=a.pos.z}
    }
    assert.ok(ports && ports[0].distanceTo(ports[1])>.7);
    const landed = mode==="shield" || mode==="slide";
    assert.equal(b.hp<b.def.hp_max,landed,mode);
    assert.equal(b.down>0,landed,mode);
    if(mode==="slide")assert.ok(launchZ>.25);
  }
});
test("Noel's paired cannon catches a 54 m overheat landing before the defender can step",()=>{
  const w=scene(54),[a,b]=w.f;
  b.pos.y=.3;b.vel.y=-3;b.ground=false;b.boost=0;b.hot=true;
  let landed=false, lockedBolts=0;
  for(let frame=0;frame<75 && !b.down;frame++){
    const evade=landed && !b.land ? {z:1,press:["step"]} : {};
    w.tick([frame?{}:{press:["sub_shot"]},evade]);
    if(w.events.some(e=>e.type==="land" && e.a===b))landed=true;
    if(w.events.some(e=>e.type==="fire" && e.a===a))
      lockedBolts=w.weapons.filter(s=>s.m===a.kit.sub_shot && s.locked).length;
  }
  assert.equal(lockedBolts,2);
  assert.ok(landed && b.land>0 && b.down>0);
  assert.equal(a.hitCount,2);
});
test("the active spin guards its frontal 140 degrees and loses to flank, melee, blast and piercing fire",()=>{
  for(const [angle,delivery,extra,blocked] of [[0,"beam",{},true],[68,"shot",{},true],[72,"shot",{},false],
    [180,"beam",{},false],[0,"contact",{},false],[0,"field",{},false],[0,"shot",{blast_ticks:12},false],[0,"beam",{piercesGuard:true},false]]){
    const w=scene(5),[a,b]=w.f;
    a.begin("special_shot");a.frame=a.move.startup_ticks+2;
    const t=angle*Math.PI/180;
    assert.equal(w.hit(b,a,{...b.kit.main_shot,...extra},delivery,v(-Math.cos(t),0,Math.sin(t))),!blocked);
    assert.equal(a.hp===a.def.hp_max,blocked);
  }
});
test("the clone rush breaks incoming guidance and prevents fresh red locks until recovery ends",()=>{
  const w=scene(25),[a,b]=w.f;
  dispatch(w,b,a,b.kit.main_shot);const old=w.weapons[0],heading=old.dir.clone();
  assert.ok(old.locked);assert.ok(redReticle(b,a));
  old.pos.z+=12; // Keep the old shot off the rush lane so we can observe the entire cast.
  w.tick([{press:["special_melee"]}]);
  assert.equal(old.locked,false);assert.ok(old.dir.distanceTo(heading)<1e-7);
  const m=a.move,probes=[1,m.startup_ticks+4,m.startup_ticks+m.active_ticks+1];
  const observed=[];
  for(let i=0;i<100 && a.move===m;i++){
    assert.equal(yellowLock(a),false);assert.equal(redReticle(b,a),false);
    assert.equal(canAimAt(b,a,b.kit.main_shot),false);
    assert.equal(redReticle(a,b),true);
    if(probes.includes(a.frame)){
      dispatch(w,b,a,b.kit.main_shot);
      assert.equal(w.weapons.pop().locked,false);
      observed.push(a.frame);
    }
    w.tick();
  }
  assert.deepEqual(observed,probes);assert.equal(a.move,null);
  assert.ok(a.mepeTicks>0 && moveSpeed(a)>a.def.move_speed_ground);
  assert.ok(redReticle(b,a));dispatch(w,b,a,b.kit.main_shot);assert.ok(w.weapons.at(-1).locked);
  assert.equal(old.locked,false);
});
test("both opponents lose the lock during hitstop and regain it immediately on cancellation or a physical hit",()=>{
  for(const exit of ["cancel","hit"]){
    const w=new Match(data,Array(4).fill("noel"),{P1Spawn:[0,0,0],EnemySpawn:[15,0,0],radius:100});
    const [a,b,ally,other]=w.f;
    assert.ok(a.begin("special_melee"));a.stop=2;w.tick();
    for(const enemy of [b,other]){
      assert.equal(redReticle(enemy,a),false);assert.ok(redReticle(enemy,ally));
    }
    if(exit==="hit"){
      assert.ok(w.hit(b,a,b.kit.main_shot,"shot",v(-1,0,0)));
      assert.ok(a.hp<a.def.hp_max && !a.move);
    }else{
      // Use the real weapon-cancel input at the authored recovery window.
      b.pos.z+=24;
      while(a.frame<a.move.cancel_window_start)w.tick();
      w.tick([{press:["sub_shot"]}]);
      assert.equal(a.move?.move_id,"sub_shot");
    }
    for(const enemy of [b,other])assert.ok(redReticle(enemy,a));
  }
});
test("MEPE expires before recharging, death resets heat and a rematch starts with one fresh use",()=>{
  const w=scene(52),[a]=w.f;
  w.tick([{press:["special_melee"]}]);const ammo=a.ammo.special_melee;
  for(let i=1;i<a.move.startup_ticks;i++)w.tick();
  for(let i=1;i<MEPE_TICKS;i++)w.tick();
  assert.equal(a.mepeTicks,1);assert.equal(ammo.reload,0);assert.equal(ammo.n,0);
  a.awaken();assert.equal(a.ammo.special_melee,ammo);assert.equal(a.available("special_melee"),false);
  w.tick();assert.equal(a.mepeTicks,0);
  for(let i=1;i<MEPE_RELOAD;i++)w.tick();assert.equal(ammo.n,1);
  w.tick([{press:["special_melee"]}]);for(let i=1;i<a.move.startup_ticks;i++)w.tick();
  a.hp=0;w.tick();assert.equal(a.mepeTicks,0);assert.equal(ammo.n,0);assert.equal(a.rushClones,null);
  assert.equal(scene().f[0].ammo.special_melee.n,1);
});
test("both seats can land four separate clone contacts and Noel's thrust for a five-hit knockdown",()=>{
  for(const slot of [0,1])for(const height of [0,6]){
    const w=scene(15,height),a=w.f[slot],b=w.f[1-slot],hits=[];
    const input=[{},{}];input[slot]={press:["special_melee"]};w.tick(input);
    for(let i=0;i<86;i++){
      w.tick();
      for(const e of w.events)if(e.type==="hit")hits.push(e);
      if(a.move?.variant==="mepe" && a.frame<a.move.startup_ticks+a.move.active_ticks) {
        for(const clone of a.rushClones) assert.ok(clone.pos.clone().sub(a.pos).dot(a.face)>0);
      }
      if(a.frame===a.kit.special_melee.startup_ticks) {
        assert.equal(new Set(a.rushClones.map(c=>c.pos.z.toFixed(1))).size,4);
        assert.equal(a.ammo.special_melee.n,0);
      }
    }
    assert.deepEqual(hits.map(e=>e.move.variant),["mepe","kittenStrike","kittenStrike","kittenStrike","kittenStrike"]);
    assert.equal(a.stats.damage,241);assert.equal(b.hp,b.def.hp_max-241);assert.ok(b.down>0);
  }
});
test("the two inner cats catch an incoming rifle round on the center line and finish the rush",()=>{
  for(const slot of [0,1]) {
    const w=scene(15),a=w.f[slot],enemy=w.f[1-slot],blocks=[];
    const input=[{},{}];input[slot]={press:["special_melee"]};
    dispatch(w,enemy,a,enemy.kit.main_shot);
    for(let i=0;i<110;i++) {
      w.tick(i===0 ? input : []);
      for(const e of w.events.filter(e=>e.type==="wardImpact" && e.a===a)) {
        blocks.push(e);
        assert.ok(e.pos.clone().sub(a.pos).dot(a.face)>0);
      }
    }
    assert.equal(blocks.length,1);assert.equal(a.hp,a.def.hp_max);
    assert.equal(a.hitCount,5);assert.equal(enemy.hp,enemy.def.hp_max-241);
  }
});

test("each cat intercepts a shot on its own lane without screening allies or an exposed pilot",()=>{
  for(const lane of [-2,-1,1,2,"ally","rear","gap","pierce","faded","cancel"]) {
    const w=new Match(data,["noel","noel","noel","noel"],{P1Spawn:[0,0,0],EnemySpawn:[40,0,0],radius:100});
    const [a,b,ally]=w.f;
    w.tick([{press:["special_melee"]}]);
    const m=a.move;
    while(a.frame<m.startup_ticks) w.tick();
    if(lane==="faded") while(a.mepeTicks) w.tick();
    const shooter=lane==="ally" ? ally : b;
    if(lane==="cancel") {
      while(a.frame<m.cancel_window_start) w.tick();
      w.tick([{press:["sub_shot"]}]);assert.equal(a.move.move_id,"sub_shot");
    }
    const clone=a.rushClones?.find(c=>lane==="cancel" ? c.role==="guard" : c.lane===lane);
    const center=clone?.pos ?? a.pos, fromRear=lane==="rear";
    dispatch(w,shooter,shooter.opponent,{...shooter.kit.main_shot,piercesGuard:lane==="pierce"});
    const shot=w.weapons.at(-1);
    shot.pos.copy(center).add(v(fromRear ? -8 : 8,1,lane==="gap" ? 2.1 : 0));
    shot.dir.set(fromRear ? 1 : -1,0,0);shot.speed=1200;shot.locked=false;
    advanceWeapons(w);
    assert.equal(!!shot.absorbed,!!clone,String(lane));
    if(clone) {
      assert.ok(!w.weapons.includes(shot));
      const nose=shot.pos.clone().addScaledVector(shot.dir,shot.front);
      assert.ok(nose.distanceTo(center.clone().add(v(0,1,0)))<=shot.radius+.70+.001);
    }
    assert.equal(a.hp<a.def.hp_max,["rear","pierce","faded"].includes(lane),String(lane));
  }
});

test("the left escort fires O twice and the right escort casts K twice on the U clock for either pilot",()=>{
  for (const slot of [0,1]) {
    const w=scene(45),a=w.f[slot],b=w.f[1-slot];
    const input=press=>w.f.map(p=>p===a ? {press:[press]} : {});
    w.tick(input("special_melee"));
    while (a.rushClones.length===4) w.tick();
    const [spin,guard,gun]=a.rushClones;
    assert.deepEqual(a.rushClones.map(c=>c.role),["spin","guard","gun"]);
    let volleys=0,spins=0,shots=0;
    const lateGuard=()=>{
      dispatch(w,b,a,b.kit.main_shot);
      const shot=w.weapons.at(-1);
      shot.pos.copy(a.pos).addScaledVector(a.face,8);shot.pos.y++;
      shot.dir.copy(a.face).negate();shot.speed=1200;shot.locked=false;
      advanceWeapons(w);
      return !!shot.absorbed;
    };
    while(a.mepeTicks>1) {
      w.tick(a.mepeTicks===265 ? input("main_shot") : []);
      const left=v(a.face.z,0,-a.face.x);
      for (const e of w.events.filter(e=>e.a===a)) {
        if (e.type==="fire" && e.move.variant==="vsbrPair") {
          shots++;
          if(e.index===0) volleys++;
          assert.ok(gun.pos.clone().sub(a.pos).dot(left)>2.5);
          assert.ok(e.pos.clone().sub(a.pos).dot(left)>1.3);
          assert.ok(e.pos.distanceTo(gun.pos)<2);
        }
        if (e.type==="active" && e.move.variant==="saberSpin") {
          spins++;
          assert.ok(e.pos.clone().sub(a.pos).dot(left)<-2);
          assert.ok(e.pos.distanceTo(spin.pos)<2);
        }
      }
      assert.ok(guard.pos.clone().sub(a.pos).dot(a.face)>1.9);
      assert.equal(a.ammo.special_melee.reload,0);
    }
    assert.deepEqual([volleys,shots,spins],[2,4,2]);
    assert.equal(a.ammo.sub_shot.n,a.kit.sub_shot.ammo_max);
    assert.equal(a.ammo.special_shot.n,a.kit.special_shot.ammo_max);
    assert.ok(lateGuard());
    w.tick();
    assert.equal(a.rushClones,null);assert.equal(a.ammo.special_melee.reload,1);
    assert.equal(lateGuard(),false);assert.ok(a.hp<a.def.hp_max);
  }
});

test("the escort's sword shield advances from its flank, intercepts a frontal shot and deals a single contact",()=>{
  const w=scene(48),[a,b]=w.f;
  w.tick([{press:["special_melee"]}]);
  let spin;
  while (!spin?.move) {
    w.tick();
    spin=a.rushClones.find(c=>c.role==="spin");
  }
  b.pos.copy(spin.pos).addScaledVector(a.face,8);b.pos.y=0;
  while (spin.frame<spin.move.startup_ticks) w.tick();
  dispatch(w,b,a,b.kit.main_shot);
  const shot=w.weapons.at(-1);
  shot.pos.copy(spin.pos).addScaledVector(spin.face,3);shot.pos.y++;
  shot.dir.copy(spin.face).negate();shot.speed=360;shot.locked=false;
  advanceWeapons(w);assert.ok(shot.absorbed);
  const start=spin.pos.clone(),hp=b.hp;
  let hits=0;
  while (spin.move) {
    w.tick();
    hits+=w.events.filter(e=>e.type==="hit" && e.a===b && e.move.variant==="saberSpin").length;
  }
  assert.equal(hits,1);assert.equal(b.hp,hp-a.kit.special_shot.damage);
  assert.ok(spin.pos.distanceTo(start)>2);assert.equal(a.stop,0);
});

test("a sniper tracer ends on the leading cats and hits a teammate standing ahead of them first",()=>{
  for(const guarded of [true,false]) {
    const w=new Match(data,["noel","mecha_s","noel","rin"],{P1Spawn:[0,0,0],EnemySpawn:[30,0,0],radius:100});
    const [a,b,ally]=w.f;
    a.pos.set(0,0,0);b.pos.set(30,0,0);ally.pos.set(guarded ? -6 : 6,0,0);
    a.face.set(1,0,0);b.face.set(-1,0,0);b.opponent=a;
    w.tick([{press:["special_melee"]}]);dispatch(w,b,a,b.kit.special_melee);
    advanceWeapons(w);
    const tracer=w.events.find(e=>e.type==="tracer" && e.a===b);
    assert.ok(tracer);
    assert.equal(w.events.some(e=>e.type==="wardImpact" && e.a===a),guarded);
    assert.equal(ally.hp<ally.def.hp_max,!guarded);assert.equal(a.hp,a.def.hp_max);
    assert.ok(guarded ? tracer.end.x>0 && tracer.end.x<4 : tracer.end.x>=6);
  }
});
test("the rush can be guarded, sidestepped, screened by cover or interrupted before release",()=>{
  for(const mode of ["shield","step","wall","interrupt","range"]){
    const terrain=mode==="wall" ? new ArenaTerrain().setStage({cover:[[5,0,2,18,5]],crossings:[]}) : {};
    const w=scene(mode==="range"?35:14,0,terrain),[a,b]=w.f;
    if(mode==="shield")startShield(b);
    for(let i=0;i<85;i++){
      if(mode==="interrupt" && i===3)w.hit(b,a,b.kit.main_shot,"shot");
      const dodge=mode==="step" && i>=10?{z:1,press:i===10?["step"]:[]}: {};
      w.tick([i?{}:{press:["special_melee"]},mode==="shield"?{held:{up:true}}:dodge]);
    }
    assert.equal(b.hp,b.def.hp_max,mode);assert.equal(a.hitCount,0,mode);
    if(mode==="interrupt"){
      assert.equal(a.ammo.special_melee.n,1);assert.equal(a.rushClones,null);
    }
    if(mode==="wall")assert.ok(a.rushClones.every(c=>c.pos.x<5));
  }
});
test("a flanking clone can clip the second opponent without damaging a teammate on the same lane",()=>{
  const w=new Match(data,["noel","rin","noel","rin"],{P1Spawn:[0,0,0],EnemySpawn:[15,0,0],radius:100});
  const [a,b,ally,flank]=w.f;
  a.pos.set(0,0,0);b.pos.set(15,0,0);
  flank.pos.set(7,0,3.5);ally.pos.copy(flank.pos);
  for(let i=0;i<86;i++)w.tick([i?{}:{press:["special_melee"]}]);
  assert.equal(b.def.hp_max-b.hp,241);assert.equal(flank.def.hp_max-flank.hp,53);
  assert.equal(a.rushClones.filter(clone=>clone.victims.has(flank.slot)).length,1);
  assert.equal(ally.hp,ally.def.hp_max);assert.equal(a.stats.damage,(b.def.hp_max-b.hp)+(flank.def.hp_max-flank.hp));
});
test("interrupting an advancing formation cancels all four unspent clone hitboxes",()=>{
  const w=scene(18),[a,b]=w.f;
  w.tick([{press:["special_melee"]}]);
  assert.equal(a.move.startup_ticks,10);
  for(let i=1;i<a.move.startup_ticks-1;i++)w.tick();
  assert.equal(a.ammo.special_melee.n,1);assert.equal(a.pos.x,0);
  for(let i=0;i<8;i++)w.tick();
  assert.equal(a.ammo.special_melee.n,0);assert.ok(a.pos.x>2);
  assert.equal(a.rushClones.length,4);assert.equal(b.hp,b.def.hp_max);
  w.hit(b,a,b.kit.main_shot,"shot");
  for(let i=0;i<70;i++)w.tick();
  assert.equal(b.hp,b.def.hp_max);assert.equal(a.hitCount,0);
});
test("both seats can connect each directional saber route across ground and airborne starts",()=>{
  for(const slot of [0,1])for(const altitude of [0,12])for(const [branch,offset] of [["front",[1,0]],["back",[-1,0]],["left",[0,-1]],["right",[0,1]]]){
    const w=scene(branch==="back"?2:4,altitude),a=w.f[slot],b=w.f[1-slot],sign=slot?-1:1;
    const input={press:["melee"],x:sign*offset[0],z:sign*offset[1]};
    const controls=[{},{}];controls[slot]=input;w.tick(controls);
    assert.equal(a.move.meleeBranch,branch);
    for(let i=0;i<60 && b.hp===b.def.hp_max;i++)w.tick();
    assert.ok(b.hp<b.def.hp_max,slot+"/"+branch);
  }
});
test("mirror pilots preserve the painted mouths and have independent blink phases and fatal impacts leave the knockout line audible",()=>{
  const [a,b]=scene().f;a.time=b.time=4;
  assert.equal(expressionPose(a).blink,1);assert.equal(expressionPose(b).blink,0);
  assert.equal(expressionPose(a).smile,0);assert.equal(expressionPose(b).smile,0);
  const bank=json("assets/audio/cast/noel.json"),spec=json("scripts/audio/roster-lines.json").noel;
  for(const cue of Object.keys(spec.lines))assert.ok(bank["vo_"+cue]);
  for(const key of Object.keys(json("scripts/audio/weapon-foley.json").noel))assert.ok(bank[key]);
  a.hp=0;assert.equal(fighterLine({type:"hit",a}),null);assert.equal(fighterLine({type:"ko",a}),"ko");
});
test("each mirror pilot leaves a frozen world-space MEPE mesh with independently disposable GPU resources",async()=>{
  const {loadRig}=await import("../scripts/character-rsi-rig.mjs");
  const {buildGuardField,captureMepeEcho}=await import("../web/guard-field.js");
  const {disposeTransient}=await import("../web/view.js");
  const {Group}=await import("three");
  const [first,second]=await Promise.all([loadRig("noel"),loadRig("noel")]);
  const field=buildGuardField(first,second),world=new Group();
  const a=captureMepeEcho(first,v(2,0,3)),b=captureMepeEcho(second,v(-4,0,1));
  world.add(a,b);
  assert.deepEqual(a.position.toArray(),[2,0,3]);
  assert.notEqual(a.geometry,b.geometry);assert.notEqual(a.material,b.material);
  const pose=a.geometry.getAttribute("position"),stored=pose.array.slice();
  assert.ok(pose.count>150 && a.geometry.index.count>600);
  first.root.position.x+=3;first.rig.head.rotation.x+=.4;
  first.root.updateMatrixWorld(true);
  assert.deepEqual(pose.array,stored);
  const freed=[];
  for(const [tag,mesh] of [["a",a],["b",b],["template",first.motionEcho.ghost]]){
    mesh.geometry.addEventListener("dispose",()=>freed.push(tag+"/geometry"));
    mesh.material.addEventListener("dispose",()=>freed.push(tag+"/material"));
  }
  disposeTransient(a);assert.deepEqual(freed,["a/geometry","a/material"]);assert.deepEqual(world.children,[b]);
  disposeTransient(b);assert.equal(freed.length,4);assert.ok(field.echo.children.includes(first.motionEcho.ghost));
});

test("the finisher changes from a ten-frame fierce close-up to the illustrated card before its first hit",async()=>{
  const {heroBeat}=await import("../web/action-camera.js");
  const {finisherCardAge}=await import("../web/burst-cutin.js");
  const [a]=scene().f;a.awake=500;assert.ok(a.begin("ultimate"));
  for(let i=0;i<a.move.startup_ticks;i++){
    a.frame=i;
    assert.equal(heroBeat(a,200,0,null,false)?.kind,i<10?"ultimate":undefined);
    assert.equal(finisherCardAge(a)!==null,i>=10);
  }
  a.frame=a.move.startup_ticks;assert.equal(finisherCardAge(a),null);
});
test("a surviving VSBR trail follows the fractional KO clock without losing a path sample",async()=>{
  const {shotParticles,sampleShotParticles}=await import("../web/shot-particles.js");
  const {Color}=await import("three");
  const bolt={pos:v(0,1,0),dir:v(1,0,0),radius:.28,age:9,index:0};
  const mesh=shotParticles(bolt,new Color(0xb5faff),[0x7be9ff,9,.39,.65,-2,0]);
  for(const elapsed of [0,1,1.22,1.44,2.72,4,4.22]){
    bolt.age=9+elapsed;bolt.pos.x=elapsed;sampleShotParticles(mesh,bolt);
    const path=mesh.material.uniforms.path.value;
    assert.equal(path[0].x,elapsed);assert.ok(path.every(p=>Number.isFinite(p.x)&&p.x<=elapsed));
  }
  mesh.material.dispose();
});
