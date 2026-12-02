// Run from the workspace root with Apple hardware GPU timing available.
const fs=require("node:fs/promises"),path=require("node:path"),{pathToFileURL}=require("node:url");
const {chromium}=require(path.join(process.cwd(),"node_modules/playwright"));
const home=require(path.join(process.cwd(),"scripts/ui/open-game-home.cjs"));
async function measure({ id, mech, count, seatCount, tier, phase, castCount }) {
  const {View,Match,data,dispatch}=globalThis.halfRenderAPI();
  const modelReads=[];
  const canvas = document.createElement("canvas");
  canvas.style.cssText="position:fixed;inset:0;z-index:2147483647;display:block;width:1920px;height:1080px";
  document.body.append(canvas);
  const view = new View(canvas);
  const load=view.gltf.bind(view);
  view.gltf=(url,...rest)=>{modelReads.push(url);return load(url,...rest);};
  view.setQuality(tier==="standard" ? 1 : 1.3);
  const ids = [id,id === "dual_k" ? "rin" : "dual_k"];
  if(seatCount===4)ids.push("melody","yura");
  const seats=Array.from({length:seatCount},(_,i)=>i);
  await view.load(data,ids,"polar_dock");
  const models=[...new Set(modelReads)];
  if(!models.some(p=>p.includes("/models/"+tier+"/")))throw Error("Unexpected model tier");
  const gl = view.renderer.getContext();
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  if (!timer) throw Error("GPU timer unavailable");
  const raf = () => new Promise(requestAnimationFrame);
  const casts = [];
  let firstCast,proof;
  for (let pass=0; pass<=count+1; pass++) {
    const takeProof=pass===count+1;
    const match = new Match(data,ids,data.stages.polar_dock,view);
    const [pilot,foe] = match.f;
    if (mech) pilot.transform(true);
    pilot.pos.set(0,0,8); foe.pos.set(0,0,24);
    pilot.face.set(0,0,1); foe.face.set(0,0,-1);
    function step(press) {
      view.captureMotion(match);
      match.tick(ids.map((_,i)=>phase==="moving"
        ? {x:i%2?.65:-.65,z:i<2?.72:-.72,held:{boost:true}}
        : press && i<castCount ? {press:["awaken"]} : {}));
      view.events(match.events);
    }
    for (let i=0; i<20; i++) {
      await raf(); step(false); view.draw(match,1/60,seats);
    }
    for(const actor of match.f.slice(0,castCount))actor.aw=actor.def.awaken_max;
    const queries=[];
    for (let i=0; i<(takeProof?8:15); i++) {
      await raf(); step(i===0 && phase==="awakening");
      const query=takeProof?null:gl.createQuery();
      if(query)gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
      view.draw(match,1/60,seats);
      if(query){
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        queries.push(query);
      }
      // Readback forces a tile resolve on Metal. Keep it in a separate replay,
      // after the cold cast as well as all measured warm casts.
      if(takeProof && i===7)proof=canvas.toDataURL("image/png").split(",")[1];
      const beat=view.beats.get(0);
      if(phase==="awakening" && (beat?.kind!=="burst" || beat.age!==i))throw Error("Unexpected cut at frame "+i);
      if(phase==="awakening" && match.burstCutIn?.casts.length!==castCount)throw Error("Unexpected number of simultaneous casts");
      if(castCount>1 && seats.some(seat=>view.portraits.get(seat)?.slot!==seat))throw Error("Split casts must keep the local pilot");
      if((phase==="battle" || phase==="moving") && beat)throw Error("Unexpected cinematic in chase sample");
      if(view.splitCount!==seatCount || view.cameras.filter(Boolean).length<seatCount)throw Error("Missing seat camera");
    }
    if(takeProof)break;
    while(!gl.getQueryParameter(queries[14],gl.QUERY_RESULT_AVAILABLE)) await raf();
    if(gl.getParameter(timer.GPU_DISJOINT_EXT)) throw Error("Disjoint GPU timer");
    const milliseconds=queries.map(q => {
      const ms=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;
      gl.deleteQuery(q);
      return ms;
    });
    if(pass>0)casts.push(milliseconds);
    else firstCast=milliseconds;
  }
  const size=[canvas.width,canvas.height];
  if((seatCount===1 && tier==="high" && (size[0]!==1920 || size[1]!==1080)) || gl.getError()!==gl.NO_ERROR) throw Error("Invalid render");
  const gpu=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  return {size,gpu,casts,firstCast,proof,ids,seatCount,tier,phase,castCount,models};
}
async function account({ id, mech, count, seatCount, tier, phase, castCount }) {
  const {View,Match,data,dispatch}=globalThis.halfRenderAPI();
  const modelReads=[];
  const canvas = document.createElement("canvas");
  canvas.style.cssText="position:fixed;inset:0;z-index:2147483647;display:block;width:1920px;height:1080px";
  document.body.append(canvas);
  const view = new View(canvas);
  const load=view.gltf.bind(view);
  view.gltf=(url,...rest)=>{modelReads.push(url);return load(url,...rest);};
  view.setQuality(tier==="standard" ? 1 : 1.3);
  const ids = [id,id === "dual_k" ? "rin" : "dual_k"];
  if(seatCount===4)ids.push("melody","yura");
  const seats=Array.from({length:seatCount},(_,i)=>i);
  const gl=view.renderer.getContext(), shipOwners=new WeakMap(), bulletOwners=new WeakSet();
  let owner,inShadow=false,account=null,filter="full",links=0;const W=gl.linkProgram.bind(gl);
  gl.linkProgram=function(p){if(account)links++;return W(p);};
  const direct=view.renderer.renderBufferDirect;
  view.renderer.renderBufferDirect=function(c,s,g,m,obj,group){
    const prev=owner,shadow=inShadow;owner=obj;inShadow=!s && (m.isMeshDepthMaterial || m.isMeshDistanceMaterial);
    try{return direct.call(this,c,s,g,m,obj,group);}finally{owner=prev;inShadow=shadow;}
  };
  for(const k of ["drawArrays","drawElements","drawArraysInstanced","drawElementsInstanced"]){
    const draw=gl[k].bind(gl);gl[k]=function(...args){
      if(account){const pilot=shipOwners.get(owner);
        const type=pilot!==undefined?"fighter":bulletOwners.has(owner) || (owner && owner===view.tracerBatch)?"projectile":"scene";
        const bin=account[type],num=(k.startsWith("drawArrays")?args[2]:args[1])*(k.endsWith("Instanced")?args.at(-1):1);
        bin[0]++;bin[1]+=num/3;if(pilot!==undefined)account.pilots[pilot]+=num/3;
        if(inShadow){account.shadow[0]++;account.shadow[1]+=num/3;}
        if(account.objects && pilot!==undefined){
          const objectName=owner.name || owner.parent?.name || owner.geometry?.type || "mesh";
          const key=pilot+"/"+objectName+(inShadow?"/shadow":"/colour");
          const obj=account.objects[key]??=[0,0];obj[0]++;obj[1]+=num/3;
        }
        if(filter!=="full" && filter!==type)return;
      }
      return draw(...args);
    };
  }
  await view.load(data,ids,"polar_dock");
  const models=[...new Set(modelReads)];
  if(!models.some(p=>p.includes("/models/"+tier+"/")))throw Error("Unexpected model tier");
  view.models.forEach((m,i)=>{for(const a of [m,m.alt])a?.root.traverse(o=>shipOwners.set(o,i));});
  // The first visible frame constructs the projectile inside View.draw.
  // Register its children immediately, before WebGL receives that frame.
  const remember=view.visual.set.bind(view.visual);
  view.visual.set=(shot,object)=>{object.traverse(o=>bulletOwners.add(o));return remember(shot,object);};


  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  if (!timer) throw Error("GPU timer unavailable");
  const raf = () => new Promise(requestAnimationFrame);
  const casts = [];
  let firstCast,proof;
  const modes=["full","fighter","scene","projectile","empty"],samples=Object.fromEntries(modes.map(k=>[k,[]])),ledger=[];
  for (let pass=0; pass<(count+1)*5; pass++) {
    const mode=modes[(pass%5+Math.floor(pass/5)*2)%5];

    const match = new Match(data,ids,data.stages.polar_dock,view);
    const [pilot,foe] = match.f;
    if (mech) pilot.transform(true);
    pilot.pos.set(0,0,8); foe.pos.set(0,0,24);
    pilot.face.set(0,0,1); foe.face.set(0,0,-1);
    function step(press) {
      view.captureMotion(match);
      match.tick(ids.map((_,i)=>phase==="moving"
        ? {x:i%2?.65:-.65,z:i<2?.72:-.72,held:{boost:true}}
        : press && i<castCount ? {press:["awaken"]} : {}));
      view.events(match.events);
    }
    for (let i=0; i<20; i++) {
      await raf(); step(false); view.draw(match,1/60,seats);
    }
    for(const actor of match.f.slice(0,castCount))actor.aw=actor.def.awaken_max;
    if(phase==="volley"){for(let j=0;j<4;j++){let a=match.f[j];const b=a.opponent;a.begin("main_shot");a.frame=a.kit.main_shot.startup_ticks;dispatch(match,a,b,a.kit.main_shot);}}
    const queries=[];
    for (let i=0; i<15; i++) {
      await raf(); step(i===0 && phase==="awakening");
      const query=gl.createQuery();
      for(const ob of view.visual.values())ob.traverse(o=>bulletOwners.add(o));
      account={fighter:[0,0],scene:[0,0],projectile:[0,0],shadow:[0,0],pilots:[0,0,0,0]};filter=mode;
      if(mode==="full" && pass>=5 && i===7)account.objects={};
      gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
      view.draw(match,1/60,seats);
      gl.endQuery(timer.TIME_ELAPSED_EXT);
      if(mode==="full" && pass>=5)ledger.push({i,...account});account=null;
      queries.push(query);
      // Capture one unmeasured warm-up frame. Timed poses use no readback.
      if(pass===0 && i===7)proof=canvas.toDataURL("image/png").split(",")[1];
      const beat=view.beats.get(0);
      if(phase==="awakening" && (beat?.kind!=="burst" || beat.age!==i))throw Error("Unexpected cut at frame "+i);
      if(phase==="awakening" && match.burstCutIn?.casts.length!==castCount)throw Error("Unexpected number of simultaneous casts");
      if(castCount>1 && seats.some(seat=>view.portraits.get(seat)?.slot!==seat))throw Error("Split casts must keep the local pilot");
      if((phase==="battle" || phase==="moving") && beat)throw Error("Unexpected cinematic in chase sample");
      if(view.splitCount!==seatCount || view.cameras.filter(Boolean).length<seatCount)throw Error("Missing seat camera");
    }
    while(!gl.getQueryParameter(queries[14],gl.QUERY_RESULT_AVAILABLE)) await raf();
    if(gl.getParameter(timer.GPU_DISJOINT_EXT)) throw Error("Disjoint GPU timer");
    const milliseconds=queries.map(q => {
      const ms=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;
      gl.deleteQuery(q);
      return ms;
    });
    if(pass>=5)samples[mode].push(...milliseconds);
  }
  return {size:[canvas.width,canvas.height],models,links,samples,ledger,phase,tier,proof};
}
const expose=require("./release-bindings.cjs");
(async()=>{
  const [file,dir,...scenarios]=process.argv.slice(2);
  const browser=await chromium.launch({channel:"chrome",args:["--use-angle=metal","--enable-webgl-developer-extensions","--mute-audio","--disable-background-timer-throttling"]});
  await fs.mkdir(dir,{recursive:true});
  try{
    for(const name of scenarios){
      const [tier,mode,repeat]=name.split("-");
      const context=await browser.newContext({offline:true,viewport:{width:1920,height:1080}});
      try{
        const page=await context.newPage(),errors=[],external=[];
        page.on("pageerror",e=>errors.push(e.message));
        page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
        page.on("request",r=>{if(/^https?:/.test(r.url()))external.push(r.url());});
        await home(page,pathToFileURL(path.resolve(file)).href,{waitUntil:"domcontentloaded",timeout:180000});
        if(process.env.HALF_TRACE)console.log("opened",name);
        await expose(page);
        const ok=await page.evaluate(()=>{const a=halfRenderAPI();return !!(a.View.prototype.draw && a.Match.prototype.tick && a.data.roster.suzune && typeof a.dispatch==="function");});
        if(!ok)throw Error("Unrecognised published module");
        await page.evaluate(()=>{let seed=370837;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);});
        const isolated=mode.startsWith("ledger"),kind=mode.replace("ledger","").toLowerCase();
        const phase=["battle","volley","moving"].includes(kind)?kind:"awakening";
        if(process.env.HALF_TRACE)console.log("starting",name);
        const data=await page.evaluate(isolated?account:measure,{id:"suzune",mech:false,count:isolated?2:4,
          seatCount:kind==="single"?1:4,tier,phase,castCount:kind==="four"?4:1});
        if(errors.length||external.length)throw Error([...errors,...external].join("\n"));
        if(!data.proof || data.proof.length<100000)throw Error("Missing game framebuffer");
        await fs.writeFile(path.join(dir,name+".png"),Buffer.from(data.proof,"base64"));
        delete data.proof;
        const sorted=(isolated?data.samples.full:data.casts.flat()).slice().sort((a,b)=>a-b);
        const verified={...data,errors,external,p95:sorted[Math.ceil(.95*sorted.length)-1],max:sorted.at(-1),over6:sorted.filter(t=>t>6).length};
        await fs.writeFile(path.join(dir,name+".json"),JSON.stringify(verified));
        console.log(name,verified.p95,verified.max,verified.over6);
      }finally{await context.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
