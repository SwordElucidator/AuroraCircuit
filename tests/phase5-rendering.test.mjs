import test from "node:test";
import assert from "node:assert/strict";
import {readdir,readFile} from "node:fs/promises";
import {gunzipSync} from "node:zlib";
import {metalMatcap} from "../web/portrait-lighting.js";

const assets=new URL("../assets/fighters/",import.meta.url);
test("baked garment response covers every primitive in each human fighter",async()=>{
  const names=await readdir(assets);
  for(const name of names.filter(n=>n.endsWith(".lod"))){
    const stem=name.slice(0,-4),file=await readFile(new URL(stem+".glb",assets));
    const model=JSON.parse(file.toString("utf8",20,20+file.readUInt32LE(12)));
    const masks=gunzipSync(await readFile(new URL(stem+".weave",assets)));
    assert.equal(masks.toString("ascii",0,4),"WRB2");
    let offset=8;
    for(const [i,mesh] of model.meshes.entries())for(const [j,primitive] of mesh.primitives.entries()){
      assert.equal(masks.readUInt16LE(offset),i,stem);assert.equal(masks.readUInt16LE(offset+2),j,stem);
      const count=model.accessors[primitive.attributes.POSITION].count;
      assert.equal(masks.readUInt32LE(offset+4),count,stem);offset+=8+4*count;
    }
    assert.equal(offset,masks.readUInt32LE(4),stem);
    while(offset<masks.length){
      const m=masks.readUInt16LE(offset),j=masks.readUInt16LE(offset+2),n=masks.readUInt32LE(offset+4);
      assert.ok(n>0 && n<model.accessors[model.meshes[m].primitives[j].indices].count);
      offset+=12+masks.readUInt32LE(offset+8);
    }
    assert.equal(offset,masks.length,stem);
  }
});
test("all actors share the linear 128-square studio metal map",()=>{
  const map=metalMatcap(),{data,width,height}=map.image;
  assert.equal(map,metalMatcap());assert.deepEqual([width,height],[128,128]);
  for(let i=3;i<data.length;i+=4)assert.equal(data[i],255);
  const red=data.filter((_,i)=>i%4===0);
  assert.ok(Math.max(...red)-Math.min(...red)>150);
});
