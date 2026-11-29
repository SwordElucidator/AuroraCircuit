import {portraitLocks} from "./portrait-lock.mjs";
import {headFrame,addHeadRegion} from "../web/head-region.js";
// Store only optimized indices. The full model keeps every UV, skin and morph stream.
import { BufferAttribute,BufferGeometry } from "three";
import { buildShadowRange } from "../web/shadow-lod.js";
import { MeshoptSimplifier, MeshoptEncoder } from "meshoptimizer";
import { readFile,writeFile,readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
const types={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
function attribute(doc,bin,id) {
  const a=doc.accessors[id],v=doc.bufferViews[a.bufferView],T=types[a.componentType],n=components[a.type];
  if(a.sparse||!v||v.extensions||v.buffer!==0)throw Error("Unsupported LOD accessor layout");
  const stride=(v.byteStride??n*T.BYTES_PER_ELEMENT)/T.BYTES_PER_ELEMENT;
  const values=new T(bin.buffer,bin.byteOffset+(v.byteOffset??0)+(a.byteOffset??0),(a.count-1)*stride+n);
  const scale=a.normalized?1/(2**(8*T.BYTES_PER_ELEMENT-(T===Int8Array||T===Int16Array?1:0))-1):1;
  return {count:a.count,at:(i,k=0)=>values[i*stride+k]*scale};
}
export async function bakeMainLods(directory) {
  await Promise.all([MeshoptEncoder.ready,MeshoptSimplifier.ready]);
  for(const name of await readdir(directory)){
    if(!name.endsWith(".glb") || ["iron_angel.glb","mecha_s_mecha.glb"].includes(name))continue;
    const file=await readFile(new URL(name,directory)),end=20+file.readUInt32LE(12);
    const doc=JSON.parse(file.toString("utf8",20,end)),bin=file.subarray(end+8),parts=[],header=[];
    for(const [m,mesh] of doc.meshes.entries())for(const [j,p] of mesh.primitives.entries()){
      const a=p.attributes;
      if(p.targets?.length || a.JOINTS_0===undefined || doc.accessors[p.indices].count<30000)continue;
      const pos=attribute(doc,bin,a.POSITION),norm=attribute(doc,bin,a.NORMAL),uv=attribute(doc,bin,a.TEXCOORD_0);
      const joints=attribute(doc,bin,a.JOINTS_0),weights=attribute(doc,bin,a.WEIGHTS_0),idx=attribute(doc,bin,p.indices);
      const xyz=new Float32Array(pos.count*3),attrs=new Float32Array(pos.count*9);
      for(let i=0;i<pos.count;i++){
        for(let k=0;k<3;k++){xyz[3*i+k]=pos.at(i,k);attrs[9*i+k]=norm.at(i,k);}
        for(let k=0;k<2;k++)attrs[9*i+3+k]=uv.at(i,k);
        // Two independent smooth signatures penalize collapses across different joints.
        let u=0,v=0;
        for(let k=0;k<4;k++){const joint=joints.at(i,k),w=weights.at(i,k);u+=Math.sin(joint*2.4)*w;v+=Math.cos(joint*2.4)*w;}
        attrs.set([u,v,weights.at(i,0),weights.at(i,1)],9*i+5);
      }
      const indices=Uint32Array.from({length:idx.count},(_,i)=>idx.at(i));
      const locked=portraitLocks(name.slice(0,-4),xyz,indices);
      const levels=[];
      for(const [fraction,error,cap] of [[.34,.008,54000],[.12,.022,20000]]){
        const [reduced,residual]=MeshoptSimplifier.simplifyWithAttributes(indices,xyz,3,attrs,9,
          [.2,.2,.2,1.2,1.2,.8,.8,.35,.35],locked,Math.min(cap,Math.floor(indices.length*fraction/3))*3,error,["Permissive","Regularize"]);
        const [remap]=MeshoptEncoder.reorderMesh(reduced,true,false);
        const reverse=new Uint32Array(pos.count);
        for(let k=0;k<remap.length;k++)if(remap[k]!==0xffffffff)reverse[remap[k]]=k;
        for(let k=0;k<reduced.length;k++)reduced[k]=reverse[reduced[k]];
        const data=MeshoptEncoder.encodeIndexBuffer(new Uint8Array(reduced.buffer),reduced.length,4);
        levels.push({count:reduced.length,bytes:data.length,error:residual});parts.push(data);
      }
      const attribute4=(attribute,Type)=>new BufferAttribute(Type.from({length:pos.count*4},(_,i)=>attribute.at(i>>2,i%4)),4);
      const geometry=new BufferGeometry().setIndex(new BufferAttribute(indices,1))
        .setAttribute("position",new BufferAttribute(xyz,3)).setAttribute("skinIndex",attribute4(joints,Uint16Array))
        .setAttribute("skinWeight",attribute4(weights,Float32Array));
      const shadow=buildShadowRange(geometry);
      if(shadow){
        const reduced=geometry.index.array.subarray(shadow.full);
        const bytes=MeshoptEncoder.encodeIndexBuffer(new Uint8Array(reduced.buffer,reduced.byteOffset,reduced.byteLength),reduced.length,4);
        levels.push({count:reduced.length,bytes:bytes.length});parts.push(bytes);
      }
      const entry={m,j,vertices:pos.count,full:idx.count,protectedVertices:locked.reduce((n,v)=>n+v,0),levels};
      const owner=doc.nodes.find(n=>n.mesh===m && n.skin!==undefined);
      if(owner){
        const id=name.slice(0,-4),rig=doc.skins[owner.skin].joints.map(j=>doc.nodes[j].name??"");
        geometry.userData.complexionV1=p.extras?.complexionV1;
        addHeadRegion(geometry,rig,headFrame(id),id);
        const {headRegion,hairShell}=geometry.attributes,combined=new Uint8Array(pos.count*8);
        for(let i=0;i<pos.count;i++)for(let k=0;k<4;k++){
          combined[8*i+k]=headRegion.array[4*i+k];combined[8*i+4+k]=hairShell.array[4*i+k];
        }
        // Three r160 ships the version-zero meshopt vertex decoder.
        entry.portraitV1=Buffer.from(MeshoptEncoder.encodeGltfBuffer(combined,pos.count,8,"ATTRIBUTES")).toString("base64");
      }
      header.push(entry);
    }
    const json=Buffer.from(JSON.stringify(header)),size=Buffer.alloc(4);size.writeUInt32LE(json.length);
    await writeFile(new URL(name.replace(/\.glb$/,".lod"),directory),Buffer.concat([size,json,...parts]));
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  await bakeMainLods(process.argv[2] ? pathToFileURL(resolve(process.argv[2])+"/") : new URL("../assets/fighters/",import.meta.url));
