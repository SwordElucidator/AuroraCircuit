import {pathToFileURL} from "node:url";
import {realpathSync} from "node:fs";
import {projectileDuel} from "./measure-projectiles.mjs";
import {take} from "./measure-contact-handling.mjs";

export const duelGroups=[["meridian","melody","rin"],["noel","ak_amiya","caster_a"],["mecha_s","pyro_f","chloe"],
  ["knight_x","sylvie","eleanor"],["suzune","yura"],["dual_k","polearm_z"]];

export const forms=id=>["base",...({mecha_s:["armor"],sylvie:["sail"]}[id]??[])];
export function setDuel(w,opt,origin=[0,0,0]) {
  const [a,b]=w.f, {mode="N",height=0,lateral=0,form="base"}=opt;
  const mirror=mode==="clash", air=height!==0 || lateral!==0;
  for(const p of mirror || opt.mirrorGuard?[a,b]:[a]) {
    if(form==="armor")p.transform(true);
    if(form==="sail")p.phantomTicks=540;
    if(p.arts)p.arts.emotion=3;
  }
  if(lateral) for(let f=0;f<3;f++)w.tick([{}, {x:lateral,press:f===0?["boost"]:[],held:{boost:true}}]);
  const gap=opt.gap??(mode==="BD"?4.2:mirror||mode==="guard"?2.5:mode==="back"?1.5:3);
  const [x,y,z]=origin;
  a.pos.set(x,y+(opt.grounded?Math.max(-height,0):air?7:0),z);b.pos.set(x,a.pos.y+height,z+gap);
  a.vel.set(0,0,0);if(!lateral)b.vel.set(0,0,0);
  a.ground=(!air || opt.grounded && height>=0);b.ground=(!air || opt.grounded && height<=0);a.face.set(0,0,1);b.face.set(0,0,-1);
}
export function duelReplay(opt={}) {
  const {mode="N",lateral=0,full=false,evade=false}=opt;
  const releases=[0,0];
  let followSent=false;
  let lastMove,stage=0,tapped,contact,blockAt,clashAt;
  const log={moves:[],hits:[],steps:[],cancels:[],blocks:[],clashes:[],responses:[],dash:[],inputs:[],down:null};
  return {log,input(w,t) {
    const [a,b]=w.f,cmd={},def={};let dir=mode==="side"?1:0;
    if(lateral && !log.hits.length && t<=13){def.x=lateral;def.held={boost:true};}
    if(mode==="guard") {
      if(t===1)def.press=["shield"];
      def.held={up:!!opt.holdGuard || blockAt===undefined};
      if(t===blockAt+(opt.counterTap??1))def.press=["melee"];
      if(t===5)cmd.press=["melee"];
    } else if(mode==="clash"){
      if(t===1)cmd.press=def.press=["melee"];
      if(opt.doubleTap && (t===clashAt+1 || t===clashAt+3)){
        cmd.directionTaps=[{id:"right",x:1,z:0}];def.directionTaps=[{id:"left",x:-1,z:0}];
      } else if(!opt.doubleTap && t===clashAt+1){cmd.press=def.press=["step"];cmd.x=1;def.x=-1;}
    } else if(mode==="specialRoute") {
      if(t===1){cmd.press=["special_melee"];cmd.z=opt.stick??0;}
      const m=a.move;
      if(m?.move_id==="special_melee" && !followSent && t>1) {
        const route=a.canLinkMelee()?"melee":(a.weaponCancelRoutes()??[]).find(k=>
          ["melee","main_shot","sub_shot","special_shot"].includes(k) && a.available(k));
        if(route){followSent=true;log.follow={t,route,parent:m.variant??m.move_id};
          if(route==="main_shot")cmd.releaseShot=true;else cmd.press=[route];}
      }
    } else {
      if(mode==="BD" && t===1){cmd.z=1;cmd.press=["boost"];}
      if(t===(mode==="BD"?3:1)){
        cmd.x=dir;cmd.z=["BD","front"].includes(mode)?1:mode==="back"?-1:0;cmd.press=["melee"];
      }
      if(evade && t===7){def.x=1;def.press=["step"];}
      if(log.hits.length && !log.down){def.x=-1;def.press=["step"];}
      if(mode==="art" && t===contact+1)cmd.press=["special_melee"];
      if(mode!=="art" && a.move && tapped!==a.move && a.confirmedMelee() &&
          (full ? (a.move.meleeBranch?!!a.move.nextMelee:stage<3) : stage<3)){
        cmd.press=["melee"];tapped=a.move;
        if((mode==="frontLink" || mode==="backLink") && stage===1) {
          const dir=b.pos.clone().sub(a.pos).setY(0).normalize().multiplyScalar(mode==="frontLink"?1:-1);
          cmd.x=dir.x;cmd.z=dir.z;
        }
      }
    }
    for(const [slot,c] of [cmd,def].entries())if(c.press?.length && !(slot===1&&log.hits.length&&c.press[0]==="step"))
      log.inputs.push([t,slot,...c.press]);
    return [cmd,def];
  },sample(w,t) {
    const [a,b]=w.f;if(a.move!==lastMove){lastMove=a.move;if(a.move)stage++;}
    for(const e of w.events) {
      const p=e.a,m=e.move;
      if(e.type==="moveRelease")releases[p.slot]++;
      if(e.type==="moveRelease")log.moves.push({t,slot:p.slot,key:m.move_id,branch:m.meleeBranch??null,stage:m.chainStep??null});
      if(e.type==="cancelSnap")log.cancels.push([t,p.slot]);
      if(e.type==="step")log.steps.push([t,p.slot]);
      if(e.type==="dash")log.dash.push([t,p.slot]);
      if(e.type==="hit"){
        if(e.attacker===a)contact??=t;
        log.hits.push({t,attacker:e.attacker.slot,releaseNo:releases[e.attacker.slot],key:m.move_id,branch:m.meleeBranch??null,stage:m.chainStep??null,
          stop:e.attacker.stop,victimStop:p.stop,dy:+(p.pos.y-e.attacker.pos.y).toFixed(2),damage:e.hpLost,kind:e.kind});
        if(p.down && !log.down)log.down={t,slot:p.slot};
      }
      if(e.type==="shieldBlock"){blockAt??=t;log.blocks.push({t,stop:[a.stop,b.stop],stun:a.stun,gap:+a.pos.distanceTo(b.pos).toFixed(2)});}
      if(e.type==="bladeClash"){clashAt??=t;log.clashes.push({t,stop:[a.stop,b.stop],gap:+a.pos.distanceTo(b.pos).toFixed(2)});}
    }
    if((t>=clashAt && t<=clashAt+18)||(t>=blockAt && t<=blockAt+36))log.responses.push({
      t,gap:+a.pos.distanceTo(b.pos).toFixed(3),az:+a.pos.z.toFixed(3),bz:+b.pos.z.toFixed(3),
      stop:[a.stop,b.stop],stun:[a.stun,b.stun],states:[a.mobility,b.mobility],moves:[a.move?.move_id??null,b.move?.move_id??null]});
  }};
}
export function duelTrial(id,opt) {
  const w=projectileDuel(id,3,{},opt.mode==="clash" || opt.mirrorGuard?id:"melody");setDuel(w,opt);
  const run=duelReplay(opt);
  for(let t=1;t<=220;t++){w.tick(run.input(w,t));run.sample(w,t);}
  return run.log;
}
export function airSweep(id,form){
  const cases=[];
  for(const mode of ["N","side","BD"])for(const height of [-3.5,-3,-2.5,0,2.5,3,3.5])for(const lateral of [-1,0,1]){
    const opt={mode,height,lateral,form};cases.push({...opt,...duelTrial(id,opt)});
  }
  const extras={};for(const mode of ["front","back","side","art","guard","clash"])extras[mode]=duelTrial(id,{mode,full:true,form});
  for(const mode of ["frontLink","backLink"])extras[mode]=duelTrial(id,{mode,form,gap:1.5,full:true});
  const special=[-1,0,1].map(stick=>({stick,...duelTrial(id,{mode:"specialRoute",form,stick,gap:3})}));
  const close=[];
  for(const mode of ["N","side","BD"])for(const height of [-3.5,0,3.5]) {
    const opt={mode,height,gap:.7,form};close.push({...opt,...duelTrial(id,opt)});
  }
  extras.clashTaps=duelTrial(id,{mode:"clash",form,doubleTap:true});
  extras.guardOwn=duelTrial(id,{mode:"guard",mirrorGuard:true,form,holdGuard:true});
  const ground=[];
  for(const mode of ["N","side","BD"])for(const height of [-3.5,3.5]){
    const opt={mode,height,form,grounded:true};ground.push({...opt,...duelTrial(id,opt)});
  }
  return {id,form,cases,close,ground,extras,special};
}
// Sample both sides of the simulation tick. Parts are physical weapon instances
// and a pair can return just before a later shot departs using the same sockets.
export function relayRun(distance,retreat,offset){
  const w=projectileDuel("chloe",distance),[a,b]=w.f;
  const run=take("gun",{retreat,offset}),positions=[],docks=[],starts=[];
  for(let f=1;f<=215;f++){
    const previousMove=a.move,away=a.partsAway;
    w.tick(run.input(w,f));run.sample(w,f);
    if(a.move!==previousMove && a.move?.variant==="relay")starts.push(f);
    if(away & ~a.partsAway)docks.push({f,returned:away & ~a.partsAway,away:a.partsAway});
    if(w.events.some(e=>e.type==="moveRelease" && e.a===a && e.move.variant==="relay"))
      positions.push({f,distance:+a.pos.distanceTo(b.pos).toFixed(2),beforeMask:away,afterMask:a.partsAway,red:!!a.castRed});
  }
  return {distance,retreat,offset,...run.log,starts,docks,positions};
}
if(process.argv[1] && process.argv[1]!=="-" && import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href){
 const ids=process.argv.slice(2);const series=(ids.length?ids:duelGroups.flat()).flatMap(id=>forms(id).map(f=>airSweep(id,f)));
 const relay=[];for(const distance of [15,21,25,27,30])for(const retreat of [false,true])for(const offset of [0,2,4])relay.push(relayRun(distance,retreat,offset));
 console.log(JSON.stringify({series,relay}));
}
