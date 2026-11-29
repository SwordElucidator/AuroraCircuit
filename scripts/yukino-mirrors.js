import { PerspectiveCamera, Scene, Vector3 } from "three";
import { weaponArt, placeWeapon } from "../web/weapon-art.js";
import { buildEventBurst } from "../web/event-burst.js";
import { yukinoBurst, placeYukinoBurst } from "../web/yukino-fx.js";
import { disposeTransient } from "../web/view.js";

export function yukinoMirrors(renderer,fighters) {
  const scene=new Scene(), camera=new PerspectiveCamera(42,1,.1,50), readings=[];
  camera.position.set(1,3,11); camera.lookAt(0,1,0);
  for (let pass=0;pass<3;pass++) {
    for (const [i,a] of fighters.entries()) {
      const pos=new Vector3(i ? 1.6 : -1.6,0,0), end=pos.clone().add(new Vector3(0,0,2));
      const kit=a.kit, blink=kit.special_melee, fan=blink.branch, slide=kit.sub_shot.branch;
      const base={a,pos,frame:0,direction:a.face};
      for (const event of [{type:"warp",move:blink,end},{type:"hit",move:blink,attacker:a,delivery:"contact"},
        {type:"fire",move:fan,index:0},{type:"frostWake",move:slide},
        {type:"hit",move:kit.melee.branches.finish,attacker:a,delivery:"contact",shatter:true}]) {
        const f=yukinoBurst({...base,...event});
        placeYukinoBurst(f,5);
        scene.add(f.mesh);
      }
      for (const event of [{type:"hit",shatter:true},{type:"frostDecoyBreak"},{type:"moveRelease",move:a.ultimate.nextStage}])
        scene.add(buildEventBurst({...base,...event}).mesh);
      for (const m of [kit.main_shot,kit.special_shot.branch,kit.charge_shot,kit.sub_shot,fan]) {
        const s={a,m,type:m.frostDecoy ? "frostDecoy" : "bolt",age:12,armTicks:6,index:0,pos,dir:a.face,radius:.5};
        const art=weaponArt(s); placeWeapon(art,s); scene.add(art);
      }
    }
    renderer.render(scene,camera);
    for (const obj of [...scene.children]) disposeTransient(obj);
    renderer.render(scene,camera);
    readings.push({...renderer.info.memory,programs:renderer.info.programs.length});
  }
  if (readings.some(row=>JSON.stringify(row)!==JSON.stringify(readings[0])))
    throw Error("Yukino GPU resources grew after retirement "+JSON.stringify(readings));
  return readings;
}
