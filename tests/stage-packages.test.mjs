import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {zipSync,unzipSync,strToU8} from "three/addons/libs/fflate.module.js";
import {Vector3} from "three";
import {checkOwnership,loadOfficialPackages,mountPackages,packagePath} from "../web/fighter-packages.js";
import {checkStage,stagesIn} from "../web/stage-packages.js";
import {importArchive} from "../web/ex-packages.js";
import {battleSong,songInfo} from "../web/battle-music.js";
import {ArenaTerrain} from "../web/arena-terrain.js";
import {fetchOfficialCatalog} from "../web/online.js";

const root=new URL("../",import.meta.url), read=path=>readFile(new URL(path,root));
const official=await loadOfficialPackages(async path=>JSON.parse(await read(path)));
const archive=new Blob([await read("media/stage-packages/strait-ex.zip")]);
const ex=await importArchive(archive);
const [dock,coast]=ex.stageEntries;
test("official base and a portable, stage-only ZIP share one ownership registry",()=>{
  assert.equal(official[0].stages.length,8);
  assert.equal(official[0].fighters.length,15);
  assert.deepEqual(ex.fighters,[]);assert.equal(ex.stageEntries.length,2);
  assert.doesNotThrow(()=>checkOwnership({...ex,fighters:["strait_pilot"]},official));
  for (const pkg of [{...ex,stages:["tidal_lock"]},{...ex,stages:[dock.id,dock.id]},
    {...ex,stages:["constructor"]},{...ex,id:"base"}]) assert.throws(()=>checkOwnership(pkg,official,true));
  assert.throws(()=>checkOwnership({...ex,id:"other"},[...official,{...ex,enabled:false}]),/地图代号/);
  assert.doesNotThrow(()=>checkOwnership(ex,[...official,ex],true));
  assert.deepEqual(Object.keys(stagesIn([...official,{...ex,enabled:false}])),official.flatMap(p=>p.stages));
});
test("imported layouts drive collision, default soundtrack, custom media and clean unmount",()=>{
  const terrain=new ArenaTerrain().setStage(dock,dock.id);
  assert.equal(terrain.height(new Vector3(-8,5,-10),new Vector3(-8,5,-10)),3);
  assert.equal(terrain.height(new Vector3(0,5,0),new Vector3(0,5,0)),4.7);
  const withMusic={...dock,musicTitle:"海峡",assets:{...dock.assets,music:"opening.mp3",sky:"sky.webp"}};
  mountPackages([...official,{...ex,stageEntries:[withMusic,coast]}]);
  assert.equal(songInfo(battleSong(dock.id).track).title,"海峡");
  assert.equal(packagePath("assets/audio/stages/"+dock.id+".mp3"),dock.folder+"opening.mp3");
  assert.equal(battleSong(coast.id).track,battleSong(coast.theme).track);
  assert.equal(packagePath("assets/arena-previews/"+coast.id+".webp"),coast.folder+"preview.webp");
  assert.equal(packagePath("assets/sky/"+dock.id+"-compact.webp"),dock.folder+"sky.webp");
  assert.equal(packagePath("assets/sky/"+coast.id+"-reflection.webp"),packagePath("assets/sky/"+coast.theme+"-reflection.webp"));
  mountPackages(official);
  assert.equal(battleSong(dock.id).track,undefined);
  assert.equal(packagePath("assets/arena-previews/"+dock.id+".webp"),"assets/arena-previews/"+dock.id+".webp");
});
test("a map pack can place spawns and cover in square corners, up to the nearest edge",()=>{
  const {folder,...stage}=coast;
  const corner={...stage,radius:60,P1Spawn:[-52,0,-52],EnemySpawn:[52,0,52],
    cover:[[54,-54,12,12,3]],crossings:[],breakableCover:[]};
  assert.doesNotThrow(()=>checkStage(corner,coast.id));
  assert.throws(()=>checkStage({...corner,cover:[[54.1,-54,12,12,3]]},coast.id));
  assert.throws(()=>checkStage({...corner,EnemySpawn:[52,0,61]},coast.id));
});
test("ZIP rejects missing files and invalid geometry before any part of a pack is installed",async()=>{
  const {folder,...def}=coast;
  for (const values of [{theme:"unknown"},{radius:Infinity},{cover:[[0,0,-1,2,2]]},{crossings:[[0,0,4,4,4,0]]},
    {cover:[[def.P1Spawn[0],def.P1Spawn[2],3,4,1]]},{palette:["red"]},{arena_radius:999},{assets:{preview:"../preview.webp"}}])
    assert.throws(()=>checkStage({...def,...values},coast.id));
  const zip=unzipSync(new Uint8Array(await archive.arrayBuffer())), key="stages/"+coast.id+"/";
  zip[key+"stage.json"]=strToU8(JSON.stringify({...def,assets:{preview:"missing.webp"}}));
  await assert.rejects(importArchive(new Blob([zipSync(zip)])),/缺少文件/);
});
test("an online client rejects a changed or missing stage list even if the server repeats the old digest",async t=>{
  const p={id:"base",version:"1",digest:"abc",fighters:["rin"],stages:["tidal_lock"]},local={packages:[p]};
  t.mock.method(globalThis,"fetch"); globalThis.document={querySelector:()=>({content:"https://example.test"})};
  t.after(()=>delete globalThis.document);
  for (const stages of [["strait_shipyard"],undefined,["tidal_lock"]]) {
    fetch.mock.mockImplementation(async()=>Response.json({revision:"abc",packages:[{...p,stages}]}));
    if (stages?.[0]==="tidal_lock") assert.deepEqual((await fetchOfficialCatalog(local)).packages,local.packages);
    else await assert.rejects(fetchOfficialCatalog(local),/官方内容包/);
  }
});


test("a mixed archive installs both real fighter definitions and all its map materials together",async()=>{
  const fighterFiles=unzipSync(await read("media/fighter-packages/harbor-ex.zip"));
  const mapFiles=unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const manifestPath=Object.keys(fighterFiles).find(key=>key.endsWith("package.json"));
  const prefix=manifestPath.slice(0,-"package.json".length);
  const manifest=JSON.parse(new TextDecoder().decode(fighterFiles[manifestPath]));
  manifest.stages=ex.stages;
  fighterFiles[manifestPath]=strToU8(JSON.stringify(manifest));
  for (const [name,bytes] of Object.entries(mapFiles)) if (name.startsWith("stages/")) fighterFiles[prefix+name]=bytes;
  const mixed=await importArchive(new Blob([zipSync(fighterFiles,{level:0})]));
  assert.deepEqual(mixed.stageEntries.map(s=>s.id),ex.stages);
  assert.deepEqual(mixed.entries.map(f=>f.id),manifest.fighters);
  checkOwnership(mixed,official);
});
