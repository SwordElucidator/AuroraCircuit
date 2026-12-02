import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {backingRatio,portraitBackingRatio} from "../web/frame-budget.js";

test("The roster's Retina lens observes physical pixels, tier budgets and adaptive scale",()=>{
  for(const quality of [1,1.3]){
    const lens=(dpr,w,h,scale=1)=>portraitBackingRatio(quality,dpr,w,h,scale);
    assert.equal(lens(1,2400,1350),backingRatio(quality,1,2400,1350,false));
    assert.equal(lens(3,400,300),2);
    assert.equal(lens(2,1507,804,.82),lens(2,1507,804)*.82);
    assert.equal(Math.round(1507*804*lens(2,1507,804)**2),quality===1?4000000:3014*1608);
  }
  assert.equal(portraitBackingRatio(.75,2,1507,804),backingRatio(.75,2,1507,804,false));
});

test("both portrait tiers carry the same expanded painting and retain the full curl triangles",async()=>{
  let firstPlate;
  for(const tier of ["standard","high"]){
    const file=await readFile(new URL("../assets/packages/base/fighters/suzune/models/"+tier+"/suzune.glb",import.meta.url));
    const end=file.readUInt32LE(12)+20,doc=JSON.parse(file.toString("utf8",20,end)),data=file.subarray(end+8);
    const material=doc.materials[0].extras;
    assert.deepEqual(material.portraitPlateRect,[-192,-231,1152,864]);
    const view=doc.bufferViews[doc.images[doc.textures[material.portraitPlateV1].source].bufferView];
    const png=data.subarray(view.byteOffset,view.byteOffset+view.byteLength);
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1536,1152]);
    if(firstPlate)assert.ok(firstPlate.equals(png));else firstPlate=png;

    const p=doc.meshes[0].primitives[0],full=doc.accessors[p.indices],lod=p.extras.portraitCrownLodV1;
    function stream(a,Type,width=1){
      return new Type(data.buffer,data.byteOffset+(doc.bufferViews[a.bufferView].byteOffset??0)+(a.byteOffset??0),a.count*width);
    }
    const pos=stream(doc.accessors[p.attributes.POSITION],Float32Array,3);
    const original=stream(full,full.componentType===5125?Uint32Array:Uint16Array),cut=stream(lod,Uint32Array);
    const locked=Uint8Array.from({length:pos.length/3},(_,i)=>{
      const [x,y,z]=pos.subarray(3*i,3*i+3);
      return Math.abs(x)<.115 && ((y>1.865 && z>.054) || (y>1.82 && z>.122));
    });
    let at=0;
    for(let i=0;i<original.length;i+=3){
      if(locked[original[i]] || locked[original[i+1]] || locked[original[i+2]]){
        for(let j=0;j<3;j++)assert.equal(cut[at++],original[i+j]);
      }
    }
    assert.equal(at,lod.retainedTriangles*3);assert.ok(at>1000);
    assert.ok(lod.count<=300000 && lod.count<full.count/6);
  }
});
