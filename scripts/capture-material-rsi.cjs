// Run against scripts/serve.mjs. Each shot starts in a fresh page at the same seed and tick.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const {execFileSync}=require("node:child_process");
const waitForBenchHost=require("./bench-host-idle.cjs");
const {chromium} = require(process.env.PLAYWRIGHT_PATH || "playwright");
const [url, output, mode="frames", only] = process.argv.slice(2);
const shots = [
  ["kaiden","dual_k","tidal_lock",1.16], ["scabbards","dual_k","prism_relay",2.30,-2.55],
  ["selene","caster_a","tidal_lock",1.56], ["staff","caster_a","solar_kiln",3.05,.62],
  ["angel","mecha_s","polar_dock",1.42,.30], ["rin","rin","polar_dock",.55,0,"face"],
  ["yura","yura","tidal_lock",.77,0,"face"], ["moons","yura","prism_relay",2.45,.28],
  ["chloe","chloe","lunar_velodrome",2.12,.52], ["melody","melody","dune_array",.78,.05,"face"],
  ["knight","knight_x","solar_kiln",2.01,.40], ["selene-hair","caster_a","cloud_harvest",.73,0,"face"],
  ["melody-trim","melody","verdant_vault",1.25,-.30],
  ["beam","melody","polar_dock",2.85,1.21,"beam"], ["blast","dual_k","polar_dock",2.35,.46,"blast"],
  ["awake","knight_x","prism_relay",2.7,.54,"awake"],
];
const extras=[
  ["funnel","caster_a","prism_relay",1.85,.71,"funnel"],
  ["flame","rin","solar_kiln",2.32,.84,"flame"]
];
// Fixed portrait and garment seats for art review. Additional shots put the
// same face under different stage lights without changing the pose or lens.
const reviewRoster = [
  ["sylvie","sylvie","polar_dock",.60,1.52],
  ["noel","noel","polar_dock",.56,1.45],
  ["kaiden","dual_k","tidal_lock",.50,1.26], ["selene","caster_a","tidal_lock",.54,1.52],
  ["rin","rin","polar_dock",.55,1.38], ["yura","yura","tidal_lock",.77,1.48],
  ["melody","melody","dune_array",.78,1.36], ["chloe","chloe","lunar_velodrome",.60,1.24],
  ["eleanor","eleanor","prism_relay",.61,1.48], ["suzune","suzune","solar_kiln",.63,1.50],
  ["lily","mecha_s","tidal_lock",.57,1.38], ["knight","knight_x","solar_kiln",.56,1.48],
  ["yukino","pyro_f","polar_dock",.60,1.44], ["polearm","polearm_z","polar_dock",.58,1.54], ["angel","mecha_s","polar_dock",.66,2.80]
];
const reviewShots = reviewRoster.flatMap(([name,id,stage,head,body])=>[
  [name+"-face",id,stage,head,name==="angel"?.30:0,name==="angel"?"armour":"face"],
  [name+"-body",id,stage,body,name==="angel"?.30:.08,name==="angel"?"armour":"idle"]
]);
for(const stage of ["tidal_lock","prism_relay","solar_kiln","lunar_velodrome"])
  reviewShots.push(["rin-"+stage,"rin",stage,.55,0,"face"]);
for(const stage of ["tidal_lock","polar_dock"])
  reviewShots.push(["eleanor-"+stage,"eleanor",stage,.61,0,"face"]);
reviewShots.push(["sylvie-sail-face","sylvie","tidal_lock",.60,0,"face"]);
reviewShots.push(["noel-sail-face","noel","tidal_lock",.56,0,"face"]);
const turnShots=[
  ["yura-quarter","yura","prism_relay",1.50,-.78],
  ["yura-turn","yura","solar_kiln",1.65,.68,"turn"],
  ["selene-quarter","caster_a","polar_dock",.64,.53,"face"],
  ["kaiden-quarter","dual_k","lunar_velodrome",.64,-.52,"face"]
];
const compat = ["kaiden","angel","rin","chloe","beam","yura"];
async function photograph({shot, legacy, limitSlots=false, hurt=false, audit=false, orbit=false, profile=false}) {
  const [name,id,stage,distance,yaw=0,action] = shot;
  const [T,{View},{Match,prepare},{dispatch},{headFrame}] = await Promise.all([
    import("three"),import("/web/view.js"),import("/web/combat.js"),import("/web/weapons.js"),import("/web/head-region.js")
  ]);
  const {poseHurtFace}=await import("/web/hurt-face.js");
  const canvas=document.createElement("canvas");
  canvas.style.cssText="width:1600px;height:900px";document.body.append(canvas);
  if(legacy){
    const get=canvas.getContext.bind(canvas);
    canvas.getContext=(key,opt)=>{
      if(key==="webgl2")return null;
      const gl=get(key,opt);
      if(gl && limitSlots){
        const parameter=gl.getParameter.bind(gl);
        gl.getParameter=k=>k===gl.MAX_VERTEX_ATTRIBS?8:parameter(k);
      }
      return gl;
    };
  }
  const view=new View(canvas), renderer=view.renderer, gl=renderer.getContext();
  if(profile || ["noel","sylvie"].includes(id))canvas.style.cssText="width:1920px;height:1080px";
  const finishStorage=profile && (await import("/scripts/render-memory.js")).watchRenderStorage(gl);
  const data=prepare(await fetch("/assets/game-data.json").then(r=>r.json()));
  const ids=[id,id==="rin"?"dual_k":"rin"];
  const startLoad=performance.now();view.setQuality(profile || ["noel","sylvie"].includes(id)?1.3:1);await view.load(data,ids,stage);
  const loadMs=performance.now()-startLoad;
  const world=new Match(data,ids,data.stages[stage],view),[a,b]=world.f;
  a.pos.set(0,0,8);b.pos.set(0,0,24);
  a.face.set(0,0,1);b.face.set(0,0,-1);
  if(id==="mecha_s" && !name.startsWith("lily-"))a.transform(true);
  const m=a.form?view.models[0].alt:view.models[0];
  const camera=new T.PerspectiveCamera(43,16/9,.08,650), aim=new T.Vector3(), up=new T.Vector3(0,1,0);
  const optic=name==="angel-face";
  const frame=optic?{center:new T.Vector3(0,1.785,.1198),front:new T.Vector3(0,0,1)}:headFrame(id==="mecha_s"?"mecha_s_human":id), posed=new T.Matrix4(), forward=new T.Vector3();
  let faceMesh,index,heading=yaw,elevation=.065,lightAngle=null,expression=null;
  if(action==="face" || optic)m.model.traverse(n=>{
    if(faceMesh || !n.skeleton)return;
    const i=n.skeleton.bones.indexOf(m.rig.head);if(i>=0){faceMesh=n;index=i;}
  });
  const draw=renderer.render.bind(renderer);
  renderer.render=(scene,original)=>{
    if(scene!==view.scene || !original.isPerspectiveCamera)return draw(scene,original);
    if(faceMesh){
      m.rig.head.updateWorldMatrix(true,false);faceMesh.updateWorldMatrix(true,false);
      posed.copy(faceMesh.matrixWorld).multiply(faceMesh.bindMatrixInverse).multiply(m.rig.head.matrixWorld)
        .multiply(faceMesh.skeleton.boneInverses[index]).multiply(faceMesh.bindMatrix);
      aim.copy(frame.center).applyMatrix4(posed);forward.copy(frame.front).transformDirection(posed);
    }else{
      m.rig.chest.getWorldPosition(aim);aim.y+=id==="mecha_s"?.13:.05;
      forward.set(0,0,1).applyQuaternion(m.root.quaternion);
    }
    if(action==="funnel"){
      const funnel=world.weapons.find(w=>w.type==="funnel");
      if(funnel)aim.copy(funnel.pos);
    }
    if(lightAngle!==null && faceMesh){
      const direction=forward.clone().applyAxisAngle(up,lightAngle*Math.PI/180);
      const span=view.sun.position.distanceTo(view.sun.target.position);
      direction.y+=.38;view.sun.position.copy(view.sun.target.position).addScaledVector(direction.normalize(),span);
      view.sun.updateMatrixWorld(true);
    }
    forward.applyAxisAngle(up,heading);
    camera.position.copy(aim).addScaledVector(forward,distance);camera.position.y+=distance*elevation;
    camera.lookAt(aim);camera.updateMatrixWorld();
    if(expression){
      poseHurtFace(m.faceMeshes,expression==="hurt"?1:0,{[expression]:1});
    }
    return draw(scene,camera);
  };
  renderer.info.autoReset=false;
  for(let i=0;i<19;i++){
    view.captureMotion(world);
    world.tick([{},{}]);
    if(i===4 && action==="turn")a.begin("melee");
    if(i===8 && action==="awake"){a.aw=a.def.awaken_max;a.awaken();world.emit("awaken",a);}
    if(i===8 && action==="funnel"){
      a.begin("sub_shot");a.frame=a.kit.sub_shot.startup_ticks;dispatch(world,a,b,a.kit.sub_shot);
    }
    if(i===6 && action==="flame"){a.begin("charge_shot");a.frame=a.kit.charge_shot.startup_ticks;}
    if(i===12 && action==="beam"){a.begin("special_shot");a.frame=a.kit.special_shot.startup_ticks;dispatch(world,a,b,a.kit.special_shot);}
    if(i===15 && action==="blast"){
      const move=data.roster.mecha_s.moves.special_shot;
      world.weapons.push({type:"blast",a:b,b:a,m:move,pos:a.pos.clone().add(new T.Vector3(-1.15,.1,.85)),age:3,radius:.4,victims:new Set(world.f)});
    }
    if(hurt && i===16)view.models[0].faceHit={kind:"heavy",at:a.time,peak:1};
    view.events(world.events);renderer.info.reset();view.draw(world,1/60,[0]);
  }
  const studies={};
  const extraFrame=()=>{
    renderer.info.reset();view.draw(world,0,[0]);
    return legacy ? null : canvas.toDataURL("image/png").split(",")[1];
  };
  if(audit){
    for(const [label,y,pitch] of [["left",-Math.PI/4,.065],["right",Math.PI/4,.065],["low",0,-.50],["high",0,.65]]){
      heading=y;elevation=pitch;studies[label]=extraFrame();
    }
    heading=yaw;elevation=.065;
    if(faceMesh && !optic){
      for(const state of ["neutral","blink","fierce","smile","hurt"]){
        expression=state;studies[state]=extraFrame();
      }
      expression=null;
      const originalSun=view.sun.position.clone();
      for(const angle of [-65,-25,25,65]){
        lightAngle=angle;studies["sun"+angle]=extraFrame();
      }
      lightAngle=null;view.sun.position.copy(originalSun);view.sun.updateMatrixWorld(true);
    }
    extraFrame();
  }
  if(orbit){
    for(const angle of [-135,-90,90,135,180]){heading=angle*Math.PI/180;studies["yaw"+angle]=extraFrame();}
    heading=yaw;extraFrame();
  }
  let perf;
  if(profile){
    if(canvas.width!==1920||canvas.height!==1080)throw Error("Portrait benchmark resolution "+canvas.width+"x"+canvas.height);
    const timer=gl.getExtension("EXT_disjoint_timer_query_webgl2"),queries=[],intervals=[];
    const raf=()=>new Promise(requestAnimationFrame);
    let last=await raf(),storage;
    for(let i=0;i<408;i++){
      if(i===48)storage=finishStorage(view.scene);
      const now=await raf();
      if(i>=48)intervals.push(now-last);
      last=now;
      let q;
      if(i>=48){q=gl.createQuery();gl.beginQuery(timer.TIME_ELAPSED_EXT,q);}
      view.captureMotion(world);world.tick([{},{}]);view.events(world.events);
      renderer.info.reset();view.draw(world,1/60,[0]);
      if(q){gl.endQuery(timer.TIME_ELAPSED_EXT);queries.push(q);}
    }
    gl.finish();
    while(!gl.getQueryParameter(queries.at(-1),gl.QUERY_RESULT_AVAILABLE))await raf();
    if(gl.getParameter(timer.GPU_DISJOINT_EXT))throw Error("Disjoint timer");
    const gpu=queries.map(q=>gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);
    for(const q of queries)gl.deleteQuery(q);
    const p95=a=>a.slice().sort((a,b)=>a-b)[Math.ceil(.95*a.length)-1];
    const maps=new Set(),geometries=new Set();
    view.scene.traverse(o=>{
      if(o.geometry)geometries.add(o.geometry);
      for(const mat of [].concat(o.material||[]))for(const value of Object.values(mat)){
        if(value?.isTexture)maps.add(value);
      }
    });
    const textureBytes=[...maps].reduce((n,t)=>n+(t.image?.width||0)*(t.image?.height||0)*4*(t.generateMipmaps?4/3:1),0);
    const vertexCount=[...geometries].reduce((n,g)=>n+(g.attributes.position?.count||0),0);
    perf={fps:360000/intervals.reduce((a,b)=>a+b),gpuP95:p95(gpu),rafP95:p95(intervals),gpu,intervals,loadMs,storage,imageDecodes:storage.imageDecodes,
      vertexCount,submittedTriangles:renderer.info.render.triangles,textureBytesRGBAEstimate:textureBytes};
  }
  const image=canvas.toDataURL("image/png").split(",")[1];
  const ext=gl.getExtension("WEBGL_debug_renderer_info"),lights=[];
  view.scene.traverse(n=>{if(n.isPointLight && n.intensity>0)lights.push({color:n.color.toArray(),position:n.position.toArray(),power:n.intensity})});
  const programs=renderer.info.programs, keys=programs.map(p=>p.cacheKey);
  const atlasPrograms=programs.filter(p=>p.cacheKey.includes("FIGHTER_ATLAS"));
  const garmentAttributes=atlasPrograms.map(p=>gl.getProgramParameter(p.program,gl.ACTIVE_ATTRIBUTES));
  const locations=[];
  if(legacy)for(const p of programs){
    const n=gl.getProgramParameter(p.program,gl.ACTIVE_ATTRIBUTES);
    for(let i=0;i<n;i++){
      const attribute=gl.getActiveAttrib(p.program,i);
      locations.push(gl.getAttribLocation(p.program,attribute.name));
    }
  }
  const report={viewport:[innerWidth,innerHeight],maxAttributeLocation:legacy?Math.max(...locations):null,attributeLimit:renderer.capabilities.maxAttributes,hurt,
    maxSceneAttributes:Math.max(...programs.map(p=>gl.getProgramParameter(p.program,gl.ACTIVE_ATTRIBUTES))),maxGarmentAttributes:Math.max(0,...garmentAttributes),name,id,stage,action:action??"idle",tick:world.frame,legacy,size:[canvas.width,canvas.height],
    camera:camera.matrixWorld.toArray(),sun:view.sun.position.toArray(),actor:a.pos.toArray(),pose:m.rig.head.matrixWorld.toArray(),
    lights,draws:renderer.info.render.calls,renderer:gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),webgl2:renderer.capabilities.isWebGL2,
    compact:keys.some(k=>k.includes("COMPACT_GARMENT")),portrait:keys.some(k=>k.includes("PORTRAIT_STILL")),
    programs:programs.length,failed:programs.filter(p=>!gl.getProgramParameter(p.program,gl.LINK_STATUS)).length,glError:gl.getError()};
  renderer.dispose();renderer.forceContextLoss();canvas.remove();
  return {report,image,studies,perf};
}
(async()=>{
  fs.mkdirSync(output,{recursive:true});
  const ctx=await chromium.launchPersistentContext("",{channel:"chrome",headless:true,viewport:mode==="face-profile" || /noel|sylvie/.test(only)?{width:1920,height:1080}:{width:1600,height:900},
    args:["--use-angle=metal","--enable-webgl-developer-extensions","--mute-audio","--disable-background-timer-throttling"]});
  try{
    const settings=await ctx.newPage();await settings.goto("chrome://settings/performance");
    await settings.evaluate(()=>new Promise(r=>chrome.settingsPrivate.setPref("performance_tuning.battery_saver_mode.state",0,"",r)));await settings.close();
    const reports=[],errors=[];
    const write=(name,v)=>fs.writeFileSync(path.join(output,name),JSON.stringify(v,null,2));
    async function pageForShot(){
      const p=await ctx.newPage();
      p.on("pageerror",e=>errors.push(e.message));p.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
      await p.route(url+"/",r=>r.fulfill({contentType:"text/html",body:'<!doctype html><link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>'}));
      await p.addInitScript(()=>{let state=370837;Math.random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296)});
      await p.goto(url+"/");return p;
    }
    if(["face-audit","face-orbit","face-profile","face-compat16","face-compat8"].includes(mode)){
      const legacy=mode.startsWith("face-compat"),limitSlots=mode==="face-compat8";
      write("frames.json",[]);
      write(mode+"-errors.json",["capture incomplete"]);
      for(const shot of reviewShots.filter(([n])=>n.endsWith("-face") && (!only || only.split(",").includes(n)))){
        if(mode==="face-profile")await waitForBenchHost(output,shot[0]);
        const p=await pageForShot();
        const {image,report,studies,perf}=await p.evaluate(photograph,{shot,legacy,limitSlots,audit:mode==="face-audit" || legacy,orbit:mode==="face-orbit",profile:mode==="face-profile"});
        if(mode==="face-audit" || mode==="face-orbit"){
          fs.writeFileSync(path.join(output,shot[0]+".png"),Buffer.from(image,"base64"));
          const folder=path.join(output,"studies",shot[0]);fs.mkdirSync(folder,{recursive:true});
          for(const [key,img] of Object.entries(studies))fs.writeFileSync(path.join(folder,key+".png"),Buffer.from(img,"base64"));
        }
        reports.push({...report,perf});write("frames.json",reports);
        console.log(shot[0],report.size,report.failed,report.glError,perf?.fps,perf?.gpuP95);
        assert.equal(report.webgl2,!legacy);assert.equal(report.failed,0);assert.equal(report.glError,0);
        if(legacy)assert.equal(report.attributeLimit,limitSlots?8:16);
        if(limitSlots)assert.ok(report.maxSceneAttributes<=8 && report.maxAttributeLocation<8);
        assert.deepEqual(errors,[]);await p.close();
      }
      write(mode+"-errors.json",errors);return;
    }
    if(mode==="paired" || mode==="extra-before"){
      // Both contexts see the same simulation tick. Alternate draw order to
      // compare GPU cost at the same clock and thermal state.
      const archive=path.resolve(__dirname,"../media/rsi-material/before/material-source.tar.gz");
      const source=new Map();
      for(const file of execFileSync("tar",["-tzf",archive],{encoding:"utf8"}).trim().split("\n")){
        if(file.endsWith(".js"))source.set(path.basename(file),execFileSync("tar",["-xOzf",archive,file]));
      }
      if(mode==="extra-before"){
        await ctx.route("**/web/*.js",async route=>{
          const body=source.get(path.basename(new URL(route.request().url()).pathname));
          if(body)return route.fulfill({contentType:"text/javascript",body});
          return route.continue();
        });
      }
      if(mode==="paired")for(const scenario of ["coatKaiden","silkSelene","eyesRin","faceFront","hairMelody","armourArt","beams","crossfire","four"]){
        const p=await pageForShot();
        await p.route("**/__before/**",async route=>{
          const pathname=new URL(route.request().url()).pathname.replace("/__before","");
          const body=pathname.startsWith("/web/") && source.get(path.basename(pathname));
          if(body)return route.fulfill({contentType:"text/javascript",body});
          return route.fulfill({response:await route.fetch({url:url+pathname})});
        });
        const battle=["beams","crossfire","four"].includes(scenario);
        const rows=await p.evaluate(async options=>(await import("/scripts/benchmark-rendering.js")).benchmarkRendering(options),{
          scenario,width:battle?1920:1600,height:battle?1080:900,quality:battle?1.3:1,
          baseline:"/__before/web/view.js",candidate:"/web/view.js",warmup:48,samples:120,orderedModels:true
        });
        reports.push(...rows);write("paired-gpu.json",reports);console.log(scenario,...rows.map(r=>r.gpuP95Ms));await p.close();
      }
    }
    if(mode==="bench-abba" || mode==="bench-interleaved"){
      // Accept an extracted baseline with its own GLBs, LODs, wardrobe and shaders.
      const master=fs.realpathSync(only);
      const seat=async before=>{
        const p=await pageForShot();
        if(before)await p.route(/\/(web|assets\/fighters)\/[^/]+$/,route=>{
          const file=path.join(master,new URL(route.request().url()).pathname);
          if(!fs.existsSync(file))return route.continue();
          return route.fulfill({path:file,contentType:file.endsWith(".js")?"text/javascript":"application/octet-stream"});
        });
        return p;
      };
      for(const name of ["kaiden-face","yura-body"]){
        const p=await seat(true),shot=reviewShots.find(([n])=>n===name);
        const {image}=await p.evaluate(photograph,{shot,legacy:false});
        assert.ok(Buffer.from(image,"base64").equals(fs.readFileSync(path.join(__dirname,"../media/rsi-genshin/before",name+".png"))),
          "The restored baseline must render the recorded "+name+" frame");
        await p.close();
      }
      for(const [i,scenario] of ["coatKaiden","silkSelene","eyesRin","faceFront","hairMelody","armourArt"].entries()){
        if(process.argv[6] && !process.argv[6].split(",").includes(scenario))continue;
        if(mode==="bench-interleaved"){
          const p=await pageForShot();
          await p.route("**/__original/**",async route=>{
            const pathname=new URL(route.request().url()).pathname.slice("/__original".length);
            const old=path.join(master,pathname);
            if(pathname==="/web/view.js"){
              const view=fs.readFileSync(path.join(__dirname,"../web/view.js"),"utf8");
              return route.fulfill({contentType:"text/javascript",body:view.replace("gltf(url) {",
                'gltf(url) { url="/__original"+new URL(url,document.baseURI).pathname;')});
            }
            if(fs.existsSync(old))return route.fulfill({path:old,contentType:old.endsWith(".js")?"text/javascript":"application/octet-stream"});
            return route.fulfill({response:await route.fetch({url:url+pathname})});
          });
          const rows=await p.evaluate(async scenario=>(await import("/scripts/benchmark-rendering.js")).benchmarkRendering({
            scenario,width:1600,height:900,baseline:"/__original/web/view.js",candidate:"/web/view.js",
            warmup:60,samples:360,orderedModels:true
          }),scenario);
          reports.push(...rows);write("paired-gpu.json",reports);
          console.log(scenario,...rows.map(r=>r.gpuP95Ms));await p.close();continue;
        }
        for(const before of (i%2?[false,true,true,false]:[true,false,false,true])){
          const p=await seat(before);
          const [r]=await p.evaluate(async scenario=>(await import("/scripts/benchmark-rendering.js"))
            .benchmarkRendering({scenario,width:1600,height:900,warmup:60,samples:240,orderedModels:true}),scenario);
          r.version=before?"baseline":"current";reports.push(r);write("portraits-abba.json",reports);
          console.log(scenario,r.version,r.gpuP95Ms);await p.close();
        }
      }
    }else if(mode==="bench"){
      for(const scenario of ["coatKaiden","silkSelene","eyesRin","faceFront","hairMelody","armourArt"]){
        const p=await pageForShot();
        const [r]=await p.evaluate(async scenario=>(await import("/scripts/benchmark-rendering.js")).benchmarkRendering({scenario,width:1600,height:900,warmup:48,samples:120,orderedModels:true}),scenario);
        reports.push(r);write("portraits-gpu.json",reports);console.log(scenario,r.gpuP95Ms);await p.close();
      }
    }else if(mode==="review-gl1" || mode==="review-eight"){
      const limitSlots=mode==="review-eight";
      for(const shot of reviewShots.filter(([n])=>n.endsWith("-face") || n==="yura-body")){
        const p=await pageForShot();
        const {report}=await p.evaluate(photograph,{shot,legacy:true,limitSlots});
        assert.equal(report.webgl2,false);assert.equal(report.failed,0);assert.equal(report.glError,0);
        if(limitSlots){assert.equal(report.attributeLimit,8);assert.ok(report.maxSceneAttributes<=8);}
        assert.deepEqual(errors,[]);reports.push(report);write("frames.json",reports);await p.close();
      }
    }else if(mode==="gl1-eight"){
      for(const name of [...compat,"rin-hit16","rin-hit8"]){
        const hurt=name.includes("hit"),shot=shots.find(([n])=>n===(hurt?"rin":name));
        const p=await pageForShot(),limitSlots=name!=="rin-hit16";
        const {report,image}=await p.evaluate(photograph,{shot,legacy:true,limitSlots,hurt});
        fs.writeFileSync(path.join(output,name+".png"),Buffer.from(image,"base64"));
        assert.equal(report.glError,0);assert.equal(report.failed,0);assert.deepEqual(errors,[]);
        if(limitSlots){assert.equal(report.attributeLimit,8);assert.ok(report.maxGarmentAttributes<=8);}
        reports.push(report);write("frames.json",reports);console.log(name,report.maxGarmentAttributes,report.maxSceneAttributes);await p.close();
      }
    }else if(mode!=="paired"){
      const extra=mode.startsWith("extra-"),control=mode==="point-control";
      if(control)await ctx.route("**/web/fighter-material.js",async route=>{
        const response=await route.fetch(),shader=await response.text();
        const term="gloss*wrap*lobe*(.13+.74*lobe*lobe)";
        assert.ok(shader.includes(term),"point response changed");
        // The harbour's permanent lamps have a 12 m range. Keep their
        // highlights; remove only the 10/20 m combat pool's specular term.
        return route.fulfill({response,body:shader.replace(term,"("+term+")*float(pointLights[i].distance==12.)")});
      });
      const diagnose=["albedo","clay","shadow","zones"].includes(mode);
      if(diagnose)await ctx.route("**/web/fighter-material.js",async route=>{
        const response=await route.fetch(),source=await response.text();
        const override={albedo:"diffuseColor.rgb",clay:"vec3(.5+.45*dot(normal,key))",shadow:"vec3(visibleKey)",zones:"vec3(skin,hair,vWeave.r)"}[mode];
        return route.fulfill({response,body:source.replace("outgoingLight = animeShoulder(lit);",
          "outgoingLight = animeShoulder(lit);\n#ifdef FIGHTER_ATLAS\noutgoingLight="+override+";\n#endif")});
      });
      const geometryControl=["full-mesh","two-sided"].includes(mode);
      if(geometryControl){
        const file=mode==="full-mesh"?"main-lod":"fighter-material";
        await ctx.route("**/web/"+file+".js",async route=>{
          const response=await route.fetch(),source=await response.text();
          const body=mode==="full-mesh"?source.replace("g.setDrawRange(...(little || portrait || levels[last]));","g.setDrawRange(...levels[0]);"):
            source.replace("side: source.side,","side: 2,");
          return route.fulfill({response,body});
        });
      }
      const review=mode==="review" || mode==="turns" || diagnose || geometryControl;
      for(const legacy of control||extra||review?[false]:[false,true])for(const shot of mode==="turns"?turnShots:review?reviewShots:extra?extras:shots){
        if(only && !only.split(",").includes(shot[0]) || legacy && !compat.includes(shot[0]))continue;
        const p=await pageForShot(),{image,report}=await p.evaluate(photograph,{shot,legacy});
        const name=shot[0]+(legacy?"-gl1":"");
        fs.writeFileSync(path.join(output,name+".png"),Buffer.from(image,"base64"));reports.push(report);write(extra?"extra-frames.json":"frames.json",reports);
        console.log(name,report.draws,report.compact,report.portrait,report.lights.length);
        assert.equal(report.webgl2,!legacy);assert.equal(report.glError,0);assert.equal(report.failed,0);
        assert.deepEqual(errors,[]);await p.close();
      }
    }
    write(mode+"-errors.json",errors);assert.deepEqual(errors,[]);
  }finally{await ctx.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
