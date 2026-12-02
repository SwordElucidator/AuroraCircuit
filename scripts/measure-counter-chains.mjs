import {realpathSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {projectileDuel} from "./measure-projectiles.mjs";
import {duelGroups,forms} from "./measure-melee-duels.mjs";

// The replay functions also run inside the loaded game and its single-file build.
export function chainIds(id,opt){
  if(opt.mode==="cut" || opt.mode==="burst")return [id,opt.mode==="burst"?id:"noel",id,"noel"];
  if(opt.mode==="guard" && opt.foe)return opt.reverse?[id,opt.foe]:[opt.foe,id];
  if(opt.mode==="offset")return opt.reverse?["mecha_s",id]:[id,"mecha_s"];
  return [id,["guard","clash"].includes(opt.mode)?id:"noel"];
}
export function placeChain(w,o,origin=[0,0,0]){
  const [a,b,c,d]=w.f;
  const gap=o.gap??(o.mode==="whiff"?(o.green?105:5):o.mode==="chain" || o.mode==="cut" || o.mode==="finish"?3:2.5);
  const [x,y,z]=origin;
  const apply=(p,form)=>{
    if(form==="armor")p.transform(true);
    if(form==="sail")p.phantomTicks=540;
    if(p.arts)p.arts.emotion=3;
  };
  if(o.mode==="guard" && o.foe){apply(w.f[o.reverse?0:1],o.form);apply(w.f[o.reverse?1:0],o.foeForm);}
  else {
    apply(a,o.mode==="offset" && o.reverse?(o.slowForm??"armor"):o.form);
    if(["guard","clash","burst","offset"].includes(o.mode))apply(b,o.mode==="offset" && !o.reverse?(o.slowForm??"armor"):o.form);
  }
  a.pos.set(x,y,z);b.pos.set(x,y,z+gap);a.face.set(0,0,1);b.face.set(0,0,-1);
  a.opponent=b;b.opponent=a;
  if(c){
    c.pos.set(x-15,y,z-7);d.pos.set(x+(o.thirdX??7),y,z+(o.thirdZ??-.5));d.face.set(-1,0,0);
    c.opponent=b;d.opponent=a;
    if(o.mode==="burst"){a.aw=a.def.awaken_max;b.aw=b.def.awaken_max;}
  }
}
export function chainReplay(o){
  const z={moves:[],starts:[],hits:[],steps:[],dashes:[],shields:[],blocks:[],clashes:[],bursts:[],inputs:[],cancels:[],clockHold:0};
  const defender=o.reverse?0:1,attacker=1-defender;
  const release=[0,0,0,0],prev=[],mob=[],linked=new Set();
  let block,clash,second,first,strike,clock,green;
  return {log:z,input(w,t){
    const [a]=w.f;const cmd=w.f.map(()=>({}));
    function press(slot,key,x=0,z=0){
      const c=cmd[slot];c.x=x;c.z=z;
      if(key==="main_shot")c.releaseShot=true;else (c.press??=[]).push(key);
    }
    if(o.mode==="guard"){
      cmd[defender].held={up:true};if(t===1)press(defender,"shield");
      if(t===5)press(attacker,"melee");
      if(t===block+o.tap)press(defender,"melee");
      if(t>block && !z.hits.length && o.escape!=="none"){press(attacker,o.escape,o.escape==="step"?1:0);if(o.escape==="shield")cmd[attacker].held={up:true};}
    }else if(o.mode==="whiff"){
      if(t===1)press(0,"melee");
      if(!o.green && !o.still && t===(o.evadeAt??7))press(1,"step",1);
      if(t===strike+(o.delay??1) && o.action)press(0,o.action,-1);
    }else if(["chain","cut","finish"].includes(o.mode)){
      if(t===1)press(0,"melee",o.side?1:0,o.front?1:0);
      if(a.move && a.confirmedMelee() && !linked.has(a.move) && (o.mode==="finish" ? !!a.move.nextMelee : (!second && release[0]<2) || (o.mode==="cut" && release[0]===2))){
        press(0,"melee");linked.add(a.move);
      }
      if(o.mode==="chain" && t===second+1)press(0,"step",-1);
      if(o.mode==="chain" && t===second+1+o.delay)press(0,o.action);
      if(o.mode==="cut" && t===(o.fireAt??((o.afterFirst?first:second)+1)))press(3,"main_shot");
    }else if(o.mode==="offset"){
      // Positive offsets mean the fast fighter pressed later.
      const fast=o.reverse?1:0;
      if(t===1+Math.max(0,o.offset))press(fast,"melee");
      if(t===1+Math.max(0,-o.offset))press(1-fast,"melee");
    }else if(o.mode==="clash" || o.mode==="burst"){
      if(o.mode==="burst" && o.awakeFirst && t===1){press(0,"awaken");press(1,"awaken");}
      if(t===(o.awakeFirst?55:1)){press(0,"melee");if(!o.afterHit)press(1,"melee");}
      if(o.mode==="clash" && t===clash+o.delay){
        const slot=o.reverse?1:0;
        if(o.action==="shield" && o.gesture){cmd[slot].directionTaps=[{id:"down",x:0,z:-1},{id:"up",x:0,z:1}];}
        else press(slot,o.action);
      }
      // Meridian's interval guard is passive while idle; punish her rifle startup.
      if(o.afterHit && t===12 && w.f[1].def.character_id==="meridian")press(1,"main_shot");
      if(o.mode==="burst" && !o.awakeFirst && t===(o.afterHit?first:clash)+1){press(0,"awaken");press(1,"awaken");}
    }
    if(["cut","burst"].includes(o.mode) && t===208){press(0,"step",1);press(1,"step",-1);}
    for(let i=0;i<cmd.length;i++){
      const c=cmd[i];if((c.press || c.releaseShot || c.directionTaps) && !(o.mode==="guard" && i===attacker && t>block+1))
        z.inputs.push([t,i,...c.press??[],...(c.releaseShot?["main_shot"]:[]),...(c.directionTaps?["down-up"]:[])]);
    }
    return cmd;
  },sample(w,t){
    const [a,b]=w.f;
    if(w.frame===clock)z.clockHold++;clock=w.frame;
    for(const e of w.events){
      const slot=e.a?.slot,m=e.move;
      if(e.type==="moveRelease"){
        release[slot]++;z.moves.push([t,slot,m.move_id,m.variant??null]);if(slot===0)strike??=t;
      }
      if(e.type==="shieldBlock" && e.a.slot===defender){block??=t;z.blocks.push([t,slot]);}
      if(e.type==="bladeClash"){clash??=t;z.clashes.push(t);}
      if(e.type==="cancelSnap")z.cancels.push([t,slot]);
      if(e.type==="step")z.steps.push([t,slot]);
      if(e.type==="dash")z.dashes.push([t,slot]);
      if(e.type==="awaken")z.bursts.push([t,slot]);
      if(e.type==="hit"){
        const giver=e.attacker.slot;
        if(!giver && slot===1 && e.delivery==="contact"){first??=t;if(release[0]===2)second??=t;}
        z.hits.push([t,giver,slot,m.move_id,e.kind,e.delivery,e.hpLost,e.a.stop]);
      }
    }
    w.f.forEach((p,i)=>{
      if(p.move && p.move!==prev[i])z.starts.push([t,i,p.move.move_id,p.move.variant??null]);
      prev[i]=p.move;
      if(p.mobility==="shield" && mob[i]!=="shield")z.shields.push([t,i]);
      mob[i]=p.mobility;
    });
    if(o.mode==="whiff" && green===undefined && a.move){green=!a.castRed;z.green=green;}
    if(block!==undefined && z.recovered===undefined){
      const h=w.f[attacker];if(!h.stop && !h.stun)z.recovered=t-block;
    }
    if(t===220)z.end={stop:w.f.map(p=>p.stop),stun:w.f.map(p=>p.stun),burst:w.burstCutIn?.remaining??0,frame:w.frame};
  }};
}
export function runChain(id,opt){
  const ids=chainIds(id,opt);
  const seed=projectileDuel(ids[0],3,{},ids[1]);
  let w=seed;
  if(ids.length===4){
    const extra=projectileDuel(id,3,{},"noel");
    const roster=Object.fromEntries([...seed.f,...extra.f].map(p=>[p.def.character_id,p.def]));
    w=new seed.constructor({roster},ids,seed.stage,{});for(let f=0;f<40;f++)w.tick();
  }
  placeChain(w,opt);const run=chainReplay(opt);
  for(let t=1;t<=220;t++){w.tick(run.input(w,t));run.sample(w,t);}
  return {...opt,...run.log};
}
export function chainCases(id,form){
  const opts=[];
  for(const reverse of [false,true])for(const escape of ["step","shield","none"])for(let tap=1;tap<=14;tap++)opts.push({mode:"guard",reverse,escape,tap});
  for(const green of [false,true])for(const action of ["step","boost"])for(const delay of [1,3,6])opts.push({mode:"whiff",green,action,delay});
  opts.push({mode:"whiff",green:false,still:true},{mode:"whiff",green:false});
  for(const side of [false,true])for(const action of ["main_shot","sub_shot","special_shot"])for(const delay of [0,1,3,6])opts.push({mode:"chain",side,action,delay});
  for(const reverse of [false,true])for(const action of ["main_shot","sub_shot","shield","melee"])for(const delay of [1,5,9,10])opts.push({mode:"clash",reverse,action,delay});
  opts.push({mode:"clash",action:"shield",delay:1,gesture:true});
  if(["rin","sylvie","ak_amiya"].includes(id))for(const slowForm of ["armor","base"])for(const reverse of [false,true])for(let offset=-2;offset<=7;offset++)opts.push({mode:"offset",slowForm,reverse,offset});
  for(const afterFirst of [true,false])opts.push({mode:"cut",afterFirst,side:true});
  for(const awakeFirst of [false,true])opts.push({mode:"burst",awakeFirst});
  opts.push({mode:"burst",afterHit:true},{mode:"finish",side:true});
  // Keep a stationary-hit control at exactly the same spacing for each dodge.
  const [gap,evadeAt]=({knight_x:[6,4],suzune:[4.5,7],polearm_z:[8,2]})[id]??[5,7];
  // The camera-right and camera-left cuts pass different shoulders. Position
  // Noel in the incoming lane before the round, never on a hit-confirm tick.
  const lanes=({pyro_f:[[-3,2],[-3,2]],dual_k:[[5,2],[-3,2]],
    sylvie:form==="sail"?[[3,-2],[1.5,-2]]:[[3,2],[-1.5,0]]})[id]??[[3,2],[3,2]];
  return opts.map(o=>{
    if(o.mode==="whiff" && !o.green)return {...o,form,gap,evadeAt};
    if(o.mode==="cut"){const [thirdX,thirdZ]=lanes[o.afterFirst?0:1];return {...o,form,thirdX,thirdZ};}
    return {...o,form};
  });
}
if(process.argv[1] && process.argv[1]!=="-" && import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href){
  const pairs=process.argv.includes("--pairs"), sweep=process.argv.includes("--window-sweep");
  const ids=process.argv.slice(2).filter(arg=>arg!=="--pairs" && arg!=="--window-sweep"),rows=[];
  for(const id of ids.length?ids:duelGroups.flat())for(const form of forms(id)){
    if(sweep){
      const matches=counterMatchups(form), counts=[];
      for(let tap=1;tap<=12;tap++){
        let wins=0;
        for(const match of matches){
          const opt={...match,tap};
          if(chainPassed(opt,runChain(id,opt)))wins++;
        }
        counts.push(wins);
      }
      rows.push({id,form,counts});
    }else{
      const opts=pairs?counterMatchups(form):chainCases(id,form);
      rows.push({id,form,runs:opts.map(o=>runChain(id,o))});
    }
  }
  process.stdout.write(JSON.stringify(rows));
}

// Compare action edges with real releases. A Step which still gets clipped is
// already an escape opportunity and therefore fails a guaranteed punish.
export function chainPassed(o,z){
  const defender=o.reverse?0:1,attacker=1-defender;
  const mine=(events,slot)=>events.filter(e=>e[1]===slot);
  if(o.mode==="guard"){
    const hit=z.hits.find(h=>h[1]===defender),escape=[...mine(z.steps,attacker),...mine(z.shields,attacker)];
    if(z.blocks.length!==1)return false;
    if(o.tap>12)return !hit && !mine(z.starts,defender).length;
    return !!hit && escape.every(e=>e[0]>hit[0]) &&
      mine(z.starts,defender)[0]?.[0]===z.blocks[0][0]+Math.max(5,o.tap);
  }
  if(o.mode==="whiff"){
    if(o.still)return z.hits.some(h=>h[1]===0);
    if(z.hits.length || z.green!==!!o.green)return false;
    if(!o.action)return mine(z.steps,1).length===1;
    const edge=mine(o.action==="step"?z.steps:z.dashes,0);
    return edge.length===1 && edge[0][0]===z.moves[0][0]+o.delay && z.cancels.some(e=>e[0]===edge[0][0]);
  }
  if(o.mode==="chain"){
    const steps=mine(z.steps,0),fire=z.moves.filter(m=>m[2]===o.action && !m[1]);
    const second=z.hits.find(h=>h[3]==="melee_2" && h[1]===0);
    return !!second && steps.length===1 && fire.length===1 && second[0]<steps[0][0] && steps[0][0]<fire[0][0];
  }
  if(o.mode==="clash"){
    const slot=o.reverse?1:0,at=z.clashes[0];
    const starts=(o.action==="shield"?z.shields:z.starts.filter(m=>m[2]===o.action)).filter(e=>e[1]===slot && e[0]>at);
    return z.clashes.length===1 && starts.length===1 && starts[0][0]===at+10 &&
      (o.action==="shield" || z.moves.filter(m=>m[2]===o.action && m[1]===slot && m[0]>at).length===1);
  }
  if(o.mode==="offset"){
    if(o.slowForm==="base" && o.offset===3)return z.clashes.length===1 && !z.hits.length;
    return !z.clashes.length && !!z.hits.length;
  }
  if(o.mode==="finish")return z.hits.length>=3 && z.hits.at(-1)[4]==="knockdown";
  const free=z.end && !z.end.burst && z.end.stop.every(v=>v===0) && z.end.stun.every(v=>v===0)
    && z.steps.filter(e=>e[0]===208).length===2;
  if(o.mode==="burst")return free && z.clockHold===48 && z.bursts.length===2 &&
    z.bursts[0][0]===z.bursts[1][0] && (o.afterHit ? z.hits.length>0 : z.clashes.length===1);
  const cut=z.hits.find(h=>h[1]===3 && h[2]===0 && h[5]==="shot");
  const own=mine(z.hits,0);
  return free && !!cut && own.at(-1)?.[0]<cut[0] && mine(z.moves,0).length===(o.afterFirst?1:2);
}

export function counterMatchups(form){
  const opponents=duelGroups.flat().flatMap(id=>forms(id).map(foeForm=>({foe:id,foeForm})));
  const opts=[];
  for(const opponent of opponents)for(const reverse of [false,true])for(const escape of ["shield","step"])
    opts.push({mode:"guard",form,...opponent,reverse,escape,tap:12});
  return opts;
}
