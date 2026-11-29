// Append a split-screen index stream to each already baked garment sidecar.
import {portraitLocks} from "./portrait-lock.mjs";
import {readFile,readdir,writeFile} from "node:fs/promises";
import {gzipSync,gunzipSync} from "node:zlib";
import {MeshoptEncoder,MeshoptSimplifier} from "meshoptimizer";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
const root=process.argv[2] ? pathToFileURL(resolve(process.argv[2])+"/") : new URL("../assets/fighters/",import.meta.url);
function accessor(model,file,start,id){
  const a=model.accessors[id],v=model.bufferViews[a.bufferView];
  const width={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
  const Type={5125:Uint32Array,5123:Uint16Array,5126:Float32Array,5121:Uint8Array}[a.componentType];
  if(!Type||!width||a.sparse||(v.byteStride && v.byteStride!==width*Type.BYTES_PER_ELEMENT))throw Error("Unsupported split geometry");
  return new Type(file.buffer,file.byteOffset+start+(v.byteOffset??0)+(a.byteOffset??0),width*a.count);
}
await Promise.all([MeshoptEncoder.ready,MeshoptSimplifier.ready]);
for(const name of (await readdir(root)).filter(n=>n.endsWith(".lod"))){
  const stem=name.slice(0,-4),file=await readFile(new URL(stem+".glb",root)),end=20+file.readUInt32LE(12);
  const model=JSON.parse(file.toString("utf8",20,end)),lod=await readFile(new URL(name,root));
  const parts=JSON.parse(lod.toString("utf8",4,4+lod.readUInt32LE(0)));
  const path=new URL(stem+".weave",root),prior=gunzipSync(await readFile(path));
  const masks=prior.toString("ascii",0,4)==="WRB2"?prior.subarray(8,prior.readUInt32LE(4)):prior.subarray(4);
  const header=Buffer.alloc(8);header.write("WRB2");header.writeUInt32LE(8+masks.length,4);
  const chunks=[header,masks];
  for(const {m,j} of parts){
    const primitive=model.meshes[m].primitives[j],a=primitive.attributes,get=id=>accessor(model,file,end+8,id);
    const pos=get(a.POSITION),norm=get(a.NORMAL),uv=get(a.TEXCOORD_0),joint=get(a.JOINTS_0),weights=get(a.WEIGHTS_0);
    const attr=new Float32Array(pos.length/3*7),scale=weights instanceof Uint8Array?255:1;
    for(let i=0;i<pos.length/3;i++){
      let x=0,y=0;
      for(let k=0;k<4;k++){
        const w=weights[i*4+k]/scale,b=joint[i*4+k];x+=w*Math.sin(b*2.4);y+=w*Math.cos(b*2.4);
      }
      attr.set([norm[3*i],norm[3*i+1],norm[3*i+2],uv[2*i],uv[2*i+1],x,y],7*i);
    }
    const index=Uint32Array.from(get(primitive.indices));
    const [out]=MeshoptSimplifier.simplifyWithAttributes(index,pos,3,attr,7,[.15,.15,.15,1.1,1.1,1,1],portraitLocks(stem,pos,index),
      Math.min(7000, Math.floor(index.length*.04/3))*3,.024,["Permissive","Regularize"]);
    const [remap]=MeshoptEncoder.reorderMesh(out,true,false),inverse=new Uint32Array(pos.length/3);
    for(let i=0;i<remap.length;i++)if(remap[i]!==0xffffffff)inverse[remap[i]]=i;
    for(let i=0;i<out.length;i++)out[i]=inverse[out[i]];
    const encoded=MeshoptEncoder.encodeIndexBuffer(new Uint8Array(out.buffer),out.length,4),entry=Buffer.alloc(12);
    entry.writeUInt16LE(m);entry.writeUInt16LE(j,2);entry.writeUInt32LE(out.length,4);entry.writeUInt32LE(encoded.length,8);
    chunks.push(entry,encoded);
  }
  await writeFile(path,gzipSync(Buffer.concat(chunks),{level:7}));
}
