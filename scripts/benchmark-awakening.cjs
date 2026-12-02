// Run against scripts/serve.mjs. Time one real 60 Hz simulation step and one
// production draw per pose. Read all timer queries after the cut, without a
// canvas readback, a duplicated pose, or a custom review camera in the sample.
const fs = require("node:fs/promises");
const { chromium } = require("playwright");
const path = require("node:path");
const waitForBenchHost = require("./bench-host-idle.cjs");

async function measure({ id, mech, count, seatCount, tier, phase, castCount }) {
  const [{View},{Match,prepare},{loadOfficialPackages,mountPackages},{stagesIn}] = await Promise.all([
    import("/web/view.js"), import("/web/combat.js"), import("/web/fighter-packages.js"), import("/web/stage-packages.js")
  ]);
  const read = path => fetch(path).then(response => response.json());
  const packages = await loadOfficialPackages(read);
  mountPackages(packages);
  const roster = Object.fromEntries(packages.flatMap(p => p.entries.map(entry => [entry.id,entry.definition])));
  const data = prepare({defaults:(await read("/assets/game-data.json")).defaults,stages:stagesIn(packages),roster},
    {legacyRoster:false});
  const canvas = document.createElement("canvas");
  canvas.style.cssText="width:1920px;height:1080px";
  document.body.append(canvas);
  const view = new View(canvas);
  view.setQuality(tier==="standard" ? 1 : 1.3);
  const ids = [id,id === "dual_k" ? "rin" : "dual_k"];
  if(seatCount===4)ids.push("melody","yura");
  const seats=Array.from({length:seatCount},(_,i)=>i);
  await view.load(data,ids,"polar_dock");
  const models=performance.getEntriesByType("resource").map(r=>new URL(r.name).pathname)
    .filter(p=>p.endsWith(".glb"));
  if(!models.some(p=>p.includes("/models/"+tier+"/")))throw Error("Unexpected model tier");
  const gl = view.renderer.getContext();
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  if (!timer) throw Error("GPU timer unavailable");
  const raf = () => new Promise(requestAnimationFrame);
  const casts = [];
  let firstCast;
  for (let pass=0; pass<=count; pass++) {
    const match = new Match(data,ids,data.stages.polar_dock,view);
    const [pilot,foe] = match.f;
    if (mech) pilot.transform(true);
    pilot.pos.set(0,0,8); foe.pos.set(0,0,24);
    pilot.face.set(0,0,1); foe.face.set(0,0,-1);
    function step(press) {
      view.captureMotion(match);
      match.tick(ids.map((_,i)=>press && i<castCount ? {press:["awaken"]} : {}));
      view.events(match.events);
    }
    for (let i=0; i<20; i++) {
      await raf(); step(false); view.draw(match,1/60,seats);
    }
    for(const actor of match.f.slice(0,castCount))actor.aw=actor.def.awaken_max;
    const queries=[];
    for (let i=0; i<15; i++) {
      await raf(); step(i===0 && phase==="awakening");
      const query=gl.createQuery();
      gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
      view.draw(match,1/60,seats);
      gl.endQuery(timer.TIME_ELAPSED_EXT);
      queries.push(query);
      const beat=view.beats.get(0);
      if(phase==="awakening" && (beat?.kind!=="burst" || beat.age!==i))throw Error("Unexpected cut at frame "+i);
      if(phase==="awakening" && match.burstCutIn?.casts.length!==castCount)throw Error("Unexpected number of simultaneous casts");
      if(castCount>1 && seats.some(seat=>view.portraits.get(seat)?.slot!==seat))throw Error("Split casts must keep the local pilot");
      if(phase==="battle" && beat)throw Error("Unexpected cinematic in chase sample");
      if(view.splitCount!==seatCount || view.cameras.filter(Boolean).length<seatCount)throw Error("Missing seat camera");
    }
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
  return {size,gpu,casts,firstCast,ids,seatCount,tier,phase,castCount,models};
}

async function main() {
  const [url,output,...args]=process.argv.slice(2);
  const subjects=args.filter(s=>!s.startsWith("--"));
  const options=Object.fromEntries(args.filter(s=>s.startsWith("--")).map(s=>s.slice(2).split("=")));
  const releaseDir=options["release-dir"] && path.resolve(options["release-dir"]);
  const seatCount=Number(options.seats??1),tier=options.tier??"high",phase=options.phase??"awakening";
  const castCount=Number(options.casts??1);
  if(![1,4].includes(castCount) || castCount>seatCount || (castCount>1 && phase!=="awakening"))throw Error("Four casts require four-seat EX");
  if(![1,4].includes(seatCount) || !["high","standard"].includes(tier) || !["awakening","battle"].includes(phase))
    throw Error("Expected --seats=1|4 --tier=high|standard --phase=awakening|battle");
  if(!output || !subjects.length)throw Error("Expected server URL, output JSON, and fighter IDs (mecha_s:mecha for Iron Angel)");
  const browser=await chromium.launchPersistentContext("",{channel:"chrome",viewport:{width:1920,height:1080},
    args:["--use-angle=metal","--enable-webgl-developer-extensions","--mute-audio","--disable-background-timer-throttling"]});
  const results={};
  try {
    // This is an ephemeral profile. Match the power setting of the screenshot benchmark.
    const settings=await browser.newPage();
    await settings.goto("chrome://settings/performance");
    await settings.evaluate(()=>new Promise(done=>chrome.settingsPrivate.setPref("performance_tuning.battery_saver_mode.state",0,"",done)));
    await settings.close();
    for(const name of subjects){
      await waitForBenchHost(path.dirname(output),name);
      const [id,form]=name.split(":");
      const page=await browser.newPage();
      if(releaseDir){
        const origin=new URL(url).origin;
        await page.route(u=>u.origin===origin && u.pathname.startsWith("/assets/") && u.pathname.endsWith(".glb"),async route=>{
          const file=path.join(releaseDir,new URL(route.request().url()).pathname);
          await route.fulfill({contentType:"model/gltf-binary",body:await fs.readFile(file)});
        });
      }
      const errors=[];
      page.on("pageerror",e=>errors.push(e.message));
      page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
      await page.route(url+"/",r=>r.fulfill({contentType:"text/html",body:'<!doctype html><link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>'}));
      await page.addInitScript(()=>{
        let seed=370837;
        Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
      });
      await page.goto(url+"/");
      const data=await page.evaluate(measure,{id,mech:form==="mecha",count:4,seatCount,tier,phase,castCount});
      if(errors.length)throw Error(errors.join("\n"));
      const sorted=data.casts.flat().sort((a,b)=>a-b);
      results[name]={...data,modelSource:releaseDir?"release":"workspace",p50:sorted[Math.ceil(sorted.length*.50)-1],p95:sorted[Math.ceil(sorted.length*.95)-1],max:sorted.at(-1)};
      await fs.writeFile(output,JSON.stringify(results,null,2));
      console.log(name,results[name].p95.toFixed(2),results[name].max.toFixed(2));
      await page.close();
    }
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
