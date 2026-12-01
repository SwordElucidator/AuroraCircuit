// Official kits and their directional, transformed and awakening stages at 60 Hz.
// Casts start in isolation so a finisher's prerequisite melee hit cannot move the target.
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {sectionFrontZ} from "../web/projectile-slices.js";
import {Match,prepare} from "../web/combat.js";
import {loadOfficialPackages} from "../web/fighter-packages.js";

const read=path=>JSON.parse(readFileSync(new URL("../"+path,import.meta.url)));
const packages=await loadOfficialPackages(read);
const roster=Object.fromEntries(packages.flatMap(p=>p.entries.map(e=>[e.id,e.definition])));
const data=prepare({defaults:read("assets/game-data.json").defaults,stages:{},roster},{legacyRoster:false});

export function projectileCasts() {
  const cases=[];
  for(const [id,def] of Object.entries(data.roster)) {
    const seen=new Set();
    function visit(move,form,path) {
      if(!move || seen.has(move)) return;
      seen.add(move);
      cases.push({id,form,path,move});
      if(move.variant==="courtWard") cases.push({id,form:"counter",path,move});
      visit(move.branch,form,path+".branch");
      for(const [i,m] of (move.extraBranches??[]).entries()) visit(m,form,path+".extra"+i);
      visit(move.followup,form,path+".followup");
      visit(move.nextStage,form,path+".next");
      visit(move.nextMelee,form,path+".nextMelee");
      visit(move.onHitRush,form,path+".rush");
      for(const [key,m] of Object.entries(move.branches??{})) visit(m,form,path+"."+key);
    }
    for(const [form,kit,ultimate] of [["base",def.moves,def.ultimate],["armor",def.mecha,def.mechaUltimate],["sail",def.phantomKit]]) {
      for(const [key,m] of Object.entries(kit??{})) visit(m,form,key);
      visit(ultimate,form,"ultimate");
    }
    if(id==="ak_amiya") cases.push({id,form:"chant",path:"main_shot",move:def.moves.main_shot});
  }
  return cases;
}
export function projectileDuel(id,distance,terrain={},defender="melody") {
  const w=new Match(data,[id,defender],{radius:200,P1Spawn:[0,0,0],EnemySpawn:[0,0,distance]},terrain);
  for(let i=0;i<15;i++) w.tick();
  return w;
}
export function measureProjectile(c,distance,defense="still") {
  const {id,form,path,move}=c;
  const w=projectileDuel(id,distance);
  const [a,b]=w.f;
  if(form==="armor") a.transform(true);
  if(form==="sail") a.phantomTicks=360;
  if(a.arts) a.arts.emotion=3;
  if(form==="chant") a.arts.chantUntil=a.time+240;
  // Multi-stage awakenings are also measured stage by stage. The next
  // independent weapon must not contribute damage to this weapon's result.
  a.startMove(move.nextStage ? {...move,nextStage:null} : move,a.axis,b);
  const actual=a.move;
  const payloads=new Map(), seen=new WeakMap();
  let release,trigger,hit,plane,damage=0,totalDamage=0, evaded=false,commit=actual.aim_commit_tick;
  function record(key,f,speed,turn) {
    const signature=[key,speed,turn].join("/");
    if(!payloads.has(signature)) payloads.set(signature,{key,fire:f,speed,maxSpeed:speed,turn,volleys:[]});
    const payload=payloads.get(signature),volleys=payload.volleys;
    if(volleys.at(-1)!==f) volleys.push(f);
    return payload;
  }
  const duration=move.variant==="mepe" ? 360 : Math.max(180,move.startup_ticks+move.active_ticks+110);
  for(let f=1;f<=duration;f++) {
    if(form==="counter" && a.moveSpent && !trigger) {
      trigger=f;
      w.hit(b,a,b.kit.special_shot,"beam",a.pos.clone().sub(b.pos).normalize());
    }
    let input={};
    if(defense==="walk" || defense==="walkLeft") input={x:defense==="walk" ? 1 : -1};
    if((defense==="step"||defense==="shield") && release && f>=release+1) {
      input=defense==="shield" ? {press:f===release+1?["shield"]:[],held:{up:true}} :
        {x:1,press:f===release+1?["step"]:[]};
    }
    w.tick([{},input]);
    for(const s of w.weapons) {
      if(s.a!==a) continue;
      if(s.type==="mirrorReturn") commit=s.m.aim_commit_tick;
      const limb=s.type==="limb" && s.phase==="strike", wheel=s.type==="frostTempest", front=s.type==="repulseFront";
      if(s.type!=="bolt" && !limb && !wheel && !front) continue;
      const key=s.m.variant || s.m.projectile_visual_style || s.m.move_id;
      if(!seen.has(s)) {
        let turn=s.locked && !s.helix ? s.turnRate ?? (limb ? .78 : 0) : 0;
        if(s.m.projectile_visual_style==="rose_rocket") turn=Math.min(.65,turn);
        seen.set(s,record(key,f,s.speed ?? (limb ? 33.6 : wheel ? 19.2 : front ? 81 : undefined),turn));
      }
      const payload=seen.get(s);
      payload.maxSpeed=Math.max(payload.maxSpeed,s.speed ?? 0);
      const nose=wheel ? .69*s.radius : front ? .07*s.radius : s.slices ? sectionFrontZ(s) : (s.radius??0)+Math.max((s.front??0)*s.dir.z,-(s.back??0)*s.dir.z);
      if(s.pos.z+nose>=distance) plane??=f;
    }
    for(const e of w.events) {
      if(e.a===b && ["step","shield","shieldBlock"].includes(e.type)) evaded=true;
      if(e.a===a && e.type==="moveRelease") release??=f;
      if(e.type==="tracer" && e.a===a && ["roseSnipe","mirrorReturn"].includes(e.move?.variant)) {
        record(e.move.variant,f,null,0);
        if(e.end.z>=distance-.65) plane??=f;
      }
      const flyingHit=e.delivery==="shot" || e.move?.variant==="frostTempest" ||
        (e.delivery==="wave" && (e.move?.blast_ticks || e.move?.variant==="meridianRecoil"));
      if(e.a===b && e.type==="hit" && e.attacker===a && flyingHit) {
        hit??=f;damage+=e.damage ?? 1;
      }
      if(e.a===b && e.type==="hit" && e.attacker===a) totalDamage+=e.hpLost;
    }
  }
  return {id,form,path,distance,variant:actual.variant,release,trigger,commit,
    payloads:[...payloads.values()],plane,hit,damage,totalDamage,evaded};
}
export function auditProjectiles(distances=[15,25,35]) {
  const rows=[];
  for(const c of projectileCasts()) {
    const trials=distances.map(d=>measureProjectile(c,d));
    if(trials.some(t=>t.payloads.length)) rows.push({...c,move:undefined,
      trials,walk:measureProjectile(c,25,"walk")});
  }
  return rows;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(auditProjectiles(),null,2));
