// Each seat owns its optical history. Controls continue to use the chase camera.
import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { clipCameraEye, ensureTargetVisible } from "./action-camera.js";
import { torsoDrop } from "./impact-timing.js";

const angles = new Euler(0, 0, 0, "YXZ"), target = new Quaternion(), offset = new Vector3(), delta = new Vector3();
const aimMat = new Matrix4();
const pilotView = new Vector3(), lockView = new Vector3();
const chaseFrame = new Vector3();

// Keep the pilot inside the horizontal frame while the boom catches a crossing
// lock. Use the pilot's position so animation does not drive the camera.
export function frameChasePair(lens, pilot, lock, framing, weight) {
  pilotView.copy(pilot.pos).y += 1;
  const pilotX = pilotView.project(lens).x*framing.z+framing.x;
  const edge = .72;
  if (Math.abs(pilotX)<=edge) return framing;
  const lockX = lockView.copy(lock).project(lens).x*framing.z+framing.x;
  const lockEdge = Math.max(.30,Math.abs(lockX));
  const scale = Math.min(1,(edge+lockEdge)/Math.max(.001,Math.abs(pilotX-lockX)));
  chaseFrame.copy(framing).multiplyScalar(scale);
  chaseFrame.x += Math.sign(pilotX)*edge-pilotX*scale;
  return chaseFrame.lerp(framing,1-weight);
}

// Lens shift uses screen coordinates so a foreground pilot can stay central
// without moving the boom or rotating the horizon during a crossup.
export function hitFraming(lens, actor, rig, lockPoint, out) {
  if (rig?.chest) rig.chest.getWorldPosition(pilotView);
  else pilotView.set(actor.pos.x,actor.pos.y+1-torsoDrop(actor),actor.pos.z);
  pilotView.project(lens);
  const x = pilotView.x, y = pilotView.y;
  const pilotX=.23, pilotY=.38, lockX=.295;
  let scale = 1;
  if (lockPoint) {
    lockView.copy(lockPoint).project(lens);
    // Widen only when the two subjects cannot fit in their respective windows.
    scale = Math.min(1,(pilotX+lockX)/Math.max(.001,Math.abs(x-lockView.x)),
      (pilotY+.70)/Math.max(.001,Math.abs(y-lockView.y)));
  }
  let shift = MathUtils.clamp(x*scale,-pilotX,pilotX)-x*scale;
  if (lockPoint) shift = MathUtils.clamp(shift,-lockX-lockView.x*scale,lockX-lockView.x*scale);
  return out.set(shift,MathUtils.clamp(y*scale,-pilotY,pilotY)-y*scale,scale);
}

// Keep the last tactical view through ordinary contact stagger. A launch
// hands the red-lock seat back to its own chase camera immediately.
export class HitstunCamera {
  eye = new Vector3();
  framing = new Vector3(0,0,1);
  aim = new Vector3();
  rotation = new Quaternion();
  held = false;
  launched = false;
  down = false;
  ordinaryDown = false;
  targetSlot = null;
  followDuringStun = false;

  update(actor, targetSlot, perspectiveChanged, followLock, ordinaryDown) {
    const down = actor.down > 0;
    this.ordinaryDown = ordinaryDown;
    this.launched = !!(followLock && !ordinaryDown && !actor.ground && (down || (actor.stun && actor.launchRecoverable)));
    const stunned = actor.stun > 0 && !down && !this.launched && !actor.dead && actor.hitDelivery === "contact";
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
