import assert from "node:assert/strict";
import test from "node:test";
import {BufferAttribute,BufferGeometry,Float32BufferAttribute,Group,InterleavedBuffer,
  InterleavedBufferAttribute,Scene,SkinnedMesh} from "three";
import {installSplitBattleGeometry} from "../web/split-battle-geometry.js";

test("four cameras read the same indexed positions, packed attributes and expression deltas; gameplay can borrow the original between draws",()=>{
  const g=new BufferGeometry();
  const positions=new Float32BufferAttribute(Array.from({length:24},(_,i)=>i*.25),3);
  g.setAttribute("position",positions);
  const bytes=new InterleavedBuffer(Uint8Array.from({length:32},(_,i)=>i*7),4);
  g.setAttribute("uv",new InterleavedBufferAttribute(bytes,2,0,true));
  g.setAttribute("weave",new InterleavedBufferAttribute(bytes,2,2,true));
  const expression=new Float32BufferAttribute(positions.array.map(x=>-x*.25),3);
  expression.name="blink";g.morphAttributes.position=[expression];g.morphTargetsRelative=true;
  g.setIndex(new BufferAttribute(Uint32Array.from([0,1,2,3,4,0,2,4,6,7,5,2,2,7,4]),1));
  g.userData.fighterRanges=[[0,3],[3,3],[6,6],[12,3]];
  const models=Array.from({length:4},()=>({root:new Group()}));
  const meshes=models.map(m=>{const mesh=new SkinnedMesh(g);m.root.add(mesh);return mesh;});
  const view={models,scene:new Scene(),splitCount:4,renderer:{capabilities:{isWebGL2:true}}};
  installSplitBattleGeometry(view);view.scene.onBeforeRender();
  const packed=meshes[0].geometry;
  assert.notEqual(g,packed);assert.ok(meshes.every(m=>m.geometry===packed));
  assert.equal(packed.attributes.position.count,5);
  assert.equal(packed.index.array.BYTES_PER_ELEMENT,2);
  assert.equal(packed.attributes.uv.data,packed.attributes.weave.data);
  assert.equal(packed.morphTargetsRelative,true);assert.equal(packed.morphAttributes.position[0].name,"blink");
  for(const tier of [2,3]){
    const [oldStart,count]=g.userData.fighterRanges[tier],[local,length]=packed.userData.fighterRanges[tier];
    assert.equal(count,length);
    for(let i=0;i<count;i++){
      const a=g.index.getX(oldStart+i),b=packed.index.getX(local+i);
      for(const key of ["uv","weave","position"])assert.equal(packed.attributes[key].getX(b),g.attributes[key].getX(a));
      assert.equal(packed.morphAttributes.position[0].getY(b),expression.getY(a));
    }
  }
  view.scene.onAfterRender();assert.ok(meshes.every(m=>m.geometry===g));
  view.splitCount=1;view.scene.onBeforeRender();assert.equal(meshes[0].geometry,g);view.scene.onAfterRender();
  view.splitCount=4;view.scene.onBeforeRender();assert.equal(meshes[0].geometry,packed);
  let disposed=0;packed.addEventListener("dispose",()=>disposed++);view.releaseSplitGeometry();
  assert.equal(disposed,1);assert.ok(meshes.every(m=>m.geometry===g));
});

test("grid particle selection follows the match-owned buffer and keeps all twelve joined ink cells",async()=>{
  const {shotParticles}=await import("../web/shot-particles.js");
  const {Color,Vector3}=await import("three");
  const mesh=shotParticles({pos:new Vector3()},new Color(0xffffff),[0xaaffff,9,.6,.5,0,0],
    {ticks:5,width:1.6,ink:0x112255,color:0x2288ee});
  const template=mesh.geometry;mesh.geometry=template.clone();
  const renderer={domElement:{width:1920,height:1080},getCurrentViewport:v=>v.set(0,0,960,540)};
  const data=mesh.geometry.index.array,ribbon=data.slice(48*6,60*6);
  assert.equal(new Set(ribbon).size,26);
  for(let i=1;i<12;i++){
    assert.equal(ribbon[6*i],ribbon[6*i-5]);
    assert.equal(ribbon[6*i+5],ribbon[6*i-4]);
  }
  mesh.onBeforeRender(renderer);
  assert.equal(mesh.geometry.drawRange.start,40*6);assert.equal(mesh.geometry.drawRange.count,data.length-40*6);
  assert.equal(template.drawRange.start,0);
  renderer.getCurrentViewport=v=>v.set(0,0,1920,1080);
  mesh.onBeforeRender(renderer);assert.deepEqual(mesh.geometry.drawRange,{start:0,count:data.length});
});

test("independent grid streams retain the correct authored vertex IDs after loading and release",async()=>{
  const original=new BufferGeometry();
  original.setAttribute("position",new Float32BufferAttribute(Array.from({length:24},(_,i)=>i),3));
  original.setIndex([0,1,2,3,4,5,1,2,3,4,5,6]);
  original.userData.fighterRanges=[[0,3],[3,3],[6,3],[9,3]];
  original.userData.loadSplitIndices=async()=>[Uint32Array.of(7,6,1),Uint32Array.of(2,7,4)];
  const models=Array.from({length:4},()=>({root:new Group()}));
  const meshes=models.map(({root})=>{const mesh=new SkinnedMesh(original);root.add(mesh);return mesh;});
  const view={models,scene:new Scene(),splitCount:4,renderer:{capabilities:{isWebGL2:true}}};
  await installSplitBattleGeometry(view);
  view.scene.onBeforeRender();
  const geometry=meshes[0].geometry;
  for(const [tier,expected] of [[2,[7,6,1]],[3,[2,7,4]]]){
    const [start,count]=geometry.userData.fighterRanges[tier];
    assert.equal(count,expected.length);
    assert.deepEqual(expected.map((_,i)=>geometry.attributes.position.getX(geometry.index.getX(start+i))/3),expected);
  }
  view.releaseSplitGeometry();
  assert.ok(meshes.every(mesh=>mesh.geometry===original));
});

test("grid portraits omit lower garments only while their posed bone bounds miss the camera",async()=>{
  const {Bone,PerspectiveCamera,Skeleton}=await import("three");
  const {prepareSplitWaist,splitVisibleCount}=await import("../web/portrait-surfaces.js");
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute([-.1,1.8,0,.1,1.8,0,0,1.9,0,-.1,.1,0,.1,.1,0,0,.2,0],3));
  g.setAttribute("skinIndex",new BufferAttribute(new Uint16Array(24),4));
  g.setAttribute("skinWeight",new Float32BufferAttribute(Array.from({length:24},(_,i)=>Number(i%4===0)),4));
  g.morphTargetsRelative=true;
  g.setIndex([3,4,5,0,1,2]);g.userData.fighterRanges=[null,null,[0,6]];
  prepareSplitWaist(g);
  const mesh=new SkinnedMesh(g),bone=new Bone();
  mesh.add(bone);mesh.bind(new Skeleton([bone]));mesh.updateMatrixWorld(true);
  const camera=new PerspectiveCamera(31,1,.1,20);
  camera.position.set(0,1.8,1);camera.lookAt(0,1.8,0);camera.updateMatrixWorld(true);
  assert.equal(splitVisibleCount(mesh,camera,6),3);
  assert.deepEqual([...g.index.array],[0,1,2,3,4,5]);
  bone.position.y=1.65;mesh.updateMatrixWorld(true);
  assert.equal(splitVisibleCount(mesh,camera,6),6);
});

test("published grid close-up LOD preserves every upper-body triangle across UV islands",async()=>{
  const {readFile}=await import("node:fs/promises");
  for(const tier of ["standard","high"]){
    const path=new URL("../assets/packages/base/fighters/suzune/models/"+tier+"/suzune.glb",import.meta.url);
    const file=await readFile(path),end=20+file.readUInt32LE(12),doc=JSON.parse(file.toString("utf8",20,end));
    const p=doc.meshes[0].primitives[0];
    function stream(entry,Type,width=1){
      const offset=file.byteOffset+end+8+(doc.bufferViews[entry.bufferView].byteOffset??0)+(entry.byteOffset??0);
      return new Type(file.buffer,offset,entry.count*width);
    }
    const indices=entry=>stream(entry,entry.componentType===5123?Uint16Array:Uint32Array);
    const xyz=stream(doc.accessors[p.attributes.POSITION],Float32Array,3);
    const near=indices(p.extras.battleLodsV1[1]),grid=indices(p.extras.splitLodsV1[0]);
    const key=(a,b,c)=>a<b && a<c?a+","+b+","+c:b<c?b+","+c+","+a:c+","+a+","+b;
    const kept=new Set();
    for(let i=0;i<grid.length;i+=3)kept.add(key(grid[i],grid[i+1],grid[i+2]));
    let upper=0;
    for(let i=0;i<near.length;i+=3){
      const a=near[i],b=near[i+1],c=near[i+2];
      if(Math.max(xyz[3*a+1],xyz[3*b+1],xyz[3*c+1])<=1.08)continue;
      assert.ok(kept.has(key(a,b,c)));upper++;
    }
    assert.equal(upper,p.extras.splitLodsV1[0].retainedUpperTriangles);
    assert.ok(upper>5000 && grid.length<near.length);
  }
});
