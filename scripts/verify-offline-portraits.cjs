// Open the actual single-file game with networking disabled. Drive a standard
// CPU duel through the menus and capture the sortie and EX colour framebuffer.
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const path=require("node:path");
const {createReadStream}=require("node:fs");
const {createHash}=require("node:crypto");
const {pathToFileURL}=require("node:url");
const {chromium}=require("playwright");
const openGameHome=require("./ui/open-game-home.cjs");

async function check(source,folder,subject="suzune",tiers=["standard","high"]) {
  const opened=await fs.stat(source);
  const [id,form]=subject.split(":");
  const {fighterNames}=await import("../web/i18n.js");
  if(!fighterNames[id] || (form && (id!=="mecha_s" || form!=="mecha")))throw Error("Unknown pilot or form");
  const [local,english]=fighterNames[id];
  const url=pathToFileURL(path.resolve(source)).href;
  const {traceShotPrograms}=await import("./ui/shot-gl-audit.mjs");
  await fs.mkdir(folder,{recursive:true});
  const browser=await chromium.launch({channel:"chrome",args:["--use-angle=metal","--mute-audio"]});
  const runs=[];
  try {
    for(const tier of tiers){
      const ctx=await browser.newContext({offline:true,viewport:{width:1440,height:810},locale:"zh-CN"});
      try {
        await ctx.addInitScript(traceShotPrograms,{});
        await ctx.addInitScript(({tier,id,form})=>{
          localStorage.setItem("anime-fighters-web.1",JSON.stringify({quality:tier==="high"?1.3:1}));
          const audit=window.portraitAudit={images:{},assets:[],lost:0};
          // The cut-in HUD can be live while an obstacle forces the game back
          // to the chase lens. Verify the lens on a real default-target draw.
          let portraitDraws=0;
          const projection=new WeakMap(),portraitLens=new WeakMap(),programs=new WeakMap(),targets=new WeakMap();
          const proto=WebGL2RenderingContext.prototype;
          const getLocation=proto.getUniformLocation,setMatrix=proto.uniformMatrix4fv,draw=proto.drawElements;
          const use=proto.useProgram,bind=proto.bindFramebuffer;
          proto.useProgram=function(program){programs.set(this,program);return use.call(this,program);};
          proto.bindFramebuffer=function(target,fb){
            if(target===this.FRAMEBUFFER || target===this.DRAW_FRAMEBUFFER)targets.set(this,fb);
            return bind.call(this,target,fb);
          };
          proto.getUniformLocation=function(program,name){
            const loc=getLocation.call(this,program,name);
            if(loc && name==="projectionMatrix")projection.set(loc,program);
            return loc;
          };
          proto.uniformMatrix4fv=function(loc,transpose,values,...rest){
            const program=projection.get(loc);
            if(program){
              const offset=rest[0]??0;
              portraitLens.set(program,values[offset+11]===-1 &&
                Math.abs(values[offset+5]-1/Math.tan(31*Math.PI/360))<.001);
            }
            return setMatrix.call(this,loc,transpose,values,...rest);
          };
          let checkingLens=false;
          proto.drawElements=function(...args){
            if(checkingLens && portraitLens.get(programs.get(this)) && !targets.get(this))portraitDraws++;
            return draw.apply(this,args);
          };
          const define=Object.defineProperty;
          Object.defineProperty=function(obj,key,descriptor){
            if(obj===window.__AF_PACK__ && typeof key==="string" && key.endsWith(".glb") && descriptor.get){
              const get=descriptor.get;
              descriptor={...descriptor,get(){if(!audit.assets.includes(key))audit.assets.push(key);return get.call(this);}};
            }
            return define(obj,key,descriptor);
          };
          document.addEventListener("webglcontextlost",()=>audit.lost++,true);
          const raf=window.requestAnimationFrame.bind(window);
          let last=-1,extra=0;
          window.requestAnimationFrame=fn=>raf(t=>{
            if(document.body?.dataset.screen==="fight" && t!==last){extra+=48;last=t;}
            portraitDraws=0;
            checkingLens=document.body?.dataset.screen==="fight" && !audit.images.awakening;
            try{fn(t+extra);}finally{checkingLens=false;}
            if(document.body?.dataset.screen!=="fight")return;
            const ready=document.querySelector("#sortie-banner")?.dataset.portrait==="true";
            const burst=document.querySelector("#burst-cutin");
            const card=burst?.querySelector('.burst-card[data-fighter="'+id+'"]:not([hidden])');
            const age=burst ? -parseFloat(burst.style.getPropertyValue("--burst-delay"))*48 : 0;
            const ownCast=card && card.classList.contains("armoured")===Boolean(form) && age>=4 && age<15;
            const key=ready?"sortie":ownCast && !burst.hidden && burst.classList.contains("hero-flash")?"awakening":"";
            if(key && portraitDraws && !audit.images[key]){
              audit.images[key]=document.querySelector("#viewport").toDataURL("image/png").split(",")[1];
              if(key==="awakening"){audit.exposureTick=age;audit.awakeningLensDraws=portraitDraws;}
              else audit.sortieLensDraws=portraitDraws;
            }
          });
        },{tier,id,form});
        const page=await ctx.newPage(),errors=[],external=[];
        page.on("pageerror",e=>errors.push(e.message));
        page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
        page.on("request",r=>{if(/^https?:/.test(r.url()) || r.url().startsWith("file:") && r.url()!==url)external.push(r.url());});
        page.on("requestfailed",r=>{if(!r.failure()?.errorText.includes("ERR_ABORTED"))errors.push(r.failure()?.errorText);});
        await openGameHome(page,url,{waitUntil:"domcontentloaded",timeout:180000});
        for(const name of [/单人对战/,/单人 1v1/,new RegExp(english+"|"+local),id==="rin"?/Suzune|铃音/:/Rin|神凪凛/,/普通/,/极夜船坞/])
          await page.getByRole("button",{name}).first().click({timeout:120000});
        await page.locator("body[data-screen=fight]").waitFor({timeout:180000});
        assert.equal(await page.locator(".hudname").first().getAttribute("data-fighter"),id);
        const gauge=page.locator(".energy-read.awakening").first();
        const deadline=Date.now()+130000;
        while(Date.now()<deadline && !await page.evaluate(()=>!!portraitAudit.images.awakening)){
          const phase=await gauge.getAttribute("data-phase",{timeout:5000});
          if(phase==="half" || phase==="full"){
            if(form && !/机甲/.test(await page.locator("#state0").innerText())){
              await page.keyboard.press("KeyO",{delay:45});
              await page.waitForTimeout(180);
            }else await page.keyboard.press("KeyP",{delay:35});
          }
          await page.waitForTimeout(85);
        }
        const audit=await page.evaluate(()=>{
          const canvas=document.querySelector("#viewport"),gl=canvas.getContext("webgl2")??canvas.getContext("webgl");
          return {...portraitAudit,size:[canvas.width,canvas.height],packed:Object.keys(window.__AF_PACK__).length,
            glError:gl.getError(),links:shotGPU.links,failedUses:shotGPU.failedUses,shaderErrors:shotGPU.errors};
        });
        assert.ok(audit.images.sortie && audit.images.awakening,"Missing live sortie or awakening");
        assert.ok(audit.assets.some(p=>p.endsWith("/"+tier+"/"+(id==="mecha_s"?"mecha_s_human":id)+".glb")),"Unexpected embedded GLB");
        if(form)assert.ok(audit.assets.some(p=>p.endsWith("/iron_angel.glb")));
        assert.equal(audit.glError,0);assert.equal(audit.lost,0);assert.ok(audit.links && audit.packed>100);
        assert.deepEqual([...errors,...external,...audit.shaderErrors,...audit.failedUses],[]);
        for(const [key,b64] of Object.entries(audit.images))await fs.writeFile(path.join(folder,tier+"-"+key+".png"),Buffer.from(b64,"base64"));
        delete audit.images;runs.push({subject,tier,...audit,errors,external});
        console.log(tier,audit.size,audit.links,"linked programs");
      }finally{await ctx.close();}
    }
  }finally{await browser.close();}
  const digest=createHash("sha256");
  for await(const chunk of createReadStream(source))digest.update(chunk);
  const finished=await fs.stat(source);
  assert.ok(finished.ino===opened.ino && finished.size===opened.size && finished.mtimeMs===opened.mtimeMs,
    "Offline file changed during verification");
  await fs.writeFile(path.join(folder,"offline.json"),JSON.stringify({sha256:digest.digest("hex"),bytes:finished.size,
    fileIdentity:{inode:opened.ino,mtimeMs:opened.mtimeMs},runs},null,2));
}
check(process.argv[2]??"Aurora Circuit.html",process.argv[3]??"media/character-polish-study/rework/offline",process.argv[4],process.argv[5]?.split(","))
  .catch(e=>{console.error(e);process.exitCode=1;});
