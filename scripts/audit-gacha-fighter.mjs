// Verify the current stage capture, decoded voice, memory and both release packages.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createReadStream} from "node:fs";
import {readFile,writeFile} from "node:fs/promises";
import {createInterface} from "node:readline";
import {gunzipSync} from "node:zlib";

const base=new URL("../",import.meta.url);
const phantom=process.argv.includes("--sylvie");
const id=phantom?"sylvie":"noel",pilot=phantom?"Sylvie · 希尔薇":"Noel · 诺艾尔";
const proof=new URL("media/rsi-"+id+"/",base);
const read=p=>readFile(new URL(p,proof));
const json=async p=>JSON.parse(await read(p));
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const result={timings:{},backends:{},releases:{},assets:{}};
const failed=[];
function timing(name,intervals,gpu){
  for(const values of [intervals,gpu]){
    assert.equal(values.length,360);
    assert.ok(values.every(x=>Number.isFinite(x)&&(values===intervals?x>0:x>=0)),name);
  }
  const fps=(360000/intervals.reduce((a,b)=>a+b)).toFixed(2);
  const rafMax=Math.max(...intervals),gpuP95=[...gpu].sort((a,b)=>a-b)[341];
  result.timings[name]={fps,rafMax,gpuP95};
  if(fps!=="60.00" || rafMax>=20 || gpuP95>=1000/60)failed.push(name);
}
const topo=await json("model/topology.json");
if(phantom){
  assert.equal(topo.sourceVertices,937585);assert.equal(topo.sourceTriangles,1875386);
  for(const part of [topo.body,topo.spear]){
    assert.equal(part.components.reduce((sum,c)=>sum+c.triangles,0),part.triangles);
    for(const component of [part,...part.components])assert.deepEqual([component.openEdges,component.nonManifold],[0,0]);
  }
  assert.ok(topo.body.triangles>=280000 && topo.body.triangles<=480000);
  const reg=await json("model/registration.json");assert.equal(Object.keys(reg.bones).length,24);
  assert.ok(reg.roundTripMeters.max<.000012);result.topology=topo;result.roundTripMeters=reg.roundTripMeters;result.rawReverseDqsMeters=reg.rawReverseDqsMeters;
  const audio=await json("audio-qc.json");
  const peak=Math.max(...Object.values(audio.cues).map(c=>c.peak));
  assert.ok(audio.cue_count>=38 && audio.onset_absolute_ms.max<4 && peak<.999);
  assert.deepEqual([audio.overlaps,audio.onset_undetected,audio.silent.length,audio.clipped.length],[0,0,0,0]);
  const voices=await json("voice-comparison.json"),readings=await json("voice-readings.json");
  const declared=JSON.parse(await readFile(new URL("scripts/audio/roster-lines.json",base)))[id];
  assert.deepEqual(Object.keys(readings.takes).sort(),Object.keys(declared.lines).sort());
  for(const [cue,line] of Object.entries(readings.takes)){
    assert.equal(line.spoken,declared.tts_lines[cue]);assert.equal(line.authored,declared.lines[cue]);
  }
  result.audio={voice:declared.voice,model:declared.model_id,voiceLines:Object.keys(readings.takes).length,cues:audio.cue_count,peak,maxOnsetMs:audio.onset_absolute_ms.max,overlaps:0,
    sylvieMedianF0Hz:voices.cast.sylvie.medianF0Hz,noelMedianF0Hz:voices.cast.noel.medianF0Hz};
}else{
  assert.equal(topo.joints,24);assert.ok(topo.triangles>=70000 && topo.triangles<=160000);
  const components=[...Object.values(topo.body),...Object.values(topo.rapier)];
  assert.equal(components.length,210);assert.ok(components.every(c=>c.openEdges===0));
  const audio=await json("audio.json");
  assert.equal(audio.slices,37);assert.ok(audio.peak<.999 && audio.maxOnsetMs<4);assert.equal(audio.overlaps,0);
}
for(const [folder,mode,limit] of [["faces","face-audit",0],["faces/gl1-8","face-compat8",8],["faces/gl1-16","face-compat16",16]]){
  assert.deepEqual(await json(folder+"/"+mode+"-errors.json"),[]);
  const frames=await json(folder+"/frames.json");assert.ok(frames.some(r=>r.name===id+"-face"));
  for(const r of frames){
    assert.equal(r.id,id);assert.equal(r.glError,0);assert.equal(r.failed,0);
    if(limit){assert.equal(r.attributeLimit,limit);assert.ok(r.maxAttributeLocation<limit && r.maxSceneAttributes<=limit);}
    else{
      for(const keys of [["neutral","blink","fierce","smile","hurt"],["sun-65","sun-25","sun25","sun65"],["left","right","high","low"]]){
        const hashes=await Promise.all(keys.map(async k=>{
          const png=await read("faces/studies/"+r.name+"/"+k+".png");
          assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1920,1080]);return hash(png);
        }));
        assert.equal(new Set(hashes).size,keys.length);
      }
    }
  }
}
const takes=await json("scenes/takes.json");assert.deepEqual(takes.errors,[]);
if(phantom){
  const [orbit]=await json("faces/orbit/frames.json");
  assert.deepEqual(await json("faces/orbit/face-orbit-errors.json"),[]);
  assert.deepEqual([orbit.id,orbit.failed,orbit.glError],[id,0,0]);
  const orbitHashes=[];
  for(const angle of [-135,-90,90,135,180]){
    const png=await read("faces/orbit/studies/"+id+"-face/yaw"+angle+".png");
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1920,1080]);
    orbitHashes.push(hash(png));
  }
  assert.equal(new Set(orbitHashes).size,5);
  result.orbit={angles:[-135,-90,90,135,180],sha256:orbitHashes};
  assert.ok(takes.frames.light.light>0 && takes.frames.bird.variant==="mirageBird");
  assert.ok(takes.frames["shield-block"].contact.events.includes("wardImpact"));
  assert.ok(takes.frames["ultimate-fire"].branch==="finish");
  assert.ok(takes.frames["ultimate-fire"].gripErrorM<.001,"support hand left the pommel");
  result.finisherGripErrorMeters=takes.frames["ultimate-fire"].gripErrorM;
}else{
  assert.ok(takes.frames.mepe.echoes>0);
  assert.deepEqual(takes.frames["mepe-tracking"].locks,{before:true,old:false,fresh:false,after:true});
  assert.ok(takes.frames["spin-block"].contact.blocked && takes.frames["spin-block"].contact.retained);
  assert.ok(takes.frames["vsbr-penetration"].hp<1620);
}
assert.ok(takes.frames["ultimate-close"].age<10 && takes.frames["ultimate-card"].age>=10);
for(const size of ["wide","narrow"]){
  const m=takes.frames["mvp-"+size];assert.equal(m.text,pilot);
  assert.equal(m.lines,1);assert.ok(m.scroll<=m.width+1);
}
for(const [name,dir,slots] of [["WebGL2","",16],["WebGL1-16","gl1-16/",16],["WebGL1-8","gl1-8/",8]]){
  const log=await json("memory/"+dir+"memory-after.json");
  assert.deepEqual(log.errors,[]);
  const rows=[...log.rows,...log.direct,...log.tiers];
  assert.ok(rows.every(r=>r.gl===0 && r.failedLinks===0 && !r.lost && r.slots===slots && r.backend.includes(name==="WebGL2"?"WebGL 2":"WebGL 1")));
  const mirrors=log.rows.filter(r=>r.tag===id),reset=rows.filter(r=>r.tag==="reset");
  assert.equal(mirrors.length,2);assert.ok(mirrors.every(r=>r.cache.length===1));
  assert.ok(phantom ? reset.length===17 : [15,17].includes(reset.length));assert.ok(reset.every(r=>r.textures===2 && r.buffers===4 && r.textureStorageBytes===73728 && r.bufferStorageBytes===140 && !r.cache.length));
  result.backends[name]={mirrorMatches:mirrors.length,cleanResets:reset.length,textures:2,buffers:4,textureBytes:reset[0].textureStorageBytes,bufferBytes:reset[0].bufferStorageBytes};
}
for(const kind of phantom ? ["offline","static","static-gl1-16","static-gl1-8"] : ["offline","static"]){
  const [r]=await json("release/"+kind+"-routes.json");
  assert.deepEqual(r.phases,["1","2","3"]);assert.equal(r.featured,pilot);
  for(const key of ["ready","sortie","hero","card","finish",...(phantom?["bash","phantom"]:["vsbr","mepe"]),"ultimate","finisherCard"])assert.equal(r[key],true,key);
  for(const key of ["errors","external","failed"])assert.deepEqual(r[key],[]);
  assert.equal(r.glError,0);assert.equal(r.lost,false);result.releases[kind]=true;
}
const [portrait]=await json("performance/portrait/frames.json");
assert.equal(portrait.id,id);assert.deepEqual(portrait.viewport,[1920,1080]);
assert.deepEqual(await json("performance/portrait/face-profile-errors.json"),[]);
timing("portrait",portrait.perf.intervals,portrait.perf.gpu);
for(const [group,mode] of [["battle","bench1080"],["four","bench-highpoly"]]){
  assert.deepEqual(await json("performance/"+group+"/"+mode+"-errors.json"),[]);
  const rows=await json("performance/"+group+"/performance-1080.json");
  assert.deepEqual(rows.map(r=>r.scenario),group==="four"?["four"]:["beams","crossfire","four"]);
  for(const r of rows){
    assert.ok(r.fighters.includes(id));if(phantom && group==="four")assert.deepEqual([...r.fighters].sort(),["mecha_s","noel","polearm_z","sylvie"]);assert.equal(r.glError,0);assert.equal(r.contextLost,false);
    assert.deepEqual(r.viewport,[1920,1080]);assert.deepEqual([r.width,r.height],r.viewport);
    timing(group+"/"+r.scenario,r.frameIntervalsMs,r.gpuSamples);
  }
}
const cine=await json("performance/cinematic/cinematic-timings.json");assert.deepEqual(cine.errors,[]);
for(const r of cine.rows){assert.deepEqual([r.width,r.height],[1920,1080]);assert.equal(r.glError,0);timing(r.name,r.intervals,r.gpu);}
const members=["fighters/noel.glb","fighters/noel.lod","fighters/noel.weave","selection/noel.webp","selection/full/noel.webp","selection/cards/noel.webp","audio/cast/noel.mp3","audio/cast/noel.json",
  ...["main_shot","charge_shot","sub_shot","special_shot","melee","special_melee"].map(k=>"skin/ui/skills/noel-"+k+".webp")].map(n=>"assets/"+n.replaceAll("noel",id));
const html=new URL("Aurora Circuit.html",base);
const matched=new Set();
for await(const line of createInterface({input:createReadStream(html),crlfDelay:Infinity})){
  const head=line.indexOf('data-packed="assets/');
  if(head<0)continue;
  const start=head+'data-packed="'.length,end=line.indexOf('"',start),name=line.slice(start,end);
  if(!members.includes(name))continue;
  const bytes=gunzipSync(Buffer.from(line.slice(end+2,line.indexOf("</script>",end)),"base64"));
  const digest=hash(bytes);
  assert.equal(hash(await readFile(new URL("dist/"+name,base))),digest,name+" offline vs dist");
  const original=await readFile(new URL(name,base)),source=hash(original);
  if(name.endsWith(".glb")){
    // package.mjs embeds nibble-packed baked ambient occlusion into JSON only.
    const split=file=>{const end=20+file.readUInt32LE(12);return [JSON.parse(file.subarray(20,end)),file.subarray(end)];};
    const [authored,raw]=split(original),[shipped,packed]=split(bytes);
    const prim=shipped.meshes[0].primitives[0];
    assert.equal(Buffer.from(prim.extras.cavityPairsV1,"base64").length,Math.ceil(shipped.accessors[prim.attributes.POSITION].count/2));
    delete prim.extras.cavityPairsV1;
    assert.deepEqual(authored,shipped);assert.equal(hash(raw),hash(packed));
  }else assert.equal(source,digest,name+" source vs dist");
  result.assets[name]={bytes:bytes.length,sourceSha256:source,sha256:digest};matched.add(name);
}
assert.equal(matched.size,members.length);
const htmlHash=createHash("sha256");for await(const block of createReadStream(html))htmlHash.update(block);
result.offlineSha256=htmlHash.digest("hex");
if(phantom){
  for(const n of ["geometry","model/grips","rig-poses","sylvie-face","sylvie-sail-face","lobby","selection/matte-proof","loading","sortie-gear","hero"]){
    const photo=await read(n+".jpg");assert.equal(photo.readUInt16BE(),0xffd8);(result.galleries??={})[n]=hash(photo);
  }
  const test=String(await read("tests.txt"));assert.match(test,/^# fail 0$/m);assert.match(test,/^# skipped 0$/m);
  result.tests={passed:Number(test.match(/^# pass (\d+)$/m)[1]),fail:0,skipped:0};
  const {prepare}=await import("../web/combat.js");
  const pilots=Object.values(prepare(JSON.parse(await readFile(new URL("assets/game-data.json",base)))).roster);
  const kits=pilots.flatMap(p=>p.has_mecha_form?[p.moves,p.mecha]:[p.moves]);
  result.roster={pilots:pilots.length,forms:kits.length,baseMoves:kits.reduce((n,k)=>n+Object.keys(k).length,0)};
  assert.deepEqual(result.roster,{pilots:14,forms:15,baseMoves:120});
}result.failedTimings=failed;
await writeFile(new URL("gates.json",proof),JSON.stringify(result,null,2)+"\n");
assert.deepEqual(failed,[],"360-frame budget");
console.log(pilot,"passed",Object.keys(result.timings).length,"frame-time runs and",matched.size,"packaged asset comparisons.");
