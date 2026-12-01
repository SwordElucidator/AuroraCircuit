import {watchRenderStorage} from "./render-memory.js";
import { geometryLedger } from "./render-ledger.js";
// Run from a development page. Separate contexts include each version's own
// framebuffer flags, programs and first-use costs. AB/BA compares equal ticks.
import { View } from "../web/view.js";
import { Match, prepare } from "../web/combat.js";
import {loadOfficialPackages,mountPackages} from "../web/fighter-packages.js";
import {stagesIn} from "../web/stage-packages.js";
import { advanceReplay, renderScenarios, stageReplay } from "./render-scenarios.js";

const nextFrame = () => new Promise(requestAnimationFrame);
async function waitForGPU(gl){
  const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  gl.flush();
  try{
    for(let n=0;n<180;n++){
      const status=gl.clientWaitSync(fence,0,0);
      if(status===gl.CONDITION_SATISFIED || status===gl.ALREADY_SIGNALED)return;
      if(status===gl.WAIT_FAILED)throw Error("GPU fence failed");
      await nextFrame();
    }
    throw Error("GPU fence timed out");
  }finally{gl.deleteSync(fence);}
}
function percentiles(values) {
  const sorted = [...values].sort((a,b)=>a-b);
  return [.5,.95].map(q=>sorted[Math.ceil(sorted.length*q)-1]);
}
// Non-overlapping 8 px luminance windows, including partial tiles at the edge.
// Report changed windows separately so an unchanged sky cannot hide a damaged face.
function structuralSimilarity(a,b,width,rect) {
  const height=a.length/(4*width), scores=[], active=[];
  const [left,bottom,right,top]=rect??[0,0,width,height];
  for(let y=bottom;y<top;y+=8) for(let x=left;x<right;x+=8) {
    let sa=0,sb=0,aa=0,bb=0,ab=0,n=0,different=false;
    for(let j=y;j<Math.min(top,y+8);j++) for(let k=x;k<Math.min(right,x+8);k++) {
      const i=4*(j*width+k);
      const u=.2126*a[i]+.7152*a[i+1]+.0722*a[i+2],v=.2126*b[i]+.7152*b[i+1]+.0722*b[i+2];
      sa+=u;sb+=v;aa+=u*u;bb+=v*v;ab+=u*v;n++;different ||= u!==v;
    }
    const ma=sa/n,mb=sb/n;
    const score=(2*ma*mb+6.5025)*(2*(ab/n-ma*mb)+58.5225)/
      ((ma*ma+mb*mb+6.5025)*(aa/n-ma*ma+bb/n-mb*mb+58.5225));
    scores.push(score);if(different)active.push(score);
  }
  const mean=arr=>arr.length?arr.reduce((a,b)=>a+b,0)/arr.length:1;
  active.sort((a,b)=>a-b);
  return {ssim:mean(scores),changedWindowSSIM:mean(active),changedWindowP05:active[Math.floor(active.length*.05)]??1};
}
function comparePixels(a,b,width) {
  let changed=0,over8=0,max=0,total=0,x0=width,y0=a.length/4/width,x1=-1,y1=-1;
  for (let i=0;i<a.length;i+=4) {
    let peak=0;
    for (let c=0;c<3;c++) {const d=Math.abs(a[i+c]-b[i+c]); peak=Math.max(peak,d);total+=d;}
    if (peak) {
      changed++;
      const x=(i/4)%width,y=Math.floor(i/4/width);
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    }
    if (peak>8) over8++;
    max=Math.max(max,peak);
  }
  return {...structuralSimilarity(a,b,width),changed,over8,max,mean:total/(a.length*.75),boundsBottomLeft:changed?[x0,y0,x1,y1]:null};
}

// Enable only for dedicated diagnostics. Track the actual GL texture handle so
// an unrelated upload, or an update of the same pose, doesn't inflate the count.
function observeSkin(renderer, scene) {
  const gl=renderer.getContext(), skeletons=new Set(), handles=new WeakSet(), bindings=new Map();
  const counts={updates:0,uploads:0};
  let unit=gl.getParameter(gl.ACTIVE_TEXTURE);
  for(const method of ["activeTexture","bindTexture","texSubImage2D"]) {
    const call=gl[method].bind(gl);
    gl[method]=(...args)=>{
      if(method==="activeTexture")unit=args[0];
      else if(method==="bindTexture" && args[0]===gl.TEXTURE_2D)bindings.set(unit,args[1]);
      else if(method==="texSubImage2D" && handles.has(bindings.get(unit)))counts.uploads++;
      return call(...args);
    };
  }
  scene.traverse(node=>{
    const skeleton=node.skeleton;
    if(!skeleton || skeletons.has(skeleton))return;
    skeletons.add(skeleton);
    const update=skeleton.update.bind(skeleton);
    skeleton.update=()=>{
      const before=skeleton.boneTexture?.version;
      update();
      if(before!==skeleton.boneTexture?.version)counts.updates++;
      const texture=skeleton.boneTexture && renderer.properties.get(skeleton.boneTexture).__webglTexture;
      if(texture)handles.add(texture);
    };
  });
  return counts;
}

export async function benchmarkRendering(options={}) {
  const {scenario,baseline,candidate,samples=120,warmup=32,width=1280,height=720,onCapture,inspectShader}=options;
  if (scenario && !renderScenarios[scenario]) throw Error("Unknown render scenario "+scenario);
  const {stage="polar_dock",ids=["yura","suzune"],seats=[0,1],quality=1,stress=false}=
    {...renderScenarios[scenario],...options};
  if (!Number.isInteger(samples)||samples<1) throw Error("Expected a positive sample count");
  const read=path=>fetch(path).then(r=>r.json());
  const raw=await read("/assets/game-data.json");
  let data;
  if (renderScenarios[scenario]?.cpuDuel) {
    const packages=await loadOfficialPackages(read);
    mountPackages(packages);
    data=prepare({defaults:raw.defaults,stages:stagesIn(packages),
      roster:Object.fromEntries(packages.flatMap(p=>p.entries.map(e=>[e.id,e.definition])))},{legacyRoster:false});
  } else data=prepare(raw);
  const classes=await Promise.all([...(baseline?[baseline]:[]),candidate].map(async url=>url?(await import(url)).View:View));
  const runs=[], audits=[];
  try {
    const initOrder=options.reverseInit ? [...classes.keys()].reverse() : [...classes.keys()];
    for (const index of initOrder) {
      const Class=classes[index];
      const canvas=document.createElement("canvas");
      canvas.style.cssText=`position:fixed;inset:0;width:${width}px;height:${height}px;pointer-events:none`;
      document.body.append(canvas);
      const view=new Class(canvas), renderer=view.renderer, gl=renderer.getContext();
      const timer=gl.getExtension("EXT_disjoint_timer_query_webgl2");
      const run={canvas,view,renderer,gl,timer,scenario,queries:[],gpu:[],cpu:[],calls:[],tri:[],peakWeapons:{},audit:[],shaderCpuMs:0};
      runs[index]=run;
      if(options.trackTargets){
        run.targetEvents={create:0,remove:0,storage:0};
        for(const [method,event] of [["createFramebuffer","create"],["deleteFramebuffer","remove"],["texStorage2D","storage"]]){
          const submit=gl[method].bind(gl);
          gl[method]=(...args)=>{if(run.measuringPass)run.targetEvents[event]++;return submit(...args);};
        }
      }
      run.simulation=[];run.submission=[];
      if(options.trackUploads){
        run.uploads={};
        const upload=gl.texSubImage2D.bind(gl);
        gl.texSubImage2D=(...args)=>{
          const start=performance.now(),result=upload(...args);
          if(run.measuringPass){
            const size=args.length>=9?args[4]+"x"+args[5]+"/"+args[7]:"image";
            const bucket=run.uploads[size]??={count:0,ms:0,maxMs:0};
            const ms=performance.now()-start;bucket.count++;bucket.ms+=ms;bucket.maxMs=Math.max(bucket.maxMs,ms);
          }
          return result;
        };
      }
      run.tracerMeshes=new Set();
      run.spriteMaterials=new Set();
      if (!timer) throw Error("GPU timer unavailable");
      if(options.orderedModels) {
        // Start I/O concurrently, then construct the character objects in roster
        // order. Equal-depth transparent features use Three's creation-order tie break.
        const load=view.gltf.bind(view);
        let ready=Promise.resolve();
        view.gltf=url=>{
          const pending=load(url);
          const ordered=Promise.all([ready,pending]).then(([,asset])=>asset);
          ready=ordered;
          return ordered;
        };
      }
      for (const method of ["compileShader","linkProgram"]) {
        const driver=gl[method].bind(gl);
        gl[method]=(...args)=>{const t=performance.now();const v=driver(...args);run.shaderCpuMs+=performance.now()-t;return v;};
      }
      view.setQuality(quality);
      run.storageCapture=options.measureStorage && watchRenderStorage(gl);
      const start=performance.now();await view.load(data,ids,stage);run.loadMs=performance.now()-start;
      run.world=new Match(data,ids,data.stages[stage],view);
      if(options.trackPose)run.pose=observeSkin(renderer,view.scene);
      run.firstUses=[];
      if(options.passTimer){
        const owner=options.passTimer==="glow" && view.scene.userData.renderGlowSources ? view.scene.userData : view.scene;
        const key=owner===view.scene.userData?"renderGlowSources":options.passTimer==="glow"?"onAfterRender":"onBeforeRender";
        const render=owner[key];
        owner[key]=function(...args){
          if(!run.measuringPass)return render.apply(this,args);
          if(options.isolateGPU)gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
          const q=gl.createQuery();run.queries.push(q);gl.beginQuery(timer.TIME_ELAPSED_EXT,q);
          try{return render.apply(this,args);}finally{gl.endQuery(timer.TIME_ELAPSED_EXT);}
        };
      }
      stageReplay(run,scenario);
      if(options.geometryAudit)run.ledger=geometryLedger(view);
      renderer.info.autoReset=false;
      const cold=performance.now();view.draw(run.world,1/60,seats);
      gl.finish();
      // LINK_STATUS is a completion barrier, including on parallel-compile drivers.
      for (const program of renderer.info.programs) gl.getProgramParameter(program.program,gl.LINK_STATUS);
      run.firstDrawAndCompileMs=performance.now()-cold;
      run.firstPrograms=renderer.info.programs.length;
    }
    for (let frame=0;frame<warmup+samples;frame++) {
      if(frame===warmup && options.onWarm)await options.onWarm();
      const capture=frame>=warmup && [0,Math.floor(samples/2),Math.floor(samples/2)+1,samples-1].includes(frame-warmup);
      for (const run of ((frame+Number(!!options.reverseInit))%2?[...runs].reverse():runs)) {
        const stamp=await nextFrame();
        const interval=run.previousStamp===undefined ? 1/60 : (stamp-run.previousStamp)/1000;
        if(frame>=warmup && run.previousStamp!==undefined)(run.frameTimes??=[]).push(stamp-run.previousStamp);
        run.previousStamp=stamp;
        const {gl,timer,view,renderer,world}=run;
        if(gl.getParameter(timer.GPU_DISJOINT_EXT))throw Error("Disjoint GPU timer");
        renderer.info.reset();
        if(frame>=warmup)run.ledger?.begin();
        run.measuringPass=frame>=warmup;
        const q=run.measuringPass && !options.passTimer?gl.createQuery():null;
        if(q){run.queries.push(q);gl.beginQuery(timer.TIME_ELAPSED_EXT,q);}
        const t=performance.now();
        let firstUse=options.trackFirstUse && !run.cpuPilot && ({0:"opening volley",2:"Iron Angel transform",6:"rose blast"})[frame];
        if(frame===warmup && run.storageCapture)run.storage=run.storageCapture(view.scene);
        if(frame===warmup && run.pose)run.pose.updates=run.pose.uploads=0;
        const prior=renderer.info.programs.length, priorShader=run.shaderCpuMs;
        try {
          const probe=advanceReplay(run,frame,stress);
          if (options.trackFirstUse && probe) firstUse=probe;
          const poseStart=performance.now();
          if(firstUse==="Iron Angel transform" && world.f[0].def.character_id==="mecha_s")world.f[0].transform(true);
          if(run.cpuPilot) view.draw(world,1/60,seats,1,undefined,null,interval);
          else view.draw(world,1/60,seats);
          if(run.measuringPass && options.cpuBreakdown){run.simulation.push(poseStart-t);run.submission.push(performance.now()-poseStart);}
          if(firstUse){
            for(const program of renderer.info.programs)gl.getProgramParameter(program.program,gl.LINK_STATUS);
            gl.finish();
            run.firstUses.push({action:firstUse,elapsedMs:performance.now()-t,newPrograms:renderer.info.programs.length-prior,
              shaderDriverMs:run.shaderCpuMs-priorShader,form:!!world.f[0].form});
          }
        }
        finally {if(q)gl.endQuery(timer.TIME_ELAPSED_EXT);}
        if(run.measuringPass){run.cpu.push(performance.now()-t);run.calls.push(renderer.info.render.calls);run.tri.push(renderer.info.render.triangles);}
        for (const fx of view.fx) {
          if (fx.duration===.22 && fx.mesh.geometry?.type==="CylinderGeometry")run.tracerMeshes.add(fx.mesh.id);
          if (fx.mesh.isSprite)run.spriteMaterials.add(fx.mesh.material.id);
        }
        const counts={};for(const s of world.weapons){
          counts[s.type]=(counts[s.type]??0)+1;
          if(s.m?.projectile_visual_style==="thunder_wave")counts.thunder=(counts.thunder??0)+1;
        }
        counts.awakened=world.f.filter(a=>a.awake).length;
        for(const [key,n] of Object.entries(counts))run.peakWeapons[key]=Math.max(n,run.peakWeapons[key]??0);
        if(frame===warmup-1)run.warmPrograms=renderer.info.programs.length;
        if(runs.length===1 && frame===warmup+Math.floor(samples/2) && onCapture)onCapture(0,run.canvas);
        if(capture && runs.length===2){
          const pixels=new Uint8Array(run.canvas.width*run.canvas.height*4);
          gl.readPixels(0,0,run.canvas.width,run.canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
          run.audit.push(pixels);
          if(frame===warmup+Math.floor(samples/2) && onCapture)onCapture(runs.indexOf(run),run.canvas);
        }
        if(options.onSequence && frame>=warmup && (frame-warmup)%12===6)
          options.onSequence(runs.indexOf(run),frame-warmup,run.canvas);
        if(options.isolateGPU)await waitForGPU(gl);
      }
      if(capture && runs.length===2){
        const [a,b]=runs.map(r=>r.audit.pop()),width=runs[0].canvas.width,height=runs[0].canvas.height;
        const half=Math.floor(width*.18);
        const rect=[Math.floor(width/2)-half,Math.floor(height*.16),Math.floor(width/2)+half,Math.ceil(height*.9)];
        const audit={frame,...comparePixels(a,b,width),centerROI:{rect,ssim:structuralSimilarity(a,b,width,rect).ssim}};
        if(["faceFront","faceQuarter","faceSide","faceBack","eyesRin","portrait"].includes(scenario)){
          // Fixed head-on studies center the two eyes. readPixels counts rows from the bottom.
          const eye=[.38,.41,.62,.63].map((f,i)=>Math.floor(f*(i%2?height:width)));
          audit.eyeBand={rect:eye,ssim:structuralSimilarity(a,b,width,eye).ssim};
        }
        if(options.auditRegions){
          audit.regions={};
          for(const [name,topLeft] of Object.entries(options.auditRegions)){
            const x=Math.floor(width*topLeft[0]),end=Math.ceil(width*topLeft[2]);
            const lo=height-Math.ceil(height*topLeft[3]),hi=height-Math.floor(height*topLeft[1]);
            let max=0,changed=0,total=0;
            for(let y=lo;y<hi;y++)for(let u=x;u<end;u++){
              const i=4*(y*width+u);
              const d=Math.max(...[0,1,2].map(c=>Math.abs(a[i+c]-b[i+c])));
              max=Math.max(max,d);total+=d;if(d)changed++;
            }
            audit.regions[name]={max,changed,pixels:(end-x)*(hi-lo),meanMax:total/((end-x)*(hi-lo))};
          }
        }
        if(frame===warmup+Math.floor(samples/2)){runs[0].midPixels=a;runs[1].midPixels=b;}
        if(frame===warmup+Math.floor(samples/2)+1){
          let sum=0,affected=0,peak=0;
          for(let i=0;i<a.length;i+=4){
            let error=0;
            for(let c=0;c<3;c++)error=Math.max(error,Math.abs((b[i+c]-runs[1].midPixels[i+c])-(a[i+c]-runs[0].midPixels[i+c])));
            sum+=error;if(error>8)affected++;peak=Math.max(peak,error);
          }
          audit.motionDifference={meanPeakChannel:sum/(a.length/4),over8:affected,max:peak};
          runs[0].midPixels=runs[1].midPixels=null;
        }
        audits.push(audit);
      }
    }
    if(options.onReplayEnd)await options.onReplayEnd();
    const result=[];
    for(const [i,run] of runs.entries()){
      const {gl,timer,renderer}=run;
      gl.finish();
      for(let n=0;n<90&&!gl.getQueryParameter(run.queries.at(-1),gl.QUERY_RESULT_AVAILABLE);n++)await nextFrame();
      if(gl.getParameter(timer.GPU_DISJOINT_EXT))throw Error("Disjoint GPU timer");
      for(const query of run.queries){
        if(!gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE))throw Error("Incomplete GPU samples");
        run.gpu.push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);
      }
      if(inspectShader)inspectShader(i,gl,renderer.info.programs,run.view);
      const [gpuMedianMs,gpuP95Ms]=percentiles(run.gpu),[cpuMedianMs,cpuP95Ms]=percentiles(run.cpu);
      result.push({version:baseline&&i===0?"baseline":"current",scenario,stage,seats,width:run.canvas.width,height:run.canvas.height,samples,
        glError:gl.getError(),contextLost:gl.isContextLost(),
        frameIntervalsMs:run.frameTimes,frameP50Ms:percentiles(run.frameTimes)[0],frameP95Ms:percentiles(run.frameTimes)[1],
        gpuMedianMs,gpuP95Ms,cpuMedianMs,cpuP95Ms,medianCalls:percentiles(run.calls)[0],medianTriangles:percentiles(run.tri)[0],
        geometryFrames:run.ledger?.result(),drawSubmissions:run.ledger?.submissions,uploads:run.uploads,cpuSamples:options.cpuBreakdown?run.cpu:undefined,simulationMs:options.cpuBreakdown?run.simulation:undefined,submissionMs:options.cpuBreakdown?run.submission:undefined,
        gpuFence:!!options.isolateGPU,timerScope:options.passTimer??"whole-frame",gpuSamples:run.gpu,targetEvents:run.targetEvents,
        loadMs:run.loadMs,storage:run.storage,firstDrawAndCompileMs:run.firstDrawAndCompileMs,shaderDriverCpuMs:run.shaderCpuMs,
        firstPrograms:run.firstPrograms,warmPrograms:run.warmPrograms,finalPrograms:renderer.info.programs.length,
        tracerMeshes:run.tracerMeshes.size,spriteMaterials:run.spriteMaterials.size,pose:run.pose,firstUses:run.firstUses,
        peakWeapons:run.peakWeapons,pixelAudits:i===1?audits:undefined,stencil:gl.getContextAttributes().stencil});
    }
    return result;
  } finally {
    for(const {gl,view,queries,renderer,canvas} of runs.filter(Boolean)){
      for(const q of queries)gl.deleteQuery(q);
      view.reset();for(const texture of view.sprites.values())texture.dispose();
      renderer.dispose();renderer.forceContextLoss();canvas.remove();
    }
  }
}
