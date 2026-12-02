// Reindex portrait draw ranges in first-use order. Every GPU attribute is
// copied as its original integer/float bits, including normalized byte weights.
import {BufferAttribute,BufferGeometry,InterleavedBuffer,InterleavedBufferAttribute} from 'three';
export function portraitPages(original,limit=62000,ranges=original.userData.portraitParts,includeMorphs=false){
 const pages=[];
 const map=new Int32Array(original.attributes.position.count).fill(-1);
 for(const [group,[start,count]] of ranges.entries()){
  if(!count)continue;
  const source=[],values=[];
  function finish(){
   if(!source.length)return;
   const geometry=new BufferGeometry(),streams=new Map();
   function copy(attribute){
    const inter=attribute.isInterleavedBufferAttribute,parent=inter?attribute.data:attribute;
    const stride=inter?parent.stride:attribute.itemSize;
    let stream=streams.get(parent);
    if(!stream){
     const input=parent.array,out=new input.constructor(source.length*stride);
     for(let i=0;i<source.length;i++){const a=source[i]*stride,b=i*stride;for(let j=0;j<stride;j++)out[b+j]=input[a+j];}
     stream=inter?new InterleavedBuffer(out,stride):new BufferAttribute(out,stride,attribute.normalized);
     streams.set(parent,stream);
    }
    return inter?new InterleavedBufferAttribute(stream,attribute.itemSize,attribute.offset,attribute.normalized):stream;
   }
   for(const [key,attribute] of Object.entries(original.attributes)){
    if(!attribute.isInstancedBufferAttribute)geometry.setAttribute(key,copy(attribute));
   }
   if(includeMorphs && includeMorphs[group]){
    geometry.morphTargetsRelative=original.morphTargetsRelative;
    for(const [key,targets] of Object.entries(original.morphAttributes)){
     geometry.morphAttributes[key]=targets.map(copy);
    }
   }
   geometry.setIndex(new BufferAttribute(Uint16Array.from(values),1));
   pages.push({group,geometry});
   for(let i=0;i<source.length;i++)map[source[i]]=-1;
   source.length=0;values.length=0;
  }
  for(let i=start,end=start+count;i<end;i+=3){
   if(source.length+3>limit)finish();
   for(let k=0;k<3;k++){
    const vertex=original.index.array[i+k];let local=map[vertex];
    if(local<0){local=source.length;map[vertex]=local;source.push(vertex);}
    values.push(local);
   }
  }
  finish();
 }
 return pages;
}
