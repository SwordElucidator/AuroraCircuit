import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {chromium} from "playwright";
import openGameHome from "./ui/open-game-home.cjs";
import {traceShotPrograms} from "./ui/shot-gl-audit.mjs";
const url=process.env.COMBAT_URL||"http://127.0.0.1:4174/";
const out=process.env.SHOT_OUTPUT||"media/gameplay/shot-calibration";
const archive=process.env.SHOT_ARCHIVE;
const historical=!!archive || process.env.SHOT_HISTORICAL==="1";
const guarded=process.env.SHOT_GUARD==="1";
const scoped=process.env.SHOT_SCOPED==="1";
const fixture=process.env.SHOT_SHADER_SOURCES||"media/gameplay/shot-calibration/historical-shader-inputs.json";
const history=historical && JSON.parse(await fs.readFile(fixture,"utf8"));
const rounds=Number(process.env.SHOT_ROUNDS||6);
const browser=await chromium.launch({channel:"chrome",args:["--use-angle=metal","--enable-gpu","--mute-audio"]});
await fs.mkdir(out,{recursive:true});
try{
 for(const webgl1 of historical?[false]:[false,true]){
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const messages=[];
  page.on("console",m=>{if(/shader link failed|shader error|redefinition|invalid_operation/i.test(m.text()) && messages.length<4)messages.push(m.text().slice(0,2000));});
  await page.addInitScript(traceShotPrograms,{webgl1});
  await page.route("**/api/game-analytics*",r=>r.fulfill({status:204}));
  await page.route("**/web/*.js*",async r=>{
    const key=new URL(r.request().url()).pathname.slice(1),main=key==="web/main.js";
    if(!historical && !main)return r.continue();
    let source;
    if(historical && !(guarded && key==="web/combat-warmup.js") && !(scoped && key==="web/fighter-ink.js"))source=history[key]??(archive ? await fs.readFile(path.join(archive,key),"utf8") : await (await r.fetch()).text());
    else source=await (await r.fetch()).text();
    if(main) source=source.replace(/requestAnimationFrame\(loop\);\s*$/,`
      window.chantTrial=async()=>{
        solo=true;ids=["ak_amiya","melody"];stage="tidal_lock";shotGPU.phase="briefing";await launch();
        if(screen!=="fight")return {screen,reason:document.body.innerText.slice(-800)};
        const [a,b]=world.f;a.pos.set(-8,0,-39);b.pos.set(17,0,-39);a.face.set(1,0,0);b.face.set(-1,0,0);
        let hits=0,wasChant=false;
        for(let i=0;i<240;i++){
          shotGPU.phase=i<110?"sortie":i<156?"chant":i<185?"shot":"retire";
          const p=i===110?{press:["sub_shot"]}:i===158?{press:["main_shot"],releaseShot:true}:{};
          stepWorld([p,{}]);acc=1/60;render(1/60);
          view.renderer.getContext().getError();
          if(a.arts?.chantUntil>a.time)wasChant=true;
          hits+=world.events.filter(e=>e.type==="hit" && e.a===b).length;
        }
        return {screen,wasChant,hits,programs:view.renderer.info.programs.length};
      };`);
    await r.fulfill({contentType:"application/javascript",body:source});
  });
  try{
    await openGameHome(page,url);
    const trials=[];
    for(let n=0;n<(historical?1:rounds);n++)trials.push(await page.evaluate(()=>chantTrial()));
    const gpu=await page.evaluate(()=>shotGPU);
    const file=historical?(scoped?"historical-scoped":guarded?"historical-guard":"historical-replay"):(webgl1?"chant-webgl1":"chant-webgl2");
    await fs.writeFile(path.join(out,file+".json"),JSON.stringify({trials,gpu,messages},null,2)+"\n");
    if(scoped)assert.ok(!gpu.errors.length && !gpu.failedUses.length && trials[0].screen==="fight" && trials[0].hits);
    else if(historical && !guarded)assert.ok(gpu.failedUses.some(r=>r.code===1282 && r.shaders.some(s=>s.log.includes("redefinition"))));
    else if(historical)assert.ok(!gpu.failedUses.length && trials[0].screen!=="fight" && /shader link failed/i.test(trials[0].reason+messages.join("")));
    else{
      assert.ok(trials.every(t=>t.screen==="fight" && t.wasChant && t.hits));
      assert.equal(gpu.errors.length+gpu.failedUses.length+messages.length,0);
      assert.ok(gpu.contexts.some(s=>s.includes(webgl1?"WebGL 1":"WebGL 2")));
    }
    console.log(file,trials.length,gpu.links,gpu.errors.length,gpu.failedUses.length);
  }finally{await page.close();}
 }
}finally{await browser.close();}
