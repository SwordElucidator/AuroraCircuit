import { MathUtils } from "three";

export function canAirRecover(a) {
  return a.hp>0 && !a.dead && !a.down && !a.stop && !a.ground &&
    a.launchRecoverable && a.stun>0 && a.stun<=8;
}

export function getUpProgress(down) {
  return down ? MathUtils.smoothstep(21 - down, 0, 21) : 0;
}
export function knockdownTilt(down, rise = getUpProgress(down)) {
  return down ? MathUtils.smoothstep(107 - down, 0, 16) * (1 - rise) : 0;
}
// Weapon mounts add one metre to a stored aim base. Lower that base as the
// grounded torso settles, using the same fall/rise clock as the rendered rig.
export function torsoDrop(target) {
  return target?.ground ? .80 * knockdownTilt(target.down) : 0;
}

// Freeze on the uncorrected attack weight, so combo scaling does not turn a
// finishing blow into a light tap. Only contact also freezes the attacker.
export function impactClass(m,delivery) {
  if (delivery==="contact") {
    if (m.move_id==="melee_3" || (m.chainLength && m.chainStep===m.chainLength) || m.ultimateName) return "finisher";
    return m.damage>=100 || m.move_id==="special_melee" ? "heavyMelee" : "lightMelee";
  }
  if (delivery==="beam" || m.is_beam) return "beam";
  return m.move_id==="charge_shot" || m.damage>=100 || delivery==="wave" ? "heavyShot" : "rifle";
}
// Use the authored stroke for presentation even when combo scaling lowers damage.
export function contactStroke(m={}) {
  if (m.diveHeight || m.lilyBeat==="hammer" || m.variant==="dragonVaultSlam") return "slam";
  if (m.butterflyThrust || m.spearStroke==="piston" || m.foilStroke==="triple" || m.swordStroke==="thrust") return "thrust";
  return impactClass(m,"contact")==="lightMelee" ? "light" : "heavy";
}
// A branch carries its actual input stage even when two stages share melee_2.
export function bladeBeat(m) {
  return m?.chainStep ? m.chainStep-1 : m?.move_id==="melee_2" ? 1 : m?.move_id==="melee_3" ? 2 : 0;
}
// hitstop, hitstun, horizontal launch (m/s), vertical launch (m/s)
export const impacts={
  rifle:[3,28,9,3.7], heavyShot:[6,38,20,6.4], beam:[2,16,15,4.8],
  lightMelee:[5,26,11,4.4], heavyMelee:[9,37,21,6.8], finisher:[13,42,28,8.2],
};

// Frames remaining on the defender after hitstop, for ordinary grounded hits.
export function groundedHitstun(m,delivery,base=impacts[impactClass(m,delivery)][1]) {
  return (m.hitstun_ticks_override || base)+(delivery==="contact"?2:1);
}
