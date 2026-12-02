/* Run against a dev server. The fixture only instruments the browser response. */
const openGameHome = require("./ui/open-game-home.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const waitForBenchHost=require("./bench-host-idle.cjs");
const {chromium} = require(process.env.PLAYWRIGHT_PATH || "playwright");
const [url,output,mode="gallery"] = process.argv.slice(2);
fs.mkdirSync(output,{recursive:true});
const write=(name,value)=>fs.writeFileSync(path.join(output,name+".json"),JSON.stringify(value,null,2));
const controls=[/单人对战/,/单人 1v1/,/Volta/,/Rin/,/普通/,/白帆海洋实习场/];
(async()=>{
 const fullHD=mode==="bench1080" || mode==="bench-highpoly";
 const benchmarking=mode==="bench" || fullHD;
 const launch={channel:"chrome",headless:true,args:["--use-angle=metal","--enable-webgl-developer-extensions","--mute-audio","--disable-background-timer-throttling"]};
 const browser=benchmarking ? await chromium.launchPersistentContext("",launch) : await chromium.launch(launch);
 const faults=[];
 try {
  const mobile=mode.startsWith("menus-");
  const p=await browser.newPage({viewport:mobile?(mode.endsWith("portrait")?{width:390,height:844}:{width:667,height:375}):{width:1280,height:720},hasTouch:mobile,offline:url.startsWith("file:")});
  if(fullHD)await p.setViewportSize({width:1920,height:1080});
  p.on("pageerror",e=>faults.push(e.message));p.on("console",m=>{if(m.type()==="error")faults.push(m.text())});
  const external=[];p.on("request",r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==new URL(url).origin)external.push(r.url())});
  if(mode==="gl1")await p.addInitScript(()=>{const native=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(k,...args){return k==="webgl2"?null:native.call(this,k,...args)}});
  if(benchmarking){
    // A low-battery Chrome profile caps even an empty page at 30 Hz on macOS.
    // Use a disposable performance profile and record the real RAF cadence.
    const key="performance_tuning.battery_saver_mode.state";
    await p.goto("chrome://settings/performance");
    const power=await p.evaluate(async ({key,keep})=>{
      const get=()=>new Promise(resolve=>chrome.settingsPrivate.getPref(key,p=>resolve(p.value)));
      const initial=await get();
      if(!keep)await new Promise(resolve=>chrome.settingsPrivate.setPref(key,0,"",resolve));
      return {initial,active:await get()};
    },{key,keep:process.env.RSI_BENCH_ENERGY_SAVER==="default"});
    await p.goto("about:blank");
    power.idleFps=await p.evaluate(()=>new Promise(resolve=>{
      let start,frames=0;
      function sample(t){if(!frames)start=t;if(frames++===60)resolve(60000/(t-start));else requestAnimationFrame(sample)}
      requestAnimationFrame(sample);
    }));
    write(mode+"-display",power);
    // Both snapshots use the same frame/GPU timer collector, importing their own game code.
    await p.route("**/scripts/benchmark-rendering.js",route=>route.fulfill({contentType:"text/javascript",body:fs.readFileSync(path.join(__dirname,"benchmark-rendering.js"))}));
    // Resolution-matched control for the previous release's 1.85 MP grid cap.
    const nativeGridControl=process.env.RSI_NATIVE_GRID_CONTROL==="1";
    if(nativeGridControl)await p.route("**/web/view.js",async route=>{
      const response=await route.fetch(),source=await response.text();
      assert.ok(source.includes("grid4 ? 1_850_000"));
      await route.fulfill({response,body:source.replace("grid4 ? 1_850_000","grid4 ? 2073600")});
    });
    const samples=Number(process.env.RSI_BENCH_SAMPLES || 120);
    // Each replay owns its page and renderer. The production title's RAF and
    // the previous replay's garbage collection must not run beside the match.
    await p.route(new URL("/",url).href,route=>route.fulfill({contentType:"text/html",
      body:'<!doctype html><link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>'}));
    const results=[];
    for(const scenario of mode==="bench-highpoly"?["four"]:["beams","crossfire","four"]){
      await p.goto("about:blank");
      await waitForBenchHost(output,scenario);
      await p.goto(url);
      const options=fullHD?{width:1920,height:1080,quality:1.3}:{width:1280,height:720,quality:1};
      if(mode==="bench1080" && process.env.RSI_FIGHTER) options.ids=[process.env.RSI_FIGHTER,"rin","melody","caster_a"];
      if(mode==="bench-highpoly") options.ids=["mecha_s",process.env.RSI_FIGHTER==="sylvie"?"noel":"chloe","polearm_z",process.env.RSI_FIGHTER || "pyro_f"];
      const [r]=await p.evaluate(async options=>(await import("/scripts/benchmark-rendering.js")).benchmarkRendering(options),{...options,scenario,warmup:48,samples,measureStorage:process.env.RSI_MEASURE_STORAGE==="1"});
      if(fullHD){
        assert.deepEqual([r.width,r.height],[1920,1080],"actual drawing buffer");
        r.viewport=await p.evaluate(()=>[innerWidth,innerHeight]);
        assert.deepEqual(r.viewport,[1920,1080],"visible viewport");
      }
      if(nativeGridControl)r.gridBudgetControl=2073600;
      if(options.ids)r.fighters=options.ids;
      results.push(r);console.log(scenario,r.gpuMedianMs,r.gpuP95Ms);write(fullHD?"performance-1080":"performance",results);
    }
    if(process.env.RSI_BENCH_ENERGY_SAVER!=="default")for(const r of results){
      const fps=1000*r.frameIntervalsMs.length/r.frameIntervalsMs.reduce((sum,ms)=>sum+ms,0);
      const gpuLimit=fullHD?15:15.8;
      assert.ok(r.gpuP95Ms<gpuLimit && Math.round(r.frameP95Ms*1000)<=16800 && fps>=59.98,
        r.scenario+" "+fps.toFixed(2)+" FPS / GPU P95 "+r.gpuP95Ms.toFixed(2)+" ms");
    }
    return;
  }
  const instrumented=mode!=="release" && !url.startsWith("file:");
  if(instrumented)await p.route("**/web/main.js",async route=>{
    const r=await route.fetch();
    const body=(await r.text()).replace("    view ??= new View", "    if(window.__auditLoading)await window.__auditLoading;\n    view ??= new View");
    await route.fulfill({response:r,body:body+`
      window.audit={get world(){return world},get view(){return view},draw:()=>render(1/60),tick:stepWorld,
        finish:()=>startFinish(),result:()=>results(),finishDraw:drawFinish,
        stage:()=>stage, seats:()=>seats,cut:()=>burstHud.draw(world.burstCutIn,0),
        events(es){view.events(es);for(const e of es){audio.event(e);if(typeof telemetry!=="undefined")telemetry.observe(e,world.frame)}},
        tactical(e){telemetry.observe(e,world.frame);},
        reset(){world.events.length=0;world.weapons.length=0;if(typeof telemetry!=="undefined")telemetry=battleTelemetry();view.updateEffects(world.frame,1,1);for(const m of view.models){if(m.guardField)m.guardField.hit=-Infinity;m.impact.frame=-Infinity;m.impact.accent=0;}},
        frame(n){world.frame=n;render(1/60)}
      };`});
  });
  if(mode==="net-orders"){
    let socket;
    await p.routeWebSocket("**/match",ws=>{
      socket=ws;
      ws.onMessage(raw=>{
        const msg=JSON.parse(raw);
        if(msg.type==="join"){
          ws.send(JSON.stringify({type:"seat",slot:0}));
          ws.send(JSON.stringify({type:"load",stage:"tidal_lock",ids:["dual_k","rin"]}));
        }else if(msg.type==="loaded")ws.send(JSON.stringify({type:"start"}));
      });
    });
    await p.clock.install();
    const orders={};
    for(const order of ["early","late","forfeit"]){
      await p.goto(url+"?room=246810");await p.locator('body[data-screen="fight"]').waitFor({timeout:90000});
      if(order!=="forfeit"){
        const first=await p.evaluate(()=>{
          const [a,b]=audit.world.f;
          b.cost=b.def.cost;b.takeDamage(a,b.hp);
          return audit.world.inputFrame+1;
        });
        socket.send(JSON.stringify({type:"frames",first,frames:[[{},{}]]}));
        await p.locator('body[data-screen="finish"]').waitFor();
        if(order==="late"){
          await p.evaluate(()=>audit.finishDraw(2.1));
          assert.equal(await p.locator("body").getAttribute("data-screen"),"finish");
        }
      }
      const msg=await p.evaluate(()=>({type:"result",winner:0,scorecard:audit.world.scorecard(0)}));
      if(order==="forfeit")msg.forfeit=1;
      socket.send(JSON.stringify(msg));
      if(order==="early"){
        await p.clock.runFor(250);
        assert.equal(await p.locator("body").getAttribute("data-screen"),"finish");
        await p.evaluate(()=>audit.finishDraw(2.1));
      }
      await p.locator('body[data-screen="end"]').waitFor();orders[order]=await p.locator("#page").getAttribute("data-outcome");
      assert.equal(orders[order],"victory");
    }
    write("net-orders",{orders,errors:faults});return;
  }
  await p.clock.install();await openGameHome(p, url,{timeout:120000});
  const snap=async n=>{
    if(n==="select") {
      const art=p.locator("#fighter-art img.cutout");
      await art.waitFor();
      assert.ok(await art.evaluate(async img=>{await img.decode();return img.naturalWidth>=1000}),"full-size selection illustration");
    }
    if(n==="versus") {
      await p.locator(".versus-side img").evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
      assert.equal(await p.locator(".versus-mark").evaluate(el=>getComputedStyle(el).opacity),"1");
    }
    if(n==="stage" || n==="sortie"){
      await p.locator(n==="stage"?"#art":"#sortie-banner").evaluate(el=>{for(const a of el.getAnimations({subtree:true}))if(Number.isFinite(a.effect.getComputedTiming().endTime))a.finish()});
    }
    if(["home","select","stage","result","draw-result"].includes(n)){
      await p.evaluate(async()=>{await Promise.allSettled([...document.images].filter(img=>img.offsetWidth).map(img=>img.decode()));for(const a of document.querySelector("#page").getAnimations({subtree:true}))if(Number.isFinite(a.effect.getComputedTiming().endTime))a.finish();});
    }
    if(["hurry","critical"].includes(n))await p.locator("#notice").evaluate(el=>{for(const a of el.getAnimations({subtree:true}))a.finish()});
    if(n==="result" || n==="draw-result"){
      const [panel,footer,rematch]=await Promise.all([
        p.locator("#page").boundingBox(),p.locator("footer").boundingBox(),
        p.getByRole("button",{name:/再战一场/}).boundingBox(),
      ]);
      assert.ok(panel.y+panel.height<=footer.y+1,"result controls scroll above the footer");
      assert.ok(rematch.y>=panel.y && rematch.y+rematch.height<=footer.y,"rematch is visible above the footer on entry");
      await p.locator(".result-tally").evaluateAll(numbers=>{
        for(const number of numbers){
          if(!matchMedia("(prefers-reduced-motion: reduce)").matches &&
            Number(getComputedStyle(number,"::after").getPropertyValue("--stat-now"))!==Number(number.textContent))
            throw Error("Visible tally differs from scorecard");
        }
      });
    }
    if(mobile && ["home","select","stage","result","draw-result"].includes(n)){
      const pageWidth=await p.evaluate(()=>Math.max(document.body.scrollWidth,document.documentElement.scrollWidth)-innerWidth);
      assert.ok(pageWidth<=1,n+" overflows the viewport by "+pageWidth);
    }
    await p.screenshot({path:path.join(output,n+".jpg"),quality:90,type:"jpeg"});
    if(n==="versus" && instrumented)assert.equal(await p.locator("body").getAttribute("data-screen"),"loading","VS screen remained visible during capture");
  };
  const click=async name=>p.getByRole("button",{name}).first().click({timeout:60000});
  await snap("home");await click(controls[0]);await click(controls[1]);await snap("select");
  if(mode==="gallery"){
    const pilots=await p.locator(".fighter-grid button").evaluateAll(async rows=>{
      const portraits=[];
      for(const row of rows){
        row.focus();
        const card=row.querySelector("img").src.split("/").pop();
        await new Promise((resolve,reject)=>{
          const start=performance.now();
          const check=()=>{
            const img=document.querySelector("#fighter-art img.cutout");
            if(img?.complete && img.naturalWidth>=1000 && img.src.endsWith("/full/"+card)){
              portraits.push({fighter:img.dataset.fighter,width:img.naturalWidth,height:img.naturalHeight});return resolve();
            }
            if(performance.now()-start>5000)return reject(Error("Missing full portrait for "+card));
            requestAnimationFrame(check);
          };
          check();
        });
      }
      rows[0].focus();
      return portraits;
    });
    assert.equal(new Set(pilots.map(p=>p.fighter)).size,13);
    write("portraits",pilots);
  }
  await click(controls[2]);await click(controls[3]);await click(controls[4]);await snap("stage");
  if(instrumented)await p.evaluate(()=>{window.__auditLoading=new Promise(resolve=>{window.__auditRelease=resolve})});
  await click(controls[5]);await snap("versus");
  if(instrumented)await p.evaluate(()=>{window.__auditRelease();delete window.__auditRelease;delete window.__auditLoading});
  await p.locator('body[data-screen="fight"]').waitFor({timeout:90000});
  await p.clock.pauseAt(await p.evaluate(()=>new Date(Date.now()+1800).toISOString()));if(mode!=="release" && !url.startsWith("file:"))await p.evaluate(()=>{audit.world.frame=10;audit.draw()});await snap("sortie");
  await p.clock.runFor(1650);await snap("hud");
  if(mode==="release" || url.startsWith("file:")){
    assert.equal(await p.locator(".team-cost").count(),2);await p.keyboard.press("Escape");
    await p.locator("#modal:not([hidden])").waitFor();
    assert.deepEqual(external,[]);assert.deepEqual(faults,[]);write("release",{url,external,errors:faults,screen:await p.locator("body").getAttribute("data-screen")});return;
  }
  const seed=()=>p.evaluate(()=>{const w=audit.world,[a,b]=w.f;audit.reset();a.pos.set(-12,0,0);b.pos.set(-9.7,0,0);for(const f of w.f){Object.assign(f,{stop:0,down:0,dead:0,wake:0,stun:0,land:0,awake:0,aw:0,hot:false,spawnGuard:0,escapeGuard:0,guard:0,flash:0,charge:0,dv:0,combo:0,rate:100,hp:f.def.hp_max,boost:f.def.boost_max,lock:true,mobility:"free",move:null});f.vel.set(0,0,0);f.face.copy(f.opponent.pos).sub(f.pos).normalize()}audit.view.captureMotion(w);for(let i=0;i<32;i++)audit.draw()});
  const states={};const record=async name=>{states[name]=await p.evaluate(()=>{const q=document.querySelector(".reticle"),a=audit.world.f[0];return {lock:q.dataset.lock,visible:!q.hidden,target:a.opponent.slot,combo:document.querySelector(".combo-read")?.innerText,energy:document.querySelector(".awakening")?.dataset.phase,rollMode:audit.view.motionStyle,frame:audit.world.frame};});};
  if(mode==="tactics"){
    await seed();await p.evaluate(()=>{const w=audit.world,[a,b]=w.f;w.frame=w.timeLimitFrames-30*60;a.cost=1500;b.cost=4000;
      a.ammo.main_shot.n=0;a.ammo.main_shot.cd=30;const sub=a.ammo.sub_shot;sub.cd=30;
      a.charge=120;const e=type=>({type,a,pos:a.pos.clone(),frame:w.frame});
      audit.events([e("hurryUp")]);audit.draw();
    });await snap("hurry");assert.equal(await p.locator(".team-header").getAttribute("data-time"),"low");
    assert.equal(await p.locator('.weapon-tile[data-slot="main_shot"]').first().getAttribute("aria-disabled"),"true");
    assert.equal(await p.locator('.weapon-tile[data-slot="sub_shot"]').first().getAttribute("aria-disabled"),"true");
    await p.evaluate(()=>{const w=audit.world,[a]=w.f;w.frame=w.timeLimitFrames-10*60;a.spawnGuard=30;a.respawnHp=Math.round(a.def.hp_max*.5);
      a.hot=true;a.boost=0;a.aw=a.def.awaken_max;
      for(const type of ["costOver","form","ultimate"]){
        const event={type,a,pos:a.pos.clone(),frame:w.frame};
        if(typeof audit.tactical==="function")audit.tactical(event);
      }
      audit.draw();});await snap("critical");
    assert.equal(await p.locator(".team-header").getAttribute("data-time"),"critical");
    assert.equal(await p.locator(".team-cost").first().getAttribute("data-warning"),"over");
    assert.equal(await p.locator("#notice .tactical-call:visible").count(),3);
    write("checks",{lowAtSeconds:30,criticalAtSeconds:10,simultaneousLanes:3,emptyDisabled:true,cooldownDisabled:true});return;
  }
  await seed();await snap("red");await record("red");
  await p.evaluate(()=>{const a=audit.world.f[0];a.aw=a.def.awaken_max*.55;audit.draw()});await snap("half");await record("half");
  await p.evaluate(()=>{const a=audit.world.f[0];a.aw=a.def.awaken_max;audit.draw()});await snap("full");await record("full");
  await p.evaluate(()=>{const [a,b]=audit.world.f;b.pos.x+=58;audit.view.captureMotion(audit.world);for(let i=0;i<24;i++)audit.draw()});await snap("green");await record("green");
  await seed();await p.evaluate(()=>{const [a,b]=audit.world.f;b.down=12;a.hot=true;a.boost=0;a.aw=a.def.awaken_max;audit.draw()});await snap("yellow-energy");await record("yellow");
  await seed();await p.evaluate(()=>{const [a,b]=audit.world.f;a.hot=false;a.boost=200;b.mobility="shield";audit.draw()});await snap("shield");
  await p.evaluate(()=>{const w=audit.world,[a,b]=w.f;w.hit(a,b,a.kit.melee,"contact");if(!w.events.some(e=>e.type==="shieldBlock"))throw Error("front shield failed");audit.events(w.events.splice(0));audit.draw()});await p.evaluate(()=>{audit.world.frame+=3;audit.draw()});await snap("block");
  await seed();await p.evaluate(()=>{const w=audit.world,a=w.f[0];a.begin("melee");audit.tick([{press:["boost"]},{}]);
    if(!w.events.some(e=>e.type==="cancelSnap"))throw Error("BD did not cancel the melee");
    for(let j=0;j<3;j++){audit.tick([{},{}]);audit.draw()}});await snap("cancel");
  await seed();await p.evaluate(()=>{const w=audit.world,[a,b]=w.f;b.mobility="idle";a.mobility="idle";a.aw=0;
    for(let i=0;i<3;i++){w.hit(a,b,{...a.kit.melee,down_value:4},"contact");audit.events(w.events.splice(0));}
    audit.view.captureMotion(w);audit.draw()});
  const poses=[];for(let i=0;i<6;i++){await p.evaluate(()=>{audit.tick([{},{}]);audit.draw()});await snap("hit-"+i);poses.push(await p.evaluate(()=>{const a=audit.world.f[1],root=audit.view.models[1].root;return {tick:audit.world.frame,stop:a.stop,model:root.position.toArray(),fighter:a.pos.toArray()}}))}await record("hit");write("states",{states,poses});
  if(await p.locator(".combo-read").count())assert.match(await p.locator(".combo-read").first().innerText(),/3 HIT.*DMG/);
  for(const kind of ["armor","counter"]){
    await seed();await p.evaluate(kind=>{const w=audit.world,[a,b]=w.f;
      const guard={...b.kit.melee,...(kind==="counter"?{counter_riposte_damage:68,counter_stun_ticks:20,counter_window_start:1,counter_window_end:10}:{super_armor_start_tick:1,super_armor_end_tick:10})};
      b.move=guard;b.frame=4;b.riposteAt=-Infinity;w.hit(a,b,a.kit.melee,"contact");
      if(!w.events.some(e=>e.type===kind||e.kind===kind))throw Error("contact did not resolve "+kind);
      audit.events(w.events.splice(0));audit.view.captureMotion(w);for(let j=0;j<3;j++){w.frame++;audit.draw()}
    },kind);await snap(kind);
  }
  for(const [tier,portion] of [["half",.5],["full",1]]){
    await seed();await p.evaluate(portion=>{const a=audit.world.f[0];a.aw=a.def.awaken_max*portion;audit.tick([{press:["awaken"]},{}]);audit.draw()},portion);
    if(tier==="full")await snap("burst-first");
    await p.evaluate(()=>{for(let j=0;j<12;j++)audit.tick([{},{}]);audit.cut();audit.draw()});
    assert.equal(await p.locator(".burst-card:visible").getAttribute("data-tier"),tier);
    await snap(tier==="full"?"burst":"burst-half");
    await p.evaluate(()=>{for(let j=0;j<38;j++){audit.tick([{},{}]);audit.draw()}});
    if(tier==="full")await snap("ignition");
    await p.evaluate(()=>{for(let j=0;j<26;j++){audit.tick([{},{}]);audit.draw()}});
    if(tier==="full")await snap("aura");
  }
  await seed();await p.evaluate(()=>{const w=audit.world,[a,b]=w.f;b.hp=1;b.cost=b.def.cost;b.wake=b.escapeGuard=b.guard=b.down=0;b.mobility="idle";w.hit(a,b,a.kit.melee,"contact");audit.tick([{},{}]);});
  for(const [i,dt] of [.02,.04,.08,.2,.55,.30,.24,.41].entries()){await p.evaluate(dt=>{if(document.body.dataset.screen==="finish")audit.finishDraw(dt)},dt);await snap("finish-"+i)}
  await p.clock.runFor(3200);await snap("result");
  assert.equal(await p.locator("body").getAttribute("data-screen"),"end");
  await click(/再战一场/);await p.locator('body[data-screen="fight"]').waitFor();
  await p.evaluate(()=>{const w=audit.world;w.frame=w.timeLimitFrames-1;audit.tick([{},{}]);audit.finishDraw(.34);});await snap("timeout");
  assert.equal(await p.locator("#finish-title").innerText(),"TIME UP");await p.clock.runFor(3000);await snap("draw-result");
  const glError=await p.evaluate(()=>audit.view.renderer.getContext().getError());assert.equal(glError,0);
  write("runtime",{glError,faults,external,screen:await p.locator("body").getAttribute("data-screen"),renderer:await p.evaluate(()=>{const g=audit.view.renderer.getContext();return [g.getParameter(g.VERSION),g.getParameter(g.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL)]})});
  assert.equal(await p.evaluate(()=>audit.view.renderer.getContext().getError()),0,"WebGL error after two matches");
  if(await p.locator("body").getAttribute("data-screen")!=="end")throw Error("missing scorecard");
  await click(/重新选人/);await p.locator('body[data-screen="fighter"]').waitFor();
 }finally{await browser.close();write(mode+"-errors",faults);if(faults.length)throw Error(faults.join("\n"))}
})().catch(e=>{console.error(e);process.exitCode=1});
