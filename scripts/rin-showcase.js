import {Vector3} from "three";
import {CHARGE_TICKS, Match} from "../web/combat.js";
import {drawAmount} from "../web/rin.js";
import {skinFrustum} from "./capture-action-camera.js";

const press=(key)=>({press:[key]});
const charged={held:{main_shot:true}};

function waitFor(world,step,label,ready) {
  for(let i=0;i<640;i++) {
    if(ready()) return;
    step();
  }
  throw Error("Rin did not reach "+label+" on tick "+world.frame);
}
function lineUp([a,b],range) {
  a.pos.set(0,0,0); b.pos.set(0,0,range);
  a.vel.set(0,0,0); b.vel.set(0,0,0);
  a.face.set(0,0,1); b.face.set(0,0,-1);
}
const settled=a=>!a.move && !a.stop && !a.land && !a.stun && !a.down && !a.wake && !a.dv;

export async function captureRin(view,world,step,take) {
  const [a,b]=world.f, model=view.models[0];
  const until=(label,ready)=>waitFor(world,step,label,ready);
  function ready(range,slot) {
    until("ready for "+slot,()=>world.f.every(settled) && !world.weapons.length && (!slot || a.available(slot)));
    lineUp(world.f,range);
    for(let i=0;i<6;i++) step();
  }
  // Select a three-quarter studio eye with an unobstructed ray to the subject.
  function study(pos,dx,dy,dz) {
    let eye, best=-Infinity;
    for(const x of [dx,-dx]) for(const z of [dz,-dz]) {
      const offset=new Vector3(x,dy,z), n=offset.length();
      const clear=view.clip(pos,offset.clone().normalize(),n)/n;
      if(clear>best) {best=clear; eye=offset;}
    }
    return {payload:{pos,radius:1,eye}};
  }
  const actorStudy=(height,lead,x,y,z)=>study(a.pos.clone().addScaledVector(a.face,lead)
    .add(new Vector3(0,height,0)),x,y,z);
  async function tile(label,options={}) {
    const {row,lens}=await take(label,options);
    if(options.live) {
      const c=view.cameras[0].actionCam;
      row.mode=c.mode; row.beat=c.beat; row.cameraOwner=c.actorSlot;
      row.frustum=skinFrustum(model.model,lens);
      if(c.mode!==options.mode || c.beat!==(options.beat ?? 0) || c.actorSlot!==a.slot ||
          !row.frustum.vertices || row.frustum.outside) throw Error(label+" "+JSON.stringify({...row,image:undefined}));
    }
    row.confirmed=!!a.move && a.struckAt.has(b.slot);
    row.draw=drawAmount(a);
    return row;
  }
  for(const [key,label,name] of [["main_shot","Saya · silver vacuum crest","SayaInk"],
      ["sub_shot","Thunder · six-metre draw",""]]) {
    ready(18,key);
    step(key==="main_shot"?{releaseShot:true}:press(key));
    const bolt=()=>world.weapons.find(s=>s.a===a && s.type==="bolt" && s.age>=5);
    until(label,bolt);
    const s=bolt(), art=view.visual.get(s);
    if(!art || (name && !art.getObjectByName(name))) throw Error("Missing "+label);
    const eye=key==="main_shot"?[-.85,1.45,2.75]:[-1.75,3.15,6.0];
    const row=await tile(label,study(s.pos,...eye));
    row.projectile=s.m.projectile_visual_style; row.age=s.age;
  }
  ready(13,"special_shot"); step({x:1,...press("special_shot")});
  until("slip ribbons",()=>model.skillFx.SlipRibbons?.visible);
  for(let i=0;i<4;i++) step();
  await tile("Slip Step · lateral exit",actorStudy(.93,-.25,-2.9,1,3.1));
  ready(10,"charge_shot");
  for(let i=0;i<CHARGE_TICKS;i++) step(charged);
  step();
  until("flame ignition",()=>model.gear[0].fire.visible && a.frame>=a.move.startup_ticks+2);
  await tile("Flame Rush · ignition",actorStudy(.91,.16,-4.2,1.23,1.7));
  const clash=async label=>{
    until(label,()=>a.struckAt.has(b.slot) && view.cameras[0].actionCam.mode==="clashCloseup" &&
      view.cameras[0].actionCam.weight>=.60);
    await tile(label,{live:true,mode:"clashCloseup"});
  };
  await clash("Flame Rush · contact");
  ready(8,"special_melee"); step(press("special_melee"));
  until("vault apex",()=>a.frame===a.move.startup_ticks+a.move.travel.riseTicks);
  await tile("Vault Cut · apex",actorStudy(1.03,.18,-4.1,1.0,1.75));
  await clash("Vault Cut · slam");
  if(!view.fx.some(f=>f.mesh.name==="VaultCrater")) throw Error("Missing vault crater");
  ready(2,"special_melee");
  step({specialMeleeAxis:{x:0,z:-1},...press("special_melee")});
  until("retreat slash",()=>model.skillFx.ReverseArc?.visible && a.move?.variant==="reverseIai");
  until("reverse follow-through",()=>a.frame>=a.move.startup_ticks+4);
  await tile("Reverse Iai · retreating draw",actorStudy(1.05,.18,-3.05,1.22,2.6));
  ready(5.5,"melee"); step(press("melee"));
  for(const key of ["melee","melee_2"]) {
    until(key+" contact",()=>a.move?.move_id===key && a.struckAt.has(b.slot));
    step(press("melee"));
  }
  await clash("Third Cut · crossing");
  until("blood flick",()=>a.move?.move_id==="melee_3" && model.skillFx.ChiburiEmbers?.visible);
  for(let i=0;i<5;i++) step();
  const steel=model.gear[0].group.localToWorld(new Vector3(0,.55,0));
  await tile("Chiburi · ember flick",study(steel,-1.4,.67,1.9));
  until("saya click",()=>world.events.some(e=>e.type==="sayaSeat" && e.a===a) &&
    drawAmount(a)===0 && model.skillFx.glint.visible);
  const saya=model.rig.hips.localToWorld(new Vector3(.15,.17,.18));
  await tile("Noto · scabbard click",study(saya,.96,.30,1.52));
  ready(12);
  a.aw=a.def.awaken_max;
  step(press("awaken")); step(); step(press("awaken"));
  for(const [beat,label] of [[1,"雷火一闪 Ⅰ · thunder draw"],[2,"雷火一闪 Ⅱ · flame charge"]]) {
    until(label,()=>a.move===(beat===1?a.ultimate:a.ultimate.nextStage) &&
      (beat===1?a.frame>=12:a.struckAt.has(b.slot)) && view.cameras[0].actionCam.beat===beat);
    await tile(label,{live:true,mode:"finisherCutin",beat});
  }
  until("showcase retirement",()=>!a.move && !world.weapons.length && !view.visual.size && !view.fx.length);
}

// Reuse both fighter models and the renderer across equivalent matches.
// Opposite firing lines exercise both ownership paths independently.
export function rinMirrorPasses(view,data,stage) {
  const readings=[];
  for(let pass=0;pass<3;pass++) {
    const world=new Match(data,["rin","rin"],{...stage,P1Spawn:[0,0,0],EnemySpawn:[0,0,16]},view);
    view.motion.length=0;
    const seen=[new Set(),new Set()];
    const step=(inputs=[])=>{
      view.captureMotion(world); world.tick(inputs); view.events(world.events);
      if(world.frame%3) return;
      view.draw(world,3/60,[0,1]);
      for(const [shot,art] of view.visual)
        if(shot.type==="bolt" && art.visible) seen[shot.a.slot].add(shot.m.projectile_visual_style);
      for(const [i,cur] of view.models.entries()) {
        if(cur.gear[0].fire.visible) seen[i].add("fire");
        for(const name of ["VaultArc","ReverseArc","ChiburiEmbers","SlipRibbons","EmberWake"])
          if(cur.skillFx[name]?.visible && cur.skillFx.root.visible) seen[i].add(name);
      }
    };
    const rest=()=>waitFor(world,step,"mirror retirement",()=>world.frame%3===0 && world.f.every(settled) &&
      !world.weapons.length && !view.visual.size && !view.fx.length);
    for(const [key,range] of [["main_shot",18],["sub_shot",17],["special_shot",18],
        ["charge_shot",12],["special_melee",9],["reverseIai",2],["melee_3",5]]) {
      for(const actor of world.f) {
        rest(); lineUp(world.f,range);
        const reverse=key==="reverseIai", slot=reverse?"special_melee":key;
        waitFor(world,step,"mirror "+key,()=>actor.available(slot));
        const move=reverse ? actor.kit.special_melee.branch : actor.kit[slot];
        if(!actor.begin(slot,move)) throw Error("Mirror move unavailable "+key);
        step();
      }
    }
    rest();
    for(const set of seen) for(const name of ["saya_wave","thunder_wave","fire","VaultArc","ReverseArc","ChiburiEmbers","SlipRibbons","EmberWake"])
      if(!set.has(name)) throw Error("Mirror missing "+name);
    view.renderer.getContext().finish();
    readings.push({...view.renderer.info.memory,programs:view.renderer.info.programs.length});
  }
  if(readings.some(row=>JSON.stringify(row)!==JSON.stringify(readings[0])))
    throw Error("Rin mirror GPU resources changed "+JSON.stringify(readings));
  return readings;
}
