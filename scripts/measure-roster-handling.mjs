// Fixed 60 Hz inputs against the same officially packaged kits used by the game.
import {realpathSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {projectileDuel} from "./measure-projectiles.mjs";
import {plantsFeet} from "../web/locomotion.js";

export const batches=[
  ["meridian","sylvie"],["eleanor","ak_amiya","rin"],["melody","noel","suzune"],
  ["caster_a","polearm_z","dual_k"],["mecha_s","knight_x","pyro_f"],["chloe","yura"],
];
const keys=["main_shot","sub_shot","special_shot"];
const tap=key=>key==="main_shot" ? {releaseShot:true} : {press:[key]};

function duel(id,form,distance=19) {
  const w=projectileDuel(id,distance),[a]=w.f;
  if(form==="armor") a.transform(true);
  if(form==="sail") a.phantomTicks=360;
  if(a.arts) a.arts.emotion=3;
  if(form==="chant") a.arts.chantUntil=a.time+240;
  return w;
}
function frames(values) {
  const segments=[];
  for(const f of values) {
    const last=segments.at(-1);
    if(last && last[1]===f-1) last[1]=f;
    else segments.push([f,f]);
  }
  return segments;
}
function cadence(id,form,boost) {
  const w=duel(id,form),[a]=w.f, releases=[];
  let dash=false;
  for(let t=1;t<=160;t++) {
    let input=tap(keys[0]);
    if(boost && releases.length && !dash) {input={press:["boost"],x:1};dash=true;}
    w.tick([input]);
    if(w.events.some(e=>e.a===a && e.type==="moveRelease" && e.move.move_id===keys[0])) {
      releases.push(t);dash=false;
      if(releases.length===3) break;
    }
  }
  return releases;
}
function routes(id,form,source) {
  const w=duel(id,form),[a]=w.f, open={};
  for(let t=1;t<=180;t++) {
    w.tick([t===1?tap(source):{}]);
    if(a.move?.move_id!==source) break;
    for(const key of a.weaponCancelRoutes()??[]) (open[key]??=[]).push(a.frame);
  }
  return Object.fromEntries(Object.entries(open).map(([k,v])=>[k,frames(v)]));
}
// Offset 0 is the movement command itself. Each trial sends exactly one attack.
function transition(id,form,key,mode,offset) {
  const w=duel(id,form),[a]=w.f;
  if(mode==="landingBD") {
    a.ground=false;a.pos.y=.14;a.vel.y=-8;
    for(let i=0;i<60 && !a.land;i++) w.tick();
    if(!a.land) throw Error("fixture did not land");
    while(a.land>5) w.tick();
  }
  const movement=[],release=[];
  let anchor=0;
  // A real reverse step takes the second command once its first brake permits it.
  if(mode==="reverseStep") {
    w.tick([{x:1,press:["step"]}]);
    for(let f=1;f<=24;f++) {
      w.tick([{x:-1,...(f===10?{press:["step"]}:{})}]);
      if(w.events.some(e=>e.type==="step" && e.a===a)) {anchor=f;break;}
    }
    if(!anchor) throw Error(id+" missed reverse Step");
  }
  const command={bd:"boost",jump:"jump",step:"step",landingBD:"boost"}[mode];
  for(let f=0;f<100;f++) {
    const press=[];
    if(f===0 && command) press.push(command);
    const at=f===offset;
    if(at && key!==keys[0]) press.push(key);
    const input={x:mode==="neutral"?0:mode==="reverseStep"?-1:1,press,releaseShot:at && key===keys[0]};
    w.tick([input]);
    for(const e of w.events) if(e.a===a) {
      if(["step","dash","jump","boostRecover"].includes(e.type)) movement.push([f,e.type]);
      if(e.type==="moveRelease") release.push([f,e.move.move_id]);
    }
  }
  return {ok:release.length===1 && release[0][1]===key && (mode!=="landingBD" || movement.some(([t,k])=>k==="dash" && t<release[0][0])),
    at:release[0]?.[0]??null, ...(offset===0 ? {movement,release,reverseLead:anchor}: {})};
}
// Put a stocked weapon on the last N ticks of cooldown; send a single tap at
// movement entry and observe the age of the oldest accepted command.
function cooldownWindow(id,form,key,mode) {
  const accepted=[];
  for(let ticks=1;ticks<=20;ticks++) {
    const w=duel(id,form),[a]=w.f;
    a.ammo[key].cd=ticks;
    for(let f=0;f<32;f++) {
      const input=f===0 ? tap(key) : {};
      if(f===0) input.press=[mode,...(input.press??[])];
      input.held=mode==="boost"?{boost:true}:{jump:true};
      input.x=1;
      w.tick([input]);
      if(a.move?.move_id===key) {accepted.push(ticks-1);break;}
    }
  }
  return frames(accepted);
}
function bearing(id,form,key,deg) {
  const w=duel(id,form),[a,b]=w.f;
  w.tick([{press:["boost"],z:1}]);
  for(let i=0;i<6;i++) w.tick([{z:1}]);
  const vec=a.face.clone().applyAxisAngle(a.pos.clone().set(0,1,0),deg*Math.PI/180);
  b.pos.copy(a.pos).addScaledVector(vec,13);
  w.tick([tap(key)]);
  return {turn:a.turnShotTicks,drift:+Math.hypot(a.vel.x,a.vel.z).toFixed(2),planted:!!(a.move && plantsFeet(a.move))};
}
function rifleConfirm(id,form) {
  const w=duel(id,form,15),[a,b]=w.f;
  const shots=[],hits=[],steps=[],dashes=[];
  let nextDash=Infinity,nextShot=1;
  for(let t=1;t<=145;t++) {
    let input={};
    if(t===nextDash) input={press:["boost"],x:.6,z:.8};
    if(t===nextShot) input=tap(keys[0]);
    w.tick([input,hits.length ? {x:-1,press:["step"]}:{}]);
    for(const e of w.events) {
      if(e.a===a && e.type==="moveRelease") {
        shots.push(t);
        if(shots.length<3) {nextDash=t+1;nextShot=t+3;}
      }
      if(e.type==="dash" && e.a===a) dashes.push(t);
      if(e.type==="hit" && e.a===b) hits.push([t,e.kind,b.combo]);
      if(e.type==="step" && e.a===b) steps.push(t);
    }
    if(b.down) break;
  }
  return {shots,hits,dashes,defenderSteps:steps};
}
function elevation(id,form,sign) {
  const w=duel(id,form),[a,b]=w.f;
  a.pos.set(0,sign<0?15:0,0);b.pos.set(0,sign>0?15:0,2);
  w.terrain.height=p=>((p.z>1)===(sign>0)?15:0);
  for(let f=0;f<70;f++) {
    w.tick([f===0?tap(keys[0]):{}]);
    const p=w.weapons.find(p=>p.a===a && (["bolt","beam"].includes(p.type) || (p.type==="limb" && p.phase==="strike")) && p.dir);
    if(p) return {type:p.type,pitch:+(Math.asin(p.dir.y)*180/Math.PI).toFixed(1)};
  }
  return null;
}
export function measureFighter(id,form="base") {
  const w=duel(id,form),[a]=w.f, kit={};
  for(const key of keys) {
    const m=a.kit[key],transitions={};
    for(const mode of ["bd","jump","step","reverseStep","landingBD"]) {
      const offsets=mode==="landingBD"?[0,1,2,3,4]:Array.from({length:12},(_,i)=>i);
      const trials=offsets.map(o=>transition(id,form,key,mode,o));
      transitions[mode]={accepted:frames(offsets.filter((_,i)=>trials[i].ok)),first:trials[0]};
    }
    const angles={};
    for(const deg of [-160,-146,-145,-138,-111,-110,0,110,111,138,145,146,160]) angles[deg]=bearing(id,form,key,deg);
    const opener=transition(id,form,key,"neutral",0);
    // A neutral special may confirm into its own automatic finisher. The
    // startup measurement is the first release; transition trials count every release.
    if(opener.release[0]?.[1]!==key) throw Error([id,form,key,"neutral release"].join("/"));
    kit[key]={variant:m.variant||m.projectile_visual_style||key,startup:opener.at+1,
      transitions,angles,buffer:{bd:cooldownWindow(id,form,key,"boost"),jump:cooldownWindow(id,form,key,"jump")},routes:routes(id,form,key)};
  }
  return {id,form,natural:cadence(id,form,false),bd:cadence(id,form,true),
    confirm:rifleConfirm(id,form),elevation:[elevation(id,form,-1),elevation(id,form,1)],kit};
}
export function variants(id) {
  return ["base",...({mecha_s:["armor"],sylvie:["sail"],ak_amiya:["chant"]}[id]??[])];
}
if(process.argv[1] && import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href) {
  const ids=process.argv.slice(2);
  console.log(JSON.stringify((ids.length?ids:batches.flat()).flatMap(id=>variants(id).map(f=>measureFighter(id,f))),null,2));
}
