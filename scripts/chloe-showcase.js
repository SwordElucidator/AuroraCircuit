import { Vector3 } from "three";
import { CHARGE_TICKS, Match } from "../web/combat.js";
import { skinFrustum } from "./capture-action-camera.js";

export async function captureChloe(view,world,step,take,modulesOnly=false) {
  const [a,b]=world.f;
  function until(label,predicate) {
    for(let i=0;i<720 && !predicate();i++) step();
    if(!predicate()) throw Error("Chloe did not reach "+label+" on tick "+world.frame);
  }
  function ready(range) {
    until("recovery",()=>!a.move && !a.stop && !a.land && !b.stun && !b.down && !b.wake &&
      !b.stop && !b.dv && !world.weapons.length);
    a.pos.set(0,0,0); b.pos.set(0,0,range);
    a.vel.set(0,0,0); b.vel.set(0,0,0);
    a.face.set(0,0,1); b.face.set(0,0,-1);
    for(let i=0;i<6;i++) step();
  }
  async function portrait(label,mode,beat=0,wide=false,live=!!mode) {
    const {tile,lens}=await take(label,{live,wide});
    const c=view.cameras[0].actionCam;
    if(live && (c.mode!==mode || c.beat!==beat || (!mode && (c.weight || lens!==view.cameraFor(a.slot))))) throw Error(label+" got "+c.mode+"/"+c.beat);
    const model=view.models[0];
    const frustum=skinFrustum(model.model,lens);
    if(!frustum.vertices || frustum.outside) throw Error(label+" clipped "+JSON.stringify(frustum));
    const detachedFrusta=world.weapons.filter(s=>s.a===a && s.type==="limb")
      .map(s=>skinFrustum(view.visual.get(s),lens,true));
    if(detachedFrusta.some(f=>!f.vertices || f.outside))
      throw Error(label+" clipped detached limbs "+JSON.stringify(detachedFrusta));
    Object.assign(tile,{lens:mode ? "action" : live ? "chase" : "studio",mode,beat,frustum, rollDeg:c.roll*180/Math.PI,
      detachedFrusta,dockedParts:model.parts.filter(p=>p.visible).length});
  }
  ready(18);
  step({releaseShot:true});
  until("diagonal launch",()=>world.weapons.some(s=>s.type==="limb" && s.age===2));
  await portrait("Rocket Relay",null,0,true);
  ready(18);
  for(let i=0;i<CHARGE_TICKS;i++) step({held:{main_shot:true}});
  step();
  until("four bind rays",()=>world.weapons.filter(s=>s.phase==="bind").length===4);
  await portrait("Tidal Lattice",null,0,true);
  ready(18);
  step({press:["special_shot"]});
  until("six stations",()=>world.weapons.filter(s=>s.type==="limb").length===6);
  await portrait("Satellite Service",null);
  for (const [variant,label] of [["satellitePulse","Flanking telemetry dart"],["overheadPulse","Overhead prism slug"]]) {
    const bolt=()=>world.weapons.find(s=>s.m.variant===variant && s.age>=1);
    until(label,bolt);
    if(variant==="satellitePulse") {
      await take("Satellite firing stations",{payload:{pos:b.pos.clone().add(new Vector3(0,2,0)),radius:1.85}});
    }
    const s=bolt(), obj=view.visual.get(s), body=obj?.children[0];
    if(!body?.geometry.attributes.finish) throw Error("Missing solid "+label);
    const {tile}=await take(label,{payload:s});
    Object.assign(tile,{payload:variant,vertices:body.geometry.attributes.position.count});
  }
  if(modulesOnly){
    ready(12);
    const parts=view.models[0].parts;
    if(a.partsAway || parts.some(part=>!part.visible))throw Error("Chloe failed to remount her modules");
    await portrait("All modules remounted",null);
    return;
  }
  ready(12);
  step({press:["sub_shot"]});
  until("cloak entry",()=>a.cloak && a.frame===a.move.startup_ticks+5);
  await portrait("Optical Cloak · Veil",null);
  until("cloak exit",()=>world.events.some(e=>e.type==="veilExit"));
  for(let i=0;i<4;i++) step();
  await portrait("Veil · Rematerialize",null);
  ready(10);
  step({x:1,press:["special_melee"]});
  until("cleaver windup",()=>a.frame===14);
  await portrait("Horizon Cleaver · Windup",null,0,false,true);
  // Locked single hits use chase. Release the camera for the showcase close-ups.
  a.lock=false;
  until("cleaver sweep",()=>a.struckAt.has(b.slot) && view.cameras[0].actionCam.weight>=.65 && world.weapons.some(s=>s.m.variant==="horizon" && s.length>1));
  await portrait("Horizon Cleaver · Sweep","clashCloseup");
  const blade=world.weapons.find(s=>s.type==="horizon");
  const detail=await take("Horizon Cleaver · Plasma edge",{payload:{
    pos:blade.pos.clone().addScaledVector(blade.dir,Math.min(blade.length*.42,6)),
    eye:new Vector3(-blade.dir.z*3.2,2.5,blade.dir.x*3.2),radius:.75}});
  detail.tile.clippedLength=blade.length;
  ready(10);
  a.aw=a.def.awaken_max;
  step({press:["awaken"]}); step(); step({press:["awaken"]});
  until("hero cut-in",()=>a.move===a.ultimate && a.frame===14);
  await portrait("地平线回斩 Ⅰ · Draw","finisherCutin",1);
  until("reverse sweep",()=>a.move===a.ultimate.nextStage && a.frame===a.move.startup_ticks+7 &&
    world.weapons.some(s=>s.m===a.move));
  await portrait("地平线回斩 Ⅱ · Return","finisherCutin",2);
  a.lock=true;
  ready(9);
  step({z:-1,press:["sub_shot"]});
  until("shin jets",()=>a.move?.variant==="veilSidestep" && a.frame===a.move.startup_ticks+4);
  await portrait("瞬隐滑步 · Veil Sidestep",null);
  ready(13);
  until("shared Horizon reload",()=>a.available("special_melee"));
  step({press:["special_melee"]},{held:{jump:true},press:["jump"]});
  for(let i=0;i<80 && !a.struckAt.has(b.slot);i++) {
    step({}, {held:{jump:true}});
    if(a.frame!==a.move.startup_ticks+3) continue;
    const blade=world.weapons.find(s=>s.m===a.move);
    if(blade.dir.y<.9 || view.cameras[0].actionCam.weight) throw Error("Overhead blade did not open on chase");
    await take("地平线纵劈 · Overhead edge",{payload:{
      pos:blade.pos.clone().addScaledVector(blade.dir,blade.length*.48),
      eye:new Vector3(-70,3,23),radius:2}});
  }
  if(!a.struckAt.has(b.slot) || b.pos.y<2) throw Error("Vertical cleave missed the jump");
  a.lock=false;
  until("vertical impact lens",()=>view.cameras[0].actionCam.weight>=.8);
  await portrait("地平线纵劈 · Air intercept","clashCloseup");
  a.lock=true;
  until("first floor strike",()=>world.events.some(e=>e.type==="cleaverGround"));
  const floor=world.events.find(e=>e.type==="cleaverGround");
  await take("地平线纵劈 · Ground strike",{payload:{pos:floor.pos,radius:1.2}});
  ready(4);
  step({x:1,press:["melee"]});
  until("side opener",()=>a.confirmedMelee());
  step({press:["melee"]});
  const arm=()=>world.weapons.find(s=>s.m.variant==="orbitCut");
  until("rocket orbit",()=>arm()?.trail.length===6 && arm().phase==="orbit");
  await take("旋臂断潮 · Rocket arc",{payload:{pos:arm().pos,radius:1.4}});
  until("orbit contact",()=>arm() && a.confirmedMelee());
  step({press:["melee"]});
  until("right arm dock",()=>arm()?.dockBlend>.999 && arm().sampleFrame>5);
  const hand=view.models[a.slot].gear[0].group.getWorldPosition(new Vector3());
  await take("旋臂断潮 · Sword-arm return",{payload:{pos:hand,radius:.82}});
  until("finisher impact",()=>a.move?.meleeBranch==="finish" && a.struckAt.size && view.cameras[0].actionCam.weight>=.8);
  await portrait("断层落刃 · Impact","clashCloseup");
  until("retirement",()=>!a.cloak && !a.move && !world.weapons.length && !view.fx.length);
}

// Both seats use live magazines, weapons, event retirement and particle tails.
// A fresh match per pass restores ammo and HP while retaining the same renderer.
export function chloeMirrorPasses(view,data,stage) {
  const readings=[],r=view.renderer;
  for(let pass=0;pass<3;pass++) {
    const world=new Match(data,["chloe","chloe"],{...stage,P1Spawn:[0,0,0],EnemySpawn:[0,0,18]},view);
    view.motion.length=0;
    const seen=world.f.map(()=>new Set());
    const tick=(input={})=>{
      view.captureMotion(world); world.tick([input,input]); view.events(world.events);
      if(world.frame%3) return;
      view.draw(world,3/60,[0,1]);
      for(const [s,obj] of view.visual) if(obj.visible) seen[s.a.slot].add(s.m.variant);
    };
    function rest() {
      for(let i=0;i<420;i++) {
        tick();
        if(world.f.every(a=>!a.move && !a.stop && !a.down && !a.stun && !a.wake && !a.cloak) &&
          !world.weapons.length && !view.visual.size && !view.fx.length) return;
      }
      throw Error("Mirror effects did not retire");
    }
    tick({press:["sub_shot"]});
    for(let i=1;i<14;i++) tick();
    if(!world.f.every(a=>a.cloak && a.frame===14)) throw Error("Mirror Veil did not release");
    tick({press:["special_shot"]}); rest();
    for(const a of world.f) if(!a.begin("charge_shot")) throw Error("Mirror bind array unavailable");
    rest();
    tick({press:["special_melee"]}); rest();
    // Draw both hands, detached arms and wakes on the same renderer in every pass.
    for(const actor of world.f) {
      const cut=actor.kit.melee.branches[actor.slot ? "right" : "left"].nextMelee;
      actor.startMove(cut,actor.axis,actor.opponent);
    }
    rest();
    for(let i=0;i<=world.f[0].kit.special_melee.ammo_recover_ticks && !world.f.every(actor=>actor.available("special_melee"));i++) world.tick();
    tick({x:1,press:["special_melee"]}); rest();
    if(seen.some(v=>["satellites","satellitePulse","overheadPulse","bindArray","horizon","horizonVertical","orbitCut"].some(k=>!v.has(k))))
      throw Error("Mirror weapons missing "+JSON.stringify(seen.map(v=>[...v])));
    r.getContext().finish();
    readings.push({...r.info.memory,programs:r.info.programs.length});
  }
  if(readings.some(row=>JSON.stringify(row)!==JSON.stringify(readings[0])))
    throw Error("Chloe GPU resources changed after retirement "+JSON.stringify(readings));
  return readings;
}
