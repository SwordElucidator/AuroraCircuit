// Durations use the fighter's 60 Hz action clock. Hits refresh each mood independently.
export const distractedRange = .70;
export const dispiritedDamage = .75;

export function moodLabel(a, translate = value => value) {
  return [[a.distracted,"走神"], [a.dispirited,"泄气"]]
    .filter(([ticks]) => ticks > 0)
    .map(([ticks, name]) => translate(name) + " " + (ticks / 60).toFixed(1) + "s").join("　");
}

// Sweep from the previous guitar position so a close target cannot slip through
// the narrow end between ticks. Both the guitar and victim are tested at torso height.
export function sonicConeTouches(previous, actor, victim, cone) {
  const dx=victim.pos.x-previous.x, dz=victim.pos.z-previous.z;
  const dir=actor.launchDir, along=dx*dir.x+dz*dir.z;
  const step=(actor.pos.x-previous.x)*dir.x+(actor.pos.z-previous.z)*dir.z;
  const depth=Math.min(cone.length,along-.2);
  if (depth<-.4 || along>step+.2+cone.length+.4) return false;
  const width=.45+cone.radius*Math.max(0,depth)/cone.length;
  return Math.hypot(dx*dir.z-dz*dir.x,victim.pos.y-actor.pos.y+.15)<=width;
}

export function suzuneDefinition() {
  const rose = [1,.53,.69,1], mint = [.42,.94,.81,1], lilac = [.78,.58,1,1];
  function song(id, frames, damage, down, extra) {
    return {move_id:id, animation_name:id, startup_ticks:frames[0], active_ticks:frames[1],
      recovery_ticks:frames[2], damage, down_value:down, visual_color:rose, ...extra};
  }
  function strum(id, frames, damage, down, note) {
    return song(id,frames,damage,down,{melee_hitbox_forward_m:1.25,melee_hitbox_radius_m:1.1,
      melee_lunge_max_range_m:6,melee_lunge_speed:11,melee_lunge_stop_distance_m:1.55,
      hitstun_ticks_override:26,cancel_window_start:frames[0]+1,cancel_window_end:frames[0]+frames[1]+frames[2]-1,
      distracted_ticks:id==="melee_3"?90:0, note});
  }
  return {character_id:"suzune", display_name:"Suzune · 铃音", cost:2000, hp_max:1460, boost_max:225,
    move_speed_ground:5.25, move_speed_air:5.1, awaken_type:"extend", awaken_max:100, awaken_duration_ticks:600,
    npr_rim_color:rose, npr_shadow_tint:[.52,.39,.46,1], mecha:{}, moves:{
      main_shot:song("main_shot",[6,4,15],68,34,{projectile_visual_style:"cafe_note", projectile_speed_mps:35,
        projectile_radius_m:.32, projectile_range_m:48, red_lock_range_m:35, distracted_ticks:108,
        ammo_max:7,ammo_recover_ticks:92,cooldown_ticks:12,cancel_window_start:10,cancel_window_end:26,
        note:"轻拨一根弦。音符命中后，对手走神 1.8 秒，红锁距离缩短 30%。"}),
      charge_shot:song("charge_shot",[15,5,22],65,50,{variant:"minorChord",projectile_visual_style:"cafe_note",
        projectile_speed_mps:36,projectile_radius_m:.44,projectile_range_m:52,red_lock_range_m:39,
        homing_turn_rate_rad_per_sec:0,dispirited_ticks:144,is_ashidome:true,visual_color:mint,
        note:"蓄满后扫出三枚扇形音符。命中的对手泄气 2.4 秒，造成的伤害降低 25%。"}),
      sub_shot:song("sub_shot",[9,5,24],70,18,{variant:"pickDuet",projectile_visual_style:"cafe_note",
        projectile_speed_mps:42,homing_turn_rate_rad_per_sec:0,projectile_radius_m:.46,projectile_range_m:23,red_lock_range_m:38,
        deploy_range_m:32,flank_offset_m:6,deploy_ticks:16,answer_delay_ticks:10,
        distracted_ticks:108,visual_color:mint,ammo_max:2,ammo_recover_ticks:300,cooldown_ticks:105,
        note:"放出两枚猫耳拨片，绕到目标两侧，相隔十帧交叉拨弦。侧弹命中使敌人走神，可接电网封住落点。"}),
      special_shot:song("special_shot",[14,7,22],43,16,{variant:"cafeStage",field_range_m:33,
        field_radius_m:6.5,field_height_m:4.5,field_windup:60,beat_interval:36,beat_count:4,
        red_lock_range_m:39,is_ashidome:true,entry_stun_ticks:68,distracted_ticks:108,dispirited_ticks:108,
        hitstun_ticks_override:9,hitstop_ticks_override:1,visual_color:lilac,
        ammo_max:1,ammo_recover_ticks:510,cooldown_ticks:510,
        note:"金色外圈标出 6.5 米范围，内圈用 1 秒收拢到中心后通电。向圈外冲刺可避开。通电后首次入网麻痹 72 帧，后续节拍使敌人走神、泄气。"}),
      melee:strum("melee",[8,4,15],48,15,"向前迈一小步，用闷音震开身前的对手。"),
      melee_2:strum("melee_2",[9,4,17],55,19,"抬腕回拨，打出上行和弦。"),
      melee_3:strum("melee_3",[12,5,24],75,66,"踏住最后一拍，明亮的泛音让对手走神 1.5 秒。"),
      special_melee:song("special_melee",[6,15,20],90,20,{variant:"resonanceDome",is_ashidome:true,
        dome_radius_m:10,dome_windup_ticks:9,dome_growth_ticks:14,dome_hold_ticks:8,applies_stun_ticks:86,
        super_armor_start_tick:2,super_armor_end_tick:6,applies_lock_break:true,lock_break_duration_ticks:0,
        visual_color:rose,ammo_max:1,ammo_recover_ticks:480,cooldown_ticks:480,
        note:"「可是，我不会弹吉他。」假面落下，拨片停在弦上方。休止 9 帧后面具裂开，重和弦用 14 帧扩至半径 10 米。全周命中麻痹 90 帧，可接主射、侧袭或格斗。"}),
    }};
}
