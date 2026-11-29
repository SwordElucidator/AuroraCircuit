// The chronometer follows the actor's action clock, including hitstop.
export const SYNC_TICKS = 360;
export const INTERVAL_RECOVERY = 150;

const blue = [.12,.65,1,1], red = [1,.09,.19,1], violet = [.74,.28,1,1];
function action(id, frames, damage, down, properties) {
  const [startup_ticks,active_ticks,recovery_ticks] = frames;
  return {move_id:id,animation_name:id,startup_ticks,active_ticks,recovery_ticks,
    damage,down_value:down,visual_color:blue,...properties};
}
function fist(id,frames,damage,down) {
  return action(id,frames,damage,down,{melee_lunge_max_range_m:8.5,melee_lunge_speed:30,
    melee_lunge_stop_distance_m:1.05,melee_hitbox_forward_m:1.38,melee_hitbox_radius_m:1.08,
    hitstun_ticks_override:34,cancel_window_start:frames[0]+1,cancel_window_end:frames[0]+frames[1]+13});
}
export function meridianDefinition() {
  return {character_id:"meridian",display_name:"Meridian · 衡司",cost:3000,hp_max:2020,boost_max:248,
    move_speed_ground:5.4,move_speed_air:6.15,awaken_type:"assault",awaken_max:100,awaken_duration_ticks:600,
    npr_rim_color:[.65,.80,1,1],npr_shadow_tint:[.29,.29,.49,1],mecha:{},moves:{
      main_shot:action("main_shot",[7,3,15],69,36,{variant:"meridianPoint",projectile_visual_style:"meridian_point",
        projectile_speed_mps:34,projectile_range_m:55,projectile_radius_m:.34,homing_turn_rate_rad_per_sec:.75,
        red_lock_range_m:38,ammo_max:7,ammo_recover_ticks:87,cooldown_ticks:13,cancel_window_start:8,cancel_window_end:24,
        cancel_routes:["sub_shot","special_shot","special_melee"],note:"抬指弹出一枚银蓝标钉。静距面就绪时，收招后可自动挡下一次射击或格斗。"}),
      charge_shot:action("charge_shot",[23,12,27],142,36,{variant:"meridianNull",is_beam:true,is_ashidome:true,
        beam_count:1,beam_tracks_target:false,beam_blocked_by_terrain:true,beam_radius_m:1.15,beam_length_m:55,beam_tick_interval:4,beam_damage_per_tick:48,
        red_lock_range_m:42,visual_color:violet,note:"两手的引核与斥核合拢，向前切开一条紫色裂隙。出手前可以侧移躲开。"}),
      sub_shot:action("sub_shot",[14,3,21],28,9,{variant:"meridianWell",field_range_m:35,
        shot_push_mps:0,field_radius_m:7,field_ticks:61,field_windup:9,red_lock_range_m:35,ammo_max:2,
        ammo_recover_ticks:230,cooldown_ticks:42,note:"在瞄准点捻出蓝色引核，将七米内的敌人拖向一点。掩体可以隔开引力。"}),
      special_shot:action("special_shot",[13,4,30],128,100,{variant:"meridianRecoil",red_lock_range_m:23,
        max_distance_m:23,front_radius_m:4.6,ammo_max:2,ammo_recover_ticks:218,cooldown_ticks:45,
        visual_color:red,note:"翻掌推出赤色压力环，沿射线逐渐扩至近九米宽，将命中者向外击飞。"}),
      melee:fist("melee",[7,5,17],55,16),melee_2:fist("melee_2",[8,5,18],62,20),
      melee_3:fist("melee_3",[10,6,22],90,68),
      special_melee:action("special_melee",[12,5,16],0,0,{variant:"meridianSync",syncDuration:SYNC_TICKS,
        ammo_max:1,ammo_recover_ticks:430,cooldown_ticks:0,visual_color:[.85,.09,.32,1],
        note:"并指校准拳脚的第二道冲击。六秒内格斗命中追加 45% 伤害，击点迸开墨色裂电。强化结束后开始装填。"}),
    }};
}
export function intervalBlocks(world,a,b,move,delivery) {
  if (b.def.character_id!=="meridian") return false;
  // A single lingering hitbox may touch on several frames. A blocked swing
  // cannot earn a combo confirmation or slip through the next frame.
  const contact=delivery==="contact" && a.move && !move.remoteContact && move.variant!=="twinRush";
  const previous=contact ? a.intervalContacts?.get(b.slot) : undefined;
  if (previous!==undefined && (!move.melee_rehit_interval_ticks ||
      a.frame-previous<move.melee_rehit_interval_ticks)) return true;
  if (b.intervalCooldown || b.move || b.stun || b.frozen ||
      b.down || b.broken || !["shot","beam","contact"].includes(delivery)) return false;
  if(contact)(a.intervalContacts??=new Map()).set(b.slot,a.frame);
  b.intervalCooldown=INTERVAL_RECOVERY;
  world.emit("intervalGuard",b,{attacker:a,move,pos:b.pos.clone(),color:blue});
  return true;
}
