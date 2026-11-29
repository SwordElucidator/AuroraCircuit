import { Vector3 } from "three";
import { keepInsideArena } from "./arena-collision.js";

// Contact frames on the attacker's clock. Turns are unwrapped so a full pivot
// stays a full pivot even when two sampled poses face the same way.
const cuts = [
  // frame, turns, right hand, left hand, leading blade (-1 right, +1 left)
  [0,   0,    "open",    "cut",     0], // arrival scissors
  [7,   .12,  "cross",   "draw",   -1],
  [14, -.10,  "chamber", "cross",   1],
  [21,  .17,  "open",    "high",   -1],
  [29,  .69,  "draw",    "sweep",   1],
  [36, 1.14,  "sweep",   "cover",  -1],
  [43,  .94,  "high",    "stab",    1],
  [51,  .76,  "cross",   "open",    1],
  [58,  .26,  "open",    "draw",   -1],
  [65, -.17,  "chamber", "open",    1],
  [71,  .12,  "stab",    "guard",  -1],
  [77, -.08,  "draw",    "cross",   1],
  [84,  .23,  "sweep",   "high",   -1],
  [91,  .73,  "high",    "sweep",   1],
  [99, 1.10,  "cross",   "chamber",-1],
  [106, .94,  "draw",    "chamber",null], // plant the rear foot and draw both hilts back
  [112,1,     "stab",    "stab",    0], // two points, one finishing contact
];
const last = cuts.at(-1)[0];
const beatAt = new Map(cuts.slice(1).filter(cut=>cut[4]!==null).map(cut => [cut[0],cut]));
const poses = cuts.map((cut,i)=>{
  const from=cuts[Math.max(0,i-1)];
  return {hands:[2,3].map(h=>[from[h],cut[h],cut[h]])};
});
const smooth = t=>t*t*(3-2*t);

export function prepareTwinRush(m) {
  delete m.onHitRush;
  Object.assign(m,{damage:30,down_value:5,damage_correction_per_hit_pct:3,invincible_end_tick:0,
    hitstop_ticks_override:4,hitstun_ticks_override:18,
    melee_hitbox_forward_m:1.55,melee_hitbox_radius_m:1.13});
  m.onHitRush={...m,variant:"twinRush",teleport_strike:false,travel:null,
    active_ticks:last+1,recovery_ticks:24,invincible_end_tick:0,
    melee_hitbox_forward_m:1.05,melee_hitbox_radius_m:.91};
}

export function twinRushPose(stroke,age,weight,air) {
  const i=cuts.findIndex(c=>c[0]>=age);
  const index=i<0 ? cuts.length-1 : Math.max(1,i);
  const from=cuts[index-1], to=cuts[index];
  const t=Math.max(0,Math.min(1,(age-from[0])/(to[0]-from[0])));
  const turn=from[1]+(to[1]-from[1])*(.6*t+.4*smooth(t));
  const load=Math.sin(Math.PI*t);
  const step=Math.sin(Math.PI*(index-1+t)/2);
  stroke.spinYaw=2*Math.PI*(Math.round(turn)+(turn-Math.round(turn))*weight);
  stroke.handKeys=poses[index].hands;
  // Let the active edge cross the target on its damage frame, then carry on
  // to the next pose. The other hand remains free to chamber its own blade.
  stroke.bladeContact=[-1,1].map(hand=>{
    const outgoing=(from[4]===0 || from[4]===hand) ? 1-smooth(Math.min(1,Math.max(0,(age-from[0])/3))) : 0;
    const incoming=(to[4]===0 || to[4]===hand) && age<=to[0]
      ? 1-smooth(Math.min(1,(to[0]-age)/4)) : 0;
    return Math.max(outgoing,incoming)*weight;
  });
  stroke.exit=0;
  stroke.elbow=Math.min(1,smooth(t)+.12*load);
  stroke.wrist=smooth(t);
  stroke.hipYaw=.23*step*weight;
  stroke.chestYaw=(.27*step-.22*(to[1]-from[1])*load)*weight;
  stroke.airTurn=0;
  stroke.bank=(.10*step+.21*(to[1]-from[1])*load)*weight;
  stroke.pitch=(.12+.13*load+(index===cuts.length-1 ? .26*t : 0))*weight;
  stroke.entryReach=.24*(1-smooth(Math.max(0,Math.min(1,age/7))))*weight;
  stroke.depth=(.055+.06*load)*weight;
  stroke.footLift=.23*step*weight;
  stroke.stride=.23*Math.cos(Math.PI*(index-1+t)/2)*weight;
  stroke.airKnee=air*(.52+.52*Math.abs(step))*weight;
  stroke.exchange=(1-step)*.5;
}

// Only the confirmed action drives the pair. Step, BD or an interrupt removes
// the action, leaving just the ordinary, short hitstun from the last contact.
export function releaseTwinRush(a,m) {
  // Enter recovery at the current pose, including when an existing combo
  // knocks the victim down early. Definitions shared by both slots stay intact.
  a.move={...m,active_ticks:Math.max(1,a.frame-m.startup_ticks)};
}
export function advanceTwinRush(w,a,b,m) {
  const delta=b.pos.clone().sub(a.pos), distance=delta.length();
  const axis=a.launchDir, age=a.frame-m.startup_ticks;
  const chest=a.pos.clone(); chest.y++;
  if(!b.stun || b.down || b.dead || !b.hp || b.wake || b.spawnGuard || b.cloak ||
     distance>3.2 || Math.abs(delta.y)>1.65 ||
     (w.terrain.clip?.(chest,delta.clone().normalize(),distance) ?? distance)<distance-.001) {
    releaseTwinRush(a,m);
    return null;
  }
  const beat=beatAt.get(age);
  const finishDrive=age>106;
  const surge=finishDrive ? .135 : age>99 ? .018 : .042+.026*Math.sin(Math.PI*age/14)**2;
  const next=b.pos.clone().addScaledVector(axis,surge);
  w.terrain.slide?.(b.pos,next);
  keepInsideArena(next,w.stage.arena_radius || w.stage.radius);
  b.pos.copy(next);
  // The initial blink stops outside arm's reach. Step into the first cut,
  // then advance only as far as the opponent can actually recoil.
  const gap=finishDrive ? .88 : 1.23;
  const follow=next.sub(a.pos).addScaledVector(axis,-gap).setY(0);
  follow.clampLength(0,age<8 ? .29 : finishDrive ? .22 : .19);
  a.vel.x=follow.x*60; a.vel.z=follow.z*60;
  // Successive cuts slow the airborne victim's fall. No lift or steering is
  // granted before contact, and normal gravity resumes on cancellation.
  if(!b.ground) b.vel.y=Math.max(-1.2,Math.min(1.2,b.vel.y*.76));
  if(!a.ground || delta.y>.1) a.vel.y=Math.max(-4,Math.min(4,b.vel.y+delta.y*3));
  if(!beat) return null;
  const finish=age===last;
  const rushClimax=finish || age===36 || age===65 || age===99;
  return {...m,rushClimax,rushFinish:finish,damage:finish ? 80 : 18,down_value:finish ? 100 : 3,
    hitstop_ticks_override:finish ? 8 : rushClimax ? 3 : 1,
    hitstun_ticks_override:18,damage_correction_per_hit_pct:2,
    rushHand:beat[4],visual_color:beat[4]>0 ? [.71,.54,1,1] : [.40,.94,1,1]};
}

export function twistImpact(axis,hand) {
  return new Vector3(axis.x+axis.z*.86*hand,hand*.22,axis.z-axis.x*.86*hand).normalize();
}
