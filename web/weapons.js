import {damageCover,damageCoverInRadius} from "./cover-damage.js";
import {PHANTOM_TICKS,harmonicaLanes,harmonicaPort} from "./sylvie.js";
import { MEPE_TICKS, vsbrPorts } from "./noel.js";
import { rushClonesPresent } from "./noel-rush.js";
import { Vector3 } from "three";
import {bodyEntry, diskTouches, impactSurface, projectileClearance, sphericalTargetEntry} from "./projectile-contact.js";
import { launchOrbitArm, launchParts, advancePart, launchHorizon, advanceHorizon } from "./chloe-weapons.js";
import { startBarrage, advanceBarrage, castStarCrown, castField, advanceField, wardCenter, wardBolt, wardBeamDistance } from "./court-magic.js";
import {beamStep, beamReach, heatCover, beamTouchesBody, detachedBeam, slideBeamTail} from "./beam-flight.js";
import { fingerPort, spectrumPorts } from "./melody.js";
import { launchDuet, advancePick, advanceNet, advanceDome } from "./suzune-weapons.js";
import { hoverStep } from "./hover-flight.js";
import { deploySpiritSword, spiritSwordPoint, confirmSpiritSword } from "./volta-sword.js";
import { projectileShape,placeColumnContact } from "./bolt-shape.js";
import { burstDelay, beamSweepProgress } from "./move-style.js";
import { keepInsideArena } from "./arena-collision.js";
import { torsoDrop } from "./impact-timing.js";
import { v, canAimAt, isMelee, clamp, yellowLock, lockBroken } from "./combat.js";
const up = new Vector3(0, 1, 0),
  rad = Math.PI / 180;
const eye = (a) => a.pos.clone().addScaledVector(up, 1);
function muzzle(w, a, side = 0, height = 1.19, reach = .62) {
  const start = eye(a),
    offset = a.face.clone().multiplyScalar(reach);
  offset.x += a.face.z * side;
  offset.z -= a.face.x * side;
  offset.y += height - 1;
  const length = offset.length();
  offset.normalize();
  const clear = w.terrain.clip?.(start, offset, length) ?? length;
  return start.addScaledVector(
    offset,
    Math.max(0, Math.min(length, clear) - 0.015),
  );
}
function artsPalmPort(w,a,spread=0) {
  return muzzle(w,a,-.16+spread,1.32,.55);
}
function clearShotPort(w,a,port,radius) {
  const start=eye(a), offset=port.clone().sub(start), distance=offset.length();
  if(!distance) return port;
  offset.divideScalar(distance);
  const clear=projectileClearance(w.terrain,start,offset,distance,radius);
  return clear<distance ? port.copy(start).addScaledVector(offset,Math.max(0,clear-.001)) : port;
}
function seatProjectile(w,pos,dir,shape){
  // The centre may emerge from a port next to a wall. Retract it by the
  // missing length of the nose before the first rendered/simulated tick.
  if(shape.slices){
    const reach=Math.max(0,shape.front+shape.radius);
    const start=pos.clone().addScaledVector(dir,-reach);
    pos.copy(start).addScaledVector(dir,projectileClearance(w.terrain,start,dir,reach,shape));
  }
  const front=shape.slices ? 0 : Math.max(0,shape.front);
  if(front){
    const clearance=projectileClearance(w.terrain,pos,dir,front,shape.radius);
    if(clearance<front) pos.addScaledVector(dir,clearance-front);
  }
}
function sniperPort(w,a,m,index=0) {
  if(m.variant==="vsbrPair" || m.variant==="zoomLauncher") return muzzle(w,a,...vsbrPorts[index]);
  if(m.variant==="twinRail") return muzzle(w,a,...spectrumPorts[index+1]);
  if(m.variant==="roseSnipe") return muzzle(w,a,-.22,1.22,1.88);
  if(m.variant==="artsNeedle") return artsPalmPort(w,a);
  return muzzle(w,a);
}
export function sniperLanes(w,a,m,emitter=a,mark=null) {
  const count=m.variant==="vsbrPair" || m.variant==="twinRail" ? 2 : 1;
  return Array.from({length:count},(_,i)=>{
    const shape=projectileShape(m,boltRadius(m));
    const radius=m.variant==="roseSnipe" ? boltRadius(m) : shape.radius;
    const pos=clearShotPort(w,emitter,sniperPort(w,emitter,m,i),radius);
    const dir=mark ? mark.clone().sub(pos).normalize() : aim(a,a.castOpponent ?? a.opponent,m,pos).dir;
    seatProjectile(w,pos,dir,shape);
    const wall={},clear=projectileClearance(w.terrain,pos,dir,m.projectile_range_m,shape,wall);
    const center=pos.clone().addScaledVector(dir,clear);
    const end=clear<m.projectile_range_m || wall.box ? impactSurface(w.terrain,center,dir,shape,null,wall.box) : center;
    return {pos,dir,end};
  });
}
function beamSpacing(m,index) {
  if(m.variant==="giltRay") return .23;
  return m.beam_count > 1 ? (index/(m.beam_count-1)-.5)*(m.variant==="flankBeams" ? 7.6 : .78) : 0;
}
export function beamOrigin(w,a,m,index) {
  if (m.variant === "fullSpectrum") return muzzle(w,a,...spectrumPorts[index]);
  return muzzle(w,a,beamSpacing(m,index));
}
export function prismSightTarget(w,a,m) {
  const b=a.castOpponent ?? a.opponent, origin=beamOrigin(w,a,m,0);
  const {dir,locked}=aim(a,b,m,origin);
  const distance=locked ? Math.min(origin.distanceTo(eye(b)),m.beam_length_m) : m.beam_length_m;
  return origin.addScaledVector(dir,w.terrain.clip?.(origin,dir,distance) ?? distance);
}
const MAX_PITCH = 30 * rad;
function cancelPower(a,m) {
  return a.routedShot && m.move_id!=="main_shot" && m.move_id!=="charge_shot" ? .7 : 1;
}
const maxAimPitch = m => m.fullPitchAim || m.prismVolley ? Math.PI/2 :
  m.move_id==="main_shot" && !m.is_ashidome ? 55 * rad : MAX_PITCH;
const beamPitchFloor = m => m.beam_holds_altitude ? -Math.PI/2 : -maxAimPitch(m);
const yawOf = (d) => Math.atan2(d.x, d.z);
const pitchOf = (d) => Math.atan2(d.y, Math.hypot(d.x, d.z));
// Offsets in metres at the aim plane. Both room clients use the same five beats.
const emotionSpread = [[-1.35,.38],[.83,1.12],[0,0],[1.52,-.42],[-.58,.79]];
function direction(out, yaw, pitch) {
  return out.set(
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(yaw) * Math.cos(pitch),
  );
}
function track(dir, target, yawRate, pitchRate, minPitch = -MAX_PITCH, maxPitch = MAX_PITCH) {
  const yaw = yawOf(dir),
    pitch = pitchOf(dir);
  const desiredYaw =
    Math.hypot(target.x, target.z) > 0.001 ? yawOf(target) : yaw;
  const diff = desiredYaw - yaw;
  return direction(
    dir,
    yaw + clamp(Math.atan2(Math.sin(diff), Math.cos(diff)), -yawRate, yawRate),
    pitch +
      clamp(
        clamp(pitchOf(target), minPitch, maxPitch) - pitch,
        -pitchRate,
        pitchRate,
      ),
  );
}
// A cast remembers a position independently of permission to guide its payload.
// Scripted immediate shots have no windup and take their mark at dispatch.
function firingMark(a,b,m) {
  if (!a.lock || b.dead || !b.hp) return null;
  if (a.move === m) return a.hasAimPoint && a.castOpponent === b ? a.aimPoint : null;
  const drop = torsoDrop(b);
  return drop ? b.pos.clone().addScaledVector(up, -drop) : b.pos;
}
function aim(a, b, m, pos, funnel = null) {
  // A hovering pod can depress its barrel independently of its flight path.
  const minPitch = funnel || m.variant==="frostFanVault" ? -Math.PI/2 : beamPitchFloor(m);
  let locked, target;
  if (funnel) {
    locked = funnel.locked && !funnel.protectedCast && funnel.targetEpoch === b.trackEpoch && canAimAt(a,b,m,pos);
    target = locked ? eye(b) : funnel.lastAim.clone();
  } else {
    const casting = a.move === m;
    const committed = casting && m.aim_commit_tick != null;
    const validCast = !casting || (!a.castYellow && a.castEpoch === b.trackEpoch);
    locked = validCast && (!committed || a.hadAim) && canAimAt(a,b,m);
    const frozen = committed && m.sniperSight && a.frame>=m.aim_commit_tick && a.hadAim && !a.castYellow;
    let mark = firingMark(a,b,m);
    if (frozen) mark = a.aimPoint;
    else if (locked && !committed) mark = b.pos;
    target = mark?.clone().add(up);
  }
  const dir = target ? target.sub(pos) : a.face.clone();
  return {
    locked,
    dir: direction(
      dir,
      Math.hypot(dir.x, dir.z) > 0.001 ? yawOf(dir) : yawOf(a.face),
      clamp(pitchOf(dir), minPitch, maxAimPitch(m)),
    ),
  };
}
export function pulse(world, a, m, pos, damageScale = 1) {
  if (!m.shockwave_radius_m) return;
  world.emit("wave", a, {
    pos: pos.clone(),
    move: m,
    radius: m.shockwave_radius_m,
    color: m.visual_color,
  });
  const slam = m.variant === "dragonVaultSlam";
  const tip = slam && pos.clone().addScaledVector(a.launchDir,m.melee_hitbox_forward_m);
  for (const b of world.enemies(a)) {
    if (b.pos.distanceTo(pos) > m.shockwave_radius_m + (slam || m.wardPulse || m.variant==="moonVault" || m.variant==="crimsonDive" ? 0 : 1) || !splashVisible(world,pos,b)) continue;
    const contact = slam && b.pos.distanceTo(tip) <= m.melee_hitbox_radius_m;
    const landed = world.hit(
      a,
      b,
      contact ? m : {
        ...m,
        damage: m.shockwave_damage,
        down_value: m.shockwave_down_value,
      },
      contact ? "contact" : "wave",
      b.pos.distanceToSquared(pos) > 0.0001
        ? b.pos.clone().sub(pos)
        : undefined,
      damageScale,
    );
    if (slam && landed) {
      if (contact) a.struckAt.set(b.slot,a.frame);
      else if (b === a.castOpponent) a.waveConfirmed = true;
    }
  }
  damageCoverInRadius(world,a,pos,m.shockwave_radius_m,m.shockwave_damage*damageScale);
}
// Metres per second. A volley can fill a lane; its individual rounds still
// need a visible approach between the muzzle flash and the target.
const mainSpeed = {
  ice_orb_glow: 27, twin_blade_lightning: 33, dragon_lance_bolt: 31,
  holy_sword_bolt: 29, frost_shard_bolt: 30, rose_petal_orb: 28, vulcan_round: 35,
};
const ranged = { charge_shot: [40, .9], sub_shot: [45, .55], special_shot: [35, 1.4] };
function boltRadius(m) {
  if(m.projectile_visual_style==="rose_rocket") return .46;
  const base=m.move_id==="main_shot" ? .35 : ranged[m.move_id]?.[1] ?? .35;
  const radius=m.projectile_radius_m ?? (m.boomerang_return_ticks ? .42 : base);
  return Math.min(.88,radius*m.visual_size_scale);
}
function bolt(w, a, b, m, yaw = 0, index = 0, funnel = null, origin = null, cast = m) {
  const primary = m.move_id === "main_shot";
  const [baseSpeed] = primary ? [mainSpeed[m.projectile_visual_style] ?? 30, .35]
    : ranged[m.move_id] || [48, .35],
    speed = m.projectile_speed_mps ?? baseSpeed,
    shape = projectileShape(m,boltRadius(m)),
    pos =
      origin || funnel?.pos.clone() ||
      (m.sniperSight ? sniperPort(w,a,m,index) : null) ||
      (m.variant==="frostFanVault" ? muzzle(w,a,0,1.0,.32) : null) ||
      (m.spiritSword ? muzzle(w,a,.42,1.17,.55) : null) ||
     (m.variant==="artsNeedle" || m.variant==="emotionFlare" || m.variant==="artsCrossfire" ? artsPalmPort(w,a) : null) ||
     (m.crossedBlades ? muzzle(w,a,index ? 1.02 : -1.02,index ? 1.36 : 1.08) : null) ||
      (m.variant === "wingPulseBackflip" ? muzzle(w,a,(index<2 ? -1 : 1)*.48,1.5,-.12) : null) ||
      (m.variant === "microMissileArc" ? muzzle(w,a,(index%2 ? 1 : -1)*.59,1.62,-.09) : null) ||
      (m.variant === "roseSnipe" ? muzzle(w,a,-.22,1.22,1.88) : null) ||
      (m.projectile_visual_style==="rose_rocket" ? muzzle(w,a,-.37,1.43,1.08) : null) ||
      (m.projectile_visual_style === "cafe_note" ? muzzle(w,a,-.06,1.17,.36) : null) ||
      (m.projectile_visual_style === "pulse_needle" && primary ? muzzle(w,a,...fingerPort) : null) ||
      muzzle(w, a, m.variant === "guardSnipe" ? 0 : index % 2 && m.burst_count > 1 ? 0.23 : -0.23);
  if(!funnel && !origin) clearShotPort(w,a,pos,shape.slices ? 0 : shape.radius);
  const limb = funnel?.type === "limb";
  const podAimed = limb || (funnel?.type === "funnel" && (!m.funnel_free_roam || m.prismVolley));
  const { locked, dir } = (podAimed || funnel?.fixedDirection)
    ? {locked:!!funnel.locked,dir:funnel.dir.clone()}
    : aim(a, b, cast, pos, funnel);
  // The vault is a counter-poke. Cross just ahead of the target, even at
  // long range. The lateral cut keeps its wider cant to catch either Step.
  if (m.variant==="mirageBackflip" && locked)
    yaw=Math.sign(yaw)*Math.min(Math.abs(yaw),Math.atan2(.44,pos.distanceTo(eye(b)))/rad);
  dir.applyAxisAngle(up, yaw * rad);
  if (m.variant==="emotionFlare") {
    const [side,height]=emotionSpread[index];
    const range=locked ? Math.max(4,pos.distanceTo(eye(b))) : 18;
    direction(dir,yawOf(dir)+Math.atan2(side,range),
      clamp(pitchOf(dir)+Math.atan2(height,range),-MAX_PITCH,MAX_PITCH));
  }
  // The pair covers the lane below the vault even on a high or broken lock.
  if (m.variant === "vaultRoll" || m.variant === "mirageBackflip" || m.variant === "wingPulseBackflip" || m.variant === "frostFanVault")
    direction(dir, yawOf(dir), Math.min(locked ? -.025 : -.10, pitchOf(dir)));
  if (m.variant === "microMissileArc") {
    const pair = Math.floor(index/2);
    direction(dir, yawOf(dir), Math.min(1.15, pitchOf(dir) + (23+pair*7)*rad));
  }
  seatProjectile(w,pos,dir,shape);
  const shot = {
    type: "bolt",
    primaryContact:!funnel && a.move===m ? a.primaryContact : null,
    a,
    b,
    m,
    // Detached emitters have their own payload. Direct rounds keep their
    // firing cast's correction even after the pilot switches weapons or uses BD.
    damageScale: a.move?.move_id === m.move_id && !m.funnel_count &&
      !funnel?.type && m.variant!=="spiritThrust" && m.variant !== "pickDuet" ? cancelPower(a,m) : 1,
    pos,
    dir,
    locked,
    targetEpoch: b.trackEpoch,
    minPitch: podAimed ? -Math.PI/2 : -maxAimPitch(m),
    speed,
    fuseLeft: m.blast_ticks ? (locked ? Math.min(m.airburst_range_m, pos.distanceTo(eye(b))) : m.airburst_range_m) : Infinity,
    ...(m.projectile_visual_style==="originium_spear" && {chimeraOrigin:pos.clone()}),
    waveOrigin: m.projectile_span_m ? pos.clone() : undefined,
    ...(m.variant==="wingPulseBackflip" && {wingPulseCast:a.wingPulseCast}),
    tracerStart: m.variant === "twinRail" || m.variant === "vsbrPair" || m.variant==="harmonica" || m.variant==="harmonicaRush" ? pos.clone() : undefined,
    // Preserve the original travel range and curvature per metre. Giving a
    // slower bolt more steering time at the old rate defeats the extra dodge window.
    lifetime: m.projectile_range_m ? Math.ceil(m.projectile_range_m * 60 / speed)
      : m.boomerang_return_ticks ? m.boomerang_return_ticks * 3 + 61
      : primary ? Math.ceil(91 * 50 / speed) : 91,
    ...(m.variant==="frostFanVault" && {fanCast:a.fanCast}),
    ...(m.variant==="glissandoSpin" && {curveSide:a.travelSide}),
    turnRate: m.homing_turn_rate_rad_per_sec * (primary ? speed / 50 : 1),
    ...shape,
    age: 0,
    hit: false,
    returning: false,
    index,
  };
  if (!funnel?.quiet) w.emit("fire", a, {
    pos: pos.clone(), index, ...(m.variant==="roseSnipe" && {dir:dir.clone()}),
    move: m,
    color:
      index % 2 && m.burst_alt_visual_color[3]
        ? m.burst_alt_visual_color
        : m.visual_color,
  });
  // A pending pincer fires inside the weapon pass. Give it the same first
  // flight step as the blade dispatched before that pass on the release tick.
  if (m.variant !== "orbitBlades" || !index || update(w,shot)) w.weapons.push(shot);
  return shot;
}

function fireHarmonica(w,a,b,m,bearing) {
  for (const [i,lane] of harmonicaLanes.entries())
    bolt(w,a,b,m,Math.abs(lane)===1 ? lane*1.6 : lane*4.5,i,{...bearing,fixedDirection:true,quiet:lane!==0},clearShotPort(w,a,muzzle(w,a,...harmonicaPort(lane)),projectileShape(m,boltRadius(m)).radius));
}

export function fireVsbr(w,a,b,m,emitter=a) {
  const ports=m.variant==="vsbrPair" ? vsbrPorts : [vsbrPorts[0]];
  ports.forEach((port,i)=>{
    const pos=clearShotPort(w,emitter,muzzle(w,emitter,...port),projectileShape(m,boltRadius(m)).radius);
    const remote=emitter!==a ? {type:"escort",fixedDirection:true,locked:false,
      dir:emitter.snipeMark.clone().sub(pos).normalize()} : null;
    bolt(w,a,b,m,0,i,remote,pos);
  });
}

// Each volley keeps the bearing of the beam on its emission tick. The physical
// rounds follow the helix even after Selene stops firing or turns away.
function emitSpiral(w, beam, t) {
  const pattern=beam.m.spiralVolley;
  const axis=beam.dir.clone(), side=v(axis.z,0,-axis.x);
  if (side.lengthSq()<1e-8) side.set(beam.a.face.z,0,-beam.a.face.x);
  side.normalize();
  const rise=axis.clone().cross(side).normalize();
  // Flatten the spiral near the floor so its lower arc can skim the ground.
  const clearance=beam.pos.y-(w.terrain.floorBase ?? 0)-.15;
  rise.multiplyScalar(clamp(clearance/pattern.radius,.28,1));
  for (let i=0;i<pattern.arms;i++) {
    const round=bolt(w,beam.a,beam.b,beam.spiralRound,0,i,
      {fixedDirection:true,dir:axis,pos:beam.pos,quiet:true});
    round.helix={axis,side,rise,phase:i*2*Math.PI/pattern.arms-t*.077};
    round.damageScale=beam.damageScale;
  }
}

function helixStep(s,t) {
  const {axis,side,rise,phase}=s.helix, {radius,spin}=s.m.spiralVolley;
  const angle=phase+t*spin, next=angle+spin;
  const r0=radius*Math.min(t/10,1), r1=radius*Math.min((t+1)/10,1);
  s.dir.copy(axis).multiplyScalar(s.speed/60)
    .addScaledVector(side,r1*Math.cos(next)-r0*Math.cos(angle))
    .addScaledVector(rise,r1*Math.sin(next)-r0*Math.sin(angle));
  const distance=s.dir.length();
  s.dir.multiplyScalar(1/distance);
  return distance;
}
function blinkPath(w, a, b, m) {
  const casting = a.move === m;
  const directional = m.travel?.directionalBlink;
  const lostLock = b.dead || lockBroken(b) || yellowLock(b) || (casting && a.castYellow);
  if (lostLock && !directional) return;
  const guided = !lostLock && canAimAt(a, b, m) && (directional || Math.abs(b.pos.y-a.pos.y) <= 3.3) &&
    (!casting || a.castEpoch === b.trackEpoch);
  if (!guided && !directional && !m.travel?.forwardBlink) return;

  const origin = a.pos.clone(), gap = m.teleport_strike_gap_m;
  const heading = a.face.clone(), end = origin.clone();
  let mark, matchHeight = false;
  if (guided) {
    const towards = b.pos.clone().sub(origin).setY(0);
    const distance = towards.length();
    if (distance >= .001) heading.copy(towards).divideScalar(distance);
    else if (!directional) return;
    if (m.travel?.approach) {
      a.approachDistance = Math.max(0, distance-gap);
    } else {
      const offset = heading.clone().negate();
      if (directional) {
        // The movement axis is already in world space when the button is pressed.
        const input = casting ? a.castAxis : a.axis;
        if (input.lengthSq()) offset.copy(input).normalize();
      } else {
        const flank = m.travel?.flank || 0;
        const input = casting && a.castAxis.lengthSq() ? a.castAxis : a.axis;
        const stick = input.x*heading.z - input.z*heading.x;
        a.travelSide = Math.abs(stick) > .25 ? Math.sign(stick) : (Math.sign(flank) || 1);
        offset.applyAxisAngle(up, -a.travelSide*Math.abs(flank));
      }
      mark = b.pos.clone();
      end.add(towards).addScaledVector(offset, gap);
    }
  } else if (directional) {
    const input = casting ? a.castAxis : a.axis;
    if (input.lengthSq()) heading.copy(input).normalize();
    end.addScaledVector(heading,m.max_distance_m);
  } else {
    // Green lock or broken guidance commits the slash to its startup bearing.
    // The target's new position must not steer either its path or its exit facing.
    if (casting && a.castBearing.lengthSq()) heading.copy(a.castBearing);
    const lastAim = casting ? a.aimPoint : b.pos;
    const distance = a.lock ? Math.max(0, Math.hypot(lastAim.x-origin.x,lastAim.z-origin.z)-gap) : m.max_distance_m;
    end.addScaledVector(heading, Math.min(m.max_distance_m, distance));
  }
  if (m.travel?.approach) return;
  const intended = end.clone();
  w.terrain.slide?.(origin,end);
  if (end.distanceToSquared(intended)>.000001) mark=null;
  keepInsideArena(end,w.stage.arena_radius || w.stage.radius);
  if (directional && guided && mark) {
    const level=end.clone(); end.y=b.pos.y;
    w.terrain.slide?.(level,end);
    end.y=Math.max(end.y,w.terrain.height?.(end,level) ?? 0);
    matchHeight=true;
  }
  if (guided) heading.copy(b.pos).sub(end).setY(0).normalize();
  const path={origin,end,mark,heading,matchHeight};
  if (mark) {
    const dx=origin.x-mark.x, dz=origin.z-mark.z;
    path.radius=Math.hypot(dx,dz);
    path.endRadius=Math.hypot(end.x-mark.x,end.z-mark.z);
    path.bearing=Math.atan2(dz,dx);
    const turn=Math.atan2(end.z-mark.z,end.x-mark.x)-path.bearing;
    path.turn=Math.atan2(Math.sin(turn),Math.cos(turn));
  }
  return path;
}

// Close on the locked point first, then sweep around its near side. Linear
// interpolation through the opponent would still flip the defender's bearing.
export function advanceBlink(w,a,b,m,t) {
  if (!a.blinkPath) {
    a.blinkPath=blinkPath(w,a,b,m) || {miss:true};
    a.spendMove();
  }
  const path=a.blinkPath;
  if (path.miss || path.blocked) return;
  const next=path.origin.clone().lerp(path.end,t);
  if (path.mark && Math.abs(path.turn)>.001) {
    const arcTicks=Math.abs(path.turn)/(Math.PI/18);
    // When already beside the opponent, spend the first tick circling too.
    const radial=Math.abs(path.radius-path.endRadius);
    const arc=path.endRadius*Math.abs(path.turn);
    const split=Math.max(0,Math.min(radial/(radial+arc),1-arcTicks/m.blinkTravelTicks));
    const radius=path.radius+(path.endRadius-path.radius)*(split>0 ? Math.min(1,t/split) : 1);
    const angle=path.bearing+path.turn*Math.max(0,(t-split)/(1-split));
    next.x=path.mark.x+radius*Math.cos(angle);
    next.z=path.mark.z+radius*Math.sin(angle);
  }
  if (!path.matchHeight) next.y=a.pos.y;
  const wanted=next.clone();
  w.terrain.slide?.(a.pos,next);
  keepInsideArena(next,w.stage.arena_radius || w.stage.radius);
  path.blocked=next.distanceToSquared(wanted)>.000001;
  a.pos.copy(next);
  a.vel.x=a.vel.z=0;
  if (path.matchHeight) a.vel.y=0;
}

function teleportStrike(w,a,b,m) {
  const inFlight=a.move===m && a.blinkPath;
  const path=inFlight || blinkPath(w,a,b,m);
  if (!path || path.miss) return;
  // Direct dispatch (previews) has no preceding simulation frames.
  if (!inFlight) a.pos.copy(path.end);
  if (path.heading.lengthSq()) a.face.copy(path.heading);
  a.launchDir.copy(a.face);
  a.vel.x=a.vel.z=0;
  w.emit("warp",a,{pos:path.origin,end:a.pos.clone(),move:m,color:m.visual_color});
}
// The four ports spring out in the plane normal to the marked firing line.
function openPrismPort(w,s,t) {
  const {a,b,m}=s;
  const spread=Math.min(1,(t+1)/m.prism_snap_ticks);
  s.pos.lerpVectors(s.origin,s.port,.38+.62*spread);
  s.dir.subVectors(s.lastAim,s.pos);
  const distance=s.dir.length();
  s.dir.normalize();
  s.sightLength=w.terrain.clip?.(s.pos,s.dir,distance) ?? distance;
  if (t===m.prism_snap_ticks) {
    bolt(w,a,b,{...m,damage:m.funnel_shot_damage},0,s.slot,s);
    s.prismFired=true;
  }
}
function advanceCrystalWing(w,s,t) {
  const {a,b,m,wingAxis}=s, {deploy,pairGap,fold}=m.wingArray;
  const pair=Math.floor(s.slot/2), side=s.slot%2 ? 1 : -1;
  const first=deploy+pair*pairGap, last=first+(m.funnel_volley_count-1)*m.funnel_volley_interval_ticks;
  const phase=clamp(Math.min((t+1)/deploy,(last+fold-t)/fold),0,1);
  const open=phase*phase*(3-2*phase);
  const width=side*(.30+open*(1.12+.82*pair));
  const back=-.32-open*(.44+.18*pair);
  const next=a.pos.clone().addScaledVector(wingAxis,back);
  next.x+=wingAxis.z*width;
  next.z-=wingAxis.x*width;
  next.y+=1.46+open*(1.45-.43*pair)+.30*Math.sin(Math.PI*phase);
  hoverStep(w.terrain,s.pos,next,.75);
  // Only a live lock supplies movement to lead. lastAim already holds the
  // previous firing solution if the target broke guidance on this tick.
  if (s.locked) {
    const lead=Math.min(.12,s.pos.distanceTo(s.lastAim)/s.round.projectile_speed_mps);
    s.lastAim.add(b.vel.clone().setY(0).multiplyScalar(lead).clampLength(0,1.8));
  }
  const bearing=s.lastAim.clone().sub(s.pos);
  if (bearing.lengthSq()>1e-8) s.dir.copy(bearing).normalize();
  if (t>=first && t<=last && (t-first)%m.funnel_volley_interval_ticks===0) {
    s.lastFiredAt=t;
    bolt(w,a,b,s.round,0,s.slot,s);
    s.fired++;
  }
  return t<last+fold;
}
function deployFunnels(w,a,b,m) {
  if (m.funnel_orbit_guard)
    w.weapons=w.weapons.filter(s=>!(s.type==="funnel" && s.a===a && s.m.funnel_orbit_guard));
  const casting = a.move === m;
  const targetEpoch = casting ? a.castEpoch : b.trackEpoch;
  const protectedCast = casting ? a.castYellow : yellowLock(b);
  const locked = !protectedCast && targetEpoch === b.trackEpoch && canAimAt(a,b,m) &&
    (!(m.prismVolley || m.wingArray) || a.opponent===b);
  const mark = locked ? b.pos : firingMark(a,b,m);
  const origin = eye(a);
  const lastAim = mark
    ? mark.clone().add(up)
    : origin.clone().addScaledVector(a.face,20);
  const wingAxis=m.wingArray && lastAim.clone().sub(origin).setY(0).normalize();
  if (wingAxis && !wingAxis.lengthSq()) wingAxis.copy(a.face);
  const round=m.wingArray && {...m,...m.wingArray.round,damage:m.funnel_shot_damage};
  for (let i=0;i<m.funnel_count;i++) {
    const angle=i/m.funnel_count*Math.PI*2;
    let port,driftDir;
    if (m.prismVolley) {
      const facing=lastAim.clone().sub(origin).setY(0).normalize();
      if (!facing.lengthSq()) facing.copy(a.face);
      driftDir=facing.clone().applyAxisAngle(up,i%2 ? (i===1 ? .68 : -.68) : 0);
      const offset=v(facing.z*2.1*Math.cos(angle),.50+1.14*Math.sin(angle),-facing.x*2.1*Math.cos(angle));
      const length=offset.length();
      offset.normalize();
      port=origin.clone().addScaledVector(offset,Math.max(0,(w.terrain.clip?.(origin,offset,length) ?? length)-.02));
    }
    w.weapons.push({
      port, driftDir, wingAxis, round, type:"funnel", a,b,m, locked, targetEpoch, protectedCast, lastAim:lastAim.clone(),
      pos:origin.clone(), origin, angle, slot:i, age:0, fired:0,
      dir:a.face.clone().applyAxisAngle(up,Math.sin(angle)*m.funnel_cone_half_angle_deg*rad),
    });
  }
}
export function freezeChimeraRay(w,a,b,m) {
  const radius=boltRadius(m),pos=clearShotPort(w,a,artsPalmPort(w,a),radius), {dir}=aim(a,b,m,pos);
  const length=projectileClearance(w.terrain,pos,dir,m.projectile_range_m,radius);
  const ray={pos,dir,end:pos.clone().addScaledVector(dir,length)};
  if (m.variant==="chimeraFan") {
    ray.fan=[-.32,0,.32].map(angle=>{
      const lane=dir.clone().applyAxisAngle(up,angle);
      const range=projectileClearance(w.terrain,pos,lane,m.projectile_range_m,radius);
      return {dir:lane,end:pos.clone().addScaledVector(lane,range)};
    });
  }
  return ray;
}
function fireSpiritVolley(w,a,b,m,second) {
  if (m.variant==="artsCrossfire") {
    for (let i=0;i<4;i++) bolt(w,a,b,m,[-4.5,-.8,.8,4.5][i],i+(second?4:0));
    return;
  }
  // Only a second volley with a live sight takes a new mark.
  const cast=second && a.hadAim && !a.castYellow && canAimAt(a,b,m) ? {...m} : m;
  for (let i=0;i<4;i++) {
    const lane=i-1.5, index=second?i+4:i;
    const origin=clearShotPort(w,a,artsPalmPort(w,a,lane*(second?.04:.08)),projectileShape(m,boltRadius(m)).radius);
    const payload=index===7 ? {...m,down_value:100} : m;
    bolt(w,a,b,payload,lane*(second?.18:.70),index,null,origin,cast);
  }
}
export function dispatch(w, a, b, m) {
  if (m.variant==="spiritBurst" || m.variant==="artsCrossfire") {
    fireSpiritVolley(w,a,b,m,false);
    w.weapons.push({type:"pending",a,b,m,pos:eye(a),age:0,dueFrame:a.frame+12});
    return;
  }
  if (m.chimeraCast) {
    const ray=a.chimeraRay ?? freezeChimeraRay(w,a,b,m);
    for(const lane of ray.fan ?? [ray])
      bolt(w,a,b,m,0,0,{fixedDirection:true,dir:lane.dir.clone(),locked:false},ray.pos.clone());
    return;
  }
  if (m.cloak_ticks > 0) {
    if (m.directional_dash) a.launchDir.copy(a.castAxis).normalize();
    a.cloak = m.cloak_ticks;
    a.trackEpoch++;
    w.emit("wave",a,{pos:a.pos.clone(),move:m,radius:1.7,color:m.visual_color});
    return;
  }
  if (a.cloak) {
    a.cloak = 0;
    w.emit("veilExit",a);
  }
  if (m.variant==="meridianSync") {
    a.syncTicks=m.syncDuration;
    a.ammo.special_melee.reload=0;
    w.emit("active",a,{move:m,color:m.visual_color});
    return;
  }
  if (m.variant==="meridianRecoil") {
    const pos=muzzle(w,a,0,1.10,.48), {dir}=aim(a,b,m,pos);
    const limit=m.max_distance_m;
    w.weapons.push({type:"repulseFront",a,b,m,pos:pos.clone(),origin:pos,dir,limit,speed:81,
      distance:0,radius:.25,age:0,victims:new Set(),damageScale:cancelPower(a,m)});
    w.emit("fire",a,{move:m,pos:pos.clone(),color:m.visual_color});
    return;
  }
  if (m.variant === "phantomLight") {
    a.phantomTicks=PHANTOM_TICKS;
    a.sailRushReadyAt=a.time;
    a.ammo.special_melee.reload=0;
    w.emit("active",a,{move:m,color:m.visual_color});
    return;
  }
  if (m.variant==="mirageBird") a.travelSide=Math.sign(a.castAxis.x*a.launchDir.z-a.castAxis.z*a.launchDir.x)||1;
  if (m.variant==="sailWhip") {
    a.travelSide=-Math.sign(a.castAxis.x*a.launchDir.z-a.castAxis.z*a.launchDir.x)||1;
    w.emit("active",a,{move:m,color:m.visual_color});
    return;
  }
  if (m.variant==="harmonica" || m.variant==="harmonicaRush") {
    const bearing=aim(a,b,m,muzzle(w,a,...harmonicaPort(0)));
    fireHarmonica(w,a,b,m,bearing);
    if (m.variant==="harmonicaRush") {
      for(let i=1;i<m.burst_count;i++)
        w.weapons.push({type:"pending",a,b,m,pos:eye(a),age:0,bearing,dueFrame:a.frame+i*m.burst_interval_ticks});
    }
    return;
  }
  if (m.pairedBuster) {
    for (const [i,offset] of [-.10,.10].entries()) bolt(w,a,b,m,0,i,null,clearShotPort(w,a,muzzle(w,a,-.29+offset,1.18,.79),projectileShape(m,boltRadius(m)).radius));
    return;
  }
  if (m.variant === "mepe") {
    a.mepeTicks = MEPE_TICKS;
    a.ammo.special_melee.reload = 0;
  }
  if (m.variant === "vsbrPair" || m.variant === "zoomLauncher") {
    fireVsbr(w,a,b,m);
    return;
  }
  if (m.variant === "twinRail" || m.variant === "prismChord") {
    const rails = m.variant === "twinRail";
    const angles = rails ? [0,0] : [0,-6,6];
    angles.forEach((angle,i) => {
      const origin = rails ? sniperPort(w,a,m,i) : muzzle(w,a,...fingerPort);
      bolt(w,a,b,m,angle,i,null,clearShotPort(w,a,origin,projectileShape(m,boltRadius(m)).radius));
    });
    return;
  }
  if (m.variant==="pickDuet") { launchDuet(w,a,b,m,muzzle(w,a,-.06,1.17,.36),aim); return; }
  if (m.variant==="cafeStage") { castField(w,a,b,m,aim,"cafeStage"); return; }
  if (m.variant==="minorChord") {
    for (const [i,yaw] of [0,-7,7].entries()) bolt(w,a,b,m,yaw,i);
    return;
  }
  if (m.elementField || m.variant==="blackSun" || m.variant==="meridianWell") { castField(w,a,b,m,aim); return; }
  if (m.variant==="starBall" || m.variant==="astralSweep") { startBarrage(w,a,b,m,muzzle,aim); return; }
  if (m.variant==="starCrown") { castStarCrown(w,a,b,m,muzzle(w,a),aim,bolt); return; }
  if (m.variant==="courtWard") {
    w.weapons.push({type:"ward",a,b,m,pos:wardCenter(a),dir:a.face.clone(),age:0});
    w.emit("active",a,{move:m,color:m.visual_color});
    return;
  }
  if (["relay","satellites","bindArray"].includes(m.variant)) {
    launchParts(w,a,b,m,aim);
    return;
  }
  if (m.variant === "orbitCut") return launchOrbitArm(w,a,b,m);
  if (m.variant === "horizon" || m.variant === "horizonVertical") {
    launchHorizon(w,a,b,m,aim);
    return;
  }
  if (m.applies_lock_break && m.variant !== "vaultRoll" && !m.startupLockBreak) {
    a.broken = m.lock_break_duration_ticks;
    a.trackEpoch++;
  }
  if (m.variant==="resonanceDome") {
    w.weapons.push({type:"resonanceDome",a,b,m,pos:eye(a),age:0,radius:0,victims:new Set(),
      encoreCast:m.ultimateName ? a.encoreCast : null});
    w.emit("active",a,{move:m,pos:eye(a),color:m.visual_color});
    return;
  }
  if (m.variant==="frostTempest") {
    const pos=muzzle(w,a,0,1.04,.9), {dir}=aim(a,b,m,pos);
    w.weapons.push({type:"frostTempest",a,b,m,pos,dir,age:0,radius:2.7*.48,speed:19.2,remaining:m.max_distance_m,
      bloomAt:Infinity,nextCut:new Map(),damageScale:cancelPower(a,m),
      cut:{...m,shot_push_mps:0,damage_mult_vs_frozen:1,hitstun_ticks_override:14,
        damage_correction_per_hit_pct:4,applies_freeze:true,freeze_duration_ticks:75,freeze_speed_mult:.75},
      bloom:{...m,damage:78,down_value:100}});
    w.emit("fire",a,{move:m,pos:pos.clone(),color:m.visual_color});
    return;
  }
  if (m.shockwave_at === "active_start")
    pulse(w, a, m, m.variant === "moonVault" && a.move === m ? a.moonVaultOrigin ?? a.pos : a.pos);
  if (m.shockwave_at === "ward_release")
    w.weapons.push({type:"wardCharge",a,b,m,pos:a.pos.clone(),age:0,dueFrame:a.frame+m.wardChargeTicks});
  if (m.shockwave_at === "landing" && m.variant !== "dragonVaultSlam") a.pendingLanding = m;
  if (m.triggers_mecha_form_toggle) {
    a.transform(!a.form);
    w.emit("form", a);
    return;
  }
  if (m.directional_dash) {
    if (m.crossedBlades) {
      // Fixed inward cant carries the two paths past one another even on green lock.
      for (let index=0;index<m.burst_count;index++)
        w.weapons.push({type:"pending",a,b,m,pos:eye(a),age:0,index,
          dueFrame:a.frame+Math.floor(m.active_ticks/2),yaw:index ? -5 : 5});
    }
    if (m.dash_direction_mode === "vault") {
      a.travelSide = Math.sign(a.castAxis.x*a.face.z - a.castAxis.z*a.face.x) || 1;
      a.passRise = (w.terrain.floorBase ?? 0) - a.pos.y;
    }
    if (m.dash_direction_mode === "lateral") {
      const lateral = a.castAxis.x*a.face.z - a.castAxis.z*a.face.x;
      a.travelSide = lateral > .20 ? 1 : -1;
      a.launchDir.set(a.face.z,0,-a.face.x).multiplyScalar(a.travelSide);
      if (m.variant==="runicSwordSalvo") {
        for (let index=0;index<m.burst_count;index++)
          w.weapons.push({type:"hoverSword",a,b,m,index,pos:eye(a),dir:a.face.clone(),age:0,
            dueFrame:a.frame+m.hover_ticks+index*m.burst_interval_ticks});
      } else if (!m.crossedBlades && !m.whipSweepDeg) w.weapons.push({type:"pending", a,b,m, pos:eye(a), age:0,
        dueFrame:a.frame+Math.floor(m.active_ticks/2), yaw:0, index:0});
    }
    if (m.dash_direction_mode === "back") {
      if (m.variant === "wingPulseBackflip") {
        // The inside pair brackets the sightline. The outside pair covers a lateral dodge.
        for (const [index,lane] of [-1.5,-.25,.25,1.5].entries())
          w.weapons.push({type:"pending",a,b,m,pos:eye(a),age:0,index,
            dueFrame:a.frame+Math.floor((m.active_ticks-1)/2),yaw:lane*m.burst_spread_angle_deg});
      }
      if (m.variant === "frostFanVault") {
        w.weapons.push({type:"pending",a,b,m,pos:eye(a),age:0,dueFrame:a.frame+Math.floor(m.active_ticks/2)});
      }
      if (m.variant === "vaultRoll") {
        for (const [index,side] of [-1,1].entries())
          w.weapons.push({type:"pending",a,b,m,pos:eye(a),age:0,index,
            dueFrame:a.frame+Math.floor(m.active_ticks/2),yaw:side*m.burst_spread_angle_deg/2});
      }
      // Retreat is relative to a valid lock, even when the body was facing away.
      if (
        canAimAt(a, b, m) &&
        (a.move !== m || (!a.castYellow && a.castEpoch === b.trackEpoch))
      ) {
        const away = a.pos.clone().sub(b.pos).setY(0);
        if (away.lengthSq()) a.launchDir.copy(away.normalize());
        else a.launchDir.negate();
      } else a.launchDir.negate();
    }
    // A quick direction tap still steers the dash after startup. Moves with
    // a committed heading also keep that tap if the stick changes direction.
    const committed = m.variant === "wingWeave" || m.variant === "crimsonStep" ||
      (a.move === m && a.canceledMove?.meleeBranch);
    const inputDir = committed || (a.move === m && !a.axis.lengthSq()) ? a.castAxis : a.axis;
    if (m.dash_direction_mode === "input" && inputDir.lengthSq())
      a.launchDir.copy(inputDir).normalize();
    else if (m.places_trap && a.def.character_id === "knight_x") {
      if (a.castAxis.lengthSq()) a.launchDir.copy(a.castAxis).normalize();
      else if (a.castBearing.lengthSq()) a.launchDir.copy(a.castBearing).negate();
      else a.launchDir.copy(a.face).negate();
    }
    if (m.variant === "moonVault") {
      const bearing = a.castBearing.lengthSq() ? a.castBearing : a.face;
      const forward = inputDir.dot(bearing);
      const side = inputDir.x*bearing.z - inputDir.z*bearing.x;
      a.moonVaultPath = "flip";
      if (Math.abs(forward) >= .35 && Math.abs(forward) >= Math.abs(side)) {
        a.moonVaultPath = forward > 0 ? "rise" : "dive";
        if (forward > 0) a.launchDir.set(0,0,0);
        else a.launchDir.copy(bearing).negate();
      } else if (Math.abs(side) >= .35) {
        a.launchDir.set(bearing.z,0,-bearing.x).multiplyScalar(Math.sign(side));
      }
    }
    if (m.dash_direction_mode === "back" && m.travel?.arc) {
      const side = inputDir.x*a.launchDir.z - inputDir.z*a.launchDir.x;
      a.travelSide = Math.abs(side) > .25 ? Math.sign(side*m.travel.arc) : 1;
    }
    // Bank around the near shoulder when a straight dash would cross the
    // locked fighter. Keep the original exit, stick direction and range.
    if (m.travel && !m.stop_on_contact && !m.travel.arc && !m.travel.weave && !m.travel.spiral &&
        (m.dash_direction_mode==="forward" || m.dash_direction_mode==="input") &&
        a.castRed && a.castEpoch===b.trackEpoch && !yellowLock(b)) {
      const dx=b.pos.x-a.pos.x, dz=b.pos.z-a.pos.z;
      const along=dx*a.launchDir.x+dz*a.launchDir.z;
      const across=dx*a.launchDir.z-dz*a.launchDir.x;
      const clearance=m.variant==="moonVault" ? 1.8 : 1.4;
      if (along>0 && along<m.dash_distance_m && Math.abs(across)<clearance)
        a.passArc=(across>0 ? -1 : 1)*(clearance-Math.abs(across));
    }
  }
  if (m.teleport_strike) teleportStrike(w, a, b, m);
  w.emit("active", a, { move: m, color: m.visual_color });
  if (m.frostDecoy) {
    const origin = a.pos.clone(), {armTicks,lifetime,radius} = m.frostDecoy;
    w.weapons.push({type:"frostDecoy", a,b,m, origin, pos:origin, dir:a.face.clone(),
      armTicks,lifetime,radius,age:0});
  }
  if (m.places_trap)
    w.weapons.push({
      type: "trap",
      a,
      b,
      m,
      pos: a.pos.clone(),
      age: 0,
      radius: m.trap_radius_m,
    });
  if (m.funnel_count) deployFunnels(w,a,b,m);
  if (m.directional_dash || m.funnel_count || m.places_trap || isMelee(m) || m.variant === "pressure")
    return;
  if (m.spiritSword) {
    const blade={...m,...m.spiritSword,variant:"spiritThrust",spiritSword:null};
    const port=clearShotPort(w,a,muzzle(w,a,-.42,1.29,.22),boltRadius(blade));
    const flight=bolt(w,a,b,blade,0,1,null,port,m);
    deploySpiritSword(flight);
    w.weapons.push({type:"pending",a,b,m,pos:eye(a),age:0,index:0,yaw:0,dueFrame:a.frame+5});
    return;
  }
  if (m.is_beam) {
    const coverTicks=new Map();
    const focus = m.variant === "fullSpectrum" && m.beam_tracks_target
      ? {point:a.move===m && a.hadAim ? a.aimPoint.clone().add(up) : eye(b), tick:0, tracking:true} : null;
    for (let i = 0; i < m.beam_count; i++) {
      const offset =
        (m.beam_count === 1 ? 0 : i / (m.beam_count - 1) - 0.5) *
        m.beam_spread_deg;
      const remote = m.variant === "flankBeams";
      const side = beamSpacing(m,i);
      const origin = beamOrigin(w,a,m,i);
      const { dir, locked } = aim(a, b, m, remote || m.variant==="giltRay" || m.variant==="fullSpectrum" ? origin : muzzle(w, a));
      w.weapons.push({
        type: "beam",coverTicks,primaryContact:a.move===m ? a.primaryContact : null,
        spiralRound:m.spiralVolley && {...m,is_beam:false,projectile_visual_style:"star_bead",
          projectile_speed_mps:m.spiralVolley.speed,projectile_range_m:m.beam_length_m,
          projectile_radius_m:.24,damage:m.spiralVolley.damage,down_value:m.spiralVolley.down,
          hitstun_ticks_override:9},
        damageScale: a.move === m ? cancelPower(a,m) : 1,
        a,
        b,
        m,
        pos: origin,
        base: dir.clone(),
        locked,
        focus: locked ? focus : null,
        // A sliding Gilt Ray keeps its port trained on the committed world
        // point as the beam extends, even when the casting pilot stays aloft.
        castMark: m.variant === "giltRay" && a.levelFlight?.shot === m && a.hasAimPoint
          ? a.aimPoint.clone().add(up) : null,
        targetEpoch: b.trackEpoch,
        dir,
        side,
        index:i,
        offset: offset + m.beam_sweep_from_deg,
        sweep: m.beam_converge ? -1.035 * offset : m.beam_sweep_deg,
        age: 0,
        length: 0,
        radius: m.beam_radius_m,
        nextHit: new Map(),
      });
    }
    return;
  }
  // Defensive utility with no projectile payload must never inflict phantom hitstun.
  if (!m.damage && !m.down_value && !m.applies_stun_ticks) return;
  for (let i = 0; i < m.burst_count; i++) {
    const lane = m.variant === "microMissileArc" ? (i%2 ? 1 : -1)*(1+Math.floor(i/2))
      : i - (m.burst_count - 1) / 2;
    // The Vulcan opens on the reticle even if BD cuts off the rest of its fan.
    const vulcanLane=i===m.burst_count-1 ? 0 : (i%2 ? -1 : 1)*Math.ceil(i/2);
    const yaw = (m.paceClass==="vulcan" ? vulcanLane : lane) * m.burst_spread_angle_deg;
    if (i === 0) bolt(w, a, b, m, yaw, i);
    else
      w.weapons.push({
        type: "pending",
        a,
        b,
        m,
        pos: eye(a),
        age: 0,
        dueFrame: a.frame + burstDelay(m,i),
        yaw,
        index: i,
      });
  }
}
export function visibleFrom(w, origin, target) {
  if (!w.terrain.clip) return true;
  const dir = (w.sightScratch ??= new Vector3()).subVectors(target,origin),
    distance = dir.length();
  return (
    distance < 0.001 ||
    w.terrain.clip(origin, dir.normalize(), distance) >= distance - 0.001
  );
}
function boltContact(w,s,start,enemy,limit) {
  const touch=w.boltSurfaceScratch ??= new Vector3();
  const entry=bodyEntry(start,s.dir,enemy,s,limit,touch);
  if(entry>limit) return Infinity;
  const center=(w.boltCenterScratch ??= new Vector3()).copy(start).addScaledVector(s.dir,entry);
  if(!s.slices) impactSurface(w.terrain,center,s.dir,s,enemy,null,touch);
  return visibleFrom(w,center,touch) ? entry : Infinity;
}
function guardShot(w,s,start,limit,clippedToBody=false) {
  let blocker, blockPoint, distance=limit;
  const enemies=w.enemies(s.a);
  if (!s.m.piercesGuard && !s.m.blast_ticks && s.m.shockwave_at!=="impact" && !s.waveOrigin) {
    for (const noel of enemies) {
      if (!rushClonesPresent(noel)) continue;
      for (const clone of noel.rushClones) {
        if (clone.escort && clone.role!=="guard") continue;
        const center=eye(clone), touch=w.boltGuardTouch ??= new Vector3();
        const entry=sphericalTargetEntry(start,s.dir,s,center,.70,distance,touch);
        if (entry<=distance && visibleFrom(w,start,center)) {
          blocker=noel; blockPoint=touch.clone();
          distance=entry;
        }
      }
    }
  }
  // A projection behind a pilot cannot absorb a shot that reaches the pilot first.
  if (blocker && !clippedToBody && enemies.some(enemy => {
    if (enemy.dead || !enemy.hp) return false;
    const center=eye(enemy);
    return bodyEntry(start,s.dir,enemy,s,distance)<=distance && visibleFrom(w,start,center);
  })) blocker=null;
  if (wardBolt(w,s,start,blocker ? distance : limit)) return true;
  if (!blocker) return false;
  s.pos.copy(start).addScaledVector(s.dir,distance);
  s.absorbed=true;
  const move=blocker.kit.special_melee;
  w.emit("wardImpact",blocker,{pos:blockPoint,move,color:move.visual_color});
  return true;
}
// A rifle pulse travels its entire path on release. Each reflected leg uses
// the remaining range and tests bodies, solid cover and wards in distance order.
function fireSniperRay(w,s) {
  let remaining=s.m.projectile_range_m;
  while (remaining>.001) {
    const owner=s.a, origin=s.pos.clone(), dir=s.dir;
    const floor=w.terrain.floorBase ?? 0;
    const toGround=dir.y<0 ? Math.max(0,(floor-origin.y)/dir.y) : Infinity;
    const contact={};
    const reach=Math.min(toGround,projectileClearance(w.terrain,origin,dir,remaining,s.radius,contact));
    const blocked=reach<remaining || !!contact.box;
    let nearest=reach, victim;
    for (const enemy of w.enemies(owner)) {
      if (enemy.dead || !enemy.hp || yellowLock(enemy)) continue;
      const entry=bodyEntry(origin,dir,enemy,s.radius);
      if (entry>nearest || (entry===reach && blocked)) continue;
      const head=origin.clone().addScaledVector(dir,entry);
      if (visibleFrom(w,head,impactSurface(w.terrain,head,dir,s.radius,enemy))) {nearest=entry; victim=enemy;}
    }
    const guarded=guardShot(w,s,origin,nearest,true);
    if (!guarded) s.pos.addScaledVector(dir,nearest);
    const end=!guarded && (victim || blocked) ? impactSurface(w.terrain,s.pos,dir,s.radius,victim) : s.pos.clone();
    w.emit("tracer",owner,{move:s.m,pos:origin,end,radius:s.radius,tint:s.type==="mirrorReturn" ? 0xffdf70 : 0xffc6e6});
    if (!guarded) {
      if(victim || blocked) w.emit("projectileImpact",owner,{pos:end,radius:s.radius,color:s.m.visual_color});
      if (victim) w.hit(owner,victim,s.m,"shot",dir,s.damageScale,end);
      else if (blocked) {
        w.emit("wall",owner,{pos:end,move:s.m,color:s.m.visual_color});
        damageCover(w,owner,contact.box,s.m.damage*(s.damageScale ?? 1));
      }
      return;
    }
    if (s.absorbed) return;
    remaining-=Math.max(.025,origin.distanceTo(s.pos));
  }
}
// All five ports use the same delayed aim point, including on a tick when
// the first beam to land knocks the target down and breaks its red lock.
function followSpectrum(s, t) {
  const {a, b, m, focus} = s;
  if (focus.tick !== t) {
    focus.tick = t;
    focus.tracking &&= t <= m.beam_track_ticks && s.targetEpoch === b.trackEpoch && canAimAt(a,b,m);
    if (focus.tracking) {
      const range = Math.hypot(focus.point.x-a.pos.x, focus.point.z-a.pos.z);
      const delta = eye(b).sub(focus.point).multiplyScalar(.32);
      const pitchStep = range * m.beam_track_pitch_deg_per_sec * rad / 60;
      const rise = clamp(delta.y, -pitchStep, pitchStep);
      delta.setY(0).clampLength(0, range * m.beam_track_yaw_deg_per_sec * rad / 60);
      focus.point.add(delta.setY(rise));
    }
  }
  s.locked = focus.tracking;
  if (s.locked) {
    const target = focus.point.clone().sub(s.pos);
    const yaw = Math.hypot(target.x,target.z) > .001 ? yawOf(target) : yawOf(a.face);
    direction(s.base, yaw, clamp(pitchOf(target), -MAX_PITCH, MAX_PITCH));
  }
}
function touchesBeam(s, dir, reach, target, victim) {
  return (reach.shield === null || target.clone().sub(s.pos).dot(dir) < reach.shield) &&
    beamTouchesBody(s,dir,reach.length,victim);
}
// A narrow sweep can cross an entire hurtbox between two simulation ticks.
// Test the bearing in the swept arc closest to this target, with its own cover clip.
function beamContact(w, s, reach, target, victim, sweepStep) {
  if (touchesBeam(s,s.dir,reach,target,victim)) return s.dir;
  if (!sweepStep) return null;
  const delta = yawOf(target.clone().sub(s.pos)) - yawOf(s.dir);
  const angle = clamp(Math.atan2(Math.sin(delta),Math.cos(delta)), Math.min(0,-sweepStep), Math.max(0,-sweepStep));
  if (!angle) return null;
  const dir = s.dir.clone().applyAxisAngle(up,angle);
  return touchesBeam(s,dir,beamReach(w,s,dir,s.length),target,victim) ? dir : null;
}
function hitBeam(w,s,t,reach,sweepStep) {
  const {a,m,pos}=s;
  for(const b of w.enemies(a)) {
    if(!b.hp || yellowLock(b) || s.volley?.bound.has(b) || t<(s.nextHit.get(b) ?? 0)) continue;
    const target=eye(b);
    const dir=beamContact(w,s,reach,target,b,sweepStep);
    if(!dir || !visibleFrom(w,pos,target)) continue;
    const entry=bodyEntry(pos,dir,b,s.radius);
    const point=impactSurface(w.terrain,pos.clone().addScaledVector(dir,entry),dir,s.radius,b);
    const hitMove=s.volley ? m : {...m,damage:m.beam_damage_per_tick};
    if(!w.hit(a,b,hitMove,"beam",dir,s.damageScale,point)) continue;
    if(s.primaryContact) s.primaryContact.target=b;
    s.nextHit.set(b,t+m.beam_tick_interval);
    s.volley?.bound.add(b);
    if(!s.impacted && m.shockwave_at==="impact") {
      pulse(w,a,m,b.pos,s.damageScale);
      s.impacted=true;
    }
  }
}
// Impacts sit exactly on a wall or roof plane. Test just along the ray to
// distinguish a target on its exposed side from one shielded by the solid.
export function splashVisible(world, origin, target) {
  const end=eye(target), toward=end.clone().sub(origin);
  if(toward.lengthSq()<1e-8) return true;
  return visibleFrom(world,origin.clone().addScaledVector(toward.normalize(),.001),end);
}
function roseBlast(w, shell, victim) {
  const {a,b,m} = shell, pos = shell.pos.clone();
  pos.y = Math.max(w.terrain.floorBase ?? 0, pos.y);
  w.weapons.push({ type:"blast", a, b, m, pos, damageScale:shell.damageScale, age:0, radius:.25, victims:new Set(victim ? [victim] : []) });
  w.emit("wave",a,{pos:pos.clone(), radius:m.shockwave_radius_m, color:m.visual_color, move:m});
}
function advanceTempest(w,s,t) {
  s.radius=2.7*Math.min(1,.48+s.age*.10);
  let travel=0;
  if (s.bloomAt===Infinity) {
    const step=Math.min(s.speed/60,s.remaining);
    const floor=w.terrain.floorBase ?? 0;
    const ground=s.dir.y<0 ? Math.max(0,(floor-s.pos.y)/s.dir.y) : Infinity;
    const distance=Math.min(ground,w.terrain.clip?.(s.pos,s.dir,step) ?? step);
    if (wardBeamDistance(w,s,distance,.12)!==null) return false;
    s.pos.addScaledVector(s.dir,distance);
    travel=distance;
    s.remaining-=distance;
    if (distance<step || s.remaining<.001) s.bloomAt=t;
  }
  const bloom=t>=s.bloomAt, radius=bloom ? 4.1 : s.radius;
  for (const enemy of w.enemies(s.a)) {
    if (enemy.dead || yellowLock(enemy) || (!bloom && t<(s.nextCut.get(enemy) ?? 0))) continue;
    const touches=bloom ? eye(enemy).distanceToSquared(s.pos)<=(radius+.32)**2 :
      diskTouches(s.pos,s.dir,radius*1.17,radius*.38+travel,radius*.69,enemy);
    if(!touches || !splashVisible(w,s.pos,enemy)) continue;
    if (w.hit(s.a,enemy,bloom?s.bloom:s.cut,"beam",s.dir,s.damageScale)) {
      s.nextCut.set(enemy,t+8);
      if (s.bloomAt===Infinity) s.bloomAt=t+39;
    }
  }
  if (bloom) w.emit("frostBloom",s.a,{move:s.m,pos:s.pos.clone(),dir:s.dir.clone(),radius});
  return !bloom;
}
function update(w, s) {
  const { a, b, m, pos } = s,
    t = s.age++;
  switch (s.type) {
    case "horizon": return advanceHorizon(w,s);
    case "frostTempest": return advanceTempest(w,s,t);
    case "duetPick": return advancePick(w,s,t,bolt);
    case "cafeStage": return advanceNet(w,s,t,splashVisible);
    case "resonanceDome": return advanceDome(w,s,t,splashVisible);
    case "wardCharge":
      if (a.dead || !a.hp || a.move!==m) return false;
      if (a.frame<s.dueFrame) return true;
      pulse(w,a,m,pos);
      return false;
    case "frostDecoy": {
      if (t < s.armTicks) return true;
      let triggered = false;
      for (const enemy of w.enemies(a)) {
        if (pos.distanceToSquared(enemy.pos) > s.radius*s.radius || !splashVisible(w,pos,enemy)) continue;
        if (w.hit(a,enemy,{...m,...m.frostDecoy},"frostDecoy",enemy.pos.clone().sub(pos))) triggered = true;
      }
      if (!triggered && s.age < s.lifetime) return true;
      w.emit("frostDecoyBreak",a,{move:m,pos:pos.clone(),radius:s.radius,triggered,color:m.visual_color});
      return false;
    }
    case "repulseFront": {
      const previous=s.distance;
      const contact={};
      const step=Math.min(s.limit-previous,s.speed/60);
      const travel=w.terrain.clip?.(s.pos,s.dir,step,contact) ?? step;
      s.distance=previous+travel;
      s.pos.copy(s.origin).addScaledVector(s.dir,s.distance);
      s.radius=.25+(m.front_radius_m-.25)*Math.sqrt(s.distance/m.max_distance_m);
      for (const enemy of w.enemies(a)) {
        if (s.victims.has(enemy) || enemy.dead || !enemy.hp) continue;
        if (!diskTouches(s.pos,s.dir,s.radius,s.distance-previous,.07*s.radius,enemy) ||
            !splashVisible(w,s.origin,enemy)) continue;
        s.victims.add(enemy);
        w.hit(a,enemy,m,"wave",s.dir,s.damageScale);
      }
      damageCover(w,a,contact.box,m.damage*s.damageScale);
      return !contact.box && travel===step && s.distance<s.limit-1e-8;
    }
    case "gravityWell": return advanceField(w,s);
    case "starScore": return advanceBarrage(w,s,bolt,muzzle);
    case "ward":
      if(a.move!==m || a.frame>=m.startup_ticks+m.active_ticks) return false;
      pos.copy(wardCenter(a)); s.dir.copy(a.face);
      return true;
    case "limb": return advancePart(w,s,bolt);
    case "blast": {
      const progress = Math.min(1, (t+1) / m.blast_growth_ticks);
      s.radius = m.shockwave_radius_m * (1 - (1-progress)**2);
      for (const enemy of w.enemies(a)) {
        if (s.victims.has(enemy) || pos.distanceTo(eye(enemy)) > s.radius + .48 || !splashVisible(w,pos,enemy)) continue;
        const blast = {...m, damage:m.shockwave_damage, down_value:m.shockwave_down_value};
        if (w.hit(a,enemy,blast,"wave",eye(enemy).sub(pos),s.damageScale)) s.victims.add(enemy);
      }
      damageCoverInRadius(w,a,pos,s.radius,m.shockwave_damage*(s.damageScale ?? 1),s.victims);
      return t+1 < m.blast_ticks;
    }
    case "hoverSword": {
      if (!a.hp || a.move!==m) return false;
      const lane=s.index-1;
      pos.copy(muzzle(w,a,lane*1.34,2.88-.48*Math.abs(lane),-.74));
      if (a.frame<s.dueFrame) return true;
      bolt(w,a,b,m,0,s.index,null,pos.clone());
      return false;
    }
    case "mirrorReturn":
      if (!a.hp || a.dead) return false;
      if (s.age<m.startup_ticks) {
        s.length=projectileClearance(w.terrain,pos,s.dir,m.projectile_range_m,s.radius);
        return true;
      }
      fireSniperRay(w,s);
      return false;
    case "pending":
      if (a.dead || a.move !== m) return false;
      if (a.frame < s.dueFrame) return true;
      if (m.variant==="spiritBurst" || m.variant==="artsCrossfire") fireSpiritVolley(w,a,b,m,true);
      else if (m.variant==="harmonicaRush") fireHarmonica(w,a,b,m,s.bearing);
      else if (m.variant==="frostFanVault") {
        for (let i=0;i<m.burst_count;i++)
          bolt(w,a,b,m,(i/(m.burst_count-1)-.5)*m.burst_spread_angle_deg,i);
      } else if (m.variant==="glissandoSpin") {
        for (const [i,angle] of [-20,-11,-1].entries()) bolt(w,a,b,m,angle*a.travelSide,i);
      } else bolt(w, a, b, m, s.yaw, s.index);
      return false;
    case "trap":
      if (t >= m.trap_lifetime_ticks) return false;
      if (t < m.trap_arm_ticks) return true;
      {
        const nearby = w.enemies(a).filter(enemy => !enemy.dead &&
          pos.distanceTo(enemy.pos) <= m.trap_radius_m && splashVisible(w,pos,enemy));
        if (!nearby.length) return true;
        for (const b of nearby)
        w.hit(
          a,
          b,
          {
            ...m,
            damage: m.trap_damage,
            down_value: m.trap_down_value,
          },
          "trap",
          b.pos.clone().sub(pos),
        );
        w.emit("wave", a, {
          move: m, pos: pos.clone(),
          radius: m.trap_radius_m,
          color: m.visual_color,
        });
        return false;
      }
    case "funnel": {
      if (t >= m.funnel_lifetime_ticks || a.dead || a.down) return false;
      const orbiting = !m.funnel_free_roam;
      s.locked &&= (!(m.prismVolley || m.wingArray) || a.opponent===b) && !s.protectedCast &&
        s.targetEpoch === b.trackEpoch && !b.dead && !yellowLock(b) && !lockBroken(b) && a.lock;
      if (s.locked) s.lastAim.copy(b.pos).add(up);
      if (m.wingArray) return advanceCrystalWing(w,s,t);
      const deploy = m.funnel_deploy_ticks ?? 15,
        elapsed = Math.max(0, t - deploy),
        angle = s.angle + elapsed * (m.funnel_orbit_guard ? .044 : .012);
      const offset = v(
        Math.cos(angle) * m.funnel_orbit_radius_m,
        1.6,
        Math.sin(angle) * m.funnel_orbit_radius_m,
      );
      if (m.prismVolley && t<deploy) { openPrismPort(w,s,t); return true; }
      const next=pos.clone();
      if (t < deploy) {
        const end = m.funnel_free_roam
          ? s.origin
              .clone()
              .addScaledVector(s.dir, 1.5)
              .addScaledVector(up, 1.4)
          : a.pos.clone().add(offset);
        next.copy(s.origin).lerp(end, (t + 1) / deploy);
      } else if (!m.funnel_free_roam) next.copy(a.pos).add(offset);
      else if (s.slot % 2 === 0 && s.locked) {
        const anchor = b.pos
          .clone()
          .add(offset)
          .addScaledVector(b.face, -m.funnel_orbit_radius_m * 0.6);
        const to = anchor.sub(pos),
          step = Math.min(to.length(), (m.funnel_drift_speed * 1.8) / 60);
        next.addScaledVector(to.normalize(), step);
      } else {
        const drift=s.driftDir ?? s.dir;
        if (elapsed % m.funnel_jitter_interval_ticks === 0)
          drift.applyAxisAngle(up, Math.sin(t + s.angle) * 0.35);
        next.addScaledVector(drift, m.funnel_drift_speed / 60);
      }
      hoverStep(w.terrain,pos,next,.75);
      if (m.funnel_orbit_guard) {
        // Each guard volley takes a fresh sight. A dodge cuts the entire current
        // volley, including staggered ports that haven't fired yet.
        if (s.targetEpoch !== b.trackEpoch) {
          s.targetEpoch = b.trackEpoch;
          s.guardReadyAt = deploy + (Math.floor(elapsed / m.funnel_volley_interval_ticks)+1)*m.funnel_volley_interval_ticks;
        }
        s.locked = t >= (s.guardReadyAt ?? 0) && a.opponent===b && canAimAt(a,b,m);
        if (s.locked) {
          s.lastAim.copy(b.pos).add(up);
          s.dir.copy(s.lastAim).sub(pos).normalize();
          const beat = t - deploy - s.slot * 5;
          if (beat >= 0 && beat % m.funnel_volley_interval_ticks === 0 && visibleFrom(w,pos,s.lastAim)) {
            s.lastFiredAt = t;
            bolt(w,a,b,{...m, damage:m.funnel_shot_damage, visual_size_scale:.72},0,s.fired++,s);
          }
        }
        return t+1 < m.funnel_lifetime_ticks;
      }
      if (orbiting || m.prismVolley) {
        const target = s.lastAim.clone().sub(pos);
        if (target.lengthSq() > .000001)
          direction(s.dir, yawOf(target), clamp(pitchOf(target), -Math.PI/2, maxAimPitch(m)));
      }
      if (
        (orbiting ? t >= deploy : elapsed > 0) &&
        elapsed % m.funnel_volley_interval_ticks === 0 &&
        s.fired < m.funnel_volley_count &&
        (orbiting || (!yellowLock(b) && !b.dead))
      ) {
        s.lastFiredAt = t;
        bolt(
          w,
          a,
          b,
          {
            ...m,
            damage: m.prism_follow_damage || m.funnel_shot_damage || m.damage,
            visual_size_scale: 0.6,
          },
          0,
          s.fired++,
          s,
        );
      }
      return (
        s.fired < m.funnel_volley_count ||
        elapsed < (m.funnel_volley_count + (orbiting ? 0 : 1)) * m.funnel_volley_interval_ticks
      );
    }
    case "beamTail": {
      if(!slideBeamTail(w,s)) return false;
      hitBeam(w,s,t,{length:s.length,shield:null},0);
      return true;
    }
    case "beam": {
      if (a.dead || a.move !== m) return false;
      if (t >= m.active_ticks) {
        const tail=detachedBeam(s,m,s.length,m.beam_length_m,s.radius);
        if(tail && slideBeamTail(w,tail)) {
          hitBeam(w,tail,t,{length:tail.length,shield:null},0);
          w.weapons.push(tail);
        }
        return false;
      }
      if (m.variant !== "flankBeams") pos.copy(beamOrigin(w,a,m,s.index));
      if (s.castMark) {
        const mark = s.castMark.clone().sub(pos);
        if (mark.dot(s.base) > s.length)
          direction(s.base, yawOf(mark), clamp(pitchOf(mark), beamPitchFloor(m), maxAimPitch(m)));
        else s.castMark = null;
      }
      if (s.focus) followSpectrum(s,t);
      else if (
        !a.lock ||
        b.dead ||
        yellowLock(b) ||
        lockBroken(b) ||
        s.targetEpoch !== b.trackEpoch
      )
        s.locked = false;
      else if (m.beam_tracks_target && s.locked && t < m.beam_track_ticks) {
        const target = eye(b).sub(m.beam_count > 1 ? muzzle(w, a) : pos);
        track(
          s.base,
          target,
          ((m.beam_track_yaw_deg_per_sec || 32) * rad) / 60,
          (Math.min(5, m.beam_track_pitch_deg_per_sec || 5) * rad) / 60,
          beamPitchFloor(m),
          maxAimPitch(m),
        );
      }
      const sweepTicks=m.beam_converge ? Math.ceil(m.active_ticks*.48) : m.active_ticks;
      const sweepProgress=beamSweepProgress(t,sweepTicks,m.beam_converge);
      s.dir
        .copy(s.base)
        .applyAxisAngle(
          up,
          (s.offset + s.sweep * sweepProgress) * rad,
        );
      const limit = Math.min(m.beam_length_m,s.length+(t ? beamStep(m) : 0));
      const reach = beamReach(w,s,s.dir,limit);
      s.frontBlocked = reach.length<limit || reach.shield!==null;
      s.length = reach.length;
      if (s.spiralRound && t%m.spiralVolley.interval===0) emitSpiral(w,s,t);
      const sweepStep = t ? rad*s.sweep*(sweepProgress-beamSweepProgress(t-1,sweepTicks,m.beam_converge)) : 0;
      hitBeam(w,s,t,reach,sweepStep);
      heatCover(w,s,reach.box);
      return true;
    }
    case "bolt": {
      if (m.variant==="roseSnipe") { fireSniperRay(w,s); return false; }
      if (s.swordOwner?.dead) return false;
      // A pre-bent glissando sweeps the side lane even after either fighter turns.
      if (m.variant==="glissandoSpin" && t<22) s.dir.applyAxisAngle(up,s.curveSide*.014);
      const rocket = m.projectile_visual_style === "rose_rocket";
      if (rocket) s.speed = 19 + 19*Math.min(1,t/15);
      if (m.boomerang_return_ticks && t === m.boomerang_return_ticks) {
        s.returning = true;
        s.hit = !m.boomerang_hits_on_return;
      }
      const orbit = m.variant === "orbitBlades";
      const hand = s.index % 2 ? 1 : -1;
      const floating=!!s.flight;
      const recalling=floating && s.returning;
      const thrust=floating && !recalling && s.flight.phase==="thrust";
      let flightStep;
      if (floating && !s.returning) {
        if (s.targetEpoch!==b.trackEpoch || lockBroken(b) || yellowLock(b) || b.dead) s.locked=false;
        const delta=spiritSwordPoint(s).sub(pos);
        flightStep=delta.length();
        if (flightStep>.00001) s.dir.copy(delta).divideScalar(flightStep);
      } else if (s.returning && orbit) {
        // Bank across the firing line before homing to the moving owner's hand.
        // Both blades turn inwards even when the owner is directly behind them.
        if (t - m.boomerang_return_ticks < 8) s.dir.applyAxisAngle(up, -hand * .22);
        else track(s.dir, eye(a).sub(pos), .25, .25, -Math.PI/2, Math.PI/2);
      } else if (s.returning && s.swordOwner) {
        s.dir.copy(muzzle(w,s.swordOwner,-.42,1.29,.22)).sub(pos);
        if (s.dir.length()<=s.speed/60) return false;
        s.dir.normalize();
      } else if (s.returning) s.dir.copy(eye(a).sub(pos)).normalize();
      else if (s.locked) {
        if (
          ((m.funnel_orbit_guard || m.prismVolley || m.wingArray) && (!a.lock || a.opponent!==b)) ||
          lockBroken(b) ||
          yellowLock(b) ||
          b.dead ||
          s.targetEpoch !== b.trackEpoch
        )
          s.locked = false;
        else {
          const bearing = eye(b).sub(pos).normalize();
          if (orbit) bearing.applyAxisAngle(up, hand * m.burst_spread_angle_deg * rad / 2);
          track(
            s.dir,
            bearing,
            (rocket ? Math.min(.65,s.turnRate) : s.turnRate) / 60,
            (m.homing_pitch_rate_rad_per_sec ?? Math.min(.38,s.turnRate*.22)) / 60,
            s.minPitch, maxAimPitch(m),
          );
        }
      }
      const contact=w.boltContactScratch ??= {};
      const start = (w.boltStartScratch ??= new Vector3()).copy(pos),
        step = flightStep ?? (s.helix ? helixStep(s,t) : Math.min(s.speed / 60, s.fuseLeft ?? Infinity));
      if(s.column) placeColumnContact(s,step);
      const length = projectileClearance(w.terrain,start,s.dir,step,s,contact);
      let victim, first=Infinity;
      if(!s.hit && (!floating || thrust)) for(const enemy of w.enemies(a)) {
        if(enemy.dead || !enemy.hp || yellowLock(enemy)) continue;
        const entry=boltContact(w,s,start,enemy,length);
        if(entry<first && ((!contact.box && length>=step) || entry<length)) {
          first=entry;victim=enemy;
          (w.firstBoltSurface ??= new Vector3()).copy(w.boltSurfaceScratch);
        }
      }
      if (!recalling && guardShot(w,s,start,Math.min(length,first),!!victim)) {
        if (floating) s.flight=null;
        s.helix=null;
        return !s.absorbed && t+1<s.lifetime;
      }
      const travel=victim && !floating && !m.boomerang_return_ticks ? first : length;
      pos.addScaledVector(s.dir,travel);
      if(s.column) placeColumnContact(s,0);
      if (m.blast_ticks) s.fuseLeft -= travel;
      if (victim) {
        const surface=w.firstBoltSurface.clone();
        const hit = w.hit(a,victim,m,"shot",s.dir,s.damageScale,surface);
        if(hit && s.primaryContact) s.primaryContact.target=victim;
        if(hit && !m.boomerang_return_ticks && !s.waveOrigin) w.emit("projectileImpact",a,{pos:surface,radius:s.radius,color:m.visual_color});
        if (hit && ((s.wingPulseCast && a.wingPulseCast===s.wingPulseCast) || (s.fanCast && a.fanCast===s.fanCast)) && a.move===m)
          a.struckAt.set(victim.slot,a.frame);
        if (hit && m.boomerang_return_ticks) s.locked = false;
        if (floating && hit) confirmSpiritSword(s,victim);
        if (!hit && victim.mobility === "shield" && victim.shieldHitFrame === w.frame) return false;
        if (m.blast_ticks) roseBlast(w,s,hit && victim);
        else if (hit && m.shockwave_at === "impact") pulse(w, a, m, pos, s.damageScale);
        if (!floating && !m.boomerang_return_ticks) return false;
        if (!floating) s.hit = true;
      }
      if (length < step || contact.box || pos.y < (w.terrain.floorBase ?? 0)) {
        const surface=impactSurface(w.terrain,pos,s.dir,s,null,contact.box);
        if(!s.waveOrigin) w.emit("projectileImpact",a,{pos:surface,radius:s.radius,color:m.visual_color});
        w.emit("wall", a, { pos:surface, move: m, color: m.visual_color });
        if (m.blast_ticks) roseBlast(w,s,false);
        else if (m.shockwave_at === "impact") pulse(w, a, m, pos, s.damageScale);
        damageCover(w,a,contact.box,m.damage*(s.damageScale ?? 1));
        return false;
      }
      if (m.blast_ticks && (s.fuseLeft <= .001 || t+1 >= s.lifetime)) {
        roseBlast(w,s,false);
        return false;
      }
      return (
        t + 1 < s.lifetime &&
        !(s.returning && !s.swordOwner && pos.distanceTo(eye(a)) < 1)
      );
    }
  }
}
export function advanceWeapons(w) {
  const live = w.weapons;
  if (!live.length) return;
  w.weapons = [];
  for (const s of live) {
    const owner = s.a;
    const flying = update(w,s);
    // A short-range round can hit and disappear before the first draw. Keep
    // its actual flight segment, also ending it at a wall or mirror shield.
    if (s.tracerStart && (!flying || owner !== s.a || s.age % (s.swordOwner ? 2 : 4) === 0 || (s.m.variant==="twinRail" && s.age===1))) {
      w.emit("tracer",owner,{move:s.m,pos:s.tracerStart.clone(),end:s.pos.clone(),
        tint:s.swordOwner ? 0x398eff : s.m.variant==="twinRail" ? (s.index ? 0xc395ff : 0x69fff9) : 0x51d8ff});
      s.tracerStart.copy(s.pos);
    }
    if (flying) w.weapons.push(s);
  }
}

// Contact confirms the point-blank discharge. Project each barrel past the victim.
export function zoomFinish(w,a,b,m) {
  const target=eye(b);
  for (const port of vsbrPorts) {
    const pos=muzzle(w,a,...port),dir=target.clone().sub(pos).normalize();
    const length=w.terrain.clip?.(pos,dir,9) ?? 9;
    w.emit("tracer",a,{pos,end:pos.clone().addScaledVector(dir,length),tint:0xa9faff,move:m});
  }
}
