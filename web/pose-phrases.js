// Pivot, forward transfer, depth of loading, and spread of the feet. Distances
// are fractions of leg length; rotations are radians.
function footing(pivot, drive, load, spread) {
  return { pivot, drive, load, spread };
}
export const sweep = footing(0.72, 0.2, 0.18, 0.36),
  draw = footing(0.53, 0.23, 0.13, 0.26),
  lunge = footing(0.33, 0.4, 0.19, 0.32),
  crush = footing(0.39, 0.3, 0.24, 0.39),
  rise = footing(0.51, 0.2, 0.22, 0.3),
  cast = footing(0.26, 0.07, 0.06, 0.16),
  fan = footing(0.46, 0.08, 0.1, 0.22),
  brace = footing(0.13, 0.11, 0.17, 0.34),
  slip = footing(0.5, -0.17, 0.13, 0.24),
  flick = footing(0.2, 0.08, 0.05, 0.17);

// Airborne silhouettes: chest pitch, lateral bank, pelvis turn, lifted knee,
// and extension of the trailing leg. The leg exchange develops across the stroke.
function flight(pitch, bank, turn, knee, trail, exchange) {
  return { pitch, bank, turn, knee, trail, exchange };
}
export const float = flight(-0.12, 0.21, 0.24, 0.84, 0.25, 0.1),
  carve = flight(0.24, 0.6, 0.76, 1.02, 0.55, 0.25),
  scissors = flight(0.22, 0.52, 0.75, 1.28, 0.79, 1),
  vault = flight(-0.34, 0.29, 0.5, 1.46, 0.53, 0.42),
  dive = flight(0.66, 0.28, 0.3, 0.73, 1.08, 0.22),
  recoil = flight(-0.46, 0.48, 0.42, 1.23, 0.37, 0.52),
  crosswind = flight(0.19, 0.93, 1.14, 1.1, 0.7, 0.72),
  hover = flight(-0.12, 0.14, 0.22, 0.92, 0.62, 0.16),
  thrust = flight(0.45, 0.15, 0.24, 0.9, 0.96, 0.3);

export const phrase = (right, left, ground, air, side, power, modulation = {}) => ({
  hands: [right.split(" "), left.split(" ")],
  ground,
  air,
  side,
  power,
  snap: modulation.snap, overshoot: modulation.overshoot, clavicle: modulation.clavicle,
});
