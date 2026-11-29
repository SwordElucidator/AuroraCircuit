import { Vector3 } from "three";
import { Match, CHARGE_TICKS } from "../web/combat.js";
import { skinFrustum } from "./capture-action-camera.js";

const press=key=>({press:[key]});
const settled=a=>!a.move && !a.stop && !a.stun && !a.down && !a.land && !a.wake && !a.dv;
function wait(world,step,label,ready,limit=680) {
  for(let i=0;i<limit;i++) {
    if(ready()) return;
    step();
  }
  throw Error("Suzune missed "+label+" on tick "+world.frame);
}
function lineUp([a,b],range) {
  // The west runway has open sky above the full ten-metre dome.
  a.pos.set(-29,0,32);b.pos.set(-29,0,32+range);
  a.face.set(0,0,1);b.face.set(0,0,-1);
  a.vel.set(0,0,0);b.vel.set(0,0,0);
}
export async function captureSuzune(view,world,step,take) {
  const [a,b]=world.f, camera=view.cameras[0].actionCam;
  const until=(label,ready)=>wait(world,step,label,ready);
  function ready(range,key) {
    until(key,()=>world.f.every(settled) && !world.weapons.length && (!key || a.available(key)));
    lineUp(world.f,range);
    for(let i=0;i<3;i++) step();
  }
  function study(pos,x,y,z) {
    return {payload:{pos:pos.clone(),radius:1,eye:new Vector3(x,y,z)}};
  }
  const portrait=()=>study(a.pos.clone().add(new Vector3(0,1.02,0)),-1.75,.69,3.32);
  function bolt() {return world.weapons.find(s=>s.type==="bolt" && s.a===a);}
  async function notePhoto(label) {
    until(label,()=>bolt()?.age>=6);
    const s=bolt(), obj=view.visual.get(s), dust=obj.userData.particles;
    if(dust.material.uniforms.family.value!==7 || !obj.getObjectByName("HarmonicStaff") ||
       !obj.children[0].geometry.attributes.finish) throw Error("Incomplete note "+label);
    const {row}=await take(label,study(s.pos.clone().addScaledVector(s.dir,-.42),-1.48,.79,obj.userData.shape==="sixteenths" ? 3.60 : 2.65));
    row.shape=obj.userData.shape;row.particleFamily=dust.material.uniforms.family.value;
    const staff=obj.getObjectByName("HarmonicStaff").geometry.attributes.position;
    row.staffLines=new Set(Array.from({length:staff.count},(_,i)=>staff.getY(i))).size;
  }
  async function live(label,mode,beat) {
    until(label,()=>camera.mode===mode && camera.actorSlot===a.slot && camera.beat===beat &&
      (mode==="finisherCutin" || a.struckAt.has(b.slot)) && camera.weight>.55);
    const {row,lens}=await take(label,{live:true});
    Object.assign(row,{mode:camera.mode,beat:camera.beat,cameraOwner:camera.actorSlot,
      confirmed:mode==="finisherCutin" ? a.encoreCast.beat===beat && a.encoreCast.targetSlot===b.slot : a.struckAt.has(b.slot),
      frustum:skinFrustum(view.models[0].model,lens)});
    row.rollDeg=camera.roll*180/Math.PI;
    if(a.move.guitarBeat) row.move=a.move.guitarBeat;
    if(a.move.guitarBeat==="chordSmash" || a.move.variant==="powerSlideStrum") {
      row.targetFrustum=skinFrustum(view.models[b.slot].model,lens);
      if(row.targetFrustum.outside) throw Error("Cropped target on "+label);
    }
    if(!row.frustum.vertices || row.frustum.outside) throw Error("Cropped "+label+" "+JSON.stringify(row.frustum));
  }
  ready(17,"main_shot"); step({releaseShot:true});
  await notePhoto("Picked eighth · Gem and staff");
  ready(18,"charge_shot");
  for(let i=0;i<CHARGE_TICKS;i++) step({held:{main_shot:true}});
  step();
  until("minor chord release",()=>a.move?.variant==="minorChord" && a.frame===a.move.startup_ticks-1);
  await take("Minor chord · Downstroke",portrait());
  await notePhoto("Minor chord · Beamed sixteenths");
  ready(14,"sub_shot"); step(press("sub_shot"));
  until("duet deployment",()=>world.weapons.filter(s=>s.type==="duetPick" && s.age>=14).length===2);
  const pick=world.weapons.find(s=>s.type==="duetPick");
  await take("Pick duet · Cat-ear plectrum",study(pick.pos.clone().add(new Vector3(0,.3,0)),1.55,.9,2.25));
  await take("Pick duet · Flank deployment",study(b.pos.clone().add(new Vector3(0,1.3,-1)),1,6,-14));
  ready(13,"special_shot"); step(press("special_shot"));
  until("conductor cue",()=>a.move?.variant==="cafeStage" && a.frame===a.move.startup_ticks);
  await take("Café stage · Conductor cue",portrait());
  const field=world.weapons.find(s=>s.type==="cafeStage");
  const stageEye=()=>study(field.pos.clone().add(new Vector3(0,1.6,0)),6,7.4,-13.6);
  until("countdown",()=>field.age>=30);
  await take("Café stage · Countdown",stageEye());
  until("second downbeat",()=>world.events.some(e=>e.type==="stageBeat" && e.beat===1));
  await take("Café stage · Second downbeat",stageEye());
  ready(7,"special_melee"); step(press("special_melee"));
  until("encore shell",()=>world.weapons.some(s=>s.type==="resonanceDome" && s.radius>=8));
  await take("Resonance dome · Power chord",study(a.pos.clone().add(new Vector3(0,2.3,0)),9,7.2,-14));
  ready(19,"special_melee"); step({x:1,...press("special_melee")});
  until("glissando triad",()=>a.move?.variant==="glissandoSpin" && bolt()?.age>=6);
  const spin=await take("滑音回旋 · Glissando spin",study(a.pos.clone().lerp(bolt().pos,.45).add(new Vector3(0,.6,0)),-5,2.7,5.5));
  spin.row.bolts=world.weapons.filter(s=>s.type==="bolt").length;
  const guitarFx=()=>view.models[0].skillFx.guitarBeat;
  ready(11,"special_melee"); step({z:1,...press("special_melee")});
  until("slide cone",()=>guitarFx()?.name==="powerSlideStrum" && !a.struckAt.size);
  await take("Power slide · Resonant cone",study(a.pos.clone().add(new Vector3(0,.88,1.42)),-4.85,1.38,2.18));
  await live("Power slide · Launch","clashCloseup",0);
  for(const [axis,beat,label] of [[{z:1},"staffSpin","Backswing · Five-line staff"],
                                  [{x:1},"risingChord","Syncopation · Rising chord"]]) {
    ready(4,"melee");step({...axis,...press("melee")});
    until("opener contact",()=>a.struckAt.has(b.slot));
    step(press("melee"));
    until(beat,()=>guitarFx()?.name===beat && a.struckAt.has(b.slot));
    if(beat==="risingChord") until("sweep follow-through",()=>guitarFx()?.userData.age>=5);
    const eye=beat==="staffSpin" ? view.models[a.slot].rig.guitar.getWorldDirection(new Vector3())
      .setY(0).normalize().multiplyScalar(3.6).setY(1.12) : new Vector3(-2.8,1.12,2.33);
    const photo=await take(label,study(a.pos.clone().add(new Vector3(0,1.01,.18)),eye.x,eye.y,eye.z));
    photo.row.move=beat;
    if(beat==="staffSpin") {
      step(press("melee"));
      await live("Final chord · Jump smash","clashCloseup",0);
      until("radial stave",()=>guitarFx()?.name==="chordSmash" && guitarFx().userData.age>=6);
      const burst=await take("Final chord · Staves and notes",study(a.pos.clone().add(new Vector3(0,.81,.9)),-3.3,2.4,2.7));
      burst.row.move="chordSmash";
    }
  }
  ready(2.4,"melee");step({x:1,...press("melee")});
  until("directional staff",()=>a.move?.meleeBranch && a.frame>=a.move.startup_ticks && view.models[0].skillFx.guitarEdge?.ribbon.mesh.visible);
  await take("Directional strum · Staff slash",portrait());
  ready(2.2,"melee"); step(press("melee"));
  for(const slot of ["melee","melee_2"]) {
    until(slot+" confirm",()=>a.move?.move_id===slot && a.struckAt.has(b.slot));
    step(press("melee"));
  }
  await live("Third harmonic · Confirmed contact","clashCloseup",0);
  ready(6); a.aw=a.def.awaken_max;
  step(press("awaken"));step();step(press("awaken"));
  await live("Encore Ⅰ · Power chord","finisherCutin",1);
  until("stage handoff",()=>a.move===a.ultimate.nextStage && a.frame>=a.move.startup_ticks);
  await live("Encore Ⅱ · Electric stage","finisherCutin",2);
  until("retirement",()=>!a.move && !world.weapons.length && !view.visual.size && !view.fx.length);
}

// Both players cast toward each other. The same two loaded rigs, scene and renderer
// survive all three matches, including detached wakes past the last simulation bolt.
export function suzuneMirrorPasses(view,data,stage) {
  const readings=[];
  for(let pass=0;pass<3;pass++) {
    const w=new Match(data,["suzune","suzune"],{...stage,P1Spawn:[0,0,0],EnemySpawn:[0,0,16]},view);
    view.motion.length=0;
    const seen=w.f.map(()=>new Set());
    function step(input={}) {
      view.captureMotion(w);w.tick([input,input]);view.events(w.events);
      if(w.frame%4) return;
      view.draw(w,4/60,[0,1]);
      for(const a of w.f) {
        const beat=view.models[a.slot].skillFx.guitarBeat;
        if(beat?.visible) seen[a.slot].add(beat.name);
      }
      for(const [s,obj] of view.visual) if(obj.visible) {
        const kind=s.type==="bolt" ? s.m.variant || s.m.move_id : s.type;
        seen[s.a.slot].add(s.m.ultimateName ? "encore/"+kind : kind);
      }
    }
    const rest=()=>wait(w,step,"mirror retirement",()=>w.frame%4===0 && w.f.every(settled) &&
      !w.weapons.length && !view.visual.size && !view.fx.length);
    for(const key of ["main_shot","charge_shot","sub_shot","special_shot","special_melee","glissandoSpin","powerSlideStrum","staffSpin","risingChord","chordSmash","melee_3"]) {
      const art=["glissandoSpin","powerSlideStrum"].includes(key);
      const route={staffSpin:"front",risingChord:"left",chordSmash:"finish"}[key];
      const slot=art ? "special_melee" : route ? "melee" : key;
      wait(w,step,"mirror reload",()=>w.f.every(a=>a.available(slot)));
      lineUp(w.f, key==="melee_3" ? 2 : art || route ? 26 : 14);
      for(const a of w.f) {
        const axis=key==="glissandoSpin" ? new Vector3(a.face.z,0,0) : key==="powerSlideStrum" ? a.face : new Vector3();
        const opener=a.kit.melee.branches[route];
        if(!a.begin(slot,opener?.nextMelee ?? opener,axis)) throw Error("Mirror could not cast "+key);
      }
      step();rest();
    }
    // Play each encore separately so each musician can land both confirmed beats.
    for(const a of w.f) {
      lineUp(w.f,6);a.awaken();
      if(!a.begin("ultimate")) throw Error("Mirror encore unavailable");
      step();rest();
      if(a.encoreCast?.beat!==2) throw Error("Mirror missed the electric downbeat");
    }
    for(const side of seen) for(const key of ["main_shot","minorChord","duetPick","pickDuet","cafeStage","resonanceDome","glissandoSpin",
        "powerSlideStrum","staffSpin","risingChord","chordSmash","encore/resonanceDome","encore/cafeStage"])
      if(!side.has(key)) throw Error("Mirror pass missed "+key+" after "+[...side].join(", "));
    wait(w,step,"mirror aura retirement",()=>w.frame%4===0 && w.f.every(a=>
      !a.awake && !a.distracted && !a.dispirited && settled(a)) && !w.weapons.length && !view.visual.size && !view.fx.length,
      w.f[1].def.awaken_duration_ticks*1.5+60);
    if(view.models.some(cur=>cur.skillFx.guitarBeat)) throw Error("Guitar effect survived retirement");
    view.renderer.getContext().finish();
    readings.push({...view.renderer.info.memory,programs:view.renderer.info.programs.length});
  }
  if(readings.some(r=>Object.keys(r).some(k=>r[k]!==readings[0][k])))
    throw Error("Suzune mirror GPU counts changed "+JSON.stringify(readings));
  return readings;
}
