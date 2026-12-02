// Quarter-view indices reuse the production skin, materials, UVs and expressions.
import {MeshoptEncoder,MeshoptSimplifier} from "meshoptimizer";
import {readFile,rename,stat,unlink,writeFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
const types={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};

export async function bakeSplitLods(file){
  const initial=await stat(file),raw=await readFile(file),end=20+raw.readUInt32LE(12);
  const doc=JSON.parse(raw.toString("utf8",20,end));
  const primitives=doc.meshes.flatMap(mesh=>mesh.primitives).filter(p=>p.extras?.battleLodsV1);
  if(!primitives.length || primitives.every(p=>p.extras.splitLodRevision===2))return;
  const previous=primitives.flatMap(p=>p.extras.splitLodsV1??[]).map(l=>l.bufferView).sort((a,b)=>a-b);
  let bin=raw.subarray(end+8);
  if(previous.length){
    if(previous.some((id,i)=>id!==doc.bufferViews.length-previous.length+i))
      throw Error("Grid streams must be the final authoring buffer views");
    bin=bin.subarray(0,doc.bufferViews[previous[0]].byteOffset);
    doc.bufferViews.length=previous[0];
  }
  const chunks=[bin];
  let offset=bin.length;
  function stream(entry,width){
    const view=doc.bufferViews[entry.bufferView],type=types[entry.componentType];
    if(view.byteStride || offset%4)throw Error("Expected aligned authoring buffers");
    return new type(bin.buffer,bin.byteOffset+(view.byteOffset??0)+(entry.byteOffset??0),entry.count*width);
  }
  await Promise.all([MeshoptEncoder.ready,MeshoptSimplifier.ready]);
  for(const prim of primitives){
    const lod=prim.extras?.battleLodsV1;

    const attr=(key,k)=>stream(doc.accessors[prim.attributes[key]],k);
    const pos=attr("POSITION",3),norm=attr("NORMAL",3),uv=attr("TEXCOORD_0",2);
    const joints=attr("JOINTS_0",4),weights=attr("WEIGHTS_0",4);
    const count=pos.length/3,features=new Float32Array(count*7);
    const divisor=weights instanceof Float32Array?1:weights.BYTES_PER_ELEMENT===2?65535:255;
    for(let i=0;i<count;i++){
      let u=0,v=0;
      for(let j=i*4;j<i*4+4;j++){u+=Math.sin(joints[j])*weights[j]/divisor;v+=Math.cos(joints[j])*weights[j]/divisor;}
      features.set([norm[3*i],norm[3*i+1],norm[3*i+2],uv[2*i],uv[2*i+1],u,v],7*i);
    }
    const standard=file.includes("/standard/");
    prim.extras.splitLodsV1=[];
    prim.extras.splitLodRevision=2;
    for(const [i,target,error] of [[1,standard?11000:14500,.011],[2,standard?3100:4100,.027]]){
      const source=stream(lod[i],1);
      // UV islands on these atlases can be just a few pixels wide. Replacing
      // one seam corner can sample an entirely different garment. Keep every
      // close-up upper-body corner and simplify the lower body independently.
      const retained=[],editable=[],locked=new Uint8Array(count);
      for(let k=0;k<source.length;k+=3){
        const a=source[k],b=source[k+1],c=source[k+2];
        if(i===1 && Math.max(pos[3*a+1],pos[3*b+1],pos[3*c+1])>1.08){
          retained.push(a,b,c);locked[a]=locked[b]=locked[c]=1;
        }else editable.push(a,b,c);
      }
      const [rest,residual]=editable.length ? MeshoptSimplifier.simplifyWithAttributes(
        Uint32Array.from(editable),pos,3,features,7,[.2,.2,.2,4.,4.,1.2,1.2],locked,
        Math.min(editable.length,Math.max(3,target*3-retained.length)),error,["LockBorder"]
      ) : [[],0];
      const index=new Uint32Array(retained.length+rest.length);
      index.set(retained);index.set(rest,retained.length);
      const [remap]=MeshoptEncoder.reorderMesh(index,true,false),inverse=new Uint32Array(count);
      for(let k=0;k<remap.length;k++)if(remap[k]!==0xffffffff)inverse[remap[k]]=k;
      for(let k=0;k<index.length;k++)index[k]=inverse[index[k]];
      const bytes=Buffer.from(index.buffer,index.byteOffset,index.byteLength);
      prim.extras.splitLodsV1.push({bufferView:doc.bufferViews.length,componentType:5125,count:index.length,error:residual,retainedUpperTriangles:retained.length/3});
      doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length});
      offset+=bytes.length;chunks.push(bytes);
    }
  }
  if(chunks.length===1)return;
  doc.buffers[0].byteLength=offset;
  const json=Buffer.from(JSON.stringify(doc)),n=(json.length+3)&~3,h=Buffer.alloc(28+n,32);
  h.write("glTF");h.writeUInt32LE(2,4);h.writeUInt32LE(h.length+offset,8);
  h.writeUInt32LE(n,12);h.write("JSON",16);json.copy(h,20);h.writeUInt32LE(offset,20+n);h.write("BIN\0",24+n);
  const temp=file+"."+process.pid+".tmp";await writeFile(temp,Buffer.concat([h,...chunks]),{flag:"wx",mode:initial.mode&0o777});
  try{const check=await stat(file);if(check.ino!==initial.ino||check.mtimeMs!==initial.mtimeMs)throw Error("Concurrent model edit: "+file);
    await rename(temp,file);}catch(e){await unlink(temp);throw e;}
  console.log(file,doc.meshes[0].primitives[0].extras.splitLodsV1.map(l=>l.count/3).join("/"));
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)for(const p of process.argv.slice(2))await bakeSplitLods(p);
