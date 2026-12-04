export function burstDelay(m, index) {
  const gap = m.projectile_visual_style === "vulcan_round" && index >= 3 ? 3 : 0;
  return Math.max(1,m.burst_interval_ticks)*index + gap;
}
export function contactMove(m) {
  return (
    !!m &&
    m.variant !== "horizon" && m.variant !== "horizonVertical" &&
    !m.elementProjectile &&
    !m.chimeraCast && m.variant !== "meridianSync" &&
    m.variant !== "roseSnipe" &&
    m.variant !== "starCrown" &&
    m.variant !== "resonanceDome" &&
    !m.is_beam &&
    !m.funnel_count &&
    !m.places_trap &&
    (!m.directional_dash || m.dash_multi_hit || m.whipSweepDeg) &&
    (m.dash_multi_hit || m.whipSweepDeg || m.rush_distance_m > 0 ||
      ["melee", "melee_2", "melee_3", "special_melee"].includes(m.move_id))
  );
}
const combos = {
  gi_lumine:["slash","reverse","thrust"],
  ak_amiya:["jab","punch","hammer"],
  sylvie:["sweep","reverse","overhead"],
  meridian:["jab","punch","hammer"],
  noel:["slash","reverse","overhead"],
  yura:["slash","backhand","overhead"],
  suzune: ["cast","spell","summon"],
  rin: ["slash","backhand","overhead"],
  melody: ["slash","backhand","thrust"],
  eleanor: ["sweep","reverse","thrust"],
  chloe: ["sweep", "reverse", "overhead"],
  caster_a: ["staff", "reverse", "overhead"],
  dual_k: ["flurry", "backhand", "thrust"],
  polearm_z: ["sweep", "reverse", "thrust"],
  mecha_s_human: ["whip", "reverse", "overhead"],
  mecha_s_mecha: ["punch", "jab", "hammer"],
  knight_x: ["sweep", "backhand", "overhead"],
  pyro_f: ["slash", "reverse", "thrust"],
};
export function motionFor(rig, m) {
  if (m.variant==="starLungeRiposte") return "thrust";
  if (m.whipSweepDeg) return "whip";
  if (m.variant === "vaultCut" || m.variant === "horizonVertical" || m.variant==="nightfallCut") return "overhead";
  if (m.projectile_visual_style === "saya_wave") return "cutshot";
  if (m.variant === "courtWard") return "guard";
  if (m.variant === "blackSun" || m.variant === "starBall") return "summon";
  if (m.variant === "starCrown" || m.variant === "resonanceDome") return "spell";
  if (m.variant === "veil") return "guard";
  if (m.variant === "relay") return "throw";
  if (m.variant === "bindArray") return "channel";
  if (m.variant === "satellites") return "summon";
  if (m.variant === "horizon") return "sweep";
  if (m.triggers_mecha_form_toggle) return "form";
  if (m.directional_dash)
    return m.places_trap
      ? "plant"
      : m.funnel_count
        ? "scatter"
        : m.dash_direction_mode === "back"
          ? "retreat"
          : "slip";
  if (m.counter_stun_ticks) return "guard";
  if (m.funnel_count) return "summon";
  if (m.is_beam)
    return m.beam_count > 1
      ? "crossbeam"
      : m.beam_sweep_deg
        ? "sweepbeam"
        : "channel";
  if (m.teleport_strike) return rig === "mecha_s_mecha" ? "hammer" : "warp";
  if (m.rush_distance_m) return "thrust";
  if (contactMove(m))
    return combos[rig][{melee:0, melee_2:1, melee_3:2}[m.meleePose || m.move_id] ?? 0];
  if (m.boomerang_return_ticks || m.arc_visual) return "throw";
  if (rig === "mecha_s_mecha") return "cannon";
  if (rig === "polearm_z" || rig === "knight_x") return "lance";
  if (rig === "dual_k" || rig === "pyro_f") return "cutshot";
  return m.move_id === "main_shot" ? "cast" : "spell";
}
export function actionPhase(m, frame) {
  const start = Math.max(1, m.startup_ticks),
    end = start + m.active_ticks;
  const ease = (x) => {
    x = Math.max(0, Math.min(1, x));
    return x * x * (3 - 2 * x);
  };
  // Settle into the wind-up early enough for the opponent to see it, then
  // carry the swing all the way to the simulation's actual release frame.
  const anticipation = start * 0.40;
  const committed = m.is_beam || m.sniperSight || m.chimeraCast ||
    m.swordGrip || m.projectile_visual_style==="rose_rocket" || m.move_id==="melee";
  // A braced polearm needs the longer two-hand turn to keep its barrel continuous.
  const plantFrames=m.variant==="dragonSweep" ? 8 : m.move_id==="melee" && !m.meleeBranch ? 4 : 5;
  const prepare = committed && !m.ultimateName ? Math.min(plantFrames,start*.28) :
    m.move_id==="main_shot" || m.is_beam || m.chainStep===1 || m.move_id==="melee" ? start*.28 : anticipation;
  const weight =
    frame < prepare
      ? ease(frame / prepare)
      : 1 - ease((frame - end) / Math.max(1, m.recovery_ticks));
  let strike = ease(
    (frame - anticipation) / Math.max(0.001, start - anticipation),
  );
  if (frame >= start) strike = 1;
  if (m.melee_rehit_interval_ticks && frame >= start && frame < end) {
    const gap = m.melee_rehit_interval_ticks;
    strike =
      0.88 + 0.12 * Math.cos((2 * Math.PI * ((frame - start) % gap)) / gap);
  }
  return { weight, strike };
}

// Move rapidly across the outer lanes and linger over the aim line while
// the front travels out. The barrel and collision sample the same bearing.
export function beamSweepProgress(age,ticks,converge=false) {
  const t=Math.min(1,Math.max(0,age/Math.max(1,ticks-1)));
  return converge ? 1-(1-t)**2 : .5+.5*(2*t-1)**5;
}
