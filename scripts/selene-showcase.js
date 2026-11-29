import { PerspectiveCamera, Scene, Vector3 } from "three";
import { buildSeleneCast, seleneBurst } from "../web/selene-fx.js";
import { disposeTransient } from "../web/view.js";
import { weaponArt, placeWeapon } from "../web/weapon-art.js";

// Warm immutable geometry once. On each subsequent pass also audit materials:
// Three's renderer.info counts programs but does not expose a material count.
export function seleneMirrors(renderer,a) {
  const scene=new Scene(), camera=new PerspectiveCamera(42,1,.1,80), rows=[];
  camera.position.z=9;
  for (let pass=0;pass<=3;pass++) {
    const owned=new Set();
    for (const side of [-1,1]) {
      for (const kind of ["auroraLance","prismWake","crossSpin","astrolabe"]) scene.add(buildSeleneCast(kind));
      for (const [type,m] of [["moveRelease",a.kit.special_melee],["hit",a.kit.melee.branches.finish]]) {
        const e={type,delivery:"contact",move:m,pos:new Vector3(side,0,0),frame:12};
        scene.add(seleneBurst(e).mesh);
      }
      for (const [i,[type,m]] of [
        ["bolt",a.kit.main_shot],["bolt",a.kit.charge_shot],["bolt",a.kit.charge_shot.branch],
        ["funnel",a.kit.special_melee],["beam",a.kit.sub_shot.branch],
      ].entries()) {
        const s={a,m,type,index:i,pos:new Vector3((i-2)*.72,side*.65,0),dir:new Vector3(0,0,1),
          sightLength:3,fired:0,age:3,radius:.36,length:3};
        const obj=weaponArt(s);
        placeWeapon(obj,s); scene.add(obj);
      }
    }
    scene.traverse(n=>{
      if (n.material && !n.material.userData.reusable) owned.add(n.material);
    });
    const materialsCreated=owned.size;
    for (const mat of owned) mat.addEventListener("dispose",()=>owned.delete(mat));
    renderer.render(scene,camera);
    for (const obj of [...scene.children]) disposeTransient(obj);
    renderer.render(scene,camera);
    const row={...renderer.info.memory,programs:renderer.info.programs.length,materialsCreated,materialsRemaining:owned.size};
    if (owned.size || (rows.length && JSON.stringify(row)!==JSON.stringify(rows[0])))
      throw Error("Selene resource retirement changed on pass "+pass+" "+JSON.stringify(row));
    rows.push(row);
  }
  return rows.slice(1);
}

// A fixed target and one real input per cast keep the three shots comparable
// across the two renderers. Allow the shared magazine to reload on the match clock.
export async function captureSeleneKit(world,step,photo) {
  const [a,b]=world.f;
  const ready=()=>!a.move && !a.land && !a.stop && !b.down && !b.wake && !b.stop && !b.stun && !world.weapons.length;
  function until(label,condition,input={}) {
    for (let i=0;i<360 && !condition();i++) step(input);
    if (!condition()) throw Error("Selene showcase timed out at "+label);
  }
  function setRange(range) {
    until("position reset",ready);
    a.pos.set(0,0,0); b.pos.set(0,0,range);
    b.hp=b.def.hp_max;
    a.vel.set(0,0,0); b.vel.set(0,0,0);
    a.face.set(0,0,1); b.face.set(0,0,-1);
    step();
  }
  setRange(13);
  step({press:["special_melee"]});
  until("departure lattice",()=>world.weapons.some(s=>s.m.prismVolley && s.age===4));
  await photo("Prism departure · targeting lattice",4);
  until("four high-speed bolts",()=>world.weapons.some(s=>s.m.prismVolley && s.type==="bolt" && s.age===2));
  await photo("Convergent cross-volley",5);
  setRange(12);
  for (let i=0;i<=a.kit.special_melee.ammo_recover_ticks && !a.available("special_melee");i++) world.tick();
  step({z:1,press:["special_melee"]});
  until("crystal wing lunge",()=>a.move?.variant==="auroraLance" && a.frame===a.move.startup_ticks+4);
  await photo("Aurora lance · four crystal wings",2);
  until("lance contact",()=>a.struckAt.has(b.slot));
  for (let i=0;i<4;i++) step();
  await photo("Aurora lance · hit confirm",1,true);
  setRange(4);
  step({z:1,press:["melee"]});
  until("meteor contact",()=>a.move?.staffBeat==="meteor" && a.struckAt.has(b.slot),{held:{melee:true}});
  for (let i=0;i<4;i++) step();
  await photo("Zenith meteor · staff impact",1,true);
  setRange(14);
}
