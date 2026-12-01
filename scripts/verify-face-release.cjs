// Unmodified release routes exercise asset decoding, the battle and the pause menu.
// The development route also scrubs an awakening clock and a completed scorecard.
const openGameHome = require("./ui/open-game-home.cjs");
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const [url,output,mode="static"]=process.argv.slice(2);
const offline=url.startsWith("file:"),studio=mode==="ui",team=mode==="team";
const fighters=[["eleanor","Eleanor"],["polearm_z","Queyue"],["chloe","DeepSeek"],["pyro_f","Yukishiro"]];
const whale="DeepSeek · 大肥鱼";
(async()=>{
  fs.mkdirSync(output,{recursive:true});
  const browser=await chromium.launch({channel:"chrome",headless:true,args:["--use-angle=metal","--mute-audio"]});
  const rows=[];
  try{
    for(const [id,name] of team?[["rin","Rin"]]:studio?fighters.filter(([id])=>id==="chloe" || id==="eleanor"):fighters){
      const fullName=id==="chloe"?whale:name;
      const ctx=await browser.newContext({offline,viewport:{width:1600,height:900}});
      const page=await ctx.newPage(),errors=[],external=[],unexpectedFiles=[],failed=[];
      page.on("pageerror",e=>errors.push(e.message));
      page.on("console",e=>{if(e.type()==="error")errors.push(e.text());});
      page.on("request",r=>{
        if(/^https?:/.test(r.url()) && new URL(r.url()).origin!==new URL(url).origin)external.push(r.url());
        if(offline && r.url().startsWith("file:") && r.url()!==url)unexpectedFiles.push(r.url());
      });
      page.on("requestfailed",r=>{if(!r.failure()?.errorText.includes("ERR_ABORTED"))failed.push(r.url());});
      await page.addInitScript(()=>{
        window.contextLosses=0;
        document.addEventListener("webglcontextlost",()=>window.contextLosses++,true);
        const get=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(key,...args){
          const gl=get.call(this,key,...args);
          if(gl && key.startsWith("webgl") && this.id)window.releaseGL=gl;
          return gl;
        };
      });
      if(studio)await page.route("**/web/main.js",async route=>{
        const response=await route.fetch();
        await route.fulfill({response,body:await response.text()+`
          window.faceReview={
            burst(){ const a=world.f[0]; a.aw=a.def.awaken_max;stepWorld([{press:["awaken"]},{}]);
              for(let i=0;i<12;i++)stepWorld([{},{}]);render(1/60); },
            results(){world.f[0].stats.damage=Math.max(1,world.f[0].stats.damage);world.result=0;results()}
          };
        `});
      });
      try{
        const click=async name=>page.getByRole("button",{name}).first().click({timeout:90000});
        const snap=async label=>page.screenshot({path:path.join(output,id+"-"+label+".jpg"),type:"jpeg",quality:94});
        await openGameHome(page, url,{timeout:180000});
        await click(/单人对战/);await click(team?/单人 2v2/:/单人 1v1/);
        const pilot=page.getByRole("button",{name:new RegExp(name)}).first();await pilot.focus();
        if(id==="chloe" || id==="eleanor"){
          assert.equal(await pilot.locator("strong").textContent(),name);
          assert.equal(await pilot.locator(".fighter-translation").innerText(),id==="chloe"?"大肥鱼":"埃莉诺");
          assert.equal(await page.locator("#stats strong").innerText(),id==="chloe"?whale:"ELEANOR");
          await page.locator(`#fighter-art img.cutout[data-fighter="${id}"]`).evaluate(img=>img.decode());
          await snap("roster");await click(/查看招式表/);
          assert.ok((await page.locator("#modal").innerText()).includes(fullName));
          await snap("moves");await page.getByRole("dialog").getByRole("button",{name:/返回/}).click();
        }
        await pilot.click();
        if(id==="chloe" || id==="eleanor"){assert.equal(await page.locator(".locked-pilot strong").innerText(),fullName);await snap("locked");}
        if(team){await click(/Eleanor/);await click(/DeepSeek/);await click(/Yukishiro/);}
        else await click(id==="eleanor"?/DeepSeek/:/Eleanor/);
        assert.equal(await page.locator("#caption strong").innerText(),team || id==="eleanor"?whale:"ELEANOR");
        await click(/普通/);
        await click(id==="pyro_f"||id==="eleanor"?/极夜船坞/:/白帆海洋实习场/);
        await page.locator('body[data-screen="fight"]').waitFor({timeout:180000});
        await page.waitForTimeout(2800);
        const hud=await page.locator(".hudname").first().innerText();assert.ok(hud.includes(fullName),hud);
        if(team){
          const target=page.locator(".enemy-strip").filter({hasText:"DeepSeek"});
          assert.equal(await target.locator("strong").innerText(),whale);
          await snap("enemy-strip");
        }
        await snap("hud");await page.keyboard.press("Escape");
        await page.locator("#modal:not([hidden])").waitFor({timeout:30000});await snap("pause");
        const glError=await page.evaluate(()=>window.releaseGL?.getError()??null);assert.equal(glError,0);
        if(studio){
          await click(/继续对战/);
          await page.evaluate(()=>window.faceReview.burst());
          await page.locator(".burst-card:visible").waitFor();
          assert.ok((await page.locator(".burst-card:visible small").innerText()).endsWith(id==="eleanor"?"ELEANOR":whale));
          await snap("burst");await page.evaluate(()=>window.faceReview.results());
          for(const selector of [".mvp-focus strong",".victory-pilot strong"]){
            const label=page.locator(selector);
            assert.equal(await label.innerText(),fullName);
            const lines=await label.evaluate(el=>{
              const range=document.createRange();range.selectNodeContents(el);
              return new Set([...range.getClientRects()].map(r=>Math.round(r.top))).size;
            });
            assert.equal(lines,1,selector+" wraps "+fullName);
          }
          await snap("result");
        }
        const contextLosses=await page.evaluate(()=>window.contextLosses);
        assert.equal(contextLosses,0);
        assert.deepEqual(external,[]);assert.deepEqual(errors,[]);assert.deepEqual(unexpectedFiles,[]);assert.deepEqual(failed,[]);
        rows.push({id,name,hud,glError,contextLosses,errors,external,unexpectedFiles,failed,offline});
        fs.writeFileSync(path.join(output,"checks.json"),JSON.stringify(rows,null,2));
        console.log(id,mode,"ok");
      }finally{await ctx.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
