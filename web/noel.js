// Game-space muzzle centres when the hip carriages are fully extended.
export const vsbrPorts = [[-.62,.96,.88],[.62,.96,.88]];
export const MEPE_TICKS = 360;
export const MEPE_RELOAD = 420;

function move(id,frames,damage,down,props) {
  return {move_id:id,animation_name:id,startup_ticks:frames[0],active_ticks:frames[1],
    recovery_ticks:frames[2],damage,down_value:down,visual_color:[.48,.94,1,1],...props};
}
function saber(id,frames,damage,down) {
  return move(id,frames,damage,down,{melee_lunge_max_range_m:10,melee_lunge_speed:27,
    melee_lunge_stop_distance_m:1.46,melee_hitbox_forward_m:1.85,melee_hitbox_radius_m:1.28,
    hitstun_ticks_override:34,cancel_window_start:frames[0]+2,cancel_window_end:frames[0]+frames[1]+14});
}
export function noelDefinition() {
  return {character_id:"noel",display_name:"Noel · 诺艾尔",cost:2000,hp_max:1590,boost_max:248,
    move_speed_ground:5.55,move_speed_air:6.45,awaken_type:"assault",awaken_max:100,awaken_duration_ticks:600,
    npr_rim_color:[.46,.93,1,1],npr_shadow_tint:[.31,.33,.53,1],mecha:{},moves:{
      main_shot:move("main_shot",[7,3,15],68,35,{projectile_visual_style:"noel_rifle",projectile_speed_mps:35,
        projectile_range_m:58,projectile_radius_m:.29,homing_turn_rate_rad_per_sec:1.27,red_lock_range_m:36,
        ammo_max:6,ammo_recover_ticks:90,cooldown_ticks:14,cancel_window_start:9,cancel_window_end:24,
        cancel_routes:["sub_shot","special_shot","special_melee"],note:"以短点射逼出横移，可接并翼贯穿炮、回旋剑盾或猫猫合击。"}),
      charge_shot:move("charge_shot",[16,4,25],132,100,{variant:"zoomLauncher",projectile_visual_style:"vsbr_heavy",
        projectile_speed_mps:96,projectile_radius_m:.58,projectile_range_m:76,red_lock_range_m:44,
        homing_turn_rate_rad_per_sec:0,is_ashidome:true,
        note:"腰炮前伸，蓄满后射出一束重光，抓落地时单发命中即可击倒。"}),
      sub_shot:move("sub_shot",[15,4,26],83,50,{variant:"vsbrPair",piercesGuard:true,projectile_visual_style:"vsbr_lance",
        projectile_speed_mps:126,projectile_radius_m:.28,projectile_range_m:74,red_lock_range_m:56,
        homing_turn_rate_rad_per_sec:0,ammo_max:2,ammo_recover_ticks:205,cooldown_ticks:56,
        note:"双炮在 56 米内红锁，可抓远处的落地硬直。齐射贯穿未觉醒的正面盾，两束全中即击倒。弹道出膛后固定，单束擦中可追击。"}),
      special_shot:move("special_shot",[9,18,23],77,20,{variant:"saberSpin",shield_radius_m:1.16,
        rush_distance_m:12,rush_speed_mps:42,travel:{start:1.2,end:.18},stop_on_contact:true,
        melee_hitbox_forward_m:1.04,melee_hitbox_radius_m:.96,hitstun_ticks_override:40,melee_followup:"hit",
        cancel_window_start:9,cancel_window_end:38,ammo_max:1,ammo_recover_ticks:166,cooldown_ticks:32,
        note:"旋剑突进时抵挡前方七十度内的普通射击。命中停步可接格斗，侧后方、格斗和爆风均可打断。"}),
      melee:saber("melee",[8,5,17],55,15),melee_2:saber("melee_2",[9,5,18],67,20),
      melee_3:saber("melee_3",[11,6,22],93,65),
      special_melee:move("special_melee",[7,34,21],96,32,{variant:"mepe",sustainedLockBreak:true,
        rush_distance_m:20,red_lock_range_m:20,travel:{approach:true,limit:20,exit:-1.05,start:.85,end:.18},
        followHeight:true,melee_hitbox_forward_m:1.12,melee_hitbox_radius_m:.93,
        cloneDamage:58,cloneDown:17,damage_correction_per_hit_pct:5,hitstop_ticks_override:3,hitstun_ticks_override:35,
        ammo_max:1,ammo_recover_ticks:MEPE_RELOAD,cooldown_ticks:0,cancel_window_start:41,cancel_window_end:57,
        cancel_routes:["melee","main_shot","sub_shot"],note:"四猫在身前合击，最多突进 20 米，全中击倒。冲锋后，左猫施放两次并翼贯穿炮，右猫施放两次回旋剑盾，前猫跟随本体拦截普通子弹。六秒推进强化结束时三猫一起退场，开始装填。冲锋起手至收招期间，对手只能绿锁本体。"})
    }};
}
