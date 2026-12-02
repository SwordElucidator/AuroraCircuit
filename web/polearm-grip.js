import { MathUtils, Quaternion, Vector3 } from "three";
import { gripArm } from "./arm-grip.js";
import { beamSweepProgress, actionPhase } from "./move-style.js";
import { scoreFor, sequenceAt } from "./skill-choreography.js";

const main = new Vector3(),
  previous = new Vector3(),
  weapon = new Vector3();
const shoulder = new Vector3(),
  elbow = new Vector3(),
  hand = new Vector3();
const middle = new Vector3(),
  target = new Vector3(),
  chord = new Vector3();
const rootQ = new Quaternion(),
  localQ = new Quaternion();
const smooth = (x) => MathUtils.smoothstep(x, 0, 1);
const up = new Vector3(0,1,0);

// Wind and exit bearings (yaw, elevation). Each travelling strike passes
// through its target bearing; the parry presents the shaft across the chest.
const spearPaths = {
  main_shot: [.25,.29, .22,.38], charge_shot:[.18,1.21, .08,1.03],
  sub_shot:[1.16,.16, .97,.42], special_shot:[.45,.82, .10,.28],
  melee:[-1.35,.36, 1.16,.17], melee_2:[1.18,-.16, -1.05,.75],
  melee_3:[.61,.43, -.18,.25], special_melee:[-.96,.47, -.24,-.29],
  guardSnipe:[1.30,.32,.06,.30], pressure:[-.36,1.14, .12,1.39],
  dragonSweep:[-.90,.32, .76,.16],
};
const branchPaths = {
  front:[.35,.26, .04,.14], left:[-1.45,.15, 1.19,.32],
  right:[1.1,.63, -1.29,-.07], back:[-.89,.4, .18,.28], finish:[.32,-.26, -.18,.76],
};
function shaftAt(out, move, frame, pitch, air) {
  const pressure = move.variant === "pressure";
  const path=branchPaths[move.meleeBranch] || spearPaths[move.variant] || spearPaths[move.meleePose || move.move_id];
  const stroke=move.meleeBranch && sequenceAt(scoreFor("polearm_z",move),move,frame,actionPhase(move,frame),air,"polearm_z");
  const t=stroke ? stroke.wrist : smooth((frame/Math.max(1,move.startup_ticks)-.37)/.63);
  const sweeping=move.variant==="dragonSweep";
  const age=frame-move.startup_ticks;
  const after=sweeping ? smooth((age-move.active_ticks+1)/10) :
    stroke ? stroke.exit : smooth(age/Math.max(5,Math.min(13,move.active_ticks)));
  const guard=!!move.counter_stun_ticks;
  const contactYaw=sweeping ? MathUtils.degToRad(move.beam_sweep_from_deg +
    move.beam_sweep_deg*beamSweepProgress(age,move.active_ticks)) : guard ? 1.29 : 0;
  const contactPitch=pressure ? 1.55 : guard ? .25 : pitch;
  let yaw=MathUtils.lerp(MathUtils.lerp(path[0]*(1+.22*air),contactYaw,t),path[2],after) + (stroke?.spinYaw || 0);
  let elevation=MathUtils.lerp(MathUtils.lerp(path[1]+air*.17,contactPitch,t),
    path[3]-(move.move_id==="special_melee" ? air*.27 : 0),after);
  const u=MathUtils.clamp((age+1)/move.active_ticks,0,1);
  switch (move.spearStroke || move.variant) {
    case "wheel":
      yaw=-1.3+stroke.spinYaw; elevation=.12+.10*Math.cos(yaw); break;
    case "plant":
      elevation=MathUtils.lerp(-1.32,pitch+.06,smooth(frame/move.startup_ticks));
      yaw=MathUtils.lerp(1.84,0,smooth(frame/move.startup_ticks)); break;
    case "weave": case "serpent":
      yaw=MathUtils.lerp(1.8,-1.55,smooth((age+5)/(move.active_ticks+4)));
      elevation=.22+.64*Math.sin(Math.PI*u); break;
    case "impale": case "piston":
      yaw=.34*(1-t); elevation=MathUtils.lerp(-.48,pitch,t); break;
    case "dragonVaultSlam":
      yaw=.28*(1-u); elevation=1.25-2.38*smooth((u-.46)/.54); break;
    default:
      if (move.move_id==="special_melee" && !move.ultimateName) {
        yaw*=1-t; elevation=MathUtils.lerp(elevation,pitch,t);
      }
  }
  return out.set(
    Math.sin(yaw) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(yaw) * Math.cos(elevation),
  );
}

export function posePolearm(cur, a, beams, point) {
  const m = a.move;
  const ready = !a.stun && !a.down ? 1 : 0;
  const travel = Math.max(a.gaitSpeed, a.flightBlend);
  if (!m && !ready) {
    cur.poleAxis = null;
    return;
  }
  const phase = m ? actionPhase(m, a.frame) : {weight:0, strike:0};
  const transition = m && a.canceledMove
    ? 1 - smooth(a.frame / Math.min(6, Math.max(1, m.startup_ticks)))
    : 0;
  const carryOver = transition
    ? transition * actionPhase(a.canceledMove, a.canceledFrame).weight
    : 0;
  const action = carryOver + (1 - carryOver) * phase.weight;
  const weight = action + (1-action)*ready;
  const pitch = a.lock && a.hasAimPoint
    ? Math.atan2(
        a.aimPoint.y - a.pos.y,
        Math.max(
          0.1,
          Math.hypot(a.aimPoint.x - a.pos.x, a.aimPoint.z - a.pos.z),
        ),
      )
    : 0;
  if (m) shaftAt(main, m, a.frame, Math.min(0.55, Math.max(-0.55, pitch)),a.flightBlend);
  if (m?.spearStroke==="wheel" && a.frame>=m.startup_ticks) {
    // The feet pivot toward the opponent during the flank. Keep the outer
    // edge's full revolution in the entry frame as both wrists follow it.
    const yaw=Math.atan2(a.launchDir.x*a.face.z-a.launchDir.z*a.face.x,a.launchDir.dot(a.face));
    main.applyAxisAngle(up,yaw);
  }
  const counterAge = a.time-a.riposteAt;
  const riposte = m?.counter_stun_ticks && counterAge >= 0 && counterAge < 13
    ? smooth((counterAge+1)/4)*(1-smooth((counterAge-4)/9)) : 0;
  if (riposte) main.lerp(previous.set(0,.10,1).normalize(),riposte).normalize();
  if (!m || ready) {
    // The front hand stays on the shaft as the runner brings the tip
    // forward and lowers it into the airstream.
    previous.set(.77-.38*travel,.36-.23*travel,.52+.35*travel).normalize();
    if (m) main.lerp(previous,ready*(1-action)).normalize();
    else main.copy(previous);
  }
  cur.root.getWorldQuaternion(rootQ);
  if (beams[0])
    main.copy(beams[0].dir).applyQuaternion(localQ.copy(rootQ).invert());
  if (carryOver)
    main
      .lerp(shaftAt(previous, a.canceledMove, a.canceledFrame, 0,a.flightBlend), carryOver)
      .normalize();

  const retain = !m && a.poseTransition && cur.savedShaft
    ? 1-smooth((a.time-a.poseTransition.from.time)/a.poseTransition.duration) : 0;
  if (retain) main.lerp(cur.savedShaft,retain).normalize();

  const limbs = cur.rig.limbs,
    armLength = limbs[0].length + limbs[1].length;
  cur.root.worldToLocal(limbs[1].tip.getWorldPosition(hand));
  cur.root.worldToLocal(limbs[1].bone.getWorldPosition(elbow));
  weapon.copy(hand).sub(elbow).normalize();
  weapon.y += 1.22;
  weapon.normalize().lerp(main, weight).normalize();
  (cur.poleAxis ??= new Vector3()).copy(weapon);
  if (!weight) return;
  cur.root.worldToLocal(limbs[0].bone.getWorldPosition(middle));
  cur.root.worldToLocal(limbs[4].bone.getWorldPosition(shoulder));
  middle.lerp(shoulder, 0.5);
  const reachAtFrame = phase.strike * phase.weight * (1-carryOver);
  const extension = retain ? MathUtils.lerp(reachAtFrame,cur.savedExtension,retain) : reachAtFrame;
  cur.poleExtension = extension;
  const carry = MathUtils.lerp(travel*(1-action),cur.savedPoleCarry ?? 0,retain);
  cur.poleCarry = carry;
  chord.set(0, -0.29 - .41*carry + 0.11*extension, .38 - .11*carry + .19*extension);
  chord.z += .34*riposte;
  if (m?.spearStroke==="piston") {
    const u=MathUtils.clamp((a.frame-m.startup_ticks)/m.active_ticks,0,1);
    chord.z-=.52*Math.sin(3*Math.PI*u)**2;
  }
  if (m?.spearStroke==="plant") chord.y-=.29*(1-phase.strike)*phase.weight;
  if (m?.spearStroke==="wheel") chord.y+=.41*phase.weight;
  if (m?.variant==="dragonVaultSlam") {
    const u=MathUtils.clamp((a.frame-m.startup_ticks+1)/m.active_ticks,0,1);
    chord.y+=phase.weight*(.72-1.0*smooth((u-.46)/.54));
  }
  // Raise both wrists for the charged shot. Include its outgoing shoulder
  // position in the same cancel blend as the shaft angle and extension.
  const lifted = m?.move_id === "charge_shot" ? phase.weight : 0;
  const outgoing = retain ? a.poseTransition.from.move : a.canceledMove;
  const retainedLift = outgoing?.move_id === "charge_shot" ? (retain
    ? retain*actionPhase(outgoing,a.poseTransition.from.frame).weight : carryOver) : 0;
  const shoulderLift = lifted*(1-Math.max(retain,carryOver)) + retainedLift;
  chord.y += shoulderLift * (.50 - .18*extension);
  if (m?.variant==="pressure") chord.y -= .83*extension;
  chord.x += shoulderLift * .20;
  let reach = chord.length() * armLength;
  chord.normalize();
  // Limit the travel of the shared grip before either arm straightens.
  // Clamping the wrists separately would pull the front hand off the shaft.
  for (const i of [0, 4]) {
    cur.root.worldToLocal(limbs[i].bone.getWorldPosition(shoulder));
    target
      .copy(middle)
      .addScaledVector(main, armLength * (i ? 0.23 : -0.23))
      .sub(shoulder);
    const projected = target.dot(chord);
    const radius = (limbs[i].length + limbs[i + 1].length) * 0.985;
    reach = Math.min(
      reach,
      Math.sqrt(
        Math.max(
          0,
          radius * radius - target.lengthSq() + projected * projected,
        ),
      ) - projected,
    );
  }
  middle.addScaledVector(chord, Math.max(0, reach));
  for (const i of [0, 4]) {
    target.copy(middle).addScaledVector(main, armLength * (i ? 0.23 : -0.23));
    gripArm(cur, i, target, weight, rootQ, point);
  }
}
