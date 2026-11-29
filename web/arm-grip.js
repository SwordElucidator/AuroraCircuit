import { Vector3 } from "three";

const shoulder = new Vector3(),
  elbow = new Vector3(),
  hand = new Vector3();
const chord = new Vector3(),
  bend = new Vector3(),
  pole = new Vector3(),
  upper = new Vector3(),
  lower = new Vector3();

// Solve shoulder → elbow → hand in root space. The existing elbow guides the
// bend plane as the wrist closes onto its grip. Both arm lengths stay fixed.
export function gripArm(cur, i, target, weight, rotation, point, elbowGuide) {
  const arm = cur.rig.limbs[i],
    forearm = cur.rig.limbs[i + 1];
  cur.root.worldToLocal(arm.bone.getWorldPosition(shoulder));
  cur.root.worldToLocal(forearm.bone.getWorldPosition(elbow));
  if (elbowGuide) elbow.lerp(elbowGuide, weight);
  cur.root
    .worldToLocal(forearm.tip.getWorldPosition(hand))
    .lerp(target, weight);
  chord.copy(hand).sub(shoulder);
  const l1 = arm.length,
    l2 = forearm.length;
  const length = Math.max(
    Math.abs(l1 - l2) + 1e-5,
    Math.min(l1 + l2 - 1e-5, chord.length()),
  );
  if (chord.lengthSq() < 1e-12) chord.copy(elbow).sub(shoulder);
  chord.normalize();
  bend.copy(elbow).sub(shoulder).addScaledVector(chord, -bend.dot(chord));
  const threshold = l1*.045, offset = bend.length();
  if (offset < threshold) {
    pole.set(i ? 1 : -1, -.6, -.35);
    pole.addScaledVector(chord, -pole.dot(chord));
    if (pole.lengthSq() < 1e-6) pole.set(0,1,0).cross(chord);
    const t = offset/threshold;
    pole.normalize();
    // Interpolate angularly in the bend plane, including opposing guides.
    const angle = Math.atan2(upper.crossVectors(pole,bend).dot(chord), pole.dot(bend));
    bend.copy(pole).applyAxisAngle(chord, angle*t*t*(3-2*t));
  }
  bend.normalize();
  const reach = (l1 * l1 + length * length - l2 * l2) / (2 * length);
  upper
    .copy(chord)
    .multiplyScalar(reach)
    .addScaledVector(bend, Math.sqrt(Math.max(0, l1 * l1 - reach * reach)));
  lower.copy(chord).multiplyScalar(length).sub(upper);
  point(arm, upper.x, upper.y, upper.z, rotation);
  point(forearm, lower.x, lower.y, lower.z, rotation);
}
