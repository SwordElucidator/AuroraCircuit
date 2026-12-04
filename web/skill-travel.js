import { prepareTwinRush } from "./kaiden-rush.js";
import { vaultHeight } from "./rin.js";
// start/end are tangent speeds in multiples of the mean speed. A cubic
// Hermite curve covers exactly the authored distance, including the last tick.
const skillTravel = {
  caster_a: {
    special_melee: { frames: 12, start: 1.8, end: .12,
      note: "后滑六米，四枚星棱留在起点，短暂标线后交叉齐射，再分散游击。切诱导会锁住旧落点，掩体可挡弹。" },
  },
  dual_k: {
    special_melee: { flank: .59, forwardBlink: true, blinkTravelTicks:17, windupTicks:0,
      note: "按下立即起步，25 米内可选侧闪入，远距离沿原方向突进。途中可被打断，首斩打出硬直后自动派生星轨十六连，末击双剑突刺击倒。可用 Step 或 BD 提前收招。掩体能挡住突斩。" },
  },
  polearm_z: {
    special_melee: { start: .32, end: 1.4,
      note: "带霸体加速突刺，侧移可避开枪线。命中后麻痹对手，可预输入格斗或副射；架枪后再按副射发动贯鳞狙击。" },
  },
  knight_x: {
    sub_shot: { frames: 9, start: .38, end: .2,
      note: "在脚下设阵后蹬地，朝输入方向脱离。陷阱留在起点。" },
    special_melee: { flank: -1.22, blinkTravelTicks:20, windupTicks:4,
      note: "从侧翼逼近，回身汲取生命。横向输入可以选边。" },
  },
  pyro_f: {
    sub_shot: { frames: 11, start: .3, end: .22, arc: .95, roll: true,
      note: "朝输入方向翻身，在起点留下冰影替身。放出替身后，对手有 1 秒只能绿锁雪代。替身在第 14 帧武装，最多存在 2 秒。敌人靠近 2.2 米时替身碎裂并将其冻结，掩体可隔断冰雾。" },
    special_melee: { directionalBlink: true, blinkTravelTicks:30, windupTicks:4,
      note: "基础锁定距离二十米。红锁时连续贴近目标同高度，沿弧线换位，前到远侧，左右及斜向到对应一侧，后输入改为冰刃扇跃，单按落在来路一侧。超距或对手切诱导时，按输入方向短闪七米，单按向前。掩体会截住闪袭，刀身命中才会冰封。" },
  },
};

// Both blades leave opposite hilts on the same mid-travel beat.
const crossedBlades = {
  crossedBlades:true, burst_count:2, arc_visual:true, visual_size_scale:1,
  visual_color:[.24,1,.90,1], burst_alt_visual_color:[.55,.40,1,1],
  projectile_speed_mps:38, projectile_radius_m:.70, projectile_range_m:38,
  red_lock_range_m:30, homing_turn_rate_rad_per_sec:0, directional_dash:true,
};
const branches = {
  ak_amiya:{
    special_shot:{input:"side",name:"精神爆发·交叉射线",variant:"artsCrossfire",
      startup_ticks:14,active_ticks:13,recovery_ticks:26,damage:47,down_value:25,burst_count:4,burst_spread_angle_deg:8,
      note:"横＋特射，向输入侧滑出 2.6 米，分两轮各射四枚黑晶压制横移。与精神爆发共用装填。"},
    special_melee:{input:"back",name:"奇美拉·裂扇",variant:"chimeraFan",chimeraCast:true,
      startup_ticks:19,aim_commit_tick:7,active_ticks:1,recovery_ticks:16,damage:125,down_value:100,projectile_range_m:23,
      note:"后＋特格，消耗三格情绪。黄锁起手后三列黑色方晶向前方扇形延伸，近身解围。"}
  },
  suzune: {special_melee: [{input:"side", name:"滑音回旋", variant:"glissandoSpin",
    startup_ticks:9, active_ticks:16, recovery_ticks:30, is_ashidome:false,
    directional_dash:true, dash_direction_mode:"lateral", dash_distance_m:4.6, travel:{start:1.45,end:.12},
    projectile_visual_style:"cafe_note", projectile_speed_mps:32, projectile_radius_m:.32, projectile_range_m:31,
    red_lock_range_m:30, homing_turn_rate_rad_per_sec:0, damage:34, down_value:14, distracted_ticks:84,
    applies_stun_ticks:0, applies_lock_break:false, super_armor_start_tick:0, super_armor_end_tick:0,
    note:"横＋特格，向侧面滑行 4.6 米，在半拍处拨出三枚横弯音符。可跳过或用盾挡住，收势后段可接主射或猫耳轮奏。与假面休止共用弹仓。"},
    {input:"front", name:"强音滑铲·重弦冲阵", variant:"powerSlideStrum",
      startup_ticks:7, active_ticks:18, recovery_ticks:23, is_ashidome:true,
      directional_dash:true, dash_direction_mode:"forward", dash_distance_m:9.5, travel:{start:1.15,end:.16},
      dash_multi_hit:true, melee_rehit_interval_ticks:0, sonicCone:{length:3.2,radius:1.1},
      visual_color:[.45,.95,.86,1], red_lock_range_m:14, damage:68, down_value:22, launch_speed:4.8,
      applies_stun_ticks:23, hitstun_ticks_override:28, hitstop_ticks_override:6,
      super_armor_start_tick:0, super_armor_end_tick:0, applies_lock_break:false,
      cancel_window_start:22, cancel_window_end:43, bufferCancelRoutes:true,
      note:"前＋特格，屈膝向前滑行 9.5 米，琴前的锥形音波挑空敌人。命中或滑行末段可接格斗、猫耳轮奏。与假面休止、滑音回旋共用弹仓。"}]},
  yura: {sub_shot: {input:"back", name:"月环瞬护", variant:"crescentGuard", wardPulse:true,
    startup_ticks:4, active_ticks:14, recovery_ticks:19, shield_radius_m:1.35,
    directional_dash:true, dash_direction_mode:"back", dash_distance_m:3.2, travel:{start:.42,end:.12,arc:.58},
    rush_distance_m:0, rush_speed_mps:0, stop_on_contact:false, is_ashidome:true, melee_followup:"",
    damage:0, down_value:0, shockwave_at:"ward_release", wardChargeTicks:12, shockwave_radius_m:3.4,
    shockwave_damage:51, shockwave_down_value:16, applies_stun_ticks:25, hitstun_ticks_override:25,
    cancel_window_start:12, cancel_window_end:31, cancel_routes:["special_shot","special_melee","main_shot"],
    note:"后＋副射，开盾后向后划弧 3.2 米，起点留下月环。月环蓄光 12 帧后震退 3.4 米内的敌人，可向圈外闪避或面向月环举盾。换招会中止蓄光。瞬护正面挡弹，背面和格斗可破。与盾冲共用弹药。"}},
  eleanor: { special_melee: [{input:"side", name:"星环扫射", variant:"astralSweep",
    directional_dash:true, dash_direction_mode:"lateral", dash_distance_m:3.6, travel:{start:1.35,end:.18},
    startup_ticks:9, active_ticks:17, recovery_ticks:31, is_ashidome:true,
    projectile_speed_mps:34, projectile_radius_m:.28, projectile_range_m:39, red_lock_range_m:32,
    damage:34, hitstun_ticks_override:14,
    note:"横＋特格，沿输入侧滑行 3.6 米，每两帧横扫一枚星矢。九矢定向，跳过扇面或用盾截住后可惩罚收招。与天球冠冕共用一发。"}, {
    input:"front", name:"星庭突刺·礼剑连斩", variant:"starLungeRiposte",
    startup_ticks:8, active_ticks:14, recovery_ticks:23, is_ashidome:true,
    directional_dash:true, dash_direction_mode:"forward", dash_distance_m:10.5, travel:{start:1.6,end:.22},
    dash_multi_hit:true, stop_on_contact:true, melee_rehit_interval_ticks:0,
    melee_hitbox_forward_m:1.48, melee_hitbox_radius_m:.86, visual_size_scale:1, red_lock_range_m:13,
    projectile_visual_style:"", projectile_speed_mps:0, projectile_range_m:0, projectile_radius_m:0,
    damage:78, hitstun_ticks_override:23, hitstop_ticks_override:5,
    cancel_window_start:8, cancel_window_end:33, confirmedCancelRoutes:["melee","sub_shot"],
    note:"前＋特格，踏金色星阵向前突刺 10.5 米。命中即停，可接格斗或金镜盾反。与天球冠冕、星环扫射共用一发。"}] },
  melody: { special_melee: [{input:"back", name:"跃升翻滚", variant:"vaultRoll",
    startup_ticks:5, active_ticks:24, recovery_ticks:17, dash_direction_mode:"back",
    dash_distance_m:8.4, travel:{start:.65,end:.22,height:2.7,roll:true},
    damage:34, down_value:12, burst_count:2, burst_spread_angle_deg:5,
    cancel_window_start:21, cancel_window_end:44,
    note:"后＋特格，起手切诱导，向后空翻 8.4 米。在弧顶俯射两枚光针，落下前可接副射、特射或已蓄满的 CS。与横滚共用弹仓，可被打断。"},
    {input:"front", name:"星翼交错闪", variant:"wingCrossBlitz",
      startup_ticks:8, active_ticks:18, recovery_ticks:23, is_ashidome:true,
      dash_direction_mode:"forward", dash_distance_m:11.5, travel:{start:.74,end:.26,height:.78,roll:true},
      dash_multi_hit:true, melee_rehit_interval_ticks:0, stop_on_contact:true,
      melee_hitbox_forward_m:1.18, melee_hitbox_radius_m:.95, visual_size_scale:1, red_lock_range_m:14,
      applies_lock_break:true, lock_break_duration_ticks:0, startupLockBreak:true, projectile_visual_style:"",
      damage:84, down_value:24, hitstun_ticks_override:32, hitstop_ticks_override:8,
      cancel_window_start:8, cancel_window_end:43,
      note:"前＋特格，起手切诱导，四片裙翼展刃，沿机身纵轴滚转突进 11.5 米。触敌急停，命中可接格斗、副射或特射。与横滚、跃升翻滚共用弹仓。"}] },
  rin: {special_melee: {input:"back", name:"一线返切", variant:"reverseIai",
    startup_ticks:7, active_ticks:11, recovery_ticks:18, damage:82, down_value:32, ammo_recover_ticks:180,
    travel:{approach:true,limit:0,distance:-3.2,start:.52,end:.14}, is_ashidome:true,
    melee_hitbox_forward_m:1.24, melee_hitbox_radius_m:.77, hitstun_ticks_override:22,
    melee_followup:"", cancel_window_start:0,cancel_window_end:0,visual_color:[1,.12,.24,1],
    note:"后＋特格，压肩反握短刃，沿身前一道红线斜切，收腕后滑退 3.2 米。与落月跳劈共用弹仓。"}},
  chloe: { special_melee: {input:"side", name:"地平线横劈", variant:"horizon",
    sword_length_m:40, red_lock_range_m:40,
    startup_ticks:34, active_ticks:24, recovery_ticks:38,
    note:"左或右＋特格，全身亮起红光，40 米光刃横扫正面 180°。从起手到挥完有霸体。红锁时按目标高度小幅抬剑或压剑，出剑后挥砍平面固定。每名敌人只受击一次，掩体可以挡住剑锋。与纵劈共用弹药，收招可接副射。"},
    sub_shot: {input:"back", name:"瞬隐滑步", variant:"veilSidestep",
    startup_ticks:8, active_ticks:10, recovery_ticks:20, cloak_ticks:48,
    directional_dash:true, dash_direction_mode:"input", dash_distance_m:4.8,
    travel:{start:1.55,end:.18}, requiredParts:(1<<2)|(1<<3), damage:0, down_value:0,
    note:"后＋副射，两侧小腿归位后向后滑行 4.8 米，第 8 帧隐身 48 帧。起步可被打断，墙面可截停。与光学隐身共用弹仓，收势时可接攻击。"} },
  pyro_f: {
    special_melee: {input:"back", name:"寒镜返影·冰刃扇跃", variant:"frostFanVault",
      startup_ticks:5, active_ticks:24, recovery_ticks:20, is_ashidome:true,
      directional_dash:true, dash_direction_mode:"back", dash_distance_m:6.4,
      travel:{start:.65,end:.18,height:3.3,roll:true}, teleport_strike:false,
      invincible_end_tick:0, applies_lock_break:true, lock_break_duration_ticks:0,
      burst_count:5, burst_spread_angle_deg:40, burst_interval_ticks:0, projectile_visual_style:"frost_kunai",
      projectile_speed_mps:49, projectile_range_m:32, red_lock_range_m:28, projectile_radius_m:.28,
      visual_size_scale:1, homing_turn_rate_rad_per_sec:0, damage:36, down_value:16,
      hitstop_ticks_override:3, applies_stun_ticks:0, hitstun_ticks_override:18, freeze_duration_ticks:110,
      cancel_window_start:23, cancel_window_end:49,
      note:"后＋特格，起跳切诱导，后翻 6.4 米、高 3.3 米，在弧顶俯掷五枚冰苦无。下落和收招可接特射或已蓄满的 CS，与瞬霜闪袭共用冷却。"},
    sub_shot: {input:"front", name:"踏霜突袭·滑刃斩", variant:"frostSlideCut",
      startup_ticks:5, active_ticks:16, recovery_ticks:21, is_ashidome:true,
      directional_dash:true, dash_direction_mode:"forward", dash_distance_m:8.2, travel:{start:1.23,end:.18},
      dash_multi_hit:true, melee_rehit_interval_ticks:0, impactTick:12, red_lock_range_m:13,
      melee_hitbox_forward_m:1.12, melee_hitbox_radius_m:.88, visual_size_scale:1,
      invincible_end_tick:0, applies_lock_break:true,
      damage:71, down_value:24, launch_speed:3.6, hitstun_ticks_override:27,
      applies_freeze:true, freeze_duration_ticks:140, freeze_speed_mult:.7,
      cancel_window_start:19, cancel_window_end:41,
      note:"前＋副射，在起点留下冰影替身，使对手绿锁雪代 1 秒。向前滑行 8.2 米，末段上挑冰封。命中或滑行末段可接格斗、特格，与雪雾步共用弹药和冷却。"},
    special_shot: {input:"side", name:"双霜穿刺", variant:"twinKunai",
    startup_ticks:14, active_ticks:6, recovery_ticks:26,
    burst_count:2, burst_interval_ticks:3, burst_spread_angle_deg:11,
    projectile_speed_mps:44, projectile_radius_m:.38, visual_size_scale:1,
    homing_turn_rate_rad_per_sec:1.15, homing_break_immune:false,
    damage:78, down_value:40, damage_mult_vs_frozen:1.55,
    applies_freeze:true, freeze_duration_ticks:200, freeze_speed_mult:.7, projectile_visual_style:"frost_kunai",
      note:"横＋特射，两枚冰苦无间隔 4 帧掷出，向红锁目标收拢。每枚伤害 78，对冻结目标增伤 55%，与霜华雪轮共用弹仓。"} },
  knight_x: { sub_shot: { input:"front", name:"绯影突袭", variant:"crimsonStep",
    directional_dash:true, dash_direction_mode:"input", dash_distance_m:8.5,
    startup_ticks:5, active_ticks:10, recovery_ticks:16,
    invincible_start_tick:2, invincible_end_tick:10,
    applies_lock_break:true, lock_break_duration_ticks:0, places_trap:false,
    travel:{frames:10,start:1.45,end:.25},
    note:"前＋副射，沿起手方向突进 8.5 米。第 2–10 帧无敌，第 5 帧切断诱导。与黑翼设阵共用弹仓，可接格斗、特格或主射。"},
    special_melee: {input:"front", name:"血月突贯·双翼裁决", variant:"crimsonDive",
      startup_ticks:10, active_ticks:18, recovery_ticks:28, teleport_strike:false, is_ashidome:true,
      rush_distance_m:14, rush_speed_mps:58, max_distance_m:14, red_lock_range_m:17, stop_on_contact:true,
      travel:{start:.48,end:.52,spiral:.58}, invincible_start_tick:0, invincible_end_tick:0,
      super_armor_start_tick:3, super_armor_end_tick:27, melee_hitbox_forward_m:1.35, melee_hitbox_radius_m:1.12,
      damage:90, down_value:23, lifesteal_pct:.23, hitstun_ticks_override:36, hitstop_ticks_override:9,
      shockwave_at:"impact", shockwave_radius_m:5.2, shockwave_damage:46, shockwave_down_value:12,
      cancel_window_start:10, cancel_window_end:48, melee_followup:"",
      note:"前＋特格，展翼后带霸体螺旋突进 14 米。触敌时震开 5.2 米血月法阵，回复实际伤害的 23%。命中可接格斗或特射，与绯翼掠影斩共用冷却。"},
    special_shot: {input:"side", name:"圣剑齐降·十字裁决", variant:"runicSwordSalvo",
      startup_ticks:8, active_ticks:8, recovery_ticks:29, directional_dash:true, dash_direction_mode:"lateral",
      dash_distance_m:4.2, travel:{start:1.6,end:.15}, is_beam:false, is_ashidome:true,
      burst_count:3, hover_ticks:8, burst_interval_ticks:4, projectile_visual_style:"holy_runic_greatsword",
      visual_size_scale:1, projectile_radius_m:.37, projectile_speed_mps:46, projectile_range_m:44,
      red_lock_range_m:38, homing_turn_rate_rad_per_sec:1.6, damage:55, down_value:18,
      shockwave_at:"", shockwave_radius_m:0, lifesteal_pct:0, cancel_window_start:25, cancel_window_end:44,
      note:"横＋特射，侧移 4.2 米，三柄圣剑在肩后成扇悬停 8 帧，再每隔 4 帧向红锁目标降下。与圣剑横扫共用弹仓。"} },
  dual_k: { sub_shot: { input:"back", name:"双刃回旋阵", variant:"orbitBlades",
    startup_ticks:7, active_ticks:9, recovery_ticks:21,
    burst_count:2, burst_interval_ticks:2, burst_spread_angle_deg:24,
    boomerang_return_ticks:24, boomerang_hits_on_return:true,
    homing_turn_rate_rad_per_sec:2.1, projectile_speed_mps:34,
    weapon_frame_events:[{tick:7,action:"sheath"}],
    note:"后＋副射，两刃分向两侧飞出，第 24 帧向内折返。与回旋双刃共用弹仓，往返均可命中。" },
    special_melee: {...crossedBlades, input:"back", name:"幻影逆斩·空跃回刃", variant:"mirageBackflip",
      startup_ticks:4, active_ticks:24, recovery_ticks:20, travel:{start:.65,end:.18,height:3.1,roll:true},
      dash_direction_mode:"back", dash_distance_m:6.2, teleport_strike:false, onHitRush:null,
      applies_lock_break:true, lock_break_duration_ticks:0, invincible_end_tick:0,
      damage:46, down_value:19, hitstun_ticks_override:20,
      cancel_window_start:23, cancel_window_end:48, cancel_routes:["main_shot","sub_shot","special_shot"],
      note:"后＋特格，第 4 帧切断诱导，后空翻至弧顶交叉俯射。落下前可接主射、副射或特射。与星轨闪袭共用冷却。"},
    special_shot: {...crossedBlades, input:"side", name:"双星交错斩", variant:"crossCrescent",
      startup_ticks:8, active_ticks:16, recovery_ticks:23, travel:{start:1.45,end:.16},
      dash_direction_mode:"lateral", dash_distance_m:4.4, damage:57, down_value:22,
      cancel_window_start:22, cancel_window_end:47, cancel_routes:["special_melee"],
      note:"横＋特射，横移 4.4 米，双刃交错封住侧步路线。可接特格，与阴阳月牙斩共用弹仓。"} },
  polearm_z: { charge_shot: { input: "back", name: "龙威", variant: "pressure",
    shockwave_at: "active_start", shockwave_radius_m: 4.4, shockwave_damage: 45,
    shockwave_down_value: 30, applies_stun_ticks: 86, is_ashidome: true,
    startup_ticks: 15, active_ticks: 5, recovery_ticks: 32,
    note: "后方向松开满蓄主射，枪尾顿地。命中后麻痹对手，可上前接格斗。掩体能阻挡震波。" },
    special_melee: {input:"side", name:"盘龙腾跃·裂空砸枪", variant:"dragonVaultSlam",
      startup_ticks:8, active_ticks:24, recovery_ticks:30,
      directional_dash:true, dash_direction_mode:"vault", dash_distance_m:11, max_distance_m:11,
      travel:{start:1,end:1,arc:3.2,height:3.4}, is_ashidome:true,
      rush_distance_m:0, rush_speed_mps:0, stop_on_contact:false, dash_multi_hit:false,
      applies_lock_break:true, lock_break_duration_ticks:0,
      super_armor_start_tick:20, super_armor_end_tick:31,
      damage:98, down_value:30, applies_stun_ticks:0, hitstun_ticks_override:40,
      shockwave_at:"landing", shockwave_radius_m:5.4, shockwave_damage:72, shockwave_down_value:24,
      melee_hitbox_forward_m:1.25, melee_hitbox_radius_m:1.7,
      cancel_window_start:32, cancel_window_end:55, melee_followup:"",
      note:"横＋特格，起跳切诱导，向侧方绕进 11 米。下砸有霸体，落地震裂 5.4 米，掩体可挡。命中接格斗，或按副射直接发动贯鳞狙击。与截云龙钻共用冷却。"},
    special_shot: {input:"side", name:"扫龙炎弧", variant:"dragonSweep",
      startup_ticks:22, active_ticks:22, recovery_ticks:36,
      beam_length_m:38, beam_radius_m:1.05, beam_sweep_from_deg:-28, beam_sweep_deg:56,
      beam_tick_interval:5, beam_damage_per_tick:52, beam_tracks_target:false, beam_blocked_by_terrain:true,
      super_armor_start_tick:6, super_armor_end_tick:24, is_ashidome:true,
      shockwave_at:"", shockwave_radius_m:0, shockwave_damage:0, shockwave_down_value:0,
      note:"横方向＋特射，枪尖由左向右扫过 56°，拦截 38 米内的横移。放射后固定扫向，掩体可截断龙炎。与升龙光束共用弹仓。"} },
  caster_a: {
    special_melee: {input:"front", name:"极光星落·晶翼突贯", variant:"auroraLance",
      directional_dash:false, dash_distance_m:0, dash_direction_mode:"", funnel_count:0, prismVolley:false,
      startup_ticks:8, active_ticks:17, recovery_ticks:24, is_ashidome:true,
      rush_distance_m:14, rush_speed_mps:66, stop_on_contact:true, travel:{start:.52,end:.24,spiral:.50},
      red_lock_range_m:16, melee_hitbox_forward_m:1.5, melee_hitbox_radius_m:1.05,
      invincible_start_tick:0, invincible_end_tick:0, applies_lock_break:true, lock_break_duration_ticks:0,
      damage:89, launch_speed:4.6, hitstun_ticks_override:34, hitstop_ticks_override:8,
      cancel_window_start:24, cancel_window_end:46, bufferCancelRoutes:true,
      note:"前＋特格，四翼聚枪，起冲时切诱导，螺旋突进十四米。命中挑空可接副射、特射或主射，空振可在突进末段接射击。与折跃共用一发。"},
    charge_shot: {input:"side", name:"晶枪齐射", variant:"crystalLances",
      startup_ticks:18, active_ticks:6, recovery_ticks:30, burst_count:3, burst_interval_ticks:2,
      burst_spread_angle_deg:9, projectile_speed_mps:48, projectile_radius_m:.32,
      homing_turn_rate_rad_per_sec:2.3, projectile_visual_style:"crystal_lance",
      note:"横方向松开满蓄主射，三枚晶枪每隔 3 帧扇形射出，再向红锁目标收拢。每枚伤害 36。"},
    sub_shot: [{ input: "side", name: "双棱夹照", variant: "flankBeams",
    funnel_count: 0, is_beam: true, is_ashidome: true, beam_count: 2,
    startup_ticks: 17, active_ticks: 25, recovery_ticks: 25,
    red_lock_range_m:36, beam_radius_m: .38, beam_length_m: 36, beam_spread_deg: 0, beam_tick_interval: 6,
    beam_damage_per_tick: 13, beam_tracks_target: false, beam_blocked_by_terrain: true,
    note: "横方向＋副射，从左右晶体向同一落点照射。离开交点就能避开夹击。" },
    {input:"back", name:"冰环护阵", variant:"frostOrbit", funnel_orbit_guard:true,
      startup_ticks:12, active_ticks:6, recovery_ticks:22, funnel_count:4, funnel_orbit_radius_m:1.6,
      funnel_lifetime_ticks:220, funnel_volley_count:5, funnel_volley_interval_ticks:44, funnel_shot_damage:22,
      red_lock_range_m:35, funnel_deploy_ticks:8, projectile_speed_mps:48, projectile_radius_m:.34,
      note:"后＋副射，四枚冰晶环身 220 帧，分次截射 35 米内的锁定目标。掩体和黄锁时停射，Step 可切断本轮诱导，下一轮重新瞄准。与八翼连射共用弹仓。"}] },
  mecha_s_human: { special_melee: {input:"side", name:"荆棘螺旋鞭舞", variant:"roseWhipVortex",
    startup_ticks:8, active_ticks:19, recovery_ticks:22, directional_dash:true, dash_direction_mode:"lateral",
    dash_distance_m:5.5, travel:{start:.50,end:.18,arc:-1.1}, whipSweepDeg:220, whipReach:2.65,
    damage:61, down_value:20, applies_stun_ticks:25, hitstun_ticks_override:25,
    cancel_window_start:19, cancel_window_end:47, cancel_routes:["sub_shot","special_shot","main_shot"],
    note:"横＋特格，沿侧弧滑行 5.5 米，鞭梢横扫 220°，抓住对手后可接换装、特射或主射。与蔷薇穿星共用弹仓。"} },
  mecha_s_mecha: { charge_shot: { input:"back", name:"全翼齐射", variant:"microMissileArc",
    startup_ticks:21, active_ticks:12, recovery_ticks:31, cancel_window_start:33, cancel_window_end:64,
    burst_count:6, burst_interval_ticks:2, burst_spread_angle_deg:8, projectile_speed_mps:36,
    projectile_radius_m:.31, red_lock_range_m:48, projectile_range_m:58,
    homing_turn_rate_rad_per_sec:2.45, homing_pitch_rate_rad_per_sec:2.1, homing_break_immune:false, damage:34, down_value:22,
    note:"后方向松开满蓄主射，两翼交替升空发射六枚微型导弹。每枚积 22 倒地值，Step 可切断诱导，掩体可拦截。收翼可接流星飞踢。" },
    special_melee: [{ input: "side", name: "光翼折返", variant: "wingWeave",
    teleport_strike: false, directional_dash: true, dash_direction_mode: "input",
    rush_distance_m: 0, stop_on_contact: false, is_ashidome: false,
    dash_multi_hit: false, dash_distance_m: 8, damage: 0, down_value: 0, applies_stun_ticks: 0, shockwave_at: "",
    applies_lock_break: true, lock_break_duration_ticks: 0, super_armor_start_tick: 0,
    super_armor_end_tick: 0, invincible_start_tick: 6, invincible_end_tick: 10,
    startup_ticks: 5, active_ticks: 22, recovery_ticks: 23,
    travel: { start: 1.10, end: .42, weave: 1.55, height: 1.15 },
    note: "横方向＋特格，展翼沿 S 形脱离。起飞和折返切诱导，只有第一折短暂无敌。折返可接主射、蓄射，或松开方向再按特格，用这次装填接流星飞踢。" }, {
    input:"back", name:"圣翼脉冲·全弹脱离", variant:"wingPulseBackflip",
    startup_ticks:7, active_ticks:26, recovery_ticks:24, directional_dash:true, dash_direction_mode:"back",
    dash_distance_m:6.8, travel:{start:.62,end:.62,height:3,roll:true}, rush_distance_m:0, stop_on_contact:false,
    super_armor_start_tick:0, super_armor_end_tick:0, applies_lock_break:true, lock_break_duration_ticks:0,
    startupLockBreak:true, damage:39, down_value:14, hitstop_ticks_override:3,
    projectile_visual_style:"rose_needle", visual_color:[1,.46,.57,1], projectile_speed_mps:46,
    projectile_radius_m:.32, projectile_range_m:43, red_lock_range_m:38, homing_turn_rate_rad_per_sec:0,
    burst_count:4, burst_spread_angle_deg:4, cancel_window_start:27, cancel_window_end:56,
    cancel_routes:["special_shot","charge_shot"],
    note:"后＋特格，起跳切断诱导，向后翻越 6.8 米，在 3 米高点向下展开四束蔷薇光弹。后段可接特射或蓄射，与飞踢共用弹仓。"}] },
};

export function prepareSkill(m, rig) {
  if (rig==="caster_a" && (m.move_id.endsWith("_shot") || m.move_id==="special_melee")) {
    m.faceLockOnCast=true;
    m.fullPitchAim=true;
  }
  if (rig==="dual_k" && m.move_id==="special_melee") prepareTwinRush(m);
  if (rig==="caster_a" && m.move_id==="special_melee")
    Object.assign(m,{name:"星霜折跃·浮游齐阵",note:skillTravel.caster_a.special_melee.note,
      prismVolley:true, prism_snap_ticks:12, funnel_volley_count:3,
      funnel_shot_damage:29, prism_follow_damage:16, damage:29, red_lock_range_m:28, projectile_speed_mps:48,
      projectile_radius_m:.26, projectile_range_m:44, homing_turn_rate_rad_per_sec:.95,
      projectile_visual_style:"crystal_lance"});
  if (rig==="knight_x" && m.move_id==="special_melee") m.name="绯翼掠影斩";
  if (rig==="pyro_f" && m.move_id==="special_melee") m.name="瞬霜闪袭";
  const travel = skillTravel[rig]?.[m.move_id];
  if (travel) {
    m.travel = travel;
    if (travel.forwardBlink) m.red_lock_range_m = m.max_distance_m;
    if (travel.frames) {
      const total = m.active_ticks + m.recovery_ticks;
      m.active_ticks = travel.frames;
      m.recovery_ticks = total - travel.frames;
    }
  }
  if (rig === "mecha_s_human" && m.move_id === "special_shot")
    Object.assign(m, {projectile_visual_style: "rose_rocket", damage: 250,
      shockwave_radius_m: 17, shockwave_damage: 150, shockwave_down_value: 100,
      super_armor_start_tick:0, super_armor_end_tick:m.startup_ticks+4,
      blast_ticks: 54, blast_growth_ticks: 21, airburst_range_m: 48,
      note:"架起散热盾，以肩炮发射核弹。起手至开炮后短时间有霸体。直击 250 伤害，爆风扩至 17 米，波及伤害 150。"});
  if (rig === "mecha_s_mecha" && m.move_id === "special_shot")
    Object.assign(m, {startup_ticks: 25, active_ticks: 22, recovery_ticks: 38,
      cancel_window_start: 47, cancel_window_end: 85, beam_tick_interval: 2,
      super_armor_end_tick: 25, beam_length_m: 36});
  if (rig === "polearm_z" && m.move_id === "special_melee") {
    m.name = "截云龙钻";
    m.applies_stun_ticks = 76;
    m.super_armor_start_tick = 7;
    m.super_armor_end_tick = m.startup_ticks + m.active_ticks - 1;
  }
  if (rig === "polearm_z" && m.move_id === "sub_shot") {
    m.counter_window_start=6;
    delete m.followup;
    m.followup = { ...m, variant: "guardSnipe", name: "贯鳞狙击",
      note: "架势中再按副射，立即收架，瞄准后发射一枚高速直线枪芒。与防反共用一发弹药。",
      counter_window_start: 0, counter_window_end: 0, counter_stun_ticks: 0, counter_riposte_damage: 0,
      startup_ticks: 12, active_ticks: 3, recovery_ticks: 26, cancel_window_start: 15, cancel_window_end: 41,
      damage: 110, down_value: 36, hitstun_ticks_override: 28, is_ashidome: true,
      red_lock_range_m: 65, projectile_speed_mps: 100, projectile_radius_m: .22, projectile_range_m: 75,
      homing_turn_rate_rad_per_sec: 0, projectile_visual_style: "dragon_snipe",
    };
  }
  const branch = m.directionalVariants ?? branches[rig]?.[m.move_id];
  delete m.directionalVariants;
  if (branch) {
    delete m.branch;
    delete m.extraBranches;
    const [primary, ...others] = [].concat(branch).map(b => ({...m, ...b}));
    m.branch = primary;
    if (others.length) m.extraBranches = others;
  }
  if (rig==="pyro_f" && m.move_id==="special_shot")
    Object.assign(m,{variant:"frostTempest",name:"霜华雪轮",damage:35,down_value:7,
      red_lock_range_m:36,max_distance_m:36,
      note:"冰刃风暴向前推进最多 36 米，触敌停驻。每 8 帧切削一次，最多五刀，最后冰花绽开，基础伤害 78 并击倒。掩体可以截住风暴。"});
}

export function selectSkill(m, a, axis = a.axis) {
  if (!m.branch || !axis.lengthSq()) return m;
  let x = a.face.x, z = a.face.z;
  if (a.lock && a.opponent) {
    const dx = a.opponent.pos.x-a.pos.x, dz = a.opponent.pos.z-a.pos.z;
    const length = Math.hypot(dx,dz);
    if (length > .001) { x = dx/length; z = dz/length; }
  }
  const forward = axis.x*x + axis.z*z;
  const lateral = Math.abs(axis.x*z - axis.z*x);
  // A diagonal stays a diagonal after converting camera axes to world space.
  if (a.def?.character_id==="pyro_f" && Math.abs(Math.abs(forward)-lateral)<1e-6) return m;
  const input = -forward > Math.max(.45,lateral) ? "back"
    : lateral > Math.max(.45,Math.abs(forward)) ? "side"
    : forward > Math.max(.45,lateral) ? "front" : null;
  return m.branch.input === input ? m.branch : m.extraBranches?.find(b => b.input === input) ?? m;
}

export function distanceAt(t, profile) {
  return t*t*(3-2*t) + t*(1-t)*((1-t)*profile.start - t*profile.end);
}

export function advanceSkillTravel(a, m, distance) {
  const brace = m.guardWindup || 0;
  const age = a.frame - Math.max(1, m.startup_ticks) - brace;
  const travelTicks = m.active_ticks-brace;
  const p = distanceAt(age / travelTicks, m.travel);
  const q = distanceAt((age + 1) / travelTicks, m.travel);
  // The kick commits to its full run. Only the height of its dive is aimed
  // at the opponent's position on release; a miss continues down that lane.
  const kick = m.variant === "meteorKick";
  const vault = m.variant === "moonVault" && a.moonVaultPath;
  const reach = kick ? m.rush_distance_m : vault === "dive" ? distance*.5 : distance;
  const forward = (q-p) * reach * 60;
  const bow = (q*(1-q) - p*(1-p)) * 4 * (m.travel.arc || a.passArc || 0);
  const amplitude = m.travel.weave || m.travel.spiral || 0;
  const weave = amplitude ? amplitude*(Math.sin(2*Math.PI*q)-Math.sin(2*Math.PI*p)) : 0;
  const shoulder=(q*q*q-p*p*p)*(a.passShoulder || 0);
  const sideways = (bow + weave + shoulder + (q-p)*(m.travel.side || m.travel.exitOffset || 0)) * a.travelSide * 60;
  // Flank along the fixed entry line while turning the blade inwards. This
  // bearing is part of the stroke, so an evading target cannot steer it.
  if (m.travel.side) {
    const yaw = Math.atan2(a.launchDir.x,a.launchDir.z) - q*Math.atan2(m.travel.side,-m.travel.exit);
    a.face.set(Math.sin(yaw),0,Math.cos(yaw));
  }
  if (m.travel.exitYaw) {
    // Plant and pivot only after passing the lock. The path itself stays fixed.
    const t=Math.max(0,Math.min(1,(q-.68)/.32));
    const yaw=Math.atan2(a.launchDir.x,a.launchDir.z) + m.travel.exitYaw*t*t*(3-2*t);
    a.face.set(Math.sin(yaw),0,Math.cos(yaw));
  }
  const climb = m.travel.spiral ? 60*m.travel.spiral*(Math.cos(2*Math.PI*p)-Math.cos(2*Math.PI*q)) : m.travel.height ? (Math.sin(Math.PI*q)-Math.sin(Math.PI*p))*m.travel.height*60 : 0;
  a.vel.set(a.launchDir.x*forward + a.launchDir.z*sideways, m.meleeBranch || m.travel.limit !== undefined ? a.vel.y : climb,
    a.launchDir.z*forward - a.launchDir.x*sideways);
  if (vault === "rise") a.vel.y = (q-p)*9*60;
  if (vault === "dive") a.vel.y = -48;
  if (kick) {
    const span = m.rush_distance_m / Math.max(1,distance);
    const before = Math.min(1,p*span), after = Math.min(1,q*span);
    const height = Math.min(m.travel.height, .225*distance);
    // Finite difference of 4h·t(1−t). The crown is halfway to the
    // sampled target and the heel descends to its height at that distance.
    a.vel.y = 60*(after-before)*(4*height*(1-before-after)+a.passRise);
  }
  if (m.variant==="vaultCut")
    a.vel.y = 60 * (vaultHeight(m,age+1,a.passRise) - vaultHeight(m,age,a.passRise));
  if (m.variant==="dragonVaultSlam") {
    // Shed any starting altitude on the plunge, preserving the full rise from an aerial cast.
    a.vel.y += a.passRise*60*(Math.max(0,2*q-1)-Math.max(0,2*p-1));
  }
}
