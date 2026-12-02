// Run the shipping match with a caller-controlled input clock. Snapshot only JS modules.
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import openGameHome from "./open-game-home.cjs";
export async function reviewPage(browser,root,driver,viewport={width:1280,height:720},seed){
  const page=await browser.newPage({viewport,deviceScaleFactor:1,locale:"zh-CN"});
  if(seed!==undefined)await page.addInitScript(n=>{
    Math.random=()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};
  },seed);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(/WebGLProgram: Shader Error|INVALID_OPERATION/.test(m.text()))errors.push(m.text());});
  await page.route("**/api/game-analytics*",r=>r.fulfill({status:204}));
  await page.route("**/web/**/*.js*",async r=>{
    const file=new URL(r.request().url()).pathname.slice(1);
    let source=await fs.readFile(path.resolve(root,file),"utf8");
    if(file==="web/main.js"){
      const ending=/requestAnimationFrame\(loop\);\s*$/;
      assert.match(source,ending);
      source=source.replace(ending,"")+"\n("+driver.toString()+")();";
    }
    await r.fulfill({contentType:"application/javascript",body:source});
  });
  await openGameHome(page,process.env.COMBAT_URL||"http://127.0.0.1:4219/");
  return {page,errors};
}
