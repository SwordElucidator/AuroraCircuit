import {Group,Vector3} from "three";
import {weaponArt} from "./weapon-art.js";
import {buildEventBurst} from "./event-burst.js";
import {reflectDistrict} from "./arena-lighting.js";

// The user can leave during the briefing. Poll the driver only while this
// generation owns the programs; a reset may already have deleted them.
export async function compileCombatScene(renderer,scene,camera,current) {
  renderer.compile(scene,camera);
  const ext=renderer.extensions.get("KHR_parallel_shader_compile");
  if (!ext) return current();
  const gl=renderer.getContext(), pending=new Set(renderer.info.programs.map(p=>p.program));
  while(current()) {
    if (gl.isContextLost()) throw Error("WebGL context lost during warm-up");
    for(const program of pending)
      if(gl.getProgramParameter(program,ext.COMPLETION_STATUS_KHR)) pending.delete(program);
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
  for (const def of new Set(definitions)) {
    const seen=new Set();
    for(const m of Object.values(def.moves)) {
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
  group.add(buildEventBurst({type:"coverBreak",pos}).mesh,view.sprite("muzzle_05",0xffffff),view.sprite("scratch_01",0xffffff));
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
