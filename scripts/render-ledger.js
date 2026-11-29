// Count actual submissions. Capture physical GL calls on measured frames
// so multi-range materials are visible alongside the high-level mesh/pass totals.
export function geometryLedger(view) {
  const renderer=view.renderer,gl=renderer.getContext();
  const actor=new WeakMap(),scenery=new WeakSet();
  view.environment.traverse(n=>scenery.add(n));
  view.models.forEach((m,i)=>{
    for(const model of [m,m.alt])model?.root.traverse(n=>actor.set(n,i));
  });
  const rows=[],drawRows=[],restore=[];
  let submissions;
  let counts,current;
  for(const name of ["drawArrays","drawElements","drawArraysInstanced","drawElementsInstanced"]){
    if(!gl[name])continue;
    const native=gl[name];
    gl[name]=function(...args){
      if(current){
        const indexed=name.includes("Elements"),instanced=name.endsWith("Instanced");
        const primitives=args[indexed?1:2],instances=instanced?args.at(-1):1;
        const mode=args[0],triangles=mode===gl.TRIANGLES?primitives/3*instances:
          mode===gl.TRIANGLE_STRIP || mode===gl.TRIANGLE_FAN?Math.max(0,primitives-2)*instances:0;
        submissions.push({...current,method:name,offset:indexed?args[3]:args[1],primitives,instances,triangles});
      }
      return native.apply(this,args);
    };
    restore.push(()=>{gl[name]=native;});
  }
  const draw=renderer.renderBufferDirect;
  renderer.renderBufferDirect=function(camera,scene,g,material,object,group){
    if(!counts)return draw.call(this,camera,scene,g,material,object,group);
    const shadow=material.isMeshDepthMaterial || material.isMeshDistanceMaterial;
    const tag=scenery.has(object)?'arena/'+(object.userData.shape || object.name || g.type):
      actor.has(object)?'fighter/'+actor.get(object)+(object.isSkinnedMesh?'/body':'/equipment'):
      object===view.sky || material.uniforms?.panorama && material.uniforms?.keyDir?'sky':
      'effects/'+(object.name || g.type)+'/'+material.type;
    const key=(shadow?'shadow/':'')+tag,before=this.info.render.triangles;
    current={pass:shadow?'shadow':this.getRenderTarget()?'offscreen':'canvas',
      category:key,mesh:object.name || object.userData.shape || object.type,geometry:g.type,material:material.type};
    try{draw.call(this,camera,scene,g,material,object,group);}
    finally{current=null;}
    counts[key]=(counts[key]||0)+this.info.render.triangles-before;
  };
  return {
    begin(){counts=Object.create(null);rows.push(counts);submissions=[];drawRows.push(submissions);},
    result(){renderer.renderBufferDirect=draw;restore.forEach(fn=>fn());return rows;},
    get submissions(){
      const ranked=drawRows.map((draws,index)=>({draws,index,total:draws.reduce((n,d)=>n+d.triangles,0)}))
        .sort((a,b)=>a.total-b.total);
      const frame=ranked[Math.max(0,Math.ceil(ranked.length/2)-1)];
      return frame && {measuredFrame:frame.index,triangles:frame.total,draws:frame.draws};
    }
  };
}
