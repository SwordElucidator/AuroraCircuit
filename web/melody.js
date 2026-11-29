// Fighter-local emitter positions in metres (+Z forward). The wing animation
// unfolds to these same points before collision sampling starts.
export const fingerPort = [-.22, 1.40, .51];
export const spectrumPorts = [
  [0, 1.31, .38],
  [-.74, .91, .38], [.74, .91, .38],
  [-1.24, 1.69, .19], [1.24, 1.69, .19],
];

export function wingCrossRoll(move,frame) {
  const t=Math.max(0,Math.min(1,(frame-move.startup_ticks)/move.active_ticks));
  return Math.PI*2*t*t*(3-2*t);
}

export function melodyDefinition() {
  const aqua = [.29, .95, 1, 1], lilac = [.78, .56, 1, 1];
  function move(id, frames, damage, down, extra) {
    return {move_id:id, animation_name:id, startup_ticks:frames[0], active_ticks:frames[1],
      recovery_ticks:frames[2], damage, down_value:down, visual_color:aqua, ...extra};
  }
  function saber(id, frames, damage, down) {
    return move(id, frames, damage, down, {variant:"phaseSaber", melee_lunge_max_range_m:10,
      melee_lunge_speed:21, melee_lunge_stop_distance_m:1.72, melee_hitbox_radius_m:1.34,
      melee_hitbox_forward_m:2, hitstun_ticks_override:30, cancel_window_start:frames[0]+2,
      cancel_window_end:frames[0]+frames[1]+frames[2]-1});
  }
  return {character_id:"melody", display_name:"Melody", cost:2500, hp_max:1680, boost_max:244,
    move_speed_ground:5.55, move_speed_air:5.65, awaken_type:"blast", awaken_max:100,
    awaken_duration_ticks:600, npr_rim_color:aqua, npr_shadow_tint:[.42,.42,.65,1], mecha:{}, moves:{
      main_shot:move("main_shot",[7,4,15],69,20,{projectile_visual_style:"pulse_needle",
        projectile_speed_mps:34, projectile_radius_m:.29, projectile_range_m:58,
        homing_turn_rate_rad_per_sec:.65, red_lock_range_m:38, ammo_max:7, ammo_recover_ticks:87,
        cooldown_ticks:12, cancel_window_start:9, cancel_window_end:25,
        note:"抬起食指打出一枚青色光针。可以边走边打，出手后接双轨炮或全谱齐射。"}),
      charge_shot:move("charge_shot",[16,5,21],72,28,{variant:"prismChord",
        projectile_visual_style:"chord_prism", projectile_speed_mps:46, projectile_radius_m:.47,
        projectile_range_m:63, red_lock_range_m:42, homing_turn_rate_rad_per_sec:0,
        burst_alt_visual_color:lilac, is_ashidome:true,
        note:"指尖的棱镜将脉冲一分为三，同时沿中线和左右两侧射出。适合封住横移。"}),
      sub_shot:move("sub_shot",[12,4,24],76,30,{variant:"twinRail", projectile_visual_style:"rail_flechette",
        projectile_speed_mps:100, projectile_radius_m:.26, projectile_range_m:72, red_lock_range_m:48,
        homing_turn_rate_rad_per_sec:0, ammo_max:2, ammo_recover_ticks:195, cooldown_ticks:58,
        is_ashidome:true, visual_color:aqua, burst_alt_visual_color:lilac,
        note:"腰翼同时射出青、紫两枚轨道弹，两道亮迹在瞄准点交汇。适合抓落地。"}),
      special_shot:move("special_shot",[27,28,34],21,26,{variant:"fullSpectrum", is_beam:true,
        beam_count:5, beam_length_m:65, beam_radius_m:.17, beam_damage_per_tick:21,
        damage_correction_per_hit_pct:5, damage_correction_floor_pct:60, beam_tick_interval:6,
        beam_tracks_target:true, beam_track_ticks:18, beam_track_yaw_deg_per_sec:22, beam_track_pitch_deg_per_sec:7,
        beam_blocked_by_terrain:true, is_ashidome:true,
        burst_alt_visual_color:lilac, red_lock_range_m:48, ammo_max:1, ammo_recover_ticks:420,
        cooldown_ticks:420, hitstop_ticks_override:1,
        note:"心核与四片裙翼同时照射。红锁出光后的前 18 帧，五束光的交点会顺着目标缓缓移动，之后定向。Step 或 BD 可以切断追踪。"}),
      melee:saber("melee",[8,4,18],57,15), melee_2:saber("melee_2",[10,5,18],68,20),
      melee_3:saber("melee_3",[13,5,24],91,65),
      special_melee:move("special_melee",[5,21,14],47,14,{variant:"vectorRoll", directional_dash:true,
        dash_direction_mode:"lateral", dash_distance_m:9.4, travel:{start:1.42,end:.30,height:.62,roll:true},
        projectile_visual_style:"pulse_needle", projectile_speed_mps:48, projectile_radius_m:.29,
        projectile_range_m:52, homing_turn_rate_rad_per_sec:0, red_lock_range_m:38,
        applies_lock_break:true, lock_break_duration_ticks:0, ammo_max:2, ammo_recover_ticks:180,
        cooldown_ticks:38, cancel_window_start:20,cancel_window_end:38,
        note:"横滚 9.4 米，中途补一发光针，后半段可接副射、特射或已蓄满的 CS。前＋特格发动星翼交错闪，后＋特格发动跃升翻滚。"}),
    }};
}
