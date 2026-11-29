import {Vector3} from "three";
import {CHARGE_TICKS, Match} from "../web/combat.js";
import {skinFrustum} from "./capture-action-camera.js";

const press=key=>({press:[key]});
const settled=a=>!a.move && !a.stop && !a.stun && !a.down && !a.wake && !a.land && !a.dv;
function lineUp([a,b],gap,x=0,z=0) {
  a.pos.set(x,0,z); b.pos.set(x,0,z+gap);
  a.face.set(0,0,1); b.face.set(0,0,-1);
  for(const actor of [a,b]) actor.vel.set(0,0,0);
}
function until(w,step,label,condition) {
  for(let i=0;i<600;i++) {
    if(condition()) return;
    step();
  }
  throw Error("Yura missed "+label+" at tick "+w.frame+" ("+w.f.map(f=>f.move?.variant ?? "idle").join(", ")+")");
}
const study=(pos,x,y,z)=>({payload:{pos,radius:1,eye:new Vector3(x,y,z)}});
export async function captureYura(view,w,step,take) {
  const [a,b]=w.f, model=view.models[0], {blades,veil}=model.moons;
  const cam=()=>view.cameras[0].actionCam;
  const wait=(label,predicate)=>until(w,step,label,predicate);
  function ready(range,slot,x=0,z=0) {
    wait(slot,()=>w.f.every(settled) && !w.weapons.length && (!slot || a.available(slot)));
    lineUp(w.f,range,x,z);
    for(let i=0;i<32;i++) step();
  }
  const subject=(lead=0)=>a.pos.clone().addScaledVector(a.face,lead).add(new Vector3(0,1,0));
  async function live(label,mode,beat=0) {
    wait(label,()=>cam().mode===mode && cam().beat===beat && cam().weight>.60);
    const {row,lens}=await take(label,{live:true});
    Object.assign(row,{mode:cam().mode,beat:cam().beat,cameraOwner:cam().actorSlot,
      confirmed:a.struckAt.has(b.slot),frustum:skinFrustum(model.model,lens)});
    if(row.cameraOwner!==a.slot || !row.frustum.vertices || row.frustum.outside)
      throw Error(label+" invalid framing "+JSON.stringify(row.frustum));
    return row;
  }

  if(blades.length!==4 || !blades.every(x=>x.material.isShaderMaterial) || !veil.material.isShaderMaterial)
    throw Error("Missing moon crystal or veil shader");
  for(const [key,label] of [["main_shot","Moon Claw · sleeve crescent"],["charge_shot","Moon Pair · interlocked throw"]]) {
    ready(18,key);
    if(key==="charge_shot") {
      for(let i=0;i<CHARGE_TICKS;i++) step({held:{main_shot:true}});
      step();
    } else step({releaseShot:true});
    const bolt=()=>w.weapons.find(s=>s.type==="bolt" && s.a===a && s.age>=6);
    wait(label,bolt);
    const s=bolt(), art=view.visual.get(s);
    if(!art?.children[1]?.material.uniforms.speed || !art.userData.particles) throw Error("Missing lunar rim or wake");
    const {row}=await take(label,study(s.pos,-.78,1.35,1.95));
    row.projectile=s.m.projectile_visual_style; row.age=s.age;
  }

  ready(13,"sub_shot");
  if(!b.begin("main_shot")) throw Error("Incoming claw unavailable");
  step(press("sub_shot"));
  wait("four-petal ward",()=>veil.visible);
  await take("Crescent Guard · four petals",study(subject(.25),-2.5,.9,3.0));
  wait("ward absorption",()=>w.events.some(e=>e.type==="wardImpact" && e.a===a));
  const wardAt=a.wardLocalAt;
  const snap=await live("Crescent Guard · bolt absorption","parrySnap");
  snap.wardAge=a.time-wardAt;
  if(snap.wardAge>=13 || !veil.visible || snap.confirmed) throw Error("Shield photo missed the absorbed bolt");

  ready(2.9,"sub_shot");
  step({...press("sub_shot"),subAxis:{x:0,z:-1}});
  wait("ward shockwave",()=>w.events.some(e=>e.type==="hit" && e.move.wardPulse && e.delivery==="wave"));
  for(let i=0;i<4;i++) step();
  const ward=await take("月环瞬护 · Lunar Ward Pulse",study(subject(.25),-3.1,1.6,4.1));
  Object.assign(ward.row,{branch:a.move.name,radius:a.move.shockwave_radius_m,retreat:a.pos.z});

  // Use the open runway beyond the overhead maintenance bridge for the aerial banks.
  ready(23,"special_shot",26,-27);
  step({x:1,...press("special_shot")});
  wait("somersault",()=>a.frame===a.move.startup_ticks+11);
  await take("Moon Vault · apex",study(subject(),-3.2,.85,3.5));
  step(press("special_melee"));
  if(a.canceledMove?.variant!=="moonVault" || a.move?.variant!=="moonPass") throw Error("Missing vault conversion");
  for(let corner=1;corner<=3;corner++) {
    wait("bank "+corner,()=>w.events.some(e=>e.type==="moonTurn"));
    if(!view.fx.some(f=>f.mesh.name==="CrescentPhantom") || cam().mode) throw Error("Missing chase wake");
    const {row}=await take("Moon Pass · bank "+corner,study(subject(-.55),-4.1,1.8,-4.9));
    row.corner=corner; row.phantom=true;
    step();
  }
  for(const [variant,label] of [["moonPass","Crossing"],["moonReturn","Return"],["moonFinish","Scissor finish"]]) {
    wait(variant,()=>a.move?.variant===variant && a.struckAt.has(b.slot));
    await live(label+" · confirmed orbit","rushOrbit");
  }
  ready(3.2);
  a.aw=a.def.awaken_max; step(press("awaken")); step(); step(press("awaken"));
  await live("弦月回廊 Ⅰ · moon shield","finisherCutin",1);
  wait("Awakening release",()=>a.move===a.ultimate.nextStage && a.struckAt.has(b.slot));
  await live("弦月回廊 Ⅱ · crossing blades","finisherCutin",2);
  wait("retirement",()=>!a.move && !w.weapons.length && !view.visual.size && !view.fx.length);
}

export function yuraMirrorPasses(view,data,stage) {
  const readings=[];
  for(let pass=0;pass<3;pass++) {
    const w=new Match(data,["yura","yura"],{...stage,P1Spawn:[0,0,0],EnemySpawn:[0,0,18]},view);
    view.motion.length=0;
    const seen=w.f.map(()=>new Set());
    function step(inputs=[]) {
      view.captureMotion(w); w.tick(inputs); view.events(w.events);
      for(const e of w.events) if(e.type==="moonTurn") seen[e.a.slot].add("bank");
      if(w.frame%4) return;
      view.draw(w,4/60,[0,1]);
      for(const [s,art] of view.visual) if(s.type==="bolt" && art.visible) seen[s.a.slot].add(s.m.projectile_visual_style);
      for(const actor of w.f) if(view.models[actor.slot].moons.veil.visible) seen[actor.slot].add("veil");
    }
    function rest() {
      until(w,step,"mirror retirement",()=>w.frame%4===0 && w.f.every(settled) && !w.weapons.length &&
        !view.visual.size && !view.fx.length);
    }
    for(const key of ["main_shot","charge_shot","sub_shot","special_melee"]) {
      for(const [i,actor] of w.f.entries()) {
        rest(); lineUp(w.f,18);
        const m=key==="sub_shot" ? actor.kit[key].branch : actor.kit[key];
        if(!actor.begin(key,m)) throw Error("Unavailable mirror move "+key+" for seat "+i);
        step();
      }
    }
    rest();
    for(const observed of seen) for(const motif of ["lunar_claw","lunar_pair","veil","bank"])
      if(!observed.has(motif)) throw Error("Missing mirror draw "+motif);
    view.renderer.getContext().finish();
    readings.push({...view.renderer.info.memory,programs:view.renderer.info.programs.length});
  }
  if(readings.some(r=>JSON.stringify(r)!==JSON.stringify(readings[0])))
    throw Error("Yura mirror retirement changed "+JSON.stringify(readings));
  return readings;
}
