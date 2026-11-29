import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {Group,Matrix4,Quaternion,Ray,Vector3} from "three";
import {unzipSync} from "three/addons/libs/fflate.module.js";
import {MeshoptDecoder} from "meshoptimizer";
import {Match,prepare,v} from "../web/combat.js";
import {Cpu} from "../web/ai.js";
import {wardBolt,wardBeamDistance,wardCenter} from "../web/court-magic.js";
import {fighterLine} from "../web/fighter-audio.js";
import {moveSpeed} from "../web/locomotion.js";
import {expressionPose} from "../web/hurt-face.js";
import {buildPhantomGear,buildBuster} from "../web/sylvie-gear.js";
import {disposeTransient} from "../web/view.js";
import {faceLandmarks} from "../web/face-landmarks.js";
import {portraitLocks} from "../scripts/portrait-lock.mjs";
import {heroBeat} from "../web/action-camera.js";
import {finisherCardAge} from "../web/burst-cutin.js";

const read=path=>readFileSync(new URL("../"+path,import.meta.url));
const json=path=>JSON.parse(read(path));
const data=prepare(json("assets/game-data.json"));
const match=(distance=14,height=0)=>new Match(data,["sylvie","sylvie"],{P1Spawn:[0,height,0],EnemySpawn:[distance,height,0],radius:100});
test("the back-melee riposte arms on frame eight and only catches a frontal attack",()=>{
  for(const [frame,sign,caught] of [[7,-1,false],[8,-1,true],[8,1,false]]) {
    const w=match(2),[a,b]=w.f;
    w.tick([{press:["melee"],x:-1}]);
    for(let i=1;i<frame;i++) w.tick();
    assert.equal(a.move.meleeBranch,"back");
    assert.equal(w.hit(b,a,b.kit.melee,"contact",v(sign,0,0)),!caught);
    assert.equal(b.def.hp_max-b.hp,caught?64:0);
    assert.equal(b.stun,caught?32:0);
  }
});
function model(path){
  const bytes=read(path),size=bytes.readUInt32LE(12),doc=JSON.parse(bytes.subarray(20,20+size)),prim=doc.meshes[0].primitives[0];
  const view=id=>{const item=doc.bufferViews[id],at=28+size+(item.byteOffset||0);return bytes.subarray(at,at+item.byteLength)};
  const stream=(id,Type)=>{const b=view(doc.accessors[id].bufferView);return new Type(b.buffer,b.byteOffset,b.byteLength/Type.BYTES_PER_ELEMENT)};
  return {doc,view,stream,prim,pos:stream(prim.attributes.POSITION,Float32Array),indices:stream(prim.indices,Uint32Array)};
}
const sculpture=model("media/rsi-sylvie/model/sylvie.glb"),registration=json("media/rsi-sylvie/model/registration.json");
const sourcePose=unzipSync(read("media/rsi-sylvie/model/source-pose.npz"));
function sourceStream(name,Type){
  const b=sourcePose[name+".npy"],offset=10+(b[8]|b[9]<<8);
  return new Type(b.slice(offset).buffer);
}
test("both reconstructed grips enclose the passage left by the shaft without a rod or flat palm plug",()=>{
  const source=sourceStream("source",Float32Array),[a,b,c,point]=Array.from({length:4},()=>new Vector3());
  const bores=[
    [[135.70,-234.40,337.56],[164.98,-223.71,364.26]],
    [[225.98,-202.12,414.96],[262.99,-188.69,440.55]],
  ];
  for(const [open,close] of bores){
    const start=v(...open),end=v(...close),direction=end.clone().sub(start).normalize();
    const mid=start.clone().lerp(end,.5),side=direction.clone().cross(v(0,1,0)).normalize();
    const length=start.distanceTo(end);
    const rays=[-2,0,2].map(offset=>new Ray(start.clone().addScaledVector(side,offset),direction));
    let innerCorners=0;
    for(let i=0;i<sculpture.indices.length;i+=3){
      a.fromArray(source,3*sculpture.indices[i]);
      if(a.distanceToSquared(mid)>35*35)continue;
      b.fromArray(source,3*sculpture.indices[i+1]);c.fromArray(source,3*sculpture.indices[i+2]);
      const axial=a.clone().sub(start).dot(direction);
      if(axial>5 && axial<length-5 && rays[1].distanceToPoint(a)<7.5)innerCorners++;
      for(const ray of rays){
        const hit=ray.intersectTriangle(a,b,c,false,point);
        assert.ok(!hit || hit.distanceTo(ray.origin)>length,"shaft obstruction in repaired palm");
      }
    }
    assert.ok(innerCorners>30,"missing inner gripping surface");
  }
});
test("both exported, UV-split meshes weld to closed two-manifolds at float32 precision",()=>{
  for(const m of [sculpture,model("media/rsi-sylvie/model/spear.glb")]){
    const weld=new Map(),map=[],edge=new Map();
    for(let i=0;i<m.pos.length;i+=3){
      const key=m.pos.subarray(i,i+3).join("/");
      if(!weld.has(key))weld.set(key,weld.size);
      map.push(weld.get(key));
    }
    for(let i=0;i<m.indices.length;i+=3)for(let k=0;k<3;k++){
      const a=map[m.indices[i+k]],b=map[m.indices[i+(k+1)%3]];assert.notEqual(a,b);
      const key=Math.min(a,b)*weld.size+Math.max(a,b);edge.set(key,1+(edge.get(key)||0));
    }
    for(const count of edge.values())assert.equal(count,2);
  }
  assert.ok(sculpture.indices.length/3>=280000 && sculpture.indices.length/3<=480000);
  for(const index of [0,2]){
    const png=sculpture.view(sculpture.doc.images[index].bufferView);
    assert.equal(png.readUInt32BE(16),4096);assert.equal(png.readUInt32BE(20),4096);
  }
  const bounds=sculpture.doc.accessors[sculpture.prim.attributes.POSITION];assert.equal(bounds.min[1],0);
  assert.ok(bounds.max[1]>=1.72 && bounds.max[1]<=1.76);
});
test("24 fitted bone lengths, rest inverses and shipped source-pose corrective reproduce both grips and the sculpture",()=>{
  const {scale,floor,bones}=registration,rows=Object.values(bones),names=Object.keys(bones);
  const sk=sculpture.doc.skins[0],ibm=sculpture.stream(sk.inverseBindMatrices,Float32Array);
  const joints=sculpture.stream(sculpture.prim.attributes.JOINTS_0,Uint16Array),weights=sculpture.stream(sculpture.prim.attributes.WEIGHTS_0,Float32Array);
  assert.deepEqual(sk.joints.map(n=>sculpture.doc.nodes[n].name),names);assert.equal(names.length,24);
  const motor=rows.map(({rotation,rest,source,parent},i)=>{
    const r=v(...rest),p=v(...source),m=new Matrix4().fromArray(ibm,i*16);
    assert.ok(r.clone().applyMatrix4(m).length()<1e-6);
    if(parent>=0)assert.ok(Math.abs(r.distanceTo(v(...rows[parent].rest))-scale*p.distanceTo(v(...rows[parent].source)))<1e-6);
    const mat=new Matrix4().set(...rotation[0],0,...rotation[1],0,...rotation[2],0,0,0,0,1).transpose();
    const q=new Quaternion().setFromRotationMatrix(mat);
    const offset=p.sub(r.multiplyScalar(1/scale).add(v(0,floor,0)).applyQuaternion(q));
    return [q,new Quaternion(...offset.toArray(),0).multiply(q)];
  });
  const delta=sourceStream("delta",Int16Array),quantum=sourceStream("quantum",Float64Array),src=sourceStream("source",Float32Array);
  assert.equal(src.length,sculpture.pos.length);assert.equal(delta.length,src.length);
  const qr=new Quaternion(),qd=new Quaternion(),vtx=new Vector3(),dq=new Quaternion();
  let worst=0;
  for(let n=0;n<src.length/3;n++){
    const base=joints[n*4],real=[0,0,0,0],dual=[0,0,0,0];
    let sum=0;
    for(let k=0;k<4;k++){
      const w=weights[4*n+k];sum+=w;if(!w)continue;
      const [q,d]=motor[joints[4*n+k]],sgn=motor[base][0].dot(q)<0?-w:w;
      for(const [i,key] of ["x","y","z","w"].entries()){real[i]+=q[key]*sgn;dual[i]+=d[key]*sgn}
    }
    assert.ok(Math.abs(sum-1)<1e-5);
    const norm=Math.hypot(...real);qr.fromArray(real).normalize();qd.fromArray(dual.map(x=>x/norm));
    vtx.fromArray(sculpture.pos,3*n).multiplyScalar(1/scale);vtx.y+=floor;vtx.applyQuaternion(qr);
    dq.copy(qd).multiply(qr.conjugate());
    worst=Math.max(worst,...["x","y","z"].map((k,i)=>Math.abs((vtx[k]+dq[k]-src[n*3+i])*scale+quantum[i]*delta[n*3+i])));
  }
  assert.ok(worst<.000012,"source-space reconstruction error "+worst);
});
test("Guardian V2 keeps the native eyes and lips rigid and seats its sword inside the right palm",()=>{
  const m=model("assets/fighters/standard/sylvie.glb"),{doc,prim}=m;
  const joints=doc.skins[0].joints, head=joints.findIndex(n=>doc.nodes[n].name==="Head");
  const wrist=doc.nodes.find(n=>n.name==="RightHand"), palm=wrist.children.map(i=>doc.nodes[i]).find(n=>n.name==="RightPalmGrip");
  assert.ok(palm && Math.hypot(...palm.translation)>.022 && Math.hypot(...palm.translation)<.055);
  const weights=m.stream(prim.attributes.WEIGHTS_0,Uint8Array), bones=m.stream(prim.attributes.JOINTS_0,Uint8Array);
  for(const landmark of faceLandmarks.sylvie.slice(0,3)){
    let close=0;
    for(let i=0;i<m.pos.length/3;i++){
      if(Math.hypot(...landmark.map((v,k)=>v-m.pos[i*3+k]))>.005)continue;
      const weight=weights.subarray(i*4,i*4+4).reduce((sum,w,k)=>sum+(bones[i*4+k]===head?w:0),0);
      assert.equal(weight,255);close++;
    }
    assert.ok(close>4,"missing native facial surface at "+landmark);
  }
});
test("the raised Guardian pauldron stays on the chest and clavicle when the head turns",()=>{
  const skin=model("assets/fighters/standard/sylvie.glb"), attrs=skin.prim.attributes;
  const uv=skin.stream(attrs.TEXCOORD_0,Float32Array), joints=skin.stream(attrs.JOINTS_0,Uint8Array);
  const weights=skin.stream(attrs.WEIGHTS_0,Uint8Array), names=skin.doc.skins[0].joints.map(j=>skin.doc.nodes[j].name);
  // UV seeds on two exposed shoulder patches and the gold edge of the neckline.
  for(const [u,v] of [[.959172,.253429],[.153952,.494220],[.994798,.237284]]){
    let near=-1, distance=Infinity;
    for(let i=0;i<uv.length/2;i++){
      const d=(uv[2*i]-u)**2+(uv[2*i+1]-v)**2;
      if(d<distance){near=i;distance=d;}
    }
    assert.ok(distance<.002**2);
    const attached=weights.subarray(4*near,4*near+4).reduce((sum,w,k)=>
      sum+(["Spine","LeftShoulder","LeftArm"].includes(names[joints[4*near+k]])?w:0),0);
    assert.ok(attached>=250);
  }
});
test("every protected neck, eye, pointed ear and crown vertex survives both main and split viewport LODs",async()=>{
  await MeshoptDecoder.ready;
  const skin=model("assets/fighters/sylvie.glb");
  const locked=portraitLocks("sylvie",skin.pos,skin.indices),lod=read("assets/fighters/sylvie.lod"),len=lod.readUInt32LE(0),[entry]=JSON.parse(lod.subarray(4,4+len));
  assert.equal(locked.reduce((a,b)=>a+b),entry.protectedVertices);assert.ok(entry.protectedVertices>skin.pos.length/3*.10);
  function check(data,count){
    const decoded=new Uint32Array(count);
    MeshoptDecoder.decodeIndexBuffer(new Uint8Array(decoded.buffer),count,4,data);
    const used=new Uint8Array(locked.length);for(const idx of decoded)used[idx]=1;
    for(let i=0;i<locked.length;i++)if(locked[i])assert.equal(used[i],1);
  }
  let cursor=4+len;
  for(const l of entry.levels.slice(0,2)){check(lod.subarray(cursor,cursor+l.bytes),l.count);cursor+=l.bytes}
  const wrb=gunzipSync(read("assets/fighters/sylvie.weave"));assert.equal(wrb.toString("ascii",0,4),"WRB2");
  const at=wrb.readUInt32LE(4);check(wrb.subarray(at+12,at+12+wrb.readUInt32LE(at+8)),wrb.readUInt32LE(at+4));
});
test("Sylvie is a 3000 COST assault escort with eight moves and main shot cancels",()=>{
  const d=prepare(data).roster.sylvie;assert.equal(d,data.roster.sylvie);
  assert.deepEqual([d.display_name,d.cost,d.hp_max,d.boost_max,d.move_speed_ground,d.move_speed_air,d.awaken_type,d.awaken_max,d.awaken_duration_ticks],
    ["Sylvie · 希尔薇",3000,2170,256,5.5,6.35,"assault",100,600]);
  assert.equal(Object.keys(d.moves).length,8);assert.equal(d.moves.main_shot.ammo_max,6);
  for(const k of ["sub_shot","special_shot","special_melee"])assert.ok(d.moves.main_shot.cancel_routes.includes(k));
});
test("Aegis consumes real incoming bolts, clips beams at the plate and emits vo_block only inside ±72 degrees",()=>{
  for(const angle of [-73,-72,-55,0,55,72,73,175])for(const kind of ["shot","beam"]){
    const w=match(),[a,b]=w.f;assert.ok(a.begin("sub_shot"));a.frame=a.move.startup_ticks;
    const t=angle*Math.PI/180,dir=v(-Math.cos(t),0,Math.sin(t)),start=wardCenter(a).addScaledVector(dir,-5);
    const s={a:b,b:a,m:b.kit.main_shot,pos:start.clone(),dir,radius:.2};
    const blocked=kind==="shot"?wardBolt(w,s,start,10):wardBeamDistance(w,s,10,.2)!==null;
    assert.equal(blocked,Math.abs(angle)<=72,kind+"/"+angle);
    assert.equal(w.events.some(e=>fighterLine(e)==="block"),blocked);
  }
  for(const [delivery,extra] of [["contact",{}],["field",{}],["shot",{blast_ticks:12}],["beam",{piercesGuard:true}]]){
    const w=match(),[a,b]=w.f;a.awake=120;a.begin("sub_shot");a.frame=a.move.startup_ticks+1;
    assert.ok(w.hit(b,a,{...b.kit.main_shot,...extra},delivery,v(-1,0,0)));assert.ok(a.hp<a.def.hp_max);
  }
});
test("Mirage Bird commits to either side and a transverse rainbow step avoids its late slash",()=>{
  function fly(side,dodge){
    const w=match(13),[a,b]=w.f;a.begin("special_shot",undefined,v(0,0,side));
    let apex=0;
    for(let i=0;i<58;i++){
      const step=dodge && (i===13 || i===15);
      w.tick([{},step?{z:1,directionTaps:[{id:"right",x:0,z:1}]}:{}]);
      if(Math.abs(a.pos.z)>Math.abs(apex))apex=a.pos.z;
    }
    return [apex,b.hp<b.def.hp_max];
  }
  const left=fly(-1,false),right=fly(1,false);
  assert.ok(left[0]*right[0]<-1);assert.ok(left[1] && right[1]);assert.equal(fly(1,true)[1],false);
});
test("20 seconds of Full Sail strengthen gun and sword together, followed by 18 seconds of heat",()=>{
  const w=match(),[a]=w.f;w.tick([{press:["special_melee"]}]);
  for(let t=0;t<8 && !a.phantomTicks;t++)w.tick();
  assert.equal(a.phantomTicks,1200);
  const cell=a.ammo.special_melee;assert.ok(moveSpeed(a)>a.def.move_speed_ground*1.2);
  const pair=match(45),[pilot]=pair.f;pilot.phantomTicks=300;
  pair.tick([{press:["main_shot"],releaseShot:true}]);
  for(let i=1;i<pilot.move.startup_ticks;i++)pair.tick();
  assert.equal(pair.weapons.length,2);assert.ok(pilot.move.projectile_speed_mps>pilot.def.moves.main_shot.projectile_speed_mps);
  for(const [slot,field] of [["sub_shot","rush_distance_m"],["melee","melee_hitbox_radius_m"]]){
    const [p]=match().f;p.phantomTicks=1;p.begin(slot);assert.ok(p.move[field]>p.def.moves[slot][field]);
  }
  for(let i=0;i<1199;i++)w.tick();
  assert.deepEqual([a.phantomTicks,a.kit.main_shot.pairedBuster,cell.reload],[1,true,0]);
  assert.ok(a.available("special_melee"));assert.equal(a.kit.special_melee.variant,"harmonicaRush");
  a.aw=100;a.awaken();
  assert.equal(a.phantomTicks,1);assert.equal(a.ammo.special_melee,cell);
  w.tick();
  assert.deepEqual([a.phantomTicks,cell.n,cell.reload],[0,0,0]);
  assert.equal(a.kit,a.def.moves);
  assert.ok(a.begin("ultimate"));assert.equal(a.ammo.special_melee,cell);
  const started=a.time;
  for(let i=0;i<1200 && a.time-started<1079;i++)w.tick();
  a.aw=100;a.awaken();assert.equal(a.ammo.special_melee,cell);
  assert.equal(cell.reload,1079);assert.equal(cell.n,0);w.tick();assert.equal(cell.n,1);
  w.tick([{press:["special_melee"]}]);
  for(let t=0;t<8 && !a.phantomTicks;t++)w.tick();
  assert.equal(a.phantomTicks,1200);
  a.hp=0;w.tick();assert.equal(a.phantomTicks,0);assert.equal(cell.n,0);
});
test("a second U charges forward and fires three seven-port fans on a separate seven-second clock",()=>{
  const w=match(36),[a,b]=w.f,volleys=[],bolts=new Set();
  let activated;
  for(let i=0;i<100;i++){
    w.tick([{press:i===0 || i===8 ? ["special_melee"] : []}]);
    if(w.events.some(e=>e.a===a && e.type==="active" && e.move.variant==="phantomLight"))activated=a.time;
    for(const e of w.events)if(e.type==="fire" && e.a===a && e.move.variant==="harmonicaRush")volleys.push([a.time,e.pos.x]);
    for(const s of w.weapons)if(s.type==="bolt" && s.a===a && s.m.variant==="harmonicaRush")bolts.add(s);
  }
  assert.equal(volleys.length,3);assert.equal(bolts.size,21);
  const first=volleys[0][0];
  assert.deepEqual(volleys.map(([t])=>t-first),[0,10,20]);
  assert.ok(volleys[1][1]>volleys[0][1]+3 && volleys[2][1]>volleys[1][1]+3);
  assert.ok(Math.abs(a.pos.x-14)<.001);assert.ok(b.hp<b.def.hp_max);
  assert.equal(a.ammo.special_shot.n,1);assert.equal(a.ammo.special_melee.reload,0);
  assert.equal(a.sailRushReadyAt,first+420);assert.equal(a.phantomTicks,1200-(a.time-activated));
  a.aw=100;a.awaken();assert.equal(a.available("special_melee"),false);
  while(a.time<first+419)w.tick();
  assert.equal(a.available("special_melee"),false);w.tick();assert.ok(a.available("special_melee"));
});
test("canceling the rush stops its remaining volleys and an expiry during startup leaves the mode's heat cell intact",()=>{
  for(const interrupt of [true,false]){
    const w=match(38),[a]=w.f;a.phantomTicks=interrupt?200:3;
    const cell=a.ammo.special_melee;cell.n=0;
    w.tick([{press:["special_melee"]}]);assert.equal(a.move.variant,"harmonicaRush");
    let fires=0,brake=false;
    for(let i=0;i<80;i++){
      w.tick([brake?{z:1,press:["boost"]}:{}]);brake=false;
      if(w.events.some(e=>e.type==="fire" && e.a===a && e.move.variant==="harmonicaRush")){
        fires++;brake=interrupt && fires===1;
      }
    }
    assert.equal(fires,interrupt?1:3);assert.equal(cell.n,0);
    assert.equal(cell.reload,interrupt?0:78);
  }
});
test("the 12 m whip sweeps 240 degrees from either side and knocks targets outward on the first hit",()=>{
  function swing(side,angle,range,wall=false) {
    const w=match(),[a,b]=w.f;
    a.phantomTicks=120;a.lock=false;
    const bearing=angle*Math.PI/180;
    b.pos.set(range*Math.cos(bearing),0,range*Math.sin(bearing));
    const origin=b.pos.clone();
    if(wall)w.terrain.clip=(_p,_dir,d)=>Math.min(d,1);
    w.tick([{press:["sub_shot"],subAxis:{x:0,z:side}}]);
    assert.equal(a.move.variant,"sailWhip");
    let first;
    for(let i=1;i<=60;i++){
      w.tick();
      if(first===undefined && b.hp<b.def.hp_max) {
        first=a.frame;
        assert.ok(b.down>0);
        assert.ok(b.vel.dot(origin.clone().normalize())>37.9);
      }
    }
    assert.equal(a.ammo.sub_shot.n,0);
    assert.ok(a.pos.length()<.01);
    if(first!==undefined)assert.ok(Math.hypot(b.pos.x,b.pos.z)-range>9);
    return [b.def.hp_max-b.hp,first];
  }
  for(const side of [-1,1]){
    const [near,first]=swing(side,side*119,12),[far,last]=swing(side,-side*119,12);
    assert.equal(near,120);assert.equal(far,120);assert.ok(first<last);
    assert.equal(swing(side,145,5)[0],0);
    assert.equal(swing(side,0,13)[0],0);
    assert.equal(swing(side,0,11,true)[0],0);
  }
  for(const [ticks,z] of [[120,0],[0,1]]){
    const w=match(),[a]=w.f;a.phantomTicks=ticks;
    w.tick([{press:["sub_shot"],subAxis:{x:0,z}}]);assert.equal(a.move.variant,"phantomBash");
  }
});
test("the whip and harmonica are ready 60 ticks after release, even across full sail expiry",()=>{
  for(const [slot,variant] of [["sub_shot","sailWhip"],["special_shot","harmonica"]]){
    const w=match(60),[a]=w.f;
    w.tick([{press:["special_melee"]}]);
    while(a.move)w.tick();
    const input={press:[slot],subAxis:{x:0,z:1}};
    for(let cast=0;cast<2;cast++){
      w.tick([input]);
      assert.equal(a.move?.variant,variant);
      while(!a.moveSpent)w.tick();
      assert.deepEqual([a.ammo[slot].n,a.ammo[slot].cd],[0,60]);
      const other=slot==="sub_shot" ? "special_shot" : "sub_shot";
      assert.ok(a.available(other));
      if(cast===1)a.phantomTicks=1;
      for(let i=1;i<60;i++)w.tick();
      assert.deepEqual([a.ammo[slot].n,a.ammo[slot].cd],[0,1]);
      assert.equal(a.available(slot),false);
      w.tick();
      assert.equal(a.available(slot),true);
      while(a.move)w.tick();
    }
    assert.equal(a.phantomTicks,0);
    // The normal shield/bird starts its own full reload on the next release.
    w.tick([{press:[slot]}]);
    while(!a.moveSpent)w.tick();
    const normalTicks=slot==="sub_shot"?145:178;
    for(let i=1;i<normalTicks;i++)w.tick();
    assert.equal(a.ammo[slot].n,0);
    w.tick();assert.equal(a.ammo[slot].n,1);
  }
});
test("full sail special fires seven fixed lanes on one stock and completes a committed shot after expiry",()=>{
  const w=match(32),[a,b]=w.f;
  a.phantomTicks=5;w.tick([{press:["special_shot"]}]);
  const gun=a.move;assert.equal(gun.variant,"harmonica");
  while(a.frame<gun.startup_ticks) w.tick();
  assert.equal(a.kit.special_shot.variant,"mirageBird");assert.equal(a.move,gun);
  const lanes=w.weapons.filter(s=>s.a===a && s.m===gun);
  assert.equal(lanes.length,7);assert.equal(a.ammo.special_shot.n,0);
  assert.equal(new Set(lanes.map(s=>s.dir.z.toFixed(3))).size,7);
  assert.ok(lanes.every(s=>s.turnRate===0 && s.locked));
  // Move onto the outer lane after release. Its bolt must still arrive there.
  const edge=lanes[0];b.pos.copy(edge.pos).addScaledVector(edge.dir,22);b.pos.y=0;
  for(let i=0;i<46;i++)w.tick();
  assert.equal(b.def.hp_max-b.hp,76);
  const close=match(5),[pilot,target]=close.f;pilot.phantomTicks=90;
  close.tick([{press:["special_shot"]}]);
  for(let i=1;i<35;i++)close.tick();
  assert.ok(target.down);assert.ok(target.def.hp_max-target.hp<=152);
});
test("routing the paired rifle into the harmonica preserves the initial red lock and applies shot correction",()=>{
  const w=match(32),[a,b]=w.f;a.phantomTicks=120;
  w.tick([{press:["main_shot"],releaseShot:true}]);
  while(a.frame<a.move.cancel_window_start)w.tick();
  b.pos.x=44;
  w.tick([{press:["special_shot"]}]);
  assert.equal(a.move.variant,"harmonica");assert.ok(a.routedShot && a.savedRedLock);
  while(!a.moveSpent)w.tick();
  const lanes=w.weapons.filter(s=>s.m===a.move);
  assert.equal(lanes.length,7);assert.ok(lanes.every(s=>s.locked && s.damageScale===.7));
});
test("nightmare team tactics can select Sylvie's weapons around a partner's opening",()=>{
  const w=new Match(data,["sylvie","noel","eleanor","sylvie"],{P1Spawn:[0,0,0],EnemySpawn:[18,0,0],radius:90});
  let seed=382;
  const random=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
  const bots=w.f.map(()=>new Cpu(4,random));
  for(let i=0;i<360;i++)w.tick(w.f.map((a,j)=>bots[j].sample(w,a)));
  for(const a of w.f)assert.ok(Number.isFinite(a.pos.length()));
});
test("neutral triple reaches 100 down and four directional attacks work across both seats and heights",()=>{
  const {moves}=data.roster.sylvie;assert.equal(moves.melee.down_value+moves.melee_2.down_value+moves.melee_3.down_value,100);
  for(const slot of [0,1])for(const h of [0,12])for(const [name,x,z] of [["front",1,0],["back",-1,0],["left",0,-1],["right",0,1]]){
    const w=match(name==="back"?2:4,h),a=w.f[slot],b=w.f[1-slot],sign=slot?-1:1,controls=[{},{}];
    controls[slot]={press:["melee"],x:sign*x,z:sign*z};w.tick(controls);assert.equal(a.move.meleeBranch,name);
    for(let i=0;i<60 && b.hp===b.def.hp_max;i++)w.tick();
    assert.ok(b.hp<b.def.hp_max,name+"/"+slot+"/"+h);
  }
});
test("mirror pilots independently blink and dispose their physical shields, blades, embers and flame buffers",()=>{
  const [a,b]=match().f;a.time=b.time=4;assert.equal(expressionPose(a).blink,1);assert.equal(expressionPose(b).blink,0);
  function equipment(){
    const group=new Group(),fx=buildPhantomGear(group,new Group());buildBuster(group);
    const items=new Set();group.traverse(n=>{if(n.geometry)items.add(n.geometry);if(n.material)items.add(n.material)});
    let freed=0;for(const item of items)item.addEventListener("dispose",()=>freed++);
    return {group,fx,items,freed:()=>freed};
  }
  const left=equipment(),right=equipment();
  assert.notEqual(left.fx.wing.material,right.fx.wing.material);
  disposeTransient(left.group);assert.equal(left.freed(),left.items.size);assert.equal(right.freed(),0);
  disposeTransient(right.group);assert.equal(right.freed(),right.items.size);
});
test("the ten-frame fierce finisher hands off to the aligned painted card before the first hit",()=>{
  const [a]=match().f;a.awake=500;assert.ok(a.begin("ultimate"));
  for(let t=0;t<a.move.startup_ticks;t++){a.frame=t;assert.equal(heroBeat(a,200,0,null,false)?.kind,t<10?"ultimate":undefined);assert.equal(finisherCardAge(a)!==null,t>=10)}
});

test("the charged heat wave and butterfly projectiles render throughout their flight",async()=>{
  const {weaponArt,placeWeapon}=await import("../web/weapon-art.js");
  const {dispatch}=await import("../web/weapons.js");
  for(const key of ["charge_shot","main_shot"]){
    const w=match(25),[a,b]=w.f;dispatch(w,a,b,a.kit[key]);const shot=w.weapons[0],art=weaponArt(shot);
    for(let i=0;i<12;i++){w.tick();placeWeapon(art,shot)}
    assert.ok(art.children.length>=2);disposeTransient(art);
  }
});

test("a confirmed bash stops at the target and buffers its sword follow-up while an empty bash recovers",()=>{
  for(const range of [7,40]){
    const w=match(range),[a,b]=w.f;w.tick([{press:["sub_shot"]}]);
    let hit=false,linked=false,buffered=false;
    for(let i=0;i<65;i++){
      if(!hit && a.struckAt.size){hit=true;assert.ok(Math.hypot(a.vel.x,a.vel.z)<.001)}
      const input=hit && !buffered?{press:["melee"]}:{};
      if(input.press)buffered=true;
      w.tick([input]);if(a.move?.move_id==="melee")linked=true;
    }
    assert.equal(hit,range===7);assert.equal(linked,hit);assert.equal(b.hp<b.def.hp_max,hit);
  }
});
test("bird nose armour is directional and an overclocked blade applies its delayed burn once",()=>{
  function damage(angle){
    const w=match(10),[a,b]=w.f;a.begin("special_shot");a.frame=a.move.startup_ticks+3;
    w.hit(b,a,b.kit.main_shot,"shot",v(angle,0,0));return a.def.hp_max-a.hp;
  }
  assert.ok(damage(-1)<damage(1));
  const w=match(3),[a,b]=w.f;a.phantomTicks=100;a.begin("melee");
  w.hit(a,b,a.move,"contact");assert.ok(b.ember);const hp=b.hp;
  a.move=null;
  for(let i=0;i<60;i++)w.tick();
  assert.equal(b.ember,null);assert.equal(hp-b.hp,13);
});
