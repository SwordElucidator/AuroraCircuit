// Meshopt-compress render buffers in the distributable GLB. Keep the authoring
// GLBs directly readable by DCC tools. All four draw ranges use the same remap.
import {readFile,writeFile} from "node:fs/promises";
import {deflateSync,inflateSync} from "node:zlib";
import {MeshoptEncoder} from "meshoptimizer";
const extension="EXT_meshopt_compression";
const indexType=type=>type===5123?Uint16Array:Uint32Array;

export async function packageFighter(file) {
  await MeshoptEncoder.ready;
  const source=await readFile(file), end=20+source.readUInt32LE(12);
  const doc=JSON.parse(source.toString("utf8",20,end)),binary=source.subarray(end+8);
  const views=doc.bufferViews, streams=new Map();
  function data(id){
    const {byteOffset=0,byteLength}=views[id];
    return binary.subarray(byteOffset,byteOffset+byteLength);
  }
  for(const mesh of doc.meshes)for(const prim of mesh.primitives){
    const position=doc.accessors[prim.attributes.POSITION], vertexCount=position.count;
    const main=doc.accessors[prim.indices], Index=indexType(main.componentType);
    const raw=data(main.bufferView), indices=new Index(raw.buffer,raw.byteOffset,main.count);
    const nextId=new Int32Array(vertexCount).fill(-1), oldId=new Uint32Array(vertexCount);
    let used=0;
    for(const old of indices)if(nextId[old]<0){oldId[used]=old;nextId[old]=used++;}
    if(used!==vertexCount)throw Error("Portrait not compacted: "+file);
    const coverage=inflateSync(Buffer.from(prim.extras.complexionV1,"base64"));
    prim.extras.complexionV1=deflateSync(Buffer.from(oldId.map(old=>coverage[old]))).toString("base64");
    const indicesToPack=[main,...prim.extras.battleLodsV1];
    if(prim.extras.splitLodsV1)indicesToPack.push(...prim.extras.splitLodsV1);
    if(prim.extras.awakeningLodV1)indicesToPack.push(prim.extras.awakeningLodV1);
    if(prim.extras.portraitCrownLodV1)indicesToPack.push(prim.extras.portraitCrownLodV1);
    for(const entry of indicesToPack){
      const bytes=data(entry.bufferView),Type=indexType(entry.componentType);
      const original=new Type(bytes.buffer,bytes.byteOffset,entry.count);
      const remapped=original.map(old=>nextId[old]);
      streams.set(entry.bufferView,{data:new Uint8Array(remapped.buffer),count:entry.count,stride:Type.BYTES_PER_ELEMENT,mode:"TRIANGLES"});
    }
    for(const [key,id] of Object.entries(prim.attributes)){
      const a=doc.accessors[id],orig=data(a.bufferView),stride=orig.length/vertexCount;
      const reordered=Buffer.allocUnsafe(orig.length);
      for(let i=0;i<vertexCount;i++) orig.copy(reordered,i*stride,oldId[i]*stride,(oldId[i]+1)*stride);
      if(a.componentType===5126 && ["POSITION","NORMAL","TANGENT","TEXCOORD_0"].includes(key)){
        const values=new Float32Array(reordered.buffer,reordered.byteOffset,reordered.byteLength/4);
        // Maximum position error per axis is 0.016 mm; UV error is below
        // 1/32 of a texel on a 4K atlas. The on-GPU attribute types stay native.
        const scale=key==="POSITION"?32768:key==="TEXCOORD_0"?65536:4096;
        for(let i=0;i<values.length;i++)values[i]=Math.round(values[i]*scale)/scale;
        if(a.min){a.min=a.min.map(v=>Math.round(v*scale)/scale);a.max=a.max.map(v=>Math.round(v*scale)/scale);}
      }
      streams.set(a.bufferView,{data:reordered,count:vertexCount,stride,mode:stride%4===0?"ATTRIBUTES":null});
    }
  }
  const chunks=[];let offset=0,virtual=0;
  for(const [i,v] of views.entries()){
    const part=streams.get(i);
    const encoded=part?.mode ? MeshoptEncoder.encodeGltfBuffer(part.data,part.count,part.stride,part.mode,0) : null;
    const bytes=encoded??part?.data??data(i);
    if(encoded){
      v.buffer=1;v.byteOffset=virtual;
      virtual+=v.byteLength;virtual+=(-virtual)&3;
      v.extensions={[extension]:{buffer:0,byteOffset:offset,byteLength:bytes.length,byteStride:part.stride,count:part.count,mode:part.mode}};
    }else{v.buffer=0;v.byteOffset=offset;}
    chunks.push(bytes);offset+=bytes.length;
    const pad=(-offset)&3;if(pad){chunks.push(Buffer.alloc(pad));offset+=pad;}
  }
  doc.extensionsRequired=[...new Set([...(doc.extensionsRequired??[]),extension])];
  doc.extensionsUsed=[...new Set([...(doc.extensionsUsed??[]),extension])];
  doc.buffers=[{byteLength:offset},{byteLength:virtual,extensions:{[extension]:{fallback:true}}}];
  const json=Buffer.from(JSON.stringify(doc)), pad=Buffer.alloc((-json.length)&3,32);
  const head=Buffer.alloc(20), tail=Buffer.alloc(8);head.write("glTF");head.writeUInt32LE(2,4);
  head.writeUInt32LE(28+json.length+pad.length+offset,8);head.writeUInt32LE(json.length+pad.length,12);head.write("JSON",16);
  tail.writeUInt32LE(offset);tail.write("BIN\0",4);
  await writeFile(file,Buffer.concat([head,json,pad,tail,...chunks]));
}
