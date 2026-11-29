export function whipAngle(m, frame, side) {
  const progress=Math.max(0,Math.min(1,(frame-m.startup_ticks)/(m.active_ticks-1)));
  return side*(progress-.5)*m.whipSweepDeg*Math.PI/180;
}

// Test the fan traversed since the last tick, in the locked release bearing.
export function whipTouches(a, victim, m) {
  const dx=victim.pos.x-a.pos.x, dz=victim.pos.z-a.pos.z;
  if (Math.abs(victim.pos.y-a.pos.y)>1.22) return false;
  const distance=Math.hypot(dx,dz);
  if (distance>m.whipReach+.45) return false;
  const bearing=Math.atan2(dx*a.face.z-dz*a.face.x,dx*a.face.x+dz*a.face.z);
  const start=whipAngle(m,a.frame-1,a.travelSide), end=whipAngle(m,a.frame,a.travelSide);
  const nearest=Math.min(Math.max(start,end),Math.max(Math.min(start,end),bearing));
  const delta=Math.abs(bearing-nearest);
  return delta<=Math.asin(Math.min(1,.45/Math.max(.45,distance)));
}

export function prepareLily(def) {
  def.mecha_form_duration_ticks = 16 * 60;
  const equip = def.moves.sub_shot;
  def.moves.sub_shot = { ...equip, variant:"roseForm", name:"装着机甲",
    note:"主射或蔷薇穿星收招时按副射装着机甲，持续 16 秒。装甲闭合后可接机炮、蓄射、肩炮或飞踢。" };
  def.mecha.sub_shot = { ...equip, variant:"roseForm", name:"解除机甲",
    note:"单按副射提前解除机甲，收招可接人形射击。解除后 12 秒可再次装着。" };
  const slot = { move_id:"special_melee", animation_name:"special_melee", is_ashidome:true };
  def.moves.special_melee = { ...slot, variant:"roseSnipe", name:"蔷薇穿星",
    startup_ticks:19, active_ticks:2, recovery_ticks:27,
    damage:120, down_value:100,
    ammo_max:2, ammo_recover_ticks:270, cooldown_ticks:55,
    red_lock_range_m:65, projectile_range_m:78, projectile_speed_mps:108,
    projectile_radius_m:.21, homing_turn_rate_rad_per_sec:0,
    visual_color:[1,.40,.60,1], projectile_visual_style:"rose_needle",
    note:"鞭节扣成长枪，抵肩瞄准后射出一道瞬达的细光束。红锁 65 米，单发命中强制倒地。可在开火前切诱导，或借掩体挡住射线。" };
  def.mecha.special_melee = { ...slot, variant:"meteorKick", name:"流星飞踢", requires_mecha_form:true,
    startup_ticks:16, active_ticks:36, recovery_ticks:29, super_armor_start_tick:10, super_armor_end_tick:51,
    ammo_max:1, ammo_recover_ticks:240, cooldown_ticks:75,
    damage:155, down_value:100, hitstop_ticks_override:13,
    red_lock_range_m:72, rush_distance_m:72, melee_hitbox_forward_m:.95, melee_hitbox_radius_m:.85,
    travel:{approach:true,limit:72,exit:-1,start:.92,end:.46,height:9}, stop_on_contact:true,
    visual_color:[.23,1,.63,1], note:"翠绿光焰从背后喷出。提膝腾空，沿抛物线俯踢，远距离时最高跃起 9 米。飞行中有霸体，出脚后横向闪开可让飞踢冲过头。" };
}
