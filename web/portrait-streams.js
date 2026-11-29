import {InterleavedBuffer, InterleavedBufferAttribute} from "three";

// Fetch attributes that the portrait vertex programs consume together in one
// aligned stream. Keep the glTF indices, values, normalization and vertex IDs.
export function packPortraitStreams(g) {
  function pack(names,Type,stride){
    const attributes=names.map(name=>g.getAttribute(name));
    if(attributes.some(a=>!a || !(a.array instanceof Type)))return;
    const count=attributes[0].count;
    if(attributes.some(a=>a.count!==count) || attributes.reduce((n,a)=>n+a.itemSize,0)!==stride)return;
    const stream=new InterleavedBuffer(new Type(count*stride),stride);
    let offset=0;
    for(const [i,a] of attributes.entries()){
      const src=a.array,step=a.isInterleavedBufferAttribute?a.data.stride:a.itemSize;
      const first=a.isInterleavedBufferAttribute?a.offset:0;
      for(let v=0;v<count;v++){
        const from=first+v*step,to=v*stride+offset;
        for(let c=0;c<a.itemSize;c++)stream.array[to+c]=src[from+c];
      }
      g.setAttribute(names[i],new InterleavedBufferAttribute(stream,a.itemSize,offset,a.normalized));
      offset+=a.itemSize;
    }
  }
  pack(["position","normal","uv"],Float32Array,8);
  pack(["skinIndex","skinWeight","headRegion","hairShell"],Uint8Array,16);
}
