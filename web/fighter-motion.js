import { Vector3 } from "three";
import { signedHeading } from "./locomotion.js";
import { fireCutContact } from "./rin.js";

const continuous = [
  "time",
  "gaitCycle",
  "gaitSpeed",
  "flightBlend",
  "thrust",
  "bank",
];
const poseKeys = [
  ...continuous,
  "move",
  "moveSpent",
  "nextDiagonal",
  "partsAway",
  "frame",
  "mobility",
  "motionFrame",
  "stepCarryX", "stepCarryZ",
  "land",
  "reactionAt",
  "dead",
  "form",
  "awake",
  "ground",
  "stun",
  "down",
  "downLandedAt",
  "landingSpeed",
  "landingLength",
  "hitFore",
  "hitSide",
  "hitKind",
  "hitStroke",
  "hitWeight",
  "reactionDuration",
  "hadAim",
  "hasAimPoint",
  "lock",
  "travelSide",
  "staffPlant",
  "riposteAt",
  "canceledFrame",
  "canceledMove",
];
const vectors = ["pos", "vel", "face", "aimPoint", "launchDir"];
function sameAttack(previous,current) {
  return previous===current || (!!current && previous?.onHitRush===current) ||
    (previous?.variant==="twinRush" && current?.variant==="twinRush");
}

function snapshot(a) {
  const p = { def: a.def, beams: [], gazeTarget: new Vector3() };
  if (a.beams) copyBeams(p.beams, a.beams);
  for (const key of vectors) p[key] = new Vector3();
  return copyPose(p, a);
}
function copyBeams(target, beams) {
  for (let i = 0; i < beams.length; i++) {
    const ray = (target[i] ??= { pos: new Vector3(), dir: new Vector3() });
    ray.pos.copy(beams[i].pos);
    ray.dir.copy(beams[i].dir);
  }
  target.length = beams.length;
}
function copyPose(p, a) {
  // A cancel clears the live hit map. The outgoing fire cut must keep
  // its planted shoulder and blade angle throughout that short blend.
  p.fireCutFrame=a.move?.variant==="flameRush" ? fireCutContact(a) : undefined;
  p.gazeTarget.copy(a.gazeTarget ?? a.opponent?.pos ?? a.aimPoint);
  for (const key of vectors) p[key].copy(a[key]);
  for (const key of poseKeys) p[key] = a[key];
  return p;
}

export class FighterMotion {
  constructor(actor) {
    this.previous = snapshot(actor);
    this.display = Object.assign(Object.create(actor), {
      pos: new Vector3(),
      vel: new Vector3(),
      face: new Vector3(),
    });
    this.transition = null;
  }
  observe(a) {
    if (this.observed) return;
    this.observed = true;
    const p = this.previous;
    if (
      a.reactionAt !== p.reactionAt ||
      !!a.form !== !!p.form ||
      a.dead ||
      a.down ||
      a.stun
    ) {
      this.transition = null;
      return;
    }
    // Only cancels carry the outgoing pose across. Hitstop, impacts and form swaps
    // keep the combat frame. A brief shot must still reach its exact firing pose.
    if (
      p.move &&
      !sameAttack(p.move,a.move) &&
      (a.move || a.mobility === "step" || a.mobility === "bd")
    ) {
      this.transition = {
        from: snapshot(p),
        duration: a.move
          ? Math.min(6, Math.max(1, a.move.startup_ticks - 1))
          : 5,
      };
    }
    if (
      this.transition &&
      a.time - this.transition.from.time > this.transition.duration
    )
      this.transition = null;
  }
  capture(a, beams = []) {
    this.observe(a); // A slow display can skip the tick on which a cancel happened.
    copyPose(this.previous, a);
    copyBeams(this.previous.beams, beams);
    this.observed = false;
  }
  sample(a, alpha, warp) {
    const p = this.previous,
      d = this.display;
    this.observe(a);
    if (warp) this.transition = null;
    if (a.stop && this.transition) alpha = 1;
    if (
      warp ||
      (a.stop && !this.transition) ||
      a.reactionAt !== p.reactionAt ||
      !!a.dead !== !!p.dead ||
      !!a.form !== !!p.form
    )
      return a;
    if (alpha >= 1 && !this.transition) return a;
    d.pos.lerpVectors(p.pos, a.pos, alpha);
    d.vel.lerpVectors(p.vel, a.vel, alpha);
    const yaw =
      Math.atan2(p.face.x, p.face.z) + signedHeading(p.face, a.face) * alpha;
    d.face.set(Math.sin(yaw), 0, Math.cos(yaw));
    for (const key of continuous) d[key] = p[key] + (a[key] - p[key]) * alpha;
    d.motionFrame =
      a.mobility === p.mobility
        ? p.motionFrame + (a.motionFrame - p.motionFrame) * alpha
        : a.motionFrame;
    d.land = p.land && a.land === p.land - 1 ? p.land - alpha : a.land;
    d.down =
      p.down && a.down === p.down - 1 && a.down ? p.down - alpha : a.down;
    d.stun =
      p.stun && a.stun === p.stun - 1 && a.stun ? p.stun - alpha : a.stun;
    d.frame =
      sameAttack(p.move,a.move) && p.frame <= a.frame
        ? p.frame + (a.frame - p.frame) * alpha
        : a.frame * alpha;
    d.poseTransition = this.transition;
    return d;
  }
}
