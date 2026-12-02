import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PerspectiveCamera} from "three";
import {SplitPortrait} from "../web/split-portrait.js";

test("Suzune's EX index preserves every near triangle at the head, collar and hands in both tiers",async()=>{
  for(const tier of ["standard","high"]){
    const bytes=await readFile(new URL("../assets/packages/base/fighters/suzune/models/"+tier+"/suzune.glb",import.meta.url));
    const end=20+bytes.readUInt32LE(12),doc=JSON.parse(bytes.toString("utf8",20,end));
    const prim=doc.meshes[0].primitives[0],extra=prim.extras;
    const array=(entry,n=1)=>{
      const types={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
      const view=doc.bufferViews[entry.bufferView];
      return new types[entry.componentType](bytes.buffer,bytes.byteOffset+end+8+(view.byteOffset??0)+(entry.byteOffset??0),entry.count*n);
    };
    const attr=(key,stride)=>array(doc.accessors[prim.attributes[key]],stride);
    const positions=attr("POSITION",3),weights=attr("WEIGHTS_0",4),joints=attr("JOINTS_0",4);
    const hand=doc.skins[doc.nodes.find(n=>n.mesh===0).skin].joints.map(j=>/finger|hand/i.test(doc.nodes[j].name));
    const fixed=new Uint8Array(positions.length/3),limit=weights instanceof Float32Array ? .08 : 255*.08;
    for(let i=0;i<fixed.length;i++){
      fixed[i]=Number(positions[3*i+1]>=1.38);
      for(let k=4*i;k<4*i+4;k++)if(weights[k]>limit && hand[joints[k]])fixed[i]=1;
    }
    const near=array(extra.battleLodsV1[0]),cut=array(extra.awakeningLodV1);
    assert.equal(extra.battleLodsV1.length,3);assert.ok(cut.length<near.length*.5);
    let at=0;
    for(let i=0;i<near.length;i+=3){
      if(!fixed[near[i]] && !fixed[near[i+1]] && !fixed[near[i+2]])continue;
      for(let j=0;j<3;j++)assert.equal(cut[at++],near[i+j]);
    }
    assert.equal(at,extra.awakeningLodV1.retainedTriangles*3);
    for(const id of cut)assert.ok(id<fixed.length);
  }
});

test("split EX reuses only equal tiles from the same draw and keeps the portrait layer visible",()=>{
  const pass=new SplitPortrait(),camera=new PerspectiveCamera(),scene={},calls=[];
  camera.layers.set(1);
  let width=800;
  const renderer={autoClear:true,getCurrentViewport:v=>v.set(0,450,width,450),
    render:(object,cam)=>calls.push([object===scene?"scene":"tile",renderer.autoClear,object===scene||object.layers.test(cam.layers)]),
    copyFramebufferToTexture:()=>calls.push(["copy"])};
  for(const frame of [1,1,2])pass.render(renderer,scene,camera,frame);
  width=799;pass.render(renderer,scene,camera,2);
  assert.deepEqual(calls,[["scene",true,true],["copy"],["tile",false,true],["scene",true,true],["copy"],["scene",true,true],["copy"]]);
  assert.equal(renderer.autoClear,true);pass.dispose();
});

test("an EX body page preserves the selected index order, skin weights and attribute bits",async()=>{
  const {BufferGeometry,BufferAttribute}=await import("three");
  const {portraitPages}=await import("../web/portrait-pages.js");
  const g=new BufferGeometry();
  g.setAttribute("position",new BufferAttribute(new Float32Array([2.5,0,0, 3,0,0, 4,0,0, 5.125,0,0]),3));
  g.setAttribute("skinWeight",new BufferAttribute(new Uint8Array([255,0,0,0, 160,95,0,0, 100,155,0,0, 40,215,0,0]),4,true));
  g.setIndex([0,1,2, 3,1,2, 1,3,0]);
  const pages=portraitPages(g,65535,[[0,0],[3,6]]);
  assert.equal(pages.length,1);const [{group,geometry}]=pages;
  assert.equal(group,1);assert.equal(geometry.attributes.skinWeight.normalized,true);
  for(let i=0;i<6;i++){
    const parent=g.index.getX(3+i),local=geometry.index.getX(i);
    assert.equal(geometry.attributes.position.getX(local),g.attributes.position.getX(parent));
    for(let k=0;k<4;k++)assert.equal(geometry.attributes.skinWeight.array[4*local+k],g.attributes.skinWeight.array[4*parent+k]);
  }
  geometry.dispose();g.dispose();
});
