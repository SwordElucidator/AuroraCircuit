// These lines open on the wind-up so their second phrase can land with the weapon.
const openings={
  roseSnipe:"lilySight", meteorKick:"lilySky", twinRail:"melodyPair", vectorRoll:"melodyOffbeat",
  reverseIai:"rinLine", frostTempest:"snowPetals", blackSun:"courtGravity",
  starCrown:"courtCrown", resonanceDome:"maskGasp",
};

export function openingSkillCall(m) {
  if (!m || m.ultimateName) return;
  if (m.projectile_visual_style==="rose_rocket" && m.audioForm==="mecha_s") return "lilyReturn";
  if (m.butterflyThrust) return "rinPrick";
  if (m.spiritSword) return "voltaPartner";
  if (m.spiralVolley) return "seleneColors";
  return openings[m.variant];
}
