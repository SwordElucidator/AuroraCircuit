import { Group, PerspectiveCamera, Scene, Vector3 } from "three";
import { weaponArt, placeWeapon } from "../web/weapon-art.js";
import { disposeTransient } from "../web/view.js";
import { crimsonWings, energyWings, placeCrimsonCrescent, seraphinaImpact, sampleSeraphinaImpact } from "../web/seraphina-fx.js";
import { buildEventBurst } from "../web/event-burst.js";

export function retireSeraphinaMirrors(renderer,actors) {
  const rows=[], scene=new Scene(), camera=new PerspectiveCamera(45,1,.1,60);
  camera.position.set(0,3,10); camera.lookAt(0,1,0);
  const dir=new Vector3(0,0,1);
  for(let pass=0;pass<3;pass++) {
    for(const [i,a] of actors.entries()) {
      const pos=new Vector3(i ? 1.8 : -1.8,0,0), end=pos.clone().addScaledVector(dir,1);
      const kit=a.kit, dive=kit.special_melee.branch, salvo=kit.special_shot.branch;
      for(const [m,type] of [[kit.main_shot,"bolt"],[kit.charge_shot,"bolt"],[kit.sub_shot,"trap"],
          [kit.special_shot,"beam"],[salvo,"bolt"],[salvo,"hoverSword"]]) {
        const s={a,m,type,index:i,age:3+i,length:3,radius:.65,pos,dir};
        const art=weaponArt(s); placeWeapon(art,s); scene.add(art);
      }
      crimsonWings(scene); energyWings(scene);
      const sweep=kit.melee.branches.right, fx={root:new Group()};
      placeCrimsonCrescent(fx,sweep.startup_ticks+4,sweep); scene.add(fx.root);
      for(const [type,move] of [["active",kit.sub_shot.branch],["wave",kit.sub_shot]])
        scene.add(buildEventBurst({a,pos,type,move}).mesh);
      for(const event of [
        {type:"warp",end,move:kit.special_melee},
        {type:"hit",delivery:"contact",damage:90,move:kit.special_melee},
        {type:"wave",radius:dive.shockwave_radius_m,move:dive},
        {type:"hit",delivery:"contact",move:kit.melee.branches.finish},
      ]) {
        const fx=seraphinaImpact({...event,a,attacker:a,pos,frame:0},0);
        sampleSeraphinaImpact(fx,6+i); scene.add(fx.mesh);
      }
    }
    const owned=new Set();
    scene.traverse(node=>{
      if (node.material && !node.material.userData.reusable) owned.add(node.material);
    });
    const materialsCreated=owned.size;
    for(const mat of owned) mat.addEventListener("dispose",()=>owned.delete(mat));
    renderer.render(scene,camera);
    for(const obj of [...scene.children]) disposeTransient(obj);
    renderer.render(scene,camera);
    if (owned.size) throw Error("Seraphina retained "+owned.size+" instance materials");
    rows.push({...renderer.info.memory,programs:renderer.info.programs.length,materialsCreated,materialsRemaining:owned.size});
  }
  if(rows.some(row=>JSON.stringify(row)!==JSON.stringify(rows[0])))
    throw Error("Seraphina GPU resources grew after retirement: "+JSON.stringify(rows));
  return rows;
}
