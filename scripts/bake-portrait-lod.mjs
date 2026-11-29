// Render-only index stream. Lock every triangle vertex influenced by the head
// or hands to preserve the face, layered fringe, accessories and finger pose.
import {MeshoptEncoder,MeshoptSimplifier} from "meshoptimizer";
import {readFile,writeFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
const directory=process.argv[2] ? pathToFileURL(resolve(process.argv[2])+"/") : new URL("../assets/fighters/",import.meta.url);
const file=await readFile(new URL("yura.glb",directory)),end=20+file.readUInt32LE(12);
const doc=JSON.parse(file.toString("utf8",20,end)),primitive=doc.meshes[0].primitives[0];
function stream(id){
  const a=doc.accessors[id],v=doc.bufferViews[a.bufferView],components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
  const Type={5126:Float32Array,5121:Uint8Array,5123:Uint16Array,5125:Uint32Array}[a.componentType];
  if(!Type || !components || (v.byteStride && v.byteStride!==components*Type.BYTES_PER_ELEMENT) || a.sparse)throw Error("Unsupported portrait layout");
  return new Type(file.buffer,file.byteOffset+end+8+(v.byteOffset??0)+(a.byteOffset??0),components*a.count);
}
const a=primitive.attributes,pos=stream(a.POSITION),normal=stream(a.NORMAL),uv=stream(a.TEXCOORD_0);
const joints=stream(a.JOINTS_0),weights=stream(a.WEIGHTS_0),input=stream(primitive.indices),count=pos.length/3;
const skin=doc.skins[doc.nodes.find(n=>n.mesh===0).skin];
const protect=skin.joints.map(id=>/head|hand|finger/i.test(doc.nodes[id].name));
const feature=new Float32Array(8*count),locked=new Uint8Array(count);
for(let i=0;i<count;i++){
  feature.set(normal.subarray(3*i,3*i+3),8*i);feature.set(uv.subarray(2*i,2*i+2),8*i+3);
  let x=0,y=0;
  for(let k=0;k<4;k++){
    const bone=joints[4*i+k],w=weights[4*i+k]/255;
    x+=w*Math.sin(bone*2.4);y+=w*Math.cos(bone*2.4);if(w>.05 && protect[bone])locked[i]=1;
  }
  feature.set([x,y,weights[4*i]/255],8*i+5);
}
await Promise.all([MeshoptEncoder.ready,MeshoptSimplifier.ready]);
const [index]=MeshoptSimplifier.simplifyWithAttributes(input,pos,3,feature,8,
  [.32,.32,.32,2,2,1,1,.5],locked,Math.floor(input.length*.75/3)*3,.0004,["Regularize"]);
const [remap]=MeshoptEncoder.reorderMesh(index,true,false),inverse=new Uint32Array(count);
for(let k=0;k<remap.length;k++)if(remap[k]!==0xffffffff)inverse[remap[k]]=k;
for(let k=0;k<index.length;k++)index[k]=inverse[index[k]];
const header=Buffer.alloc(4);header.writeUInt32LE(index.length);
await writeFile(new URL("yura.near",directory),Buffer.concat([header,
  MeshoptEncoder.encodeIndexBuffer(new Uint8Array(index.buffer),index.length,4)]));
