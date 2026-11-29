import { Vector3 } from "three";
import { CHARGE_TICKS } from "../web/combat.js";
import { skinFrustum } from "./capture-action-camera.js";

export async function captureLily(form,view,world,step,take) {
  const [a,b]=world.f, mecha=form==="mecha_s_mecha";
  function until(label,condition) {
    for(let t=0;t<600 && !condition();t++) step();
    if(!condition()) throw Error(form+" did not reach "+label+" on tick "+world.frame);
  }
  function ready(gap) {
    until("recovery",()=>!a.move && !a.stop && !a.land && !b.stun && !b.down && !b.wake && !world.weapons.length);
    // Each plate starts a fresh training exchange with both fighters ready.
    b.hp=b.def.hp_max;
    if (a.form) a.form=a.def.mecha_form_duration_ticks;
    for (const [slot,r] of Object.entries(a.ammo)) { r.n=a.kit[slot].ammo_max; r.cd=0; }
    a.pos.set(0,0,0); b.pos.set(0,0,gap);
    a.vel.set(0,0,0); b.vel.set(0,0,0);
    a.face.set(0,0,1); b.face.set(0,0,-1);
    for(let i=0;i<8;i++) step();
  }
  async function action(label,mode,beat,pair=false) {
    const tile=await take(label,{live:true});
    const c=view.cameras[0].actionCam;
    if(c.mode!==mode || c.beat!==beat) throw Error(label+" unexpected camera "+c.mode+"/"+c.beat);
    const frusta=(pair ? [a,b] : [a]).map(f=>{
      const base=view.models[f.slot];
      return skinFrustum((f.form ? base.alt : base).model,view.renderCamera);
    });
    Object.assign(tile,{lens:"action",mode,beat,frusta});
    if(frusta.some(f=>!f.vertices || f.outside)) throw Error(label+" clipped "+JSON.stringify(frusta));
  }
  if (mecha) {
    ready(29);
    for(let i=0;i<CHARGE_TICKS;i++) step({held:{main_shot:true}});
    step({z:-1});
    if(a.move?.variant!=="microMissileArc") throw Error("Back release missed the arc");
    until("six airborne missiles",()=>world.weapons.filter(s=>s.type==="bolt" && s.a===a).length===6);
    await take("全翼齐射 · Micro-Missile Arc",{wide:true});
    ready(7);
    step({press:["special_melee"]});
    until("meteor contact",()=>a.move?.variant==="meteorKick" && a.stop && a.struckAt.has(b.slot) && view.cameras[0].actionCam.weight>=.65);
    await action("流星飞踢 · Meteor Kick","clashCloseup",0,true);
  } else {
    ready(19);
    step({releaseShot:true});
    until("rose bud",()=>world.weapons.some(s=>s.type==="bolt" && s.age>=3));
    await take("玫瑰刺 · Rose Bud",{payload:world.weapons.find(s=>s.type==="bolt")});
    ready(19);
    for(let i=0;i<CHARGE_TICKS;i++) step({held:{main_shot:true}});
    step();
    until("crystal rose",()=>world.weapons.some(s=>s.type==="bolt"));
    await take("回旋玫瑰 · Crystal Rose",{payload:world.weapons.find(s=>s.type==="bolt")});
    ready(21);
    step({press:["special_melee"]});
    until("rifle release",()=>world.events.some(e=>e.type==="tracer" && e.move?.variant==="roseSnipe"));
    await take("蔷薇穿星 · Thorn Rapier",{});
  }

  ready(mecha ? 9 : 2.3);
  step(mecha ? {z:-1,press:["special_melee"]} : {x:1,press:["special_melee"]});
  const branch=a.move;
  if (mecha) {
    until("pulse spread",()=>world.weapons.filter(s=>s.type==="bolt" && s.m===branch).length===4);
    await take("圣翼脉冲 · Four-bolt release",{wings:true});
  }
  until("confirmed special",()=>a.move===branch && a.struckAt.has(b.slot) && view.cameras[0].actionCam.weight>(mecha ? .85 : .72));
  await action(branch.name,"clashCloseup",0,true);
  if (!mecha) {
    until("full vortex",()=>a.frame===branch.startup_ticks+branch.active_ticks-1);
    await take("荆棘螺旋 · 220°",{wings:true});
  } else {
    ready(12);
    step({x:1,press:["special_melee"]});
    until("full span",()=>a.move?.variant==="wingWeave" && a.frame===a.move.startup_ticks+9);
    await take("光翼折返 · Wings of Light",{wings:true});
  }
  ready(4.2);
  step({z:1,press:["melee"]});
  for (let i=0;i<280 && !(a.move?.meleeBranch==="finish" && a.stop && view.cameras[0].actionCam.weight>.72);i++) {
    if (a.move?.lilyBeat===(mecha ? "heel" : "lasso") && a.stop && a.struckAt.has(b.slot) &&
        a.frame===a.struckAt.get(b.slot) && a.stop===a.move.hitstop_ticks_override)
      await take(a.move.name,{wings:mecha});
    step({held:{melee:true}});
  }
  await action(mecha ? "合臂震落" : "蔷薇落鞭","clashCloseup",0,true);
  ready(9);
  a.aw=a.def.awaken_max;
  step({press:["awaken"]}); step(); step({press:["awaken"]});
  const opener=a.ultimate;
  until("hero beat",()=>a.move===opener && a.frame===14);
  await action(opener.ultimateName+" Ⅰ","finisherCutin",1);
  until("wide release",()=>a.move===opener && a.frame===opener.startup_ticks+5);
  await action(opener.ultimateName+" Ⅱ","finisherCutin",2,true);
  if(mecha) {
    until("awakening missiles",()=>a.move===opener.nextStage && a.frame===a.move.startup_ticks+9);
    await take("铁天使全弹齐射 · Missile release",{wide:true});
  }
  ready(12);
  step({press:["sub_shot"]});
  until("deploy burst",()=>a.move?.variant==="roseForm" && a.frame===a.move.startup_ticks+6);
  await action(mecha ? "解除机甲 · Revert" : "装着机甲 · Equip","transformHero",0);
  ready(12);
}

// Exercise the live projectile removal path, including trails that outlive the
// body. Render the identical two-seat volley three times after scene warmup.
export function lilyMirrorPasses(view,world,step) {
  const poses=[
    ["moves","main_shot"],["moves","charge_shot"],["moves","special_melee"],["moves","special_shot"],
    ["mecha","charge_shot"],["mecha","main_shot"],["mecha","special_shot"],["mecha","special_shot"],
  ];
  const r=view.renderer, readings=[];
  const cycles=[
    [false,a=>a.kit.special_melee.branch],
    [true,a=>a.kit.special_melee],
    [true,a=>a.kit.special_melee.branch],
    [true,a=>a.kit.special_melee.extraBranches[0]],
    [true,a=>a.kit.melee.branches.left.nextMelee],
    [true,a=>a.kit.melee.branches.right.nextMelee],
    [true,a=>a.kit.melee.branches.front.nextMelee.nextMelee],
  ];
  for(let pass=0;pass<3;pass++) {
    for (const [armored,select] of cycles) {
      for (const a of world.f) {
        a.transform(armored);
        const m=select(a);
        a.startMove(m,a.axis,a.opponent);
        a.frame=m.startup_ticks+Math.floor(m.active_ticks*.70);
      }
      view.captureMotion(world);
      view.draw(world,1/60,[0,1]);
      if (!view.models.every((base,i)=>(world.f[i].form ? base.alt : base).lilyFx?.root.parent))
        throw Error("Missing mirrored pose effect");
    }
    for(const a of world.f) {
      a.move=null; a.transform(false);
      const crack=a.kit.melee.branches.finish, snipe=a.kit.special_melee;
      const pos=a.pos.clone().add(new Vector3(0,1,0)), frame=world.frame;
      view.events([{type:"hit",delivery:"contact",a:a.opponent,attacker:a,move:crack,pos,frame,kind:"heavy",direction:a.face,color:crack.visual_color},
        {type:"fire",a,move:snipe,pos,frame,dir:a.face},
        {type:"tracer",a,move:snipe,pos,frame,end:pos.clone().addScaledVector(a.face,3)}]);
      view.events([{type:"form",pos:a.pos,a}]);
      for(const [i,[kit,slot]] of poses.entries()) {
        const m=a.def[kit][slot], dir=a.face.clone(), right=new Vector3(dir.z,0,-dir.x);
        const pos=a.pos.clone().addScaledVector(dir,1.7).addScaledVector(right,(i-3.5)*.24);
        pos.y+=1;
        world.weapons.push({a,b:a.opponent,m,type:m.is_beam ? "beam" : "bolt",index:i%2,
          age:7,pos,dir,radius:m.is_beam ? m.beam_radius_m : .32,length:3});
      }
    }
    view.captureMotion(world);
    view.draw(world,1/60,[0,1]);
    if(view.visual.size!==poses.length*2) throw Error("Mirror volley did not reach the renderer");
    world.weapons.length=0;
    for(let i=0;i<32;i++) step();
    if(view.visual.size || view.fx.length || view.models.some(b=>b.lilyFx || b.alt.lilyFx)) throw Error("Lily mirror left an active projectile or effect");
    readings.push({...r.info.memory,programs:r.info.programs.length});
  }
  if(readings.some(row=>JSON.stringify(row)!==JSON.stringify(readings[0])))
    throw Error("Lily GPU resource counts changed after retirement "+JSON.stringify(readings));
  return readings;
}
