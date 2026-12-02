import { Vector3 } from "three";
import { keepInsideArena } from "./arena-collision.js";

// Seconds on screen and ticks of visual motion have independent clocks.
const hold = .14, speed = .22, breakTick = 13, duration = 2.05;

export function createFinishShot(world, focusSlot = 0, reducedMotion = false) {
  if (world.result === null) return null;
  if (world.events.some(e => e.type === "matchEnd" && e.timedOut))
    return new TimeUpShot(world, focusSlot, reducedMotion);
  const kills = world.events.filter(e => e.type === "killConfirm");
  const decisive = kills.find(e => e.victim.cost === 0);
  return decisive ? new KnockoutShot(world, kills, decisive) : null;
}

class FinishShot {
  constructor(world) {
    this.world = world;
    this.field = Object.assign(Object.create(world), {weapons:[]});
    this.elapsed = this.ticks = 0;
    this.actors = world.f.map(a => Object.assign(Object.create(a), {pos:a.pos.clone()}));
    this.seats = [];
    this.lenses = new Map();
    this.ray = new Vector3();
  }
  addSeat(actor, axis, shoulder = 1, minRadius = 0) {
    this.seats.push(actor.slot);
    this.lenses.set(actor.slot, {entry:Math.atan2(axis.x, axis.z), shoulder, minRadius, yaw:null, aim:new Vector3()});
  }
  get impactFrame() { return !!this.decisive && (this.elapsed < 3 / 60 || (this.ticks >= breakTick && this.ticks < breakTick + speed*2)); }
  get slashProgress() { return Math.min(1,this.elapsed / .32); }
  get done() { return this.elapsed >= duration; }
  advance(dt) {
    this.elapsed = Math.min(duration, this.elapsed + dt);
    const previous = this.ticks;
    this.ticks = Math.max(0, this.elapsed - hold) * 60 * speed;
    this.sample(previous);
    return (this.ticks - previous) / 60;
  }
  placeCamera(camera, aspect, terrain, reduced, torso, slot = this.seats[0]) {
    const lens = this.lenses.get(slot);
    const progress = reduced ? 0 : this.ticks / ((duration - hold) * 60 * speed);
    if (lens.yaw === null || !reduced) lens.aim.copy(torso);
    const radius = Math.max(lens.minRadius, aspect < 1 ? 4.9 : 3.65) + 1.95 * progress;
    // Keep the chosen shoulder throughout the take, including beside pillars.
    if (lens.yaw === null) {
      let best = -1;
      for (const offset of [1.05, -1.05, 2.15, -2.15, 0, Math.PI]) {
        const yaw = lens.entry + lens.shoulder * offset;
        this.ray.set(Math.sin(yaw), .16, Math.cos(yaw)).normalize();
        const clear = terrain.clip(lens.aim, this.ray, radius + 2);
        if (clear > best) { best = clear; lens.yaw = yaw; }
        if (clear >= radius + 2) break;
      }
    }
    this.ray.set(Math.sin(lens.yaw), .16 + .09 * progress, Math.cos(lens.yaw)).normalize();
    const clear = terrain.clip(lens.aim, this.ray, radius);
    camera.position.copy(lens.aim).addScaledVector(this.ray, Math.max(.1, clear - .12));
    camera.aspect = aspect;
    camera.fov = 38 + 5 * progress;
    camera.lookAt(lens.aim);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}

class KnockoutShot extends FinishShot {
  constructor(world, kills, decisive) {
    super(world);
    this.kills = kills;
    this.decisive = decisive;
    this.field.weapons.push(...world.weapons);
    this.blasts = [];
    this.bolts = new Map(world.weapons.filter(s => s.type === "bolt").map(s => {
      const reach = s.speed * duration * speed;
      return [s, Object.assign(Object.create(s), {pos:s.pos.clone(),
        reach:world.terrain.clip?.(s.pos, s.dir, reach) ?? reach})];
    }));
    this.directions = new Map();
    for (const {a, victim} of kills) {
      const hit = world.events.findLast(e => (e.type === "hit" && e.a === victim) ||
        (e.type === "counter" && e.victim === victim));
      const axis = (hit?.direction?.clone() ?? victim.pos.clone().sub(a.pos)).setY(0);
      if (axis.lengthSq() < .001) axis.copy(victim.face).negate();
      this.directions.set(victim.slot, axis.normalize());
    }
    this.addSeat(decisive.victim, this.directions.get(decisive.victim.slot).clone().negate());
    this.advance(0);
  }
  ignite(pos) {
    // Reuse the arena's depth-tested fireball, on the visual clock only.
    const blast = {type:"blast", m:{blast_ticks:14}, pos:pos.clone(), age:0, radius:.24};
    this.field.weapons.push(blast);
    this.blasts.push(blast);
  }
  sample(previous) {
    this.breaking = previous < breakTick && this.ticks >= breakTick;
    for (const blast of this.blasts) {
      blast.age = this.ticks - breakTick;
      const phase = Math.min(1, blast.age / blast.m.blast_ticks);
      blast.radius = .24 + 1.5 * (1 - (1-phase)**3);
    }
    for (const [shot, pose] of this.bolts) {
      pose.age = shot.age + this.ticks;
      const travel = shot.speed * this.ticks / 60;
      pose.pos.copy(shot.pos).addScaledVector(shot.dir, travel);
      pose.expired = travel > pose.reach || pose.age > shot.lifetime;
    }
    for (const a of this.world.f) {
      const pose = this.actors[a.slot];
      pose.time = a.time + this.ticks;
      if (a.move) pose.frame = Math.min(a.frame + this.ticks,
        a.move.startup_ticks + a.move.active_ticks + a.move.recovery_ticks - 1);
      const axis = this.directions.get(a.slot);
      if (!axis) continue;
      // Carry the impact pose through a short ballistic arc, including under bridges.
      // Hold the breakup point after the flash so the lens follows the fragments.
      const t = Math.min(this.ticks, breakTick) / 60;
      pose.pos.copy(a.pos).addScaledVector(axis, 6.2 * t);
      pose.pos.y += 4.5 * t - 7 * t * t;
      this.world.terrain.slide?.(a.pos, pose.pos);
      pose.pos.y = Math.max(pose.pos.y, this.world.terrain.height?.(pose.pos, a.pos) ?? 0);
      pose.stop = 0;
      pose.dead = this.ticks >= breakTick + 2 ? a.dead : 0;
      pose.ground = t === 0 && a.ground;
      pose.down = 102 - Math.min(this.ticks, breakTick);
      pose.downLandedAt = null;
      // Match a fresh knockdown. A lethal hit below the down threshold can
      // leave standing hitstun on the victim for the entire frozen match.
      pose.stun = 0;
      pose.reactionDuration = 1;
      pose.hitKind = "knockdown";
      pose.reactionAt = a.time;
    }
  }
}

const brakeTicks = 12;
class TimeUpShot extends FinishShot {
  constructor(world, focusSlot, reducedMotion) {
    super(world);
    this.reducedMotion = reducedMotion;
    const focus = world.f[focusSlot];
    for (const team of world.teams) {
      const subject = [focus, focus.opponent, ...team].find(a => a.team === team[0].team && !a.dead);
      if (subject) this.addSeat(subject, subject.face, subject.team ? 1 : -1);
    }
    if (!this.seats.length) this.addSeat(focus, focus.face, 1, 9);
    for (const a of world.f) {
      if (a.dead) continue;
      const pose = this.actors[a.slot];
      Object.assign(pose, {move:null, stop:0, stun:0, lock:false, charge:0, cloak:0, partsAway:0,
        mobility:"free", vel:a.vel.clone(), coastVelocity:a.vel.clone()});
      // Leave space between fighters braking after a point-blank clash.
      for (const b of world.f) {
        if (b === a || b.dead) continue;
        const separation = b.pos.clone().sub(a.pos);
        if (separation.dot(a.vel) > 0) {
          const clearance = Math.max(0, separation.length() - 1.35) / 2;
          pose.coastVelocity.clampLength(0, clearance * 120 / brakeTicks);
        }
      }
      const beams = world.weapons.filter(s => s.type === "beam" && s.a === a && s.m.variant !== "flankBeams");
      pose.poseTransition = {from:Object.assign(Object.create(a), {beams}), duration:brakeTicks};
    }
    this.advance(0);
  }
  sample() {
    const u = Math.min(1, this.ticks / brakeTicks), remaining = 1-u;
    // Integrate a linear deceleration from the exact final velocity.
    const glide = this.reducedMotion ? 0 : brakeTicks / 60 * u * (1-u/2);
    for (const a of this.world.f) {
      if (a.dead) continue;
      const pose = this.actors[a.slot];
      pose.time = a.time + this.ticks;
      pose.pos.copy(a.pos).addScaledVector(pose.coastVelocity, glide);
      this.world.terrain.slide?.(a.pos, pose.pos);
      keepInsideArena(pose.pos, this.world.stage.arena_radius || this.world.stage.radius);
      const floor = this.world.terrain.height?.(pose.pos, a.pos) ?? 0;
      pose.pos.y = Math.max(pose.pos.y, floor);
      pose.ground = pose.pos.y <= floor + .001;
      pose.vel.copy(pose.coastVelocity).multiplyScalar(remaining);
      pose.gaitSpeed = a.gaitSpeed * remaining;
      pose.thrust = a.thrust * remaining;
      pose.bank = a.bank * remaining;
      if (u === 1) pose.poseTransition = null;
    }
  }
}
