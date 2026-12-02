// Four chase cameras repeatedly read two battle index ranges from a portrait mesh.
// Pack just those vertices in first-use order, preserving every attribute and morph bit.
import {BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute} from "three";

import {prepareSplitWaist} from "./portrait-surfaces.js";

function packRanges(source,splitIndices) {
  const lookup=new Int32Array(source.attributes.position.count).fill(-1);
  const vertices=[],indices=[],ranges=[];
  for(const tier of [3,2]){
    const alternate=splitIndices?.[tier-2];
    const [start,count]=alternate?[0,alternate.length]:source.userData.fighterRanges[tier];
    const buffer=alternate??source.index.array;
    ranges[tier]=[indices.length,count];
    for(let i=start;i<start+count;i++){
      const id=buffer[i];
      if(lookup[id]<0){lookup[id]=vertices.length;vertices.push(id);}
      indices.push(lookup[id]);
    }
  }
  const packed=new BufferGeometry(),streams=new Map();
  function gather(attribute){
    const shared=attribute.isInterleavedBufferAttribute,base=shared?attribute.data:attribute;
    let buffer=streams.get(base);
    if(!buffer){
      const stride=shared?base.stride:attribute.itemSize, input=base.array;
      const values=new input.constructor(vertices.length*stride);
      for(let j=0;j<vertices.length;j++){
        const offset=vertices[j]*stride;
        for(let k=0;k<stride;k++)values[j*stride+k]=input[offset+k];
      }
      buffer=shared?new InterleavedBuffer(values,stride):new BufferAttribute(values,stride,attribute.normalized);
      streams.set(base,buffer);
    }
    const result=shared?new InterleavedBufferAttribute(buffer,attribute.itemSize,attribute.offset,attribute.normalized):buffer;
    result.name=attribute.name; result.gpuType=attribute.gpuType;
    return result;
  }
  for(const [name,attribute] of Object.entries(source.attributes))packed.setAttribute(name,gather(attribute));
  for(const [name,targets] of Object.entries(source.morphAttributes))packed.morphAttributes[name]=targets.map(gather);
  packed.morphTargetsRelative=source.morphTargetsRelative;
  packed.setIndex(indices);
  packed.userData.fighterRanges=ranges;
  // Portrait ranges use offsets into the full index buffer.
  packed.userData.portraitRange=[-1,0];
  packed.boundingSphere=source.boundingSphere?.clone()??null;
  packed.boundingBox=source.boundingBox?.clone()??null;
  if(splitIndices)prepareSplitWaist(packed);
  return packed;
}

export function installSplitBattleGeometry(view){
  if(!view.renderer?.capabilities?.isWebGL2 || view.models.length<4)return;
  const meshes=[],pages=new Map();
  let released=false;
  for(const base of view.models)for(const model of [base,base.alt]){
    model?.root.traverse(mesh=>{
      const source=mesh.geometry;
      if(!mesh.isSkinnedMesh || !source?.userData.fighterRanges || source.groups.length)return;
      meshes.push({mesh,source});
    });
  }
  if(!meshes.length)return;
  const previous=view.scene.onBeforeRender,after=view.scene.onAfterRender;
  view.scene.onBeforeRender=function(...args){
    previous.apply(this,args);
    if(view.splitCount!==4)return;
    for(const {mesh,source} of meshes){
      if(!pages.has(source))pages.set(source,packRanges(source));
      mesh.geometry=pages.get(source);
    }
  };
  // Detached weapons may borrow their source geometry between render calls.
  view.scene.onAfterRender=function(...args){
    if(view.splitCount===4)for(const {mesh,source} of meshes)mesh.geometry=source;
    after.apply(this,args);
  };
  // Models and cached source geometry have independent lifetimes. Restore the
  // source before normal teardown so the asset cache retains its own ownership.
  view.releaseSplitGeometry=()=>{
    released=true;
    for(const {mesh,source} of meshes)mesh.geometry=source;
    for(const page of pages.values())page.dispose();
    pages.clear();
  };
  // Decode and gather once during loading. Older packages keep their battle
  // ranges, including when revisiting one that was first used in a duel.
  const unique=new Set(meshes.map(({source})=>source));
  return Promise.all([...unique].map(async source=>{
    const alternate=await source.userData.loadSplitIndices?.();
    if(alternate && !released){
      pages.get(source)?.dispose();
      pages.set(source,packRanges(source,alternate));
    }
  }));
}
