// Old Harbour escort division. The shield faces the committed attack bearing.
export const PHANTOM_TICKS=20*60;
export const HEAT_TICKS=18*60;
const SAIL_WEAPON_RELOAD_TICKS=60;
// Final startup and recovery at 60 Hz. Contact and shield travel keep their active beats.
export const sylvieTiming={
  butterflyBuster:[10,23], charge_shot:[13,21], phantomBash:[8,23], mirageBird:[8,28],
  melee:[14,17], melee_2:[11,18], melee_3:[14,23], phantomLight:[4,16],
  sailWhip:[8,19], harmonica:[12,24], harmonicaRush:[12,24],
};
export const harmonicaLanes=[-3,-2,-1,0,1,2,3];
export const harmonicaPort=lane=>[lane*.21,1.19,.86];
// The crossguard and the supporting palm share the sword's vertical cutting plane.
export function sacredBladeBearing(move,frame,out){
  const drop=Math.min(1,Math.max(0,(frame-move.startup_ticks*.63)/(move.startup_ticks*.37+move.active_ticks*.48)));
  const pitch=(-.26+1.03*drop*drop*(3-2*drop))*Math.PI;
  return out.set(.035,Math.cos(pitch),Math.sin(pitch)).normalize();
}
export function aegisFaces(actor,incoming) {
  return -(actor.face.x*incoming.x+actor.face.z*incoming.z)>=Math.cos(72*Math.PI/180)*Math.max(1e-6,Math.hypot(incoming.x,incoming.z));
}
export function bypassAegis(move) {
  return !!(move?.piercesGuard || move?.blast_ticks || move?.shockwave_at==="impact");
}
const green=[.18,.95,.64,1];
function technique(move_id,frames,damage,down_value,fields) {
  const [startup_ticks,active_ticks,recovery_ticks]=frames;
  return {move_id,animation_name:move_id,startup_ticks,active_ticks,recovery_ticks,damage,down_value,visual_color:green,...fields};
}
function flameSword(id,frames,damage,down) {
  return technique(id,frames,damage,down,{melee_lunge_max_range_m:10,melee_lunge_speed:31,melee_lunge_stop_distance_m:1.42,
    melee_hitbox_forward_m:1.72,melee_hitbox_radius_m:1.22,hitstun_ticks_override:40,
    cancel_window_start:frames[0]+2,cancel_window_end:frames[0]+frames[1]+15});
}
export function sylvieDefinition(){
  return {character_id:"sylvie",display_name:"Sylvie · 希尔薇",cost:3000,hp_max:2170,boost_max:256,
    move_speed_ground:5.50,move_speed_air:6.35,awaken_type:"assault",awaken_max:100,awaken_duration_ticks:600,
    npr_rim_color:green,npr_shadow_tint:[.25,.35,.31,1],mecha:{},moves:{
      main_shot:technique("main_shot",[6,4,16],72,35,{variant:"butterflyBuster",projectile_visual_style:"butterfly_pulse",
        projectile_speed_mps:34,projectile_range_m:61,red_lock_range_m:39,projectile_radius_m:.29,homing_turn_rate_rad_per_sec:1.43,
        ammo_max:6,ammo_recover_ticks:91,cooldown_ticks:14,cancel_window_start:8,cancel_window_end:28,
        cancel_routes:["sub_shot","special_shot","special_melee"],note:"引航灯枪单束点射。满帆超载期间，双射口同时打出高速翠光。"}),
      charge_shot:technique("charge_shot",[13,5,24],124,70,{projectile_visual_style:"phantom_wave",arc_visual:true,projectile_speed_mps:39,
        projectile_range_m:54,projectile_radius_m:.70,red_lock_range_m:36,homing_turn_rate_rad_per_sec:.24,launch_speed:3.2,
        note:"横挥热能刃，弧形焰波覆盖落地和起跳航线。"}),
      sub_shot:technique("sub_shot",[8,18,26],86,21,{variant:"phantomBash",shield_radius_m:1.24,rush_distance_m:12,rush_speed_mps:44,
        travel:{start:1.18,end:.16},stop_on_contact:true,melee_hitbox_forward_m:1.16,melee_hitbox_radius_m:1.08,
        hitstun_ticks_override:43,melee_followup:"hit",cancel_window_start:8,cancel_window_end:40,
        ammo_max:1,ammo_recover_ticks:145,cooldown_ticks:30,note:"举盾突破。生效时挡正面 ±72° 普通射击，撞中可接护航佩剑。格斗、爆风与贯穿束可破盾。"}),
      special_shot:technique("special_shot",[8,22,33],114,68,{variant:"mirageBird",startupLockBreak:true,rush_distance_m:18,rush_speed_mps:58,
        travel:{approach:true,limit:18,exit:-.72,arc:2.4,start:.94,end:.32},hopHeight:.82,followHeight:true,impactTick:16,
        melee_hitbox_forward_m:1.62,melee_hitbox_radius_m:1.8,hitstun_ticks_override:39,
        ammo_max:1,ammo_recover_ticks:178,cooldown_ticks:46,note:"左右选择弧线，机头迎弹减伤，末段展翼旋斩。横向 Step 可闪过已确定的航线。"}),
      melee:flameSword("melee",[8,5,16],64,18),melee_2:flameSword("melee_2",[9,6,18],74,26),
      melee_3:flameSword("melee_3",[11,8,24],102,56),
      special_melee:technique("special_melee",[3,7,18],0,0,{variant:"phantomLight",ammo_max:1,ammo_recover_ticks:HEAT_TICKS,
        cooldown_ticks:0,cancel_window_start:7,cancel_window_end:24,cancel_routes:["main_shot","sub_shot","special_shot","melee","special_melee"],
        note:"从常态进入满帆，射击和格斗同时强化。推进提速，主射改为双发，剑击附带灼烧。中立副射延长盾冲，横＋副射挥横鞭，特射换为七联口琴炮。满帆中再按特格可使出口琴炮冲锋散射。满帆结束后回到常态，散热完成即可再次发动。"})
    }};
}
export function sailWeapons(defaults,kit) {
  const {sub_shot:shield,special_shot:bird}=kit;
  const cannon={projectile_visual_style:"butterfly_pulse",projectile_speed_mps:48,projectile_range_m:48,
    red_lock_range_m:39,projectile_radius_m:.32,homing_turn_rate_rad_per_sec:0,homing_pitch_rate_rad_per_sec:0};
  return {
    whip:{...defaults,...technique("sub_shot",[8,13,19],120,100,{variant:"sailWhip",name:"翠焰横鞭",input:"side",
      whipReach:12,whipSweepDeg:240,is_ashidome:true,knockback_speed_mps:38,
      ammo_max:shield.ammo_max,ammo_recover_ticks:SAIL_WEAPON_RELOAD_TICKS,cooldown_ticks:SAIL_WEAPON_RELOAD_TICKS,
      note:"与盾冲共用一发。由输入侧起鞭，以 12 米长鞭横扫 240°，扫中一击击倒，并将目标向外打飞。"})},
    fan:{...defaults,...technique("special_shot",[12,4,24],76,50,{variant:"harmonica",name:"七联口琴炮",is_ashidome:true,
      ...cannon,
      ammo_max:bird.ammo_max,ammo_recover_ticks:SAIL_WEAPON_RELOAD_TICKS,cooldown_ticks:SAIL_WEAPON_RELOAD_TICKS,
      note:"七个射口同时扇射，覆盖前方横移路线。弹道在开火时固定，同一目标连中两束即倒地。"})},
    rush:{...defaults,...technique("special_melee",[12,30,24],54,34,{...cannon,variant:"harmonicaRush",name:"口琴炮冲锋散射",
      directional_dash:true,dash_direction_mode:"forward",dash_distance_m:14,is_ashidome:true,
      travel:{approach:true,limit:14,exit:-2,start:.82,end:.36},burst_count:3,burst_interval_ticks:10,
      cooldown_ticks:7*60,ammo_max:0,ammo_recover_ticks:0,
      note:"向前冲锋最多 14 米，沿起手瞄准的方向连续打出三轮七联扇射。中断冲锋也会停射。"})},
  };
}
export function fullSailKit(kit,{whip,fan,rush}) {
  const main=kit.main_shot, shield=kit.sub_shot, brace=shield.guardWindup;
  const active=brace+Math.ceil((shield.active_ticks-brace)*17/12);
  return {...kit,main_shot:{...main,startup_ticks:main.startup_ticks-1,recovery_ticks:main.recovery_ticks-5,
    cancel_window_start:main.cancel_window_start-1,cancel_window_end:main.cancel_window_end-6,
    cooldown_ticks:9,projectile_speed_mps:38,damage:44,damage_correction_per_hit_pct:15,down_value:main.down_value/2,pairedBuster:true},
    sub_shot:{...shield,rush_distance_m:17,rush_speed_mps:shield.rush_speed_mps*17/12,active_ticks:active,
      cancel_window_end:shield.cancel_window_end+active-shield.active_ticks,branch:whip,hudName:"盾冲 / 横鞭"},
    special_shot:fan,special_melee:rush};
}
