import {beamStep} from "./beam-flight.js";
import {punishes} from "./nightmare-punishes.js";
import {canAimAt,CHARGE_TICKS} from "./combat.js";

const keys=["main_shot","charge_shot","sub_shot","special_shot","special_melee","melee"];
// Estimate actual delivered damage (including delayed rounds) for an ally's
// firing opportunity, rather than ranking a gerobi by one tick of damage.
export function crossfireInput(a,b,axis,travel,gap,defensive=false,routes){
  const kit=a.def.character_id+(a.def.has_mecha_form && a.form?"_armor":"");
  const band=gap<6.5?0:gap<12.5?1:gap<20?2:gap<29?3:4;
  const lateral=b.vel.z*axis.x-b.vel.x*axis.z;
  const side=Math.sign(lateral)||1;
  const dirs=[{x:0,z:0},axis,{x:-axis.z*side,z:axis.x*side},{x:-axis.x,z:-axis.z}];
  const opening=b.land || b.stun ? 1 : b.move || b.opponent!==a ? 2 : 0;
  const candidates=punishes[kit]?.[band*3+opening] ?? [];
  for(const [code,score] of candidates){
    if(score<12)break;
    const slot=Math.floor(code/4),chord=code%4,k=keys[slot],m=a.kit[k];
    if(routes && !routes.includes(k))continue;
    const input=["neutral","front","side","back"][chord];
    const selected=(slot===5?a.meleeFor(chord===2?"left":input):
      [m.branch,...(m.extraBranches||[])].find(q=>q?.input===input))||m;
    if(!a.available(k,selected,!!routes) || !canAimAt(a,b,selected) || (slot===1 && a.charge<CHARGE_TICKS))continue;
    if((slot===5 || m.rush_distance_m) && (Math.abs(a.pos.y-b.pos.y)>1.75 || defensive))continue;
    if(slot===0 && a.charge>=CHARGE_TICKS)continue;
    if(defensive && (selected.teleport_strike || selected.rush_distance_m ||
        selected.directional_dash && selected.dash_direction_mode==="forward"))continue;
    const dir=dirs[chord], held={main_shot:!!a.chargeHeld && slot>1};
    if(slot===0)return {x:travel.x,z:travel.z,held,releaseShot:true};
    if(slot===1)return {x:dir.x,z:dir.z,held,releaseShot:true};
    const aim=k==="special_melee"?{specialMeleeAxis:dir}:k==="sub_shot"?{subAxis:dir}:{};
    const drift=slot===2 || slot===4 ? travel : dir;
    return {x:drift.x,z:drift.z,held,press:[k],...aim};
  }
}

// Time-to-contact matters more than total damage when an ally is being juggled.
export function cutInput(a,b,gap,routes,axis){
  let best=null,eta=Infinity;
  for(const key of ["main_shot","sub_shot","special_shot"]){
    const m=a.kit[key];
    if((a.move && !routes.includes(key)) || !a.available(key,m,!!a.move) || !canAimAt(a,b,m) ||
        (!m.damage && !m.beam_damage_per_tick) || m.funnel_count || m.rush_distance_m || m.cloak_ticks ||
        m.places_trap || m.field_radius_m || m.sword_length_m || m.counter_stun_ticks)continue;
    if(m.is_beam && gap>m.beam_length_m)continue;
    const ticks=m.startup_ticks+(m.is_beam?gap/beamStep(m):60*gap/(m.projectile_speed_mps||34));
    if(ticks<eta){best=key;eta=ticks;}
  }
  if(!best)return;
  if(best==="main_shot")return {x:axis.x,z:axis.z,held:{},releaseShot:true};
  return {x:0,z:0,held:{main_shot:!!a.chargeHeld},press:[best]};
}

// In a team the partner can cover a directional setup. In a duel the neutral
// chord leaves the stick available for a direct evasion or rifle pursuit.
export function dropStarter(a,b,axis,side,withPartner){
  for(const key of ["sub_shot","special_shot","special_melee"]){
    const base=a.kit[key];
    const moves=withPartner?[base,base.branch,...(base.extraBranches||[])]:[base];
    for(const m of moves){
      if(!m?.cancel_routes?.includes("main_shot") || m.triggers_mecha_form_toggle ||
          !a.available(key,m) || !canAimAt(a,b,m))continue;
      if(m===base)return {key,dir:{x:0,z:0}};
      if(m.rush_distance_m || m.teleport_strike)continue;
      if(m.input==="back")return {key,dir:{x:-axis.x,z:-axis.z}};
      return {key,dir:m.input==="side"?side:axis};
    }
  }
}
