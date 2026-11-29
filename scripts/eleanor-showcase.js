import { Vector3 } from "three";
import { CHARGE_TICKS, Match } from "../web/combat.js";

export async function captureEleanor(view,world,step,take) {
  const [a,b]=world.f;
  const camera=()=>view.cameras[0].actionCam;
  const weapon=(variant,type)=>world.weapons.find(s=>s.a===a && s.m.variant===variant && s.type===type);
  function until(label,condition) {
    for (let i=0;i<600 && !condition();i++) step();
    if (!condition()) throw Error("Eleanor missed "+label+" at tick "+world.frame);
  }
  function ready(range,slot) {
    until("recovery",()=>world.f.every(f=>!f.move && !f.stun && !f.down && !f.wake && !f.stop && !f.land) &&
      !world.weapons.length && (!slot || a.available(slot)));
    a.pos.set(0,0,0); b.pos.set(0,0,range);
    for (const actor of world.f) {
      actor.vel.set(0,0,0); actor.hp=actor.def.hp_max;
    }
    a.face.set(0,0,1); b.face.set(0,0,-1);
    step();
  }
  async function photo(label,options={}) {
    const tile=await take(label,options);
    Object.assign(tile,{lens:options.live ? "action" : "studio",mode:camera().mode,beat:camera().beat});
    return tile;
  }
  async function solid(label,s) {
    const obj=view.visual.get(s);
    if (!obj?.children[0]?.geometry.attributes.finish || !obj.children[1]?.material.isShaderMaterial)
      throw Error("Missing solid "+label);
    const right=new Vector3(s.dir.z,0,-s.dir.x).normalize();
    const eye=s.dir.clone().multiplyScalar(s.radius*3.9).addScaledVector(right,s.radius*2.4);
    eye.y+=s.radius*1.4;
    const tile=await photo(label,{payload:{pos:s.pos,radius:s.radius,eye}});
    tile.payload=s.m.projectile_visual_style;
    tile.vertices=obj.children[0].geometry.attributes.position.count;
  }
  ready(15);
  step({releaseShot:true});
  until("palm ray",()=>weapon("giltRay","beam")?.age>=4);
  await photo("Gilt Ray · Palm release",{wide:true});
  ready(20);
  for(let i=0;i<CHARGE_TICKS;i++) step({held:{main_shot:true}});
  step();
  until("first waltz beat",()=>weapon("starBall","bolt")?.age>=5);
  until("second fan",()=>a.frame===a.move.startup_ticks+15);
  await photo("Star Waltz · Second beat",{wide:true});
  until("pearl separation",()=>a.frame===a.move.startup_ticks+27);
  const pearl=world.weapons.find(s=>s.type==="bolt" && s.index===6 && s.age>22 && s.a===a);
  await solid("Astral Pearl · Armillary",pearl);
  ready(5);
  step({press:["sub_shot"]});
  until("open mirror",()=>weapon("courtWard","ward")?.age>=6);
  await photo("Court Ward · Mirror",{payload:{pos:weapon("courtWard","ward").pos,radius:.8,eye:new Vector3(-1.8,.60,4.8)}});
  b.begin("special_melee");
  until("reflected star",()=>camera().mode==="parrySnap" && world.weapons.some(s=>s.a===a && s.b===b && s.type==="bolt"));
  await photo("Court Ward · Deflection",{live:true});
  // Let the slower outer ring meet the mirror before lowering it.
  until("last incoming ring",()=>!world.weapons.some(s=>s.type==="bolt" && s.a===b && s.pos.z>a.pos.z-.5));
  step({releaseShot:true});
  if (a.canceledMove?.variant!=="courtWard" || camera().mode!=="parrySnap") throw Error("Missing ward riposte "+JSON.stringify({move:a.move?.variant,from:a.canceledMove?.variant,frame:a.frame,age:a.time-a.wardLocalAt,stun:a.stun,mode:camera().mode,ammo:a.ammo.main_shot}));
  await photo("Gilt Ray · Riposte",{live:true});
  ready(14);
  step({press:["special_shot"]});
  until("eclipse",()=>weapon("blackSun","gravityWell")?.age>=32);
  await photo("Black Sun · Eclipse",{payload:{pos:weapon("blackSun","gravityWell").pos,radius:1.65}});
  ready(22,"special_melee");
  step({press:["special_melee"]});
  until("crown",()=>weapon("starCrown","bolt")?.age===5);
  await photo("Star Crown · Two rings",{payload:{
    pos:a.pos.clone().add(new Vector3(0,1.6,2.2)),radius:1,eye:new Vector3(1.5,1.05,7.2)}});
  until("core separates from the halo",()=>weapon("starCrown","bolt")?.age===28);
  await solid("Crown Star · Gilded dart",weapon("starCrown","bolt"));
  ready(16,"special_melee");
  step({x:1,press:["special_melee"]});
  until("gliding fan",()=>a.move?.variant==="astralSweep" && a.frame===a.move.startup_ticks+14);
  await photo("星环扫射 · Astral Halo Sweep",{wide:true});
  until("full sweep",()=>a.frame===a.move.startup_ticks+24);
  await photo("Halo Sweep · Sidestep lanes",{payload:{
    pos:a.pos.clone().add(new Vector3(-1.4,.8,6.3)),radius:1,eye:new Vector3(-6.3,14,.2)}});

  ready(10.8,"special_melee");
  step({z:1,press:["special_melee"]});
  const effect=name=>view.fx.find(f=>f.mesh.name===name);
  until("heel seal and wake",()=>effect("Heel sigil") && effect("Propulsion rings") && a.pos.z>3);
  await photo("星庭突刺 · Heel seal and propulsion",{payload:{
    pos:new Vector3(0,.75,3.3),radius:1,eye:new Vector3(-9.6,4.1,2.5)}});
  until("lunge contact",()=>a.struckAt.has(b.slot) && camera().mode==="clashCloseup" && camera().weight>.72);
  await photo("礼剑连斩 · Confirmed thrust",{live:true});
  ready(4.4);
  step({z:1,held:{melee:true}});
  for (const [i,line] of ["Low","High","Centre"].entries()) {
    const name="Foil tip "+(i+1);
    for (let t=0;t<150 && !effect(name);t++) step({held:{melee:true}});
    const glint=effect(name);
    if (!glint) throw Error("Missing "+name);
    const center=a.pos.clone().lerp(b.pos,.52); center.y+=1.05;
    await photo("王庭三连刺 · "+line+" line",{payload:{
      pos:center,radius:.7,eye:new Vector3(-5.6,1.1,1.9)}});
  }
  for (let i=0;i<90 && !effect("Astrolabe detonation");i++) step({held:{melee:true}});
  until("astrolabe contact",()=>effect("Astrolabe detonation") && camera().mode==="clashCloseup" && camera().weight>.65);
  await photo("星冠终刺 · Astrolabe contact",{live:true});
  ready(4.4);
  step({x:1,held:{melee:true}});
  for (let i=0;i<180 && !(a.move?.foilStroke==="turn" && a.frame>=a.move.startup_ticks+6);i++) step({held:{melee:true}});
  if (a.move?.foilStroke!=="turn") throw Error("Cross-over missing");
  await photo("星纹回旋刺 · Cross-over",{payload:{
    pos:a.pos.clone().add(new Vector3(0,.95,0)),radius:1,eye:new Vector3(-3.6,1.4,2.2)}});
  ready(2.3);
  step({press:["melee"]});
  for (const slot of ["melee","melee_2"]) {
    until("confirmed "+slot,()=>a.move?.move_id===slot && a.struckAt.has(b.slot) && !a.stop && a.frame>=a.move.cancel_window_start);
    step({press:["melee"]});
  }
  until("foil finish",()=>a.move?.move_id==="melee_3" && camera().mode==="clashCloseup" && camera().weight>.65);
  await photo("Light Foil · Third hit",{live:true});
  ready(7);
  a.aw=a.def.awaken_max;
  step({press:["awaken"]}); step(); step({press:["awaken"]});
  for (const [beat,label] of [[1,"Eclipse · Field contact"],[2,"Star Crown · Finisher"]]) {
    until(label,()=>camera().mode==="finisherCutin" && camera().beat===beat && camera().weight>.69);
    // Wait for the live lens to settle after the confirmed cut between beats.
    for (let i=0;i<(beat===2 ? 12 : 3);i++) step();
    if (camera().mode!=="finisherCutin" || camera().beat!==beat || a.eclipseCast.beat!==beat || a.eclipseCast.targetSlot!==b.slot) throw Error("Unconfirmed "+label);
    await photo(label,{live:true});
  }
  until("retirement",()=>!a.move && !world.weapons.length && !view.visual.size && !view.fx.length);
}

// Retain the same renderer and caches while exhausting both seats' live
// projectile, field, ward and detached particle lifetimes on each pass.
export function eleanorMirrorPasses(view,data,stage) {
  const readings=[], renderer=view.renderer;
  for (let pass=0;pass<3;pass++) {
    const w=new Match(data,["eleanor","eleanor"],{...stage,P1Spawn:[0,0,0],EnemySpawn:[0,0,17]},view);
    // Parallel lanes let both mirrors finish even the interruptible illumination.
    for (const actor of w.f) { actor.lock=false; actor.face.set(1,0,0); }
    view.motion.length=0;
    const seen=w.f.map(()=>new Set());
    const seals=new Set();
    function tick(input={},other=input,drawAll=false) {
      view.captureMotion(w); w.tick([input,other]); view.events(w.events);
      if (!drawAll && w.frame%5) return;
      view.draw(w,(drawAll ? 1 : 5)/60,[0,1]);
      for (const f of view.fx) if (f.court) seals.add(f.mesh.name);
      for (const [s,obj] of view.visual) if (obj.visible) seen[s.a.slot].add(s.m.variant);
    }
    function rest() {
      for (let i=0;i<580;i++) {
        tick();
        if (w.f.every(a=>!a.move && !a.down && !a.stun && !a.wake && !a.stop && !a.land) &&
            !w.weapons.length && !view.visual.size && !view.fx.length) return;
      }
      throw Error("Mirror cast did not retire");
    }
    for (const input of [{press:["sub_shot"]},{releaseShot:true},{press:["special_shot"]},{press:["special_melee"]}]) {
      tick(input); rest();
    }
    for (const actor of w.f) if (!actor.begin("charge_shot")) throw Error("Mirror waltz unavailable");
    rest();
    while (w.f.some(a=>!a.available("special_melee"))) tick();
    tick({z:1,press:["special_melee"]}); rest();
    while (w.f.some(a=>!a.available("special_melee"))) tick();
    for (const actor of w.f) actor.face.set(1,0,0);
    tick({x:1,press:["special_melee"]}); rest();
    // Each fencer completes a real contact chain in front of both cameras.
    for (const attacker of w.f) {
      const defender=attacker.opponent;
      attacker.lock=defender.lock=true;
      attacker.pos.set(0,0,0); defender.pos.set(0,0,4.4);
      attacker.face.set(0,0,1); defender.face.set(0,0,-1);
      for (let i=0;i<180 && !defender.down;i++) {
        const input={z:i===0 ? 1 : 0,held:{melee:true}};
        tick(attacker.slot===0 ? input : {},attacker.slot===1 ? input : {},true);
      }
      if (!defender.down || attacker.move?.foilStroke!=="astrolabe") throw Error("Mirror foil finish missing");
      rest();
    }
    for (const name of ["Heel sigil","Propulsion rings","Foil tip 1","Foil tip 2","Foil tip 3","Astrolabe detonation"])
      if (!seals.has(name)) throw Error("Mirror pass missed "+name);
    for (const seat of seen) for (const variant of ["courtWard","giltRay","blackSun","starCrown","starBall","astralSweep"])
      if (!seat.has(variant)) throw Error("Mirror pass missed "+variant);
    renderer.getContext().finish();
    readings.push({...renderer.info.memory,programs:renderer.info.programs.length,effects:[...seals].sort()});
  }
  if (readings.some(row=>JSON.stringify(row)!==JSON.stringify(readings[0])))
    throw Error("Eleanor resources changed after retirement "+JSON.stringify(readings));
  return readings;
}
