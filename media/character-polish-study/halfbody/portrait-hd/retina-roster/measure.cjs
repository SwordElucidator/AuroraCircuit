// From the repository root: node <this file> <offline HTML> <output dir> rin high [four]
const fs = require("node:fs/promises");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require(path.join(process.cwd(), "node_modules/playwright"));
const openGameHome = require(path.join(process.cwd(), "scripts/ui/open-game-home.cjs"));
const expose = require("../../tools/release-bindings.cjs");

async function replay({fighter, tier, four}) {
  let seed = 37119;
  Math.random = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296);
  document.getElementById("menu").hidden = true;
  document.body.dataset.screen = "fight";
  document.getElementById("battle").hidden = false;
  const {View, Match, data} = window.halfRenderAPI();
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:fixed;inset:0;width:1507px;height:804px;z-index:2147483647;display:block";
  document.body.append(canvas);
  const view = new View(canvas);
  view.setQuality(tier === "high" ? 1.3 : 1);
  const gl = view.renderer.getContext();
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  if (!timer) throw Error("Hardware GPU timer unavailable");
  const actor = fighter === "mecha_s_human" ? "mecha_s" : fighter;
  const ids = four ? [actor,actor === "rin" ? "yura" : "rin","dual_k","melody"] :
    [actor,actor === "dual_k" ? "rin" : "dual_k"];
  const seats = four ? [0,1,2,3] : [0];
  await view.load(data,ids,"dune_array");
  const raf = () => new Promise(requestAnimationFrame);
  const runs = [];
  for (let pass=0; pass<9; pass++) {
    const world = new Match(data,ids,data.stages.dune_array,view);
    if (!pass && view.canShowRetinaPortrait(seats)) view.draw(world,0,seats,0,[]);
    view.sortieAt = world.frame;
    const queries = [];
    for (let frame=0; frame<65; frame++) {
      await raf();
      view.captureMotion(world);
      if (frame === 45) for (const pilot of world.f) pilot.aw = pilot.def.awaken_max;
      world.tick(ids.map((_,seat) => frame === 45 && (four || seat === 0) ? {press:["awaken"]} : {}));
      view.events(world.events);
      // On alternate frames the engine owns its GPU timer. Rotate the sampled
      // parity on each replay so all poses contribute to the independent query.
      const q = (frame+pass)%2 === 0 ? gl.createQuery() : null;
      if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT,q);
      view.draw(world,1/60,seats);
      if (q) {
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        const crop = view.closeFrameShown ? view.portraitCrop : view.battleCrop;
        const edges = crop?.match(/[.\d]+/g);
        const pixels = edges && view.canCropBattleCanvas && view.closePixelRatio>view.battlePixelRatio ?
          [Math.round(canvas.width*(1-Number(edges[1])/100)),Math.round(canvas.height*(1-Number(edges[0])/100))] : [canvas.width,canvas.height];
        queries.push({q,pixels,phase:view.beats.get(0)?.kind ?? "battle"});
      }
    }
    while (!gl.getQueryParameter(queries.at(-1).q,gl.QUERY_RESULT_AVAILABLE)) await raf();
    if (gl.getParameter(timer.GPU_DISJOINT_EXT)) throw Error("Disjoint hardware timestamps");
    runs.push(queries.map(({q,...row}) => {
      const ms = gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;
      gl.deleteQuery(q);
      return {...row,ms};
    }));
  }
  if (gl.getError() !== gl.NO_ERROR) throw Error("WebGL error during replay");
  return {runs,gpu:gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL)};
}

(async () => {
  const [file,dir,fighter,tier,mode] = process.argv.slice(2);
  if (!dir || !fighter || !["high","standard"].includes(tier)) throw Error("Expected HTML, output directory, fighter, tier, optionally four");
  const browser = await chromium.launch({channel:"chrome",args:["--use-angle=metal","--enable-webgl-developer-extensions","--mute-audio","--disable-background-timer-throttling"]});
  try {
    const context = await browser.newContext({offline:true,viewport:{width:1507,height:804},deviceScaleFactor:2});
    const page = await context.newPage(), errors = [];
    page.on("pageerror",e => errors.push(e.message));
    page.on("console",m => {if (m.type() === "error") errors.push(m.text());});
    await openGameHome(page,pathToFileURL(path.resolve(file)).href,{waitUntil:"domcontentloaded",timeout:180000});
    await expose(page);
    const result = await page.evaluate(replay,{fighter,tier,four:mode === "four"});
    if (errors.length) throw Error(errors.join("\n"));
    await fs.mkdir(dir,{recursive:true});
    await fs.writeFile(path.join(dir,`${fighter}-${tier}-${mode ?? "single"}.json`),JSON.stringify(result));
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
