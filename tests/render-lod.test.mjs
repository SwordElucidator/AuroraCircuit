import assert from "node:assert/strict";
import test from "node:test";
import {readFile,readdir} from "node:fs/promises";
import {MeshoptDecoder} from "three/addons/libs/meshopt_decoder.module.js";

test("each shipped human LOD decodes into the original vertex range",async()=>{
  const root=new URL("../assets/fighters/",import.meta.url);
  await MeshoptDecoder.ready;
  const models=(await readdir(root)).filter(n=>n.endsWith(".glb") && !["iron_angel.glb","mecha_s_mecha.glb"].includes(n));
  for(const name of models){
    const [glb,file]=await Promise.all([readFile(new URL(name,root)),readFile(new URL(name.replace(".glb",".lod"),root))]);
    const doc=JSON.parse(glb.toString("utf8",20,20+glb.readUInt32LE(12)));
    const head=file.readUInt32LE(),rows=JSON.parse(file.toString("utf8",4,4+head));
    assert.ok(rows.length>0,name);
    let offset=4+head;
    for(const {m,j,full,vertices,levels} of rows){
      const p=doc.meshes[m].primitives[j];
      assert.equal(full,doc.accessors[p.indices].count);
      assert.equal(vertices,doc.accessors[p.attributes.POSITION].count);
      assert.ok(levels[1].count<=levels[0].count && levels[0].count<full);
      for(const {count,bytes} of levels){
        const indices=new Uint32Array(count);
        MeshoptDecoder.decodeIndexBuffer(new Uint8Array(indices.buffer),count,4,file.subarray(offset,offset+bytes));
        assert.ok(indices.every(i=>i<vertices),name);
        offset+=bytes;
      }
    }
    assert.equal(offset,file.length);
  }
});

test("Yura's packed portrait keeps separate face, hair and glove masks",async()=>{
  const file=await readFile(new URL("../assets/fighters/yura.lod",import.meta.url));
  const [entry]=JSON.parse(file.toString("utf8",4,4+file.readUInt32LE()));
  await MeshoptDecoder.ready;
  const attributes=new Uint8Array(entry.vertices*8);
  MeshoptDecoder.decodeVertexBuffer(attributes,entry.vertices,8,Buffer.from(entry.portraitV1,"base64"));
  let face=0,hair=0,glove=0;
  for(let i=0;i<attributes.length;i+=8){
    const head=attributes[i],front=attributes[i+3],shell=attributes[i+7];
    if(head && front)face++;
    if(head && shell)hair++;
    if(!head && front)glove++;
  }
  assert.ok(face>100 && hair>100 && glove>100);
});
