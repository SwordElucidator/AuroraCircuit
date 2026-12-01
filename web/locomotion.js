// Fixed 60 Hz. Direction taps are screen-relative at input, impulses are world-space.
import { Vector3 } from "three";
import { contactMove } from "./move-style.js";
import { SHIELD_TAP_WINDOW, SHIELD_MIN, SHIELD_MAX, SHIELD_BLOCK, SHIELD_RECOVERY, startShield } from "./shield.js";

const STEP_TAP_WINDOW = 12,
  BD_TAP_WINDOW = 21,
  STEP_TRAVEL = 10,
  STEP_BRAKE = 9,
  BD_MIN = 12,
  COAST = 10;
const costs = { jump: 10, inertiaJump: 12 };
const dashCostByTier = { 2000: 37, 2500: 34, 3000: 33 };
const BD_ATTACK_DELAY = 6;
const STEP_ATTACK_BRAKE = 1;
export const stepToAttackTicks = STEP_TRAVEL + STEP_ATTACK_BRAKE;

// A fighter's unmodified air speed sets its handling, including during awakening.
function airHandling(a) {
  return Math.max(-2, Math.min(2, Math.round((a.def.move_speed_air - 5.5) * 1.5)));
}
export function landingRecovery(a) {
  const spent = 1 - a.boost / a.def.boost_max;
  return (a.hot ? 43 : 22 + Math.round(spent * 9)) - airHandling(a);
}
function retreatFraction(a, direction) {
  const dx = a.pos.x - a.opponent.pos.x, dz = a.pos.z - a.opponent.pos.z;
  const {x = 0, z = 0} = direction;
  const length = Math.hypot(dx, dz) * Math.hypot(x, z);
  return length ? Math.max(0, (dx * x + dz * z) / length) : 0;
}
export function boostDashCost(a, direction) {
  return Math.min(a.def.boost_max, Math.round(baseDashCost(a) * (1 + .14 * retreatFraction(a, direction))));
}
function baseDashCost(a) {
  return dashCostByTier[a.def.cost] ?? 34;
}
export function stepCost(a) {
  return Math.min(a.def.boost_max, baseDashCost(a) + 4);
}
// Distance between two contacts of the same foot. Take shorter steps when
// slowing down, and lengthen the stride when an awakening increases speed.
export function jogStride(baseSpeed, speed, id) {
  const period = Math.max(.65, Math.min(.70, .70 - (baseSpeed - 4.5) / 30));
  const pace = speed / baseSpeed;
  const strideScale = id === "noel" ? .70 : id === "ak_amiya" ? .80 : 1;
  return baseSpeed * period * strideScale * (pace < 1 ? .46 + .54 * pace : 1 + .86 * (pace - 1));
}
export function movingState(a, mode = "free") {
  a.mobility = mode;
  a.motionFrame = 0;
  if (mode === "coast") a.coastBrakeScale = 1;
}
export function resetMovement(a) {
  movingState(a);
  a.bdAttackReadyAt = 0;
  a.bdStepReadyAt = 0;
  a.impulse.set(0, 0, 0);
  a.steerRate = a.thrust = a.bank = 0;
  a.lastJump = -Infinity;
  a.lastStick = null;
  a.stepDirection.set(0, 0, 0);
  a.queue.delete("jump");
  a.queue.delete("boost");
  a.queue.delete("step");
  a.queue.delete("shield");
}
function spend(w, a, n, jumpInput=false) {
  const wasHot = a.hot;
  if (jumpInput && a.chordPrefix?.mask===4) a.chordPrefix.jumpSpent+=Math.min(a.boost,n);
  a.boost = Math.max(0, a.boost - n);
  if (a.boost === 0) a.hot = true;
  if (!wasHot && a.hot) w.emit("overheat", a);
}
// Count physical edges, including quick down/up pairs between two simulation ticks.
export function collectMovement(a, c, edges, now) {
  for (const tap of c.directionTaps || []) {
    const last = a.lastStick;
    if ((tap.id === "up" || tap.id === "pad2") && (last?.id === "down" || last?.id === "pad6") &&
        now - last.frame <= SHIELD_TAP_WINDOW) {
      a.queue.set("shield", now);
      a.lastStick = null;
    } else if (last?.id === tap.id && now - last.frame <= STEP_TAP_WINDOW) {
      a.stepDirection.set(tap.x, 0, tap.z).normalize();
      a.queue.set("step", now);
      a.lastStick = null;
    } else a.lastStick = { id: tap.id, frame: now };
  }
  for (const key of edges) {
    if (key === "jump") {
      if (now - a.lastJump <= BD_TAP_WINDOW) {
        a.queue.delete("jump");
        a.queue.set("boost", now);
        a.lastJump = -Infinity;
      } else {
        a.lastJump = now;
        a.queue.set("jump", now);
      }
    } else if (key === "boost" || key === "step" || key === "shield") {
      if (key === "step")
        a.stepDirection.copy(a.axis.lengthSq() ? a.axis : a.face);
      a.queue.set(key, now);
    }
  }
}
export function mayAttack(a) {
  // An inertia jump can change the mobility state before BD startup ends.
  if (a.time < a.bdAttackReadyAt) return false;
  switch (a.mobility) {
    case "shield":
    case "shieldRecovery":
    case "step":
      return false;
    case "stepBrake":
      return a.motionFrame >= STEP_ATTACK_BRAKE;
    case "bd":
      return a.motionFrame >= BD_ATTACK_DELAY;
    default:
      return true;
  }
}
export function plantsFeet(m) {
  return (
    contactMove(m) ||
    m.is_ashidome ||
    m.directional_dash ||
    m.counter_stun_ticks ||
    m.triggers_mecha_form_toggle
  );
}
export function afterAttackInput(a) {
  if (plantsFeet(a.move) || a.turnShotTicks) {
    movingState(a);
    a.vel.x = a.vel.z = 0;
  } else if (a.mobility === "bd" && a.move.variant !== "emotionFlare") movingState(a, "coast");
  else if (a.mobility === "stepBrake") movingState(a);
}
export function moveSpeed(a) {
  const base = a.ground ? a.def.move_speed_ground : a.def.move_speed_air;
  const awaken = a.awake
    ? { blast: 1.4, extend: 1.1 }[a.def.awaken_type] || 1
    : 1;
  return base * (a.phantomTicks ? 1.30 : a.mepeTicks ? 1.22 : 1) * (a.frozen ? a.slow : 1) * awaken;
}
export function frostSprinting(a) {
  return (a.def.behaviorId ?? a.def.character_id)==="pyro_f" && a.ground && a.mobility==="bd" && !a.stun && !a.down && !a.dead;
}
// All fighters resolve movement edges before either fighter dispatches an attack.
export function startMovement(w, a) {
  if (a.dead || !a.hp || a.down || a.stun || a.stop || a.land || a.move?.supportShot) return;
  if (a.mobility === "shieldRecovery") {
    if (a.motionFrame < SHIELD_RECOVERY) return;
    movingState(a);
  }
  const mode = a.mobility;
  const dir = a.axis.lengthSq()
    ? a.axis
    : Math.hypot(a.vel.x, a.vel.z) > 0.8
      ? steer.set(a.vel.x, 0, a.vel.z)
      : a.face;
  // An explicit boost wins over a direction retap, including during Step startup.
  const dashCost = a.queue.has("boost") ? boostDashCost(a, dir) : 0;
  if (!a.hot && dashCost && a.boost >= dashCost &&
      (mode !== "shield" || w.frame - a.shieldHitFrame >= SHIELD_BLOCK)) {
    // Step can be cancelled on the next tick. Repeating BD needs its own startup.
    if (mode === "bd" && a.motionFrame < 6) return;
    if (a.move?.move_id === "main_shot" && a.moveSpent && a.frame-a.move.startup_ticks < 3) return;
    a.queue.delete("boost");
    a.queue.delete("jump");
    a.queue.delete("step");
    a.queue.delete("shield");
    // An earlier or simultaneous CS release must not restart the cast after this cancel.
    a.queue.delete("charge_shot");
    a.lastJump = -Infinity;
    if (a.move) {
      if (a.chordPrefix?.mask===4 && !a.held.boost) a.chordPrefix.dashParent=a.move;
      w.emit("cancelSnap", a, { cancelledMove: a.move });
    }
    a.move = null;
    const ice=(a.def.behaviorId ?? a.def.character_id)==="pyro_f" && a.ground;
    a.impulse
      .copy(dir)
      .normalize()
      .multiplyScalar(moveSpeed(a) * (ice ? 4.35 : a.def.character_id === "knight_x" ? 4.55 : 3.25));
    a.steerRate = 0;
    // A ground dash skims above the floor long enough for a mobile BR cancel.
    a.vel.y = ice ? 0 : a.ground ? 6 : Math.max(0, Math.min(a.vel.y, 5));
    a.ground = ice;
    if (ice) a.trackEpoch++;
    movingState(a, "bd");
    a.bdAttackReadyAt = a.time + 1 + BD_ATTACK_DELAY;
    a.bdStepReadyAt = a.time + 11 - Math.sign(airHandling(a));
    spend(w, a, dashCost,!a.held.boost);
    w.emit("dash", a, {frostSprint:ice});
    return;
  }
  if (mode === "shield") {
    if (w.frame - a.shieldHitFrame < SHIELD_BLOCK || a.motionFrame < SHIELD_MIN) return;
    if (a.held.up && !a.held.down && !a.hot && a.boost > 0 && a.motionFrame < SHIELD_MAX) spend(w,a,1);
    else movingState(a, "shieldRecovery");
    return;
  }
  if (a.queue.has("shield") && !a.move && !a.spawnGuard && !a.cloak &&
      (mode === "free" || mode === "coast" || mode === "freefall" || mode === "inertiaJump")) {
    startShield(a);
    return;
  }
  if (a.hot) return;
  if (
    a.queue.has("step") &&
    (!a.move || contactMove(a.move)) &&
    mode !== "step" &&
    a.time >= a.bdStepReadyAt &&
    (mode !== "stepBrake" || a.motionFrame >= 4) &&
    a.boost >= stepCost(a)
  ) {
    a.queue.delete("step");
    a.queue.delete("jump");
    a.queue.delete("boost");
    a.impulse
      .copy(a.stepDirection.lengthSq() ? a.stepDirection : dir)
      .normalize()
      .multiplyScalar(moveSpeed(a) * 4.15);
    if (a.move) w.emit("cancelSnap", a, { cancelledMove: a.move });
    a.move = null;
    a.trackEpoch++;
    movingState(a, "step");
    spend(w, a, stepCost(a));
    w.emit("step", a);
    return;
  }
  const mobileVolley = a.move?.variant === "emotionFlare" && (mode === "bd" || mode === "coast");
  if (!a.queue.has("jump") || (a.move && !mobileVolley)) return;
  if ((mode === "bd" || mode === "coast") && a.boost >= costs.inertiaJump) {
    a.queue.delete("jump");
    a.impulse.set(a.vel.x, 0, a.vel.z);
    // Keep the jump's ballistic carry through the coast cancel window. Using
    // actual travel also preserves any wall slide or collision since release.
    if (mode === "coast") a.impulse.divideScalar(a.coastBrakeScale);
    a.vel.y = 10.8 + airHandling(a) * .25;
    a.ground = false;
    movingState(a, "inertiaJump");
    spend(w, a, costs.inertiaJump,true);
    w.emit("inertiaJump", a);
  } else if (
    a.boost >= costs.jump &&
    ((mode === "free" && a.ground) ||
      (mode === "stepBrake" && a.motionFrame >= 3))
  ) {
    movingState(a);
    a.queue.delete("jump");
    a.vel.y = 8.7;
    a.ground = false;
    spend(w, a, costs.jump,true);
  }
}
export function signedHeading(from, to) {
  return Math.atan2(
    from.z * to.x - from.x * to.z,
    from.x * to.x + from.z * to.z,
  );
}
export function turnToward(face, direction, limit, gain = 1) {
  if (direction.x * direction.x + direction.z * direction.z < 1e-10) return 0;
  const gap = signedHeading(face, direction);
  const turn = Math.max(-limit, Math.min(limit, gap * gain));
  const yaw = Math.atan2(face.x, face.z) + turn;
  face.set(Math.sin(yaw), 0, Math.cos(yaw));
  return Math.abs(gap - turn);
}
function approach(current, target, by) {
  return current + Math.max(-by, Math.min(by, target - current));
}
const steer = new Vector3();
export function advanceMovement(w, a, held) {
  const m = a.move,
    speed = moveSpeed(a);
  if (a.mobility === "shield" || a.mobility === "shieldRecovery") {
    a.motionFrame++;
    if (a.mobility === "shieldRecovery" && !a.ground) a.vel.y -= 18 / 60;
    return true;
  }
  if (!a.ground && a.mobility !== "bd") {
    // A mobile BR can use the low dash's remaining lift during shooting coast.
    const skimShot = a.mobility === "coast" && m?.move_id === "main_shot" && !plantsFeet(m) &&
      a.pos.y - (w.terrain.height?.(a.pos, a.pos) ?? 0) < 1;
    const gravity = skimShot ? 5 : a.mobility === "freefall" ? 28.5 : 18;
    a.vel.y -= gravity / 60;
  }
  if (m && a.turnShotTicks && a.frame < m.startup_ticks && !a.ground) a.vel.y = 0;
  if (a.down || a.stun || a.land) {
    movingState(a);
    // Most reactions clear horizontal speed on hit. A launching impact
    // keeps its impulse through hitstop and scrubs speed as the body lands.
    const drag = a.down ? (a.ground ? .66 : .96) : a.stun ? .81 : 0;
    a.vel.x *= drag;
    a.vel.z *= drag;
    return false;
  }
  if (a.hot && a.mobility === "free") {
    // Empty boost disables propulsion. Airborne momentum still decays under drag.
    a.vel.x *= a.ground ? 0 : 0.974;
    a.vel.z *= a.ground ? 0 : 0.974;
    return false;
  }
  a.motionFrame++;
  switch (a.mobility) {
    case "step": {
      const pace = 1 - .10 * Math.max(0, a.motionFrame - 5);
      a.vel.x = a.impulse.x * pace;
      a.vel.z = a.impulse.z * pace;
      if (!a.ground) a.vel.y = Math.min(a.vel.y + 0.24, 0);
      if (a.motionFrame >= STEP_TRAVEL) movingState(a, "stepBrake");
      return true;
    }
    case "stepBrake": {
      // A held direction carries into normal movement as the foot plants.
      const stride = a.ground && !a.hot ? speed : 0;
      a.vel.x += (a.axis.x * stride - a.vel.x) * .38;
      a.vel.z += (a.axis.z * stride - a.vel.z) * .38;
      if (a.motionFrame >= STEP_BRAKE) movingState(a);
      return true;
    }
    case "bd": {
      // The nozzle turns first; velocity catches up to the thrust heading.
      const error = a.axis.lengthSq() ? signedHeading(a.impulse, a.axis) : 0;
      const targetRate = Math.max(-0.066, Math.min(0.066, error * 0.38));
      a.steerRate += (targetRate - a.steerRate) * 0.22;
      const yaw = Math.atan2(a.impulse.x, a.impulse.z) + a.steerRate;
      const cruise = a.impulse.length();
      a.impulse.set(Math.sin(yaw) * cruise, 0, Math.cos(yaw) * cruise);
      // Keep the first lateral push clear of incoming fire on the lower launch.
      const response = a.def.character_id === "knight_x" ? .49 : a.motionFrame <= 2 ? .34 : .32;
      const pace = 1 - .14 * retreatFraction(a, a.impulse);
      a.vel.x += (a.impulse.x * pace - a.vel.x) * response;
      a.vel.z += (a.impulse.z * pace - a.vel.z) * response;
      a.vel.y *= 0.82;
      if (a.motionFrame >= BD_MIN) {
        if (!a.hot && (held.jump || held.boost)) spend(w, a, a.motionFrame % 8 === 0 ? 0 : 1,!held.boost);
        else movingState(a, "coast");
      }
      return true;
    }
    case "freefall":
      a.vel.x *= .993;
      a.vel.z *= .993;
      return true;
    case "coast": {
      // A moving shot carries through its windup. After four coast ticks,
      // shed the excess over walking speed, reaching rest with a neutral stick.
      const remaining = COAST - a.motionFrame;
      const projected = (a.vel.x * a.axis.x + a.vel.z * a.axis.z) * speed;
      const speedSq = a.vel.x * a.vel.x + a.vel.z * a.vel.z;
      const walkShare = speedSq && !a.hot ? Math.max(0, Math.min(1, projected / speedSq)) : 0;
      const brake = m || a.motionFrame <= 4 ? 1 : (remaining + walkShare) / (remaining + 1);
      a.coastBrakeScale *= brake;
      const drag = (.984 - .022 * Math.sin(Math.PI * a.motionFrame / COAST)) * brake;
      a.vel.x *= drag;
      a.vel.z *= drag;
      if (a.motionFrame >= COAST) movingState(a);
      return true;
    }
    case "inertiaJump":
      a.impulse.multiplyScalar(0.986);
      if (!a.hot && a.axis.lengthSq()) {
        // Steer the inherited dash momentum; an aligned stick extends the arc.
        steer.copy(a.axis).normalize().multiplyScalar(Math.max(speed, a.impulse.length()) + .6 * speed);
        a.impulse.lerp(steer, .04 * a.axis.length());
      }
      a.vel.x = a.impulse.x;
      a.vel.z = a.impulse.z;
      if (!a.hot && !m && held.jump && a.motionFrame > 6) {
        if (a.vel.y < 6.4) a.vel.y = Math.min(6.4, a.vel.y + 0.98);
        spend(w, a, 2,true);
      }
      if (a.motionFrame >= 42) movingState(a);
      return true;
  }
  const hard = m && (plantsFeet(m) || a.turnShotTicks);
  const recovery = m && a.frame >= m.startup_ticks + m.active_ticks;
  const pace = hard ? 0 : m ? (recovery ? 0.22 : 0.58) : 1;
  // Ground traction brakes an action. In air unpowered movement decays and can
  // be redirected gradually, so landing and turning have a readable weight.
  if (hard) {
    a.vel.x = a.vel.z = 0;
  } else {
    const stick = a.axis.length();
    const drag = a.ground ? 1 : 1 - .026 * (1 - stick);
    const acceleration = a.ground ? .83 : .3 * stick;
    a.vel.x = approach(a.vel.x * drag, a.axis.x * speed * pace, acceleration);
    a.vel.z = approach(a.vel.z * drag, a.axis.z * speed * pace, acceleration);
  }
  if (held.jump && !m && !a.ground) {
    if (a.vel.y < 7.6) a.vel.y = Math.min(7.6, a.vel.y + 0.98);
    spend(w, a, 2,true);
    return true;
  }
  return false;
}
