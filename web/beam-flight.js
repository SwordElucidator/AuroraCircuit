// Distances are measured from the actual emitter. Blockers only receive an
// impact once the visible front reaches them, including on a moving sweep.
import {damageCover} from "./cover-damage.js";
import {wardBeamDistance} from "./court-magic.js";

export const BIND_RADIUS=.083;

export function beamStep(m) {
  return (m.beam_extend_mps ?? 138)/60;
}

export function beamReach(w,s,dir,limit,radius=s.radius) {
  const ground=dir.y<0 ? Math.max(0,(s.pos.y-(w.terrain.floorBase??0))/-dir.y) : Infinity;
  const range=Math.min(ground,limit);
  const contact={};
  const clear=Math.min(range,w.terrain.clip?.(s.pos,dir,range,contact) ?? range);
  const shield=wardBeamDistance(w,{a:s.a,m:s.m,pos:s.pos,dir},clear,radius);
  return {length:shield ?? clear,shield,box:shield===null ? contact.box : null};
}

// Five spectrum ports or four binding emitters share one structural tick per
// screen. Independent channels still add their damage when focusing fire.
export function heatCover(w,s,box) {
  if (box?.coverIndex===undefined) return;
  const ticks=s.coverTicks ??= new Map();
  if (w.frame < (ticks.get(box) ?? 0)) return;
  ticks.set(box,w.frame+5);
  damageCover(w,s.a,box,42*(s.damageScale ?? 1));
}

// A flat cap: beam thickness expands the sides but never the reach of the tip.
export function onBeam(pos,dir,length,target,radius) {
  const dx=target.x-pos.x,dy=target.y-pos.y,dz=target.z-pos.z;
  const along=dx*dir.x+dy*dir.y+dz*dir.z;
  return length>0 && along>=0 && along<=length && dx*dx+dy*dy+dz*dz-along*along<=radius*radius;
}

// When a short channel ends naturally its last light is still in flight.
// Detach only a freely advancing front. An interruption recalls the channel.
export function detachedBeam(s,m,length,range,radius) {
  if (s.frontBlocked || length<=0 || length>=range) return null;
  return {type:"beamTail",a:s.a,b:s.b,m,pos:s.pos.clone(),dir:s.dir.clone(),age:s.age,
    length,remaining:range,radius,index:s.index,nextHit:s.nextHit ?? new Map(),
    damageScale:s.damageScale,coverTicks:s.coverTicks,volley:s.volley,impacted:s.impacted};
}

export function slideBeamTail(w,s) {
  const step=beamStep(s.m);
  const limit=Math.min(s.remaining,s.length+step);
  const reach=beamReach(w,s,s.dir,limit);
  heatCover(w,s,reach.box);
  if ((reach.length<limit && reach.box?.coverIndex===undefined) || reach.shield!==null)
    s.remaining=reach.length;
  s.length=reach.length-step;
  if(s.length<=0) return false;
  s.pos.addScaledVector(s.dir,step);
  s.remaining-=step;
  return true;
}
