// Mouth radius, shaft radius (multipliers), and distance to full width in metres.
const straight=[1,1,0], angel=[.075,.66,1.35], meridian=[.18,1,3.8];
export function beamProfile(character){
  return character==="mecha_s"?angel:character==="meridian"?meridian:straight;
}
