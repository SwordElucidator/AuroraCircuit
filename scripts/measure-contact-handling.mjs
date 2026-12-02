// Run the same scheduled button edges in the official engine and the browser replay.
import {pathToFileURL} from "node:url";
import {realpathSync} from "node:fs";
import {projectileDuel} from "./measure-projectiles.mjs";

export const gunGroups=[["ak_amiya","caster_a"],["mecha_s","pyro_f","chloe"],["knight_x","sylvie","eleanor"]];
export const meleeGroups=[["meridian","melody","rin","noel"],["ak_amiya","caster_a"],["mecha_s","pyro_f","chloe"],
  ["knight_x","sylvie","eleanor"],["suzune","yura"],["dual_k","polearm_z"]];
export function take(scenario,options={}) {
  const {offset=1,retreat=false,earlyAt=5}=options;
  const log={inputs:[],moves:[],hits:[],steps:[],dashes:[],escapes:[],down:null};
  let tappedMove,oldMove,hitMove,lastRelease=-100,stages=0,firstHit,peak=0;
  let sent=0,linkAt=Infinity;
  return {log,
    input(w,t) {
      const [a,b]=w.f, press=[];
      // A projectile can outlive two later casts. Mark the copy passed into
      // each cast so all pellets keep their original trigger in the event log.
      if (scenario==="gun" && t===1 && options.tagShots!==false) {
        const start=a.startMove;let trigger=0;
        a.startMove=function(m,...args) {
          return start.call(this,m.move_id==="main_shot" ? {...m,handlingTrigger:++trigger} : m,...args);
        };
      }
      let x=0,z=0,releaseShot=false;
      const shoot=scenario==="gun" || scenario==="shotMelee";
      const bdMelee=scenario==="BD" || scenario==="bdFinish";
      const fullRoute=scenario==="bdFinish" || scenario==="sideFinish";
      if(shoot && t===1) {releaseShot=true;sent++;}
      if(scenario==="gun") {
        if(t>=lastRelease+1 && t<=lastRelease+8 && log.moves.length<3) {x=.6;z=retreat?-.8:.8;}
        if(t===lastRelease+1 && sent<3) press.push("boost");
        if(t===lastRelease+1+offset && sent<3) {releaseShot=true;sent++;}
      } else if(scenario==="shotMelee") {
        if(t===linkAt) press.push("melee");
      } else {
        if(bdMelee && t===1) {press.push("boost");z=1;}
        if(t===(bdMelee?3:1)) {
          press.push("melee");
          if(["side","turn","rainbow","sideFinish"].includes(scenario)) x=1;
          if(bdMelee) z=1;
        }
        if(scenario==="art" && t===linkAt) press.push("special_melee");
        if(scenario==="rainbow" && t===linkAt) {press.push("step","melee");x=-1;}
        if((fullRoute || ["N","side","BD","turn","early"].includes(scenario)) && a.move &&
          a.move!==tappedMove && (fullRoute ? !!a.move.nextMelee : stages<3) && (scenario==="early" ? a.frame===earlyAt : a.move===hitMove)) {
          press.push("melee");tappedMove=a.move;
        }
        if(scenario==="turn" && t>1 && !press.length) x=-1;
      }
      if(press.length || releaseShot) log.inputs.push([t,...press,...(releaseShot?["main_shot"]:[])]);
      return [{x,z,press,releaseShot},firstHit && !log.down ? {x:-1,press:["step"]}:{}];
    },
    sample(w,t) {
      const [a,b]=w.f;
      if(a.move!==oldMove) {oldMove=a.move;if(a.move) stages++;}
      for(const e of w.events) {
        if(e.a===a && e.type==="moveRelease") {
          const m=e.move;log.moves.push({t,key:m.move_id,variant:m.variant??null,branch:m.meleeBranch??null,
            stage:m.chainStep??null,name:m.name??null});
          if(m.move_id==="main_shot") lastRelease=t;
        }
        if(e.type==="step") (e.a===a?log.steps:log.escapes).push(t);
        if(e.type==="dash" && e.a===a) log.dashes.push(t);
        if(e.type==="hit" && e.a===b && e.attacker===a) {
          firstHit??=t;hitMove=a.move;
          if(linkAt===Infinity) linkAt=t+1;
          log.hits.push({t,key:e.move.move_id,kind:e.kind,delivery:e.delivery,trigger:e.move.handlingTrigger??null,branch:e.move.meleeBranch??null,
            stage:e.move.chainStep??null,attackerStop:a.stop,victimStop:b.stop,stun:b.stun});
          if(b.down && !log.down) {log.down={t,y:b.pos.y,apex:0,land:null};peak=b.pos.y;}
        }
        if(e.type==="land" && e.a===b && log.down && log.down.land===null) log.down.land=t;
      }
      if(log.down && log.down.land===null) {
        peak=Math.max(peak,b.pos.y);log.down.apex=+(peak-log.down.y).toFixed(3);
      }
    }};
}
export function trial(id,scenario,options={}) {
  const w=projectileDuel(id,options.distance??(scenario==="gun"?15:["BD","bdFinish"].includes(scenario)?5.2:3.4)),[a]=w.f;
  if(options.form==="sail") a.phantomTicks=360;
  if(options.form==="armor") a.transform(true);
  if(a.arts) a.arts.emotion=3;
  if(scenario==="turn") a.face.set(.423,0,-.906).normalize();
  const play=take(scenario,options);
  for(let f=1;f<=215;f++) {w.tick(play.input(w,f));play.sample(w,f);}
  return play.log;
}
export function fighterTrials(id,form="base") {
  const scenarios=["N","side","BD","early","turn","shotMelee","art","rainbow","sideFinish","bdFinish"];
  const melee=Object.fromEntries(scenarios.map(s=>[s,trial(id,s,{form})]));
  const gun=[];
  for(const distance of [9,15,25]) for(const retreat of [false,true]) for(const offset of [0,1,2,4])
    gun.push({distance,retreat,offset,...trial(id,"gun",{form,distance,retreat,offset})});
  const earlyTaps=[1,2,3,4,5].map(earlyAt=>({earlyAt,...trial(id,"early",{form,earlyAt})}));
  return {id,form,melee,earlyTaps,gun};
}
if(process.argv[1] && process.argv[1]!=="-" && import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href) {
  const ids=process.argv.slice(2);
  console.log(JSON.stringify((ids.length?ids:meleeGroups.flat()).flatMap(id=>
    ["base",...({sylvie:["sail"],mecha_s:["armor"]}[id]??[])].map(f=>fighterTrials(id,f)))));
}
