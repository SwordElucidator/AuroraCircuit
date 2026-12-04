import {checkManifest, checkFighter, checkPath, checkLabel, checkOwnership} from "./fighter-packages.js";

import {checkStage} from "./stage-packages.js";

const MiB = 1024 * 1024;
const decoder = new TextDecoder("utf-8",{fatal:true});
const crcTable = Uint32Array.from({length:256},(_,i)=>{
  for (let n=0;n<8;n++) i = (i>>>1) ^ ((i&1) ? 0xedb88320 : 0);
  return i>>>0;
});
function crc32(bytes) {
  let value = -1;
  for (const byte of bytes) value = crcTable[(value^byte)&255] ^ (value>>>8);
  return (value^-1)>>>0;
}

// Read one ZIP member at a time. Check actual inflated bytes before retaining chunks.
async function zipFiles(zip) {
  if (zip.size < 22 || zip.size > 768*MiB) throw Error("ZIP 大小无效");
  const tail = new DataView(await zip.slice(Math.max(0,zip.size-65557)).arrayBuffer());
  let end = tail.byteLength-22;
  while (end>=0 && (tail.getUint32(end,true)!==0x06054b50 || end+22+tail.getUint16(end+20,true)!==tail.byteLength)) end--;
  if (end<0 || tail.getUint32(end+4,true)!==0) throw Error("ZIP 目录无效");
  const count=tail.getUint16(end+10,true), offset=tail.getUint32(end+16,true), size=tail.getUint32(end+12,true);
  if (count>4096 || size>4*MiB || offset+size>zip.size-22) throw Error("ZIP 目录过大");
  const directory = new Uint8Array(await zip.slice(offset,offset+size).arrayBuffer()), dir=new DataView(directory.buffer);
  const files=new Map();
  let cursor=0,total=0;
  for (let i=0;i<count;i++) {
    if (cursor+46>size || dir.getUint32(cursor,true)!==0x02014b50) throw Error("ZIP 目录损坏");
    const u16 = n=>dir.getUint16(cursor+n,true), u32=n=>dir.getUint32(cursor+n,true);
    const length=u16(28),flags=u16(8),method=u16(10),crc=u32(16),packed=u32(20),bytes=u32(24),start=u32(42);
    const next=cursor+46+length+u16(30)+u16(32);
    if (next>size || start+30+packed>offset || (flags&1) || ![0,8].includes(method)) throw Error("不支持的 ZIP 条目");
    const name=decoder.decode(directory.subarray(cursor+46,cursor+46+length));
    cursor=next;
    if (name.endsWith("/") || name.startsWith("__MACOSX/") || name.split("/").includes(".DS_Store")) continue;
    checkPath(name);
    total+=bytes;
    if (files.has(name) || bytes>256*MiB || total>1024*MiB) throw Error("ZIP 条目重复或过大 · "+name);
    files.set(name,{start,packed,bytes,method,crc});
  }
  if (cursor!==size) throw Error("ZIP 目录长度无效");
  async function read(name) {
    const member=files.get(name);
    if (!member) throw Error("缺少文件 · "+name);
    const {start,packed,bytes,method,crc}=member;
    const header=new DataView(await zip.slice(start,start+30).arrayBuffer());
    const from=start+30+header.getUint16(26,true)+header.getUint16(28,true);
    if (header.getUint32(0,true)!==0x04034b50 || from+packed>offset) throw Error("ZIP 文件头损坏 · "+name);
    let block=zip.slice(from,from+packed);
    if (method===8) {
      const reader=block.stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
      const chunks=[];
      let used=0;
      for (;;) {
        const {value,done}=await reader.read();
        if (done) break;
        used+=value.byteLength;
        if (used>bytes) { await reader.cancel(); throw Error("解压大小不符 · "+name); }
        chunks.push(value);
      }
      block=new Blob(chunks);
    }
    if (block.size!==bytes || crc32(new Uint8Array(await block.arrayBuffer()))!==crc) throw Error("文件校验失败 · "+name);
    return block;
  }
  return {files,read};
}

const moveSlots = ["main_shot","charge_shot","sub_shot","special_shot","melee","melee_2","melee_3","special_melee"];
const moveFields = ["damage","down_value","startup_ticks","active_ticks","recovery_ticks","cooldown_ticks",
  "ammo_max","ammo_recover_ticks","projectile_speed_mps","projectile_range_m","red_lock_range_m"];
const statFields = ["cost","hp_max","boost_max","move_speed_ground","move_speed_air"];
export const styles = {rifle:"pyro_f",transform:"mecha_s"};
function readNumbers(obj,fields,min) {
  for (const [key,value] of Object.entries(obj)) {
    const integral=key.endsWith("_ticks") || ["cost","hp_max","boost_max","damage","down_value","ammo_max"].includes(key);
    if (!fields.includes(key) || !Number.isFinite(value) || (integral && !Number.isInteger(value)) ||
        value<min || value>10000 || (["active_ticks","startup_ticks"].includes(key) && value<1))
      throw Error("战斗参数无效 · "+key);
  }
}
function checkCombat(combat,entry) {
  if (!Object.hasOwn(styles,combat.style)) throw Error("未知的战斗模板 · "+combat.style);
  const form = combat.style==="transform";
  if (form && !entry.assets.altModel) throw Error("变身角色缺少 altModel · "+entry.id);
  if (!form && (entry.assets.altModel || combat.mecha)) throw Error("角色形态与模板不符 · "+entry.id);
  for (const key of Object.keys(combat))
    if (!["style","stats","moves","mecha"].includes(key)) throw Error("未知的战斗字段 · "+key);
  readNumbers(combat.stats??{},statFields,0.01);
  if (combat.stats?.cost && ![2000,2500,3000].includes(combat.stats.cost)) throw Error("COST 无效");
  for (const kit of [combat.moves,combat.mecha]) for (const [slot,values] of Object.entries(kit??{})) {
    if (!moveSlots.includes(slot)) throw Error("招式槽无效 · "+slot);
    readNumbers(values,moveFields,0);
  }
}
export function createExDefinition(entry,officialRoster) {
  const {combat,id,name} = entry;
  const behaviorId = styles[combat.style];
  const def = structuredClone(officialRoster[behaviorId]);
  Object.assign(def,combat.stats,{character_id:id,display_name:name,behaviorId});
  for (const type of ["moves","mecha"]) for (const [key,values] of Object.entries(combat[type]??{}))
    Object.assign(def[type][key],values);
  if (def.has_mecha_form) {
    for (const move of Object.values(def.moves)) move.audioForm=id;
    for (const move of Object.values(def.mecha)) move.audioForm=entry.assets.altVoice ? id+"/alt" : id;
  }
  return def;
}

async function embeddedModel(blob) {
  const header=new DataView(await blob.slice(0,20).arrayBuffer());
  if (header.byteLength!==20 || header.getUint32(0,true)!==0x46546c67 || header.getUint32(4,true)!==2 ||
      header.getUint32(8,true)!==blob.size || header.getUint32(16,true)!==0x4e4f534a) throw Error("GLB 文件头无效");
  const len=header.getUint32(12,true);
  if (len>32*MiB || len+20>blob.size) throw Error("GLB 目录过大");
  const doc=JSON.parse(await blob.slice(20,20+len).text());
  if ([...(doc.images??[]),...(doc.buffers??[])].some(item=>item.uri!=null))
    throw Error("GLB 的贴图和缓冲区必须内嵌");
  if (!doc.meshes?.length) throw Error("GLB 缺少网格");
  return doc;
}

async function checkModel(blob,alt,style) {
  const doc=await embeddedModel(blob);
  if (!doc.skins?.length) throw Error("GLB 缺少蒙皮或网格");
  const names=new Set((doc.nodes??[]).map(n=>n.name));
  if (alt && !["IronAngel","IronAngelDistant",...["Left","Right"].flatMap(side=>
    ["Binder","Outlet","Muzzle"].map(part=>side+part))].every(k=>names.has(k))) throw Error("变身模型不符合 Iron Angel 骨架");
  const bones=["Hips","Head","Spine01",...["Left","Right"].flatMap(side=>
    ["Arm","ForeArm","Hand","UpLeg","Leg","Foot"].map(part=>side+part))];
  if (!alt && style==="rifle") bones.push("neck");
  for (const bone of bones) if (!names.has(bone)) throw Error("模型缺少骨骼 · "+bone);
}

async function checkWebp(blob,path) {
  const header = await blob.slice(0,12).arrayBuffer();
  if (header.byteLength<12 || decoder.decode(header.slice(0,4))!=="RIFF" || decoder.decode(header.slice(8,12))!=="WEBP")
    throw Error("无效的 WebP · "+path);
}
export async function importArchive(zip) {
  const {files,read}=await zipFiles(zip);
  const roots=[...files.keys()].filter(k=>/^(?:[^/]+\/)?package\.json$/.test(k));
  if (roots.length!==1) throw Error("ZIP 需要唯一的 package.json");
  const prefix=roots[0].slice(0,-12);
  const json=async path=>{
    if ((files.get(path)?.bytes??0)>4*MiB) throw Error("JSON 文件过大 · "+path);
    return JSON.parse(await (await read(path)).text());
  };
  const pkg=await json(roots[0]);
  checkManifest(pkg);
  const entries=[], blobs={};
  for (const id of pkg.fighters ?? []) {
    const folder="fighters/"+id+"/";
    const entry=await json(prefix+folder+"fighter.json");
    checkFighter(entry,id);
    checkLabel(entry.name);
    const combat=await json(prefix+folder+entry.combat);
    checkCombat(combat,entry);
    for (const [role,file] of [...Object.entries(entry.assets),...Object.entries(entry.icons??{}),...Object.entries(entry.altIcons??{})]) {
      const path=folder+file;
      const blob=blobs[path] ?? await read(prefix+path);
      if (file.endsWith(".glb")) await checkModel(blob,role==="altModel",combat.style);
      if (file.endsWith(".json")) {
        const cues=JSON.parse(await blob.text());
        if (!cues || Array.isArray(cues) || typeof cues!=="object" || Object.values(cues).some(cue=>
          !Array.isArray(cue) || cue.length!==2 || !cue.every(Number.isFinite) || cue[0]<0 || cue[1]<=0))
          throw Error("声音时间索引无效 · "+path);
      }
      if (file.endsWith(".webp")) await checkWebp(blob,path);
      const mime={glb:"model/gltf-binary",webp:"image/webp",json:"application/json",wav:"audio/wav",mp3:"audio/mpeg"};
      blobs[path]=blob.slice(0,blob.size,mime[file.split(".").pop()]);
    }
    entries.push({id,name:entry.name,assets:entry.assets,icons:entry.icons,altIcons:entry.altIcons,combat,folder:"ex/"+pkg.id+"/"+folder});
  }
  const stageEntries=[];
  for (const id of pkg.stages ?? []) {
    const folder="stages/"+id+"/";
    const stage=await json(prefix+folder+"stage.json");
    checkStage(stage,id);
    for (const [role,file] of Object.entries(stage.assets)) {
      const path=folder+file;
      if (blobs[path]) continue;
      const blob=await read(prefix+path);
      if (role==="music") {
        const h=new Uint8Array(await blob.slice(0,3).arrayBuffer());
        if (!(h[0]===0x49 && h[1]===0x44 && h[2]===0x33) && !(h[0]===0xff && (h[1]&0xe0)===0xe0))
          throw Error("无效的 MP3 · "+path);
      } else if (role==="landmark") await embeddedModel(blob);
      else await checkWebp(blob,path);
      blobs[path]=blob.slice(0,blob.size,role==="music"?"audio/mpeg":role==="landmark"?"model/gltf-binary":"image/webp");
    }
    stageEntries.push({...stage,folder:"ex/"+pkg.id+"/"+folder});
  }
  return {id:pkg.id,name:pkg.name,version:pkg.version,format:1,fighters:pkg.fighters??[],stages:pkg.stages??[],
    enabled:true,official:false,entries,stageEntries,blobs,zip,installation:crypto.randomUUID?.() ?? String(Date.now()+Math.random())};
}

let connection;
function database() {
  if (!connection) connection=new Promise((resolve,reject)=>{
    const request=indexedDB.open("aurora-fighter-packages",2);
    request.onupgradeneeded=event=>{
      const store=event.oldVersion===0 ? request.result.createObjectStore("packages",{keyPath:"id"})
        : request.transaction.objectStore("packages");
      if (event.oldVersion===0) store.createIndex("fighterCodes","fighters",{unique:true,multiEntry:true});
      store.createIndex("stageCodes","stages",{unique:true,multiEntry:true});
    };
    let blocked=false;
    request.onblocked=()=>{blocked=true;reject(Error("请关闭旧版游戏页面并刷新以升级内容包存储"));};
    request.onsuccess=()=>{
      const db=request.result;
      if (blocked) {db.close();return;}
      db.onversionchange=()=>{db.close();connection=null;};
      resolve(db);
    };
    request.onerror=()=>reject(request.error);
  }).catch(error=>{ connection=null; throw error; });
  return connection;
}
export async function installedPackages() {
  const db=await database();
  return new Promise((resolve,reject)=>{
    const req=db.transaction("packages").objectStore("packages").getAll();
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
  });
}
export async function changePackage(action,id,official,incoming,expected) {
  // Only the IndexedDB copy can be removed after a bundled release reserves its ID.
  if (official.some(p=>p.id===id) && !(action==="remove" && expected)) throw Error("官方包受保护");
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("packages","readwrite"), store=tx.objectStore("packages");
    const req=store.getAll();
    let failure;
    req.onsuccess=()=>{
      try {
        const old=req.result.find(p=>p.id===id);
        if (expected && old?.installation!==expected) throw Error("该包已在另一个页面更改，请重新选择。");
        if (action==="install" || action==="update") {
          if (action==="update" && !old) throw Error("待更新的包已卸载");
          checkOwnership(incoming,[...official,...req.result],action==="update");
          store.put({...incoming,enabled:old?.enabled??true});
        } else if (old) {
          if (action==="remove") store.delete(id);
          else if (action==="enable" || action==="disable") {
            if (action==="enable") checkOwnership(old,[...official,...req.result],true);
            store.put({...old,enabled:action==="enable"});
          } else throw Error("未知操作");
        }
      } catch (error) { failure=error; tx.abort(); }
    };
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(failure??tx.error??new Error("保存内容包失败"));
  });
}
