import {portraitAct} from "./portrait-cast.js";
import { sacredBladeBearing } from "./sylvie.js";
// Poses describe segment directions in fighter space (+Z forward, +X anatomical left).
// Turning a segment from its actual bind vector avoids assuming shared bone-roll angles.
import { Vector3, Quaternion } from "three";
import { beamSweepProgress, actionPhase, motionFor } from "./move-style.js";
import { handShapes, scoreFor, sequenceAt, vaultGripWeight } from "./skill-choreography.js";
import { posePolearm } from "./polearm-grip.js";
import { gripArm } from "./arm-grip.js";
import { cleaverBearing } from "./chloe.js";
import { chiburiAmount, drawAmount, fireCutAge, fireCutFollow, gripAmount, rinSayaGrip, rinSayaMouth, thunderDraw, thunderSweep } from "./rin.js";
import { jogStride } from "./locomotion.js";
import { playGuitarPose } from "./cafe-guitar.js";
import { aimFinger } from "./melody-art.js";
import { wingCrossRoll } from "./melody.js";
import { braceCannons } from "./rose-mecha.js";
import { getUpProgress, knockdownTilt } from "./impact-timing.js";
const dirs = {
  low: [0.42, -1, 0.17],
  loose: [0.12, -0.8, 0.5],
  back: [0.77, -0.13, -0.78],
  cock: [0.72, 0.39, -0.57],
  high: [0.4, 1, 0.14],
  point: [0.1, 0.04, 1],
  reach: [-0.22, 0.12, 1],
  cross: [-0.83, 0.12, 0.67],
  cut: [0.84, -0.31, 0.56],
  wide: [1, 0.16, 0.24],
  up: [-0.24, 0.7, 0.7],
  fold: [-0.72, 0.63, 0.28],
  down: [-0.21, -0.65, 0.9],
  elbow: [0.75, -0.68, 0.19],
  brace: [0.3, -0.48, 0.83],
  vertical: [0, 1, 0.12],
  lift: [0.56, 0.73, -0.22],
  whipArm: [0.12, -0.98, -0.10],
  whipWrist: [0.22, -0.87, 0.45],
  roseArm: [0.13, -0.97, -0.14],
  roseWrist: [-0.22, -0.77, 0.57],
  freeArm: [0.27, -0.95, -0.08],
  freeWrist: [-0.38, -0.53, 0.72],
  globeArm: [.43,-.75,.49],
  globeWrist: [.47,.72,.52],
  bookArm: [.21,-.94,.26],
  bookWrist: [-.46,.36,.82],
  staffWrist: [0.16, -0.37, 0.82],
  chamber: [-0.56, -0.34, 0.75],
  drawAcross: [-0.64, 0.22, 0.73],
  cutOut: [0.62, 0.03, 0.91],
  guide: [0.28, 0.45, 0.81],
  fallAway: [0.59, -0.72, -0.18],
  guardWrist: [-0.38, -0.18, 0.82],
};
const standing = {
  gi_lumine:["elbow chamber","freeArm loose"],
  ak_amiya:["elbow guide","freeArm loose"],
  sylvie:["elbow chamber","freeArm guardWrist"],
  meridian:["elbow chamber","freeArm guardWrist"],
  noel:["elbow chamber","freeArm guardWrist"],
  yura: ["elbow fold","freeArm loose"],
  suzune: ["elbow fold","elbow guide"],
  rin: ["freeArm loose", "freeArm whipWrist"],
  melody: ["elbow guide","freeArm guardWrist"],
  eleanor: ["globeArm globeWrist","bookArm bookWrist"],
  chloe: ["low brace", "freeArm guardWrist"],
  caster_a: ["low staffWrist", "low loose"],
  dual_k: ["low loose", "low brace"],
  polearm_z: ["elbow brace", "brace reach"],
  mecha_s_human: ["whipArm whipWrist", "roseArm roseWrist"],
  mecha_s_mecha: ["low brace", "low loose"],
  knight_x: ["elbow brace", "low loose"],
  pyro_f: ["low brace", "freeArm guardWrist"],
};
// Width and lead are offsets in leg-length units. Run pitch and airborne bank
// describe weight and posture without changing acceleration or turn authority.
const carriage = {
  gi_lumine:{width:.12,lead:.14,pitch:.065,waist:.14,bank:.96,carry:.35,free:.24},
  ak_amiya:{width:.055,lead:.058,pitch:-.035,waist:.065,bank:.80,carry:.32,free:.24},
  sylvie:{width:.14,lead:.16,pitch:.05,waist:.15,bank:.83,carry:.36,free:.21},
  meridian:{width:.14,lead:.19,pitch:.045,waist:.21,bank:.98,carry:.29,free:.21},
  noel:{width:.11,lead:.14,pitch:.07,waist:.16,bank:1.12,carry:.37,free:.20},
  yura:{width:.12,lead:.13,pitch:.085,waist:.19,bank:1.22,carry:.32,free:.18},
  suzune: {width:.12, lead:.10, pitch:.05, waist:.12, bank:.70, carry:.2, free:.2},
  rin: {width:.14, lead:.16, pitch:.095, waist:.13, bank:.96, carry:.15, free:.15},
  melody: {width:.10, lead:.15, pitch:.055, waist:.17, bank:1.03, carry:.49, free:.36},
  eleanor: {width:.105, lead:.105, pitch:.06, waist:.18, bank:.68, carry:.55, free:.28},
  chloe: { width:.13, lead:.13, pitch:.074, waist:.17, bank:.79, carry:.55, free:.30 },
  caster_a:      { width:.09, lead:.08,  pitch:.045, waist:.24,  bank:.73, carry:.69, free:.28 },
  dual_k:        { width:.16, lead:-.12, pitch:-.025, waist:.045, bank:1.16, carry:.06, free:.06 },
  polearm_z:     { width:.18, lead:.16,  pitch:.095, waist:.095, bank:.86, carry:0,   free:0 },
  knight_x:      { width:.19, lead:-.15, pitch:.070, waist:.15,  bank:.75, carry:.42, free:.46 },
  pyro_f:        { width:.11, lead:-.21, pitch:.105, waist:.08,  bank:1.07, carry:.68, free:.50 },
  mecha_s_human: { width:.070, lead:.13, pitch:.040, waist:.125, bank:.96, carry:.47, free:.31 },
  mecha_s_mecha: { width:.21, lead:.09,  pitch:.120, waist:.085,    bank:.68, carry:.53, free:.53 },
};
const vecRoll = new Vector3();
const stance = Object.fromEntries(
  Object.entries(standing).map(([k, arr]) => [
    k,
    arr.map((pair) => pair.split(" ").map((n) => dirs[n])),
  ]),
);
const arms = Object.fromEntries(Object.entries(handShapes).map(([name,pair]) =>
  [name,pair.split(" ").map(direction => dirs[direction])]));
const tempV = new Vector3(),
  goal = new Vector3(),
  other = new Vector3(),
  worldQ = new Quaternion(),
  parentQ = new Quaternion(),
  delta = new Quaternion();

function segment(model, name, child) {
  const bone = model.getObjectByName(name),
    tip = model.getObjectByName(child);
  if (!bone || !tip) return null;
  return {
    bone,
    tip,
    bind: bone.quaternion.clone(),
    axis: tip.position.clone().normalize(),
    length: bone
      .getWorldPosition(new Vector3())
      .distanceTo(tip.getWorldPosition(new Vector3())),
  };
}
// Resample the original run's knee bend, aligned to the swing phase. Only its
// timing is transferred; the procedural pose still uses this skin's own bone axes.
function kneeCycle(clip, side, model) {
  const track = clip?.tracks.find((t) => t.name === side + "Leg.quaternion");
  if (!track) return null;
  const sample = track.createInterpolant(),
    q = new Quaternion(),
    rest = model.getObjectByName(side + "Leg").quaternion;
  const bends = Array.from({ length: 32 }, (_, i) =>
    q
      .fromArray(sample.evaluate((clip.duration * i) / 32))
      .normalize()
      .angleTo(rest),
  );
  const min = Math.min(...bends),
    max = Math.max(...bends);
  if (max - min < 0.02) return null;
  const offset = bends.indexOf(max) - 8;
  return bends.map(
    (_, i) => (bends[(32 + i + offset) % 32] - min) / (max - min),
  );
}
function sampleKnee(cycle, phase) {
  if (!cycle) return Math.max(0, Math.sin(phase));
  const t = ((((phase / (2 * Math.PI)) % 1) + 1) % 1) * cycle.length,
    i = Math.floor(t);
  return cycle[i] + (cycle[(i + 1) % cycle.length] - cycle[i]) * (t - i);
}
function readClips(model, clips) {
  // Exclude translations and scale. Root travel and mesh proportions belong to the simulation.
  const bones = new Map(),
    samples = {};
  for (const clip of clips) {
    if (!["run", "idle", "jump", "hit_reaction"].includes(clip.name)) continue;
    const tracks = [];
    for (const t of clip.tracks) {
      if (!t.name.endsWith(".quaternion")) continue;
      const name = t.name.slice(0, -11);
      if (name === "Hips" || name === "Armature") continue;
      const bone = model.getObjectByName(name);
      if (!bone) continue;
      if (!bones.has(bone)) bones.set(bone, bone.quaternion.clone());
      // The run clip already supplies knee timing. Reapplying its leg rotations
      // after the IK pass pulls the planted feet away from their targets.
      if (clip.name !== "run" || !/(Leg|Foot|ToeBase)$/.test(name))
        tracks.push({ bone, sample: t.createInterpolant() });
    }
    samples[clip.name] = { duration: clip.duration, tracks };
  }
  return { bones, samples };
}
export function rigFor(model, id, animations = []) {
  const clips = Array.isArray(animations) ? animations : [animations],
    run = clips.find((c) => c.name === "run");
  const limbs = [];
  for (const side of ["Right", "Left"])
    for (const [from, to] of [
      ["Arm", "ForeArm"],
      ["ForeArm", "Hand"],
      ["UpLeg", "Leg"],
      ["Leg", "Foot"],
    ])
      limbs.push(segment(model, side + from, side + to));
  const feet = ["LeftFoot", "RightFoot"].map((name) =>
    model.getObjectByName(name),
  );
  const soles = Math.min(...feet.map((b) => b.getWorldPosition(tempV).y));
  const shoulders = [0, 4].map((i) =>
    limbs[i].bone.getWorldPosition(new Vector3()),
  );
  const hips = [2, 6].map((i) => limbs[i].bone.getWorldPosition(new Vector3()));
  // In a side fall the wider shoulder touches first. Rest at the angle that
  // brings the outside of the hip down alongside it, including on broad mecha.
  const overhang =
    (shoulders[0].distanceTo(shoulders[1]) - hips[0].distanceTo(hips[1])) * 0.5;
  const sideRestAngle = Math.atan2(
    shoulders[0].y - hips[0].y,
    Math.max(0, overhang),
  );
  const joint = name => model.getObjectByName(name) ?? null;
  const waist = joint("Spine02"), chest = joint("Spine01"), neck = joint("neck");
  const clavicles = ["RightShoulder", "LeftShoulder"].map(joint);
  const toes = ["LeftToeBase", "RightToeBase"].map(joint);
  const optionalBinds = new Map([...clavicles, neck, ...toes].filter(Boolean)
    .map(bone => [bone, bone.quaternion.clone()]));
  const headfront = joint("headfront");

  return {
    id,
    limbs,
    feet,
    soles,
    streamers:id==="gi_lumine" ? ["_AmiceB_L_A","_AmiceB_R_A","_HairS_L_B","_HairS_R_B","_SkirtB_L_B","_SkirtB_R_B"].flatMap((prefix,group)=>
      (group<2 ? ["12","13","14","15"] : ["02","03"]).map((suffix,depth)=>{
        const bone=joint(prefix+suffix);
        return bone && {bone,bind:bone.quaternion.clone(),depth,group};
      }).filter(Boolean)) : null,
    wristBinds:[limbs[1].tip.quaternion.clone(),limbs[5].tip.quaternion.clone()],
    chestBind: chest.quaternion.clone(),
    chestRestInverse: chest.getWorldQuaternion(new Quaternion()).invert(),
    clavicles, toes, neck, optionalBinds,
    headfront,
    collarRestInverse:id==="pyro_f" ? neck.parent.getWorldQuaternion(new Quaternion()).invert() : null,
    gazeAxis: headfront ? headfront.position.clone().normalize() : new Vector3(0,0,1),
    waist,
    waistBind: waist?.quaternion.clone(),
    hipsBind:model.getObjectByName("Hips").quaternion.clone(),
    ankleBind:[feet[1],feet[0]].map(b=>b.getWorldPosition(new Vector3())),
    hipHeight: model.getObjectByName("Hips").getWorldPosition(tempV).y,
    sideRestAngle,
    motion: readClips(model, clips),
    binders:
      id === "mecha_s_mecha"
        ? ["RightBinder", "LeftBinder"].map((n) => model.getObjectByName(n))
        : [],
    localFootBind: feet.map((b) => b.quaternion.clone()),
    footBind: feet.map((b) => b.getWorldQuaternion(new Quaternion())),
    head: model.getObjectByName("Head"),
    headBind: model.getObjectByName("Head").quaternion.clone(),
    hips: model.getObjectByName("Hips"),
    chest,
    legLengths: [0, 4].map((i) => {
      const foot = i === 0 ? feet[1] : feet[0];
      const hip = limbs[i + 2].bone.getWorldPosition(new Vector3()),
        knee = limbs[i + 3].bone.getWorldPosition(new Vector3());
      return [
        hip.distanceTo(knee),
        knee.distanceTo(foot.getWorldPosition(new Vector3())),
      ];
    }),
    knees: ["Right", "Left"].map((s) => kneeCycle(run, s, model)),
    spine: segment(model, "Spine", "Spine01"),
  };
}
function point(s, x, y, z, rotation) {
  if (!s) return;
  const { bone, bind, axis } = s;
  bone.parent.getWorldQuaternion(parentQ);
  worldQ.copy(parentQ).multiply(bind);
  tempV.copy(axis).applyQuaternion(worldQ);
  goal.set(x, y, z).normalize().applyQuaternion(rotation);
  delta.setFromUnitVectors(tempV, goal);
  bone.quaternion.copy(parentQ.invert()).multiply(delta).multiply(worldQ);
}
function strokeArm(base, keys, part, side, keyTime, exit, weight, quick) {
  const start = quick ? base : arms[keys[0]];
  const d = other.fromArray(start[part]);
  d.lerp(goal.fromArray(arms[keys[1]][part]), keyTime);
  d.lerp(goal.fromArray(arms[keys[2]][part]), exit);
  return d.lerp(goal.fromArray(base[part]),1-weight).multiply(tempV.set(side,1,1));
}
const fighterQ = new Quaternion(),
  twistQ = new Quaternion(),
  axisY = new Vector3(0, 1, 0);
const kneeRay = new Vector3(),
  hipToFoot = new Vector3(),
  bendAxis = new Vector3(),
  footRay = new Vector3(),
  authoredQ = new Quaternion();
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => clamp01(x) ** 2 * (3 - 2 * clamp01(x));
const restDirection = new Vector3(),
  fallAxis = new Vector3(),
  restInverse = new Quaternion();
// Keep the bend of each joint in the floor plane. Set its vertical reach from
// the already-posed parent, so a lower wrist cannot lever the whole body up.
function layLimb(vec, segment, x, y, z, endHeight, weight, orientation) {
  if (!weight) return;
  restDirection.set(x, y, z).applyQuaternion(orientation);
  const dy = Math.max(
    -0.96,
    Math.min(
      0.96,
      (endHeight - segment.bone.getWorldPosition(tempV).y) / segment.length,
    ),
  );
  restDirection.y = 0;
  restDirection.normalize().multiplyScalar(Math.sqrt(1 - dy * dy));
  restDirection.y = dy;
  vec.normalize().lerp(restDirection.applyQuaternion(restInverse), weight);
}
// The foot keeps travelling back across toe-off, then sweeps back again just
// before landing. Matching root speed there prevents a sliding shoe while
// allowing a shorter step and an earlier recovery under the skirt.
function roseAnkleTravel(phase, support) {
  const strike = .40 * support;
  const release = support + .033;
  const catchAt = .961;
  if (phase <= release) return strike - phase;
  if (phase >= catchAt) return strike + 1 - phase;
  const swing = catchAt - release;
  const t = (phase - release) / swing;
  const turn = t * (1-t)**12 - (1-t) * t**12;
  return strike - release + (1-swing)*ease(t) - swing*turn;
}

// One contact per foot per cycle. The runner pushes through the ball of the
// foot, folds the trailing heel, then drives the knee before extending the shin.
function runLeg(rig, i, f, along, across, cycleDistance, stancePortion) {
  const side = i ? 1 : -1,
    [thigh, shin] = rig.legLengths[i],
    length = thigh + shin;
  const contact = f < stancePortion;
  const t = contact
    ? f / stancePortion
    : (f - stancePortion) / (1 - stancePortion);
  const lily = rig.id === "mecha_s_human";
  // Cover the root's travel during support and match its velocity at toe-off and heel strike.
  const stride = contact
    ? 1 - 2 * t
    : -1 +
      2 * ease(t) -
      ((2 * (1 - stancePortion)) / stancePortion) * t * (1-t) * (1-2*t);
  // Strike close to the pelvis and push farther behind it. The heel folds
  // early in recovery, then the knee leads the foot through to the next contact.
  const amiya = rig.id === "ak_amiya";
  const travel = lily ? roseAnkleTravel(f, stancePortion) : (stride * .5 - (amiya ? .055 : .145)) * stancePortion;
  const footTravel = travel * cycleDistance / length;
  const heelRise = lily ? .18 : amiya ? .085 : .14;
  const arc = Math.sin(Math.PI * t);
  const knee = sampleKnee(rig.knees[i], (f - .25) * 2 * Math.PI);
  const recoveryLift = lily
    ? arc**1.55 * (.64 - .37*t) * (.98 + .04*knee)
    : arc * arc * (1.15 - .81*t) * (.60 + .035*knee);
  const lift = contact ? heelRise * ease((t - .51) / .49) :
    heelRise * (1 - ease(t)) + recoveryLift * (amiya ? .58 : 1);
  const halfStep = f % .5;
  const load = halfStep < stancePortion ? Math.sin(Math.PI * halfStep / stancePortion) ** 2 : 0;
  const suspended = halfStep > stancePortion ?
    Math.sin(Math.PI * (halfStep - stancePortion) / (.5 - stancePortion)) ** 2 : 0;
  const hipHeight = amiya ? .90 - .038 * load + .018 * suspended :
    lily ? .856 - .035 * load + .03 * suspended : .845 - .066 * load + .042 * suspended;
  const width = .028 + Math.abs(across)*.052;
  hipToFoot
    .set(
      side * width + footTravel * across,
      lift - hipHeight,
      footTravel * along + Math.abs(across) * side * .055,
    )
    .multiplyScalar(length);
  bendAxis.set(side * 0.06 + across * 0.12, 0, 1);
  solveKnee(thigh,shin);
  return lift * length;
}
// Both the travelling foot and the planted attack foot use the rig's segment
// lengths. The targets differ, while the anatomical knee plane stays forward.
function solveKnee(thigh,shin) {
  const distance = Math.min(hipToFoot.length(), thigh+shin-.002);
  hipToFoot.normalize();
  bendAxis.addScaledVector(hipToFoot,-bendAxis.dot(hipToFoot)).normalize();
  const reach =
    (thigh * thigh + distance * distance - shin * shin) / (2 * distance);
  kneeRay
    .copy(hipToFoot)
    .multiplyScalar(reach)
    .addScaledVector(
      bendAxis,
      Math.sqrt(Math.max(0, thigh * thigh - reach * reach)),
    );
  footRay.copy(hipToFoot).multiplyScalar(distance).sub(kneeRay).normalize();
  kneeRay.normalize();
}
const plantThigh = new Vector3(), plantShin = new Vector3();
const rushGripTarget=new Vector3();
const plantSpace = new Quaternion(), ankleTarget = new Vector3();
function stanceAnkle(cur, i, score, legLength) {
  const side = i ? 1 : -1, rig=cur.rig;
  ankleTarget.copy(rig.ankleBind[i]);
  ankleTarget.x += side*legLength*score.width*.48;
  ankleTarget.z += side*legLength*score.stride;
  const lift = Math.max(0, side*score.footLift);
  ankleTarget.y += legLength*lift;
  ankleTarget.z += legLength*lift*.65;
  if(score.kneeSlide) {
    // Tuck the rear shin under the strap-side hip and plant the other heel ahead.
    ankleTarget.z+=((i ? -.42 : .54)*legLength-ankleTarget.z)*score.kneeSlide;
  }
  if(score.spinYaw) ankleTarget.applyAxisAngle(axisY,score.spinYaw);
  return cur.root.localToWorld(ankleTarget);
}
function loadStance(cur,stroke,legLength,weight) {
  let drop=0;
  for(let i=0;i<2;i++) {
    stanceAnkle(cur,i,stroke,legLength);
    cur.rig.limbs[i*4+2].bone.getWorldPosition(hipToFoot).sub(ankleTarget);
    const [thigh,shin]=cur.rig.legLengths[i];
    const reach=thigh+shin-.004;
    const vertical=Math.sqrt(Math.max(0,reach*reach-hipToFoot.x**2-hipToFoot.z**2));
    drop=Math.max(drop,hipToFoot.y-vertical);
  }
  // Lower the pelvis enough for the trailing leg to reach its anchored ankle.
  cur.body.position.y-=weight*drop;
}
function attackFoot(cur, i, score, legLength, orientation) {
  const side=i ? 1 : -1, rig=cur.rig;
  stanceAnkle(cur,i,score,legLength);
  hipToFoot.copy(ankleTarget).sub(rig.limbs[i*4+2].bone.getWorldPosition(tempV))
    .applyQuaternion(plantSpace.copy(orientation).invert());
  bendAxis.set(side*.12,0,1);
  if(i && score.kneeSlide)
    bendAxis.lerp(goal.set(0,-1,0).applyQuaternion(plantSpace),score.kneeSlide);
  solveKnee(...rig.legLengths[i]);
  plantThigh.copy(kneeRay);
  plantShin.copy(footRay);
}
function blendClip(clip, time, weight) {
  if (!clip || weight <= 0) return;
  for (const tr of clip.tracks)
    tr.bone.quaternion.slerp(
      authoredQ.fromArray(tr.sample.evaluate(time)).normalize(),
      weight,
    );
}
// Express anatomical axes in the joint parent's coordinates, independent of GLB bone roll.
const lateralAxis = new Vector3(1,0,0), forwardAxis = new Vector3(0,0,1);
const chestFrame = new Quaternion(), armInChest = new Vector3();
function rotateInFrame(bone, axis, radians, frame) {
  bone.parent.getWorldQuaternion(parentQ).invert();
  tempV.copy(axis).applyQuaternion(frame).applyQuaternion(parentQ);
  bone.quaternion.premultiply(twistQ.setFromAxisAngle(tempV, radians));
}

const gaze = new Vector3(), sightline = new Vector3(), gazeRotation = new Quaternion();
// Both fractions rotate about the same world-space axis after the neck has moved.
function applyGaze(bone, fraction) {
  worldQ.identity().slerp(gazeRotation, fraction);
  bone.parent.getWorldQuaternion(parentQ);
  delta.copy(parentQ).invert().multiply(worldQ).multiply(parentQ);
  bone.quaternion.premultiply(delta);
}
// Yura's head is mounted directly on the ribs. Steer from each joint's
// forward/up axes so a close pass can't turn a glance into a sideways roll.
function spotYuraLock(rig, bone, target, weight = 1) {
  const head = bone === rig.head;
  sightline.copy(target).sub(bone.getWorldPosition(tempV));
  sightline.y += 1;
  if (head) bone.parent.getWorldQuaternion(parentQ).multiply(rig.headBind);
  else bone.getWorldQuaternion(parentQ);
  sightline.applyQuaternion(parentQ.invert());

  // The forward floor also returns the face to centre across the rear seam.
  // The metre-scale floor eases out the glance when the fighters overlap.
  const distance = sightline.length();
  const forward = Math.max(1.1, .44 * distance, sightline.z);
  const yaw = Math.atan2(sightline.x, forward);
  const pitch = -Math.atan2(sightline.y, Math.max(.85, Math.hypot(sightline.x, sightline.z)));
  const rearRelease = ease((sightline.z / Math.max(1.1, distance) + 1) / .30);
  const share = (head ? 1 : .62) * rearRelease;
  const pitchLimit = head ? .64 : .40;
  gazeRotation.copy(head ? rig.headBind : bone.quaternion)
    .multiply(twistQ.setFromAxisAngle(axisY, yaw * share))
    .multiply(twistQ.setFromAxisAngle(lateralAxis, Math.max(-pitchLimit, Math.min(pitchLimit, pitch * share))));
  bone.quaternion.slerp(gazeRotation, weight);
}
const worldGazeRigs = new Set(["caster_a","mecha_s_human","mecha_s_mecha","chloe","eleanor","melody","rin","suzune"]);
export { sightLock as sightPolearm };
function sightLock(rig,target) {
  // Recompute the sightline after rotating the neck, since the head pivot moves.
  if (rig.collarRestInverse) rig.neck.parent.getWorldQuaternion(chestFrame).multiply(rig.collarRestInverse);
  for (const bone of [rig.neck,rig.head]) {
    if (!bone) continue;
    rig.head.getWorldPosition(tempV);
    sightline.copy(target).sub(tempV);
    sightline.y+=1;
    if (sightline.lengthSq()<1e-12) return;
    sightline.normalize();
    if (rig.collarRestInverse) {
      // Follow forward targets exactly. Release the glance across the rear
      // seam and stop the chin at the collar on steep aerial passes.
      sightline.applyQuaternion(parentQ.copy(chestFrame).invert());
      const bearing = Math.atan2(sightline.x,sightline.z);
      const front = Math.PI/3, span = Math.PI-front;
      const rear = clamp01((Math.abs(bearing)-front)/span);
      // The cubic joins the forward glance with matching slope, and comes
      // to rest at zero yaw when the opponent crosses directly behind.
      const glance = rear ? Math.sign(bearing)*(front*(1-ease(rear))+span*rear*(1-rear)**2) : bearing;
      const yaw = glance*Math.min(1,Math.hypot(sightline.x,sightline.z)/.30);
      const pitch = Math.max(-.58,Math.min(.65,Math.asin(Math.max(-1,Math.min(1,sightline.y)))));
      sightline.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).applyQuaternion(chestFrame);
    }
    if (rig.headfront) rig.headfront.getWorldPosition(gaze).sub(tempV).normalize();
    else gaze.copy(rig.gazeAxis).applyQuaternion(rig.head.getWorldQuaternion(worldQ)).normalize();
    gazeRotation.setFromUnitVectors(gaze,sightline);
    applyGaze(bone,bone===rig.head ? 1 : .35);
  }
}
function trackLock(rig, a, weight, verticalLimit, headOnly=false) {
  const target = a.gazeTarget ?? a.opponent?.pos ?? a.aimPoint;
  if (!a.lock || !target || a.down || a.stun || a.dead || weight <= 0) return;
  if (rig.id==="yura") return spotYuraLock(rig, rig.head, target, weight);
  sightline.copy(target);
  sightline.y += 1; // The combat aim point is stored at the opponent's root.
  sightline.sub(rig.head.getWorldPosition(tempV));
  if (sightline.lengthSq() < 1e-8) return;
  if (rig.id==="dual_k") {
    // Turning the neck moves the head pivot. Recompute the ray from that new
    // origin before aligning the face, including on the far side of a pass.
    for (const bone of [rig.neck,rig.head]) {
      if (!bone || (headOnly && bone!==rig.head)) continue;
      gaze.copy(rig.gazeAxis).applyQuaternion(rig.head.getWorldQuaternion(worldQ)).normalize();
      sightline.copy(target);
      sightline.y+=1;
      sightline.sub(rig.head.getWorldPosition(tempV)).normalize();
      gazeRotation.setFromUnitVectors(gaze,sightline);
      applyGaze(bone,bone===rig.head ? 1 : .35);
    }
    return;
  }
  if (worldGazeRigs.has(rig.id)) {
    // Solve in world space: the local bearing becomes singular when the ribs
    // pitch through vertical in an airborne overhead strike.
    sightline.normalize();
    if (verticalLimit) {
      const y=Math.max(-verticalLimit,Math.min(verticalLimit,sightline.y));
      sightline.setY(0).setLength(Math.sqrt(1-y*y)).y=y;
    }
    gaze.copy(rig.gazeAxis).applyQuaternion(rig.head.getWorldQuaternion(worldQ)).normalize();
    gazeRotation.setFromUnitVectors(gaze,sightline);
    const angle=gaze.angleTo(sightline);
    const limit=rig.id==="rin" ? 1.68 : rig.id==="chloe" ? 1.60 : rig.neck ? 1.65 : 2.35;
    const amount=weight*Math.min(1,limit/Math.max(.001,angle));
    if (rig.neck) applyGaze(rig.neck,.35*amount);
    applyGaze(rig.head,rig.neck ? .65*amount : amount);
    if (rig.id==="caster_a" && amount>.999) {
      // The neck moved the eye origin. Resolve the small near-field parallax at the head.
      sightline.copy(target); sightline.y+=1;
      sightline.sub(rig.head.getWorldPosition(tempV)).normalize();
      gaze.copy(rig.gazeAxis).applyQuaternion(rig.head.getWorldQuaternion(worldQ)).normalize();
      gazeRotation.setFromUnitVectors(gaze,sightline);
      applyGaze(rig.head,1);
    }
    return;
  }
  rig.chest.getWorldQuaternion(chestFrame).multiply(rig.chestRestInverse).normalize();
  const inverse = parentQ.copy(chestFrame).invert();
  sightline.normalize().applyQuaternion(inverse);
  gaze.copy(rig.gazeAxis).applyQuaternion(rig.head.getWorldQuaternion(worldQ)).applyQuaternion(inverse).normalize();
  const bearing = Math.atan2(gaze.x,gaze.z), elevation = Math.asin(Math.max(-1,Math.min(1,gaze.y)));
  const turn = Math.atan2(sightline.x,sightline.z)-bearing;
  const yawLimit = (rig.id === "knight_x" ? 65 : 34)*Math.PI/180;
  const pitchLimit = (rig.id === "knight_x" ? 28 : 18)*Math.PI/180;
  const desiredYaw = Math.atan2(Math.sin(turn),Math.cos(turn));
  const desiredPitch = Math.asin(Math.max(-1,Math.min(1,sightline.y)))-elevation;
  const yaw = bearing + weight*yawLimit*Math.tanh(desiredYaw/yawLimit);
  const pitch = elevation + weight*pitchLimit*Math.tanh(desiredPitch/pitchLimit);
  sightline.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).applyQuaternion(chestFrame);
  if (verticalLimit) {
    const y = Math.max(-verticalLimit, Math.min(verticalLimit, sightline.y));
    sightline.setY(0).setLength(Math.sqrt(1-y*y)).y = y;
  }
  gaze.applyQuaternion(chestFrame);
  gazeRotation.setFromUnitVectors(gaze,sightline);
  if (rig.neck) applyGaze(rig.neck,.35);
  applyGaze(rig.head,rig.neck ? .65 : 1);
}

const evasiveStyles = new Set(["slip", "scatter", "retreat", "plant"]);
const swingStyles = new Set(["slash", "backhand", "staff", "whip", "sweep", "reverse", "throw", "cutshot", "flurry", "warp", "sweepbeam"]);
const reversedStyles = new Set(["reverse", "backhand", "jab"]);
function restoreBind(rotation, bone) {
  bone.quaternion.copy(rotation);
}
function solvePose(cur, a, beams) {
  const { rig, root, body } = cur,
    m = a.move,
    yaw = Math.atan2(a.face.x, a.face.z);
  rig.optionalBinds.forEach(restoreBind);
  rig.hips.quaternion.copy(rig.hipsBind);
  rig.chest.quaternion.copy(rig.chestBind);
  if (rig.waist) rig.waist.quaternion.copy(rig.waistBind);
  for (let i=0;i<2;i++) rig.limbs[i*4+1].tip.quaternion.copy(rig.wristBinds[i]);
  rig.head.quaternion.copy(rig.headBind);
  for (let i=0;i<rig.feet.length;i++) rig.feet[i].quaternion.copy(rig.localFootBind[i]);
  rig.motion.bones.forEach(restoreBind);
  const legLength = rig.legLengths[0][0] + rig.legLengths[0][1];
  const speed = Math.hypot(a.vel.x, a.vel.z);
  const cycleDistance = jogStride(a.def.move_speed_ground, speed, a.def.character_id);
  const lily = rig.id === "mecha_s_human";
  const volta = rig.id === "dual_k";
  const amiya = rig.id === "ak_amiya";
  const stancePortion = Math.min(.36, (lily ? .95 : 1.13) * legLength / cycleDistance);
  const selene = rig.id === "caster_a";
  const chloe = rig.id === "chloe", eleanor = rig.id === "eleanor", melody = rig.id === "melody";
  const ribTracksLock=selene || eleanor || chloe || melody || rig.id==="rin" || rig.id==="suzune" || rig.id==="yura";
  const spotLock=ribTracksLock || lily || rig.binders.length>0;
  const cycle = a.gaitCycle % 1;
  const runPhase = cycle * 2 * Math.PI;
  const stride = -Math.cos(runPhase + .42),
    moving = a.stun || a.down ? 0 : a.gaitSpeed;
  const finishingStep = lily && a.ground && a.mobility === "free" && !a.move && moving > .001 && speed < .01;
  const along = finishingStep
    ? 1 : (a.vel.x * a.face.x + a.vel.z * a.face.z) / Math.max(.01, speed);
  const across = (a.vel.x * a.face.z - a.vel.z * a.face.x) / Math.max(.01, speed);
  const step =
    a.mobility === "step"
      ? Math.min(1, (a.motionFrame + 1) / 3)
      : a.mobility === "stepBrake"
        ? Math.max(0, 1 - a.motionFrame / 9)
        : 0;
  const stepProgress = clamp01(a.motionFrame/10);
  const pushOff = a.mobility === "step" ? step*(1-ease(stepProgress/.53)) : 0;
  const gather = a.mobility === "step" ? Math.sin(Math.PI*stepProgress)**2 : 0;
  const jet = a.stun || a.down ? 0 : a.thrust;
  const leap = a.mobility === "inertiaJump"
    ? ease((a.motionFrame + 1) / 6) * (1 - ease((a.motionFrame - 16) / 22))
    : a.mobility === "ukemi" ? .8*Math.sin(Math.PI*clamp01(a.motionFrame/4)) : 0;
  const landAge = a.landingLength - a.land;
  const compressionTime = Math.min(4, a.landingLength * 0.36);
  const braceLoad = a.hot ? .38 : a.landingLength >= 30 ? .20 : 0;
  const load = Math.min(1.2, 0.26 + a.landingSpeed / 13) + braceLoad;
  const landing =
    a.land && !a.stun && !a.down
      ? load *
        ease((landAge + 0.65) / compressionTime) *
        (1 -
          0.54 *
            ease(
              (landAge - compressionTime) /
                Math.min(16, a.landingLength * 0.65),
            ) -
          0.4 * ease((landAge - compressionTime) / Math.max(1, a.landingLength - compressionTime))) *
        ease(a.land / 4)
      : 0;
  const age = Math.max(0, a.time - a.reactionAt),
    duration = a.reactionDuration;
  // Hitstop samples age zero. Keep the contact silhouette immediately readable,
  // then settle into a deeper, bent-knee brace until control returns.
  const heavy = a.hitKind === "heavy" || a.hitKind === "knockdown";
  const brace = a.stun ? ease(a.stun / Math.min(6, duration)) : 0;
  const snap = a.down ? 1 - ease(age / 13) : brace * Math.exp(-age / 5);
  const bound=a.stun && a.time<cur.paralyzedUntil ? brace*ease(age/6) : 0;
  // A quick cut takes the shoulder back. Keep the full-body brace for a
  // committed strike and let a knockdown own its complete fall trajectory.
  const cut = a.hitStroke === "light" && !a.down;
  const recoil = (cut ? .72 : 1) *
    ((heavy ? .78 : .69) * brace + (a.down ? 1.28 : heavy ? .79 : .65) * snap) *
    Math.min(1.3, a.hitWeight * (heavy ? 1.16 : 1));
  const hitPitch = recoil * a.hitFore,
    hitRoll = recoil * a.hitSide;
  const rise = getUpProgress(a.down);
  const stagger = knockdownTilt(a.down, rise),
    getUp = Math.sin(Math.PI * rise);
  const settled =
    a.down && a.ground && a.downLandedAt !== null
      ? ease((a.time - a.downLandedAt) / 7)
      : 0;
  const lying = ease((stagger - 0.3) / 0.7);
  const air =
    a.down || a.stun ? 0 : Math.max(a.flightBlend, !a.ground ? 0.15 : 0);
  const verticalSpeed = a.land
    ? -a.landingSpeed * Math.max(0, 1 - landAge / 5)
    : a.vel.y;
  const climb = Math.max(-1, Math.min(1, verticalSpeed / 8.5)),
    airSpeed = Math.min(1, speed / a.def.move_speed_air);
  const drift = Math.sin(a.time * 0.092);
  const breath = Math.sin(a.time * 0.052);
  const hitYaw = recoil * (a.hitSide * (heavy ? .61 : .50) + (a.hitSide >= 0 ? 1 : -1) * 0.1);
  const phase = m ? actionPhase(m, a.frame) : { weight: 0, strike: 0 },
    w = phase.weight,
    k = m?.melee_rehit_interval_ticks && a.frame>=m.startup_ticks ? 1 : phase.strike;
  // Absorb the load after contact, then extend the legs before control returns.
  // Timing comes from the action clock, so actual hitstop holds the contact frame.
  const recoveryAge = m ? a.frame - m.startup_ticks - m.active_ticks : 0;
  const recovery = m && recoveryAge > 0
    ? ease(recoveryAge / Math.min(5, m.recovery_ticks * .35)) *
      (1 - ease(recoveryAge / m.recovery_ticks)) : 0;
  const staggerLoad = a.stun
    ? ease(age / Math.min(6, duration * .32)) * brace *
      (1 - .62 * ease((age - 5) / Math.max(8, duration - 9))) : 0;
  const braking = a.mobility === "stepBrake"
    ? Math.sin(Math.PI * clamp01((a.motionFrame + .5) / 9)) : 0;
  const compression = a.ground && !a.down
    ? Math.max(staggerLoad, recovery * .82, braking * .64) : 0;
  const fly = air * (1-w);
  const style = m ? motionFor(rig.id, m) : null;
  const score = m && scoreFor(rig.id,m);
  const stroke = score ? sequenceAt(score,m,a.frame,phase,air,rig.id,a.travelSide,a) : null;
  const kicking = m?.variant === "meteorKick" || m?.lilyBeat==="heel" ? w : 0;
  const extension = kicking ? ease((a.frame-m.startup_ticks+3)/7) : 0;
  const plant = stroke ? w*(1-air) : 0;
  const character = carriage[rig.id];
  const running = moving*(1-w)*(1-air)*(1-step)*(1-clamp01(landing))*(1-clamp01(recoil));
  const quiet = (1-moving) * (1-air) * (1-w) * (1-stagger) *
    (1-clamp01(recoil)) * (1-step) * (1-clamp01(landing));
  const ready = lily ? quiet : 0;
  const evasive = evasiveStyles.has(style);
  const swing = swingStyles.has(style);
  const sign = reversedStyles.has(style) ? -1 : 1;
  const follow = m
    ? Math.sin(
        Math.PI *
          clamp01(
            (a.frame - m.startup_ticks) / Math.max(4, m.active_ticks + 6),
          ),
      )
    : 0;
  const arc = swing ? Math.sin(Math.PI * k) : 0;
  const twist = stroke?.chestYaw ?? 0;
  const lean =
    getUp * 0.56 +
    ready * -.050 +
    compression * .105 + pushOff*.12 +
    hitPitch * (lily && !a.ground && !a.down ? (heavy ? .43 : .28) : heavy ? (a.down ? .74 : .63) : .69) +
    fly * (lily ? .035 + .13 * along * airSpeed + .025 * climb : .20 * along * airSpeed - .075 * climb + .012 * drift) +
    (stroke?.pitch ?? 0) +
    (1 - w) *
      ((character.pitch + .145) * (lily ? running : moving) * along +
        0.18 * jet * along +
        0.21 * step * along +
        0.17 * leap +
        0.12 * landing);
  root.rotation.y = yaw;
  body.rotation.set(
    lean,
    running * stride * .035 +
      hitYaw + (stroke?.spinYaw ?? 0) + (stroke?.airTurn ?? 0) +
      fly * 0.14 * across,
    (stroke?.bank ?? 0) - hitRoll * (heavy && !a.down ? .65 : .72) -
      (1 - w) * a.bank * fly * 0.34 * character.bank -
      fly * across * 0.23 * airSpeed + pushOff*across*.14 -
      (1 - w) * across * (0.33 * step + 0.16 * jet + 0.06 * moving),
    "YXZ",
  );
  if (stagger) {
    fallAxis.set(a.hitFore, 0, -a.hitSide).normalize();
    const restAngle =
      1.52 + (Math.min(1.52, rig.sideRestAngle) - 1.52) * Math.abs(a.hitSide);
    body.quaternion.premultiply(
      twistQ.setFromAxisAngle(
        fallAxis,
        stagger * (restAngle - 0.22 * (1 - settled)),
      ),
    );
  }
  body.position.set(
    moving * stride * 0.017 * (1 - w) + hitRoll * 0.1 + (stroke?.shift ?? 0)*legLength,
    Math.sin(a.time * 0.045) * 0.008 * (1 - w) * (1 - running) -
      getUp * 0.1 - (stroke?.depth ?? 0)*legLength*(1-air) - compression*legLength*.095,
    0.1 * hitPitch + (stroke?.drive ?? 0)*legLength*(1-air) + (stroke?.entryReach ?? 0),
  );
  // Bank around the pelvis in flight. A pivot at the soles swings the whole
  // silhouette ahead of the actor, then jerks it backwards on thrust release.
  const pivotWeight = Math.max(air, plant, running, ready, (1-lying) * clamp01(recoil));
  if (pivotWeight > 0) {
    tempV.set(0, rig.hipHeight, 0).applyQuaternion(body.quaternion);
    body.position.addScaledVector(goal.set(0, rig.hipHeight, 0).sub(tempV), pivotWeight);
  }
  // Keep aim and leg directions in the tilted body frame, limbs use each rig's own lengths.
  const orientation = body.getWorldQuaternion(fighterQ);
  if (pushOff && (a.stepCarryX || a.stepCarryZ)) {
    const fore = a.stepCarryX*a.face.x + a.stepCarryZ*a.face.z;
    const side = a.stepCarryX*a.face.z - a.stepCarryZ*a.face.x;
    rotateInFrame(rig.chest,lateralAxis,.33*fore*pushOff,orientation);
    rotateInFrame(rig.chest,forwardAxis,-.33*side*pushOff,orientation);
  }
  const waistPitch = character.waist * running * along + .060 * ready;
  if (rig.waist && waistPitch) {
    // Hinge above the hip. The dress hangs from the pelvis while the rib
    // cage travels forward over the planted foot.
    rig.waist.parent.getWorldQuaternion(parentQ).invert();
    tempV.set(1,0,0).applyQuaternion(orientation).applyQuaternion(parentQ);
    rig.waist.quaternion.premultiply(twistQ.setFromAxisAngle(tempV, waistPitch));
  }
  if (stroke || running) {
    rig.hips.parent.getWorldQuaternion(parentQ).invert();
    tempV.copy(axisY).applyQuaternion(orientation).applyQuaternion(parentQ);
    rig.hips.quaternion.premultiply(twistQ.setFromAxisAngle(tempV,(stroke?.hipYaw ?? 0) + running*stride*.077));
  }
  cur.beamWeight=0;
  if (m?.is_beam && m.beam_count===1 && rig.id!=="polearm_z") {
    // Wind the emitting hand towards the first sweep bearing before ignition.
    // The other hand can keep the character's authored guard or casting pose.
    const ray=(cur.beamBearing ??= new Vector3());
    const age=a.frame-m.startup_ticks, progress=beamSweepProgress(age,m.active_ticks);
    if (beams.length) ray.copy(beams[0].dir);
    else {
      ray.copy(a.face);
      if (a.lock && a.hasAimPoint) {
        goal.copy(a.aimPoint).sub(a.pos);
        if (m.fullPitchAim) {
          ray.copy(goal).addScaledVector(a.face,-.62);
          ray.y-=.19;
        } else ray.y = Math.max(-.58,Math.min(.58,(goal.y-.19)/Math.max(.1,Math.hypot(goal.x,goal.z)-.62)));
      }
      ray.normalize().applyAxisAngle(axisY,(m.beam_sweep_from_deg+m.beam_sweep_deg*progress)*Math.PI/180);
    }
    cur.beamWeight=ease((a.frame/m.startup_ticks-.38)/.62) *
      (1-ease((age-m.active_ticks)/Math.min(12,m.recovery_ticks)));
  }
  const spine = rig.spine;
  if (spine) {
    spine.bone.parent.getWorldQuaternion(parentQ);
    const axis = tempV
      .copy(axisY)
      .applyQuaternion(orientation)
      .applyQuaternion(parentQ.invert());
    spine.bone.quaternion
      .copy(
        twistQ.setFromAxisAngle(
          axis,
          twist - ready * (0.105 + breath * .012) +
            running * stride * -.17 +
            hitYaw * 0.66 +
            fly * across * airSpeed * 0.16,
        ),
      )
      .multiply(spine.bind);
  }
  if (stroke || (!rig.waist && waistPitch)) {
    const lumbar = rig.waist ?? spine.bone;
    if ((rig.id==="polearm_z" || rig.id==="knight_x") && stroke?.clavicle)
      rotateInFrame(lumbar,axisY,stroke.hipYaw*.28,orientation);
    const sharedPitch = rig.waist ? 0 : waistPitch;
    const bow = (stroke?.ribPitch ?? 0)*.65 + (stroke?.wind ?? 0)*w*.13;
    const bank = (stroke?.ribBank ?? 0)*.56;
    rotateInFrame(lumbar,lateralAxis,.64*sharedPitch-bow,orientation);
    rotateInFrame(rig.chest,lateralAxis,.36*sharedPitch+bow,orientation);
    rotateInFrame(lumbar,forwardAxis,-bank,orientation);
    rotateInFrame(rig.chest,forwardAxis,bank,orientation);
  }
  if (lily && running) {
    // Tip the ribs over the planted leg while the ankles stay in the floor frame.
    rig.chest.parent.getWorldQuaternion(parentQ).invert();
    tempV.set(1,0,0).applyQuaternion(orientation).applyQuaternion(parentQ);
    rig.chest.quaternion.premultiply(twistQ.setFromAxisAngle(tempV, .060 * running * along));
  }
  if (stroke) {
    // Across-body cuts drop the driving shoulder after the hip has turned.
    // Bow the rib cage separately, leaving the stance and targeting frame intact.
    rig.chest.parent.getWorldQuaternion(parentQ).invert();
    tempV.set(1,0,0).applyQuaternion(orientation).applyQuaternion(parentQ);
    rig.chest.quaternion.premultiply(twistQ.setFromAxisAngle(tempV,stroke.ribPitch));
    tempV.set(0,0,1).applyQuaternion(orientation).applyQuaternion(parentQ);
    rig.chest.quaternion.premultiply(twistQ.setFromAxisAngle(tempV,stroke.ribBank));
  }
  const lock = a.gazeTarget ?? a.opponent?.pos ?? a.aimPoint;
  const yuraVaultWindup = rig.id === "yura" && m?.travel?.roll && a.frame <= m.startup_ticks;
  if (a.lock && lock && !a.stun && !a.down && !a.dead && (!m?.travel?.roll || yuraVaultWindup)) {
    if (rig.id === "yura") {
      spotYuraLock(rig, rig.chest, lock);
    } else if (rig.id==="pyro_f") {
      // Share the turn above the planted hips. Near a rear crossing reduce it
      // on both sides, so the shoulders do not snap through the opposite side.
      sightline.copy(lock).sub(a.pos).applyAxisAngle(axisY,-yaw);
      const distance = Math.hypot(sightline.x,sightline.z);
      const glance = sightline.x/Math.max(.15,distance);
      rotateInFrame(rig.waist,axisY,.15*glance,orientation);
      rotateInFrame(rig.chest,axisY,.22*glance,orientation);
    } else if (spotLock || rig.id==="dual_k" || (stroke && (rig.id==="polearm_z" || rig.id==="knight_x"))) {
      const turn = Math.atan2(lock.x-a.pos.x,lock.z-a.pos.z)-yaw;
      const bearing = Math.atan2(Math.sin(turn),Math.cos(turn));
      rotateInFrame(rig.chest,axisY,Math.max(-.73,Math.min(.73,bearing*.43)),orientation);
      if (ribTracksLock || rig.id==="dual_k" || ((rig.id==="polearm_z" || rig.id==="knight_x") && stroke) || (lily && stroke)) {
        gaze.copy(rig.gazeAxis).applyQuaternion(rig.head.getWorldQuaternion(worldQ)).normalize();
        sightline.copy(lock);
        sightline.y+=1;
        sightline.sub(rig.head.getWorldPosition(tempV)).normalize();
        const error=gaze.angleTo(sightline);
        if (error>1.02) {
          gazeRotation.setFromUnitVectors(gaze,sightline);
          applyGaze(rig.chest,Math.min(selene ? 1.62 : (rig.id==="rin" || rig.id==="suzune") ? 1.26 : (eleanor || chloe || melody) ? .86 : .57,error-1.02)/error);
        }
      }
    }
  }
  if (plant) loadStance(cur,stroke,legLength,plant);
  const unit = (rig.legLengths[0][0] + rig.legLengths[0][1]) / 0.85;
  let support = 0;
  if (lying) {
    restInverse.copy(orientation).invert();
    support = Math.min(
      rig.hips.getWorldPosition(tempV).y - 0.12 * unit,
      rig.chest.getWorldPosition(tempV).y - 0.13 * unit,
    );
    for (const arm of [0, 4]) {
      support = Math.min(
        support,
        rig.limbs[arm].bone.getWorldPosition(tempV).y - 0.064 * unit,
        rig.limbs[arm + 2].bone.getWorldPosition(tempV).y - 0.068 * unit,
      );
    }
  }
  if (rig.clavicles[0] || rig.clavicles[1])
    rig.chest.getWorldQuaternion(chestFrame).multiply(rig.chestRestInverse).normalize();
  let soleClearance = Infinity;
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1,
      arm = i * 4;
    const base = stance[rig.id][i];
    const offhandRelease = i && m?.variant==="twinKunai"
      ? actionPhase(m,a.frame-m.burst_interval_ticks).strike : null;
    for (let part = 0; part < 2; part++) {
      // Two-frame shots release from guard. Follow-through extends the arm
      // after release while the projectile still leaves on the authored tick.
      const quick = m?.startup_ticks <= 4;
      const gestureWeight = quick ? w * (.54 + .46 * ease((a.frame-m.startup_ticks)/5)) : w;
      const vec = stroke
        ? strokeArm(base,(stroke.handKeys || score.hands)[i],part,side,offhandRelease ?? (part ? stroke.wrist : stroke.elbow),
          stroke.exit,gestureWeight,quick)
        : other.fromArray(base[part]).multiply(tempV.set(side, 1, 1));
      if (stroke) {
        // Absolute-direction IK needs the shoulder turn explicitly in its wrist path.
        vec.applyAxisAngle(axisY,stroke.hipYaw*.60+stroke.chestYaw*.62);
        if (i === 0 && part) vec.z -= stroke.beat*w*.075;
        vec.x += side*stroke.airBank*(part ? .12 : .21);
        const reach=stroke.bladeContact?.[i] ?? (i ? stroke.leftContact : stroke.rightContact);
        if(reach) {
          root.localToWorld(rushGripTarget.set(side*.08,1.02,1.25));
          rushGripTarget.sub(rig.limbs[arm+part].bone.getWorldPosition(tempV))
            .normalize().applyQuaternion(parentQ.copy(orientation).invert());
          vec.normalize().lerp(rushGripTarget,reach*(part ? .64 : .34));
        }
      }
      if (part === 1) vec.z += ready * breath * .027;
      if (swing && !quick) {
        vec.x += side * w * (arc * (part ? 0.41 : 0.24) - follow * 0.11);
        vec.y +=
          w * (arc * (part ? 0.18 : 0.09) - follow * (part ? 0.19 : 0.08));
      }
      // Swing from a low elbow opposite the reaching foot. The weapon hand
      // travels less so a staff or blade follows the body through a running step.
      const carrying = i === 0 && rig.id !== "rin" && rig.id !== "dual_k" && rig.id !== "mecha_s_mecha";
      const pump = stride * side * (carrying ? .60 : 1);
      goal.set(
        side * (part ? -.10 : .13) + pump * across * .14,
        part ? .18 + pump * along * .56 : -1,
        (part ? .91 : .035) + pump * along * (part ? -.10 : .55),
      );
      const carry = i ? character.free : character.carry;
      if (part === 1) goal.lerp(tempV.set(side * base[1][0], base[1][1], base[1][2]), carry * .70);
      if (lily) {
        // Reference the swing to the ground, so leaning the chest doesn't
        // carry both hands forward. The whip hand passes low at the hip.
        const swing = stride * side * along;
        const angle = part
          ? (i ? 1.14 : .88) + swing * (i ? .68 : .50)
          : (i ? -.095 : -.23) + swing * (i ? .63 : .47);
        goal.set(side * (part ? -.055 : .13), -Math.cos(angle), Math.sin(angle))
          .applyQuaternion(plantSpace.copy(orientation).invert().multiply(root.quaternion));
      }
      if (volta) {
        // The sheathed blades leave both hands free. Swing from the shoulder
        // opposite the advancing foot, keeping the elbows soft on the backswing.
        const swing = stride * side * along;
        const upper = -.10 + .34 * swing;
        const angle = part ? upper + .77 + .13 * swing : upper;
        goal.set(side * (part ? .035 : .16), -Math.cos(angle), Math.sin(angle))
          .applyQuaternion(plantSpace.copy(orientation).invert().multiply(root.quaternion));
      }
      if (amiya) {
        // Both hands are free. Swing from the shoulders, with a soft elbow
        // and room between the forearm and the edge of the coat.
        const swing = stride * side * along;
        const upper = -.085 + .40*swing;
        const angle = part ? upper + .76 + .11*swing : upper;
        goal.set(side*(part ? -.055 : .16),-Math.cos(angle),Math.sin(angle))
          .applyQuaternion(plantSpace.copy(orientation).invert().multiply(root.quaternion));
      }
      vec.lerp(goal, running);
      // The elbows trail the chest during thrust. The forearms stay flexed;
      // a little asymmetry keeps the two hands readable from the side.
      goal.set(
        side * (part ? 0.15 : 0.29) - across * airSpeed * 0.16,
        part ? -0.70 : -0.94,
        (part ? 0.42 : -0.23) + side * 0.13 -
          along * airSpeed * (part ? 0.43 : 0.34) - climb * 0.11,
      );
      if (part === 1) goal.lerp(tempV.set(side*base[part][0],base[part][1],base[part][2]), carry*.72);
      if (lily) {
        // Carry the whip low at the right hip. The free elbow balances the
        // leading knee, with the palm ahead of the bodice through ascent.
        if (i) goal.set(part ? -.22 : .26, part ? -.33 : -.91, part ? .91 : .24);
        else goal.set(part ? -.04 : -.22, part ? -.68 : -.90, part ? .61 : -.19);
        goal.x -= across * airSpeed * .16;
      }
      vec.lerp(goal, fly);
      if (a.mobility === "shield") {
        // Brace the elbows, then bring both forearms across the chest.
        vec.set(side * (part ? -.68 : .41), part ? .56 : -.74, part ? .61 : .64);
      }
      vec.x += (1 - w) * side * (step * 0.3 + leap * 0.10) + stagger * side * 0.58;
      vec.y += (1 - w) * (step * 0.12 + landing * 0.14) + getUp * (i ? 0.35 : -0.16);
      vec.z += (1 - w) * landing * 0.28 + getUp * 0.5;
      if (recoil) {
        const near = side * a.hitSide < -0.1 ? 1 : 0.83;
        vec.lerp(
          goal.set(
            side * (part ? (heavy ? 1.08 : .24) + snap * .74 : (heavy ? 1.54 : 1.15) + snap * .71) -
              a.hitSide * 0.42,
            part ? (heavy ? .47 : .67)+bound*.87 : -.38 + snap * (heavy ? .91 : .64) + bound*.47,
            (part ? .73 : .32) - a.hitFore*(heavy ? .20 : .34+snap*.32),
          ),
          Math.min(1, recoil * near),
        );
      }
      const barrel = beams[i] || beams[0];
      const ray=cur.beamWeight && i===(rig.id==="eleanor"?1:0) ? cur.beamBearing :
        m?.beam_count>1 && m.variant!=="fullSpectrum" ? barrel?.dir : null;
      if (ray) {
        const tracking = goal
          .copy(ray)
          .applyQuaternion(parentQ.copy(orientation).invert());
        vec.lerp(tracking,(part === 1 ? 0.98 : 0.7)*(cur.beamWeight || 1));
      }
      // Open the eclipse from the star globe. Keep her book tucked in the
      // left arm for the portrait, then raise it as the field releases.
      if (eleanor && i===1 && m?.ultimateName && a.frame<m.startup_ticks) {
        const hold=1-ease((a.frame-9)/Math.max(1,m.startup_ticks-9));
        vec.lerp(goal.fromArray(base[part]),hold);
      }
      layLimb(
        vec,
        rig.limbs[arm + part],
        side * (part ? 0.14 : 0.71),
        part ? -0.46 : -0.83,
        part ? 0.78 : 0.32,
        support + unit * (part ? 0.064 : 0.096),
        lying,
        orientation,
      );
      if (!part && rig.clavicles[i]) {
        const clavicle = rig.clavicles[i];
        armInChest.copy(vec).normalize().applyQuaternion(orientation)
          .applyQuaternion(parentQ.copy(chestFrame).invert());
        const reach = armInChest.z - .35 * side * armInChest.x;
        const shrug = .105*(1+armInChest.y) + .014*breath*quiet + .023*running*stride*side;
        const chamber = stroke ? w*(.045*k-.065*stroke.wind-.035*stroke.exit) + stroke.clavicle : 0;
        rotateInFrame(clavicle,axisY,-side*(.17*reach+chamber),chestFrame);
        rotateInFrame(clavicle,forwardAxis,side*shrug,chestFrame);
      }
      point(rig.limbs[arm + part], vec.x, vec.y, vec.z, orientation);
    }
    if (lily && i && (ready || running)) {
      const fore = rig.limbs[arm+1];
      fore.tip.quaternion.premultiply(twistQ.setFromAxisAngle(fore.axis, -.38*ready - .95*running));
    }
    if (volta && running) {
      const fore = rig.limbs[arm+1];
      fore.tip.quaternion.premultiply(twistQ.setFromAxisAngle(fore.axis, -side * .58 * running));
    }
    if (stroke && !beams.length) {
      const fore = rig.limbs[arm+1];
      const turn = (stroke.wind*.29 - .32*k + .37*stroke.exit)*score.side;
      fore.tip.quaternion.premultiply(twistQ.setFromAxisAngle(fore.axis, turn*w*(i===0 ? 1 : -.72)));
    }
    const footCycle = (cycle + (i ? 0 : .5)) % 1;
    const lead = side * Math.max(-1, Math.min(1, across + along));
    const advance = w * side * sign * (evasive ? -0.35 : 0.3);
    // Load the outside leg to push off, then fold the other knee underneath
    // the hips. On diagonals the lead follows the actual step bearing.
    const leadStep = lead*.5+.5;
    const tuck = 0.68 * landing + .44 * compression + 0.26 * getUp + (i ? 0.34 : 0.09) * leap
      + pushOff*(.12+.24*(1-leadStep)) + gather*(.10+.24*leadStep);
    if (plant) attackFoot(cur,i,stroke,legLength,orientation);
    if (running) {
      const clearance = runLeg(rig, i, footCycle, along, across, cycleDistance, stancePortion);
      soleClearance = Math.min(soleClearance, clearance);
      // Foot contacts belong to the floor plane even while the upper body leans.
      plantSpace.copy(orientation).invert().multiply(root.quaternion);
      kneeRay.applyQuaternion(plantSpace);
      footRay.applyQuaternion(plantSpace);
    }
    const lifted = stroke ? (side === stroke.lead ? 1-stroke.exchange : stroke.exchange) : 0;
    const raisedKnee = stroke ? (.20+.80*lifted)*stroke.airKnee : 0;
    const trailLeg = stroke ? (1-lifted)*stroke.airTrail : 0;
    const gait = running * (1 - stagger);
    // Front flight streams both legs backwards. Back flight raises the leading
    // knee. Lateral flight banks and staggers the uphill/downhill legs.
    const flightKnee =
      fly *
      (0.19 +
        0.24 * climb +
        side * (0.27 + 0.035 * drift) -
        0.26 * along * airSpeed +
        0.16 * side * across);
    other.set(
      side * (0.14 + quiet * (character.width-.14) + w * 0.12) +
        step * across * lead * 0.48 +
        fly * (side * 0.13 - across * 0.37) +
        hitRoll * 0.25,
      -1,
      0.12 +
        advance + quiet * side * character.lead +
        tuck +
        step * along * lead * 0.4 -
        jet * 0.26 * along +
        flightKnee + raisedKnee - trailLeg*.82 +
        recoil * (i ? 0.72 : 0.32) * (a.ground ? 1 : 1.38) +
        stagger * (i ? 0.51 : 0.18),
    );
    if (lily && fly) other.lerp(goal.set(
      side * .105 - across * .18, -1, i ? .44 + .31*climb + .13*jet : -.11 - .14*jet), fly);
    other.normalize().lerp(kneeRay, gait);
    if (plant) other.lerp(plantThigh,plant);
    if (kicking) {
      // Lead with the right knee; swing the folded left leg behind the pelvis.
      goal.set(i ? .12 : -.09, i ? -.64 : -.34+.23*extension, i ? -.50 : .95);
      other.lerp(goal.normalize(),kicking);
    }
    layLimb(
      other,
      rig.limbs[arm + 2],
      side * 0.23,
      -1,
      i ? 0.55 : 0.14,
      support + unit * (i ? 0.14 : 0.083),
      lying,
      orientation,
    );
    point(rig.limbs[arm + 2], other.x, other.y, other.z, orientation);
    other.set(
      side * 0.04 -
        step * across * lead * 0.26 +
        fly * (-across * 0.37 - side * 0.1),
      -1,
      -0.1 + quiet * side * character.lead * .71 -
        tuck -
        w * 0.18 - raisedKnee*.98 - trailLeg*.47 -
        jet * 0.32 -
        fly * (0.34 + 0.19 * climb - 0.15 * side + along * airSpeed * 0.20) -
        recoil * (i ? 0.91 : 0.51) -
        stagger * (i ? 0.68 : 0.35),
    );
    if (lily && fly) other.lerp(goal.set(
      side * .07 - across * .12, -1, i ? -.50 - .32*climb : -.25 - .32*jet), fly);
    other.normalize().lerp(footRay, gait);
    if (plant) other.lerp(plantShin,plant);
    if (kicking) {
      goal.set(i ? .13 : -.04, i ? .18 : -.90+.73*extension, i ? -.96 : -.58+1.58*extension);
      other.lerp(goal.normalize(),kicking);
    }
    layLimb(
      other,
      rig.limbs[arm + 3],
      side * 0.11,
      -1,
      i ? -0.47 : -0.14,
      support + unit * 0.078,
      lying,
      orientation,
    );
    point(rig.limbs[arm + 3], other.x, other.y, other.z, orientation);
  }
  const clips = rig.motion.samples;
  if (clips.idle && !lily)
    blendClip(
      clips.idle,
      (a.time / 60) % clips.idle.duration,
      0.17 *
        (1 - moving) *
        (1 - air) *
        (1 - w) *
        (1 - stagger) *
        (1 - clamp01(recoil)),
    );
  if (clips.run && !lily && !volta)
    blendClip(
      clips.run,
      ((runPhase / (2 * Math.PI)) % 1) * clips.run.duration,
      moving * (1 - w) * (1 - air) * (0.04 + 0.05 * Math.max(0, along)),
    );
  // Lily's imported jump stacks backward rotations across the spine and neck.
  // Her procedural airborne pose already carries the whip, pelvis and gaze.
  if (clips.jump && !lily)
    blendClip(
      clips.jump,
      clips.jump.duration * clamp01(0.5 - climb * 0.38 + drift * 0.045),
      fly * 0.19,
    );
  if (clips.hit_reaction && recoil)
    blendClip(
      clips.hit_reaction,
      clips.hit_reaction.duration * clamp01(0.14 + (0.83 * age) / duration),
      Math.min(.60, (lily ? .13 : heavy ? .28 : .39) * recoil),
    );
  // A confirmed blow recoils the rib cage and head relative to the pelvis.
  // Leave the airborne gunner's stabilised silhouette and the settled fall intact.
  if (recoil && !(lily && !a.ground) && lying<1) {
    const jolt=Math.min(1.5,recoil)*(1-lying);
    rotateInFrame(rig.chest,lateralAxis,a.hitFore*jolt*(heavy ? .18 : .12),orientation);
    rotateInFrame(rig.head,axisY,a.hitSide*jolt*(heavy ? .18 : .15),orientation);
    if (cur.contactTravel) {
      const load=cur.contactTravel*(1-lying);
      rotateInFrame(rig.chest,lateralAxis,a.hitFore*load,orientation);
      rotateInFrame(rig.chest,forwardAxis,-a.hitSide*load,orientation);
    }
    if (a.hitStroke === "slam") rotateInFrame(rig.chest,lateralAxis,.27*snap*jolt,orientation);
    if (a.hitStroke === "thrust") rotateInFrame(rig.chest,forwardAxis,-a.hitSide*.23*snap*jolt,orientation);
  }
  // Counter-rotate the head to stabilise the gaze while the shoulders bank.
  rig.head.parent.getWorldQuaternion(parentQ).invert();
  tempV.set(0, 0, 1).applyQuaternion(orientation).applyQuaternion(parentQ);
  rig.head.quaternion.premultiply(
    twistQ.setFromAxisAngle(
      tempV,
      (across * 0.22 + a.bank * 0.24) * fly +
        hitRoll * 0.16 +
        moving * stride * 0.042,
    ),
  );
  if (stroke) {
    tempV.copy(axisY).applyQuaternion(orientation).applyQuaternion(parentQ);
    rig.head.quaternion.premultiply(twistQ.setFromAxisAngle(tempV,-.63*(stroke.hipYaw+stroke.chestYaw+stroke.airTurn)));
  }
  if (ready) {
    tempV.set(0, 1, 0).applyQuaternion(orientation).applyQuaternion(parentQ);
    rig.head.quaternion.premultiply(twistQ.setFromAxisAngle(tempV, ready * .088));
  }
  if (fly || running || ready) {
    tempV.set(1, 0, 0).applyQuaternion(orientation).applyQuaternion(parentQ);
    rig.head.quaternion.premultiply(twistQ.setFromAxisAngle(tempV, -(.52*fly + (lily ? .82 : .55)*running + ready)*lean - .88*waistPitch));
  }
  // Keep the planted sole level, lift the toes before heel strike and point them during flight.
  for (let i=0;i<rig.feet.length;i++) {
    const foot=rig.feet[i];
    const footCycle = (cycle + (i ? .5 : 0)) % 1;
    const amount =
        Math.max(compression, plant, ready, amiya ? quiet : 0, (1 - w) * Math.max(moving, air) * (1 - clamp01(recoil)) * (1 - stagger));
    if (rig.toes[i]) {
      const push = ease((footCycle/stancePortion-.5)/.5) *
        (1-ease((footCycle-stancePortion)/.20));
      rotateInFrame(rig.toes[i],lateralAxis,-.43*push*running-.12*landing+.23*fly+.32*kicking*extension,root.quaternion);
    }
    if (!amount) continue;
    root.getWorldQuaternion(worldQ);
    if(stroke?.spinYaw) worldQ.multiply(twistQ.setFromAxisAngle(axisY,stroke.spinYaw));
    tempV.set(1, 0, 0).applyQuaternion(worldQ);
    // Heel first, then a flat sole through support; point the toes at push-off.
    const pitch = footCycle < stancePortion
      ? -.04 * (1 - ease(footCycle/.08)) + .67 * ease((footCycle/stancePortion-.51)/.49)
      : .67 - .71 * ease((footCycle-stancePortion)/(1-stancePortion));
    const roll = running * along * pitch * (amiya ? .70 : 1) + fly * (0.32 + 0.11 * climb);
    worldQ
      .premultiply(twistQ.setFromAxisAngle(tempV, roll))
      .multiply(rig.footBind[i]);
    if (ready) {
      root.getWorldQuaternion(parentQ);
      tempV.set(0,1,0).applyQuaternion(parentQ);
      worldQ.premultiply(twistQ.setFromAxisAngle(tempV, (i ? -.10 : .07) * ready));
    }
    foot.parent.getWorldQuaternion(parentQ).invert();
    foot.quaternion.slerp(worldQ.premultiply(parentQ), amount * 0.92);
  }
  if (rig.id === "mecha_s_mecha") {
    const wings = m?.variant === "wingWeave" || m?.variant==="wingPulseBackflip" ? w : 0;
    const fan = m?.move_id==="charge_shot" ? (m.variant==="microMissileArc" ? .88 : .54)*w
      : m?.is_beam ? .45*w : m?.variant==="roseForm" ? .68*w : 0;
    const flare = fan + (a.awake ? .16+.06*Math.sin(a.time*.11) : 0);
    for (let i=0;i<rig.binders.length;i++) {
      const binder=rig.binders[i];
      const side = i ? 1 : -1;
      binder.rotation.set(
        0.04 - flare*.46 + kicking*.67 + (stroke?.airKnee ?? 0)*.18 + fly * 0.32 + drift * fly * 0.03 + hitPitch * 0.23,
        -side * (0.07 + flare*.33 + fly * 0.20) + (m?.lilyBeat==="edge" && !i ? 1.55*w*(1-2*k) : 0),
        side *
          (0.10 + flare + wings*.85 - kicking*.31 + (stroke?.airBank ?? 0)*.58 + fly * 0.80 + step * 0.15 + breath * 0.009 + snap * 0.19) -
          fly * a.bank * 0.12 +
          hitRoll * 0.25,
      );
    }
  }
  if (a.down || a.ground || (!a.stun && air < 0.999)) {
    // Reference the supporting sole through toe-off. During suspension both
    // ankles have positive clearance, so the pelvis can pass over the foot.
    const foot = Math.min(rig.feet[0].getWorldPosition(tempV).y, rig.feet[1].getWorldPosition(tempV).y)
      - (running ? running * soleClearance : 0);
    if (lying) {
      root.worldToLocal(rig.hips.getWorldPosition(tempV));
      body.position.x -= tempV.x * lying * 0.76;
      body.position.z -= tempV.z * lying * 0.76;
    }
    // pos.y already contains the ballistic height or the platform elevation.
    // Use the same reference during descent and touchdown to avoid a height pop.
    const adjust = a.pos.y - ((foot - rig.soles) * (1 - lying) + support * lying);
    // Release the planted leg over takeoff and lower tucked feet on touchdown.
    // A grounded foot already pressing into the surface takes weight immediately.
    body.position.y += adjust * (a.down || (a.ground && adjust > 0) ? 1 : 1 - air);
  }
  if (m?.travel?.roll && rig.id==="pyro_f") {
    // Spot the landing in the upright takeoff pose. The rigid pelvis rotation
    // below carries the head through inversion along with the shoulders.
    const target=a.gazeTarget ?? a.opponent?.pos ?? a.aimPoint;
    if (a.lock && target && !a.down && !a.stun && !a.dead) sightLock(rig,target);
  }
  if (m?.travel?.roll && a.frame > m.startup_ticks) {
    const age=a.frame-m.startup_ticks;
    const progress = m.variant==="frostFanVault" ? clamp01((age-5)/14)
      : rig.id==="pyro_f" ? clamp01((age-1)/10) : clamp01(age/(m.active_ticks+3));
    if (progress < 1) {
      const lateral = a.launchDir.x*a.face.z-a.launchDir.z*a.face.x;
      const forward = a.launchDir.dot(a.face);
      const hip = root.worldToLocal(rig.hips.getWorldPosition(other));
      // Rotate around the pelvis and the axis normal to travel. Either
      // horizontal input gives a shoulder roll toward the pressed side.
      if (m.variant==="wingCrossBlitz") vecRoll.set(0,0,1);
      else vecRoll.set(m.staffBeat==="vault" ? -1 : forward,0,-lateral).normalize();
      const angle=m.variant==="wingCrossBlitz" ? wingCrossRoll(m,a.frame) : 2*Math.PI*ease(progress);
      body.quaternion.premultiply(twistQ.setFromAxisAngle(vecRoll,angle));
      body.position.add(hip.sub(root.worldToLocal(rig.hips.getWorldPosition(tempV))));
      body.position.y += legLength*(m.staffBeat==="vault" ? .91 : .26)*Math.sin(Math.PI*progress)**2;
      // Spot the lock through the first and last few degrees of the roll.
      // Release the neck into the inversion instead of twisting it backwards.
      if(rig.id==="pyro_f" && a.lock && !a.down && !a.stun) {
        const edge=Math.min(angle,2*Math.PI-angle);
        const target=a.gazeTarget ?? a.opponent?.pos;
        if(target && edge<.45) trackLock(rig,a,1-ease((edge-.17)/.28),0,true);
      }
    }
  }
  if (m?.staffBeat==="meteor" || m?.swordStroke==="guillotine") {
    // Tuck on the way up and land at the authored contact tick.
    const leap=clamp01((a.frame-m.startup_ticks*.30)/(m.startup_ticks*.70+m.impactTick));
    body.position.y+=.86*Math.sin(Math.PI*leap)**2;
  }
  if (m?.staffBeat==="vault" && a.staffPlant) {
    const weight=vaultGripWeight(a);
    if (weight>0) {
      root.worldToLocal(goal.copy(a.staffPlant));
      root.worldToLocal(rig.limbs[1].tip.getWorldPosition(tempV));
      tempV.sub(goal).setLength(1.49).add(goal);
      gripArm(cur,0,tempV,weight,root.getWorldQuaternion(fighterQ),point);
    }
  }
  const spin = Math.abs(stroke?.spinYaw ?? 0);
  if (rig.id === "dual_k") {
    if (!m?.travel?.roll) trackLock(rig,a,1,0);
    if (m?.variant==="nightfallCut" && stroke && !a.down && !a.stun) {
      // Anchor the hilt to his brow on ascent, then drop it ahead of the
      // shoulder. The fast approach otherwise carries the elbow behind him.
      const drop=stroke.wrist;
      root.worldToLocal(rig.head.getWorldPosition(goal));
      goal.x+=.18-.10*drop;
      goal.y+=.28-.60*drop;
      goal.z+=.04+.46*drop;
      gripArm(cur,4,goal,w,root.getWorldQuaternion(fighterQ),point);
    }
  } else if (rig.id === "yura") {
    // Spot the target until takeoff, then carry the head with the vault.
    const weight = m?.travel?.roll ? Math.max(1-w, 1-ease((a.frame-m.startup_ticks)/4)) : 1;
    trackLock(rig,a,weight,0);
  } else if (rig.id !== "polearm_z" && rig.id !== "knight_x" && rig.id !== "pyro_f") trackLock(rig,a,(spotLock ? 1 : 1-ease(spin/1.6))*(m?.travel?.roll && !melody ? 1-w : 1),
    lily && speed<.5 ? (fly>.9 ? .225 : ready>.9 ? .085 : 0) : 0);
  if (a.move && (rig.id==="mecha_s_human" || rig.id==="mecha_s_mecha") && a.lock && !a.stun && !a.down && !a.dead) {
    const lock=a.gazeTarget ?? a.opponent?.pos ?? a.aimPoint;
    if (lock) sightLock(rig,lock);
  }
  return stagger;
}

// The saya follows Rin's left hip. Only a sword action brings
// the hands to these hip-relative points.
const sayaGrip = new Vector3(), sayaRotation = new Quaternion();
function braceLilyGun(cur,a) {
  const m=a.move, heavy=m?.projectile_visual_style==="rose_rocket";
  if ((!heavy && m?.variant!=="roseSnipe") || a.stun || a.down || a.dead) return;
  const weight=actionPhase(m,a.frame).weight;
  cur.root.getWorldQuaternion(sayaRotation);
  cur.root.worldToLocal(cur.rig.chest.getWorldPosition(sayaGrip));
  const y=sayaGrip.y;
  gripArm(cur,0,sayaGrip.set(heavy?-.34:-.22,y+.055,heavy?.28:.21),weight,sayaRotation,point);
  gripArm(cur,4,sayaGrip.set(heavy?.30:-.13,y+(heavy?.01:.04),heavy?.35:.53),weight,sayaRotation,point);
}
function poseSaya(cur, a) {
  if (a.down || a.stun || a.dead) return;
  const grip = gripAmount(a);
  if (!grip) return;
  const ready = grip * (1 - drawAmount(a));
  cur.root.getWorldQuaternion(sayaRotation);
  if (thunderDraw(a.move)) {
    const sweep=thunderSweep(a.move,a.frame);
    const drawn=drawAmount(a);
    cur.root.worldToLocal(cur.rig.limbs[0].bone.getWorldPosition(sayaGrip));
    sayaGrip.x+=-.30+.71*sweep;
    sayaGrip.y+=.39-.55*sweep;
    sayaGrip.z+=.14+.17*sweep;
    gripArm(cur,0,sayaGrip,drawn,sayaRotation,point);
    // The free hand pulls the scabbard back as the sword hand rises past the temple.
    cur.root.worldToLocal(cur.rig.hips.localToWorld(sayaGrip.fromArray(rinSayaMouth)));
    gripArm(cur,4,sayaGrip,drawn*(1-sweep),sayaRotation,point);
  } else if (a.move.projectile_visual_style==="thunder_wave") {
    const sweep=thunderSweep(a.move,a.frame);
    cur.root.worldToLocal(cur.rig.hips.getWorldPosition(sayaGrip));
    sayaGrip.x+=-.44+.83*sweep;
    sayaGrip.y+=.10+.10*sweep;
    sayaGrip.z+=.24+.14*sweep;
    gripArm(cur,0,sayaGrip,drawAmount(a),sayaRotation,point);
  } else if (a.move.variant==="flameRush") {
    const through=fireCutFollow(fireCutAge(a));
    if (through) {
      cur.root.worldToLocal(cur.rig.limbs[0].bone.getWorldPosition(sayaGrip));
      sayaGrip.x+=.46;
      sayaGrip.y-=.20;sayaGrip.z+=.29;
      gripArm(cur,0,sayaGrip,through,sayaRotation,point);
    }
  }
  if (a.move.butterflyThrust) {
    const m=a.move, age=a.frame-m.startup_ticks;
    const extend=ease((age+3)/4)*(1-ease((age-m.active_ticks+2)/6));
    if (extend>0) {
      cur.root.worldToLocal(cur.rig.limbs[0].bone.getWorldPosition(sayaGrip));
      sayaGrip.z+=cur.rig.limbs[0].length+cur.rig.limbs[1].length-.02;
      gripArm(cur,0,sayaGrip,extend,sayaRotation,point);
    }
  }
  const flick=chiburiAmount(a);
  if (flick>0) {
    cur.root.worldToLocal(cur.rig.hips.localToWorld(sayaGrip.set(-.43,.16,.29)));
    gripArm(cur,0,sayaGrip,flick*.76,sayaRotation,point);
  }
  if (ready) {
    cur.root.worldToLocal(cur.rig.hips.localToWorld(sayaGrip.fromArray(rinSayaGrip)));
    gripArm(cur,0,sayaGrip,ready,sayaRotation,point);
    cur.root.worldToLocal(cur.rig.hips.localToWorld(sayaGrip.fromArray(rinSayaMouth)));
    gripArm(cur,4,sayaGrip,ready,sayaRotation,point);
  }
}

// Chloe has no neck joint. The ribs spot the lock before the arm IK. Bring
// the support palm onto the pommel only while that arm is on the body.
const pommel = new Vector3(), guard = new Vector3(), hiltSpan = new Vector3(), shoulder = new Vector3();
const gripFrame = new Quaternion();
function braceGreatsword(cur,a) {
  if (a.move?.radiantBlade && !a.down && !a.stun) {
    const m=a.move,w=actionPhase(m,a.frame).weight;
    cleaverBearing(m,a.frame,hiltSpan);
    guard.set(-.04,1.42,.24).addScaledVector(hiltSpan,.43);
    cur.root.getWorldQuaternion(gripFrame);
    gripArm(cur,0,guard,w,gripFrame,point);
    gripArm(cur,4,pommel.copy(guard).addScaledVector(hiltSpan,-.13),w,gripFrame,point);
    return;
  }
  const sacred=cur.rig.id==="sylvie" && a.move?.meleeBranch==="finish";
  const cleaver=cur.rig.id==="chloe" && (a.move?.variant==="horizon" || a.move?.variant==="horizonVertical");
  if ((!sacred && !cleaver) || (cleaver && (a.partsAway & 1)) || a.stun || a.down) return;
  const weight=actionPhase(a.move,a.frame).weight;
  const limbs=cur.rig.limbs;
  cur.root.getWorldQuaternion(gripFrame);
  if(sacred) sacredBladeBearing(a.move,a.frame,hiltSpan).multiplyScalar(.09);
  else cleaverBearing(a.move,a.frame,hiltSpan).multiplyScalar(.14);
  cur.root.worldToLocal(limbs[1].tip.getWorldPosition(guard));
  if (cleaver && !a.move.ultimateName) {
    const vertical=a.move.variant==="horizonVertical", side=a.move.reverseSweep ? -1 : 1;
    cur.root.worldToLocal(limbs[0].bone.getWorldPosition(shoulder));
    const lift=ease(a.frame/3)*(1-ease((a.frame-a.move.startup_ticks)/5));
    guard.lerp(pommel.set(vertical ? .10 : -.39*side,vertical ? .49 : -.20,vertical ? .06 : -.13).add(shoulder),lift);
  }
  // Keep the guard inside both arms' reach, accounting for the distance
  // between the leading hand and the pommel. Elbows retain their bend plane.
  if (!(a.partsAway & 2)) {
    cur.root.worldToLocal(limbs[4].bone.getWorldPosition(shoulder)).add(hiltSpan);
    guard.sub(shoulder).clampLength(0,limbs[4].length+limbs[5].length-.008).add(shoulder);
  }
  cur.root.worldToLocal(limbs[0].bone.getWorldPosition(shoulder));
  guard.sub(shoulder).clampLength(0,limbs[0].length+limbs[1].length-.008).add(shoulder);
  gripArm(cur,0,guard,weight,gripFrame,point);
  if (!(a.partsAway & 2)) gripArm(cur,4,pommel.copy(guard).sub(hiltSpan),weight,gripFrame,point);
}

// A small greeting at shoulder height and a hand over the heart. The wrist
// follows the elbow so the fingers stay below the eyes in the portrait lens.
const gestureRest = new Quaternion();
const castDirection=new Vector3(), castWrist=new Vector3(), castRotation=new Quaternion();
function extendArtsHand(cur,a) {
  const m=a.move;
  if (!m || !(m.chimeraCast || ["artsNeedle","emotionFlare","spiritBurst","artsCrossfire"].includes(m.variant))) return;
  const release=m.startup_ticks, last=release+m.active_ticks-1;
  const weight=(release ? ease((a.frame+1)/release) : 1)*(1-ease((a.frame-last)/9));
  if (!weight) return;
  cur.root.getWorldQuaternion(castRotation);
  castDirection.copy(a.face);
  if (m.chimeraCast && a.chimeraRay) castDirection.copy(a.chimeraRay.dir);
  else if (a.lock && a.hasAimPoint) {
    castDirection.copy(a.aimPoint).sub(a.pos);
    castDirection.y-=.32;
    castDirection.y=Math.max(-.577*Math.hypot(castDirection.x,castDirection.z),
      Math.min(.577*Math.hypot(castDirection.x,castDirection.z),castDirection.y));
  }
  castDirection.normalize().applyQuaternion(parentQ.copy(castRotation).invert());
  const [upper,lower]=cur.rig.limbs;
  cur.root.worldToLocal(upper.bone.getWorldPosition(castWrist));
  castWrist.addScaledVector(castDirection,upper.length+lower.length-.001);
  gripArm(cur,0,castWrist,weight,castRotation,point);
}
function poseAmiya(cur,a,beat) {
  extendArtsHand(cur,a);
  const victory=beat?.kind==="victory", greeting=beat?.kind==="sortie";
  if (!victory && (a.move || a.down || a.dead || a.stun || !a.ground || a.mobility!=="free" || a.land)) return;
  const settle=victory ? 1 : 1-ease(a.gaitSpeed);
  if (!settle) return;
  const time=beat?.age ?? a.time, breath=Math.sin(time*.053);
  const hello=greeting ? ease((time+3)/13)*(1-ease((time-25)/12)) : 0;
  const thanks=victory ? ease((time+6)/26) : 0;
  const rig=cur.rig;
  rig.head.rotateZ(settle*(.032+.09*hello+.075*thanks+.012*breath));
  rig.head.rotateX(settle*(.015+.045*thanks));
  rig.chest.rotateZ(-settle*(.012+.028*hello+.025*thanks));
  function arm(i,x,y,z,amount){
    const limb=rig.limbs[i];
    gestureRest.copy(limb.bone.quaternion);
    point(limb,x,y,z,cur.root.quaternion);
    limb.bone.quaternion.slerp(gestureRest,1-amount);
  }
  const lift=Math.max(hello,thanks), weight=settle*(.72+.28*lift);
  if (greeting || victory) {
    arm(0,-.24-.34*hello,-.93+.48*hello,.25+.13*thanks,weight);
    arm(1,.30-.40*hello,.13+.84*lift,.84-.57*lift,weight);
    arm(4,.20,-.94,.16,settle*.82);
    arm(5,-.31-.23*thanks,-.64+1.27*thanks,.50,settle*.78);
  } else {
    arm(0,-.18,-.98,.10+.012*breath,settle);
    arm(1,.16,-.70,.68,settle);
    arm(4,.21,-.98,-.01,settle);
    arm(5,-.065,-.92,.37+.018*breath,settle);
  }
  rig.limbs[1].tip.rotateZ(settle*hello*(.10+.12*Math.sin(time*.35)));
}

const soloHeadTurns={yura:[-.083,.034],ak_amiya:[.092,-.047],mecha_s_mecha:[-.14,.034]};
function poseAwakeningHead(rig,beat){
  if(beat?.kind!=="burst")return;
  const act=portraitAct[rig.id],solo=soloHeadTurns[rig.id];
  if(!act && !solo)return;
  const settle=ease((beat.age-1)/10);
  rig.head.rotateY((act?act[3]:solo[0])*settle);
  rig.head.rotateX((act?act[4]:solo[1])*settle);
}

// Reconstruct the outgoing pose at its exact simulation tick once per cancel.
// The blend depends on the combat clock, including on a display that skips frames.
export function poseFighter(cur, a, beams = [], beat = null) {
  const transition = a.poseTransition;
  const rig = cur.rig;
  // Keep the first exact contact pose while the combat clock is held, even if
  // an opponent or a detached weapon continues to move during the stop.
  cur.poseHeld = !!a.stop && cur.heldActor === a && cur.heldTime === a.time &&
    cur.heldMove === a.move && cur.heldFrame === a.frame && cur.heldReaction === a.reactionAt;
  if (cur.poseHeld) return cur.heldProne;
  cur.heldActor = a.stop ? a : null;
  if (a.stop) {
    cur.heldTime=a.time; cur.heldFrame=a.frame; cur.heldMove=a.move; cur.heldReaction=a.reactionAt;
  }
  if (transition && cur.outgoing !== transition.from) {
    const from = transition.from;
    cur.root.position.copy(from.pos);
    solvePose(cur, from, from.beams);
    if (rig.id === "chloe" || rig.id === "sylvie" || from.move?.radiantBlade) braceGreatsword(cur,from);
    if (rig.id === "suzune") playGuitarPose(cur,from,point);
    if (rig.id === "melody") aimFinger(cur,from,point);
    if (rig.id === "ak_amiya") extendArtsHand(cur,from);
    if (rig.id === "rin") poseSaya(cur,from);
    poseAwakeningHead(rig,beat);
    if (rig.id === "mecha_s_human") braceLilyGun(cur,from);
    if (rig.id === "mecha_s_mecha") braceCannons(cur,from,from.beams,point);
    if (rig.id === "polearm_z") {
      posePolearm(cur,from,from.beams,point);
      (cur.savedShaft ??= new Vector3()).copy(cur.poleAxis);
      cur.savedExtension = cur.poleExtension;
      cur.savedPoleCarry = cur.poleCarry;
    }
    cur.savedPose ??= [...new Set([cur.body, rig.hips, rig.chest, rig.head, rig.limbs[1].tip, rig.limbs[5].tip, ...rig.feet, ...rig.binders,
      ...rig.optionalBinds.keys(), ...rig.motion.bones.keys(), ...rig.limbs.map(s=>s.bone), rig.spine.bone, ...(rig.waist ? [rig.waist] : [])])]
      .map(bone => ({bone, rotation:new Quaternion()}));
    for (const joint of cur.savedPose) joint.rotation.copy(joint.bone.quaternion);
    (cur.savedPosition ??= new Vector3()).copy(cur.body.position);
    cur.outgoing = from;
    cur.root.position.copy(a.pos);
  }
  const prone = solvePose(cur, a, beams);
  if (transition) {
    const retain = 1-ease((a.time-transition.from.time)/transition.duration);
    for (const {bone,rotation} of cur.savedPose) bone.quaternion.slerp(rotation,retain);
    cur.body.position.lerp(cur.savedPosition,retain);
    if (rig.id==="caster_a" && !a.move?.travel?.roll) trackLock(rig,a,1,0);
  }
  // Constraints are enforced after blending so supporting hands and cannon
  // sleeves remain seated during the hand-off.
  if (rig.id === "chloe" || rig.id === "sylvie" || a.move?.radiantBlade) braceGreatsword(cur,a);
  if (rig.id === "polearm_z" || rig.id === "knight_x" || (rig.id==="pyro_f" && !a.move?.travel?.roll)) {
    const lock=a.gazeTarget ?? a.opponent?.pos ?? a.aimPoint;
    if (a.lock && lock && !a.down && !a.stun && !a.dead) sightLock(rig,lock);
    if (rig.id==="polearm_z") posePolearm(cur,a,beams,point);
  }
  if (rig.id === "suzune") playGuitarPose(cur,a,point);
  if (rig.id === "melody") aimFinger(cur,a,point);
  if (rig.id === "rin") {
    poseSaya(cur,a);
    if (beat?.kind==="burst") {
      const focus=ease((beat.age-3)/7);
      rig.head.rotateY(.075*focus);
      rig.head.rotateX(.042*focus);
    }
  }
  poseAwakeningHead(rig,beat);
  if (rig.id === "mecha_s_human") braceLilyGun(cur,a);
  if (rig.id === "mecha_s_mecha") braceCannons(cur,a,beams,point);
  if (transition && rig.id === "dual_k" && !a.move?.travel?.roll) trackLock(rig,a,1,0,true);
  if (rig.id==="ak_amiya") poseAmiya(cur,a,beat);
  if (rig.streamers) {
    const speed=Math.min(1,Math.hypot(a.vel.x,a.vel.z)/10);
    const swing=a.move ? Math.sin(Math.PI*Math.min(1,a.frame/(a.move.startup_ticks+a.move.active_ticks+8))) : 0;
    for (const {bone,bind,depth,group} of rig.streamers){
      const phase=a.time*.12-depth*.64+(group%2)*.67, weight=group<2 ? 1 : .48;
      bone.quaternion.copy(bind);
      bone.rotateX(weight*(speed*.12+swing*.12+(.025+.045*speed)*Math.sin(phase)));
      bone.rotateZ(weight*((group%2?1:-1)*swing*.034+.024*Math.cos(phase*.82)));
    }
  }
  cur.heldProne = prone;
  return prone;
}
