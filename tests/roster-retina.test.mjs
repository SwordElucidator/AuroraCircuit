import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {faceLandmarks} from "../web/face-landmarks.js";
import {createHash} from "node:crypto";

const batches=[
  ["rin","yura"],["meridian","noel","sylvie"],["eleanor","chloe","melody"],
  ["caster_a","dual_k","knight_x"],["mecha_s_human","polearm_z","pyro_f"],["ak_amiya"]
];

test("each portrait has the same lossless painting in both tiers and a bounded head mesh",async()=>{
  const paintings=new Set();
  for(const id of batches.flat()){
    const fighter=id==="mecha_s_human"?"mecha_s":id;
    const pack=id==="ak_amiya"?"arknights":"base";
    let standard;
    for(const tier of ["standard","high"]){
      const file=await readFile(new URL(`../assets/packages/${pack}/fighters/${fighter}/models/${tier}/${id}.glb`,import.meta.url));
      const end=20+file.readUInt32LE(12),doc=JSON.parse(file.toString("utf8",20,end));
      const art=doc.materials[0].extras;
      assert.equal(art.portraitPlateFighter,id);
      assert.deepEqual(art.portraitPlateRect,[-192,-231,1152,864]);
      const image=doc.images[doc.textures[art.portraitPlateV1].source];
      assert.equal(image.mimeType,"image/png");
      const view=doc.bufferViews[image.bufferView],offset=end+8+view.byteOffset;
      assert.deepEqual([file.readUInt32BE(offset+16),file.readUInt32BE(offset+20)],[1536,1152]);
      const hash=createHash("sha256").update(file.subarray(offset,offset+view.byteLength)).digest("hex");
      if(tier==="standard"){standard=hash;paintings.add(hash);}else assert.equal(hash,standard,id);
      const primitives=doc.meshes.flatMap(m=>m.primitives).filter(p=>p.extras?.portraitCrownLodV1);
      assert.equal(primitives.length,1,id);
      const p=primitives[0],lod=p.extras.portraitCrownLodV1;
      assert.ok(lod.count<=Math.min(doc.accessors[p.indices].count,(tier==="high"?72000:52000)*3),id);
      assert.ok(lod.retainedTriangles>0 && lod.count>0,id);
      const data=file.subarray(end+8),jaw=faceLandmarks[id][2][1]-.035;
      function stream(entry,Type,size=1){
        const offset=(doc.bufferViews[entry.bufferView].byteOffset??0)+(entry.byteOffset??0);
        return new Type(data.buffer,data.byteOffset+offset,entry.count*size);
      }
      const xyz=stream(doc.accessors[p.attributes.POSITION],Float32Array,3);
      const near=p.extras.battleLodsV1[0],base=stream(near,near.componentType===5123?Uint16Array:Uint32Array);
      const portrait=stream(lod,Uint32Array);
      // Identical indices preserve the UV seam and all skin/morph attributes.
      let cursor=0;
      for(let i=0;i<base.length;i+=3){
        if(xyz[3*base[i]+1]<=jaw && xyz[3*base[i+1]+1]<=jaw && xyz[3*base[i+2]+1]<=jaw)continue;
        for(let j=0;j<3;j++)assert.equal(portrait[cursor++],base[i+j],id);
      }
      assert.equal(cursor,lod.retainedTriangles*3,id);
      assert.equal(p.extras.battleLodsV1.length,3);
    }
  }
  assert.equal(paintings.size,batches.flat().length);
});
