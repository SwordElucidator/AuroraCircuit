// Count GL allocation requests from model load through warm-up. Driver heap
// padding and shared OS memory are not observable through WebGL.
export function watchRenderStorage(gl){
  const original=new Map(),textures=new Map(),buffers=new Map();
  const bindings=new Map(),units=new Map();let unit=gl.TEXTURE0;
  const wrap=(method,record)=>{
    if(!gl[method])return;
    const fn=gl[method];original.set(method,fn);
    gl[method]=function(...args){const result=fn.apply(this,args);record(...args);return result;};
  };
  const cube=t=>t>=gl.TEXTURE_CUBE_MAP_POSITIVE_X && t<=gl.TEXTURE_CUBE_MAP_NEGATIVE_Z;
  const key=t=>unit+"/"+(cube(t)?gl.TEXTURE_CUBE_MAP:t);
  const texel=new Map([[gl.R8,1],[gl.RG8,2],[gl.RGB8,3],[gl.SRGB8,3],[gl.RGBA8,4],[gl.SRGB8_ALPHA8,4],
    [gl.R16F,2],[gl.RG16F,4],[gl.RGBA16F,8],[gl.R32F,4],[gl.RG32F,8],[gl.RGBA32F,16],
    [gl.DEPTH_COMPONENT16,2],[gl.DEPTH_COMPONENT24,4],[gl.DEPTH24_STENCIL8,4]]);
  function bpp(format,type){
    if(texel.has(format))return texel.get(format);
    const channels=format===gl.RGB?3:format===gl.LUMINANCE||format===gl.ALPHA?1:4;
    return channels*(type===gl.FLOAT?4:type===gl.HALF_FLOAT?2:1);
  }
  function image(target,layer,bytes){
    const handle=units.get(key(target));if(!handle)return;
    if(!textures.has(handle))textures.set(handle,new Map());
    textures.get(handle).set(target+"/"+layer,bytes);
  }
  function storage(t,levels,fmt,w,h,d=1){
    let n=0;for(let i=0;i<levels;i++){
      n+=w*h*d*bpp(fmt);w=Math.max(1,w>>1);h=Math.max(1,h>>1);
      if(t===gl.TEXTURE_3D)d=Math.max(1,d>>1);
    }
    image(t,0,n*(t===gl.TEXTURE_CUBE_MAP?6:1));
  }
  wrap("activeTexture",u=>unit=u);wrap("bindTexture",(t,o)=>units.set(key(t),o));
  wrap("texStorage2D",storage);wrap("texStorage3D",storage);
  wrap("texImage2D",(t,l,fmt,...args)=>{
    const explicit=args.length>=6,src=args[2];
    const w=explicit?args[0]:src?.width,h=explicit?args[1]:src?.height;
    if(w&&h)image(t,l,w*h*bpp(fmt,explicit?args[4]:args[1]));
  });
  wrap("deleteTexture",t=>textures.delete(t));
  wrap("bindBuffer",(t,b)=>bindings.set(t,b));
  wrap("bufferData",(t,data,usage,srcOffset=0,count=0)=>{
    const b=bindings.get(t);if(b)buffers.set(b,typeof data==="number"?data:
      count?count*data.BYTES_PER_ELEMENT:Math.max(0,(data?.byteLength||0)-srcOffset*(data?.BYTES_PER_ELEMENT||1)));
  });
  wrap("deleteBuffer",b=>buffers.delete(b));
  const decodes=[],decode=window.createImageBitmap;
  if(decode)window.createImageBitmap=async function(...args){
    const start=performance.now(),image=await decode.apply(this,args);
    decodes.push({width:image.width,height:image.height,ms:performance.now()-start});
    return image;
  };
  return (scene,final=true)=>{
    if(final){
      if(decode)window.createImageBitmap=decode;
      for(const [method,fn] of original)gl[method]=fn;
    }
    const sum=rows=>Array.from(rows).reduce((a,b)=>a+b,0);
    const geometries=new Set();scene.traverse(o=>{if(o.visible && o.geometry)geometries.add(o.geometry);});
    return {textureStorageBytes:sum(Array.from(textures.values(),m=>sum(m.values()))),
      bufferStorageBytes:sum(buffers.values()),textures:textures.size,buffers:buffers.size,
      sceneVertices:sum(Array.from(geometries,g=>g.attributes.position?.count||0)),imageDecodes:decodes};
  };
}
