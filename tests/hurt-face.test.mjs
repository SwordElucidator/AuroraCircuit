import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BufferGeometry, Float32BufferAttribute, Mesh, Scene } from "three";
import { Match, prepare, v } from "../web/combat.js";
import { bindHurtFace, faceOnHit, painWeight, poseHurtFace } from "../web/hurt-face.js";
import { View } from "../web/view.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const forms=Object.keys(data.roster).flatMap(id=>id==="mecha_s" ? ["mecha_s_human","mecha_s_mecha"] : [id]);

function bindPositions(doc,bin,primitive) {
  const accessor=doc.accessors[primitive.attributes.POSITION], view=doc.bufferViews[accessor.bufferView];
  const points=new Float32Array(accessor.count*3);
  for (let i=0;i<accessor.count;i++) {
    const offset=(view.byteOffset??0)+(accessor.byteOffset??0)+i*(view.byteStride??12);
    for(let j=0;j<3;j++) points[i*3+j]=bin.readFloatLE(offset+j*4);
  }
  return new BufferGeometry().setAttribute("position",new Float32BufferAttribute(points,3));
}

test("every playable face including both Iron Angel LODs has a local, independent expression",()=>{
  for (const id of forms) {
    const file=id==="mecha_s_mecha" ? "iron_angel" : id;
    const bytes=readFileSync(new URL("../assets/fighters/"+file+".glb",import.meta.url));
    const jsonEnd=20+bytes.readUInt32LE(12);
    const doc=JSON.parse(bytes.subarray(20,jsonEnd)), bin=bytes.subarray(jsonEnd+8);
    const heads=[];
    for(const source of doc.meshes) {
      const geometry=bindPositions(doc,bin,source.primitives[0]);
      const a=new Mesh(geometry), b=new Mesh(geometry);
      if (!bindHurtFace(a,id)) continue;
      assert.ok(bindHurtFace(b,id));
      assert.equal(geometry.morphAttributes.position.length,id==="mecha_s_mecha"?1:4);
      const target=geometry.morphAttributes.position[0];
      const pos=geometry.attributes.position;
      let changed=0;
      for(let i=0;i<target.count;i++){
        const amount=Math.hypot(target.getX(i),target.getY(i),target.getZ(i));
        assert.ok(Number.isFinite(amount) && amount<.05,id);
        if (!amount) continue;
        assert.ok(pos.getY(i)>1.2,id+" deformed outside its head");
        changed++;
      }
      assert.ok(changed>0 && changed<pos.count*.25,id+" affected "+changed+" vertices");
      poseHurtFace([a],1);
      assert.equal(a.morphTargetInfluences[0],1);
      assert.equal(b.morphTargetInfluences[0],0);
      poseHurtFace([a],0);
      assert.equal(a.morphTargetInfluences[0],0);
      heads.push(a);
    }
    assert.equal(heads.length,file==="iron_angel" ? 2 : 1,id);
  }
});

test("a blink brings the lash edges together and leaves the painted lip corners at rest",()=>{
  // Sample Melody's tilted face in bind space, at the lash boundaries and lip corners.
  const eye=[-.0563,1.6907,.0561], mouth=[-.018,1.619,.0649];
  const angle=Math.atan2(1.6657-eye[1],.0387-eye[0]);
  const cos=Math.cos(angle), sin=Math.sin(angle), height=.0167, lipWidth=.021;
  const point=(anchor,x,y)=>[anchor[0]+x*cos-y*sin,anchor[1]+x*sin+y*cos,anchor[2]];
  const points=[
    point(eye,0,.84*height),point(eye,0,-1.07*height),point(eye,0,.99*height),
    point(eye,0,2.5*height),point(mouth,-lipWidth,0),point(mouth,lipWidth,0),mouth,
  ];
  const g=new BufferGeometry().setAttribute("position",new Float32BufferAttribute(points.flat(),3));
  assert.ok(bindHurtFace(new Mesh(g),"melody"));
  const target=g.morphAttributes.position[0];
  const normal=i=>-target.getX(i)*sin+target.getY(i)*cos;
  const horizontal=i=>target.getX(i)*cos+target.getY(i)*sin;
  assert.ok(Math.abs(.84*height+normal(0)-(-1.07*height+normal(1)))<1e-6);
  assert.ok(-normal(0)>normal(1),"upper lid travels farther");
  assert.ok(Math.abs(normal(0)-normal(2))<1e-6,"retain the thickness of the lash");
  assert.equal(normal(3),0,"brow stays at rest");
  assert.equal(horizontal(4),0);
  assert.equal(horizontal(5),0);
  for (const i of [4,5,6]) assert.ok(Math.abs(normal(i))<1e-6 && target.getZ(i)===0);
  assert.equal(horizontal(6),0,"mouth centre stays at rest");
});

test("confirmed hits animate the victim on their action clock, including armour and counter hits",()=>{
  const world=new Match(data,["melody","dual_k"],{P1Spawn:[0,0,0],EnemySpawn:[3,0,0],radius:80});
  const [attacker,victim]=world.f;
  const models=[{mobilityFx:{}},{mobilityFx:{}}], view={models,scene:new Scene(),fx:[]};
  victim.wake=1;
  assert.equal(world.hit(attacker,victim,attacker.kit.main_shot),false);
  victim.wake=0;
  assert.ok(world.hit(attacker,victim,attacker.kit.main_shot));
  View.prototype.events.call(view,world.events);
  const hit=models[1].faceHit, peak=painWeight(hit,victim.time);
  assert.equal(peak,1); assert.equal(models[0].faceHit,undefined);
  world.tick();
  assert.equal(painWeight(hit,victim.time),peak,"hold through hitstop");
  const counter={type:"counter",a:victim,victim:attacker,pos:v(),kind:"heavy"};
  View.prototype.events.call(view,[counter]);
  assert.equal(painWeight(models[0].faceHit,attacker.time),1);
  const heavy=models[0].faceHit;
  const rehit=faceOnHit(heavy,"light",heavy.at+3);
  assert.ok(painWeight(rehit,rehit.at)>=painWeight(heavy,rehit.at));
  const armour=faceOnHit(null,"armor",10), down=faceOnHit(null,"knockdown",10);
  assert.ok(painWeight(armour,10)<peak && painWeight(down,10)===1);
  assert.ok(painWeight(heavy,heavy.at+6)>painWeight(hit,hit.at+6),"heavy hits hold the blink longer");
  assert.ok(painWeight(down,24)>0 && painWeight(down,24)<1);
  assert.equal(painWeight(down,30),0);
  View.prototype.events.call(view,[{type:"respawn",a:attacker,pos:v()}]);
  assert.equal(painWeight(models[0].faceHit,0),0);
});

test("eight-slot facial positions match native relative and absolute morphs without moving the mirror pick",()=>{
  for(const relative of [true,false]){
    const original=[-.0517,1.696,.1134,.0417,1.694,.1158,0,1.6269,.1302];
    const g=new BufferGeometry().setAttribute("position",new Float32BufferAttribute(original,3));
    g.morphTargetsRelative=relative;
    const blink=new Float32BufferAttribute(original.map((v,i)=>(relative?0:v)+(i===2?.04:0)),3);
    blink.name="existing";g.morphAttributes.position=[blink];
    const native=new Mesh(g),compact=new Mesh(g),mirror=new Mesh(g);
    for(const mesh of [native,compact,mirror])assert.ok(bindHurtFace(mesh,"rin",mesh!==native));
    assert.equal(compact.geometry.morphAttributes.position,undefined);
    for(const weight of [0,1,.37,0]){
      native.morphTargetInfluences[0]=compact.morphTargetInfluences[0]=.25;
      poseHurtFace([native,compact],weight);poseHurtFace([mirror],0);
      for(let i=0;i<3;i++){
        const p=native.getVertexPosition(i,v()),q=compact.getVertexPosition(i,v());
        assert.ok(p.distanceTo(q)<1e-6);
        assert.ok(mirror.getVertexPosition(i,v()).distanceTo(v(...original.slice(3*i,3*i+3)))<1e-6);
      }
    }
  }
});
