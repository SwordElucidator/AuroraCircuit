import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {zipSync,strToU8} from "three/addons/libs/fflate.module.js";
import {checkOwnership,loadOfficialPackages} from "../web/fighter-packages.js";
import {importArchive} from "../web/ex-packages.js";
import {prepare} from "../web/combat.js";
const root=new URL("../",import.meta.url);
const json=async path=>JSON.parse(await readFile(new URL(path,root)));
const manifest=(id,fighters)=>({format:1,id,name:id,version:"1",fighters});
test("bare fighter codes remain unique even across disabled packages; only their owner may reuse them on update",()=>{
  const base={...manifest("base",["rin"]),official:true}, ex={...manifest("harbor",["tide"]),enabled:false};
  for (const testCase of [manifest("base",["other"]),manifest("new",["rin"]),manifest("new",["tide"]),manifest("new",["wave","wave"]),manifest("new",["Rin"]),manifest("new",["random"])])
    assert.throws(()=>checkOwnership(testCase,[base,ex],true));
  assert.doesNotThrow(()=>checkOwnership(manifest("harbor",["tide","beacon"]),[base,ex],true));
});
test("the installed base package reproduces all 15 original combat definitions, including Lily's alternate form",async()=>{
  const [base]=await loadOfficialPackages(json),raw=await json("assets/game-data.json");
  const roster=Object.fromEntries(base.entries.map(f=>[f.id,f.definition]));
  assert.equal(base.fighters.length,15);
  assert.deepEqual(prepare({...raw,roster},{legacyRoster:false}).roster,prepare(raw).roster);
  assert.ok(base.entries.find(f=>f.id==="mecha_s").assets.altModel);
});
test("ZIP import rejects missing local assets, duplicate codes and fractional startup frames before install",async()=>{
  const path="港湾社/";
  const files={};
  const put=(key,obj)=>{files[path+key]=strToU8(JSON.stringify(obj));};
  const read=()=>importArchive(new Blob([zipSync(files)]));
  put("package.json",manifest("harbor",["tide","tide"]));
  await assert.rejects(read(),/包内角色代号重复/);
  put("package.json",manifest("harbor",["tide"]));
  put("fighters/tide/fighter.json",{id:"tide",name:"Tide",combat:"moves.json",assets:{standard:"model.glb",card:"card.webp"}});
  put("fighters/tide/moves.json",{style:"rifle",moves:{main_shot:{startup_ticks:1.5}}});
  await assert.rejects(read(),/startup_ticks/);
  put("fighters/tide/moves.json",{style:"rifle"});
  await assert.rejects(read(),/缺少文件.*model.glb/);
});
