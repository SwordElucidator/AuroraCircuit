export function driver(){
 const raf=()=>new Promise(requestAnimationFrame);
 window.shotBlock=async function(pilots,measure,capture){
   solo=false;ids=pilots;stage="tidal_lock";cfg.quality=1.3;await launch();
   if(screen!=="fight" || seats.length!==4)throw Error("Four local seats required");
   const gl=view.renderer.getContext(),timer=gl.getExtension("EXT_disjoint_timer_query_webgl2");
   if(!timer)throw Error("Native GPU timer unavailable");
   const gpu=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
   const info=view.renderer.info;info.autoReset=false;
   const volley=pilots[0]==="sylvie";
   const at=(t,i)=>{
     if(t===0 && volley && i===0)return {press:["special_melee"]};
     if(t===0 && volley && i===3)return {press:["sub_shot"]};
     const slot=pilots[i],n=t%108;
     if(t>=55 && t<53+108 && slot==="caster_a")return n===63?{x:-1,press:["sub_shot"]}:{};
     if(t>=55 && (n===61 || n===89)){
       const fork=n===61;
       const action=slot==="sylvie" && fork?"special_shot":slot==="chloe" && fork?"special_shot":
         slot==="polearm_z" && fork?"special_shot":"main_shot";
       return {press:[action],releaseShot:action==="main_shot"};
     }
     if(t>=55 && n===22)return {press:["main_shot"],releaseShot:true};
     return {};
   };
   for(const a of world.f){
     a.pos.set(a.slot%2?17:-8,0,-39+(a.slot>1?5:0));a.face.set(a.slot%2?-1:1,0,0);
   }
   for(let i=0;i<110;i++){stepWorld([{}, {}, {}, {}]);if(i%3===0){acc=1/60;render(1/60);}}
   const interleave=measure && typeof window.nextGPUFrame==="function";
   const q=[],calls=[],tri=[],active=[],kinds={},values=[];
   for(let t=0;t<245;t++){
     if(interleave)await window.nextGPUFrame(t);else await raf();
     stepWorld(world.f.map((_,i)=>at(t,i)));acc=1/60;
     const timed=measure && t>=64;
     const query=timed?gl.createQuery():null;
     info.reset();
     if(query)gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
     if(capture && t===capture.frame && capture.mask)await window.installShotMask(view,world);
     render(1/60);
     if(capture && t===capture.frame){
       info.autoReset=true;
       const weapons=world.weapons.filter(s=>s.pos).map(s=>[s.a?.slot,s.type,s.m?.variant,s.pos.toArray()]);
       return {frame:t,size:[gl.drawingBufferWidth,gl.drawingBufferHeight],weapons,
         drawCalls:info.render.calls,image:capture.mask?null:view.renderer.domElement.toDataURL(),
         mask:capture.mask?window.readShotMask(gl):null,gl:gl.getError()};
     }
     if(query){
       gl.endQuery(timer.TIME_ELAPSED_EXT);q.push(query);
       calls.push(info.render.calls);tri.push(info.render.triangles);
       active.push(world.weapons.filter(s=>!["pending","ward"].includes(s.type)).length);
       for(const s of world.weapons){const k=s.type+"/"+(s.m?.variant||s.m?.projectile_visual_style||"");kinds[k]=(kinds[k]||0)+1;}
     }
     if(interleave){gl.finish();await window.completedGPUFrame(t);}
   }
   if(measure){
     while(!gl.getQueryParameter(q.at(-1),gl.QUERY_RESULT_AVAILABLE)){
       if(interleave)await new Promise(r=>setTimeout(r,4));else await raf();
     }
     if(gl.getParameter(timer.GPU_DISJOINT_EXT))throw Error("Disjoint GPU timer");
     for(const query of q){values.push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);gl.deleteQuery(query);}
   }
   info.autoReset=true;
   return {gpu,size:[gl.drawingBufferWidth,gl.drawingBufferHeight],seats:seats.length,values,calls,tri,active,kinds,gl:gl.getError()};
 };
}
