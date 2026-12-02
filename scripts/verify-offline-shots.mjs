import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {createReadStream} from "node:fs";
import {createHash} from "node:crypto";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {chromium} from "playwright";
import openGameHome from "./ui/open-game-home.cjs";
import {traceShotPrograms} from "./ui/shot-gl-audit.mjs";
const file=path.resolve(process.argv[2]||"Aurora Circuit.html"),out=process.env.SHOT_OUTPUT||"media/gameplay/shot-calibration";
await fs.mkdir(out,{recursive:true});
const openedFile=await fs.stat(file),four=process.env.SHOT_FOUR==="1";
const browser=await chromium.launch({channel:"chrome",args:["--use-angle=metal","--enable-gpu","--mute-audio"]});
try{
 const ctx=await browser.newContext({offline:true,viewport:four?{width:1920,height:1149}:{width:1280,height:720},locale:"zh-CN"});
 await ctx.addInitScript(traceShotPrograms,{});
 const page=await ctx.newPage(),errors=[],online=[];
 page.on("pageerror",e=>errors.push(e.message));
 page.on("response",r=>{if(/^https?:/.test(r.url()) && r.ok())online.push(r.url());});
 page.on("console",m=>{if(/WebGLProgram: Shader Error|INVALID_OPERATION/.test(m.text()))errors.push(m.text().slice(0,900));});
 await openGameHome(page,pathToFileURL(file).href,{waitUntil:"domcontentloaded",timeout:180000});
 const click=async re=>page.getByRole("button",{name:re}).first().click({timeout:60000});
 for(const item of [/本地对战/,four?/本地四人/:/本地双人 · 1v1/,/Amiya|阿米娅/,/Chloe|大肥鱼/,...(four?[/Sylvie|希尔薇/,/Lily|莉莉/]:[]),/白帆海洋实习场/])await click(item);
 await page.locator("body[data-screen=fight]").waitFor({timeout:180000});
 const ammo=page.locator('.weapon-tile[data-slot="main_shot"] .weapon-ammo').first();
 const ready=page.locator(".clock").first();
 await page.waitForFunction(()=>document.querySelector(".clock")?.textContent.includes("2:58"),{},{timeout:60000});
 assert.equal(await page.locator(".hudname").first().getAttribute("data-fighter"),"ak_amiya");
 const press=async code=>{await page.keyboard.down(code);await page.waitForTimeout(90);await page.keyboard.up(code);};
 const initial=await ammo.innerText();
 assert.match(initial,/^\d+$/);
 await press("KeyO");
 const chant=page.locator('.weapon-tile[data-slot="main_shot"]').first();
 const support=page.locator('.weapon-tile[data-slot="sub_shot"] .weapon-ammo').first();
 for(let n=0;n<4 && !(await support.innerText()).includes("s");n++){
   await page.waitForTimeout(300);
   if(!(await support.innerText()).includes("s"))await press("KeyO");
 }
 await support.filter({hasText:/∞ .*s/}).waitFor({timeout:6000});
 const chantHUD=await support.innerText();
 // Allow the chant recovery to finish before firing the support needle.
 await page.waitForFunction(()=>{const s=document.querySelector('.weapon-tile[data-slot="sub_shot"] .weapon-ammo').textContent;return /∞ /.test(s) && parseFloat(s.slice(2))<3;},{},{timeout:10000});
 await press("KeyJ");
 await page.waitForFunction(old=>document.querySelector('.weapon-tile[data-slot="main_shot"] .weapon-ammo')?.textContent!==old,initial,{timeout:6000});
 const spentAmmo=await ammo.innerText();
 const secondSlot='.battle-pane[data-seat="1"] .weapon-tile[data-slot="special_shot"] .weapon-ammo';
 const satellites=page.locator(secondSlot).last();
 assert.equal(await page.locator('.battle-pane[data-seat="1"] .hudname').first().getAttribute("data-fighter"),"chloe");
 const satelliteBefore=await satellites.innerText();
 for(let attempt=0;attempt<6 && await satellites.innerText()===satelliteBefore;attempt++){
   await press("Numpad3");
   await page.waitForTimeout(650);
 }
 assert.notEqual(await satellites.innerText(),satelliteBefore,"P2 satellite launch must consume ammunition");
 const satelliteAfter=await satellites.innerText();
 // Let the detached pods enter their firing phase before sampling the GL state.
 await page.waitForTimeout(1800);
 const result=await page.evaluate(()=>{
   const canvas=document.getElementById("viewport");
   const gl=canvas.getContext("webgl2")||canvas.getContext("webgl");
   return {screen:document.body.dataset.screen,packedAssets:Object.keys(window.__AF_PACK__).length,
     version:gl.getParameter(gl.VERSION),glError:gl.getError(),links:shotGPU.links,failedUses:shotGPU.failedUses,errors:shotGPU.errors};
 });
 assert.ok(Number(spentAmmo)<Number(initial),"support shot must spend one round");
 result.satellites={pilot:"chloe",ammoBefore:satelliteBefore,ammoAfter:satelliteAfter};
 result.chantHUD=chantHUD;result.ammoBefore=initial;result.ammoAfter=spentAmmo;result.mainHUD=await chant.innerText();result.clock=await ready.innerText();
 result.seats=await page.locator(".battle-pane[data-seat]").count();
 assert.equal(result.seats,four?4:2);
 result.runtimeErrors=errors;result.httpResponses=online;
 assert.equal(result.glError,0);assert.ok(result.links>0 && result.packedAssets>100);
 assert.deepEqual([...result.failedUses,...result.errors,...errors,...online],[]);
 await page.screenshot({path:path.join(out,"offline-fight.jpg"),quality:90});
 const hash=createHash("sha256");for await(const data of createReadStream(file))hash.update(data);
 const publishedFile=await fs.stat(file);
 assert.ok(openedFile.ino===publishedFile.ino && openedFile.mtimeMs===publishedFile.mtimeMs && openedFile.size===publishedFile.size,
   "Offline package changed during gameplay. Reopen the published file and repeat.");
 result.sha256=hash.digest("hex");result.bytes=publishedFile.size;
 await fs.writeFile(path.join(out,"offline.json"),JSON.stringify(result,null,2)+"\n");console.log(result);
}finally{await browser.close();}
