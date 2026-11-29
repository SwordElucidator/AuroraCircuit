// Deterministic 60 Hz replay of the production camera; no RAF jitter in camera deltas.
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {PerspectiveCamera,Vector2,Euler} from "three";
const root=resolve(process.argv[2]||"."), moduleAt=name=>import(pathToFileURL(resolve(root,"web",name+".js")));
const {Match,prepare,v}=await moduleAt("combat"),{View}=await moduleAt("view");
const {buildImpact,triggerImpact,applyImpactKick}=await moduleAt("hit-impact");
const data=prepare(JSON.parse(readFileSync(resolve(root,"assets/game-data.json"))));
const w=new Match(data,["mecha_s","rin"],{radius:48,P1Spawn:[0,0,0],EnemySpawn:[0,0,2.7]});
const [a,b]=w.f, cam=new PerspectiveCamera(46,16/9,.12,650),seat={slot:0,camera:cam,heading:v(),look:v(),mobilityLens:new Vector2()};
let q,old;const trace=[];
const view=Object.assign(Object.create(View.prototype),{motionStyle:"steady",reducedMotion:{matches:false},cameras:[seat],solids:[],
 renderCamera:cam.clone(),models:w.f.map(()=>({impact:buildImpact()})),renderer:{render:(_,lens)=>{q=lens.quaternion.clone()}}});
for(let i=0;i<180;i++){
 w.frame=i;if(i===20){a.mobility="step";a.impulse.set(1,0,0)}
 if(i===37)a.mobility="idle";
 if(i===48){a.transform(true);a.begin("melee_3");a.frame=a.move.startup_ticks;a.struckAt.set(b.slot,a.frame)}
 if(i===55)triggerImpact(view.models[1].impact,{attacker:a,move:a.move,kind:"knockdown",direction:v(1,0,0),pos:b.pos,delivery:"contact"},i);
 if(i>48 && a.move)a.frame++;if(i===87)a.move=null;
 view.drawPerspective(seat,a,b,1/60,i,1280,720,i===0,w.f);
 trace.push({frame:i,roll:new Euler().setFromQuaternion(q,"YXZ").z*180/Math.PI,omega:old?q.angleTo(old)*60*180/Math.PI:0});
 old=q;
}
const fx={accent:1,frame:0,direction:v(1,0,0),finisher:true},impulse=[];
for(let t=0;t<=13;t+=.25){const lens=new PerspectiveCamera();applyImpactKick(lens,fx,t);impulse.push(lens.position.z)}
const signs=impulse.map(Math.sign).filter(Boolean);
const omega=trace.slice(1).map(x=>x.omega);
console.log(JSON.stringify({maxRollDeg:Math.max(...trace.map(x=>Math.abs(x.roll))),peakDegPerSec:Math.max(...omega),
 rmsDegPerSec:Math.sqrt(omega.reduce((s,x)=>s+x*x,0)/omega.length),impulseZeroCrossings:signs.slice(1).filter((v,i)=>v!==signs[i]).length,
 angularDifferenceEnergy:omega.slice(1).reduce((s,x,i)=>s+(x-omega[i])**2,0)/(omega.length-1),trace,impulse},null,2));
