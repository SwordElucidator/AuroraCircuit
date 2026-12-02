import {Group,Vector3} from "three";
import {warmAwakeningMaterials} from "./portrait-surfaces.js";
import {weaponArt} from "./weapon-art.js";
import {reflectDistrict} from "./arena-lighting.js";
import {detachedPart} from "./chloe-art.js";
import {buildPrismSight,starBead} from "./selene-fx.js";
import {vaultCrater} from "./rin-vfx.js";
import {warmWingEffects} from "./lily-wings-fx.js";
import {buildAtomicBlast} from "./atomic-blast-art.js";

// The user can leave during the briefing. Poll the driver only while this
// generation owns the programs; a reset may already have deleted them.
export async function compileCombatScene(renderer,scene,camera,current,split=false) {
  // Distance and split-screen changes select shader defines at draw time.
  // Compile those variants against the live rig and district lights as well.
  scene.traverse(mesh=>{
    const defines=mesh.material?.defines;
    if (!defines?.FIGHTER_ATLAS) return;
    warmAwakeningMaterials(renderer,mesh,camera,scene,split);
    const original=defines.FIGHTER_DETAIL;
    try {
      for(const detail of [0,1]) {
        defines.FIGHTER_DETAIL=detail;
        renderer.compile(mesh,camera,scene);
      }
    } finally { defines.FIGHTER_DETAIL=original; }
  });
  renderer.compile(scene,camera);
  const ext=renderer.extensions.get("KHR_parallel_shader_compile");
  const gl=renderer.getContext(), pending=new Set(renderer.info.programs);
  while(current()) {
    if (gl.isContextLost()) throw Error("WebGL context lost during warm-up");
    for(const program of pending) {
      if(ext && !gl.getProgramParameter(program.program,ext.COMPLETION_STATUS_KHR)) continue;
      if(!gl.getProgramParameter(program.program,gl.LINK_STATUS)){
        const logs=(gl.getAttachedShaders(program.program)??[]).map(shader=>gl.getShaderInfoLog(shader)).filter(Boolean);
        throw Error(["Combat shader link failed",program.name,gl.getProgramInfoLog(program.program),...logs].filter(Boolean).join("\n"));
      }
      // r160 defers driver reflection until the first draw, even after linking.
      // Resolve both uniform and attribute locations while the briefing is up.
      program.getUniforms();
      pending.delete(program);
    }
    if(!pending.size) return true;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  return false;
}

// Use the actual shader defines, vertex layouts and district reflection of
// this matchup. One specimen per distinct common payload, never an entire volley.
export function combatWarmup(view,definitions) {
  const group=new Group(), pos=new Vector3(), dir=new Vector3(0,0,1);
  group.visible=false;
  // Detached limbs use rigid PBR shaders. Holding a reference to each live
  // geometry variant keeps its program resident between launches and recalls.
  for(const model of view.models)
    for(const part of model.parts ?? []) group.add(detachedPart(part));
  for (const def of new Set(definitions)) {
    const seen=new Set();
    if(def.character_id==="mecha_s") group.add(warmWingEffects());
    for(const m of [...Object.values(def.moves),...Object.values(def.mecha ?? {})]) {
      if(m.spiralVolley) group.add(starBead(0));
      if(m.prismVolley) group.add(buildPrismSight());
      if(m.blast_ticks) group.add(view.scene.userData.warmBlast?.() ?? buildAtomicBlast(view.floorBase));
      if(m.variant==="vaultCut") group.add(vaultCrater({pos,frame:0},0).mesh);
      if(m.variant==="bindArray") {
        group.add(weaponArt({type:"beamTail",volley:true}));
        continue;
      }
      const type=m.is_beam ? "beam" : "bolt";
      if (type==="bolt" && !(m.projectile_visual_style && m.move_id.endsWith("_shot"))) continue;
      const key=type+"/"+m.projectile_visual_style;
      if (seen.has(key)) continue;
      seen.add(key);
      group.add(weaponArt({type,m,a:{def},index:0,pos,dir,age:0,radius:.35}));
    }
  }
  group.add(view.sprite("muzzle_05",0xffffff),view.sprite("scratch_01",0xffffff));
  // Global projectile inks survive between Views. Give the preview its own
  // material references so resetting an unfired matchup releases its programs.
  const owned=new Map();
  group.traverse(mesh=>{
    const source=mesh.material;
    if (!source?.userData.reusable) return;
    if (!owned.has(source)) {
      const material=source.clone();
      delete material.userData.reusable;
      material.onBeforeCompile=source.onBeforeCompile;
      material.customProgramCacheKey=source.customProgramCacheKey;
      owned.set(source,material);
    }
    mesh.material=owned.get(source);
  });
  reflectDistrict(group,view.scene.userData.districtReflection);
  return group;
}
