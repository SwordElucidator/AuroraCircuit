/* Exercise shipped menus and real viewport geometry, including the touch media query. */
const openGameHome = require("./ui/open-game-home.cjs");
const {chromium}=require(process.env.PLAYWRIGHT_PATH||"playwright");
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const [url,output,...modes]=process.argv.slice(2);
fs.mkdirSync(output,{recursive:true});
const picks={duel:[/本地对战/,/本地双人/,/Volta/,/Rin/],four:[/本地对战/,/本地四人/,/Volta/,/Rin/,/Selene/,/Lily/],
 solo:[/单人对战/,/单人 2v2/,/Volta/,/Selene/,/Rin/,/Lily/,/普通/]};
function checkGeometry(){
 const rect=el=>{const r=el.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]}, issues=[];
 const overlap=(a,b)=>Math.min(a[2],b[2])-Math.max(a[0],b[0])>1 && Math.min(a[3],b[3])-Math.max(a[1],b[1])>1;
 const controls=[...document.querySelectorAll(".team-header,#pause,#touch button,#notice .tactical-call")];
 for(const el of controls){
   const [x,y,r,b]=rect(el);
   if(r>x && b>y && (x< -1 || y< -1 || r>innerWidth+1 || b>innerHeight+1))issues.push(["control outside",el.id||el.className,[x,y,r,b]]);
 }
 for(const pane of document.querySelectorAll(".battle-pane")){
  const bounds=rect(pane),seen=[];
  for(const el of [...pane.querySelectorAll(":scope > .side,:scope > .meter,.partner-plate,.weps,.online-scores,.combo-read"),...controls]){
   const r=rect(el);if(r[2]-r[0]<1||r[3]-r[1]<1)continue;
   const name=el.className||el.id;
   if(!controls.includes(el) && (r[0]<bounds[0]-1 ||r[1]<bounds[1]-1||r[2]>bounds[2]+1||r[3]>bounds[3]+1))issues.push([pane.dataset.seat,"outside",name,r]);
   for(const [old,other] of seen)if(overlap(r,other))issues.push([pane.dataset.seat,"overlap",old,name,other,r]);
   seen.push([name,r]);
  }
  for(const el of pane.querySelectorAll(".partner-name,.partner-hp,.wing-bearings,.weapon-ammo,.enemy-strip span,.enemy-strip em")){
   if(el.scrollWidth>el.clientWidth+2 && el.clientWidth>0)issues.push([pane.dataset.seat,"text clips",el.className,el.scrollWidth,el.clientWidth]);
  }
 }
 return issues;
}
function checkMenu() {
 const page=document.querySelector("#page"), issues=[], seen=[];
 const screen=document.body.dataset.screen;
 const selectors=[".back","h2","#stats",".locked-pilot",".grid-menu > button",".moves-button",
                  ".result-board",".menu-list > button"];
 if(screen==="stage")selectors.push("#art");
 if(screen==="fighter"||screen==="opponent")selectors.push("#fighter-art img");
 for(const el of document.querySelectorAll(selectors.join(","))) {
   const r=el.getBoundingClientRect();
   if(!r.width || !r.height || getComputedStyle(el).visibility==="hidden")continue;
   let x=r.x,y=r.y,w=r.width,h=r.height;
   if(el.matches("#fighter-art img")) {
     const scale=Math.min(w/el.naturalWidth,h/el.naturalHeight);
     if(!Number.isFinite(scale)){issues.push(["undecoded portrait"]);continue}
     const iw=el.naturalWidth*scale,ih=el.naturalHeight*scale;
     x+=(w-iw)/2;y+=(h-ih)/2;w=iw;h=ih;
   }
   const name=el.className||el.id||el.tagName;
   if(x<-.99 || y<-.99 || x+w>innerWidth+1 || y+h>innerHeight+1)issues.push(["outside",name,[x,y,w,h]]);
   for(const [other,a,b,c,d] of seen)if(Math.min(c,x+w)-Math.max(a,x)>1 && Math.min(d,y+h)-Math.max(b,y)>1)
     issues.push(["overlap",other,name,[x,y,w,h]]);
   seen.push([name,x,y,x+w,y+h]);
 }
 for(const el of page.querySelectorAll(".arena-menu .row .col,.stage-terrain,.pilot-attribute,.result-pilot,.damage-share")){
   const box=el.closest("button,th,td,#stats");
   if(!box)continue;
   const r=el.getBoundingClientRect(),b=box.getBoundingClientRect();
   if(r.width && (r.x<b.x-1 || r.right>b.right+1 || r.y<b.y-1 || r.bottom>b.bottom+1))issues.push(["clipped child",el.className]);
 }
 for(const el of [page,...page.querySelectorAll(".grid-menu,.result-board")]){
   if(el.scrollWidth>el.clientWidth+1 || el.scrollHeight>el.clientHeight+1)issues.push(["overflow",el.className||el.id,el.scrollWidth,el.clientWidth,el.scrollHeight,el.clientHeight]);
 }
 return issues;
}
(async()=>{
 const browser=await chromium.launch({channel:"chrome",args:["--use-angle=metal","--mute-audio"]});
 const summary={},menus={},errors=[];try{
 for(const mode of modes){
  const touch=mode.includes("touch"),format=mode.split("-")[0],n={duel:2,four:4,solo:1}[format];
  const ctx=await browser.newContext({viewport:{width:1280,height:720},hasTouch:touch,reducedMotion:touch?"reduce":"no-preference"});
  const p=await ctx.newPage();p.on("pageerror",e=>errors.push(e.message));p.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
  await p.route("**/web/main.js",async route=>{const r=await route.fetch();await route.fulfill({response:r,body:await r.text()+
   ';window.layoutProbe=()=>{world.frame=120;for(const a of world.f){a.aw=a.def.awaken_max; if(typeof telemetry!=="undefined")telemetry.observe({type:"hit",a:a.opponent,attacker:a,damage:103,hpLost:103,comboHits:2,correction:80},120)}render(1/60)};window.layoutResult=()=>{world.result=0;world.f[0].stats.damage=150;results()};'});});
  const sizes=touch?[[390,844],[844,390],[667,375]]:[[1280,720],[960,540]];
  const check=async label=>{
    for(const [width,height] of sizes){
      await p.setViewportSize({width,height});
      await p.evaluate(async()=>{await Promise.all([...document.images].filter(i=>i.offsetWidth).map(i=>i.decode()));for(const anim of document.getAnimations())if(Number.isFinite(anim.effect.getComputedTiming().endTime))anim.finish()});
      const key=mode+"-"+width;
      (menus[key]??={})[label]=await p.evaluate(checkMenu);
    }
  };
  await p.clock.install();await openGameHome(p, url);
  for(const [index,name] of picks[format].entries()){
    await p.getByRole("button",{name}).first().click();
    const screen=await p.locator("body").getAttribute("data-screen");
    if(["fighter","opponent","stage"].includes(screen))await check(screen+index);
  }
  await p.getByRole("button",{name:/白帆海洋实习场/}).first().click();
  if(format==="four"&&!touch){
    await p.locator(".versus-side img").evaluateAll(imgs=>Promise.all(imgs.map(i=>i.decode())));
    await p.screenshot({path:path.join(output,"versus-team.jpg"),quality:90});
  }
  await p.locator('body[data-screen="fight"]').waitFor({timeout:120000});await p.clock.pauseAt(await p.evaluate(()=>new Date(Date.now()+1800).toISOString()));
  assert.equal(await p.locator(".battle-pane").count(),n);
  for(const [width,height] of sizes){
   const key=mode+"-"+width;await p.setViewportSize({width,height});await p.evaluate(()=>window.layoutProbe());
   summary[key]=await p.evaluate(checkGeometry);console.log(key,summary[key].length);
   await p.screenshot({path:path.join(output,key+".jpg"),quality:90});
  }
  await p.evaluate(()=>window.layoutResult());await check("result");
  await ctx.close();
 }
 }finally{await browser.close();fs.writeFileSync(path.join(output,"layouts.json"),JSON.stringify({summary,menus,errors},null,2))}
 assert.deepEqual(errors,[]);assert.ok(Object.values(menus).every(m=>Object.values(m).every(issues=>!issues.length)),"Menu issues in layouts.json");assert.ok(Object.values(summary).every(r=>!r.length),"See layouts.json");
})().catch(e=>{console.error(e);process.exitCode=1});
