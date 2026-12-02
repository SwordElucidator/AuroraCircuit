// Eleanor conducts with her left hand and keeps her satchel on the right.
export function eleanorDefinition() {
  const gold=[1,.78,.39,1], violet=[.70,.46,1,1];
  function spell(id,frames,damage,down,extra) {
    return {move_id:id,animation_name:id,startup_ticks:frames[0],active_ticks:frames[1],
      recovery_ticks:frames[2],damage,down_value:down,visual_color:gold,...extra};
  }
  function blade(id,frames,damage,down,extra={}) {
    return spell(id,frames,damage,down,{variant:"lightFoil",melee_lunge_max_range_m:11,
      melee_lunge_speed:17,melee_lunge_stop_distance_m:2,melee_hitbox_forward_m:2.0,
      melee_hitbox_radius_m:1.4,hitstun_ticks_override:30,cancel_window_start:frames[0]+2,
      cancel_window_end:frames[0]+frames[1]+frames[2]-1,...extra});
  }
  return {character_id:"eleanor",display_name:"Eleanor",cost:2500,hp_max:1720,boost_max:228,
    move_speed_ground:5.2,move_speed_air:5.0,awaken_type:"blast",awaken_max:100,awaken_duration_ticks:600,
    npr_rim_color:gold,npr_shadow_tint:[.47,.37,.62,1],mecha:{},moves:{
      main_shot:spell("main_shot",[12,24,18],145,100,{variant:"giltRay",is_beam:true,
        beam_count:1,beam_length_m:60,beam_radius_m:.61,beam_damage_per_tick:145,beam_tick_interval:24,
        beam_blocked_by_terrain:true,beam_tracks_target:false,aim_commit_tick:7,red_lock_range_m:35,
        ammo_max:4,ammo_recover_ticks:135,cooldown_ticks:27,cancel_window_start:19,cancel_window_end:51,
        note:"掌前法阵在起手第 7 帧定下瞄点，第 17 帧出光。提前横移可避开射线。光束持续 0.4 秒，照射中可移动，命中即强制倒地。"}),
      charge_shot:spell("charge_shot",[20,31,20],19,7,{variant:"starBall",visual_color:violet,
        burst_alt_visual_color:gold,projectile_visual_style:"astral_pearl",projectile_radius_m:.35,
        projectile_range_m:54,homing_turn_rate_rad_per_sec:0,is_ashidome:true,hitstun_ticks_override:10,
        red_lock_range_m:38,note:"三拍舞曲。三道扇面共 39 枚光球交错向前，第二拍偏转半个弹位，出手方向固定。"}),
      sub_shot:spell("sub_shot",[8,54,22],0,0,{variant:"courtWard",is_ashidome:true,
        ammo_max:1,ammo_recover_ticks:270,cooldown_ticks:270,red_lock_range_m:32,
        note:"金光覆身，举镜 0.9 秒反射迎面飞弹。正面接住光束或格斗时自动射回一道金光，每次举镜限一次。格挡后 14 帧内可接格斗、特格或主射。背侧和领域可破盾。"}),
      special_shot:spell("special_shot",[25,6,28],24,8,{variant:"blackSun",visual_color:[.98,.19,.08,1],collapseDamage:92,
        ammo_max:1,ammo_recover_ticks:490,cooldown_ticks:490,red_lock_range_m:37,is_ashidome:true,
        field_range_m:22,field_radius_m:5.4,field_windup:18,field_ticks:144,hitstun_ticks_override:7,
        hitstop_ticks_override:1,note:"落杖唤出一轮黑日，最远 22 米。赤色吸积盘牵引 5.4 米内的目标，持续 2.4 秒；视界最终坍缩，将仍在范围内的敌人击倒。掩体可阻断引力。"}),
      melee:blade("melee",[9,5,19],62,16),
      melee_2:blade("melee_2",[11,5,20],73,20),
      melee_3:blade("melee_3",[14,6,24],99,64),
      special_melee:spell("special_melee",[22,6,27],52,24,{variant:"starCrown",is_ashidome:true,
        projectile_visual_style:"crown_star",projectile_radius_m:.36,projectile_speed_mps:36,
        projectile_range_m:60,red_lock_range_m:46,homing_turn_rate_rad_per_sec:0,
        burst_alt_visual_color:violet,ammo_max:1,ammo_recover_ticks:270,cooldown_ticks:270,
        hitstun_ticks_override:19,note:"抬手展开天球仪，21 枚星芒命中附带麻痹。中央星矢先到，两圈星芒错时封住上下和两翼。射程 60 米，出手后定向。"})
    }};
}
