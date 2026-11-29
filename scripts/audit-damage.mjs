// Sample actual HP loss from one activation in the fixed-step match. The CSV
// includes isolated stages as well as complete held-input melee routes.
import {readFileSync, writeFileSync} from "node:fs";
import {Match, prepare} from "../web/combat.js";
import {skillRows} from "../web/armament-hud.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const ranges=[1.6,3.5,5,9,16,24,34];
const axes={N:{},front:{x:1},left:{z:-1},right:{z:1},back:{x:-1}};
const directions={N:"中立",front:"前",left:"左",right:"右",back:"后"};
const rows=[];
function simulate(id,form,move,route,range) {
  const w=new Match(data,[id,"rin"],{radius:100,P1Spawn:[0,0,0],EnemySpawn:[range,0,0]});
  const [a,b]=w.f;
  if(form==="机甲") a.transform(true);
  if(form==="满帆") a.phantomTicks=600;
  if(form==="共振") a.syncTicks=600;
  if(move.ultimateName) a.awake=600;
  const confirmedRush=move.variant==="twinRush";
  if(!route) a.startMove(confirmedRush?a.kit.special_melee:move,a.axis,b,true);
  const hits=[];let reversed=false, ticks=0, openingDamage=0;
  const emit=w.emit.bind(w);
  w.emit=(type,actor,event={})=>{
    if((type==="hit" || type==="burn" || type==="counter") && event.attacker===a && (event.victim??actor)===b) {
      if(confirmedRush && event.move?.variant!=="twinRush") openingDamage+=event.hpLost;
      else hits.push({amount:event.hpLost,rate:event.correction,part:event.move?.variant||type});
    }
    return emit(type,actor,event);
  };
  for(;ticks<450;ticks++){
    // A counter is sampled against one incoming melee in its authored window.
    const counterReady=move.counter_stun_ticks && a.frame>=move.counter_window_start;
    const mirrorReady=move.variant==="courtWard" && a.frame>=move.startup_ticks;
    if(!reversed && (counterReady||mirrorReady) && a.move===move && range<=2) {
      reversed=true;w.hit(b,a,b.kit.melee,"contact");
    }
    const input=route ? {held:{melee:true},...(ticks===0?axes[route]:{})} : {};
    if(route==="N" && a.move && a.move.move_id!=="melee_3" && a.confirmedMelee()) input.press=["melee"];
    w.tick([input]);
    if(b.down || b.dead || (!a.move && !b.ember && !w.weapons.length && !a.mepeTicks))break;
  }
  return {damage:b.def.hp_max-b.hp-openingDamage,hits,range};
}
for(const [id,def] of Object.entries(data.roster)) {
  const forms=[["常态",def.moves,def.ultimate]];
  if(def.has_mecha_form) forms.push(["机甲",def.mecha,def.mechaUltimate]);
  if(def.phantomKit) forms.push(["满帆",def.phantomKit,def.ultimate]);
  if(id==="meridian") forms.push(["共振",def.moves,def.ultimate]);
  for(const [form,kit,ultimate] of forms){
    const labels=Object.fromEntries(skillRows(id,form==="机甲"));
    function add(move,path,name,route) {
      const trials=ranges.map(range=>simulate(id,form,move,route,range));
      const best=trials.reduce((a,b)=>a.damage>=b.damage?a:b);
      const fields=["damage","beam_damage_per_tick","funnel_shot_damage","prism_follow_damage","trap_damage","shockwave_damage","counter_riposte_damage","collapseDamage","cloneDamage"];
      const payload=Object.fromEntries(fields.filter(k=>move[k]>0).map(k=>[k,move[k]]));
      for(const k of ["spiritSword","spiralVolley","frostDecoy"])if(move[k])payload[k]=move[k].damage;
      if(move.spiritSword)payload.finishDamage=move.spiritSword.finishDamage;
      rows.push({id,actor:def.display_name,form,path,name,variant:move.variant||"",rate:move.damage_correction_per_hit_pct,down:move.down_value,payload,...best});
    }
    function visit(move,path,name) {
      if(!move)return;
      add(move,path,move.name||name);
      for(const key of ["branch","followup","onHitRush","nextMelee","nextStage"])
        if(move[key])visit(move[key],path+"."+key,move[key].ultimateName||name);
      for(const [i,m] of (move.extraBranches||[]).entries())visit(m,path+".extra"+(i+1),m.variant||name);
      for(const [dir,m] of Object.entries(move.branches||{}))visit(m,path+"."+dir,m.name);
    }
    for(const [k,m] of Object.entries(kit))visit(m,k,labels[k]||k);
    visit(ultimate,"ultimate",ultimate.ultimateName);
    for(const [dir,label] of Object.entries(directions)){
      const opener=dir==="N"?kit.melee:kit.melee.branches[dir];
      add(opener,"route."+dir,label+"格出完",dir);
    }
  }
}
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(rows));
if(process.argv[3]){
  const before=process.argv[4]?JSON.parse(readFileSync(process.argv[4])):[];
  const key=r=>[r.id,r.form,r.path].join("/");
  const prior=new Map(before.map(r=>[key(r),r]));
  const quote=v=>'"'+String(v).replaceAll('"','""')+'"';
  const lines=[["角色","形态","招式路径","招式或连段","变体","调整前实扣","调整后实扣","取样距离（米）","命中明细（伤害@剩余补正%）","本段命中后补正扣点","本段倒地值","基础伤害字段（派发取用）"]];
  for(const r of rows)lines.push([r.actor,r.form,r.path,r.name,r.variant,["courtWard","twinRush"].includes(r.variant)?"":prior.get(key(r))?.damage??"",r.damage,r.damage?r.range:"",r.hits.map(h=>h.amount+"@"+h.rate+" "+h.part).join(" / "),r.rate,r.down,JSON.stringify(r.payload)]);
  writeFileSync(process.argv[3],"\ufeff"+lines.map(line=>line.map(quote).join(",")).join("\r\n")+"\r\n");
}
