import { MathUtils, Vector3 } from "three";

// Offset from the wave's centre to the part of its curved edge in the target's lane.
export function waveOffset(shot, center, target) {
  const side = new Vector3(shot.dir.z, 0, -shot.dir.x).normalize();
  const half = shot.m.projectile_span_m / 2;
  const lateral = MathUtils.clamp((target.x-center.x)*side.x + (target.z-center.z)*side.z,
    -half + shot.radius, half - shot.radius);
  return side.multiplyScalar(lateral).addScaledVector(shot.dir, -.85*(lateral/half)**2);
}
