// Bit order is also the order of the six detachable skinned meshes.
export const jetNames = ["RightJetArm", "LeftJetArm", "RightJetLeg", "LeftJetLeg", "RightJetThigh", "LeftJetThigh"];
export const chloeSwordLength = 2.62;
export function cleaverGlow(actor) {
  const m=actor.move;
  if (!m?.cleaverGlow || m.ultimateName || actor.cloak || actor.dead || actor.down) return 0;
  const charge=Math.min(1,actor.frame/m.startup_ticks);
  const recovery=Math.max(0,actor.frame-m.startup_ticks-m.active_ticks+1);
  return (.45+.55*charge)*Math.max(0,1-recovery/8);
}
export function horizonYaw(t) {
  return Math.PI*(Math.max(0,Math.min(1,t))-.5);
}
// In the vertical plane the second basis vector points down.
export function cleaverAngle(m,t) {
  return m.variant==="horizonVertical" ? -Math.PI/2+(Math.PI/2+.24)*Math.max(0,Math.min(1,t)) : horizonYaw(t);
}
// Fighter-space bearing of the hilt through preparation, release and recovery.
export function cleaverBearing(m,frame,out) {
  const yaw=cleaverAngle(m,(frame-m.startup_ticks)/Math.max(1,m.active_ticks-1));
  if(m.variant==="horizonVertical") return out.set(0,-Math.sin(yaw),Math.cos(yaw));
  return out.set((m.reverseSweep ? -1 : 1)*Math.sin(yaw),
    .42*Math.max(0,1-frame/m.startup_ticks),Math.cos(yaw)).normalize();
}
export const wholeLeg = shin => (1<<shin) | (1<<(shin+2));
const diagonalPairs = [1 | wholeLeg(3), 2 | wholeLeg(2)];
export function relayPair(actor,away=actor.partsAway) {
  const first = actor.nextDiagonal || 0;
  return [diagonalPairs[first], diagonalPairs[1-first]].find(mask => !(away & mask)) || 0;
}
export function needsDockedParts(m, a) {
  if (a.partsAway & m.requiredParts) return true;
  if (m.variant === "relay") return !relayPair(a);
  if (m.variant === "satellites" || m.variant === "bindArray") return !!a.partsAway;
  return !!(m.swordGrip && (a.partsAway & 1));
}
export function chloeDefinition() {
  const blue = [.23,.76,1,1], pearl = [.72,.94,1,1];
  function move(id, frames, damage, down, extra) {
    const [startup, active, recovery] = frames;
    return {move_id:id, animation_name:id, startup_ticks:startup, active_ticks:active,
      recovery_ticks:recovery, damage, down_value:down, visual_color:blue, ...extra};
  }
  function cut(id, frames, damage, down, extra) {
    return move(id,frames,damage,down,{swordGrip:true, melee_lunge_max_range_m:12,
      melee_lunge_speed:19, melee_lunge_stop_distance_m:2.15, melee_hitbox_radius_m:1.65,
      melee_hitbox_forward_m:2.5, cancel_window_start:frames[0]+3,
      cancel_window_end:frames[0]+frames[1]+frames[2]-2, hitstun_ticks_override:30, ...extra});
  }
  return {
    character_id:"chloe", display_name:"DeepSeek · 大肥鱼", cost:2500,hp_max:1820,boost_max:235,
    move_speed_ground:5.3,move_speed_air:5,awaken_type:"blast",awaken_max:100,
    awaken_duration_ticks:600,npr_rim_color:blue,npr_shadow_tint:[.32,.44,.68,1],mecha:{},
    moves:{
      main_shot:move("main_shot",[8,5,19],74,16,{variant:"relay",red_lock_range_m:36,
        ammo_max:4,ammo_recover_ticks:95,cooldown_ticks:18,cancel_window_start:12,cancel_window_end:31,
        note:"一侧整条手臂与对侧整条腿交替出击，命中、碰墙或抵达射程后自动返航。"}),
      charge_shot:move("charge_shot",[18,38,19],108,26,{variant:"bindArray",red_lock_range_m:40,
        bind_range_m:140,applies_stun_ticks:72,
        is_ashidome:true,visual_color:pearl,hitstop_ticks_override:4,
        note:"蓄满主射后松开，双臂与双腿在身侧展开，朝前齐射最远 140 米的拘束线。用 CS 取消其他招式时会召回在外的部件，全部归位后齐射，一轮最多麻痹一次。"}),
      sub_shot:move("sub_shot",[9,4,16],0,0,{variant:"veil",cloak_ticks:108,
        ammo_max:1,ammo_recover_ticks:660,cooldown_ticks:660,visual_color:pearl,
        note:"光学隐身 1.8 秒，强制敌方黄锁并切断已有诱导。可取消接主射、特射、特格或格斗，下次攻击出手时显形。后＋副射发动瞬隐滑步。"}),
      special_shot:move("special_shot",[22,8,25],28,7,{variant:"satellites",red_lock_range_m:38,
        bind_range_m:140,ammo_max:1,ammo_recover_ticks:330,cooldown_ticks:330,projectile_speed_mps:35,
        projectile_radius_m:.21,projectile_range_m:38,homing_turn_rate_rad_per_sec:.95,
        note:"六部件按目标横移提前量出击。剑臂横斩，左臂从上方点射，右小腿三连发，左小腿间隔双发，弹道可小幅修正。Step 可切断诱导。两侧大腿错峰放出 140 米拘束线，一轮最多麻痹 76 帧。剑臂在外时无法使用本体剑技。"}),
      melee:cut("melee",[13,5,21],64,16,{}),
      melee_2:cut("melee_2",[11,5,22],73,20,{}),
      melee_3:cut("melee_3",[16,6,29],105,64,{visual_color:pearl}),
      special_melee:move("special_melee",[26,20,32],180,100,{name:"地平线纵劈",variant:"horizonVertical",
        swordGrip:true,requiredParts:1,cleaverGlow:true,sword_length_m:30,red_lock_range_m:30,is_ashidome:true,
        ammo_max:1,ammo_recover_ticks:480,cooldown_ticks:480,visual_color:pearl,
        cancel_window_start:48,cancel_window_end:70,cancel_routes:["sub_shot"],
        note:"单按特格，全身亮起红光，举起 30 米光刃从头顶劈向地面，可截击空中的敌人。从起手到挥完有霸体，掩体可以挡住剑锋。剑臂归位后可用，与横劈共用弹药，收招可接副射。"})
    }
  };
}
