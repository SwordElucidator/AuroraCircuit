// Run against the source HTTP server. Both revisions use the same allocation
// meter and original art. A single renderer survives all twelve matches.
const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const {chromium} = require("playwright");
const [url, output, baseline, legacySlots] = process.argv.slice(2);
const pageHtml = '<link rel="icon" href="data:,"><style>*{margin:0}canvas{width:100vw;height:100vh}</style><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><canvas></canvas>';

async function measure(before) {
  const [{View},{prepare,Match},{watchRenderStorage}] = await Promise.all([
    import("/web/view.js"),import("/web/combat.js"),import("/scripts/render-memory.js")
  ]);
  const view = new View(document.querySelector("canvas"));
  const gl = view.renderer.getContext(), snapshot = watchRenderStorage(gl);
  const data = prepare(await (await fetch("/assets/game-data.json")).json());
  const order = ["eleanor","chloe","polearm_z","mecha_s","pyro_f","yura",...before ? [] : ["noel","sylvie"]];
  function record(tag) {
    const {imageDecodes,...counts} = snapshot(view.scene,false);
    const failedLinks=view.renderer.info.programs.filter(p=>!gl.getProgramParameter(p.program,gl.LINK_STATUS)).length;
    return {tag,...counts,failedLinks,lost:gl.isContextLost(),backend:gl.getParameter(gl.VERSION),slots:gl.getParameter(gl.MAX_VERTEX_ATTRIBS),gl:gl.getError(),cache:[...view.cache.keys()]};
  }
  async function draw(id,progress,mirror=false) {
    const roster = [id,mirror ? id : "rin"];
    await view.load(data,roster,"polar_dock",progress);
    const world = new Match(data,roster,data.stages.polar_dock,view);
    view.sortieAt = 0;
    for (let i=0;i<4;i++) { view.draw(world,1/60); world.tick(); }
    world.frame = 92;
    view.draw(world,1/60);
    if (id==="mecha_s") { world.f[0].transform(true); view.draw(world,1/60); }
    if(id==="sylvie"){
      for(const a of world.f)if(a.def.character_id===id)a.begin("special_melee");
      for(let i=0;i<16;i++){world.tick();view.events(world.events);view.draw(world,1/60,mirror?[0,1]:[0]);}
      if(!world.f.filter(a=>a.def.character_id===id).every(a=>a.phantomTicks>0))throw Error("Missing Phantom Light");
    }
    if(id==="noel"){
      for(const a of world.f)if(a.def.character_id==="noel")a.begin("special_melee");
      for(let i=0;i<8;i++){world.tick();view.events(world.events);view.draw(world,1/60,mirror?[0,1]:[0]);}
      for(const pilot of world.f.filter(a=>a.def.character_id==="noel")){
        const art=view.models[pilot.slot].rushArt;
        if(!art?.group.visible || art.clones.length!==4)throw Error("Missing Noel rush formation");
      }
    }
    gl.finish();
  }
  const rows = [], tiers = [];
  for (const id of order.concat(order)) {
    await draw(id,undefined,id==="noel" || id==="sylvie");
    rows.push(record(id));
    view.reset();
    await Promise.resolve();
    gl.finish();
    rows.push(record("reset"));
  }
  if (!before) for (const level of [.75,1,1.3]) {
    view.setQuality(level);
    await draw("chloe");
    tiers.push({level,shadow:view.sun.shadow.mapSize.x,sky:view.scene.userData.districtSky.panorama.value.image.width,
      atlas:view.models[0].faceMeshes[0].material.map.image.width,buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],
      ...record("tier")});
  }
  // Exercise the direct rematch path, which keeps the opponent alive in cache.
  const direct = [];
  if (!before) {
    view.reset();
    await Promise.resolve();
    for (const id of [...order,...order,order.at(-1)]) {
      const requested = [];
      const progress = {models:files=>requested.push(...files),stageReady(){},transfer(){},warmup(){},publish(){}};
      const opponent = view.cache.get("assets/fighters/rin.glb");
      await draw(id,progress);
      direct.push({...record(id),requested,reusedOpponent:opponent===view.cache.get("assets/fighters/rin.glb")});
    }
    view.reset();
    await Promise.resolve();
    direct.push(record("reset"));
  }
  snapshot(view.scene);
  view.dispose();
  return {rows,tiers,direct};
}

async function main() {
  fs.mkdirSync(output,{recursive:true});
  const browser = await chromium.launch({channel:"chrome",args:["--use-angle=metal"]});
  try {
    for (const before of baseline && baseline!=="-" ? [true,false] : [false]) {
      const page = await browser.newPage({viewport:{width:1920,height:1080}});
      try {
        const errors = [], source = new Map();
        page.on("pageerror",e=>errors.push(e.message));
        page.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
        await page.route(url,r=>r.fulfill({contentType:"text/html",body:pageHtml}));
        if (before) await page.route("**/web/*.js",r=>{
          const key = new URL(r.request().url()).pathname.slice(1);
          if (!source.has(key)) source.set(key,execFileSync("tar",["-xOzf",baseline,key]));
          return r.fulfill({contentType:"application/javascript",body:source.get(key)});
        });
        if (legacySlots) await page.addInitScript(slots=>{
          const get=HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext=function(k,...opts) {
            if (k==="webgl2") return null;
            const gl=get.call(this,k,...opts);
            if (k==="webgl" && gl && slots===8 && !gl.cappedForTest) {
              const parameter=gl.getParameter.bind(gl);
              gl.getParameter=k=>k===gl.MAX_VERTEX_ATTRIBS?8:parameter(k);
              gl.cappedForTest=true;
            }
            return gl;
          };
        },Number(legacySlots));
        await page.goto(url);
        const result = await page.evaluate(measure,before);
        const file = path.join(output,"memory-"+(before?"before":"after")+".json");
        fs.writeFileSync(file,JSON.stringify({...result,errors},null,2));
        assert.deepEqual(errors,[]);
        assert.ok([...result.rows,...result.direct,...result.tiers].every(r=>r.gl===0 && !r.lost && r.failedLinks===0));
        if (!before) {
          const reset = result.rows.filter(r=>r.tag==="reset");
          assert.equal(reset.length,16);
          assert.ok([...reset,result.direct.at(-1)].every(r=>r.textures===2 && r.buffers===4 && r.textureStorageBytes===73728 && r.bufferStorageBytes===140 && r.gl===0));
          assert.ok(reset.every(r=>!r.cache.length && r.textures===reset[0].textures && r.buffers===reset[0].buffers &&
            r.textureStorageBytes===reset[0].textureStorageBytes && r.bufferStorageBytes===reset[0].bufferStorageBytes));
          assert.ok(result.direct.slice(1,-1).every(r=>r.reusedOpponent && r.gl===0));
          assert.deepEqual(result.direct.at(-2).requested,[]);
          for (let i=0;i<reset.length/2;i++) {
            const a=result.direct[i], b=result.direct[i+reset.length/2];
            assert.deepEqual([a.textures,a.buffers,a.textureStorageBytes,a.bufferStorageBytes],
              [b.textures,b.buffers,b.textureStorageBytes,b.bufferStorageBytes]);
          }
          assert.deepEqual(result.tiers.map(t=>t.atlas),[4096,4096,4096]);
        }
        console.log(file);
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
}
main().catch(e=>{console.error(e);process.exitCode=1});
