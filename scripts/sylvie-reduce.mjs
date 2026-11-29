// Preserve all original triangles incident on the neck, head, ears and crown.
import {MeshoptSimplifier} from 'meshoptimizer';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const path=process.argv[2];
function read(name,Type){
  const b=readFileSync(join(path,name));
  return new Type(b.buffer,b.byteOffset,b.byteLength/Type.BYTES_PER_ELEMENT);
}
const pos=read('position.bin',Float32Array),indices=read('index.bin',Uint32Array);
const uv=read('uv.bin',Float32Array),lock=read('lock.bin',Uint8Array);
await MeshoptSimplifier.ready;
const [out,error]=MeshoptSimplifier.simplifyWithAttributes(indices,pos,3,uv,2,[1,1],lock,399000*3,.015,['Regularize']);
writeFileSync(join(path,'reduced.bin'),Buffer.from(out.buffer,out.byteOffset,out.byteLength));
console.log('Source and simplified triangles',indices.length/3,out.length/3,'error',error);
