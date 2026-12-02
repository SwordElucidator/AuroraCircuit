// Exercise the shipped bundle using menu clicks and the default awakening key.
// The accelerated match clock keeps CPU duels reproducible without modifying
// scores, life, resources, AI, or the code in either release.
const openGameHome = require("./ui/open-game-home.cjs");
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const [url,output,legacySlots] = process.argv.slice(2);
const offline = url.startsWith("file:");
const mode = (offline ? "offline" : "static") + (legacySlots ? "-gl1-"+legacySlots : "");
const cases = process.env.RSI_FIGHTER ? [process.env.RSI_FIGHTER] : ["DeepSeek","Queyue","Eleanor","Yukishiro","Noel"];
async function run() {
  const {fighterNames} = await import("../web/i18n.js");
  const chineseNames = new Map(Object.values(fighterNames).map(([zh,en]) => [en,zh]));
  fs.mkdirSync(output,{recursive:true});
  const browser=await chromium.launch({channel:"chrome",args:["--use-angle=metal","--mute-audio"]});
  const rows=[];
  try {
    for(const [i,name] of cases.entries()){
      const ctx=await browser.newContext({offline,locale:"zh-CN",viewport:{width:1440,height:810}});
      try{
        const p=await ctx.newPage(),errors=[],external=[],failed=[];
        p.on("request",r=>{
          const u=r.url();
          if (/^https?:/.test(u) && (offline || new URL(u).origin!==new URL(url).origin) ||
            offline && u.startsWith("file:") && u!==url) external.push(u);
        });
        p.on("requestfailed",r=>{if(!r.failure()?.errorText.includes("ERR_ABORTED"))failed.push(r.url())});
        p.on("pageerror",e=>{const message=e.stack || e.message;if(!errors.includes(message)){errors.push(message);console.error(message)}});
        p.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
        await p.addInitScript(({capture,legacySlots,name})=>{
          const get=HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext=function(type,...args){
            if (legacySlots && this.id==="viewport" && type==="webgl2") return null;
            const gl=get.call(this,type,...args);
            if (legacySlots==="8" && this.id==="viewport" && gl && type.startsWith("webgl") && !gl.cappedForTest) {
              const getParameter=gl.getParameter.bind(gl);
              gl.getParameter=k=>k===gl.MAX_VERTEX_ATTRIBS?8:getParameter(k);
              gl.cappedForTest=true;
            }
            if(this.id==="viewport" && gl && type.startsWith("webgl"))window.auditGL=gl;
            return gl;
          };
          window.seen={phases:[],ready:false,sortie:false,hero:false,card:false,finish:false,contextLosses:0};
          document.addEventListener("webglcontextlost",()=>seen.contextLosses++,true);
          const raf=window.requestAnimationFrame.bind(window);
          let extra=0,last=-1;
          window.requestAnimationFrame=fn=>raf(t=>{
            const screen=document.body?.dataset.screen;
            if(screen==="fight" && t!==last){extra+=64;last=t;}
            fn(t+extra);
          });
          function observe(){
            const phase=document.querySelector(".load-meter")?.dataset.phase;
            if(phase && !seen.phases.includes(phase))seen.phases.push(phase);
            if(document.body?.dataset.screen==="fight"){
              seen.ready ||= document.querySelector("#sortie-banner")?.dataset.portrait==="true";
              seen.sortie ||= document.querySelector("#sortie-banner strong")?.textContent==="出击！";
              const layer=document.querySelector("#burst-cutin");
              if(layer && !layer.hidden) {
                seen.hero ||= layer.classList.contains("hero-flash");
                seen.card ||= !layer.classList.contains("hero-flash");
                if(!layer.classList.contains("hero-flash") && document.querySelector(".burst-windup"))
                  seen.finisherCard ||= [...document.querySelectorAll(".combat-state")].some(el=>/白虹交错|开海一剑/.test(el.textContent));
              }
            }
            if(document.body?.dataset.screen==="fight"){
              const tile=k=>document.querySelector('.weapon-tile[data-slot="'+k+'"] .weapon-ammo')?.textContent;
              if(name==="Sylvie"){
                seen.bash ||= tile("sub_shot")==="0";
                seen.phantom ||= /^7\.\ds$/.test(tile("special_melee")??"");
              }else if(name==="Noel"){
                seen.vsbr ||= tile("sub_shot")==="1";
                seen.mepe ||= /^\d+\.\ds$/.test(tile("special_melee")??"");
              }
              seen.ultimate ||= [...document.querySelectorAll(".combat-state")].some(el=>/白虹交错|开海一剑/.test(el.textContent));
              if(name==="DeepSeek"){
                seen.ultimate ||= document.querySelector("#state0")?.textContent.includes("地平线回斩");
                const banner=document.querySelector('.tactical-call[data-lane="burst"]:not([hidden])');
                seen.namedFinisher ||= banner?.querySelector("strong").textContent==="觉醒技" &&
                  banner.querySelector("small").innerText==="大肥鱼";
              }
            }
            seen.finish ||= document.body?.dataset.screen==="finish";
            raf(observe);
          }
          raf(observe);
          if(capture){
            const read=ReadableStreamDefaultReader.prototype.read;
            ReadableStreamDefaultReader.prototype.read=async function(){
              const value=await read.call(this);
              if(document.querySelector('.load-meter[data-phase="2"]'))await new Promise(r=>setTimeout(r,10));
              return value;
            };
          }
        },{capture:i===0 && !legacySlots,legacySlots,name});
        const click=re=>p.getByRole("button",{name:re}).first().click({timeout:120000});
        await openGameHome(p, url,{timeout:180000});await click(/单人对战/);await click(/单人 1v1/);
        await click(new RegExp(name));
        const opponent=name==="DeepSeek"?/Eleanor/:["Noel","Sylvie"].includes(name)?new RegExp(name):/Rin/;
        await click(opponent);await click(/普通/);
        // Hold the first paint of each brief long enough for a still exposure.
        if(!i && !legacySlots)await p.evaluate(()=>{
          const raf=requestAnimationFrame;
          window.requestAnimationFrame=fn=>raf(t=>{
            const phase=document.querySelector(".load-meter")?.dataset.phase;
            if(document.body.dataset.screen==="loading" && (phase==="1" || phase==="3"))setTimeout(()=>fn(t),250);
            else fn(t);
          });
        });
        await click(i%2?/白帆海洋实习场/:/极夜船坞/);
        if(!i && !legacySlots)for(const phase of [1,2,3]){
          await p.waitForFunction(phase=>{const m=document.querySelector(".load-meter");return m?.dataset.phase===String(phase) &&
            (phase!==2 || parseFloat(m.querySelector("output").value)>0)},phase);
          if(name==="DeepSeek"){
            assert.deepEqual(await p.locator(".versus-fighter strong").allInnerTexts(),["大肥鱼","埃莉诺"]);
            const visible=await p.locator('.versus-fighter[data-fighter="chloe"] strong').evaluate(el=>{
              const range=document.createRange();range.selectNodeContents(el);
              const box=range.getBoundingClientRect(),y=box.top+box.height/2;
              return [box.left+2,box.right-2].every(x=>document.elementsFromPoint(x,y).includes(el));
            });
            assert.ok(visible,"VS divider clips the callsign");
          }
          await p.screenshot({path:path.join(output,mode+"-load-"+phase+".jpg"),quality:94});
        }
        await p.waitForSelector("body[data-screen=fight]",{timeout:120000});
        const playerHud=p.locator(".hudname").first();
        await playerHud.waitFor({state:"visible"});
        const hud=await playerHud.innerText();assert.ok(hud.includes(chineseNames.get(name)),hud);
        if(["Noel","Sylvie"].includes(name)){
          for(let i=0;i<14 && !await p.evaluate(name=>name==="Sylvie"?seen.bash:seen.vsbr,name);i++){
            await p.keyboard.press("KeyO",{delay:42});await p.waitForTimeout(90);
          }
          for(let i=0;i<14 && !await p.evaluate(name=>name==="Sylvie"?seen.phantom:seen.mepe,name);i++){
            await p.keyboard.down("KeyD");await p.keyboard.press("KeyU",{delay:42});await p.keyboard.up("KeyD");await p.waitForTimeout(90);
          }
        }
        const stop=Date.now()+180000;
        let commands=0;
        while(Date.now()<stop && await p.locator("body").getAttribute("data-screen")!=="end"){
          const phase=await p.locator(".energy-read.awakening").first().getAttribute("data-phase",{timeout:1000});
          if(["full","half","active"].includes(phase))await p.keyboard.press("KeyP",{delay:30});
          else if(name==="Sylvie" && commands++%3===0)
            await p.keyboard.press("KeyJ",{delay:35});
          await p.waitForTimeout(95);
        }
        await p.waitForSelector("body[data-screen=end] .result-board",{timeout:5000});
        await p.waitForTimeout(350);
        const state=await p.evaluate(()=>({...seen,glError:auditGL.getError(),lost:auditGL.isContextLost(),
          glVersion:auditGL.getParameter(auditGL.VERSION),vertexSlots:auditGL.getParameter(auditGL.MAX_VERTEX_ATTRIBS),
          featured:document.querySelector(".victory-pilot strong").textContent,
          canvas:document.querySelector("#viewport").getBoundingClientRect().width}));
        assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.deepEqual(failed,[]);
        assert.equal(state.glError,0);assert.equal(state.lost,false);assert.equal(state.contextLosses,0);
        if(legacySlots){assert.match(state.glVersion,/WebGL 1/);assert.equal(state.vertexSlots,Number(legacySlots))}
        assert.deepEqual(state.phases,["1","2","3"]);
        for(const beat of ["ready","sortie","hero","card","finish"])assert.ok(state[beat],name+" "+beat);
        assert.ok(state.canvas>0 && state.featured);
        if(name==="DeepSeek")assert.ok(state.ultimate && state.namedFinisher,JSON.stringify(state));
        if(name==="Noel"){assert.ok(state.vsbr && state.mepe && state.ultimate && state.finisherCard);assert.equal(state.featured,"诺艾尔");}
        if(name==="Sylvie"){assert.ok(state.bash && state.phantom && state.ultimate && state.finisherCard,JSON.stringify(state));assert.equal(state.featured,"希尔薇");}
        rows.push({name,hud,...state,errors,external,failed});
        fs.writeFileSync(path.join(output,mode+"-routes.json"),JSON.stringify(rows,null,2));
        console.log(mode,name,JSON.stringify(state));
      }finally{await ctx.close()}
    }
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
