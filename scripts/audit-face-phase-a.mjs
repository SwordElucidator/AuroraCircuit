// Fail on an absent fighter, an identical expression, a late RAF or a broken release route.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createReadStream} from "node:fs";
import {readFile,writeFile} from "node:fs/promises";

if(process.argv.includes("--noel") || process.argv.includes("--sylvie")){
  await import("./audit-gacha-fighter.mjs");
  process.exit(0);
}

const root=new URL("../media/rsi-face-highpoly/",import.meta.url);
const read=path=>readFile(new URL(path,root));
const json=async path=>JSON.parse(await read(path));
const pilots=["angel","chloe","eleanor","kaiden","knight","lily","melody","polearm","rin","selene","suzune","yukino","yura"].map(n=>n+"-face").sort();
const manifest={};
manifest.galleries={};
for(const gallery of ["face-closeup-comparison","sdf-light-sweep","expressions-sheet","angles-audit","roster-stages-comparison"]){
  const image=await read(gallery+".jpg");
  assert.equal(image.readUInt16BE(),0xffd8,gallery);
  assert.equal(image.readUInt16BE(image.length-2),0xffd9,gallery);
  manifest.galleries[gallery]=createHash("sha256").update(image).digest("hex");
}
for(const [dir,file,limit] of [
  ["final","face-audit",null],["verification/orbit","face-orbit",null],
  ["verification/webgl1-16","face-compat16",16],["verification/webgl1-8","face-compat8",8]
]){
  const frames=await json(dir+"/frames.json");
  assert.deepEqual(frames.map(r=>r.name).sort(),pilots);
  assert.deepEqual(await json(dir+"/"+file+"-errors.json"),[]);
  for(const r of frames){
    assert.equal(r.webgl2,limit===null);assert.equal(r.failed,0);assert.equal(r.glError,0);
    if(limit){assert.equal(r.attributeLimit,limit);assert.ok(r.maxSceneAttributes<=limit);assert.ok(Number.isInteger(r.maxAttributeLocation)&&r.maxAttributeLocation<limit);}
  }
  manifest[file]={fighters:frames.length,glErrors:0,linkErrors:0,pageOrConsoleErrors:0};
}
for(const p of pilots){
  for(const dir of ["before","final"]){
    const bytes=await read(dir+"/"+p+".png");
    assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[1600,900]);
  }
  for(const [dir,keys] of [
    ["verification/orbit",["yaw-135","yaw-90","yaw90","yaw135","yaw180"]],
    ["final",["left","right","low","high"]],
    ...(p==="angel-face"?[]:[["final",["neutral","blink","fierce","smile","hurt"]],["final",["sun-65","sun-25","sun25","sun65"]]])
  ]){
    const hashes=await Promise.all(keys.map(async key=>createHash("sha256").update(await read(dir+"/studies/"+p+"/"+key+".png")).digest("hex")));
    assert.equal(new Set(hashes).size,keys.length,p+" "+keys.join("/"));
  }
}
const budgetFailures=[];
function timing(name,intervals,gpu){
  assert.equal(intervals.length,360);assert.equal(gpu.length,360);
  assert.ok(intervals.every(x=>Number.isFinite(x)&&x>0),name+" RAF timer");
  assert.ok(gpu.every(x=>Number.isFinite(x)&&x>=0),name+" GPU timer");
  const fps=360000/intervals.reduce((s,x)=>s+x,0);
  const p95=gpu.slice().sort((a,b)=>a-b)[Math.ceil(.95*gpu.length)-1];
  const maxRafMs=Math.max(...intervals);
  const passed=fps.toFixed(2)==="60.00" && maxRafMs<20 && p95<1000/60;
  if(!passed)budgetFailures.push(name);
  return {fps:Number(fps.toFixed(2)),gpuP95Ms:p95,maxRafMs,passed};
}
manifest.timings={};
const portraits=await json("verification/portrait-final/frames.json");
assert.deepEqual(await json("verification/portrait-final/face-profile-errors.json"),[]);
assert.deepEqual(portraits.map(r=>r.name).sort(),pilots);
for(const r of portraits){
  assert.deepEqual(r.size,[1920,1080]);assert.equal(r.glError,0);assert.equal(r.failed,0);
  assert.deepEqual(r.viewport,[1920,1080]);
  manifest.timings[r.name]=timing(r.name,r.perf.intervals,r.perf.gpu);
}
for(const group of ["battle-final","four-highpoly"]){
  const mode=group==="four-highpoly"?"bench-highpoly":"bench1080";
  assert.deepEqual(await json("verification/"+group+"/"+mode+"-errors.json"),[]);
  const rows=await json("verification/"+group+"/performance-1080.json");
  assert.deepEqual(rows.map(r=>r.scenario),group==="four-highpoly"?["four"]:["beams","crossfire","four"]);
  for(const r of rows){
    assert.deepEqual([r.width,r.height],[1920,1080]);assert.equal(r.samples,360);
    assert.deepEqual(r.viewport,[1920,1080]);
    const key=group+"/"+r.scenario;manifest.timings[key]=timing(key,r.frameIntervalsMs,r.gpuSamples);
  }
}
for(const kind of ["static","offline"]){
  const runs=await json("verification/"+kind+"/checks.json");
  assert.deepEqual(runs.map(r=>r.id),["eleanor","polearm_z","chloe","pyro_f"]);
  for(const r of runs){
    assert.equal(r.offline,kind==="offline");assert.equal(r.glError,0);
    for(const k of ["errors","failed","external","unexpectedFiles"])assert.deepEqual(r[k],[]);
  }
  manifest[kind]=runs.length;
}
const hashes=await json("verification/release-hashes.json");
async function fingerprint(path){
  const digest=createHash("sha256");
  for await(const part of createReadStream(new URL("../"+path,import.meta.url)))digest.update(part);
  return digest.digest("hex");
}
for(const [file,r] of Object.entries(hashes.assets)){
  assert.equal(await fingerprint(file),r.source,file);
  assert.equal(await fingerprint("dist/"+file),r.dist,file);
  assert.ok(r.source===r.dist&&r.dist===r.offline,file);
}
// The HTML hash covers both the executable and every individually verified embedded member.
for(const [file,sha] of Object.entries(hashes.runtime))assert.equal(await fingerprint(file),sha,file);
manifest.identicalReleaseAssets=Object.keys(hashes.assets).length;
manifest.failedTimings=budgetFailures;
await writeFile(new URL("verification/gates.json",root),JSON.stringify(manifest,null,2)+"\n");
assert.deepEqual(budgetFailures,[],"360-frame performance gate");
console.log(Object.keys(manifest.timings).length,"360-frame runs passed at 1920 × 1080.");
