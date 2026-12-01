// Run from any directory. The server serves only local rendering inputs.
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { parseArgs } = require("node:util");
const { createHash } = require("node:crypto");
const { once } = require("node:events");
const root = path.resolve(__dirname, "..");
const forms = [
  "caster_a",
  "dual_k",
  "polearm_z",
  "mecha_s_human",
  "mecha_s_mecha",
  "knight_x",
  "pyro_f",
  "chloe",
  "eleanor",
  "melody",
  "rin",
  "suzune",
  "yura",
  "noel",
  "sylvie",
];
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function playwright() {
  for (const id of [
    "playwright",
    "/Users/trooly/.npm/_npx/9833c18b2d85bc59/node_modules/playwright",
    "/Users/trooly/.npm/_npx/84539a01c0e4c364/node_modules/playwright",
  ]) {
    let entry;
    try {
      entry = require.resolve(id);
    } catch {
      continue;
    }
    return require(entry);
  }
  throw Error("Playwright unavailable in the npm caches or NODE_PATH");
}

function serverForRepo() {
  const shell =
    '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>*{margin:0}canvas{display:block}</style>' +
    '<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>';
  const mime = {
    ".js": "text/javascript",
    ".json": "application/json",
    ".glb": "model/gltf-binary",
    ".webp": "image/webp",
    ".png": "image/png",
    ".jpg": "image/jpeg",
  };
  return http.createServer((req, res) => {
    const p = new URL(req.url, "http://localhost").pathname;
    if (p === "/") {
      res.setHeader("Content-Type", "text/html");
      return res.end(shell);
    }
    if (!/^\/(web|assets|node_modules\/three|scripts)\//.test(p)) {
      res.writeHead(404);
      return res.end();
    }
    const file = path.join(root, p);
    const input = fs.createReadStream(file);
    input.on("error", () => {
      res.writeHead(404);
      res.end();
    });
    input.on("open", () => {
      res.setHeader("Content-Type", mime[path.extname(file)] || "application/octet-stream");
      input.pipe(res);
    });
  });
}

// This function is serialized by Playwright. Keep its imports in the page.
async function renderRun({ form, stage, scenario, legacy, kaidenDetails, effectsOnly, mirrorOnly, cameraSheet, seleneDetails, longYanDetails, seraphinaDetails, yukinoDetails, lilyDetails, chloeDetails, modulesOnly, eleanorDetails, melodyDetails, rinDetails, suzuneDetails, yuraDetails }) {
  if (!scenario) {
    // Fix the raster backend for generated deck textures and tile downsampling.
    // Each capture runs in a fresh page, including its canvas prototypes.
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, options) {
      return get.call(this, kind, kind === "2d" ? { ...options, willReadFrequently: true } : options);
    };
  }
  const [{ View }, { Match, prepare }, T, replay] = await Promise.all([
    import("/web/view.js"),
    import("/web/combat.js"),
    import("three"),
    import("/scripts/render-scenarios.js"),
  ]);
  const data = prepare(await (await fetch("/assets/game-data.json")).json());
  const canvas = document.createElement("canvas");
  canvas.style.cssText = scenario ? "width:1280px;height:720px" : "width:512px;height:320px";
  document.body.append(canvas);
  if (legacy) {
    const get = canvas.getContext.bind(canvas);
    canvas.getContext = (name, attr) => (name === "webgl2" ? null : get(name, attr));
  }
  const view = new View(canvas),
    r = view.renderer,
    gl = r.getContext();
  const webgl2 = r.capabilities.isWebGL2;
  if (webgl2 === !!legacy) throw Error("Unexpected WebGL version");
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  const info = {
    version: gl.getParameter(gl.VERSION),
    renderer: gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
  };
  let shaderErrors = 0;
  r.debug.checkShaderErrors = true;
  r.debug.onShaderError = (ctx, prog, v, f) => {
    shaderErrors++;
    console.error([ctx.getProgramInfoLog(prog), ctx.getShaderInfoLog(v), ctx.getShaderInfoLog(f)].join("\n"));
  };
  function health() {
    const errors = [];
    for (let code; (code = gl.getError()) !== gl.NO_ERROR;) errors.push(code);
    if (gl.isContextLost()) throw Error("Lost WebGL context");
    const failedPrograms = r.info.programs.filter(
      (p) => !gl.getProgramParameter(p.program, gl.LINK_STATUS),
    ).length;
    return {
      webglErrors: errors.length,
      webglErrorCodes: errors,
      shaderErrors,
      failedPrograms,
      programs: r.info.programs.length,
      ...info,
    };
  }
  // Exercise the shared materials explicitly. A showcase attack need not use
  // the stock particle, solid projectile or slash shader on a given character.
  async function checkSharedShaders() {
    const [surface,particles,beams,ribbons]=await Promise.all([
      import("/web/projectile-surface.js"),import("/web/shot-particles.js"),
      import("/web/projectile-beam.js"),import("/web/weapon-ribbon.js"),
    ]);
    const scene=new T.Scene(), camera=new T.PerspectiveCamera(45,1,.1,100);
    camera.position.z=8;
    const tint=new T.Color(0x97d8ff), model=new surface.ProjectileModel();
    for(let i=0;i<8;i++) model.part(new T.OctahedronGeometry(.20).translate((i-3.5)*.5,1,0),0xdbb7ff,i);
    const body=model.build();
    scene.add(new T.Mesh(body,surface.bodyMaterial(tint)),new T.Mesh(body,surface.energyEdgeMaterial(tint)));
    const tube=new T.CylinderGeometry(.2,.2,1,12);
    scene.add(new T.Mesh(tube,beams.beamMaterial(tint,"caster_a")));
    for(const family of Object.values(particles.particleFamilies)) {
      const pos=new T.Vector3((family-4)*.42,-1,0);
      const dust=particles.shotParticles({pos},tint,[0xddeeff,6,.7,.5,0,family,{spiral:.8}]);
      dust.material.uniforms.age.value=5;
      scene.add(dust);
    }
    const ribbon=ribbons.buildRibbon(scene,"dual_k",0).mesh;
    ribbon.visible=true;
    ribbon.geometry.setDrawRange(0,6);
    r.compile(scene,camera);
    r.render(scene,camera);
    gl.finish();
    return {surfaceFinishes:8,particleMotifs:9,materials:["body","energyEdge","particles","beam","ribbon"]};
  }
  const raf = () => new Promise(requestAnimationFrame);
  try {
    if (mirrorOnly==="knight_x") {
      const {retireSeraphinaMirrors}=await import("/scripts/seraphina-mirrors.js");
      const match=new Match(data,["knight_x","knight_x"],{radius:30,P1Spawn:[-2,0,0],EnemySpawn:[2,0,0]});
      return {crimsonResources:retireSeraphinaMirrors(r,match.f),...health()};
    }
    if (mirrorOnly==="yukino") {
      const {yukinoMirrors}=await import("/scripts/yukino-mirrors.js");
      const world=new Match(data,["pyro_f","pyro_f"],{radius:50,P1Spawn:[0,0,0],EnemySpawn:[0,0,12]});
      return {frostResources:yukinoMirrors(r,world.f),...health()};
    }
    if (mirrorOnly==="melody") {
      const {melodyMirrorPasses}=await import("/scripts/melody-showcase.js");
      await view.load(data,["melody","melody"],"cloud_harvest");
      return {melodyResources:melodyMirrorPasses(view,data,data.stages.cloud_harvest),...health()};
    }
    if (mirrorOnly===true) {
      const {seleneMirrors}=await import("/scripts/selene-showcase.js");
      const world=new Match(data,["caster_a","caster_a"],{radius:50,P1Spawn:[0,0,0],EnemySpawn:[0,0,12]});
      return {crystalResources:seleneMirrors(r,world.f[0]),...health()};
    }
    if (effectsOnly) {
      const {kaidenMirrorPasses}=await import("/scripts/kaiden-showcase.js");
      const tiles=[];
      r.setSize(512,320,false);
      const kaidenResources=kaidenMirrorPasses(r,data,(label,tick)=>{
        tiles.push({label,tick,image:canvas.toDataURL("image/png")});
      });
      return {form,tiles,kaidenResources,...health()};
    }
    if (scenario==="longyanMirrors") {
      const {retireDragonMirrors}=await import("/scripts/longyan-mirrors.js");
      const world=new Match(data,["polearm_z","caster_a"],data.stages.cloud_harvest);
      return {dragonResources:retireDragonMirrors(r,world.f[0]),...health()};
    }
    if (scenario) {
      const { ids, seats, stage, stress, quality = 1 } = replay.renderScenarios[scenario];
      view.setQuality(quality);
      await view.load(data, ids, stage);
      const world = new Match(data, ids, data.stages[stage], view),
        run = { world, view, scenario };
      replay.stageReplay(run, scenario);
      r.info.autoReset = false;
      view.draw(world, 1 / 60, seats);
      gl.finish();
      for (const p of r.info.programs) gl.getProgramParameter(p.program, gl.LINK_STATUS);
      const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
      const queries = [],
        cpu = [],
        calls = [],
        tri = [],
        pacing = [];
      const samples = 120,
        warmup = 32;
      let last;
      try {
        for (let frame = 0; frame < warmup + samples; frame++) {
          const now = await raf(),
            active = frame >= warmup;
          if (timer && gl.getParameter(timer.GPU_DISJOINT_EXT)) throw Error("Disjoint GPU timer");
          if (active) pacing.push(now - last);
          last = now;
          r.info.reset();
          const q = active && timer ? gl.createQuery() : null;
          if (q) {
            queries.push(q);
            gl.beginQuery(timer.TIME_ELAPSED_EXT, q);
          }
          const start = performance.now();
          try {
            replay.advanceReplay(run, frame, stress);
            view.draw(world, 1 / 60, seats);
          } finally {
            if (q) gl.endQuery(timer.TIME_ELAPSED_EXT);
          }
          if (active) {
            cpu.push(performance.now() - start);
            calls.push(r.info.render.calls);
            tri.push(r.info.render.triangles);
          }
        }
        gl.finish();
        if (queries.length) {
          for (let i = 0; i < 90 && !gl.getQueryParameter(queries.at(-1), gl.QUERY_RESULT_AVAILABLE); i++)
            await raf();
          if (
            gl.getParameter(timer.GPU_DISJOINT_EXT) ||
            !queries.every((q) => gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE))
          )
            throw Error("Incomplete GPU timing");
        }
        const gpu = queries.map((q) => gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
        const pct = (xs, p) =>
          xs.length ? [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * p) - 1] : null;
        return {
          scenario,
          stage,
          ids,
          seats,
          warmup,
          samples,
          width: canvas.width,
          height: canvas.height,
          quality,
          timerAvailable: !!timer,
          gpuP50: pct(gpu, 0.5),
          gpuP95: pct(gpu, 0.95),
          cpuP50: pct(cpu, 0.5),
          cpuP95: pct(cpu, 0.95),
          rafP50: pct(pacing, 0.5),
          rafP95: pct(pacing, 0.95),
          drawCalls: pct(calls, 0.5),
          triangles: pct(tri, 0.5),
          frameSamples: { gpuMs: gpu, cpuMs: cpu, rafMs: pacing, drawCalls: calls, triangles: tri },
          ...health(),
        };
      } finally {
        for (const q of queries) gl.deleteQuery(q);
      }
    }

    const id = form.startsWith("mecha_s_") ? "mecha_s" : form,
      ids = [id, lilyDetails || chloeDetails || eleanorDetails || melodyDetails || rinDetails || suzuneDetails || yuraDetails ? id : "dual_k"];
    view.setQuality(2);
    // Some event sprites start loading on the very tick we photograph.
    const manager = T.DefaultLoadingManager;
    let loading = 0;
    for (const [method, delta] of [
      ["itemStart", 1],
      ["itemEnd", -1],
    ]) {
      const original = manager[method].bind(manager);
      manager[method] = (url) => {
        loading += delta;
        original(url);
      };
    }
    // Serialize construction as well as delivery. Equal-depth draw ties use
    // Three object/material IDs, including those created inside GLTFLoader.
    const load = view.fighter.bind(view);
    let ready = Promise.resolve();
    view.fighter = (...args) => {
      ready = ready.then(() => load(...args));
      return ready;
    };
    await view.load(data, ids, stage);
    const world = new Match(
      data,
      ids,
      { ...data.stages[stage], P1Spawn: [0, 0, 0], EnemySpawn: [0, 0, 14] },
      view,
    );
    if (mirrorOnly==="suzune") {
      const {suzuneMirrorPasses}=await import("/scripts/suzune-showcase.js");
      return {suzuneResources:suzuneMirrorPasses(view,data,world.stage),...health()};
    }
    const [a, b] = world.f;
    if (form === "mecha_s_mecha") a.transform(true);
    const step = (input={},opponentInput={}) => {
      // Studio poses and scripted inputs are timed in live combat frames.
      while (world.burstCutIn?.remaining) world.tick();
      view.captureMotion(world);
      world.tick([input, opponentInput]);
      view.events(world.events);
      view.draw(world, 1 / 60, [0]);
    };
    const tiles = [];
    function checkAwakeningMotes() {
      a.awaken();
      view.draw(world,0,[0]);
      const aura=view.scene.getObjectByName("AwakeningMotes");
      // Each side emits a shoulder, wrist, back and drifting mote.
      if (legacy && (!aura?.visible || aura.count!==8)) throw Error("Awakening motes missing on "+form);
      return aura?.count;
    }
    async function snapshot(label, slot) {
      const deadline = performance.now() + 30000;
      while (loading && performance.now() < deadline) await raf();
      if (loading) throw Error("Texture load timed out for " + form);
      view.draw(world, 0, [0]);
      const thumb = document.createElement("canvas");
      thumb.width = 512;
      thumb.height = 320;
      const ctx = thumb.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(canvas, 0, 0, 512, 320);
      tiles.push({
        label,
        slot,
        move: a.move?.variant || a.move?.move_id || null,
        tick: world.frame,
        actionFrame: a.move ? a.frame : null,
        weapons: world.weapons.filter((s) => s.a === a).map((s) => s.type),
        image: thumb.toDataURL("image/png"),
      });
    }
    if (cameraSheet) {
      const {captureCameraPairs} = await import("/scripts/capture-action-camera.js");
      await captureCameraPairs(form,view,world,step,snapshot,tiles);
      return {form,stage,tiles,...health()};
    }
    const camera = new T.PerspectiveCamera(35, 512 / 320, 0.12, 650);
    const render = r.render.bind(r);
    let liveCamera, tile = 0, payloadFocus, pillarFocus, liveLens=false;
    // Around dock containers, choose a clear three-quarter view of the
    // wing span and the first metres of the live beam.
    function frameSeraphina() {
      const actor=a.pos.clone().add(new T.Vector3(0,1.12,0));
      const ray=world.weapons.find(s=>s.type==="beam" && s.a===a);
      const forward=(ray?.dir ?? a.face).clone().setY(0).normalize();
      const side=new T.Vector3(forward.z,0,-forward.x);
      const halo=a.move?.variant==="runicSwordSalvo";
      const focus=actor.clone().addScaledVector(forward,ray ? Math.min(ray.length*.28,2.4) : .12);
      if (halo) focus.y+=1.03;
      let best=-Infinity;
      for(const height of [2.1,4.0,6.0]) for(const lateral of [-1,1]) {
        const eye=focus.clone().addScaledVector(side,lateral*(halo ? 3.4 : ray ? 6.8 : 3.0))
          .addScaledVector(forward,halo ? 7.25 : ray ? -4.8 : 5.3);
        eye.y+=height;
        const visibility=p=>{
          const delta=eye.clone().sub(p), length=delta.length();
          return view.clip(p,delta.normalize(),length)/length;
        };
        const score=Math.min(visibility(actor),visibility(focus))-.002*height;
        if(score>best) { best=score; camera.position.copy(eye); }
      }
      camera.lookAt(focus);
    }
    r.render = (scene, cam) => {
      if (scene !== view.scene || !cam.isPerspectiveCamera) return render(scene, cam);
      if (liveLens) { liveCamera=cam; return render(scene, cam); }
      const at = a.pos,
        wider = tile === 2;
      camera.position
        .copy(at)
        .add(new T.Vector3(wider ? -5.6 : -3.0, wider ? 2.0 : 1.48, wider ? 1.65 : 2.85));
      camera.lookAt(at.x, at.y + 1.04, at.z + (wider ? 1.7 : 0.03));
      if (kaidenDetails && tile===6) {
        camera.position.set(at.x+11,at.y+4.3,at.z-4);
        camera.lookAt(at.x,at.y+1,at.z-5);
      }
      if (tile===3 || tile===4) {
        // Frame the full staff and the common aim point of the six sightlines.
        const sights=tile===4;
        camera.position.set(at.x-(sights ? 3.7 : 3.4),at.y+(sights ? 2.65 : 2.25),at.z+(sights ? -6.2 : 4.9));
        camera.lookAt(at.x,at.y+(sights ? 1.18 : 1.50),at.z+(sights ? 2.45 : .70));
      }
      if (payloadFocus) {
        const p=payloadFocus.pos, size=payloadFocus.radius;
        camera.position.set(p.x-5.2*size,p.y+2*size,p.z+2.2*size);
        if (melodyDetails && payloadFocus.eye) camera.position.copy(p).add(payloadFocus.eye);
        if(yukinoDetails && payloadFocus.type==="bolt")
          camera.position.set(p.x-3.0*size,p.y+4.6*size,p.z+2.4*size);
        if(seraphinaDetails) {
          camera.position.set(p.x-3.4*size,p.y+5.1*size,p.z+2.0*size);
          if(payloadFocus.eye) camera.position.copy(p).add(payloadFocus.eye);
        }
        if(lilyDetails && payloadFocus.m.projectile_visual_style.includes("petal"))
          camera.position.set(p.x-2.7*size,p.y+2.4*size,p.z+4.8*size);
        if (eleanorDetails && payloadFocus.eye) camera.position.copy(p).add(payloadFocus.eye);
        if(chloeDetails) {
          camera.position.copy(p).addScaledVector(payloadFocus.dir ?? a.face,1.6*size)
            .add(new T.Vector3(-4.9*size,2.1*size,1.15*size));
          if(payloadFocus.eye) camera.position.copy(p).add(payloadFocus.eye);
        }
        if((rinDetails || suzuneDetails || yuraDetails) && payloadFocus.eye) {
          camera.position.copy(p).add(payloadFocus.eye);
          camera.lookAt(p);
        } else camera.lookAt(p.x,p.y,p.z-.36*size);
      } else if (pillarFocus) {
        camera.position.copy(pillarFocus).add(new T.Vector3(-22,9,15));
        camera.lookAt(pillarFocus.x,pillarFocus.y+5.4,pillarFocus.z);
      } else if (lilyDetails && tile===6) {
        camera.position.set(at.x-1.6,at.y+2.7,at.z+7.8);
        camera.lookAt(at.x,at.y+1.22,at.z);
      } else if (lilyDetails && tile===1 && form==="mecha_s_human") {
        camera.position.set(at.x-3.8,at.y+1.7,at.z+3.3);
        camera.lookAt(at.x,at.y+1.12,at.z+.94);
      } else if ((seraphinaDetails || (lilyDetails && form==="mecha_s_mecha" && tile===2)) && tile>=1) {
        frameSeraphina();
      } else if (longYanDetails && tile===6) {
        camera.position.copy(at).add(new T.Vector3(-9,5.4,4.2));
        camera.lookAt(at.x,at.y+.4,at.z-.7);
      } else if (tile===5) {
        camera.position.copy(at).add(new T.Vector3(-10,5.8,-5));
        camera.lookAt(at.x,at.y+1,at.z+4);
      }
      camera.updateMatrixWorld();
      return render(scene, camera);
    };
    // Profile the photographed action at a fixed combat tick. Identical pose
    // and camera on every sample keep the two backend measurements comparable.
    async function timeTile() {
      const timer=gl.getExtension(webgl2 ? "EXT_disjoint_timer_query_webgl2" : "EXT_disjoint_timer_query");
      if (!timer) return {timerAvailable:false};
      const target=timer.TIME_ELAPSED_EXT, queries=[];
      const available=q=>webgl2 ? gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)
        : timer.getQueryObjectEXT(q,timer.QUERY_RESULT_AVAILABLE_EXT);
      try {
        for (let i=0;i<36;i++) {
          await raf();
          const q=i<6 ? null : webgl2 ? gl.createQuery() : timer.createQueryEXT();
          if (q) {
            queries.push(q);
            if (webgl2) gl.beginQuery(target,q); else timer.beginQueryEXT(target,q);
          }
          try { view.draw(world,0,[0]); }
          finally { if(q) { if (webgl2) gl.endQuery(target); else timer.endQueryEXT(target); } }
        }
        gl.finish();
        for(let i=0;i<90 && !available(queries.at(-1));i++) await raf();
        if(gl.getParameter(timer.GPU_DISJOINT_EXT) || !queries.every(available)) throw Error("Incomplete tile GPU timing");
        const times=queries.map(q=>(webgl2 ? gl.getQueryParameter(q,gl.QUERY_RESULT)
          : timer.getQueryObjectEXT(q,timer.QUERY_RESULT_EXT))/1e6).sort((a,b)=>a-b);
        return {width:canvas.width,height:canvas.height,samples:times.length,timerAvailable:true,
          gpuP50:times[Math.ceil(times.length*.50)-1],gpuP95:times[Math.ceil(times.length*.95)-1]};
      } finally {
        for(const q of queries) { if (webgl2) gl.deleteQuery(q); else timer.deleteQueryEXT(q); }
      }
    }
    // Allow outstanding sprite textures to upload before reading the live framebuffer.
    for (let i = 0; i < 10; i++) {
      await raf();
      step();
    }
    await snapshot("Stance", null);
    if (kaidenDetails) {
      const {captureKaiden,kaidenMirrorPasses}=await import("/scripts/kaiden-showcase.js");
      await captureKaiden(world,step,async(label,angle)=>{
        tile=angle==="wide" ? 2 : angle==="trail" ? 6 : 1;
        liveLens=angle==="live";
        await snapshot(label,a.move?.move_id);
      });
      const legacyAuraMotes=checkAwakeningMotes();
      const kaidenResources=kaidenMirrorPasses(r,data);
      return {form,stage,tiles,kaidenResources,legacyAuraMotes,...health()};
    }
    if (eleanorDetails) {
      const {captureEleanor,eleanorMirrorPasses}=await import("/scripts/eleanor-showcase.js");
      await captureEleanor(view,world,step,async(label,{payload,live=false,wide=false})=>{
        payloadFocus=payload; liveLens=live; tile=wide ? 2 : 1;
        await snapshot(label,a.move?.move_id);
        return tiles.at(-1);
      });
      liveLens=true;
      const legacyAuraMotes=checkAwakeningMotes();
      const eleanorResources=eleanorMirrorPasses(view,data,world.stage);
      return {form,stage,tiles,eleanorResources,legacyAuraMotes,...health()};
    }
    if (melodyDetails) {
      const {captureMelody,melodyMirrorPasses}=await import("/scripts/melody-showcase.js");
      await captureMelody(view,world,step,async(label,{payload,live=false}={})=>{
        tile=1; payloadFocus=payload; liveLens=live;
        await snapshot(label,a.move?.move_id);
        return {tile:tiles.at(-1),lens:live ? liveCamera : camera};
      });
      liveLens=true;
      const legacyAuraMotes=checkAwakeningMotes();
      const melodyResources=melodyMirrorPasses(view,data,world.stage);
      return {form,stage,tiles,melodyResources,legacyAuraMotes,...health()};
    }
    if (suzuneDetails) {
      const {captureSuzune,suzuneMirrorPasses}=await import("/scripts/suzune-showcase.js");
      await captureSuzune(view,world,step,async(label,{payload,live=false})=>{
        payloadFocus=payload; liveLens=live; tile=1;
        await snapshot(label,a.move?.move_id);
        return {row:tiles.at(-1),lens:live ? liveCamera : camera};
      });
      liveLens=true;
      const legacyAuraMotes=checkAwakeningMotes();
      const suzuneResources=suzuneMirrorPasses(view,data,world.stage);
      return {form,stage,tiles,suzuneResources,legacyAuraMotes,...health()};
    }
    if (yuraDetails) {
      const {captureYura,yuraMirrorPasses}=await import("/scripts/yura-showcase.js");
      tiles[0].crystalBlades=view.models[0].moons.blades.length;
      await captureYura(view,world,step,async(label,{payload,live=false})=>{
        tile=1; payloadFocus=payload; liveLens=live;
        await snapshot(label,a.move?.move_id);
        const row=tiles.at(-1); row.lens=live ? "action" : "studio";
        return {row,lens:live ? liveCamera : camera};
      });
      liveLens=true;
      const legacyAuraMotes=checkAwakeningMotes();
      const yuraResources=yuraMirrorPasses(view,data,world.stage);
      return {form,stage,tiles,yuraResources,legacyAuraMotes,...health()};
    }
    if (rinDetails) {
      const {captureRin,rinMirrorPasses}=await import("/scripts/rin-showcase.js");
      await captureRin(view,world,step,async(label,options)=>{
        payloadFocus=options.payload; liveLens=!!options.live; tile=1;
        await snapshot(label,a.move?.move_id);
        return {row:tiles.at(-1),lens:liveLens ? liveCamera : camera};
      });
      liveLens=true;
      const legacyAuraMotes=checkAwakeningMotes();
      const rinResources=rinMirrorPasses(view,data,world.stage);
      return {form,stage,tiles,rinResources,legacyAuraMotes,...health()};
    }
    if (chloeDetails) {
      const {captureChloe,chloeMirrorPasses}=await import("/scripts/chloe-showcase.js");
      await captureChloe(view,world,step,async(label,{payload,live=false,wide=false}={})=>{
        payloadFocus=payload; liveLens=live; tile=wide ? 2 : 1;
        await snapshot(label,a.move?.move_id);
        return {tile:tiles.at(-1),lens:live ? liveCamera : camera};
      },modulesOnly);
      liveLens=true;
      const legacyAuraMotes=checkAwakeningMotes();
      const chloeResources=chloeMirrorPasses(view,data,world.stage);
      return {form,stage,tiles,chloeResources,legacyAuraMotes,...health()};
    }
    tile = 1;
    const poseSlot =
      {
        mecha_s_human: lilyDetails ? "melee" : "melee_2",
        rin: "charge_shot",
        suzune: "melee_3",
        chloe: "special_melee",
        mecha_s_mecha: "melee_3",
        polearm_z: "special_melee",
        yura: "melee_2",
      }[form] || "melee_2";
    const strike = a.kit[poseSlot];
    if (!a.begin(poseSlot)) throw Error("Pose unavailable " + form);
    for (let i = 0; i < strike.startup_ticks; i++) step();
    await snapshot(lilyDetails && !a.form ? "玫瑰鞭 · Strike" : "Strike", poseSlot);
    tile = 2;
    while (a.move || a.stop || a.land) {
      if (world.frame > 360) throw Error("Showcase recovery timed out");
      step();
    }
    // Retire the previous cast's effects on their simulation clock.
    for (let i = 0; i < 24; i++) step();
    a.pos.set(0, 0, 0);
    b.pos.set(0, 0, 14);
    a.face.set(0, 0, 1);
    const shotSlot =
      {
        caster_a: "special_shot",
        mecha_s_mecha: "special_shot",
        melody: "special_shot",
        eleanor: "main_shot",
        rin: "sub_shot",
        suzune: "charge_shot",
        polearm_z: "charge_shot",
        dual_k: "sub_shot",
        yura: "charge_shot",
        noel: "sub_shot",
        chloe: "main_shot",
        mecha_s_human: "special_shot",
      }[form] || "charge_shot";
    const shot = a.kit[shotSlot];
    if (!a.begin(shotSlot)) throw Error("Shot unavailable " + form);
    for (let i = 0; i < shot.startup_ticks + 120; i++) {
      step();
      if (world.weapons.some((s) => s.a === a && view.visual.has(s) && s.age >= 3)) break;
    }
    if (!world.weapons.some((s) => s.a === a && view.visual.has(s))) throw Error("Missing payload " + form);
    if (longYanDetails || seraphinaDetails || yukinoDetails || lilyDetails) payloadFocus=world.weapons.find(s=>s.a===a && s.type==="bolt");
    const lilyShot=a.form ? "交叉圣枪 · Twin Shoulder Cannon" : "蔷薇核爆 · Rose Rocket";
    await snapshot(lilyDetails ? lilyShot : seraphinaDetails ? "Winged Judgment" : yukinoDetails ? "Glacial coffin lance" : "Release", shotSlot);
    payloadFocus=null;
    let lilyResources;
    if(lilyDetails) {
      const {captureLily,lilyMirrorPasses}=await import("/scripts/lily-showcase.js");
      await captureLily(form,view,world,step,async(label,options)=>{
        liveLens=!!options.live;
        payloadFocus=options.payload;
        tile=options.wings ? 6 : options.wide ? 5 : 1;
        await snapshot(label,a.move?.move_id);
        return tiles.at(-1);
      });
      liveLens=true;
      lilyResources=lilyMirrorPasses(view,world,step);
    }
    let frostResources;
    if (yukinoDetails) {
      const until=(label,predicate)=>{
        for(let i=0;i<540 && !predicate();i++) step();
        if (!predicate()) throw Error("Yukino showcase timed out at "+label+" on tick "+world.frame);
      };
      const setRange=z=>{
        until("recovery",()=>!a.move && !a.stop && !a.land && !b.stun && !b.down && !b.wake &&
          !b.stop && !b.dv && !world.weapons.length);
        a.pos.set(0,0,0); b.pos.set(0,0,z); a.face.set(0,0,1);
        a.vel.set(0,0,0); b.vel.set(0,0,0);
      };
      const focus=(pos,radius,height=0)=>{payloadFocus={pos:pos.clone().add(new T.Vector3(0,height,0)),radius};};
      setRange(18);
      step({releaseShot:true});
      until("kunai",()=>world.weapons.some(s=>s.type==="bolt" && s.age>=5));
      payloadFocus=world.weapons.find(s=>s.type==="bolt");
      await snapshot("Ring-pommel kunai","main_shot");
      setRange(16);
      step({x:1,press:["sub_shot"]});
      while(a.frame<a.move.startup_ticks) step({x:1});
      until("roll",()=>a.frame===a.move.startup_ticks+5);
      focus(a.pos,.89,1);
      await snapshot("Snow Mist Step","sub_shot");
      const decoy=world.weapons.find(s=>s.type==="frostDecoy");
      until("armed decoy",()=>decoy.age>decoy.armTicks+6);
      focus(decoy.pos,.78,.94);
      await snapshot("Armed Frost Decoy","sub_shot");
      b.pos.copy(decoy.pos).add(new T.Vector3(0,0,1.8));
      until("mist",()=>world.events.some(e=>e.type==="frostDecoyBreak" && e.triggered));
      for(let i=0;i<6;i++) step();
      await snapshot("Freezing mist","sub_shot");
      setRange(18);
      step({x:-1,press:["special_shot"]});
      until("cross throw",()=>a.move?.variant==="twinKunai" && a.frame===a.move.startup_ticks-2);
      payloadFocus=null; tile=1;
      await snapshot("Twin throw","special_shot");
      until("two kunai",()=>world.weapons.filter(s=>s.type==="bolt").length===2);
      for(let i=0;i<3;i++) step();
      const pair=world.weapons.filter(s=>s.type==="bolt");
      focus(pair[0].pos.clone().lerp(pair[1].pos,.5),1.14);
      await snapshot("Converging kunai","special_shot");
      tiles.at(-1).timing=await timeTile();
      until("frozen hit",()=>world.events.some(e=>e.type==="hit" && e.shatter));
      for(let i=0;i<4;i++) step();
      focus(b.pos,.94,1);
      await snapshot("Frozen shatter","special_shot");
      setRange(12);
      step({x:-1,z:1,press:["special_melee"]});
      until("warp exit",()=>world.events.some(e=>e.type==="warp" && e.end));
      const entrance=world.events.find(e=>e.type==="warp").pos;
      for(let i=0;i<4;i++) step();
      focus(entrance,1.12,1);
      await snapshot("Shattering entry mirror","special_melee");
      focus(b.pos.clone().lerp(a.pos,.5),1.1,1);
      await snapshot("Iaido · arrival and triple cut","special_melee");
      const warp=world.f[0].move;
      if (!warp?.teleport_strike || !view.fx.some(f=>f.mesh.name==="IaidoTripleCut"))
        throw Error("Missing confirmed blink cut");
      async function contactTile(label) {
        liveLens=true;
        for(let i=0;i<5;i++) step();
        await snapshot(label,a.move.move_id);
        const cam=view.cameras[0].actionCam;
        if (cam.mode!=="clashCloseup" || !a.struckAt.has(b.slot)) throw Error("Missing contact shot in "+label);
        const subjects=[a,b].map(f=>f.pos.clone().add(new T.Vector3(0,1,0)).project(liveCamera).toArray());
        if (subjects.some(p=>p.some(n=>Math.abs(n)>1)))
          throw Error(label+" moved a fighter out of frame "+JSON.stringify(subjects));
        Object.assign(tiles.at(-1),{mode:cam.mode,rollDeg:cam.roll*180/Math.PI,subjects});
        liveLens=false;
      }
      await contactTile("Blink · confirmed contact");
      setRange(9);
      until("vault cooldown",()=>a.available("special_melee"));
      step({z:-1,press:["special_melee"]});
      until("fan launch",()=>world.events.some(e=>e.type==="fire" && e.move?.variant==="frostFanVault"));
      for(let i=0;i<2;i++) step();
      focus(a.pos.clone().addScaledVector(a.face,1.0),1.10,.85);
      await snapshot("Mirror vault · five kunai","special_melee");
      until("fan contact",()=>a.struckAt.has(b.slot));
      await contactTile("Kunai fan · confirmed contact");
      setRange(9);
      step({z:1,press:["sub_shot"]});
      until("skate wake",()=>a.move?.variant==="frostSlideCut" && a.frame===a.move.startup_ticks+8);
      focus(a.pos.clone().addScaledVector(a.face,-.55),1.25,.82);
      await snapshot("Slide cut · ice wake","sub_shot");
      until("rising cut",()=>a.struckAt.has(b.slot));
      await contactTile("Rising kunai · confirmed contact");
      setRange(4);
      step({x:1,press:["melee"]});
      until("blossom spin",()=>a.struckAt.has(b.slot));
      payloadFocus=null;
      await snapshot("Frost blossom · twin blades","melee");
      for(let i=0;i<180 && !world.events.some(e=>e.shatter && e.move.meleeBranch==="finish");i++) {
        step({held:{melee:true}});
        if (a.move?.diveHeight && a.frame===a.move.startup_ticks+8 && !a.stop) {
          focus(a.pos,1.22,.6);
          await snapshot("Crystal dive · apex","melee_3");
        }
      }
      if (!world.events.some(e=>e.shatter && e.move.meleeBranch==="finish")) throw Error("Missing frozen dive");
      await contactTile("Crystal dive · frozen target");
      setRange(4);
      step({x:-1,press:["melee"]});
      until("crossing blades",()=>a.move?.meleeBranch==="right" && a.frame===a.move.startup_ticks);
      focus(a.pos,.84,1.05);
      await snapshot("Crossing frost blades","melee");
      setRange(14);
      a.aw=a.def.awaken_max;
      step({press:["awaken"]}); step(); step({press:["awaken"]});
      until("burial volley",()=>world.events.some(e=>e.type==="fire" && e.move===a.ultimate));
      for(let i=0;i<3;i++) step();
      focus(a.pos.clone().addScaledVector(a.face,1.8),1.54,1.12);
      await snapshot("Burial volley","ultimate");
      until("burial lance",()=>world.events.some(e=>e.type==="fire" && e.move===a.ultimate.nextStage));
      for(let i=0;i<4;i++) step();
      await snapshot("Burial mirror release","ultimate");
      tiles.at(-1).timing=await timeTile();
      until("burial shatter",()=>world.events.some(e=>e.shatter && e.move===a.ultimate.nextStage));
      for(let i=0;i<5;i++) step();
      focus(b.pos,1.20,1);
      await snapshot("Burial prism impact","ultimate");
      setRange(18);
      step({press:["special_shot"]});
      until("glacial invocation",()=>a.move===a.kit.special_shot && a.frame===a.move.startup_ticks-1);
      focus(a.pos,.93,1.18);
      await snapshot("Glacial invocation","special_shot");

      const {yukinoMirrors}=await import("/scripts/yukino-mirrors.js");
      const mirror=new Match(data,["pyro_f","pyro_f"],world.stage);
      frostResources=yukinoMirrors(r,mirror.f);
    }
    let crimsonResources;
    if (seraphinaDetails) {
      const until=(label,predicate)=>{
        for(let i=0;i<360 && !predicate();i++) step();
        if (!predicate()) throw Error("Seraphina showcase timed out at "+label+" on tick "+world.frame+"; HP "+b.hp+", down "+b.dv+", range "+a.pos.distanceTo(b.pos));
      };
      const captureContact=async(label,slot)=>{
        liveLens=true;
        await snapshot(label,slot);
        liveLens=false;
        const cam=view.cameras[0].actionCam, rollDeg=cam.roll*180/Math.PI;
        if (!a.struckAt.has(b.slot) || cam.actorSlot!==a.slot || cam.mode!=="clashCloseup" || Math.abs(rollDeg)>3.5)
          throw Error("Missing self-confirmed Seraphina impact at "+label);
        Object.assign(tiles.at(-1),{cameraMode:cam.mode,attackerSlot:cam.actorSlot,rollDeg});
      };
      const setRange=z=>{
        until("recovery",()=>!a.move && !a.stop && !a.land && !b.stun && !b.down && !b.wake && !b.stop && !b.dv && !world.weapons.length);
        a.pos.set(0,0,0); b.pos.set(0,0,z); a.face.set(0,0,1);
        a.vel.set(0,0,0); b.vel.set(0,0,0);
      };
      setRange(20);
      step({releaseShot:true});
      until("votive",()=>world.weapons.some(s=>s.m===a.kit.main_shot && s.age>=6));
      payloadFocus=world.weapons.find(s=>s.m===a.kit.main_shot);
      await snapshot("Runic broadsword","main_shot");
      payloadFocus=null;
      setRange(14);
      step({press:["sub_shot"]});
      until("armed seal",()=>world.weapons.some(s=>s.type==="trap" && s.age>=s.m.trap_arm_ticks+1));
      const trap=world.weapons.find(s=>s.type==="trap");
      payloadFocus={pos:trap.pos,radius:1.8};
      await snapshot("Armed crimson sigil","sub_shot");
      b.pos.copy(trap.pos);
      until("detonation",()=>world.events.some(e=>e.type==="wave" && e.move?.places_trap));
      for(let i=0;i<6;i++) step();
      await snapshot("Tether detonation","sub_shot");
      payloadFocus=null;
      setRange(14);
      step({z:1,press:["sub_shot"]});
      until("shadow step",()=>a.move?.variant==="crimsonStep" && a.frame===8);
      tile=2;
      await snapshot("Crimson Shadow Step","sub_shot");
      until("step cancel",()=>a.frame===a.move.cancel_window_start);
      step({press:["special_melee"]});
      until("flank strike",()=>a.move===a.kit.special_melee && a.confirmedMelee());
      const flank=view.fx.find(f=>f.mesh.name==="CrimsonWingWarp");
      if (!flank || !view.fx.some(f=>f.mesh.name==="CrimsonLifesteal")) throw Error("Missing confirmed warp effects");
      for(let i=0;i<4;i++) step();
      payloadFocus={pos:flank.ends[0].root.position,radius:1,
        eye:new T.Vector3(1.0,1.10,5.6).applyQuaternion(flank.ends[0].root.quaternion)};
      await snapshot("Crimson warp · departure","special_melee");
      payloadFocus=null;
      await captureContact("Flanking strike · cross and siphon","special_melee");
      step({press:["special_shot"]});
      until("confirmed sweep",()=>world.weapons.some(s=>s.m===a.kit.special_shot && s.age>=6));
      tile=5;
      await snapshot("Scarlet sweep","special_shot");
      tiles.at(-1).timing=await timeTile();
      setRange(13);
      until("dive ready",()=>a.available("special_melee"));
      a.hp-=120;
      step({z:1,press:["special_melee"]});
      until("spread wings",()=>a.move?.variant==="crimsonDive" && a.frame===a.move.startup_ticks+4);
      await snapshot("Blood Moon · armored dive","special_melee");
      until("dive impact",()=>world.events.some(e=>e.type==="wave" && e.move.variant==="crimsonDive"));
      for(let i=0;i<9;i++) step();
      await captureContact("Blood Moon · confirmed rupture","special_melee");
      setRange(5);
      step({z:1,held:{melee:true}});
      for(let i=0;i<180 && a.move?.swordStroke!=="uppercut";i++) step({held:{melee:true}});
      until("rising cut",()=>a.move?.swordStroke==="uppercut" && a.frame===a.move.startup_ticks);
      await snapshot("Crimson Rising Wing","melee");
      for(let i=0;i<180 && !(a.move?.swordStroke==="guillotine" && a.struckAt.size);i++) step({held:{melee:true}});
      until("guillotine",()=>a.move?.swordStroke==="guillotine" && a.struckAt.size);
      for(let i=0;i<4;i++) step();
      await captureContact("Guillotine · confirmed execution","melee");
      setRange(5);
      step({x:-1,press:["melee"]});
      until("crescent sweep",()=>a.move?.swordStroke==="crescent" && a.frame===a.move.startup_ticks+3);
      await snapshot("Crimson crescent sweep","melee");
      setRange(19);
      // Advance the already-spent beam's shared magazine between takes.
      for(let i=0;i<=a.kit.special_shot.ammo_recover_ticks && !a.available("special_shot");i++) world.tick();
      step({x:1,press:["special_shot"]});
      until("halo fan",()=>world.weapons.filter(s=>s.type==="hoverSword").length===3);
      for(let i=0;i<4;i++) step();
      await snapshot("Cross Judgment · three swords","special_shot");
      until("staggered launch",()=>world.weapons.filter(s=>s.type==="bolt" && s.m.variant==="runicSwordSalvo").length===2);
      await snapshot("Cross Judgment · sequential launch","special_shot");
      setRange(12);
      a.hp-=200; a.aw=a.def.awaken_max;
      step({press:["awaken"]}); step();
      tile=3;
      await snapshot("Awakened wings","awaken");
      step({press:["awaken"]});
      until("Oath blade raised",()=>world.weapons.some(s=>s.m===a.ultimate && s.type==="horizon"));
      await snapshot("Oath blade · overhead guard","ultimate");
      until("Oath blade impact",()=>world.events.some(e=>e.type==="hit" && e.move===a.ultimate && e.healed>0));
      tile=5;
      await snapshot("Oath blade · descending cut","ultimate");
      tiles.at(-1).timing=await timeTile();

      const {retireSeraphinaMirrors}=await import("/scripts/seraphina-mirrors.js");
      const mirror=new Match(data,["knight_x","knight_x"],world.stage);
      crimsonResources=retireSeraphinaMirrors(r,mirror.f);
    }
    let dragonResources;
    if (longYanDetails) {
      const until = (label,predicate) => {
        for (let i=0;i<360 && !predicate();i++) step();
        if (!predicate()) throw Error("Long Yan showcase timed out waiting for "+label);
      };
      const resetDistance = z => {
        until("recovery",()=>!a.move && !a.stop && !b.down && !b.wake && !b.stun && !b.dead && !b.spawnGuard);
        a.pos.set(0,0,0); b.pos.set(0,0,z); a.face.set(0,0,1);
      };
      const boltTile = async (label,move) => {
        const released=s=>s.a===a && s.type==="bolt" && s.m===move && s.age>=6;
        until(label,()=>world.weapons.some(released));
        payloadFocus=world.weapons.find(released);
        await snapshot(label,move.move_id);
        payloadFocus=null;
      };
      resetDistance(20);
      step({releaseShot:true});
      await boltTile("Winged spear-bolt",a.kit.main_shot);
      resetDistance(24);
      step({press:["sub_shot"]});step();step({press:["sub_shot"]});
      await boltTile("Piercing needle",a.kit.sub_shot.followup);
      resetDistance(26);
      step({press:["special_shot"]});
      until("straight cannon",()=>world.weapons.some(s=>s.type==="beam" && s.age>=4));
      tile=5;
      await snapshot("Dragon cannon","special_shot");
      resetDistance(26);
      a.aw=a.def.awaken_max;
      step({press:["awaken"]});step();
      step({x:1,press:["special_shot"]});
      until("sweeping flame",()=>world.weapons.some(s=>s.m.variant==="dragonSweep" && s.age>=9));
      await snapshot("Sweeping Dragon Arc","special_shot");
      tiles.at(-1).timing=await timeTile();
      resetDistance(12);
      for (let i=0;i<60;i++) step({held:{main_shot:true}});
      step({z:-1});
      until("pressure",()=>world.events.some(e=>e.type==="wave" && e.move.variant==="pressure"));
      for (let i=0;i<5;i++) step();
      await snapshot("Dragon Pressure","charge_shot");
      resetDistance(16);
      step({press:["awaken"]});
      until("earth dragon impact",()=>world.events.some(e=>e.type==="wave" && e.move.impactFx==="dragonFinisher"));
      pillarFocus=world.events.find(e=>e.type==="wave").pos.clone();
      for(let i=0;i<11;i++) step();
      await snapshot("Earth Dragon Eruption","ultimate");
      tiles.at(-1).timing=await timeTile();
      pillarFocus=null;
      resetDistance(12);
      until("drill ready",()=>a.available("special_melee"));
      step({press:["special_melee"]});
      until("dragon drill",()=>a.move===a.kit.special_melee && a.frame>=a.move.startup_ticks+3);
      tile=2;
      await snapshot("Spiral Dragon Drill","special_melee");
      resetDistance(13);
      until("vault ready",()=>a.available("special_melee"));
      step({x:-1,press:["special_melee"]});
      until("vault apex",()=>a.move?.variant==="dragonVaultSlam" && a.frame===a.move.super_armor_start_tick-1);
      tile=6;
      await snapshot("Dragon Vault · apex","special_melee");
      until("ground rupture",()=>world.events.some(e=>e.type==="wave" && e.move.variant==="dragonVaultSlam"));
      for (let i=0;i<10;i++) step();
      await snapshot("Dragon Vault · rupture","special_melee");
      resetDistance(4);
      step({x:1,press:["melee"]});
      until("helicopter sweep",()=>a.move?.spearStroke==="wheel" && a.frame>=a.move.startup_ticks+6);
      tile=2;
      await snapshot("Coiling Dragon Sweep","melee");
      resetDistance(5);
      step({z:1,held:{melee:true}});
      for (let i=0;i<180 && a.move?.spearStroke!=="piston";i++) step({held:{melee:true}});
      until("piston thrust",()=>a.move?.spearStroke==="piston" && a.frame>=a.move.startup_ticks+3);
      await snapshot("Repeating Dragon Thrust","melee");
      for (let i=0;i<80 && a.move?.spearStroke!=="impale";i++) step({held:{melee:true}});
      until("impale",()=>a.move?.spearStroke==="impale" && a.struckAt.size);
      await snapshot("Cloud Piercer · contact","melee");
      resetDistance(5);
      step({x:-1,press:["melee"]});
      until("weaving pass",()=>a.move?.spearStroke==="weave" && a.frame>=a.move.startup_ticks+5);
      await snapshot("Weaving Spear Vault","melee");
      resetDistance(2);
      step({z:-1,press:["melee"]});
      until("counter plant",()=>a.move?.spearStroke==="plant" && a.frame>=4);
      await snapshot("Reverse Spear · plant","melee");
      const {retireDragonMirrors}=await import("/scripts/longyan-mirrors.js");
      dragonResources=retireDragonMirrors(r,a);
    }
    let crystalResources;
    if (seleneDetails) {
      const until = predicate => {
        for (let i=0;i<360 && !predicate();i++) step();
        if (!predicate()) throw Error("Selene showcase timed out at tick "+world.frame);
      };
      const ready = () => !a.move && !a.stop && !b.down && !b.wake && !b.spawnGuard;
      until(ready);
      for (let i=0;i<60;i++) step({held:{main_shot:true}});
      step({x:1});
      if (a.move?.variant!=="crystalLances") throw Error("Expected side CS");
      until(()=>a.frame===a.move.startup_ticks-2);
      tile=3;
      await snapshot("Lance invocation","charge_shot");
      until(()=>world.weapons.filter(s=>s.m.variant==="crystalLances" && s.type==="bolt").length===3);
      tile=2;
      await snapshot("Three lances","charge_shot");
      until(ready);
      step({z:-1,press:["sub_shot"]});
      if (a.move?.variant!=="frostOrbit") throw Error("Expected back sub");
      until(()=>a.frame===a.move.startup_ticks-1);
      tile=3;
      await snapshot("Ring invocation","sub_shot");
      until(()=>world.weapons.some(s=>s.m.funnel_orbit_guard && s.type==="bolt"));
      tile=2;
      await snapshot("Guard intercept","sub_shot");
      until(()=>ready() && !world.weapons.length);
      const {captureSeleneKit,seleneMirrors}=await import("/scripts/selene-showcase.js");
      await captureSeleneKit(world,step,async(label,framing,live=false)=>{
        tile=framing; liveLens=live;
        await snapshot(label,a.move?.move_id);
        const tileData=tiles.at(-1);
        Object.assign(tileData,{
          confirmed:a.struckAt.has(b.slot), mode:view.cameras[0]?.actionCam?.mode ?? "chase",
          sightLines:[...view.visual.values()].filter(o=>o.userData.sight?.visible).length,
          effects:view.fx.filter(f=>f.seleneBurst).map(f=>f.mesh.name),
        });
        if (live && (!tileData.confirmed || tileData.mode!=="clashCloseup" || !tileData.effects.includes("StaffImpact")))
          throw Error("Missing confirmed Selene impact in "+label);
        if (framing===4 && (tileData.sightLines!==4 || !tileData.effects.includes("PrismDeparture")))
          throw Error("Missing prism departure lattice");
        liveLens=false;
      });
      a.aw=a.def.awaken_max;
      step({press:["awaken"]});
      step();
      step({press:["awaken"]});
      until(()=>a.move?.prism_sight_count===6 && a.frame===a.move.startup_ticks-2);
      tile=4;
      await snapshot("Hex-prism sights","ultimate");
      until(()=>world.weapons.some(s=>s.type==="beam" && s.m.ultimateName && s.age>=3));
      await snapshot("Aurora release","ultimate");
      crystalResources=seleneMirrors(r,a);
    }
    // Include the six character-tinted motes in the GL health check after the release tile.
    const legacyAuraMotes=checkAwakeningMotes();
    const sharedShaders=(form==="caster_a") ? await checkSharedShaders() : undefined;
    return { form, stage, tiles, sharedShaders, crystalResources, dragonResources, crimsonResources, frostResources, lilyResources, legacyAuraMotes, ...health() };
  } finally {
    view.reset();
    r.dispose();
    r.forceContextLoss();
    canvas.remove();
  }
}

async function inspect(browser, url, params) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const errors = [],
    pageErrors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => pageErrors.push(e.message));
  try {
    await page.goto(url);
    const result = await page.evaluate(renderRun, params);
    await page.evaluate(() => new Promise(requestAnimationFrame));
    for (const t of result.tiles || [])
      t.pngSha256 = createHash("sha256")
        .update(Buffer.from(t.image.split(",")[1], "base64"))
        .digest("hex");
    Object.assign(result, { consoleErrors: errors.length, pageErrors: pageErrors.length });
    if (
      errors.length ||
      pageErrors.length ||
      result.shaderErrors ||
      result.webglErrors ||
      result.failedPrograms
    )
      throw Error(
        JSON.stringify({
          params,
          errors,
          pageErrors,
          gl: result.webglErrorCodes,
          failedPrograms: result.failedPrograms,
        }),
      );
    return result;
  } catch (e) {
    throw Error([e.message, ...errors, ...pageErrors].join("\n"));
  } finally {
    await page.close();
  }
}

async function makeSheet(browser, rows, columns = 3) {
  const page = await browser.newPage();
  try {
    const encoded = await page.evaluate(async ({rows, columns}) => {
      const width = 512,
        height = 320,
        band = 36,
        gap = 6,
        sheet = document.createElement("canvas");
      sheet.width = width * columns + gap * (columns+1);
      sheet.height = gap + rows.reduce((n,row)=>n+Math.ceil(row.tiles.length/columns),0) * (height + band + gap);
      const ctx = sheet.getContext("2d");
      ctx.fillStyle = "#151e29";
      ctx.fillRect(0, 0, sheet.width, sheet.height);
      let firstRow=0;
      for (const { form, tiles } of rows) {
        for (const [col, t] of tiles.entries()) {
          const img = new Image();
          img.src = t.image;
          await img.decode();
          const x = gap + col%columns * (width + gap),
            y = gap + (firstRow+Math.floor(col/columns)) * (height + band + gap);
          ctx.drawImage(img, x, y);
          ctx.fillStyle = "#edf2f7";
          ctx.font = "bold 16px system-ui";
          ctx.fillText(form, x + 10, y + height + 23);
          ctx.textAlign = "right";
          ctx.font = "15px system-ui";
          ctx.fillStyle = "#b8dce2";
          ctx.fillText(t.lens ? t.label : [t.label, t.move].filter(Boolean).join("  /  "), x + width - 9, y + height + 23);
          ctx.textAlign = "left";
        }
        firstRow+=Math.ceil(tiles.length/columns);
      }
      return { url: sheet.toDataURL("image/webp", 0.93), width: sheet.width, height: sheet.height };
    }, {rows,columns});
    if (!encoded.url.startsWith("data:image/webp;")) throw Error("WebP encoding failed");
    return { ...encoded, url: Buffer.from(encoded.url.split(",")[1], "base64") };
  } finally {
    await page.close();
  }
}

async function main() {
  const { values: o } = parseArgs({
    options: {
      out: { type: "string" },
      sheet: { type: "string" },
      "camera-sheet": { type: "string" },
      fighter: { type: "string" },
      lily: { type: "boolean" },
      mode: { type: "string", default: "both" },
      "check-webgl1": { type: "boolean" },
      "effects-only": { type: "boolean" },
      "modules-only": { type: "boolean" },
    },
  });
  if (!["both", "showcase", "benchmark", "mirrors"].includes(o.mode))
    throw Error("Expected --mode both, showcase, benchmark or mirrors");
  if (o.mode==="mirrors" && o.fighter!=="polearm_z")
    throw Error("The isolated mirror probe requires --fighter polearm_z");
  const cameraSheet = o["camera-sheet"];
  const kaidenDetails=o.fighter==="dual_k";
  const effectsOnly=o["effects-only"];
  if(effectsOnly && (!kaidenDetails || o.mode!=="showcase")) throw Error("Expected a dual_k showcase for the effects probe");
  if(o.lily) o.fighter="mecha_s";
  const lilyDetails=o.fighter==="mecha_s";
  const chloeDetails=o.fighter==="chloe";
  const modulesOnly=!!o["modules-only"];
  if(modulesOnly && (!chloeDetails || o.mode!=="showcase"))throw Error("Expected a Chloe showcase to check the detachable modules");
  const eleanorDetails=o.fighter==="eleanor";
  const melodyDetails=o.fighter==="melody";
  const suzuneDetails=o.fighter==="suzune";
  const rinDetails=o.fighter==="rin";
  const yuraDetails=o.fighter==="yura";
  const cameraForms = ["dual_k","caster_a","polearm_z","knight_x","pyro_f","yura"];
  const selected = (cameraSheet ? cameraForms : forms).filter(
    (f) => !o.fighter || f === o.fighter || (o.fighter === "mecha_s" && f.startsWith("mecha_s_")),
  );
  if (!selected.length) throw Error("Unknown fighter " + o.fighter);
  const stem = "media/character-rsi-" + (o.fighter || "baseline");
  const out = o.out || (cameraSheet ? "media/character-rsi-w7b-gpu.json" : stem + "-gpu.json");
  const defaultSheet = "media/character-rsi-baseline-sheet.webp";
  const sheet = cameraSheet || (
    o.fighter && path.resolve(o.sheet || defaultSheet) === path.resolve(defaultSheet)
      ? path.join(path.dirname(defaultSheet), "character-rsi-" + o.fighter + "-sheet.webp")
      : o.sheet || stem + "-sheet.webp");
  await withBrowser(async(browser,url)=>{
    const report = {
      chrome: browser.version(),
      timingUnits: "ms",
      drawCounts: "median per measured frame across all seats and passes",
      benchmarks: {},
      showcases: [],
    };
    if (o.mode === "both" || o.mode === "benchmark")
      for (const scenario of ["beams", "crossfire", "four"]) {
        console.log("Benchmark", scenario);
        report.benchmarks[scenario] = await inspect(browser, url, { scenario });
      }
    if (o.mode === "mirrors") {
      for (const legacy of [false,true])
        report[legacy ? "webgl1" : "webgl2"]=await inspect(browser,url,{scenario:"longyanMirrors",legacy});
    }
    if (o.mode !== "benchmark" && o.mode !== "mirrors") {
      for (const form of selected) {
        console.log("Showcase", form);
        report.showcases.push(
          await inspect(browser, url, {
            form, cameraSheet, kaidenDetails, effectsOnly, lilyDetails, chloeDetails, modulesOnly, eleanorDetails, melodyDetails, rinDetails, suzuneDetails, yuraDetails,
            seleneDetails:o.fighter==="caster_a",
            yukinoDetails:o.fighter==="pyro_f",
            longYanDetails:o.fighter==="polearm_z", seraphinaDetails:o.fighter==="knight_x",
            stage: !cameraSheet && !kaidenDetails && !lilyDetails && !chloeDetails && !eleanorDetails && !melodyDetails && !rinDetails && !suzuneDetails && !yuraDetails && forms.indexOf(form) % 2 ? "polar_dock" : "cloud_harvest",
          }),
        );
      }
    }
    if (o.mode !== "mirrors" && (o["check-webgl1"] || o.mode !== "benchmark")) {
      report.webgl1Showcases=[];
      for (const form of (o["check-webgl1"] ? selected : selected.slice(0,1))) {
        console.log("WebGL1 smoke",form);
        const smoke=await inspect(browser,url,{form,cameraSheet,kaidenDetails,effectsOnly,lilyDetails,chloeDetails,modulesOnly,eleanorDetails,melodyDetails,rinDetails,suzuneDetails,yuraDetails,stage:"cloud_harvest",legacy:true,seleneDetails:o.fighter==="caster_a",
          longYanDetails:o.fighter==="polearm_z", seraphinaDetails:o.fighter==="knight_x", yukinoDetails:o.fighter==="pyro_f"});
        for (const t of smoke.tiles) delete t.image;
        report.webgl1Showcases.push(smoke);
      }
      report.webgl1=report.webgl1Showcases[0];
    }
    if (report.showcases.length) {
      const encoded = await makeSheet(browser, report.showcases, cameraSheet ? 2 : 3);
      fs.mkdirSync(path.dirname(sheet), { recursive: true });
      fs.writeFileSync(sheet, encoded.url);
      report.sheet = { path: sheet, width: encoded.width, height: encoded.height, tileSize: [512, 320] };
      for (const row of report.showcases) for (const tile of row.tiles) delete tile.image;
    }
    if ((cameraSheet || lilyDetails || chloeDetails) && report.benchmarks.four) {
      const {gpuP50, gpuP95, triangles} = report.benchmarks.four;
      report.fourSeatBudget = {
        p50LimitMs:6.5, limitMs:8.5, maxTriangles:1420000,
        passed:Number.isFinite(gpuP50) && gpuP50 <= 6.5 && Number.isFinite(gpuP95) && gpuP95 <= 8.5 && triangles <= 1420000,
      };
      if (!report.fourSeatBudget.passed) process.exitCode = 1;
    }
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
    console.table(
      Object.values(report.benchmarks).map(
        ({ scenario, gpuP50, gpuP95, cpuP50, cpuP95, drawCalls, triangles, webglErrors }) => ({
          scenario,
          gpuP50,
          gpuP95,
          cpuP50,
          cpuP95,
          drawCalls,
          triangles,
          webglErrors,
        }),
      ),
    );
  });
}

async function withBrowser(run) {
  const server = serverForRepo();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  let driver;
  try {
    const url = "http://127.0.0.1:" + server.address().port + "/";
    const chromium = playwright().chromium;
    const useSystemChrome = !process.env.PLAYWRIGHT_BROWSERS_PATH && fs.existsSync(chrome);
    driver = await chromium.launchServer({
      executablePath: useSystemChrome ? chrome : chromium.executablePath(),
      headless: true,
      args: [
        ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
        "--enable-webgl",
        "--enable-webgl-developer-extensions",
        "--disable-background-timer-throttling",
      ],
    });
    const proc = driver.process();
    proc.once("exit", () => proc.stderr?.destroy());
    const browser = await playwright().chromium.connect(driver.wsEndpoint());
    return await run(browser,url);
  } finally {
    try {
      await driver?.close();
    } finally {
      server.closeAllConnections();
      server.close();
    }
  }
}
module.exports.withBrowser=withBrowser;
module.exports.checkSeraphinaMirrors=()=>withBrowser(async(browser,url)=>{
  const runs=[];
  for (const legacy of [false,true]) runs.push(await inspect(browser,url,{legacy,mirrorOnly:"knight_x"}));
  return runs;
});
module.exports.checkSeleneMirrors=()=>withBrowser(async(browser,url)=>{
  const runs=[];
  for (const legacy of [false,true]) runs.push(await inspect(browser,url,{legacy,mirrorOnly:true}));
  return runs;
});
module.exports.checkSuzuneMirrors=()=>withBrowser(async(browser,url)=>{
  const runs=[];
  for(const legacy of [false,true]) runs.push(await inspect(browser,url,{
    form:"suzune",stage:"cloud_harvest",suzuneDetails:true,mirrorOnly:"suzune",legacy}));
  return runs;
});
module.exports.checkYukinoMirrors=()=>withBrowser(async(browser,url)=>{
  const runs=[];
  for (const legacy of [false,true]) runs.push(await inspect(browser,url,{legacy,mirrorOnly:"yukino"}));
  return runs;
});
module.exports.checkMelodyMirrors=()=>withBrowser(async(browser,url)=>{
  const runs=[];
  for (const legacy of [false,true]) runs.push(await inspect(browser,url,{legacy,mirrorOnly:"melody"}));
  return runs;
});
if (require.main===module) main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
