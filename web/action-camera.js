// Render-only shot composition. Each seat owns its blend and bearing.
// Combat clocks drive the choreography through hitstop.
import { Euler, MathUtils, Quaternion, Vector3 } from "three";
import { SORTIE_READY_TICKS } from "./combat-pacing.js";
import { contactMove } from "./move-style.js";
import { isMoonPass } from "./yura.js";

function profile(heroSide, heroDist, heroHeight, clashTiltDeg, rushOrbitSpeed, finisherBeat2Dist, finisherBeat2Side) {
  return {heroSide, heroDist, heroHeight, clashTiltDeg, rushOrbitSpeed, finisherBeat2Dist, finisherBeat2Side};
}
export const cameraProfiles = {
  dual_k:        profile(-1, 2.78, .78, 6.5, 2.20, 4.7, -.91),
  caster_a:      profile( 1, 3.18, .92, 4.1, 1.28, 5.6,  .84),
  polearm_z:     profile(-1, 3.12, .67, 5.2, 1.42, 5.5, -.97),
  knight_x:      profile( 1, 3.08, .76, 6.0, 1.82, 5.2,  .92),
  pyro_f:        profile(-1, 2.83, .86, 5.8, 1.95, 4.8, -.85),
  mecha_s_human: profile( 1, 3.08, .64, 4.8, 1.52, 6.2,  .89),
  mecha_s_mecha: profile(-1, 3.19, .68, 7.2, 1.24, 7.9, -.94),
  chloe:         profile(-1, 3.65, 1.14, 4.6, 1.62, 7.8, -.90),
  eleanor:       profile(-1, 3.22, 1.04, 4.8, 1.56, 6.15, -.86),
  melody:        {...profile(1, 3.38, 1.16, 4.2, 1.70, 8.2, .88), finisherBeat1Dist:6.1},
  rin:           profile(-1, 3.95, 1.02, 5.4, 2.00, 5.7, -.89),
  suzune:        {...profile(-1, 3.48, 1.08, 3.2, 1.46, 7.1, .86), finisherBeat1Dist:5.9},
  sylvie:{...profile(-1,3.28,1.02,5.75,2.15,6.12,.88),finisherBeat1Dist:5.55},
  meridian:      {...profile(-1,3.65,1.08,6.2,2.25,6.65,.84),finisherBeat1Dist:5.8},
  noel:          {...profile(1,3.31,1.02,5.88,2.1,6.24,.89),finisherBeat1Dist:5.2},
  yura:          {...profile(-1, 3.24, .93, 6.2, 2.78, 5.45, -.92), finisherBeat1Dist:4.5},
};

const rushes = new Set(["twinRush", "moonPass", "moonReturn", "moonFinish"]);
const heavy = new Set(["horizonVertical", "meteorKick", "vaultCut", "flameRush", "horizon", "auroraLance"]);
const heavyKits = new Set(["polearm_z", "knight_x", "pyro_f"]);
// These attacks cross the lock, vault over it, or change the attack axis
// between hits. Keep that motion on screen when following the cast opponent.
const chasePasses = new Set(["twinRush","vaultCut","mirageBird"]);
export function keepsChaseBearing(m) {
  return !!m && !m.ultimateName && (isMoonPass(m) || m.chainLength>1 || !!m.onHitRush ||
    m.travel?.swordPass || m.travel?.directionalBlink || chasePasses.has(m.variant));
}
export function rushesAt(actor, opponent) {
  const m=actor.move;
  return m && !m.ultimateName && actor.castOpponent?.slot===opponent.slot &&
    (m.rush_distance_m>0 || m.dash_multi_hit);
}
const clamp01 = n => MathUtils.clamp(n, 0, 1);
const mix = MathUtils.lerp;
const radians = Math.PI / 180;
// Elevation of the optical axis above/below the horizon, including wall-clipped shots.
const minBattlePitch = -38 * radians, maxBattlePitch = 32 * radians;
const angleDelta = (a, b) => Math.atan2(Math.sin(b-a), Math.cos(b-a));
const focus = new Vector3(), offset = new Vector3(), axis = new Vector3();
const guardChest = new Vector3(), guardView = new Vector3(), guardNdc = new Vector3(), guardTo = new Vector3();
const guardEuler = new Euler(0, 0, 0, "YXZ"), guardQuat = new Quaternion(), guardNudge = new Vector3();
const limitedAim = new Quaternion();
const eyeRay = new Vector3();

export const unobstructedCameraPath = (_origin,_direction,length) => length;

// Clip towards the eye from the fighter. A look-at point can be inside a wall
// or on its far side, even when the camera and the fighter are both clear.
export function clipCameraEye(eye, anchor, clip) {
  eyeRay.subVectors(eye, anchor);
  const distance = eyeRay.length();
  if (distance < .0001) return false;
  const clear = clip(anchor, eyeRay.divideScalar(distance), distance);
  if (clear >= distance) return false;
  eye.copy(anchor).addScaledVector(eyeRay, Math.max(0, clear - .2));
  return true;
}

const futureAnchor = new Vector3(), chaseBoom = new Vector3(), shoulderEye = new Vector3(), sightRay = new Vector3();
function clearSight(eye, target, clip) {
  sightRay.subVectors(target,eye);
  const distance = sightRay.length();
  return distance < .001 || clip(eye,sightRay.divideScalar(distance),distance) >= distance-.001;
}

// Find the closest clear shoulder around a corner before shortening the chase
// boom to the pilot's head. The caller eases toward this goal, then clips the
// interpolated eye as well (two clear endpoints can straddle a wall).
export function placeChaseEye(eye, anchor, previous, clip, travel) {
  chaseBoom.subVectors(eye,anchor);
  const full = chaseBoom.length();
  // A lateral BD can cross the last metre of a facade in three ticks.
  // Probe along the moving boom before its near end reaches the corner.
  const predict = travel && travel.lengthSq()>.001;
  if (predict) futureAnchor.copy(anchor).add(travel);
  function available(candidate) {
    sightRay.subVectors(candidate,anchor);
    const length=sightRay.length();
    return predict && length>.001 ? clip(futureAnchor,sightRay.divideScalar(length),length) : length;
  }
  clipCameraEye(eye,anchor,clip);
  if (available(eye) >= .80*full) return;
  const score = candidate => .25*candidate.distanceTo(anchor) + .75*available(candidate) -
    (previous ? .24*candidate.distanceTo(previous) : 0) -
    (previous && !clearSight(previous,candidate,clip) ? full : 0);
  let best = score(eye) + .18;
  for (const angle of [30,-30,60,-60,85,-85,110,-110]) {
    const cos = Math.cos(angle*radians), sin = Math.sin(angle*radians);
    shoulderEye.set(anchor.x+cos*chaseBoom.x-sin*chaseBoom.z, anchor.y+chaseBoom.y,
      anchor.z+sin*chaseBoom.x+cos*chaseBoom.z);
    clipCameraEye(shoulderEye,anchor,clip);
    const value = score(shoulderEye) - .008*Math.abs(angle);
    if (value > best) { best = value; eye.copy(shoulderEye); }
  }
}

const nearEye = new Vector3(), clippedEye = new Vector3();
// The interpolated eye can be occluded even though its destination is clear.
// Move it just far enough towards the clear shoulder to see around the edge.
export function slideChaseEye(eye, anchor, goal, clip) {
  clippedEye.copy(eye);
  if (!clipCameraEye(clippedEye,anchor,clip)) return;
  let blocked = 0, clear = 1;
  for (let i=0;i<10;i++) {
    const t = (blocked+clear)/2;
    nearEye.lerpVectors(eye,goal,t);
    eyeRay.subVectors(nearEye,anchor);
    const length = eyeRay.length();
    if (length && clip(anchor,eyeRay.divideScalar(length),length+.2) < length+.2) blocked=t;
    else clear=t;
  }
  nearEye.lerpVectors(eye,goal,clear);
  clipCameraEye(nearEye,anchor,clip);
  eye.copy(nearEye.distanceToSquared(eye)<clippedEye.distanceToSquared(eye) ? nearEye : clippedEye);
}

export function createActionCamera() {
  return {
    mode: null, beat: 0, weight: 0, actorSlot: -1, confirmedMove:null,
    center: new Vector3(), eye: new Vector3(), aim: new Vector3(),
    yaw: 0, axisYaw: 0, radius: 0, lift: 0, bank: 0, field: 46, fov: 46, roll: 0, floor: 0,
  };
}

function parryAge(a) {
  const m = a.move;
  if (m.counter_stun_ticks) return a.time - a.riposteAt;
  if (m.variant === "courtWard" || m.variant === "crescentGuard") {
    let age = a.time - (a.wardLocalAt ?? -Infinity);
    if (m.variant === "crescentGuard" && !m.wardPulse) {
      const hit = a.struckAt?.get((a.castOpponent ?? a.opponent)?.slot);
      if (hit !== undefined) age = Math.min(age, a.frame - hit);
    }
    return age;
  }
  return Infinity;
}

function lilyClash(m) {
  return m && (m.whipSweepDeg || m.variant==="wingPulseBackflip" || m.lilyBeat==="crack" || m.lilyBeat==="hammer");
}
const wingCrossClash = m => m?.variant==="wingCrossBlitz" || m?.impactFx==="wingChord";
const crimsonClash = (a,m) => a.def.character_id==="knight_x" && !m?.ultimateName &&
  (m?.move_id==="special_melee" || m?.swordStroke==="guillotine");
function yukinoClash(a) {
  const m=a.move;
  return a.def.character_id==="pyro_f" && (m?.teleport_strike || m?.meleeBranch==="finish" ||
    m?.variant==="frostSlideCut" || m?.variant==="frostFanVault");
}
const guitarClash = m => m?.variant==="powerSlideStrum" || m?.guitarBeat==="chordSmash";
const courtThrust = m => m?.variant==="starLungeRiposte" || m?.foilStroke==="astrolabe";
const chloeClash = (a,m) => a.def.character_id==="chloe" && (m?.variant==="horizonVertical" || m?.meleeBranch==="finish");
function contactKind(a, target, impact, frame) {
  const m = a.move;
  if (!m) return null;
  if (lilyClash(m) || guitarClash(m) || wingCrossClash(m)) {
    const at=a.struckAt?.get(target.slot);
    return at!==undefined && a.frame>=at && a.frame-at<12 ? "contact" : null;
  }
  const age = frame - (impact?.frame ?? -Infinity);
  const recorded = impact?.attackerSlot === a.slot && impact.move === m &&
    (impact.delivery === "contact" || (m.variant === "mirageBackflip" && impact.delivery === "shot")) && age >= 0 && age < 14;
  const last = a.struckAt?.get(target.slot);
  // A second cast can reuse the move object while an old impact is still on screen.
  if ((courtThrust(m) || chloeClash(a,m) || yukinoClash(a) || m.variant==="auroraLance" || m.staffBeat==="meteor" || crimsonClash(a,m)) && last===undefined) return null;
  const sustainTicks = rushes.has(m.variant) || m.melee_rehit_interval_ticks > 0
    ? Math.max(12, (m.melee_rehit_interval_ticks || 0) + 8) : 12;
  const contact = recorded || (last !== undefined && (a.stop > 0 || a.frame - last <= sustainTicks));
  if (!contact) return null;
  return target.down || (recorded && impact.kind === "knockdown") ? "knockdown" : "contact";
}

export function needsSteadyChase(seat, a, impact, frame) {
  if (seat.slot !== undefined && seat.slot !== a.slot) return true;
  const age = frame - (impact?.frame ?? -Infinity);
  return a.stun || a.down || a.dead || (a.stop && impact?.attackerSlot !== undefined && age >= 0 && age < 13);
}

function shotFor(a, contact) {
  const m = a.move;
  if (!m || a.mobility === "bd" || a.mobility === "step") return null;
  if (a.def.character_id==="suzune" && m.ultimateName) {
    const cast=a.encoreCast, age=a.time-cast?.at;
    return cast?.beat===(m.nextStage ? 1 : 2) && age>=0 && age<18 ? "finisherCutin" : null;
  }
  if (a.def.character_id==="eleanor") {
    if (m.ultimateName) {
      const age=a.time-a.eclipseCast?.at;
      return age>=0 && age<18 ? "finisherCutin" : null;
    }
    if (courtThrust(m)) return a.frame>=m.startup_ticks && contact ? "clashCloseup" : null;
    const age=a.time-a.wardLocalAt;
    const followingWard=a.canceledMove?.wardRiposteRoutes?.includes(m.move_id) &&
      a.frame<m.startup_ticks && age>=a.frame-1;
    if (!contact && age>=0 && age<18 && (m.variant==="courtWard" || followingWard)) return "parrySnap";
  }
  if (yukinoClash(a) || guitarClash(m)) return a.frame>=m.startup_ticks && contact ? "clashCloseup" : null;
  if (lilyClash(m) || wingCrossClash(m) || m.variant === "mirageBackflip") return contact ? "clashCloseup" : null;
  const deployTail = m.variant === "roseForm" ? 8 : 0;
  if (a.frame >= m.startup_ticks + m.active_ticks + deployTail && !(a.stop && contact)) return null;
  if (m.ultimateName) return "finisherCutin";
  const parry = parryAge(a);
  if (parry >= 0 && parry < 18 && parry <= a.frame + 1) return "parrySnap";
  if (m.variant === "roseForm" || m.triggers_mecha_form_toggle) return "transformHero";
  if (a.canceledMove?.onHitRush === m && a.frame <= m.startup_ticks) return "rushOrbit";
  if (a.frame < m.startup_ticks) return null;
  if (!contact) return null;
  if (rushes.has(m.variant) || m.melee_rehit_interval_ticks > 0) return "rushOrbit";
  const finisher = m.move_id === "melee_3" || m.meleeBranch === "finish" ||
    (m.chainLength && m.chainStep === m.chainLength);
  if ((contact === "knockdown" && !m.move_id.endsWith("_shot")) || finisher || heavy.has(m.variant) ||
      (m.meleeBranch && a.def.character_id === "chloe") ||
      (m.move_id === "special_melee" && heavyKits.has(a.def.character_id))) return "clashCloseup";
  return m.move_id === "melee" || m.move_id === "melee_2" ? "heavyStrikeFollow" : null;
}

// Compose the desired shot in polar coordinates around its focus. Interpolating
// the bearing sweeps around the fighters instead of passing through their torsos.
// All skill bearings stay in the forward tactical hemisphere (|angle| >= 1.56 rad
// from the actor->target line, where +/-pi looks straight past the actor toward
// the locked target) so skill cameras keep the opponent framed naturally.
function compose(c, mode, a, b, camera, k, lockedPass) {
  const m = a.move, id = a.def.character_id;
  const p = cameraProfiles[id === "mecha_s" ? (a.form ? "mecha_s_mecha" : "mecha_s_human") : id] ?? cameraProfiles.dual_k;
  const side = m.meleeBranch === "left" ? -1 : m.meleeBranch === "right" ? 1 : p.heroSide;
  const horizGap = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z);
  const gap = a.pos.distanceTo(b.pos);
  let angle = side * (Math.PI - .24), distance = p.heroDist, height = p.heroHeight, fov = 35;
  let share = 0, bank = side * 2.8, pair = false;
  let beat = 0;
  axis.subVectors(b.pos, a.pos).setY(0);
  if (axis.lengthSq() < .001) axis.copy(a.face);
  const orbitSide = a.castBearing && axis.dot(a.castBearing) < 0 ? -side : side;
  if (mode === "finisherCutin") {
    const laterStage = a.canceledMove?.nextStage === m;
    beat = id==="suzune" ? a.encoreCast.beat : id==="eleanor" ? a.eclipseCast.beat : laterStage || a.frame >= m.startup_ticks ? 2 : 1;
    const bridge = laterStage ? 1 : clamp01((a.frame - Math.min(16, m.startup_ticks)) / Math.max(1, m.startup_ticks-16));
    const release = beat === 2 ? 1 : id==="eleanor" || id==="suzune" ? 0 : bridge;
    const heroAngle = p.heroSide * (Math.PI - (id === "knight_x" ? .22 : .24));
    const releaseAngle = Math.sign(p.finisherBeat2Side) * (Math.PI-Math.asin(Math.abs(p.finisherBeat2Side)));
    angle = mix(heroAngle,releaseAngle,release);
    const beat1Share = Math.min(.22, .35/Math.max(.1,gap));
    share = mix(beat1Share, .5, release);
    const beat1Dist = (p.finisherBeat1Dist ?? p.heroDist+(id==="mecha_s" ? .65 : 0)) + Math.min(.55, gap * beat1Share);
    distance = mix(beat1Dist, p.finisherBeat2Dist, release);
    height += .74 * release;
    fov += 7 * release;
    bank = mix(side*2.8, Math.sign(p.finisherBeat2Side)*p.clashTiltDeg*.84, release);
    pair = release > .5;
  } else if ((lockedPass && mode!=="heavyStrikeFollow") || (mode === "rushOrbit" && isMoonPass(m))) {
    // A modest push from the current chase eye survives a change of sides.
    share=.45; pair=true;
    focus.lerpVectors(a.pos,b.pos,share);
    offset.subVectors(camera.position,focus);
    angle=Math.atan2(offset.x,offset.z)-Math.atan2(axis.x,axis.z);
    distance=Math.max(4.2,Math.hypot(offset.x,offset.z)*.90);
    height=.90*offset.y; fov=camera.fov-1; bank=0;
  } else if (mode === "rushOrbit") {
    let progress = clamp01((a.frame-m.startup_ticks)/Math.max(1,m.active_ticks-1));
    if (a.struckAt?.has(b.slot) && (m.variant === "twinRush" || m.melee_rehit_interval_ticks)) {
      const hits = m.variant === "twinRush" ? 16 : Math.ceil(m.active_ticks/m.melee_rehit_interval_ticks);
      progress = Math.max(progress,clamp01((b.combo-1)/Math.max(1,hits-1)));
    }
    angle = orbitSide * (2.92 - Math.min(1.36, progress * p.rushOrbitSpeed * .65));
    distance = mix(4.3, 3.0, progress);
    height = 1.34 - .32*progress - (a.stop && progress > .94 ? .44 : 0);
    share = .5; fov = 39; bank = orbitSide*(3+2*progress); pair = true;
  } else if (mode === "clashCloseup") {
    angle = side*1.85; distance = p.heroDist+.91; height = .66;
    share = .5; fov = 38; bank = side*p.clashTiltDeg; pair = true;
    if (guitarClash(m)) {
      const slide=m.variant==="powerSlideStrum";
      angle=side*(slide ? 1.78 : 2.08); height=slide ? .98 : 1.80;
      distance=slide ? 5.7 : 5.15; share=.43; fov=42;
    }
    if (m.variant==="auroraLance" || m.staffBeat==="meteor") {
      const slam=m.staffBeat==="meteor";
      angle=side*(slam ? 2.10 : 1.82); height=slam ? 1.87 : .80;
      distance=slam ? 4.65 : 4.35; share=.45; fov=40;
    }
    if (courtThrust(m)) {
      angle=side*(m.foilStroke==="astrolabe" ? 1.75 : 1.92);
      height=1.18; distance=4.85; share=.46; fov=40; bank=side*3.2;
    }
    if (lilyClash(m)) {
      const vault=m.variant==="wingPulseBackflip";
      angle=side*(vault ? 1.88 : 1.82); distance=vault ? Math.max(6.6,1.15*gap+2.2) : 5.45;
      height=vault ? 2.25 : 1.62; bank=side*3; fov=vault ? 46 : 43;
    }
    if (yukinoClash(a)) {
      const fan=m.variant==="frostFanVault";
      height=fan || m.diveHeight ? 1.72 : .91;
      // Stay behind the thrower on long fan hits. Rotating through broadside
      // would sweep both ends of the firing lane out of the blended shot.
      angle=side*(fan ? 2.85 : m.diveHeight ? 1.88 : 1.92);
      bank=side*3.3;
    }
    if (m.variant==="mirageBackflip") {
      angle=side*2.15; height=1.85; bank=side*2.2; fov=43;
    }
    if (wingCrossClash(m)) {
      angle=side*2.52; distance=5.4; height=1.68; share=.43; fov=42; bank=side*3;
    }
    if (crimsonClash(a,m)) {
      const overhead=m.swordStroke==="guillotine", dive=m.variant==="crimsonDive";
      // Enter the dive from the rear chase shoulder, clear of the nearer wing.
      angle=side*(overhead ? 1.72 : dive ? -2.12 : 1.78);
      height=overhead ? 1.52 : dive ? 2.0 : 1.60;
      distance=dive ? 6.4 : 4.65; fov=dive ? 44 : 40; bank=side*3.6;
    }
    if (m.variant==="dragonVaultSlam") {
      // Keep the planter's feet and the first rupture ring visible together.
      angle=side*1.78; height=1.55; distance=5.2; fov=41;
    }
    if (m.variant==="meteorKick") {
      const dive=clamp01((a.frame-m.startup_ticks)/m.active_ticks);
      angle=side*(1.72+.46*dive); height=2.12-.95*dive;
      distance=4.4; share=.46; fov=39;
    }
    if (m.variant==="horizon" || m.variant==="horizonVertical") {
      // Give the confirmed sweep room to cross the lock, even at maximum reach.
      const spread=MathUtils.smoothstep(a.frame,m.startup_ticks*.48,m.startup_ticks+2);
      const sweep=clamp01((a.frame-m.startup_ticks)/Math.max(1,m.active_ticks-1));
      angle=side*(2.58-spread*(.68-.22*sweep));
      share=.5*spread;
      distance=mix(p.heroDist,Math.max(8,gap*1.38),spread);
      height=mix(p.heroHeight,3.6,spread); fov=35+13*spread;
      pair=spread>.98;
    }
  } else if (mode === "parrySnap") {
    const riposte = clamp01(((id==="eleanor" ? a.time-a.wardLocalAt : parryAge(a))-2)/9);
    angle = side*(2.90-.86*riposte); distance = 3.14; height = .86;
    share = Math.min(.53, 1.35/Math.max(.1,gap)) * riposte;
    bank = side*(4.6-2*riposte);
    pair = gap > 3.5;
  } else if (mode === "transformHero") {
    if (!a.lock || b.dead || horizGap < .03) axis.copy(a.face);
    fov = 36;
    // Stay on the rear shoulder looking past the suit toward the opponent.
    const armoredEntry=m.requires_mecha_form || m===a.def.mecha.sub_shot;
    const progress=clamp01(a.frame/Math.max(1,m.startup_ticks+m.active_ticks));
    angle=(armoredEntry ? -1 : 1)*(Math.PI-(.22+.12*progress));
    share=a.lock && !b.dead ? Math.min(.24,.5/Math.max(.1,gap)) : 0;
    distance=Math.min(3.16,p.heroDist)+1.48*clamp01(a.frame/Math.max(1,m.startup_ticks));
    height=.56+.15*clamp01(a.frame/Math.max(1,m.startup_ticks));
  } else {
    // Preserve the chase side for routine contact. Pull the eye forward only
    // a fifth of its existing distance and keep the blade just off centre.
    share = .33; fov = camera.fov-3; bank = side*1.5;
    focus.lerpVectors(a.pos,b.pos,share);
    offset.subVectors(camera.position,focus);
    distance = Math.hypot(offset.x,offset.z)*.81;
    angle = Math.atan2(offset.x,offset.z)-Math.atan2(axis.x,axis.z)+side*.065;
    height = offset.y*.81;
  }
  const yaw = Math.atan2(axis.x,axis.z)+angle;
  focus.lerpVectors(a.pos,b.pos,share);
  focus.y += mode === "transformHero" ? 1.16 : 1.03;
  if (pair) {
    // Back away enough to include both torsos (even on asymmetric shares and steep heights).
    const halfFov = Math.tan(.5*fov*radians);
    const span = horizGap * Math.max(share, 1 - share);
    const vSpan = Math.max(Math.abs(a.pos.y + 1 - focus.y), Math.abs(b.pos.y + 1 - focus.y)) + .69;
    distance = Math.max(distance, span*(Math.abs(Math.sin(angle))/(halfFov*camera.aspect*.86)+Math.abs(Math.cos(angle)))+.48,
      vSpan/(halfFov*.92));
  }
  c.center.lerp(focus,k);
  c.yaw += angleDelta(c.yaw,yaw)*k;
  c.radius = mix(c.radius,distance,k);
  c.lift = mix(c.lift,height-1.03,k);
  c.bank = mix(c.bank,MathUtils.clamp(bank*.55,-3.5,3.5)*radians,k);
  c.field = mix(c.field,fov,k);
  c.beat = beat;
  return Math.atan2(axis.x,axis.z);
}

function clearance(center, yaw, radius, lift, floor, clipFn) {
  offset.set(Math.sin(yaw)*radius, Math.max(lift,floor-center.y), Math.cos(yaw)*radius);
  const dist = offset.length();
  return clipFn(center,offset.divideScalar(dist || 1),dist);
}

export function resetActionCamera(c) {
  c.weight = 0;
  c.mode = null;
  c.beat = 0;
  c.actorSlot = -1;
  c.confirmedMove = null;
}

export function actionSubject(a, b, actors, models, frame) {
  const target = a.move && a.castOpponent;
  let partner = target ? (actors?.[target.slot] ?? target) : b;
  if (a.def.character_id==="eleanor" && a.move?.ultimateName && actors?.[a.eclipseCast?.targetSlot])
    partner=actors[a.eclipseCast.targetSlot];
  if (a.def.character_id==="suzune" && a.move?.ultimateName && actors?.[a.encoreCast?.targetSlot])
    partner=actors[a.encoreCast.targetSlot];
  let contact = contactKind(a,partner,models[partner.slot]?.impact,frame);
  if (a.move && !contact && actors) {
    for (const other of actors) {
      if (other.team === a.team || other.slot === partner.slot) continue;
      contact = contactKind(a,other,models[other.slot]?.impact,frame);
      if (contact) { partner = other; break; }
    }
  }
  return {partner, contact};
}

export function sampleActionCamera(state, a, b, dt, frame, snap, actors, view, shot) {
  const c = state.actionCam;
  const enabled = !shot?.suppressed && view.actionCameraEnabled && !view.reducedMotion.matches && !needsSteadyChase(state,a,view.models[a.slot]?.impact,frame);
  if (snap || !enabled || (c.confirmedMove && c.confirmedMove!==a.move)) resetActionCamera(c);
  if (!enabled) return false;
  const {partner, contact} = shot ?? actionSubject(a,b,actors,view.models,frame);
  // A cancel can enter the armored windup while the previous shot still has
  // blend weight. Keep that previous hit out of the new spear action's lens.
  const spearClash=a.def.character_id==="polearm_z" && !a.move?.ultimateName &&
    (a.move?.move_id==="special_melee" || a.move?.spearStroke==="impale");
  if ((courtThrust(a.move) || chloeClash(a,a.move) || crimsonClash(a,a.move) || yukinoClash(a) || guitarClash(a.move)) && (!contact || a.frame<a.move.startup_ticks)) {
    resetActionCamera(c);
    return false;
  }
  if (spearClash && (a.frame<a.move.startup_ticks || (!contact && !a.struckAt?.size))) {
    resetActionCamera(c);
    return false;
  }
  if ((lilyClash(a.move) || wingCrossClash(a.move)) && (!contact || a.frame<a.move.startup_ticks)) {
    resetActionCamera(c);
    return false;
  }
  const mode = shotFor(a,contact);
  if (shot?.locked) {
    const m = a.move;
    const rushEntry = mode === "rushOrbit" && a.canceledMove?.onHitRush === m;
    // A contact hit can belong to a standalone weapon skill such as Noel's K.
    // Its linked melee attack earns a close-up on its own confirmation.
    const meleeShot = mode === "rushOrbit" || mode === "heavyStrikeFollow" || mode === "clashCloseup" || mode === "finisherCutin";
    const hit = view.models[partner.slot]?.impact;
    // A knockdown resets the victim's combo counter on the hit frame.
    const combo = mode === "rushOrbit" || partner.combo > 1 ||
      (partner.down && hit?.attackerSlot === a.slot && hit.move === m &&
        frame >= hit.frame && frame - hit.frame < 14 && hit.comboHits > 1);
    if (!meleeShot || !combo || !contactMove(m) || m.move_id.endsWith("_shot") || !(contact || rushEntry)) {
      resetActionCamera(c);
      return false;
    }
  }
  const {camera, look} = state;
  // A teleport has no intervening travel frames. Cut on the confirmed strike
  // so the camera does not fly through the wings left at the departure point.
  const warpCut=mode==="clashCloseup" && crimsonClash(a,a.move) && a.move.teleport_strike && c.mode!==mode;
  const k = snap || warpCut ? 1 : -Math.expm1(-dt*(mode ? 12 : 9));
  const floor = Math.max(view.floorBase ?? 0,Math.min(a.pos.y,(mode ? partner : b).pos.y))+.55;
  if (mode) {
    const fresh = c.weight === 0 || c.actorSlot !== a.slot;
    const hold = a.stop > 0 && mode === c.mode;
    const lockedPass = shot?.chasePass && partner.slot===b.slot;
    c.axisYaw = compose(c,mode,a,partner,camera,fresh || hold ? 1 : k,lockedPass);
    c.actorSlot = a.slot;
    c.confirmedMove = courtThrust(a.move) || chloeClash(a,a.move) || yukinoClash(a) || guitarClash(a.move) || wingCrossClash(a.move) ? a.move : null;
  } else {
    c.beat = 0;
    if (c.weight > 0) {
      focus.lerpVectors(a.pos, partner.pos, .4);
      focus.y += 1.03;
      c.center.lerp(focus, Math.min(1, k * 1.4));
    }
  }
  c.mode = mode;
  c.weight = mix(c.weight, mode ? 1 : 0,k);
  if (!mode && c.weight < .025) c.weight = 0;
  if (!c.weight) return false;
  c.floor = floor;
  const clipFn = shot?.clip ?? (view.clipCamera ??= view.clip.bind(view));
  let yaw = c.yaw;
  let clear = clearance(c.center,yaw,c.radius,c.lift,floor,clipFn);
  const dist = Math.hypot(c.radius,Math.max(c.lift,floor-c.center.y));
  if (clear < (crimsonClash(a,a.move) ? dist-.55 : Math.min(dist,1.55))) {
    const mirror = 2*c.axisYaw-yaw;
    const alternate = clearance(c.center,mirror,c.radius,c.lift,floor,clipFn);
    if (alternate > clear) { yaw=mirror; clear=alternate; }
    if (clear <= .18) {
      // The clash midpoint itself can be inside cover on a long-range cast.
      resetActionCamera(c);
      return false;
    }
  }
  const scale = clear < dist ? Math.max(0,clear-.18)/dist : 1, w = c.weight;
  offset.subVectors(camera.position,c.center);
  const fromYaw = Math.atan2(offset.x,offset.z);
  yaw = fromYaw + angleDelta(fromYaw,yaw)*w;
  const radius = mix(Math.hypot(offset.x,offset.z), c.radius*scale, w);
  const lift = mix(offset.y,Math.max(c.lift,floor-c.center.y)*scale,w);
  // Clip the arc itself too. Two clear endpoints can have a wall between them.
  const travel = clearance(c.center,yaw,radius,lift,floor,clipFn);
  const arcLength = Math.hypot(radius,Math.max(lift,floor-c.center.y));
  c.eye.copy(c.center).addScaledVector(offset,travel < arcLength-1e-6 ? Math.max(0,travel-.18) : travel);
  c.eye.y = Math.max(floor,c.eye.y);
  c.aim.lerpVectors(look,c.center,w);
  c.roll = view.motionStyle === "steady" ? 0 : c.bank*w*(view.motionStyle === "light" ? .08 : 1);
  c.fov = mix(camera.fov,c.field,w);
  return true;
}

export function applyActionCamera(lens, c) {
  lens.position.copy(c.eye);
  lens.lookAt(c.aim);
  lens.rotateZ(c.roll);
  lens.fov = c.fov;
  lens.updateProjectionMatrix();
  lens.updateMatrixWorld();
}

function insideGuard(lens, target, safeX, safeY) {
  guardView.copy(target).applyMatrix4(lens.matrixWorldInverse);
  if (guardView.z >= -.25) return false;
  guardNdc.copy(target).project(lens);
  return Math.abs(guardNdc.x) <= safeX && Math.abs(guardNdc.y) <= safeY && Math.abs(guardNdc.z) < .999;
}

export function targetInFrame(lens, b, safeX = .84, safeY = .80) {
  if (!b || b.dead) return true;
  guardChest.set(b.pos.x, b.pos.y + 1, b.pos.z);
  return insideGuard(lens, guardChest, safeX, safeY);
}

export function limitBattlePitch(lens) {
  guardEuler.setFromQuaternion(lens.quaternion, "YXZ");
  const pitch = MathUtils.clamp(guardEuler.x, minBattlePitch, maxBattlePitch);
  if (pitch !== guardEuler.x) {
    guardEuler.x = pitch;
    lens.quaternion.setFromEuler(guardEuler);
    lens.updateMatrixWorld();
  }
}

// During a crossup the target can reach the old eye before the boom has
// turned. Make room *behind both fighters* along the existing boom bearing.
function clearLockEye(lens, chest, anchor, clip, minPitch, weight, paddingStep) {
  const halfHeight = 1 / lens.projectionMatrix.elements[5];
  const maxUpSlope = Math.tan(maxBattlePitch + Math.atan(.60*halfHeight));
  const maxDownSlope = Math.tan(-minPitch + Math.atan(.40*halfHeight));
  const eye = lens.position;
  guardNudge.subVectors(eye,anchor).y = 0;
  const radius = guardNudge.length();
  if (radius < .001) guardNudge.set(0,0,1).applyQuaternion(lens.quaternion).setY(0);
  guardNudge.normalize();
  const dx = chest.x-anchor.x, dz = chest.z-anchor.z;
  const behind = dx*guardNudge.x + dz*guardNudge.z;
  const depth = radius - behind;
  const side = Math.abs(dx*guardNudge.z - dz*guardNudge.x);
  const height = chest.y-eye.y;
  const elevation = chest.y-anchor.y;
  const nearClearance = 1.4 + 5*MathUtils.smoothstep(behind,-1,3.5)*MathUtils.smoothstep(elevation,-4,0);
  const lateralClearance = MathUtils.smoothstep(behind,-2,2)*side/(.78*halfHeight*lens.aspect);
  const pitchClearance = height >= 0 ? height/maxUpSlope : -height/maxDownSlope;
  // An overhead lock can occupy the upper edge while the pilot fills the
  // foreground. Reserve the full vertical field for this pair.
  // Lateral padding can grow as the boom turns after stagger. Keep near-plane
  // and vertical clearance immediate when either fighter passes the eye.
  const padding = Math.max(nearClearance,Math.min(14,lateralClearance));
  const minDepth = Math.max(1.4,Math.min(padding,depth+paddingStep), elevation/(1.78*halfHeight), pitchClearance);
  if (depth >= minDepth) return;
  eye.addScaledVector(guardNudge,(minDepth-depth)*weight);
  if (clipCameraEye(eye,anchor,clip)) {
    const gap = Math.hypot(eye.x-chest.x,eye.z-chest.z);
    eye.y = MathUtils.clamp(eye.y, chest.y-gap*maxUpSlope, chest.y+gap*maxDownSlope);
    clipCameraEye(eye,anchor,clip);
  }
}

export function aimLock(lens, chest, tracked, anchor, clip, clearance, previous, dt, easePass=false, orbitStep=0, paddingStep=Infinity) {
  const gap = Math.hypot(chest.x-anchor.x, chest.z-anchor.z);
  const descent = Math.atan2(Math.max(0,anchor.y-chest.y), Math.max(1,gap));
  const minPitch = minBattlePitch - Math.min(32*radians,descent);
  // When a held overhead shot resumes, its current pitch can still see the
  // target. Extend the boom as the lens levels out, rather than in one tick.
  const previousPitch = easePass && previous ? guardEuler.setFromQuaternion(previous,"YXZ").x : minPitch;
  const clearPitch = Math.min(minPitch,previousPitch);
  if (clearance) clearLockEye(lens,chest,anchor,clip,clearPitch,clearance,paddingStep);
  const halfHeight = 1 / lens.projectionMatrix.elements[5];
  const slope = .16 * Math.min(1,lens.aspect) * halfHeight;
  const radius = lens.position.distanceTo(chest) * slope / Math.hypot(1,slope);
  guardTo.subVectors(tracked,chest).clampLength(0,radius).add(chest);
  const eye = lens.position;
  const targetYaw = Math.atan2(eye.x-guardTo.x, eye.z-guardTo.z);
  const pilotYaw = Math.atan2(eye.x-anchor.x, eye.z-anchor.z);
  const realYaw = Math.atan2(eye.x-chest.x, eye.z-chest.z);
  const halfWidth = halfHeight * lens.aspect;
  // At similar heights keep a crossing lock in the central tracking window.
  // Steep views need more lateral separation to see past the pilot's body.
  const level = easePass ? (1-MathUtils.smoothstep(Math.abs(chest.y-anchor.y)/Math.max(1,gap),.4,.9)) *
    (1-MathUtils.smoothstep(Math.abs(previousPitch),.75,1)) : 0;
  const safeX = mix(.78,.21,level);
  const yawMargin = MathUtils.clamp(Math.abs(angleDelta(realYaw,pilotYaw))*.52, Math.atan(.21*halfWidth), Math.atan(mix(.58,.21,level)*halfWidth));
  const pairYaw = targetYaw + angleDelta(targetYaw,pilotYaw)*.55;
  const yaw = realYaw + MathUtils.clamp(angleDelta(realYaw,pairYaw),-yawMargin,yawMargin);
  // In the ordinary chase the target sits about a quarter of the way down the
  // screen and the pilot occupies the lower half. At contact the two bearings
  // converge; share the available height instead of cutting to a shoulder.
  const x = Math.sin(yaw), z = Math.cos(yaw);
  const pitchAt = p => Math.atan2(p.y-eye.y, (eye.x-p.x)*x + (eye.z-p.z)*z);
  const targetPitch = pitchAt(guardTo), pilotPitch = pitchAt(anchor);
  const pitch = (pilotPitch + Math.atan(.42*halfHeight) + targetPitch - Math.atan(.48*halfHeight))*.5;
  const realPitch = pitchAt(chest);
  const framedPitch = MathUtils.clamp(pitch,realPitch-Math.atan(.60*halfHeight),realPitch+Math.atan(.62*halfHeight));
  guardEuler.set(MathUtils.clamp(framedPitch,minPitch,maxBattlePitch), yaw, 0, "YXZ");
  lens.quaternion.setFromEuler(guardEuler);
  const gapAngle = previous ? previous.angleTo(lens.quaternion) : 0;
  // Catch up progressively as the error grows, before the target reaches
  // the edge and would otherwise require an immediate framing correction.
  const maxTurn = easePass ? Math.max(orbitStep,135*radians*dt,
    Math.min(420*radians*dt,gapAngle*-Math.expm1(-dt*15))) : 260*radians*dt;
  if (previous && gapAngle > maxTurn) {
    guardQuat.copy(lens.quaternion);
    lens.quaternion.copy(previous).rotateTowards(guardQuat,maxTurn);
    guardEuler.setFromQuaternion(lens.quaternion,"YXZ");
    // A pass can finish a steep dive in the middle of a hit hold. Ease out
    // of its former pitch while the boom returns to ordinary chase height.
    const transitionMin = easePass ? minBattlePitch-32*radians : minPitch;
    guardEuler.set(MathUtils.clamp(guardEuler.x,transitionMin,maxBattlePitch),guardEuler.y,0,"YXZ");
    lens.quaternion.setFromEuler(guardEuler);
    // An actual warp can leave the previous frustum in one simulation tick.
    // A continuous pass can use the slower turn while both fighters fit.
    lens.updateMatrixWorld();
    if (!insideGuard(lens,chest,safeX,.65) || (!easePass && !insideGuard(lens,anchor,.85,.92))) {
      // When the lock just reaches a margin, turn only enough to fit it
      // again. Keep a direct cut available for a true rear warp.
      limitedAim.copy(lens.quaternion);
      const alreadyVisible = insideGuard(lens,chest,.78,.65);
      lens.quaternion.copy(guardQuat);
      if (easePass && gapAngle<Math.PI/3) {
        let outside=0, inside=1;
        for (let i=0;i<6;i++) {
          const t=(outside+inside)*.5;
          lens.quaternion.slerpQuaternions(limitedAim,guardQuat,t);
          lens.updateMatrixWorld();
          if (insideGuard(lens,chest,alreadyVisible ? safeX : .78,.65)) inside=t;
          else outside=t;
        }
        lens.quaternion.slerpQuaternions(limitedAim,guardQuat,inside);
        if (alreadyVisible) {
          guardQuat.copy(lens.quaternion);
          lens.quaternion.copy(previous).rotateTowards(guardQuat,Math.max(maxTurn,420*radians*dt));
        }
      }
    }
  }
}

// Re-aim (or nudge away from coincident points) only when the locked opponent's
// chest leaves the safe frustum bounds. Fast no-op when already cleanly framed.
export function ensureTargetVisible(lens, a, b, opts = {}) {
  if (!b || b.dead || !a?.lock) return false;
  const safeX = opts.safeX ?? .84, safeY = opts.safeY ?? .80;
  guardChest.set(b.pos.x, b.pos.y + 1, b.pos.z);
  if (insideGuard(lens, guardChest, safeX, safeY)) return false;

  if (a !== b && lens.position.distanceToSquared(guardChest) < .25) {
    guardNudge.set(a.pos.x - b.pos.x, 0, a.pos.z - b.pos.z);
    if (guardNudge.lengthSq() < .001) {
      guardNudge.set(0, 0, 1).applyQuaternion(lens.quaternion);
    }
    guardNudge.y = 0;
    guardNudge.normalize();
    const clear = opts.clip ? opts.clip(guardChest, guardNudge, 2.2) : 2.2;
    lens.position.copy(guardChest).addScaledVector(guardNudge, Math.max(0, clear - .18));
    if (opts.floor !== undefined) lens.position.y = Math.max(opts.floor, lens.position.y);
    if (opts.anchor && opts.clip) clipCameraEye(lens.position, opts.anchor, opts.clip);
  }

  guardTo.subVectors(guardChest, lens.position);
  const dist = guardTo.length() || 1;
  const targetYaw = Math.atan2(-guardTo.x, -guardTo.z);
  const targetPitch = MathUtils.clamp(Math.asin(MathUtils.clamp(guardTo.y / dist, -1, 1)), minBattlePitch, maxBattlePitch);

  guardEuler.setFromQuaternion(lens.quaternion, "YXZ");
  const maxRoll = opts.maxRoll ?? 3.5 * radians;
  const roll = maxRoll <= 0 ? 0 : MathUtils.clamp(guardEuler.z, -maxRoll, maxRoll);
  const halfFov = .5 * lens.fov * radians;
  const tanHalfY = Math.tan(halfFov), tanHalfX = tanHalfY * lens.aspect;
  const maxYawOff = Math.atan(safeX * tanHalfX) * .88;
  const maxPitchOff = Math.atan(safeY * tanHalfY) * .88;

  const dYaw = angleDelta(guardEuler.y, targetYaw);
  const minYaw = Math.abs(dYaw) <= maxYawOff ? guardEuler.y : targetYaw - Math.sign(dYaw) * maxYawOff;
  const dPitch = targetPitch - guardEuler.x;
  const minPitch = MathUtils.clamp(
    Math.abs(dPitch) <= maxPitchOff ? guardEuler.x : targetPitch - Math.sign(dPitch) * maxPitchOff,
    minBattlePitch, maxBattlePitch,
  );

  for (const frac of [0, .5, 1]) {
    guardEuler.set(mix(minPitch, targetPitch, frac), minYaw + angleDelta(minYaw, targetYaw) * frac, roll, "YXZ");
    guardQuat.setFromEuler(guardEuler);
    lens.quaternion.copy(guardQuat);
    lens.updateMatrixWorld();
    if (insideGuard(lens, guardChest, safeX, safeY)) return true;
  }
  return true;
}

// The chase lens continues to track the player beneath these editorial cuts.
// Switching back at SORTIE keeps input axes independent of the portrait.
export function heroBeat(actor, frame, sortieAt, burst, reduced) {
  if (reduced || actor.dead) return null;
  if (burst) {
    const age = 48 - burst.remaining;
    return age < 15 && burst.casts.some(c => c.slot === actor.slot)
      ? {kind:"burst", age, light:.74+.26*Math.sin(Math.PI*age/15)} : null;
  }
  if (actor.move && actor.move === actor.ultimate && actor.frame < Math.min(10, actor.move.startup_ticks))
    return {kind:"ultimate", age:actor.frame, light:.95};
  const age = frame - sortieAt;
  if (age >= 0 && age < SORTIE_READY_TICKS) return {kind:"sortie", age,
    light:.75+.25*MathUtils.smoothstep(age,0,12)};
  return null;
}
