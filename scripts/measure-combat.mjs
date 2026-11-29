// Deterministic 60 Hz input and contact fixtures. Run from either the baseline or current checkout.
import fs from "node:fs";
import {Match,prepare,v} from "../web/combat.js";
import {ArenaTerrain} from "../web/arena-terrain.js";
import {contactMove} from "../web/move-style.js";
import {burstLink} from "../web/ranged-rules.js";
const data=prepare(JSON.parse(fs.readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const forms=Object.values(data.roster).flatMap(d=>d.has_mecha_form ? [[d,false],[d,true]] : [[d,false]]);
const stage={radius:90,P1Spawn:[0,0,0],EnemySpawn:[24,0,0],cover:[],crossings:[]};
const press=key=>key==="main_shot"?{releaseShot:true}:{press:[key]};
function duel(def,armor=false,field=stage){
  const w=new Match(data,[def.character_id,"rin"],field,new ArenaTerrain().setStage(field,"fixture"));
  if(armor) w.f[0].transform(true);
  return w;
}
function trip(def,armor,mode,awake=false,source="main_shot"){
  const w=duel(def,armor),[a]=w.f;
  if(awake)a.awaken();
  const destination={link:"sub_shot",special:"special_shot",unlinked:"melee"}[mode]??"main_shot";
  let first=null,opener=null,dashInput=null,dashAt=null,started=null;
  for(let t=1;t<=240;t++){
    let input=first===null ? (t===1?press(source):{}) : press(destination);
    if(first!==null && mode==="zunda" && dashInput===null){
      input={z:1,press:["boost"]};dashInput=t;
    }
    w.tick([input]);
    if(w.events.some(e=>e.a===a && e.type==="dash"))dashAt=t;
    if(first!==null && started===null && a.move && a.move.move_id===destination &&
        (a.move!==opener || a.canceledMove===opener || a.frame<opener.startup_ticks))started=t;
    for(const e of w.events){
      if(e.type!=="moveRelease"||e.a!==a)continue;
      if(first===null){first=t;opener=e.move;}
      else return {interval:t-first,fromBD:dashAt===null?null:t-dashAt+1,move:e.move.move_id,
        release:[first,t],dashInput,dashAt,started,routed:a.canceledMove===opener};
    }
  }
  return null;
}
function turn(back){
  const w=duel(data.roster.melody),[a]=w.f;a.pos.y=4;a.ground=false;a.vel.set(0,0,9);
  a.face.set(back?-1:1,0,0);let shot,blocked;
  for(let t=1;t<100;t++){w.tick([t===1?press("main_shot"):{}]);if(w.events.some(e=>e.type==="moveRelease"))shot=t;
    if(shot&&!a.move){blocked=t;break;}}
  return {release:shot,free:blocked};
}
function drop(cancel){
  const w=duel(data.roster.knight_x),[a]=w.f;a.pos.y=6;a.ground=false;a.vel.set(0,5,9);
  let start,land,free,drift;const air=[];
  for(let t=1;t<180;t++){
    const before=a.move;
    w.tick([t===1?press("sub_shot"):cancel&&a.move?.move_id==="sub_shot"?press("main_shot"):{}]);
    if(before?.move_id==="sub_shot"&&a.move?.move_id==="main_shot"){start=t;drift=Math.hypot(a.vel.x,a.vel.z);}
    if (start && !a.ground) air.push({t,mode:a.mobility,xz:+Math.hypot(a.vel.x,a.vel.z).toFixed(4),vy:+a.vel.y.toFixed(4),y:+a.pos.y.toFixed(4)});
    if(!land&&w.events.some(e=>e.a===a&&e.type==="land"))land=t;
    if(land&&!a.land){free=t;break;}
  }
  return {routeAt:start??null,land,free,travel:+Math.hypot(a.pos.x,a.pos.z).toFixed(2),air,velocityOnLink:drift};
}
function freshBD(def,armor){
  const w=duel(def,armor),[a]=w.f;
  for(let t=1;t<100;t++){
    w.tick([t===1?{z:1,press:["boost"]}:press("main_shot")]);
    if(w.events.some(e=>e.type==="moveRelease" && e.a===a))return t;
  }
}
function burstExample(id,key,confirm=false){
  const w=duel(data.roster[id]),[a,b]=w.f;b.pos.x=confirm?2:18;
  a.awaken();const first=confirm?"melee":"main_shot";w.tick([press(first)]);
  const opener=a.move;
  let pressed=false;
  for(let i=0;i<80 && a.move===opener;i++){
    let input={};
    if(confirm){if(!pressed && a.confirmedMelee()){pressed=true;input={x:-1,press:["melee"]};}}
    else input=press(key);
    w.tick([input]);
  }
  return {window:opener.cancel_window_start,at:a.canceledMove===opener?a.canceledFrame:null,
    next:a.canceledMove===opener?(a.move?.meleeBranch||a.move?.move_id):null};
}
function movementChain(step=false){
  const w=duel(data.roster.melody),[a,b]=w.f;
  if(step){a.pos.y=b.pos.y=7;a.ground=b.ground=false;}
  b.pos.x=step ? 45 : 12;
  const releases=[],movement=[],hits=[];
  const first=step?"melee":"main_shot";
  for(let t=1;t<=125;t++){
    let input=t===1?press(first):{};
    const limit=step?2:3, move=step?"step":"boost";
    if(releases.length && releases.length<limit){
      if(movement.length<releases.length)input={z:1,press:[move]};
      else input=press("main_shot");
    }
    w.tick([input]);
    for(const e of w.events){
      if(e.a===a && e.type==="moveRelease")releases.push(t);
      if(e.a===a && e.type===(step?"step":"dash"))movement.push(t);
      if(e.type==="hit" && e.attacker===a)hits.push(t);
    }
  }
  return {releases,movement,hits};
}
function routeNotes(m,path){
  const out=[];
  if(["melee","melee_2"].includes(path))out.push(path==="melee"?"N→N2":"N2→N3","命中→前/后/左/右");
  if(m.nextMelee)out.push("命中→"+(m.nextMelee.name||m.nextMelee.move_id));
  if(m.skillCancel)out.push("命中→"+m.skillCancel);
  if(m.bufferCancelRoutes || m.confirmedCancelRoutes)out.push("确认缓冲→"+(m.confirmedCancelRoutes??m.cancel_routes??[]).join("/"));
  if(m.melee_followup)out.push(m.melee_followup+"→melee");
  if(m.wardRiposteRoutes)out.push("盾反→"+m.wardRiposteRoutes.join("/"));
  if(m.followup)out.push("再按→"+(m.followup.variant||m.followup.move_id));
  if(m.onHitRush)out.push("命中自动→"+(m.onHitRush.variant||m.onHitRush.move_id));
  if(m.nextStage)out.push((m.confirmNext?"命中自动→":"自动→")+(m.nextStage.variant||m.nextStage.move_id));
  return out.join(" | ");
}
const impactDefs=[["BR","melody","main_shot","shot"],["heavy shot","polearm_z","charge_shot","shot"],["gerobi","caster_a","special_shot","beam"],["light melee","melody","melee","contact"],["heavy melee","polearm_z","special_melee","contact"],["finisher","melody","melee_3","contact"]];
function impact(def,key,delivery,wall){
  const field={...stage,EnemySpawn:[2,0,0],cover:wall?[[5,0,1,12,8]]:[]};
  const w=duel(def,false,field),[a,b]=w.f,m=a.kit[key];b.dv=100-m.down_value;
  w.hit(a,b,m,delivery,v(1,0,.22).normalize());
  const speed=+Math.hypot(b.vel.x,b.vel.z).toFixed(2),lift=b.vel.y;let apex=0,land=null,walls=0,rebounds=0,wallVelocity=null;
  for(let t=1;t<=160;t++){w.tick();apex=Math.max(apex,b.pos.y);
    for(const event of w.events.filter(e=>e.type==="wallImpact")){
      walls++;if(event.rebound)rebounds++;
      wallVelocity=[b.vel.x,b.vel.z].map(n=>+n.toFixed(2));
    }
    if(land===null&&b.downLandedAt!==null)land=t;if(!b.down&&land!==null)break;}
  return {speed,lift,distance:+Math.hypot(b.pos.x-2,b.pos.z).toFixed(2),apex:+apex.toFixed(2),land,walls,rebounds,wallVelocity};
}
function flinch(def,key,delivery){
  const w=duel(def),[a,b]=w.f,m=a.kit[key],origin=b.pos.clone();
  w.hit(a,b,m,delivery,v(1,0,.22).normalize());
  const initial=Math.hypot(b.vel.x,b.vel.z),stop=b.stop,stun=b.stun,samples=[];
  for(let t=1;t<=65;t++){
    w.tick();
    samples.push({t,xz:+Math.hypot(b.vel.x,b.vel.z).toFixed(4),distance:+b.pos.distanceTo(origin).toFixed(4)});
    if(!b.stop&&!b.stun)break;
  }
  return {initial:+initial.toFixed(2),stop,stun,distance:samples.at(-1).distance,samples};
}
// Sample the real weapon dispatcher as well as the isolated, full-HP hit rule.
// Each range starts a fresh round. Conditional counters need an incoming cast.
function sampleDelivery(def,armor,m){
  const samples=new Set();
  for(const range of [2,12,25]){
    const w=duel(def,armor),[a,b]=w.f;b.pos.x=range;
    const hit=w.hit.bind(w);
    w.hit=(src,dst,part,delivery,...args)=>{
      const accepted=hit(src,dst,part,delivery,...args);
      if(accepted && src===a && dst===b)samples.add([part.variant||part.move_id,delivery,
        part.down_value,dst.stop,dst.stun,dst.down?"DOWN":"hit"].join("/"));
      return accepted;
    };
    a.startMove(m,a.axis,b);
    for(let i=0;i<150 && !b.dead;i++)w.tick();
  }
  return [...samples];
}
const arms=[],timing=[];
for(const [def,armor] of forms){
  const form=def.character_id+(def.has_mecha_form?(armor?"_mecha":"_human"):"");
  const w=duel(def,armor),[a]=w.f;
  const seen=new Set();
  function add(m,path){
    if(!m||seen.has(m))return;
    seen.add(m);
    const delivery=m.is_beam?"beam":contactMove(m)?"contact":"shot";
    const probe=duel(def,armor),[src,dst]=probe.f;
    const damaging=!!(m.damage||m.beam_damage_per_tick||m.funnel_shot_damage);
    if(damaging)probe.hit(src,dst,m,delivery);
    arms.push({form,path,variant:m.variant??"",type:m.paceClass??"",startup:m.startup_ticks,active:m.active_ticks,recovery:m.recovery_ticks,total:m.startup_ticks+m.active_ticks+m.recovery_ticks,cooldown:m.cooldown_ticks,open:m.cancel_window_start??0,end:m.cancel_window_end??0,routes:(m.cancel_routes??[]).join("|"),name:m.name??"",confirm:routeNotes(m,path),dispatch:sampleDelivery(def,armor,m),down:m.down_value,stop:damaging?dst.stop:null,stun:damaging?dst.stun:null});
    for(const k of ["branch","followup","nextMelee","onHitRush","nextStage"])add(m[k],path+"."+k);
    for(const [k,b] of Object.entries(m.branches??{}))add(b,path+"."+k);
    for(const [i,b] of (m.extraBranches??[]).entries())add(b,path+".extra"+i);
  }
  for(const [k,m] of Object.entries(a.kit))add(m,k);add(a.ultimate,"ultimate");
  const blastWeapons=[];
  if(def.awaken_type==="blast"){
    const buttons={natural:"main_shot",link:"sub_shot",special:"special_shot"};
    for(const source of Object.values(buttons))for(const [mode,to] of Object.entries(buttons)){
      if(!burstLink("blast",a.kit[source],a.kit[to],false))continue;
      if(source===to && a.kit[source].ammo_max===1)continue;
      blastWeapons.push({source,to,trial:trip(def,armor,mode,true,source)});
    }
  }
  timing.push({form,blastWeapons,BDinput:freshBD(def,armor),natural:trip(def,armor,"natural"),zunda:trip(def,armor,"zunda"),link:trip(def,armor,"link"),special:trip(def,armor,"special"),
    blast:def.awaken_type==="blast"?Object.fromEntries(["natural","link","special"].map(mode=>[mode,trip(def,armor,mode,true)])):null,
    unlinked:trip(def,armor,"unlinked")});
}
const impacts=impactDefs.map(([type,id,key,delivery])=>({type,open:impact(data.roster[id],key,delivery,false),wall:impact(data.roster[id],key,delivery,true)}));
const flinches=impactDefs.map(([type,id,key,delivery])=>({type,...flinch(data.roster[id],key,delivery)}));
const result={timing,impacts,flinches,burst:{S:burstExample("melody","main_shot"),F:burstExample("rin","melee"),Fconfirm:burstExample("rin","melee",true),E:burstExample("suzune","melee")},triple:movementChain(),step:movementChain(true),turn:{front:turn(false),back:turn(true)},drop:{natural:drop(false),cancel:drop(true)},arms};
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(result,null,2)+"\n");else console.log(JSON.stringify(result,null,2));
