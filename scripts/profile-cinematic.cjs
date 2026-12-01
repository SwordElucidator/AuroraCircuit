// Capture the live DOM, simulation, and final canvas in the same RAF budget.
// The test supplies the resource meter and decisive hit, then uses the ordinary
// activation, finisher, KO and results entry points. No game clock acceleration.
const openGameHome = require("./ui/open-game-home.cjs");
const {chromium}=require("playwright");
const fs=require("node:fs");
const path=require("node:path");
const [url,output]=process.argv.slice(2);
async function main(){
  const ctx=await chromium.launchPersistentContext("",{channel:"chrome",viewport:{width:1920,height:1080},
    args:["--use-angle=metal","--mute-audio","--enable-webgl-developer-extensions","--disable-background-timer-throttling"]});
  const errors=[];
  try{
    const p=await ctx.newPage();
    p.on("pageerror",e=>errors.push(e.message));p.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
    await p.goto("chrome://settings/performance");
    await p.evaluate(()=>new Promise(resolve=>chrome.settingsPrivate.setPref("performance_tuning.battery_saver_mode.state",0,"",resolve)));
    await p.route("**/web/main.js",async r=>{
      const response=await r.fetch(),source=await response.text();
      await r.fulfill({response,body:source.replace("function loop(now) {","function loop(now) { if(window.lensTest) return;")+ `
window.profileTake=async function(victoryOnly){
  window.lensTest=true;
  const renderer=view.renderer,gl=renderer.getContext(),timer=gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const raf=()=>new Promise(requestAnimationFrame);
  const prepareTake=()=>{
    world=new Match(data,ids,data.stages[stage],view);view.motion=[];view.cameras=[];view.sortieAt=0;
    finishShot=finishResult=null;victoryScene=null;
    setupHud();resume();render(0);playSortie();
    if(victoryOnly){world.result=0;results()}
  };
  const advanceTake=(i)=>{
    if(screen==="end"){drawVictory(1/60);return}
    if(screen==="finish"){drawFinish(1/60);return}
    const [a,b]=world.f,input={};
    if(i===84){a.aw=a.def.awaken_max;input.press=["awaken"]}
    if(i===136)input.press=["awaken"];
    if(i===177){b.hp=1;b.cost=b.def.cost;b.down=b.guard=b.escapeGuard=b.wake=0;world.hit(a,b,a.kit.melee,"contact")}
    stepWorld([input,{}]);if(screen==="fight")render(1/60);
  };
  prepareTake();
  for(let i=0;i<(victoryOnly?50:360);i++){await raf();advanceTake(i)}
  prepareTake();await raf();
  const intervals=[],gpu=[],queries=[],beats=[];
  let last=await raf();
  for(let i=0;i<360;i++){
    const q=gl.createQuery();queries.push(q);gl.beginQuery(timer.TIME_ELAPSED_EXT,q);
    advanceTake(i);gl.endQuery(timer.TIME_ELAPSED_EXT);
    if([16,90,107,139,161,180,320].includes(i)) beats.push({sample:i,screen,frame:world.frame,burstRemaining:world.burstCutIn?.remaining??0,ultimate:!!world.f[0].move && world.f[0].move===world.f[0].ultimate,moveFrame:world.f[0].frame});
    const now=await raf();intervals.push(now-last);last=now;
  }
  gl.finish();while(!gl.getQueryParameter(queries.at(-1),gl.QUERY_RESULT_AVAILABLE))await raf();
  if(gl.getParameter(timer.GPU_DISJOINT_EXT))throw Error("Disjoint timer");
  for(const q of queries){gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);gl.deleteQuery(q)}
  return {intervals,gpu,beats,width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,glError:gl.getError(),
    name:victoryOnly?"live-victory":"sortie-burst-ultimate-ko-results"};
};`});
    });
    await openGameHome(p, url);
    const click=re=>p.getByRole("button",{name:re}).first().click();
    for(const re of [/单人对战/,/单人 1v1/,new RegExp(process.env.RSI_FIGHTER || "Eleanor"),/Rin/,/普通/,/极夜船坞/])await click(re);
    await p.waitForSelector("body[data-screen=fight]",{timeout:120000});
    const rows=[];
    for(const victory of [false,true]){
      const row=await p.evaluate(v=>profileTake(v),victory);
      if(!victory && !row.beats.some(b=>b.ultimate && b.moveFrame<10))throw Error("Missing finisher startup");
      rows.push(row);
      console.log(row.name,(360000/row.intervals.reduce((a,b)=>a+b)).toFixed(2),Math.max(...row.intervals));
      fs.writeFileSync(path.join(output,"cinematic-timings.json"),JSON.stringify({rows,errors}));
    }
  }finally{await ctx.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
