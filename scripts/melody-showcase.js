import { Vector3 } from "three";
import { CHARGE_TICKS, Match } from "../web/combat.js";
import { skinFrustum } from "./capture-action-camera.js";

export async function captureMelody(view,world,step,take) {
  const [a,b]=world.f, cur=view.models[0];
  const rays=()=>world.weapons.filter(s=>s.a===a && s.type==="beam");
  const bolts=()=>world.weapons.filter(s=>s.a===a && s.type==="bolt");
  function until(label,ready) {
    for (let i=0;i<720 && !ready();i++) step();
    if (!ready()) throw Error("Melody did not reach "+label+" at tick "+world.frame);
  }
  function ready(range) {
    until("recovery",()=>!a.move && !a.land && !a.stop && !b.stun && !b.stop && !b.down && !b.wake &&
      !b.dv && !world.weapons.length && !view.fx.length);
    a.pos.set(0,0,0); b.pos.set(0,0,range);
    a.vel.set(0,0,0); b.vel.set(0,0,0);
    a.face.set(0,0,1); b.face.set(0,0,-1);
    step();
  }
  function pairFrame() {
    const pos=a.pos.clone().lerp(b.pos,.34);
    pos.y+=1.25;
    return {pos,radius:1.5,eye:new Vector3(-5.8,2.1,-6.4)};
  }
  async function record(label,options={},mode=null,beat=0) {
    const {tile,lens}=await take(label,options);
    const c=view.cameras[0].actionCam;
    if (c.mode!==mode || c.beat!==beat || (mode && c.actorSlot!==a.slot))
      throw Error(label+" got "+c.mode+"/"+c.beat+" on seat "+c.actorSlot);
    const sights=cur.spectrum.sights;
    const skin=options.live ? skinFrustum(cur.model,lens) : undefined;
    if (skin && (!skin.vertices || skin.outside)) throw Error(label+" clipped the pilot "+JSON.stringify(skin));
    let wingExtent;
    if (mode==="finisherCutin") {
      const point=new Vector3();
      wingExtent=0;
      for (const {mount} of cur.spectrum.mounts) mount.traverseVisible(node=>{
        const positions=node.geometry?.attributes.position;
        if (!positions) return;
        for (let i=0;i<positions.count;i++) {
          node.localToWorld(point.fromBufferAttribute(positions,i)).project(lens);
          wingExtent=Math.max(wingExtent,Math.abs(point.x),Math.abs(point.y));
        }
      });
      if (wingExtent>=1) throw Error(label+" clipped the unfolded wings at "+wingExtent);
    }
    Object.assign(tile,{lens:options.live ? "action" : "studio",mode,beat,frustum:skin,
      wingExtent,sights:sights.visible ? sights.geometry.attributes.position.count/2 : 0,
      wingBlades:cur.spectrum.mounts.filter(p=>p.phaseBlade).length,
      ribbons:cur.gear.filter(g=>g.ribbon?.mesh.visible).length, rollDeg:c.roll*180/Math.PI,
      crossImpact:view.fx.some(f=>f.wingCross), strike:a.move?.name,
      beams:rays().length,bolts:bolts().length,confirmed:a.struckAt.has(b.slot)});
    return tile;
  }
  for (const [slot,label,count] of [["main_shot","Fingertip · Pulse Needle",1],
    ["charge_shot","Fingertip · Chord Prism",3],["sub_shot","Hip wings · Twin Rail",2]]) {
    ready(15);
    if (slot==="charge_shot") {
      for(let i=0;i<CHARGE_TICKS;i++) step({held:{main_shot:true}});
      step();
    } else if (slot==="main_shot") step({releaseShot:true});
    else step({press:[slot]});
    until(label,()=>bolts().length===count);
    await record(label,slot==="sub_shot" ? {} : {payload:bolts()[0]});
    if (slot==="charge_shot") {
      until("split chord",()=>bolts()[0]?.age>=8);
      await record("Chord Prism · Three-lane spread",{payload:{
        pos:bolts()[0].pos,radius:.7,eye:new Vector3(-1.3,2.5,3.4)}});
    }
  }
  ready(15);
  step({z:-1,press:["special_melee"]});
  until("vault apex",()=>a.move?.variant==="vaultRoll" && bolts().length===2);
  const vault=await record("跃升翻滚 · Covering pair");
  vault.height=a.pos.y;
  ready(10);
  step({press:["special_shot"]});
  until("five sights",()=>a.frame===a.move.startup_ticks-2 && cur.spectrum.sights.visible);
  await record("Full Spectrum · Five-point lock",{payload:pairFrame()});
  until("five-port ignition",()=>rays().length===5 && cur.spectrum.sights.visible);
  await record("Full Spectrum · Five-port ignition");
  until("five beams",()=>rays().length===5 && a.frame>=a.move.startup_ticks+3);
  await record("Full Spectrum · Convergence",{payload:pairFrame()});

  ready(2.4);
  step({press:["melee"]});
  for (const slot of ["melee","melee_2"]) {
    until(slot+" confirm",()=>a.move===a.kit[slot] && a.confirmedMelee());
    step({press:["melee"]});
  }
  until("finisher contact",()=>a.move===a.kit.melee_3 && a.struckAt.has(b.slot) &&
    view.cameras[0].actionCam.mode==="clashCloseup" && view.cameras[0].actionCam.weight>=.60);
  await record("Phase sabers · Confirmed third strike",{live:true},"clashCloseup");

  ready(28);
  step({z:1,press:["special_melee"]});
  until("blitz wings",()=>a.frame===a.move.startup_ticks+2);
  await record("星翼交错闪 · Four-wing deployment",{payload:{
    pos:a.pos.clone().add(new Vector3(0,1.12,0)),radius:1,eye:new Vector3(-1.4,1.5,5.7)}});

  ready(10);
  step({z:1,press:["special_melee"]});
  until("blitz contact",()=>a.struckAt.has(b.slot) && view.cameras[0].actionCam.weight>=.60);
  await record("星翼交错闪 · Confirmed X-cross",{live:true},"clashCloseup");
  step({x:-1,press:["melee"]});
  until("right saber route",()=>a.move?.meleeBranch==="right");
  while (a.move?.nextMelee) {
    const beat=a.move;
    until(beat.name,()=>a.confirmedMelee());
    if (beat.name==="棱光交斩") await record("棱光交斩 · Twin saber ribbons",{},"heavyStrikeFollow");
    step({press:["melee"]});
    until("next saber beat",()=>a.move!==beat);
  }
  until("closing chord",()=>a.move?.impactFx==="wingChord" && a.struckAt.has(b.slot) &&
    view.cameras[0].actionCam.weight>=.60 && view.cameras[0].actionCam.mode==="clashCloseup");
  await record("双翼合剪 · Closing chord",{live:true},"clashCloseup");

  ready(10);
  a.aw=a.def.awaken_max;
  step({press:["awaken"]}); step(); step({press:["awaken"]});
  until("unfolded wings",()=>a.move===a.ultimate && a.frame===a.move.startup_ticks-1);
  await record("终曲 Ⅰ · Spectrum wings",{live:true},"finisherCutin",1);
  until("awakening release",()=>a.move===a.ultimate.nextStage && rays().length===5);
  await record("终曲 Ⅱ · Full burst",{live:true},"finisherCutin",2);
}

// Opposite sides of the same piece of arena cover let both pilots finish their
// volleys. Keep the renderer and its caches across all three complete duels.
export function melodyMirrorPasses(view,data,stage) {
  const readings=[];
  const destructible=new Set(stage.breakableCover?.map(([index])=>index));
  const [x,z,,depth]=stage.cover.find((row,i)=>row[5]==="station" && !destructible.has(i));
  const gap=depth/2+5;
  for (let pass=0;pass<3;pass++) {
    const world=new Match(data,["melody","melody"],{...stage,P1Spawn:[x,0,z-gap],EnemySpawn:[x,0,z+gap]},view);
    view.motion.length=0;
    const seen=world.f.map(()=>new Set());
    const wingMaterials=new Set(), disposed=new Set();
    function track(material) {
      if (wingMaterials.has(material)) return;
      wingMaterials.add(material);
      material.addEventListener("dispose",()=>disposed.add(material));
    }
    function tick(commands=[{},{}]) {
      view.captureMotion(world); world.tick(commands); view.events(world.events);
      if (world.frame%2) return;
      view.draw(world,2/60,[0,1]);
      for (const cur of view.models) for (const {phaseBlade} of cur.spectrum.mounts)
        if (phaseBlade) track(phaseBlade.material);
      for (const fx of view.fx) if (fx.wingCross) fx.lights.forEach(track);
      for (const [s,obj] of view.visual) if (obj.visible) seen[s.a.slot].add(s.type==="beam" ? "beam"+s.index : s.m.projectile_visual_style);
      for (const a of world.f) if (view.models[a.slot].spectrum.sights.visible) seen[a.slot].add("sights");
    }
    function retire() {
      for (let i=0;i<360;i++) {
        tick();
        if (world.f.every(a=>!a.move && !a.stop && !a.land) && !world.weapons.length &&
            !view.visual.size && !view.fx.length && view.models.every(cur=>!cur.spectrum.sights.visible)) return;
      }
      throw Error("Melody mirror effects did not retire");
    }
    for (const key of ["charge_shot","main_shot","sub_shot","special_shot","special_melee"]) {
      for (const a of world.f) {
        const axis=key==="special_melee" ? a.face.clone().negate() : a.axis;
        if (!a.begin(key,undefined,axis)) throw Error("Mirror cast unavailable "+key);
      }
      retire();
    }
    for (const actor of world.f) {
      const target=actor.opponent;
      for (let i=0;i<360 && (actor.wake || actor.down || target.wake || target.down || !actor.available("special_melee"));i++) tick();
      actor.pos.set(0,0,0); target.pos.set(0,0,9);
      actor.face.set(0,0,1); target.face.set(0,0,-1);
      if (!actor.begin("special_melee",undefined,actor.face)) throw Error("Mirror blitz unavailable");
      let wings=false, cross=false;
      for (let i=0;i<100 && actor.move;i++) {
        tick();
        wings ||= view.models[actor.slot].spectrum.mounts.every(p=>p.phaseBlade);
        cross ||= view.fx.some(f=>f.wingCross);
      }
      retire();
      if (!wings || !cross || view.models[actor.slot].spectrum.mounts.some(p=>p.phaseBlade))
        throw Error("Incomplete mirror wing blitz on seat "+actor.slot);
      if (!actor.begin("melee_3",actor.kit.melee.branches.finish)) throw Error("Mirror scissor unavailable");
      retire();
    }
    // Four mounted blades and two private colours for each of the two
    // impact bursts, independently allocated and released by each pilot.
    if (wingMaterials.size!==16 || disposed.size!==wingMaterials.size)
      throw Error("Wing materials retired "+disposed.size+" of "+wingMaterials.size);
    const required=["chord_prism","pulse_needle","rail_flechette","sights","beam0","beam1","beam2","beam3","beam4"];
    if (seen.some(set=>required.some(key=>!set.has(key)))) throw Error("Incomplete mirror "+JSON.stringify(seen.map(set=>[...set])));
    const r=view.renderer;
    r.getContext().finish();
    readings.push({...r.info.memory,programs:r.info.programs.length,
      wingMaterials:wingMaterials.size,retiredWingMaterials:disposed.size});
  }
  if (readings.some(row=>JSON.stringify(row)!==JSON.stringify(readings[0])))
    throw Error("Melody GPU resources changed after retirement "+JSON.stringify(readings));
  return readings;
}
