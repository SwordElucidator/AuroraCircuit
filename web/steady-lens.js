// Each seat owns its optical history. Controls continue to use the chase camera.
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { clipCameraEye, ensureTargetVisible } from "./action-camera.js";

const angles = new Euler(0, 0, 0, "YXZ"), target = new Quaternion(), offset = new Vector3(), delta = new Vector3();
const aimMat = new Matrix4();

// Keep the last tactical view relative to the pilot so a launch or knockback
// translates the shot without letting a passing attacker steer it.
export class HitstunCamera {
  eye = new Vector3();
  aim = new Vector3();
  rotation = new Quaternion();
  held = false;
  down = false;
  targetSlot = null;
  followDuringStun = false;

  update(actor, targetSlot, perspectiveChanged) {
    const down = actor.down > 0;
    const stunned = actor.stun > 0 && !down && !actor.dead && actor.hitDelivery === "contact";
    const targetChanged = this.targetSlot !== null && this.targetSlot !== targetSlot;
    const snap = perspectiveChanged || targetChanged || (down && !this.down) || (this.held && !stunned);
    // An explicit switch during a stagger keeps tracking the new view until the stagger ends.
    this.followDuringStun = stunned && (this.targetSlot === null || snap || this.followDuringStun);
    this.held = stunned && !this.followDuringStun;
    this.targetSlot = targetSlot;
    this.down = down;
    return snap;
  }

  remember(lens, look, pos) {
    this.eye.subVectors(lens.position, pos);
    this.aim.subVectors(look, pos);
    this.rotation.copy(lens.quaternion);
  }
}

export function steadyLens(state, lens, chase, dt, snap, mode = "steady", guard = null) {
  const light = mode === "light", maxTurn = (light ? 160 : 96) * Math.PI / 180;
  const maxRoll = light ? .005 : 0;
  const pose = state.steadyPose ??= { rotation: new Quaternion(), shift: new Vector3(), mode: null };
  if (snap || pose.mode !== mode) {
    pose.rotation.copy(chase.quaternion);
    pose.shift.set(0, 0, 0);
    pose.mode = mode;
  }
  offset.subVectors(lens.position, chase.position);
  delta.subVectors(offset, pose.shift).clampLength(0, (light ? 16 : 11) * dt);
  pose.shift.add(delta);
  lens.position.copy(chase.position).add(pose.shift);

  if (guard?.floor !== undefined && lens.position.y < guard.floor) {
    lens.position.y = guard.floor;
    pose.shift.y = lens.position.y - chase.position.y;
  }
  if (guard?.anchor && clipCameraEye(lens.position, guard.anchor, guard.clip))
    pose.shift.subVectors(lens.position, chase.position);

  if (guard?.aim && pose.shift.distanceToSquared(offset) > 1e-4 && lens.position.distanceToSquared(guard.aim) > .01) {
    aimMat.lookAt(lens.position, guard.aim, lens.up);
    target.setFromRotationMatrix(aimMat);
    angles.setFromQuaternion(target, "YXZ");
  } else {
    angles.setFromQuaternion(lens.quaternion, "YXZ");
  }
  angles.z = light ? Math.max(-maxRoll, Math.min(maxRoll, angles.z)) : 0;
  target.setFromEuler(angles);

  pose.rotation.rotateTowards(target, maxTurn * dt);
  angles.setFromQuaternion(pose.rotation, "YXZ");
  angles.z = light ? Math.max(-maxRoll, Math.min(maxRoll, angles.z)) : 0;
  pose.rotation.setFromEuler(angles);
  lens.quaternion.copy(pose.rotation);
  lens.updateMatrixWorld();

  if (guard?.locked && guard.target) {
    if (ensureTargetVisible(lens, guard.actor, guard.target, {
      safeX: guard.safeX, safeY: guard.safeY, maxRoll, clip: guard.clip, floor: guard.floor, anchor: guard.anchor,
    })) {
      angles.setFromQuaternion(lens.quaternion, "YXZ");
      angles.z = light ? Math.max(-maxRoll, Math.min(maxRoll, angles.z)) : 0;
      pose.rotation.setFromEuler(angles);
      lens.quaternion.copy(pose.rotation);
      pose.shift.subVectors(lens.position, chase.position);
      lens.updateMatrixWorld();
    }
  }
}
