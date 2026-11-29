import { Group, PerspectiveCamera, Scene, Vector3 } from "three";
import { weaponArt, placeWeapon } from "../web/weapon-art.js";
import { disposeTransient } from "../web/view.js";
import { buildPressureWave } from "../web/skill-fx.js";
import { buildEventBurst } from "../web/event-burst.js";
import { placeSpearFx, dragonImpact, advanceDragonImpact } from "../web/longyan-fx.js";

// Run the same effects through two independent instances, then retire both.
// Recording only after render flushes Three's material/program retirement.
export function retireDragonMirrors(renderer,a) {
  const rows=[], scene=new Scene(), eye=new PerspectiveCamera(45,1,.1,60);
  eye.position.set(0,2,11); eye.lookAt(0,1,0);
  const pos=new Vector3();
  for (let pass=0;pass<3;pass++) {
    for (const side of [-1,1]) {
      for (const [i,m] of [a.kit.main_shot,a.kit.charge_shot,a.kit.sub_shot.followup,a.kit.special_shot.branch].entries()) {
        const shot={a,m,type:m.is_beam ? "beam" : "bolt",index:0,age:5,length:3,radius:.35,
          pos:new Vector3(i-1.5,side,0),dir:new Vector3(0,0,1)};
        const obj=weaponArt(shot);
        placeWeapon(obj,shot); scene.add(obj);
      }
      scene.add(buildPressureWave(pos,4.4,0).mesh,buildEventBurst({a,pos,type:"wave",move:a.ultimate,radius:8}).mesh);
      const gear=new Group();
      gear.rotation.x=Math.PI*.46; gear.position.x=side;
      const actor={launchDir:new Vector3(0,0,1)};
      const finish=a.kit.melee.branches.finish, slam=a.kit.special_melee.branch;
      for (const move of [a.kit.special_melee,slam,finish,a.kit.melee.branches.front.nextMelee.nextMelee]) {
        const cur={gear:[{group:gear}]};
        actor.move=move; actor.frame=move.startup_ticks;
        placeSpearFx(cur,actor,scene,disposeTransient);
        gear.position.z+=.5; actor.frame++;
        placeSpearFx(cur,actor,scene,disposeTransient);
      }
      for (const event of [{type:"wave",move:slam,radius:slam.shockwave_radius_m},
        {type:"hit",delivery:"contact",move:finish,attacker:actor}]) {
        const fx=dragonImpact({...event,pos,frame:0});
        advanceDragonImpact(fx,8);
        scene.add(fx.mesh);
      }
    }
    renderer.render(scene,eye);
    for (const obj of [...scene.children]) disposeTransient(obj);
    renderer.render(scene,eye);
    rows.push({...renderer.info.memory,programs:renderer.info.programs.length});
  }
  if (rows.some(row=>JSON.stringify(row)!==JSON.stringify(rows[0])))
    throw Error("Long Yan GPU resources grew after retirement: "+JSON.stringify(rows));
  return rows;
}
