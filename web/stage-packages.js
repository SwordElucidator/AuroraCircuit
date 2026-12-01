import {checkLabel,checkPath} from "./package-schema.js";
import {vocalTracks} from "./vocal-tracks.js";

const stageFiles = {preview:"webp",sky:"webp",skyCompact:"webp",reflection:"webp",architecture:"webp",music:"mp3"};
const fields = new Set(["id","theme","name","callSign","brief","radius","palette","P1Spawn","EnemySpawn","cover","breakableCover","crossings","assets","musicTitle"]);
const fittings = new Set(["station","screen","terrace","garden"]);
const bounded = (v,min,max) => Number.isFinite(v) && v>=min && v<=max;
export function checkStage(stage,id) {
  const fail = detail => { throw Error("地图 "+id+" · "+detail); };
  if (stage?.id!==id || Object.keys(stage).some(key=>!fields.has(key))) fail("地图代号或字段无效");
  // A self-contained stage brings its own sky, reflection and track, so its
  // theme only has to name a style that exists somewhere: either a built-in
  // vocal track, or itself when it ships the full medium set.
  if (!Object.hasOwn(vocalTracks,stage.theme) && !(stage.theme===id && stage.assets?.music && stage.assets?.sky))
    fail("未知的场景风格");
  for (const key of ["name","brief","callSign"]) checkLabel(stage[key]);
  if (stage.musicTitle!==undefined) checkLabel(stage.musicTitle);
  const {radius,palette,cover,crossings,P1Spawn:a,EnemySpawn:b} = stage;
  if (!bounded(radius,24,128) || !Array.isArray(palette) || palette.length!==6 ||
      !palette.every(c=>typeof c==="string" && /^#[a-f0-9]{6}$/i.test(c))) fail("半径或配色无效");
  for (const p of [a,b]) if (!Array.isArray(p) || p.length!==3 || !p.every(Number.isFinite) ||
      p[1]!==0 || Math.hypot(p[0],p[2])>radius-3.5) fail("出生点必须在场内地面");
  const dx=b[0]-a[0], dz=b[2]-a[2], distance=Math.hypot(dx,dz);
  if (distance<6) fail("出生点过近");
  if (!Array.isArray(cover) || cover.length>96 || !Array.isArray(crossings) || crossings.length>16) fail("地形数量无效");
  for (const [rows,bridge] of [[cover,false],[crossings,true]]) for (const row of rows) {
    if (!Array.isArray(row) || row.length<5 || row.length>6) fail("地形格式无效");
    const [x,z,w,d,h,extra] = row;
    if (!Number.isFinite(x) || !Number.isFinite(z) || !bounded(w,bridge?2:.5,64) || !bounded(d,bridge?2:.5,64) ||
        !bounded(h,bridge?2:.25,20) || Math.hypot(Math.abs(x)+w/2,Math.abs(z)+d/2)>radius ||
        (bridge ? !bounded(extra,.1,4) : extra!==undefined && !fittings.has(extra))) fail("地形尺寸、位置或类型无效");
    // Allow room for the two flanking starts used by the four-seat match.
    for (const p of [a,b]) for (const offset of [-2.4,0,2.4]) {
      if (Math.abs(p[0]-offset*dz/distance-x)<w/2+.6 && Math.abs(p[2]+offset*dx/distance-z)<d/2+.6)
        fail("地形占用出生点");
    }
  }
  if (stage.breakableCover !== undefined) {
    const entries=stage.breakableCover, used=new Set();
    if (!Array.isArray(entries) || entries.length>cover.length) fail("可破坏屏障数量无效");
    for (const row of entries) {
      if (!Array.isArray(row) || row.length!==2) fail("可破坏屏障格式无效");
      const [index,hp]=row;
      if (!Number.isInteger(index) || index<0 || index>=cover.length || used.has(index) ||
          !Number.isInteger(hp) || !bounded(hp,1,10000)) fail("可破坏屏障编号或耐久无效");
      used.add(index);
    }
  }
  if (!stage.assets?.preview) fail("缺少预览图");
  for (const [role,file] of Object.entries(stage.assets))
    if (!Object.hasOwn(stageFiles,role) || !checkPath(file).endsWith("."+stageFiles[role])) fail("素材格式无效 · "+role);
}

const mounted = new Map();
export const stageEntry = id => mounted.get(id);
export function stagesIn(packages) {
  return Object.fromEntries(packages.filter(p=>p.enabled).flatMap(p=>(p.stageEntries??[]).map(s=>[s.id,s])));
}
export function stageTrack(id) {
  const stage = mounted.get(id);
  if (stage?.assets.music && !Object.hasOwn(vocalTracks,id)) return "stages/"+id;
  return vocalTracks[stage?.theme ?? id]?.track;
}
export function mountStageAssets(packages,locations) {
  mounted.clear();
  for (const stage of Object.values(stagesIn(packages))) mounted.set(stage.id,stage);
  for (const [id,stage] of mounted) {
    const paths = {preview:"assets/arena-previews/"+id+".webp",sky:"assets/sky/"+id+".webp",
      skyCompact:"assets/sky/"+id+"-compact.webp",reflection:"assets/sky/"+id+"-reflection.webp",
      architecture:"assets/architecture/"+id+".webp"};
    for (const [role,key] of Object.entries(paths)) {
      const owner = stage.assets[role] ? stage : role==="skyCompact" && stage.assets.sky ? stage : mounted.get(stage.theme);
      const file = owner?.assets[role] ?? (role==="skyCompact" ? owner?.assets.sky : null);
      if (file) locations.set(key,owner.folder+file);
    }
    if (stage.assets.music) locations.set("assets/audio/"+stageTrack(id)+".mp3",stage.folder+stage.assets.music);
  }
}
