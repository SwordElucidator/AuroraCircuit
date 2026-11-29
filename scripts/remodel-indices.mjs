// Reuse original vertex identities through every collapse. Each tier compacts
// its own vertex pool after all of its index streams have been selected.
import {readFileSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {MeshoptSimplifier as opt, MeshoptEncoder as encoder} from "meshoptimizer";
import {BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute} from "three";
import {bakeCavity} from "../web/cavity.js";
const [folder, targets, surface] = process.argv.slice(2);
function read(name, Type) {
  const data=readFileSync(join(folder,name));
  return new Type(data.buffer,data.byteOffset,data.byteLength/Type.BYTES_PER_ELEMENT);
}
await Promise.all([opt.ready, encoder.ready]);
const xyz=read("pos.bin",Float32Array), features=read("features.bin",Float32Array);
let indices=read("indices.bin",Uint32Array);
const weights=[.20,.20,.20,3,3,.42,.42,1.4,1.4,1.9];
let chartPositions;
function separateCharts(){
  // Distinguish coincident copies on different texture islands during a collapse.
  // The output indices still refer to the original, unshifted render positions.
  const parent=Uint32Array.from({length:xyz.length/3},(_,i)=>i);
  function root(i){
    while(i!==parent[i]){parent[i]=parent[parent[i]];i=parent[i];}
    return i;
  }
  for(let i=0;i<indices.length;i+=3){
    const a=root(indices[i]),b=root(indices[i+1]),c=root(indices[i+2]);
    parent[b]=a;parent[c]=a;
  }
  const split=xyz.slice();
  for(let i=0;i<parent.length;i++){
    const seed=root(i)*.73;
    split[3*i]+=.00008*Math.sin(seed);
    split[3*i+1]+=.00008*Math.cos(seed);
    split[3*i+2]+=.00008*Math.sin(seed*1.52);
  }
  return split;
}
if(surface==="native-uv"){
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new BufferAttribute(xyz,3));
  geometry.setAttribute("normal",new InterleavedBufferAttribute(new InterleavedBuffer(features,weights.length),3,0));
  bakeCavity(geometry);
  writeFileSync(join(folder,"cavity.bin"),geometry.getAttribute("cavity").array);
}
// The source patch stays verbatim through both portrait tiers. Protect the
// shared collar vertices when reducing the adjoining body so the seam stays closed.
let patch, body, boundary;
if(surface==="portrait-patch"){
  patch=read("patch.bin",Uint32Array);
  body=read("body.bin",Uint32Array);
  boundary=new Uint8Array(xyz.length/3);
  for(const vertex of patch) boundary[vertex]=1;
}
for(const [level,target] of JSON.parse(targets).entries()){
  if(patch && level<2){
    const remaining=target*3-patch.length;
    if(remaining<=0)throw Error("Protected source patch exceeds portrait budget");
    if(body.length>remaining){
      [body]=opt.simplifyWithAttributes(body,xyz,3,features,weights.length,weights,boundary,remaining,.12,["Permissive","Regularize"]);
      if(body.length>remaining)throw Error("Protected collar exceeds body budget");
    }
    indices=new Uint32Array(patch.length+body.length);
    indices.set(patch);indices.set(body,patch.length);
  }else if(indices.length > target*3){
    const locks=read("anchors.bin",Uint8Array);
    let [result]=opt.simplifyWithAttributes(indices,xyz,3,features,weights.length,weights,locks,target*3,.035,["Regularize"]);
    if(result.length>target*3){
      chartPositions ??= separateCharts();
      [result]=opt.simplifyWithAttributes(indices,chartPositions,3,features,weights.length,weights,null,target*3,.12,["Permissive","Regularize"]);
    }
    if(!result.length || result.length>target*3) throw Error("Could not meet triangle budget "+target);
    indices=result;
  }
  // Optimize index order without changing the shared source vertex table.
  const ordered=indices.slice(), [remap]=encoder.reorderMesh(ordered,true,false);
  const reverse=new Uint32Array(xyz.length/3);
  for(let i=0;i<remap.length;i++) if(remap[i]!==0xffffffff)reverse[remap[i]]=i;
  for(let i=0;i<ordered.length;i++)ordered[i]=reverse[ordered[i]];
  writeFileSync(join(folder,"level-"+level+".bin"),new Uint8Array(ordered.buffer,ordered.byteOffset,ordered.byteLength));
}
