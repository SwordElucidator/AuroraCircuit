// Percentages subtract from the victim's remaining rate after each accepted hit.
// Each entry is a real contact or projectile, including each round in a burst.
export const MIN_COMBO_RATE=10;
export const COMBO_RESET_TICKS=120;

const shot=(damage,loss,extra={})=>({damage,damage_correction_per_hit_pct:loss,...extra});
const balance={
  caster_a:{main_shot:shot(25,10),crystalLances:shot(46,12),auroraLance:shot(120,25),
    flankBeams:{beam_damage_per_tick:23,damage_correction_per_hit_pct:8}},
  dual_k:{main_shot:shot(70,30),melee:shot(34,9),melee_2:shot(38,8),melee_3:shot(98,15),
    sub_shot:shot(57,16),charge_shot:shot(110,20)},
  polearm_z:{main_shot:shot(75,30),charge_shot:shot(142,25,{shockwave_damage:46}),
    sub_shot:{counter_riposte_damage:70,damage_correction_per_hit_pct:20}},
  mecha_s_human:{main_shot:shot(36,16),charge_shot:shot(84,20,{shockwave_damage:45}),
    melee:shot(58,20),melee_2:shot(65,15),melee_3:shot(88,15)},
  mecha_s_mecha:{main_shot:shot(14,7),special_shot:{beam_damage_per_tick:42,damage_correction_per_hit_pct:8}},
  knight_x:{main_shot:shot(75,30),charge_shot:shot(145,25,{shockwave_damage:46}),
    special_shot:{beam_damage_per_tick:145,damage_correction_per_hit_pct:30}},
  pyro_f:{main_shot:shot(39,15),frostTempest:shot(30,11)},
  chloe:{relay:shot(76,16),bindArray:shot(120,22)},
  eleanor:{giltRay:shot(145,35),starBall:shot(38,12),astralSweep:shot(59,14)},
  melody:{main_shot:shot(70,30),fullSpectrum:{beam_damage_per_tick:24,damage_correction_per_hit_pct:6}},
  rin:{main_shot:shot(70,30)},
  suzune:{main_shot:shot(68,30),melee:shot(56,20),melee_2:shot(64,15),melee_3:shot(80,15)},
  yura:{main_shot:shot(65,30)},
  noel:{main_shot:shot(70,30),mepe:shot(85,11,{cloneDamage:53})},
  sylvie:{butterflyBuster:shot(72,30)},
  meridian:{meridianPoint:shot(70,30)},
};
export function balanceWeapon(m,rig) {
  if (m.move_id==="melee" || m.move_id==="melee_2" || m.move_id==="melee_3")
    m.damage_correction_per_hit_pct=m.move_id==="melee"?20:15;
  Object.assign(m,balance[rig]?.[m.variant||m.move_id]);
  m.damage_correction_floor_pct=MIN_COMBO_RATE;
}

// The single retreating hit trades pursuit for a knockdown. For routes with
// follow-ups, budget each beat separately so a five-hit string can still grow.
const routeStrength={
  polearm_z:{front:1.20,right:1.20}, knight_x:{front:1.16,left:1.12},
  dual_k:{left:1.18}, rin:{front:1.15}, yura:{front:1.10,left:1.14},
};
const routeBeats={2:[66,106],3:[55,53,82],4:[54,43,44,84],5:[54,36,38,40,87]};

export function balanceMeleeRoute(opener,rig) {
  const n=opener.chainLength;
  const strength=routeStrength[rig]?.[opener.meleeBranch] ?? 1;
  for(let m=opener,i=0;m;m=m.nextMelee,i++){
    if(n===1) m.damage=Math.min(145,Math.max(110,m.damage+55));
    else m.damage=Math.round(Math.max(m.damage,routeBeats[n][i])*strength);
    m.damage_correction_per_hit_pct=i===0 ? (n>=4?16:20) : n===5?9:12;
  }
}

// Only the portion above 350 is quartered, including on the crossing hit.
export function comboDamage(power,rate,prior) {
  const scaled=power*rate/100;
  const room=Math.max(0,350-prior);
  return Math.max(0,Math.ceil(Math.min(room,scaled)+Math.max(0,scaled-room)/4-1e-9));
}
