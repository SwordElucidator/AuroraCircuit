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
// hitstop, hitstun, horizontal launch (m/s), vertical launch (m/s)
export const impacts={
  rifle:[3,28,9,3.7], heavyShot:[6,38,20,6.4], beam:[2,16,15,4.8],
  lightMelee:[5,26,11,4.4], heavyMelee:[9,37,21,6.8], finisher:[13,42,28,8.2],
};
