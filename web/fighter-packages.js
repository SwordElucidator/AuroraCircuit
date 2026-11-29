import {checkPath, checkOwnership} from "./package-schema.js";
import {checkStage, mountStageAssets} from "./stage-packages.js";
export {checkCode,checkManifest,checkOwnership,checkPath,checkLabel} from "./package-schema.js";

export const fileTypes = {
  standard:"glb", high:"glb", card:"webp", full:"webp", banner:"webp",
  voice:"mp3", voiceIndex:"json", altModel:"glb", altVoice:"mp3", altVoiceIndex:"json",
  altArt:"webp", sounds:"wav", soundsIndex:"json",
};
export function checkFighter(fighter, id) {
  if (fighter?.id !== id) throw Error("角色代号与目录不一致 · " + id);
  checkPath(fighter.combat);
  if (!fighter.combat.endsWith(".json")) throw Error("战斗定义需要 JSON · " + id);
  for (const field of ["standard","card"]) if (!fighter.assets?.[field]) throw Error(id + " 缺少 " + field);
  for (const [key,path] of Object.entries(fighter.assets)) {
    if (!Object.hasOwn(fileTypes,key) || !checkPath(path).endsWith("."+fileTypes[key]))
      throw Error("素材格式无效 · " + path);
  }
  for (const [key,path] of [...Object.entries(fighter.icons??{}),...Object.entries(fighter.altIcons??{})]) {
    if (!["main_shot","charge_shot","sub_shot","special_shot","melee","special_melee"].includes(key) || !checkPath(path).endsWith(".webp"))
      throw Error("武装图标无效 · "+key);
  }
  for (const [bank,index] of [["voice","voiceIndex"],["altVoice","altVoiceIndex"],["sounds","soundsIndex"]])
    if (!!fighter.assets[bank] !== !!fighter.assets[index]) throw Error("声音和索引需配对 · " + id);
}
export async function loadOfficialPackages(readJson) {
  const {packages} = await readJson("assets/packages/catalog.json");
  const result = [];
  for (const directory of packages) {
    const root = "assets/packages/" + checkPath(directory);
    const pkg = await readJson(root+"/package.json");
    checkOwnership(pkg,result);
    if (pkg.id !== directory) throw Error("官方包目录与 ID 不一致 · " + directory);
    const entries = await Promise.all((pkg.fighters ?? []).map(async id => {
      const folder = root+"/fighters/"+id+"/";
      const entry = await readJson(folder+"fighter.json");
      checkFighter(entry,id);
      const combat = await readJson(folder+entry.combat);
      if (combat.character_id !== id) throw Error("战斗定义代号不一致 · "+id);
      return {...entry,folder,definition:combat};
    }));
    const stageEntries = await Promise.all((pkg.stages ?? []).map(async id => {
      const folder = root+"/stages/"+id+"/";
      const stage = await readJson(folder+"stage.json");
      checkStage(stage,id);
      return {...stage,folder};
    }));
    result.push({...pkg,fighters:pkg.fighters??[],stages:pkg.stages??[],official:true,enabled:true,entries,stageEntries});
  }
  return result;
}

// Legacy render/audio callers share this resolver with package-aware preloading.
// The canonical keys remain pack-relative in the release and offline archives.
const locations = new Map(), activeEntries = new Map();
export const fighterEntry = id => activeEntries.get(id);
export function armorModel(path) {
  return path === "assets/fighters/iron_angel.glb" || [...activeEntries.values()].some(e=>e.assets.altModel && path === e.folder+e.assets.altModel);
}
export function mountPackages(packages) {
  locations.clear(); activeEntries.clear();
  mountStageAssets(packages,locations);
  for (const pkg of packages.filter(p=>p.enabled)) for (const entry of pkg.entries) {
    const {id,assets,folder} = entry;
    activeEntries.set(id,entry);
    const rig = id === "mecha_s" ? "mecha_s_human" : id;
    const link = (key,file) => { if (file) locations.set(key, folder+file); };
    link("assets/fighters/standard/"+rig+".glb",assets.standard);
    link("assets/fighters/high/"+rig+".glb",assets.high || assets.standard);
    link("assets/selection/cards/"+id+".webp",assets.card);
    link("assets/selection/full/"+id+".webp",assets.full || assets.card);
    link("assets/selection/"+id+".webp",assets.banner || assets.full || assets.card);
    link("assets/audio/cast/"+id+".mp3",assets.voice);
    link("assets/audio/cast/"+id+".json",assets.voiceIndex);
    for (const [icons,suffix] of [[entry.icons,""],[entry.altIcons,"_alt"]])
      for (const [slot,file] of Object.entries(icons??{})) link("assets/skin/ui/skills/"+id+suffix+"-"+slot+".webp",file);
    if (entry.combat?.style) {
      link("assets/audio/cast/"+id+"/alt.mp3",assets.altVoice);
      link("assets/audio/cast/"+id+"/alt.json",assets.altVoiceIndex);
    }
    if (id === "mecha_s") {
      link("assets/fighters/iron_angel.glb",assets.altModel);
      link("assets/selection/iron-angel-burst.webp",assets.altArt);
      link("assets/audio/cast/mecha_s_mecha.mp3",assets.altVoice);
      link("assets/audio/cast/mecha_s_mecha.json",assets.altVoiceIndex);
    }
    if (id === "yura") {
      link("assets/audio/yura.wav",assets.sounds);
      link("assets/audio/yura.json",assets.soundsIndex);
    }
  }
}
export const packagePath = key => locations.get(key) ?? key;
