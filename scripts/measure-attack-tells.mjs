import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Quaternion,Vector3} from "three";
import {projectileCasts,projectileDuel} from "./measure-projectiles.mjs";
import {defendingLens} from "./measure-combat-readability.mjs";
import {loadRig} from "./character-rsi-rig.mjs";
import {loadOfficialPackages} from "../web/fighter-packages.js";
import {poseFighter} from "../web/choreography.js";
import {scoreFor} from "../web/skill-choreography.js";

// Run from the repository root. The projected landmarks deliberately exclude FX and gear.
const casts=projectileCasts();
const packages=await loadOfficialPackages(path=>JSON.parse(readFileSync(path,"utf8")));
const out=[],reactions=[],movement=[];
const degrees=180/Math.PI;
const round=n=>Number(n.toFixed(2));

function landmarks(rig,camera) {
  const joints=[rig.head,...[0,4].flatMap(i=>[rig.limbs[i].bone,rig.limbs[i+1].bone,rig.limbs[i+1].tip])];
  return joints.map(joint=>{
    const p=joint.getWorldPosition(new Vector3()).project(camera);
    return [p.x*960,p.y*540];
  });
}
function maxDistance(points,rest) {
  return Math.max(...points.map(([x,y],i)=>Math.hypot(x-rest[i][0],y-rest[i][1])));
}
function opening(cur,rigId,c) {
  const [a,b]=projectileDuel(c.id,25).f;
  a.face.set(0,0,1);b.face.set(0,0,-1);
  if(c.form==="armor") a.transform(true);
  if(c.form==="sail") a.phantomTicks=360;
  if(a.arts) a.arts.emotion=3;
  if(c.form==="chant") a.arts.chantUntil=a.time+240;
  const camera=defendingLens(b,a);
  a.startMove(c.move,a.axis,b);
  const m=a.move,score=scoreFor(rigId,m),startup=m.startup_ticks;
  const referenceFrame=Math.min(4,startup-1);
  let first=null,peak=0,pre4=0,head=0,signature=null;
  for(let f=1;f<startup;f++) {
    a.frame=f;
    poseFighter(cur,{...a,move:null,frame:0});
    const rest=landmarks(cur.rig,camera),q=cur.rig.head.getWorldQuaternion(new Quaternion());
    poseFighter(cur,a);
    const points=landmarks(cur.rig,camera),dist=maxDistance(points,rest);
    if(f===referenceFrame) {
      pre4=dist;
      signature=points.map((p,i)=>p.map((v,j)=>v-rest[i][j]));
    }
    if(first===null && dist>=4) first=f;
    peak=Math.max(peak,dist);
    head=Math.max(head,q.angleTo(cur.rig.head.getWorldQuaternion(new Quaternion()))*degrees);
  }
  return {id:c.id,form:c.form,path:c.path,variant:m.variant??"",startup,score:!!score,first,
    peak:round(peak),pre4:round(pre4),head:round(head),signature};
}

// Feed real authored strokes through damage resolution. A ready interval shield must
// absorb the first attack before the same rig can be measured on a confirmed hit.
const strikes=[
  ["light","rin","melee","contact"],["heavy","rin","special_melee","contact"],
  ["thrust","rin","melee.front","contact"],["slam","pyro_f","melee.finish","contact"],
  ["rifle","noel","main_shot","shot"],
];
function receiving(cur,id,armor,rig) {
  for(const [tag,attacker,path,delivery] of strikes) {
    const w=projectileDuel(attacker,25,{},id),[a,b]=w.f;
    if(armor) b.transform(true);
    a.face.set(0,0,1);b.face.set(0,0,-1);
    const m=casts.find(c=>c.id===attacker && c.form==="base" && c.path===path).move;
    const direction=new Vector3(.45,0,.89).normalize(),camera=defendingLens(a,b);
    cur.root.position.copy(b.pos);
    poseFighter(cur,b);
    const rest=landmarks(cur.rig,camera);
    w.hit(a,b,m,delivery,direction);
    const guardedFirst=w.events.some(e=>e.type==="intervalGuard" && e.a===b);
    if(guardedFirst) w.hit(a,b,m,delivery,direction);
    assert.ok(w.events.some(e=>e.type==="hit" && e.a===b),rig+" "+tag);
    poseFighter(cur,b);
    const dx=round(maxDistance(landmarks(cur.rig,camera),rest));
    assert.ok(dx>0,rig+" "+tag+" needs a body reaction");
    reactions.push({rig,tag,attacker,path,guardedFirst,kind:b.hitKind,stroke:b.hitStroke,
      stop:b.stop,dx,clip:!!cur.rig.motion.samples.hit_reaction});
  }
}
function step(cur) {
  for(const side of [-1,0,1]) {
    const w=projectileDuel("noel",25),[a]=w.f;
    a.pos.y=1.5;a.ground=false;
    for(let f=1;f<=25;f++) {
      const input=f<=18 ? {z:1,held:{boost:true}} : f===19 ? {x:side,z:side?0:1,press:["step"]} : {};
      w.tick([input]);
      if(f<19) continue;
      poseFighter(cur,a);
      const q=cur.rig.chest.quaternion.clone();
      poseFighter(cur,{...a,stepCarryX:0,stepCarryZ:0});
      movement.push({side,f,mode:a.mobility,height:a.pos.y,
        chestDeltaDeg:round(q.angleTo(cur.rig.chest.quaternion)*degrees)});
    }
  }
}
for(const entry of packages.flatMap(p=>p.entries)) {
  for(const armor of entry.assets.altModel?[false,true]:[false]) {
    const rig=entry.id==="mecha_s" ? (armor?"mecha_s_mecha":"mecha_s_human") : entry.id;
    const cur=await loadRig(rig,entry.folder+(armor?entry.assets.altModel:entry.assets.standard));
    for(const c of casts.filter(c=>c.id===entry.id && (c.form==="armor")===armor)) out.push(opening(cur,rig,c));
    receiving(cur,entry.id,armor,rig);
    if(entry.id==="noel") step(cur);
  }
}
console.log(JSON.stringify({out,reactions,movement}));
