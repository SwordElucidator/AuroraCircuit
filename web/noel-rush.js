// The opening rush follows the attack clock. The escorts follow the U gauge.
import { Line3, Vector3 } from "three";
import { keepInsideArena } from "./arena-collision.js";
import { MEPE_TICKS } from "./noel.js";
import { canAimAt, yellowLock } from "./combat.js";
import { distanceAt } from "./skill-travel.js";

const lanes = [-2, -1, 1, 2];
const roles = ["spin","rush","guard","gun"];
const up = new Vector3(0, 1, 0);
const volleyTicks = [154, 320];
// A flanking escort can start much closer than the pilot. Its barrels give
// a longer warning so crossing the displayed line is still a viable response.
const escortWindup=32, escortCommit=4;
const escortGunArc=55*Math.PI/180;
const spinTicks = [106, 279];

export function summonRushClones(origin) {
  return lanes.map((lane,index) => ({
    lane, index, role:roles[index], pos:origin.clone(), previous:origin.clone(), victims:new Set(),
    face:new Vector3(), escort:false, move:null, frame:0,
  }));
}

export function rushClonesPresent(actor) {
  return !!actor.rushClones && actor.hp > 0 && !actor.dead &&
    (actor.mepeTicks > 0 || (actor.move?.variant === "mepe" && actor.frame > 0));
}

function clipPosition(world,clone) {
  world.terrain.slide?.(clone.previous, clone.pos);
  keepInsideArena(clone.pos, world.stage.arena_radius || world.stage.radius);
  clone.pos.y = Math.max(clone.pos.y, world.terrain.height?.(clone.pos, clone.previous) ?? 0);
}

function advanceOpening(world, noel, move) {
  const age = noel.frame - move.startup_ticks;
  if (age >= move.active_ticks) return;
  const windup = Math.min(1, noel.frame / move.startup_ticks);
  const progress = Math.max(0, (age + 1) / move.active_ticks);
  const converge = progress * progress * (3 - 2 * progress);
  const forward = age < 0 ? noel.face : noel.launchDir;
  const right = new Vector3(forward.z, 0, -forward.x);
  const enemies = world.enemies(noel);
  const path = new Line3();
  for (const clone of noel.rushClones) {
    const outer = Math.abs(clone.lane) === 2;
    // The inner pair covers the firing line while the outer pair fans out to flank.
    const width = (outer ? .96 : .47) + (outer ? 3.04 : .15) * windup * (1 - converge);
    const lead = .55 + (outer ? .9 : 1.6) * (1 - converge) * (.65 + .35 * windup);
    clone.previous.copy(clone.pos);
    clone.pos.copy(noel.pos).addScaledVector(right, Math.sign(clone.lane) * width).addScaledVector(forward, lead);
    clone.pos.y += (outer ? .48 : .28) * Math.sin(progress * Math.PI);
    clipPosition(world,clone);
    if (age < 0) continue;

    path.start.copy(clone.previous).addScaledVector(forward, .40);
    path.end.copy(clone.pos).addScaledVector(forward, .40);
    for (const target of enemies) {
      if (clone.victims.has(target.slot) || target.dead || !target.hp) continue;
      const nearest = path.start.equals(path.end) ? path.end : path.closestPointToPoint(target.pos, true, new Vector3());
      if (nearest.distanceToSquared(target.pos) > 1.24 ** 2) continue;
      const incoming = target.pos.clone().sub(clone.pos);
      const distance = incoming.length();
      if (distance > .001) incoming.divideScalar(distance);
      else incoming.copy(forward);
      const clear = world.terrain.clip?.(clone.pos.clone().add(up), incoming, distance) ?? distance;
      if (clear < distance - .001) continue;
      clone.victims.add(target.slot);
      const hit = {...move, variant:"kittenStrike", damage:move.cloneDamage, down_value:move.cloneDown};
      world.hit(noel, target, hit, "contact", incoming);
      if (noel.move !== move) return;
    }
  }
}

function follow(world,noel,clone) {
  const guard=clone.role==="guard";
  const side=guard ? 0 : Math.sign(clone.lane)*2.65;
  const anchor=noel.pos.clone().addScaledVector(noel.face,guard ? 2.1 : 1.25);
  anchor.x+=noel.face.z*side;
  anchor.z-=noel.face.x*side;
  anchor.y+=guard ? 0 : .45;
  clone.pos.lerp(anchor,guard ? 1 : .17);
  clone.face.copy(noel.face);
  clipPosition(world,clone);
}

function aimEscort(noel,clone,target,move) {
  if (!canAimAt(noel,target,move,clone.pos)) return noel.face.clone();
  const dir=target.pos.clone().sub(clone.pos);
  return dir.lengthSq()>.001 ? dir.normalize() : noel.face.clone();
}

function advanceSpin(world,noel,clone,target,elapsed) {
  if (spinTicks.includes(elapsed)) {
    clone.move={...noel.kit.special_shot,remoteContact:true};
    clone.frame=0;
    clone.contacted=false;
  }
  const m=clone.move;
  if (!m) return false;
  clone.frame++;
  if (clone.frame<m.startup_ticks) return false;
  if (clone.frame>=m.startup_ticks+m.active_ticks) {
    clone.move=null;
    return false;
  }
  if (clone.frame===m.startup_ticks) {
    const flat=aimEscort(noel,clone,target,m).setY(0);
    if (flat.lengthSq()>.001) clone.face.copy(flat.normalize());
    world.emit("active",noel,{move:m,pos:clone.pos.clone().add(up),color:m.visual_color});
  }
  const age=clone.frame-m.startup_ticks-m.guardWindup;
  if (clone.contacted || age<0) return true;
  const duration=m.active_ticks-m.guardWindup;
  const distance=Math.min(m.rush_distance_m,m.rush_speed_mps*duration/60);
  const step=distance*(distanceAt((age+1)/duration,m.travel)-distanceAt(age/duration,m.travel));
  clone.pos.addScaledVector(clone.face,step);
  clipPosition(world,clone);
  const tip=clone.face.clone().multiplyScalar(m.melee_hitbox_forward_m);
  const sweep=new Line3(clone.previous.clone().add(tip),clone.pos.clone().add(tip));
  for (const victim of world.enemies(noel)) {
    if (!victim.hp || victim.dead || yellowLock(victim)) continue;
    const near=sweep.start.equals(sweep.end) ? sweep.end : sweep.closestPointToPoint(victim.pos,true,new Vector3());
    if (near.distanceToSquared(victim.pos)>(m.melee_hitbox_radius_m+.45)**2) continue;
    const bearing=victim.pos.clone().sub(clone.pos), distance=bearing.length();
    if (distance>.001) bearing.divideScalar(distance); else bearing.copy(clone.face);
    if ((world.terrain.clip?.(clone.pos.clone().add(up),bearing,distance) ?? distance)<distance-.001) continue;
    world.hit(noel,victim,m,"contact",bearing);
    clone.contacted=true;
    break;
  }
  return true;
}

export function advanceRushClones(world,noel,fireVsbr) {
  const move=noel.move;
  if (!rushClonesPresent(noel)) {
    if (!noel.mepeTicks && move?.variant!=="mepe") noel.rushClones=null;
    return;
  }
  if (move?.variant==="mepe" && noel.frame<move.startup_ticks+move.active_ticks) {
    advanceOpening(world,noel,move);
    return;
  }
  if (!noel.mepeTicks) return;
  if (noel.rushClones.length===4) {
    noel.rushClones=noel.rushClones.filter(c=>c.role!=="rush");
    for (const clone of noel.rushClones) clone.escort=true;
  }
  const elapsed=MEPE_TICKS-noel.mepeTicks;
  const target=noel.opponent?.hp && !noel.opponent.dead ? noel.opponent :
    world.enemies(noel).find(e=>e.hp && !e.dead) ?? noel.opponent;
  for (const clone of noel.rushClones) {
    clone.previous.copy(clone.pos);
    if (clone.role==="spin" && advanceSpin(world,noel,clone,target,elapsed)) continue;
    follow(world,noel,clone);
    if (clone.role==="gun" && target) {
      const m=noel.kit.sub_shot;
      const until=(volleyTicks.find(t=>t>=elapsed) ?? Infinity)-elapsed;
      if(until>=escortWindup) clone.snipeMark=null;
      else if(!clone.snipeMark || (until>=escortWindup-escortCommit && clone.snipeGuided &&
          clone.snipeEpoch===target.trackEpoch && canAimAt(noel,target,m,clone.pos))) {
        clone.snipeEpoch=target.trackEpoch;
        clone.snipeGuided=canAimAt(noel,target,m,clone.pos);
        if (!clone.snipeGuided && noel.lock && target.hp && !target.dead) {
          clone.snipeMark=target.pos.clone().add(up);
        } else {
          const dir=aimEscort(noel,clone,target,m);
          const yaw=Math.atan2(dir.x*noel.face.z-dir.z*noel.face.x,dir.x*noel.face.x+dir.z*noel.face.z);
          dir.applyAxisAngle(up,Math.max(-escortGunArc,Math.min(escortGunArc,yaw))-yaw);
          clone.snipeMark=clone.pos.clone().add(up).addScaledVector(dir,clone.pos.distanceTo(target.pos));
        }
      }
      const flat=(clone.snipeMark ? clone.snipeMark.clone().sub(clone.pos) : aimEscort(noel,clone,target,m)).setY(0);
      if (flat.lengthSq()>.001) clone.face.copy(flat.normalize());
      if (until===0) {
        fireVsbr(world,noel,target,m,clone);
        clone.snipeMark=null;
      }
    }
  }
}
