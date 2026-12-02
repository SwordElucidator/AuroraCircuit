import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {chromium} from "playwright";
import {reviewPage} from "./ui/shot-review-match.mjs";
import {driver} from "./ui/shot-benchmark-match.mjs";
const [before,after,out="media/gameplay/shot-expansion/gpu"]=process.argv.slice(2);
await fs.mkdir(out,{recursive:true});
const launch={channel:"chrome",args:["--use-angle=metal","--enable-gpu","--enable-webgl-developer-extensions","--mute-audio","--disable-background-timer-throttling","--disable-renderer-backgrounding"]};
const quantile=(a,q)=>[...a].sort((a,b)=>a-b)[Math.ceil(a.length*q)-1];
const rounds=Number(process.env.SHOT_GPU_PAIRS||3);
const separateProcesses=process.env.SHOT_GPU_SEPARATE==="1";
const pairedFrames=process.env.SHOT_GPU_PAIRED_FRAMES==="1";
assert.ok(!(pairedFrames && separateProcesses),"Frame pairs need the same GPU process");
const cards=[["sylvie","chloe","caster_a","mecha_s"],["meridian","yura","polearm_z","suzune"]];
for(const [width,height] of [[1280,720],[1920,1080]])for(const [idx,pilots] of cards.entries()){
 const key=height+"-"+["volley","mixed"][idx];
 if(process.env.SHOT_GPU_ONLY && !key.includes(process.env.SHOT_GPU_ONLY))continue;
 const rows=[],cache=[];
 const browsers=separateProcesses ? [] : [await chromium.launch(launch)];
 try{
   // The two tabs share one GPU process. Reverse the tab creation order across scenarios.
   const createOrder=separateProcesses || (idx+(height===720?0:1))%2 ? [0,1] : [1,0];
   for(const i of createOrder){
     const browser=separateProcesses ? await chromium.launch(launch) : browsers[0];
     if(separateProcesses)browsers.push(browser);
     const {page,errors}=await reviewPage(browser,[before,after][i],driver,{width,height:height+69});
     cache[i]={page,errors};
     if(!separateProcesses)await page.bringToFront();
     await page.evaluate(ids=>shotBlock(ids,false),pilots);
   }
   const frames=new Map();
   let firstVersion=0;
   if(pairedFrames){
     for(const [version,{page}] of cache.entries()){
       await page.exposeFunction("nextGPUFrame",t=>new Promise(resolve=>{
         const ready=frames.get(t) || [];
         frames.set(t,ready);ready[version]=resolve;
         if(ready[0] && ready[1])ready[(t+firstVersion)%2]();
       }));
       await page.exposeFunction("completedGPUFrame",t=>{
         if(version===(t+firstVersion)%2)frames.get(t)[1-version]();
         else frames.delete(t);
       });
     }
   }
   for(let pair=0;pair<rounds;pair++){
     firstVersion=pair%2;
     const paired=pairedFrames ? await Promise.all(cache.map(({page})=>page.evaluate(ids=>shotBlock(ids,true),pilots))) : null;
     const order=pair%2?[1,0]:[0,1];
     for(const i of order){
       const {page,errors}=cache[i];
       if(!separateProcesses && !pairedFrames)await page.bringToFront();
       const row=paired ? paired[i] : await page.evaluate(ids=>shotBlock(ids,true),pilots);row.version=i?"after":"before";row.pair=pair;
       assert.deepEqual(row.size,[width,height]);assert.equal(row.gl,0);assert.equal(row.seats,4);assert.deepEqual(errors,[]);
       assert.ok(row.values.every(v=>v>0) && Math.max(...row.active)>=3);
       row.p95=quantile(row.values,.95);rows.push(row);
       console.log(key,pair,row.version,row.p95.toFixed(3),Math.max(...row.active),Object.keys(row.kinds).length);
       if(pair===0 && i)await page.screenshot({path:path.join(out,key+".jpg"),quality:88});
     }
   }
   const result={key,pilots,rounds,pairedFrames,tabCreationOrder:createOrder,gpuProcess:separateProcesses?"separate":"shared",rows,summary:{}};
   for(const version of ["before","after"]){
     const samples=rows.filter(r=>r.version===version),ms=samples.flatMap(r=>r.values);
     result.summary[version]={frames:ms.length,p50:quantile(ms,.5),p95:quantile(ms,.95),blockP95:samples.map(r=>r.p95),
       drawP95:quantile(samples.flatMap(r=>r.calls),.95),trianglesP95:quantile(samples.flatMap(r=>r.tri),.95)};
   }
   for(let pair=0;pair<rounds;pair++){
     const [a,b]=rows.filter(r=>r.pair===pair);
     assert.deepEqual(a.active,b.active);assert.deepEqual(a.kinds,b.kinds);
   }
   await fs.writeFile(path.join(out,key+".json"),JSON.stringify(result)+"\n");
 }finally{for(const browser of browsers)await browser.close();}
}
