// Rebuild only the three battle index streams of an uncompressed authoring tier.
import { readFileSync, writeFileSync, renameSync, mkdtempSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { MeshoptSimplifier as opt, MeshoptEncoder } from "meshoptimizer";
import { battleAttributes, battleLevels } from "./battle-surface.mjs";
import { softenJaw } from "./portrait-jaw.mjs";
import { faceLandmarks } from "../web/face-landmarks.js";

const types={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
const widths={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
export async function rebakeBattle(path) {
  await Promise.all([opt.ready,MeshoptEncoder.ready]);
  const file=readFileSync(path), end=20+file.readUInt32LE(12);
  const doc=JSON.parse(file.toString("utf8",20,end));
  const bin=file.subarray(end+8);
  function attr(i) {
    const a=doc.accessors[i], v=doc.bufferViews[a.bufferView], Type=types[a.componentType], stride=widths[a.type];
    if(v.extensions||!Type||!stride||v.byteStride&&v.byteStride!==stride*Type.BYTES_PER_ELEMENT) throw Error("Expected tightly packed authoring geometry");
    return new Type(bin.buffer,bin.byteOffset+(v.byteOffset??0)+(a.byteOffset??0),a.count*stride);
  }
  const id=basename(path,".glb"), marks=faceLandmarks[id], totals=[0,0,0,0];
  let jawVertices=0;
  for(const [m,mesh] of doc.meshes.entries()) for(const p of mesh.primitives){
    const a=p.attributes, source=attr(p.indices), xyz=attr(a.POSITION), streams=p.extras.battleLodsV1;
    if(!doc.asset.extras.nativeFaceV2 && !doc.asset.extras.portraitJawV1) jawVertices+=softenJaw(id,xyz,attr(a.NORMAL));
    const skin=doc.skins[doc.nodes.find(n=>n.mesh===m&&n.skin!=null).skin];
    const names=skin.joints.map(i=>doc.nodes[i].name);
    const face=marks ? faceFeatures(xyz,marks) : null;
    const features=battleAttributes(attr(a.NORMAL),attr(a.TEXCOORD_0),attr(a.JOINTS_0),attr(a.WEIGHTS_0),names,face);
    const targets=p.extras.battleTriangleTargets ??= streams.map(s=>s.count/3);
    const levels=battleLevels(new Uint32Array(source),xyz,features,targets);
    totals[0]+=source.length/3;
    for(const [i,indices] of levels.entries()){
      const stream=streams[i],v=doc.bufferViews[stream.bufferView],Type=types[stream.componentType];
      const sorted=indices.slice(),[remap]=MeshoptEncoder.reorderMesh(sorted,true,false);
      const reverse=new Uint32Array(xyz.length/3);
      for(let j=0;j<remap.length;j++) if(remap[j]!==0xffffffff) reverse[remap[j]]=j;
      const start=v.byteOffset??0;
      const end=doc.bufferViews.reduce((limit,view)=>{
        const offset=view.byteOffset??0;
        return offset>start ? Math.min(limit,offset) : limit;
      },bin.length);
      if(indices.length*Type.BYTES_PER_ELEMENT>end-start) throw Error("Battle buffer reservation is too small");
      const output=new Type(bin.buffer,bin.byteOffset+start,indices.length);
      for(let j=0;j<sorted.length;j++) output[j]=reverse[sorted[j]];
      v.byteLength=output.byteLength;stream.count=output.length;totals[i+1]+=output.length/3;
    }
  }
  doc.asset.extras.triangles=totals;
  if(jawVertices)doc.asset.extras.portraitJawV1={vertices:jawVertices};
  const json=Buffer.from(JSON.stringify(doc)),size=(json.length+3)&~3,header=Buffer.alloc(20+size+8,32);
  header.write("glTF");header.writeUInt32LE(2,4);header.writeUInt32LE(header.length+bin.length,8);
  header.writeUInt32LE(size,12);header.write("JSON",16);json.copy(header,20);header.writeUInt32LE(bin.length,20+size);header.write("BIN\0",24+size);
  const temp=mkdtempSync(join(dirname(path),".battle-bake-"));
  try {
    const staged=join(temp,basename(path));
    writeFileSync(staged,Buffer.concat([header,bin]));
    renameSync(staged,path);
  } finally {
    rmSync(temp,{force:true,recursive:true});
  }
  console.log(path,totals.join("/"));
}
function faceFeatures(xyz,[a,b,mouth]){
 const mid=a.map((v,k)=>(v+b[k])/2),width=Math.hypot(...a.map((v,k)=>v-b[k]))/2;
 const height=Math.max(width,Math.hypot(...mid.map((v,k)=>v-mouth[k])));
 const face=new Float32Array(xyz.length);
 for(let i=0;i<xyz.length;i+=3){
   const x=(xyz[i]-mid[0])/(width*1.55), y=(xyz[i+1]-mid[1]+height*.22)/(height*1.35), z=(xyz[i+2]-mid[2])/(width*1.4);
   const mask=Math.exp(-.5*(x*x+y*y+z*z));
   face[i]=x*mask;face[i+1]=y*mask;face[i+2]=z*mask;
 }
 return face;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  for(const path of process.argv.slice(2)) await rebakeBattle(path);
