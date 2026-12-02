// A paid cast keeps its own absorption token while a launched shard is in flight.
export const freshArts = () => ({emotion:0, chantUntil:0, lockUntil:0, flashAt:-Infinity});
const focusMoves=new Set(["artsNeedle","emotionFlare","artsPalm","artsPush"]);
export const artsSupport = a => !!a.arts && a.time<a.arts.chantUntil;
export function preparePalmRoutes(kit) {
  if (!kit.melee_3) return;
  const routes={};
  for (const direction of ["left","right","front"]) {
    const side=direction==="left" ? 1 : direction==="right" ? -1 : 0;
    const stages=[kit.melee,kit.melee_2,kit.melee_3].map((m,i)=>({...m,meleeBranch:direction,
      chainStep:i+1,chainLength:3,followHeight:true,meleePose:m.animation_name,
      travel:{approach:true,limit:i===0 ? 4 : 2.2,exit:-1.2,arc:i===0 ? side*.5 : 0,start:0,end:1}}));
    stages[0].startupStrafe=side*.8;
    stages[0].melee_lunge_max_range_m=side ? 5.5 : 7;
    stages[0].melee_lunge_speed=side ? 15 : 19;
    stages[0].nextMelee=stages[1]; stages[1].nextMelee=stages[2];
    routes[direction]=stages[0];
  }
  kit.melee.branches=routes;
}
export function amiyaCast(a,m,axis,target) {
  if (m.chimeraCast) {
    a.arts.emotion=0;
    a.chimeraRay=null;
    a.trackEpoch++;
  }
  if (m.variant==="artsCrossfire") {
    const lateral=axis.x*a.face.z-axis.z*a.face.x;
    return {...m,startupStrafe:Math.sign(lateral || 1)*2.6};
  }
  if (!m.ultimateName && focusMoves.has(m.variant)) {
    const cast={...m,absorption:{owner:a.arts,credited:false}};
    if (m.variant==="artsNeedle") {
      if (artsSupport(a)) Object.assign(cast,{supportShot:true,sniperSight:true,startup_ticks:6,aim_commit_tick:3,down_value:100,recovery_ticks:26,
        homing_turn_rate_rad_per_sec:0,homing_pitch_rate_rad_per_sec:0,projectile_speed_mps:145,projectile_range_m:Math.max(100,a.pos.distanceTo(target?.pos ?? a.pos)+12),
        is_ashidome:true,faceLockOnCast:true,cancel_routes:[],cancel_window_start:0,cancel_window_end:0});
    }
    return cast;
  }
  return m;
}
export function canUseArts(a,m) {
  if (!m || m.ultimateName) return true;
  if (m.chimeraCast && a.arts.emotion<3) return false;
  if (m.variant==="artsPush") {
    const source=m.move_id==="melee_3" ? "melee_2" : "melee";
    if (a.move?.move_id!==source || !a.confirmedMelee()) return false;
  }
  return a.time>=a.arts.lockUntil || m.move_id.startsWith("melee");
}
export function spendArts(a,m) {
  if (m.variant==="tacticalChant") {
    a.arts.chantUntil=a.time+240;
  }
  if (m.chimeraCast) {
    a.arts.flashAt=a.time;
    a.arts.fanFlash=m.variant==="chimeraFan";
    a.arts.lockUntil=a.time+60;
  }
}
export function absorbEmotion(a,m) {
  const token=m.absorption;
  if (!token || token.owner!==a.arts || token.credited) return;
  token.credited=true;
  a.arts.emotion=Math.min(3,a.arts.emotion+1);
}
// First contact alone starts the alternating cuts. Every link is an ordinary
// confirmed melee action, so another enemy can interrupt the sequence.
export const shadowSword={
  name:"影霄·绝影",range:15,note:"拔剑后以霸体突进十五米。首刀命中才接续八次连切，第九刀后略停，再以穿身斩击倒。",
  stages:Array.from({length:10},(_,i)=>{
    const first=i===0, last=i===9;
    return ["melee",{
      variant:"shadowSword", visual_color:[1,.035,.012,1], swordBeat:i+1, portraitCard:first, confirmNext:!last,
      startup_ticks:first?21:last?5:2, active_ticks:first?15:last?6:3, recovery_ticks:first?38:last?32:12,
      rush_distance_m:first?15:0, rush_speed_mps:60, stop_on_contact:first, red_lock_range_m:18,
      super_armor_start_tick:first?21:0, super_armor_end_tick:first?35:0,
      melee_hitbox_forward_m:first?.8:.55, melee_hitbox_radius_m:first?.92:1.75,
      ...(i===5 && {travel:{approach:true,limit:2.2,exit:.25,arc:1.25,start:0,end:1}}),
      ...(last && {travel:{approach:true,limit:3.2,exit:1.2,start:0,end:1}}),
      damage:first?53:last?74:33, down_value:last?100:3,
      damage_correction_per_hit_pct:5,hitstun_ticks_override:40,hitstop_ticks_override:last?8:2,
      chainHands:i%2?[["draw","cross","open"],["cover","guard","fold"]]:[["back","sweep","open"],["guard","lead","fan"]],
    }];
  }),
};
