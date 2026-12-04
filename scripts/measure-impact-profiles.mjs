// Run from the repository root. Regenerate the table with --csv.
import {pathToFileURL} from "node:url";
import {projectileCasts,projectileDuel} from "./measure-projectiles.mjs";
import {skillRows} from "../web/armament-hud.js";
import {authoredDelivery,hotShell,impactProfileFor,impactProfiles} from "../web/impact-profiles.js";

export function impactCasts() {
  const entries=[];
  for(const id of new Set(projectileCasts().map(c=>c.id))) {
    const a=projectileDuel(id,7).f[0],def=a.def;
    const forms=[["base",def.moves,def.ultimate]];
    if(Object.keys(def.mecha??{}).length) forms.push(["armor",{...def.moves,...def.mecha},def.mechaUltimate??def.ultimate]);
    if(def.phantomKit) forms.push(["sail",def.phantomKit,def.ultimate]);
    if(id==="ak_amiya") forms.push(["chant",{main_shot:def.moves.main_shot}]);
    for(const [form,kit,ultimate] of forms) {
      const names=new Map(skillRows(id,form==="armor"));
      const seen=new Map();
      function visit(move,path) {
        if(!move) return;
        if(seen.has(move)) {seen.get(move).aliases.push(path); return;}
        const slot=path.split(".")[0];
        const row={id,form,path,aliases:[],move,name:move.name || move.ultimateName || names.get(slot) || slot};
        entries.push(row);seen.set(move,row);
        for(const [key,child] of Object.entries(move.branches??{})) visit(child,path+"."+key);
        for(const [key,child] of [["branch",move.branch],["followup",move.followup],["next",move.nextStage],["nextMelee",move.nextMelee],["rush",move.onHitRush]]) visit(child,path+"."+key);
        for(const [i,child] of (move.extraBranches??[]).entries()) visit(child,path+".extra"+i);
      }
      for(const [key,move] of Object.entries(kit)) visit(move,key);
      visit(ultimate,"ultimate");
    }
  }
  return entries;
}

export function traceCast({id,form,move},gap) {
  const w=projectileDuel(id,gap),[a,b]=w.f, hits=[];
  if(form==="armor") a.transform(true);
  if(form==="sail") a.phantomTicks=360;
  if(a.arts) a.arts.emotion=3;
  if(form==="chant") a.arts.chantUntil=a.time+240;
  const rush=move.variant==="twinRush";
  a.startMove(rush ? a.kit.special_melee : move.nextStage ? {...move,nextStage:null} : move,a.axis,b);
  const active=a.move;
  const emit=w.emit.bind(w);
  w.emit=(type,actor,extra)=>{
    emit(type,actor,extra);
    if(extra?.attacker!==a || (type!=="hit" && type!=="counter") || (rush && extra.move?.variant!=="twinRush")) return;
    hits.push({delivery:extra.delivery??"counter",profile:extra.impactProfile??"heavy",response:extra.response??"stun",
      heat:!!extra.move?.ember,freeze:!!extra.move?.applies_freeze,stun:!!extra.move?.applies_stun_ticks,variant:extra.move?.variant});
  };
  let incoming=false;
  const end=rush ? 240 : Math.max(160,active.startup_ticks+active.active_ticks+100);
  for(let f=0;f<end;f++){
    w.tick();
    if(!incoming && a.move && (active.counter_riposte_damage || active.variant==="courtWard") &&
       a.frame>=Math.max(active.startup_ticks,active.counter_window_start||0)) {
      incoming=true;
      w.hit(b,a,b.kit.melee,active.variant==="courtWard" ? "beam" : "contact",a.pos.clone().sub(b.pos).normalize());
    }
  }
  return {active,hits};
}

const labels={armor:"霸体承伤",blowaway:"弹飞",launch:"上挑／浮空",freeze:"冰冻",stun:"麻痹",stagger:"硬直"};
const unique=arr=>[...new Set(arr)];
export function measureImpactProfiles(){
  return impactCasts().map(c=>{
    const trials=[2,7,9,16,26].map(d=>traceCast(c,d));
    const m=trials[0].active,hits=trials.flatMap(t=>t.hits);
    const base=impactProfileFor(m,authoredDelivery(m),c.id,c.form==="armor");
    return {id:c.id,form:c.form,path:c.path,aliases:c.aliases,name:c.name,
      profiles:hits.length ? unique(hits.map(h=>h.profile)) : base ? [base] : [],
      reactions:unique(hits.map(h=>h.response)),deliveries:unique(hits.map(h=>h.delivery)),
      statuses:[...(hits.some(h=>h.freeze)?["霜冻"]:[]),...(hits.some(h=>h.stun)?["麻痹"]:[])],
      heat:hits.some(h=>h.heat) || hotShell(m),
      hits:hits.length};
  });
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const rows=measureImpactProfiles();
  if(!process.argv.includes("--csv")) console.log(JSON.stringify(rows,null,2));
  else{
    const quote=s=>'"'+String(s).replaceAll('"','""')+'"';
    console.log("角色,形态,技能路径,同招别名,招式,打击类型,实测投送,实测受击,命中段携带状态,附身余焰,五距离命中数,归类依据");
    for(const r of rows) console.log([r.id,r.form,r.path,r.aliases.join(" / "),r.name,
      r.profiles.map(k=>impactProfiles[k].label).join(" / ")||"辅助／机动",r.deliveries.join(" / "),
      r.reactions.map(k=>labels[k]).join(" / "),r.statuses.join(" / "),r.heat?"是":"",r.hits,r.hits?"实测":"配置"].map(quote).join(","));
  }
}
