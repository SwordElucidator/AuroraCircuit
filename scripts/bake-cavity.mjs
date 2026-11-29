// Only the generated distribution is rewritten. Unsupported future glTF
// layouts keep runtime baking. The original binary and other chunks are copied verbatim.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { BufferAttribute, BufferGeometry } from "three";
import { bakeCavity } from "../web/cavity.js";

const types=new Map([[5120,Int8Array],[5121,Uint8Array],[5122,Int16Array],
  [5123,Uint16Array],[5125,Uint32Array],[5126,Float32Array]]);

function readVector(doc, binary, index) {
  const access=doc.accessors[index], view=doc.bufferViews[access?.bufferView];
  if (!view || view.buffer!==0 || access.sparse || access.type!=="VEC3" || view.extensions) return;
  const Type=types.get(access.componentType);
  if (!Type) return;
  const size=Type.BYTES_PER_ELEMENT, stride=(view.byteStride ?? 3*size)/size;
  const start=binary.byteOffset+(view.byteOffset??0)+(access.byteOffset??0);
  if (!Number.isInteger(stride) || start%size) return;
  const source=new Type(binary.buffer,start,(access.count-1)*stride+3);
  const dest=new Type(access.count*3);
  for(let i=0; i<access.count; i++) for(let j=0; j<3; j++) dest[3*i+j]=source[i*stride+j];
  return new BufferAttribute(dest,3,!!access.normalized);
}

function bakeModel(file) {
  if(file.length<20)return;
  const jsonSize=file.readUInt32LE(12), next=20+jsonSize;
  if(next+8>file.length || file.toString("ascii",0,4)!=="glTF" || file.readUInt32LE(4)!==2 ||
      file.toString("ascii",16,20)!=="JSON" || file.readUInt32LE(next+4)!==0x004e4942)return;
  const doc=JSON.parse(file.toString("utf8",20,next)), binary=file.subarray(next+8,next+8+file.readUInt32LE(next));
  let changed=false;
  for(const mesh of doc.meshes??[]) for(const primitive of mesh.primitives) {
    if(primitive.targets?.length || primitive.extensions || primitive.attributes.NORMAL===undefined)continue;
    const position=readVector(doc,binary,primitive.attributes.POSITION), normal=readVector(doc,binary,primitive.attributes.NORMAL);
    if(!position || !normal)continue;
    const geometry=new BufferGeometry().setAttribute("position",position).setAttribute("normal",normal);
    bakeCavity(geometry);
    const values=geometry.attributes.cavity.array, pairs=Buffer.alloc(Math.ceil(values.length/2));
    for(let i=0;i<values.length;i++) pairs[i>>1] |= Math.round(values[i]/51) << ((i&1)*4);
    (primitive.extras??={}).cavityPairsV1=pairs.toString("base64");
    changed=true;
  }
  if(!changed)return;
  const json=Buffer.from(JSON.stringify(doc)), padding=Buffer.alloc((4-json.length%4)%4,0x20);
  const contents=Buffer.concat([file.subarray(0,20),json,padding,file.subarray(next)]);
  contents.writeUInt32LE(contents.length,8);
  contents.writeUInt32LE(json.length+padding.length,12);
  return contents;
}

export async function bakeFighterModels(directory) {
  for(const name of await readdir(directory)) {
    if(!name.endsWith(".glb"))continue;
    const path=new URL(name,directory), encoded=bakeModel(await readFile(path));
    if(encoded)await writeFile(path,encoded);
  }
}
