const releaseTicks = 6;
// Hip-local hand targets for the grip and scabbard mouth during an iai draw.
export const rinSayaGrip = [.136, .219, .202];
export const rinSayaMouth = [.165, .124, .157];
const remainingFrames = (m, frame) => m.startup_ticks+m.active_ticks+m.recovery_ticks-frame;
const smooth = t => { t = Math.max(0,Math.min(1,t)); return t*t*(3-2*t); };
const drawTicks = m => m.variant === "vaultCut" ? m.startup_ticks + m.travel.riseTicks*.6 : m.startup_ticks;

export function thunderDraw(m) {
  return m?.ultimateName && m.projectile_visual_style === "thunder_wave";
}

// The thunder opener clears the scabbard early, holds the high guard, then
// sweeps across in the last few frames before the wave leaves.
export function thunderSweep(m, frame) {
  return smooth((frame - m.startup_ticks + 5) / 6);
}

export function isFireCutImpact(e) {
  return e.type === "hit" && e.kind === "knockdown" && e.delivery === "contact" &&
    e.attacker?.def?.character_id === "rin" && e.move?.variant === "flameRush";
}

// A confirmed fire cut stops the dash. The sword continues past the target
// only as the attack clock resumes. A missed dash never enters this pose.
export function fireCutContact(a) {
  // A dash can also catch the other opponent in a team fight.
  return a?.fireCutFrame ?? (a?.struckAt?.size ? a.struckAt.values().next().value : undefined);
}
export function fireCutAge(a) {
  const hit=fireCutContact(a);
  return hit===undefined ? Infinity : a.frame-hit;
}
export function fireCutFollow(age) {
  return smooth(age / 6) * (1 - smooth((age - 12) / 12));
}

// Reach for the hilt on startup and let go after the blade is seated.
export function gripAmount(a) {
  const m = a.move;
  if (!m || m.directional_dash) return 0;
  return smooth(Math.min(a.frame / (drawTicks(m)*.25), remainingFrames(m,a.frame) / releaseTicks));
}

export function sayaSeatFrame(m) {
  if (!m || (m.move_id!=="melee_3" && m.variant!=="vaultCut")) return Infinity;
  return m.startup_ticks+m.active_ticks+m.recovery_ticks-releaseTicks;
}

// The flick ends before the eight-frame slide into the scabbard.
export function chiburiAmount(a) {
  const m=a.move;
  if (!Number.isFinite(sayaSeatFrame(m))) return 0;
  const recovery=a.frame-m.startup_ticks-m.active_ticks;
  const span=Math.max(1,m.recovery_ticks-14);
  return Math.sin(Math.PI*smooth(recovery/span));
}

export function drawAmount(a) {
  const m = a.move;
  if (!m || m.directional_dash) return 0;
  const prev = a.canceledMove;
  const carried = (m.move_id.startsWith("melee") || m.variant === "flameRush") && prev && !prev.directional_dash
    ? (remainingFrames(prev,a.canceledFrame)-releaseTicks)/8 : 0;
  const draw = thunderDraw(m) ? (a.frame - 1) / 4 : (a.frame/drawTicks(m)-.25)/.52;
  const windup = Math.max(carried,draw);
  return smooth(Math.min(windup,(remainingFrames(m,a.frame)-releaseTicks)/8));
}

// Ballistic rise eases into the apex, then accelerates down to the committed landing line.
export function vaultHeight(m, age, endHeight) {
  const {riseTicks,height} = m.travel;
  if (age <= riseTicks) return height * (1 - (1 - age/riseTicks)**2);
  return height + (endHeight-height) * ((age-riseTicks)/(m.active_ticks-riseTicks))**2;
}

export function rinDefinition() {
  const steel = [.71, .84, 1, 1], gold = [1, .82, .56, 1];
  function move(id, [startup, active, recovery], damage, down, extra = {}) {
    return {move_id:id, animation_name:id, startup_ticks:startup, active_ticks:active,
      recovery_ticks:recovery, damage, down_value:down, visual_color:steel, ...extra};
  }
  function cut(id, frames, damage, down, travel, tint, note) {
    return move(id, frames, damage, down, {travel:{...travel,approach:true,swordPass:true}, visual_color:tint,
      melee_hitbox_forward_m:.76, melee_hitbox_radius_m:.67,
      hitstun_ticks_override:32, cancel_window_start:frames[0]+frames[1]-1,
      cancel_window_end:frames[0]+frames[1]+frames[2]-1,note});
  }
  return {
    character_id:"rin", display_name:"Rin", cost:2500, hp_max:1810, boost_max:238,
    move_speed_ground:5.8, move_speed_air:5.1, awaken_type:"assault", awaken_max:100,
    awaken_duration_ticks:600, npr_rim_color:steel, npr_shadow_tint:[.35,.39,.61,1], mecha:{},
    moves:{
      main_shot:move("main_shot",[8,4,17],58,14,{projectile_visual_style:"saya_wave",
        projectile_speed_mps:31, projectile_radius_m:.44, projectile_range_m:20, red_lock_range_m:19,
        homing_turn_rate_rad_per_sec:.38, ammo_max:4, ammo_recover_ticks:76, cooldown_ticks:13,
        cancel_window_start:10,cancel_window_end:28,note:"横拔一刀，送出一道二十米剑气。出手后可接横雷或擦身步。"}),
      charge_shot:move("charge_shot",[12,23,22],162,100,{variant:"flameRush",
        rush_distance_m:18,rush_speed_mps:50,travel:{start:.72,end:.18},stop_on_contact:true,
        melee_hitbox_forward_m:1.10,melee_hitbox_radius_m:.58,red_lock_range_m:21,
        super_armor_start_tick:6,super_armor_end_tick:34,is_ashidome:true,visual_color:[1,.22,.035,1],
        note:"蓄满主射后松开，刀身燃起火焰，向前冲锋约十七米。起步前半段和收招有破绽；冲锋时可顶住普通攻击，刀身命中即停并击倒对手。"}),
      sub_shot:move("sub_shot",[12,4,19],68,24,{projectile_visual_style:"thunder_wave",
        projectile_speed_mps:36,projectile_span_m:6,projectile_radius_m:.43,projectile_range_m:30,
        red_lock_range_m:30,homing_turn_rate_rad_per_sec:0,applies_stun_ticks:66,
        ammo_max:1,ammo_recover_ticks:180,cooldown_ticks:24,visual_color:[.46,.57,1,1],
        cancel_window_start:13,cancel_window_end:35,
        note:"横斩放出六米宽的雷光剑气，命中麻痹 70 帧。出波后可接擦身步、特格，或松开满蓄主射接火刀冲锋。"}),
      special_shot:move("special_shot",[5,10,14],0,0,{directional_dash:true,dash_direction_mode:"input",
        dash_distance_m:6.4,travel:{start:1.48,end:.18},applies_lock_break:true,lock_break_duration_ticks:0,melee_followup:"recovery",
        ammo_max:2,ammo_recover_ticks:150,cooldown_ticks:30,cancel_window_start:15,cancel_window_end:25,
        note:"朝摇杆方向滑步，无方向时向前。起步切断诱导，踏定后可接格斗、主射、副射、满蓄主射或特格。"}),
      melee:cut("melee",[8,13,16],64,15,
        {limit:8.6,exit:2.9,arc:.68,start:2,end:.08,exitYaw:-2.35},
        [.35,.74,1,1],"俯身拔刀，从侧面掠到对手背后。命中停顿时可提前输入下一刀。"),
      melee_2:cut("melee_2",[8,12,18],76,20,
        {limit:7.6,exit:2.8,arc:.82,start:.75,end:.07,exitYaw:2.4},
        [.62,.44,1,1],"外脚蹬地折返，从低处反手上挑，穿回对手另一侧。"),
      melee_3:cut("melee_3",[12,13,24],108,65,
        {limit:7.4,exit:2.25,arc:-.52,start:1.38,end:.06},
        [1,.78,.40,1],"短暂蓄势后踏步横斩，在对手身后亮刃，再收刀入鞘。"),
      special_melee:move("special_melee",[5,32,22],128,27,{variant:"vaultCut",melee_followup:"hit",
        travel:{approach:true,limit:12,exit:-.95,start:.18,end:.68,riseTicks:17,height:5.8},red_lock_range_m:16,
        melee_hitbox_forward_m:.95,melee_hitbox_radius_m:.98,hitstun_ticks_override:32,
        hitstop_ticks_override:7,ammo_max:1,ammo_recover_ticks:60,cooldown_ticks:45,
        cancel_window_start:22,cancel_window_end:52,visual_color:gold,
        note:"蹬地举刀跃起近六米，向前最多十二米，越过顶点后向下劈落。起跳时定下路线，空中也可发动。命中可预输入格斗、擦身步或横雷，挥空有落地收招。"}),
    }
  };
}
