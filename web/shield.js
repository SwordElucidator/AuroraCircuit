import { gainAwakening } from "./awakening.js";

// Guard direction is fixed on entry. Evaluate contacts against the incoming
// trajectory so crossfire and returning weapons can get around a held shield.
export const SHIELD_TAP_WINDOW = 12;
export const SHIELD_MIN = 12, SHIELD_MAX = 90, SHIELD_RECOVERY = 10;
export const SHIELD_BLOCK = 12;
const frontCos = Math.cos(70 * Math.PI / 180);

export function startShield(a) {
  const target = a.opponent;
  if (a.lock && target?.hp) {
    const bearing = target.pos.clone().sub(a.pos).setY(0);
    if (bearing.lengthSq() > .0001) a.face.copy(bearing.normalize());
  }
  a.mobility = "shield";
  a.motionFrame = 0;
  a.shieldHitFrame = -Infinity;
  a.meleeGuardAt=undefined;
  a.vel.set(0,0,0);
  a.impulse.set(0,0,0);
  a.queue.clear();
  a.lastStick = null;
  a.lastJump = -Infinity;
}

export function shieldFaces(b, dir) {
  const length = Math.hypot(dir.x, dir.z);
  return length > .0001 && -(b.face.x * dir.x + b.face.z * dir.z) >= length * frontCos;
}

export function blockWithShield(w, a, b, move, delivery, incoming) {
  if (b.mobility !== "shield") return false;
  if (!["shot","beam","contact"].includes(delivery) && !(delivery==="wave" && move.wardPulse)) return false;
  if (move.piercesGuard && !b.awake) return false;
  const attached = delivery === "contact" && a.move && !move.remoteContact && move.variant !== "satelliteCut" && move.variant !== "kittenStrike";
  // A twisting melee strike may supply a cosmetic impact direction. Use the
  // attacker's position for attached melee and the travel direction for remote hits.
  const dir = (!attached && incoming) || b.pos.clone().sub(a.pos);
  if (!shieldFaces(b, dir)) return false;
  shieldImpact(w,b,undefined,!!attached);
  if (attached && move.swordBeat===1) {
    a.frame=move.startup_ticks+move.active_ticks;
    a.vel.set(0,0,0);
    return true;
  }
  if (attached && !a.escapeGuard && a.pos.distanceToSquared(b.pos) < 5.2 ** 2) {
    // The slowest +12 counter lands at +29. Keep even passive defenses
    // disabled for that whole tick in either seat order.
    a.stun = Math.max(a.stun, 24);
    w.interrupt(a, 0, b.face, "light","contact");
    a.bufferedBranch=null;
    a.stop=Math.max(a.stop,6);
    b.stop=Math.max(b.stop,4);
    a.vel.x=b.face.x*10;a.vel.z=b.face.z*10;
    b.meleeGuardAt=w.frame;
  }
  return true;
}

export function openShieldCounter(w,b) {
  const age=w.frame-b.meleeGuardAt;
  if(b.mobility!=="shield" || b.stop || b.stun || b.down || !b.hp ||
      !(age>=5 && age<=12) || !b.queue.has("melee"))return;
  b.mobility="free"; b.motionFrame=0; b.meleeGuardAt=undefined;
}
export function shieldImpact(w,b,contactPoint,melee=false) {
  b.meleeGuardAt=undefined;
  const lastHit = b.shieldHitFrame;
  b.shieldHitFrame = w.frame;
  if (lastHit === -Infinity) {
    b.boost = Math.min(b.def.boost_max, b.boost + 8);
    if (b.boost > 0) b.hot = false;
    gainAwakening(w, b, 150);
  }
  if (w.frame - lastHit >= 4) {
    const pos=contactPoint?.clone() ?? b.pos.clone().addScaledVector(b.face,.75);
    if(!contactPoint) pos.y+=1.1;
    w.emit("shieldBlock", b, {pos,melee,color:[.36,.88,1,1]});
  }
}
