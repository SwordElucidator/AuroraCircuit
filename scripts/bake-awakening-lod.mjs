// Keep the entire head, ribbon, collar, hands and their boundary triangles from
// Suzune's near LOD. Simplify only the remainder, using the same vertex IDs.
import {faceLandmarks} from "../web/face-landmarks.js";
import {MeshoptSimplifier} from "meshoptimizer";
import {readFile,writeFile,rename,stat,unlink} from "node:fs/promises";
import {basename} from "node:path";
import {pathToFileURL} from "node:url";

export async function bakeAwakeningLod(file,retina=false){
  const before=await stat(file),raw=await readFile(file),end=20+raw.readUInt32LE(12);
  const doc=JSON.parse(raw.toString("utf8",20,end)),bin=raw.subarray(end+8);
  if(!retina && basename(file)!=="suzune.glb")throw Error("Expected Suzune's authoring GLB");
  const owner=doc.materials[0].extras?.portraitPlateFighter ?? "suzune";
  const meshId=owner==="chloe" ? doc.nodes.find(n=>n.name==="Uniform")?.mesh : 0;
  if((doc.meshes.length!==1 && owner!=="chloe") || doc.meshes[meshId]?.primitives.length!==1)throw Error("Unexpected source layout");
  const prim=doc.meshes[meshId].primitives[0],near=prim.extras.battleLodsV1[0];
  const key=retina ? "portraitCrownLodV1" : "awakeningLodV1";
  if(prim.extras[key])return;
  if(retina && !doc.materials[0].extras?.portraitPlateRect)throw Error("Expected expanded portrait chart");
  // Battle-near head triangles already have vetted UV corners. Collapsing a
  // thin island on the full scan can pull an accessory across the eye.
  const reuseNear=retina && owner!=="suzune";
  const jaw=faceLandmarks[owner]?.[2]?.[1];
  if(reuseNear && !Number.isFinite(jaw))throw Error("Missing head landmarks for "+owner);
  const types={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
  function stream(entry,width=1){
    const view=doc.bufferViews[entry.bufferView],Type=types[entry.componentType];
    if(view.byteStride)throw Error("Expected tightly packed authoring buffers");
    return new Type(bin.buffer,bin.byteOffset+(view.byteOffset??0)+(entry.byteOffset??0),entry.count*width);
  }
  const attr=(key,width)=>stream(doc.accessors[prim.attributes[key]],width);
  const xyz=attr("POSITION",3),uv=attr("TEXCOORD_0",2),normal=attr("NORMAL",3);
  const weights=attr("WEIGHTS_0",4),joints=attr("JOINTS_0",4),source=stream(retina && !reuseNear ? doc.accessors[prim.indices] : near);
  const skeleton=doc.skins[doc.nodes.find(n=>n.mesh===meshId).skin];
  const hand=skeleton.joints.map(node=>/hand|finger/i.test(doc.nodes[node].name));
  const count=xyz.length/3,fixed=new Uint8Array(count),rim=new Uint8Array(count);
  const features=new Float32Array(count*7);
  for(let i=0;i<count;i++){
    let a=0,b=0;
    for(let k=0;k<4;k++){
      const weight=weights[i*4+k]/(weights instanceof Float32Array?1:255),joint=joints[i*4+k];
      if(!retina && weight>.08 && hand[joint])fixed[i]=1;
      a+=weight*Math.cos(joint);b+=weight*Math.sin(joint);
    }
    const y=xyz[i*3+1],z=xyz[i*3+2];
    if(retina){
      const x=Math.abs(xyz[i*3]);
      if(reuseNear)fixed[i]=Number(y>jaw-.035);
      else fixed[i]=Number((y>1.865 && z>.054 || y>1.82 && z>.122) && x<.115);
    }else if(y>=1.38)fixed[i]=1;
    features.set([normal[i*3],normal[i*3+1],normal[i*3+2],uv[i*2],uv[i*2+1],a,b],i*7);
  }
  const locked=[],body=[];
  for(let i=0;i<source.length;i+=3){
    const a=source[i],b=source[i+1],c=source[i+2];
    if(fixed[a]||fixed[b]||fixed[c]){locked.push(a,b,c);rim[a]=rim[b]=rim[c]=1;}
    else body.push(a,b,c);
  }
  await MeshoptSimplifier.ready;
  const budget=owner==="suzune" ? [100000,72000] : [72000,52000];
  const target=retina ? Math.max(0,budget[doc.accessors[prim.indices].count>3000000 ? 0 : 1]*3-locked.length) : Math.floor(body.length*.16/3)*3;
  const rest=target>=body.length ? body : MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(body),xyz,3,features,7,
    [.15,.15,.15,1.2,1.2,1,1],rim,target,retina ? .10 : .013,reuseNear ? ["LockBorder"] : ["Permissive"])[0];
  const indices=new Uint32Array(locked.length+rest.length);
  indices.set(locked);indices.set(rest,locked.length);
  const indexBytes=Buffer.from(indices.buffer);
  const offset=(bin.length+3)&~3;
  prim.extras[key]={bufferView:doc.bufferViews.length,componentType:5125,count:indices.length,
    retainedTriangles:locked.length/3};
  doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:indexBytes.length});
  doc.buffers[0].byteLength=offset+indexBytes.length;
  const json=Buffer.from(JSON.stringify(doc)),n=(json.length+3)&~3,h=Buffer.alloc(28+n,32);
  h.write("glTF");h.writeUInt32LE(2,4);h.writeUInt32LE(h.length+doc.buffers[0].byteLength,8);
  h.writeUInt32LE(n,12);h.write("JSON",16);json.copy(h,20);
  h.writeUInt32LE(doc.buffers[0].byteLength,20+n);h.write("BIN\0",24+n);
  const temp=file+"."+process.pid+".tmp";
  await writeFile(temp,Buffer.concat([h,bin,Buffer.alloc(offset-bin.length),indexBytes]),{flag:"wx",mode:before.mode & 0o777});
  try{
    const current=await stat(file);
    if(current.ino!==before.ino || current.size!==before.size || current.mtimeMs!==before.mtimeMs)throw Error("Source changed during bake");
    await rename(temp,file);
  }catch(error){
    await unlink(temp);
    throw error;
  }
  console.log(file,source.length/3,"->",indices.length/3,"locked",locked.length/3);
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  for(const file of process.argv.slice(2).filter(arg=>arg!=="--crown"))await bakeAwakeningLod(file,process.argv.includes("--crown"));
