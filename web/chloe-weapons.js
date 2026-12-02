import {damageCover} from "./cover-damage.js";
import { Vector3, Line3, Ray } from "three";
import { chloeSwordLength, cleaverAngle, jetNames, relayPair, wholeLeg } from "./chloe.js";
export { horizonYaw } from "./chloe.js";
import { yellowLock, lockBroken } from "./combat.js";
import {BIND_RADIUS, beamStep, beamReach, heatCover, beamTouchesBody, detachedBeam, slideBeamTail} from "./beam-flight.js";
import {bodyEntry, impactSurface, projectileClearance} from "./projectile-contact.js";
import { hoverStep } from "./hover-flight.js";
const up = new Vector3(0,1,0);
const chest = a => a.pos.clone().add(up);

function socket(a, i) {
  const side = (i % 2 ? 1 : -1) * (i < 2 ? .32 : .17);
  const height = i < 2 ? 1.04 : i < 4 ? .25 : .78;
  return a.pos.clone().add(new Vector3(a.face.z*side,height,-a.face.x*side));
}
function clearDistance(w,p,dir,length) {
  return w.terrain.clip?.(p,dir,length) ?? length;
}
function unobstructed(w,p,end) {
  const dir = end.clone().sub(p), length = dir.length();
  return !length || clearDistance(w,p,dir.divideScalar(length),length) >= length-.001;
}
// Delays after taking a station. The arm marks two slow shots, the shins
// answer with a tight triple and a spaced pair, and the thighs cross in sequence.
const firingScore = [null, [16, 43], [10, 18, 26], [20, 38], [9], [23]];
const bindTint = [.28,1,.90,1];
function clippedPoint(w,origin,end,margin=.06) {
  const delta=end.clone().sub(origin), distance=delta.length();
  if(distance<.0001) return origin.clone();
  delta.divideScalar(distance);
  const clear=clearDistance(w,origin,delta,distance+margin);
  return origin.clone().addScaledVector(delta,Math.max(0,Math.min(distance,clear-margin)));
}
function firingStation(w,s) {
  const station=s.lastAim.clone().add(s.offset);
  if(s.drift) station.addScaledVector(s.drift,.12);
  station.y=Math.max(station.y,(w.terrain.floorBase ?? 0)+.9);
  // An offset beside the target can land inside a neighbouring parapet.
  for(const box of w.terrain.solids ?? []) {
    if(station.x>box.min.x-.1 && station.x<box.max.x+.1 &&
       station.z>box.min.z-.1 && station.z<box.max.z+.1 &&
       station.y>=box.min.y-.1 && station.y<box.max.y+.45)
      station.y=box.max.y+.65;
  }
  return station;
}
function flyTo(w,s,station,speed) {
  if(s.age<=4 && s.phase!=="return") {
    const rise=clearDistance(w,s.pos,up,.22);
    s.pos.y+=Math.max(0,rise-.015);
    return false;
  }
  const delta=station.clone().sub(s.pos), distance=delta.length();
  if(distance<.08) return true;
  delta.divideScalar(distance);
  const from=s.pos.clone();
  const next=s.pos.clone().addScaledVector(delta,Math.min(distance,speed));
  const blocked=hoverStep(w.terrain,s.pos,next,.85);
  if(blocked) {
    // Fly level over the lip when a descending route meets the top edge.
    const level=delta.clone().setY(0);
    if(level.lengthSq()>.001 && s.pos.y>=station.y &&
       clearDistance(w,s.pos,level.normalize(),speed+.09)>=speed+.085)
      hoverStep(w.terrain,s.pos,s.pos.clone().addScaledVector(level,speed),.85);
    else {
      const ceiling=Math.max(station.y,s.lastAim.y,s.a.pos.y)+6;
      const rise=Math.min(clearDistance(w,s.pos,up,speed+.08)-.08,ceiling-s.pos.y);
      if(rise>0) s.pos.y+=rise;
    }
  }
  delta.copy(s.pos).sub(from);
  if(delta.lengthSq()>.0001) s.dir.copy(delta.normalize());
  return s.pos.distanceToSquared(station)<.08**2;
}
const relayExtents=[[.1584433,.0525710,.5951929],[.1567300,.0749061,.5990129],
  [.1529156,.035,.9515900],[.1539829,.035,.9515841]];
export function launchParts(w,a,b,m,getAim) {
  const relay=m.variant==="relay", split=m.variant==="satellites";
  const mask=relay ? relayPair(a) : (1<<jetNames.length)-1;
  if(!mask || (a.partsAway & mask)) return;
  if(relay) a.nextDiagonal=mask & 1 ? 1 : 0;
  const origin=chest(a), {dir:aim,locked}=getAim(a,b,m,origin);
  const lastAim=locked ? chest(b) : origin.clone().addScaledVector(aim,split ? 24 : 60);
  if(split && !locked && a.move===m && a.hadAim && !a.castYellow)
    lastAim.copy(a.aimPoint).add(up);
  lastAim.y=Math.max(lastAim.y,(w.terrain.floorBase ?? 0)+1);
  const bearing=aim.clone().setY(0);
  if(bearing.lengthSq()<.0001) bearing.copy(a.face);
  bearing.normalize();
  const volley={bound:new Set(),coverTicks:new Map()};
  a.partsAway |= mask;
  for(let i=0;i<(split ? jetNames.length : 4);i++) {
    if(!(mask & (1<<i))) continue;
    const pos=clippedPoint(w,origin,socket(a,i));
    const dir=relay ? getAim(a,b,m,pos).dir : bearing.clone();
    const s={type:"limb", primaryContact:relay && a.move===m ? a.primaryContact : null, a,b,m,pos,dir,locked,lastAim:lastAim.clone(),volley,coverTicks:volley.coverTicks,
      mask:!split && i>=2 ? wholeLeg(i) : 1<<i, bearing:bearing.clone(),
      targetEpoch:b.trackEpoch, index:i, age:0, fired:0,
      phase:relay ? "strike" : split ? "orbit" : "sight"};
    if(split) s.drift=locked ? b.vel.clone().setY(0).clampLength(0,10) : new Vector3();
    const flank=new Vector3(bearing.z,0,-bearing.x).multiplyScalar(i%2 ? 1 : -1);
    if(relay) {
      // Bind-space extents of the detached hand or joined shin/thigh (metres).
      const [radius,tip,tail]=relayExtents[i];
      Object.assign(s,{heading:dir.clone(),radius,front:tip-radius,back:tail-radius,speed:33.6,turnRate:.90});
    }
    if(!relay && !split) {
      s.offset=flank.multiplyScalar(i<2 ? 1.32 : .84)
        .addScaledVector(bearing,i<2 ? .33 : .68).setY(i<2 ? 1.53 : .63);
      s.fireAt=12;
      s.bindMove={...m,variant:"arrayRay",visual_color:bindTint};
    } else if(split && i===0) {
      s.phase="approach";
      s.offset=bearing.clone().multiplyScalar(-1.75);
      s.swordDir=bearing.clone().applyAxisAngle(up,-1.15).addScaledVector(up,.55).normalize();
      s.cutMove={...m,variant:"satelliteCut",damage:84,down_value:24,hitstop_ticks_override:6};
    } else if(split) {
      if(i===1) s.offset=flank.multiplyScalar(.9).addScaledVector(bearing,.65).setY(4.8);
      else if(i<4) s.offset=flank.multiplyScalar(4.8).addScaledVector(bearing,1.8).setY(.76);
      else {
        // Keep the thigh emitters on the approach side. At midrange their
        // apertures stay in sight and the bind crosses a readable gap.
        const standOff=Math.min(14,Math.max(1.85,origin.distanceTo(lastAim)*.40));
        s.offset=flank.multiplyScalar(3.45).addScaledVector(bearing,-standOff);
        // Spend the saved approach time telegraphing the shot at station.
        s.bindSightTicks=Math.ceil((standOff-1.85)/.88);
        s.bindMove={...m,variant:"bindRay",damage:18,down_value:4,applies_stun_ticks:a.kit.charge_shot.applies_stun_ticks,visual_color:bindTint};
      }
    }
    w.weapons.push(s);
    w.emit("fire",a,{pos:pos.clone(),move:m,color:m.visual_color});
  }
}

// Physical payloads use the same swept segment that is drawn, clipped by cover.
function touches(w,start,end,b,radius) {
  if (b.dead || yellowLock(b)) return false;
  const target=chest(b);
  const near=new Line3(start,end).closestPointToPoint(target,true,new Vector3());
  return near.distanceToSquared(target)<=radius*radius && unobstructed(w,start,target);
}
function advanceSword(w,s) {
  if(s.phase==="approach") {
    // Stop a blade-length short, then finish the wind-up on this bearing.
    if(flyTo(w,s,firingStation(w,s),.88) || s.age>=60) {
      s.phase="windup";
      s.cutAt=s.age+9;
      const bearing=s.lastAim.clone().sub(s.pos).setY(0);
      if(bearing.lengthSq()>.001) s.bearing.copy(bearing.normalize());
    }
    return;
  }
  const elapsed=s.age-s.cutAt, frames=15;
  // Carry the cutting arm through its wind-up; commit the arc when it goes active.
  if(elapsed<0) {
    const station=firingStation(w,s);
    const travel=station.sub(s.pos).clampLength(0,.15);
    hoverStep(w.terrain,s.pos,s.pos.clone().add(travel),.85);
    const forward=s.lastAim.clone().addScaledVector(s.drift,.12).sub(s.pos).setY(0);
    if(forward.lengthSq()>.001) s.bearing.lerp(forward.normalize(),.18).normalize();
  }
  const t=Math.min(1,Math.max(0,elapsed/frames));
  const ease=t*t*(3-2*t);
  const previous=s.swordDir.clone();
  s.swordDir.copy(s.bearing).applyAxisAngle(up,-1.32+2.75*ease);
  s.swordDir.y=.40-.69*ease;
  s.swordDir.normalize();
  s.dir.copy(s.bearing).applyAxisAngle(up,-.7+1.45*ease);
  if(elapsed<0) return;
  s.phase="slash";
  if(elapsed===0) w.emit("active",s.a,{pos:s.pos.clone(),move:s.cutMove,color:s.m.visual_color});
  // Catch contacts between ticks at the outside edge of the arc.
  for(const fraction of [.5,1]) {
    s.cutVictims ??= new Set();
    const dir=previous.clone().lerp(s.swordDir,fraction).normalize();
    const end=s.pos.clone().addScaledVector(dir,clearDistance(w,s.pos,dir,chloeSwordLength));
    for (const enemy of w.enemies(s.a)) {
      if (s.cutVictims.has(enemy) || !touches(w,s.pos,end,enemy,.55)) continue;
      s.cutVictims.add(enemy);
      w.hit(s.a,enemy,s.cutMove,"contact",dir);
    }
  }
  if(elapsed>=frames) s.phase="return";
}
function pointAt(s,target) {
  const delta=target.clone().sub(s.pos);
  s.dir.copy(delta.lengthSq()>.0001 ? delta.normalize() : s.bearing);
}
function bindRay(w,s,duration) {
  const ignition=s.phase!=="bind";
  if(ignition) {
    s.phase="bind";
    s.releaseAt=s.age+duration;
    // All four CS emitters ignite together with a single discharge sound.
    if(s.m.variant!=="bindArray" || s.index===0)
      w.emit("active",s.a,{pos:s.pos.clone(),move:s.bindMove,color:s.bindMove.visual_color});
  }
  if(s.age>=s.releaseAt) {
    const tail=detachedBeam(s,s.bindMove,s.beamLength,s.m.bind_range_m,BIND_RADIUS);
    if(tail && slideBeamTail(w,tail)) {
      bindTargets(w,tail,tail.m,tail.length);
      w.weapons.push(tail);
    }
    s.beamLength=0;
    s.phase="return";
    return;
  }
  const limit=Math.min(s.m.bind_range_m,ignition ? 0 : s.beamLength+beamStep(s.m));
  const reach=beamReach(w,s,s.dir,limit,BIND_RADIUS);
  s.beamLength=reach.length;
  s.frontBlocked=reach.length<limit || reach.shield!==null;
  bindTargets(w,s,s.bindMove,s.beamLength);
  heatCover(w,s,reach.box);
}
function bindTargets(w,s,move,length) {
  for(const enemy of w.enemies(s.a)) {
    if(enemy.dead || yellowLock(enemy) || s.volley.bound.has(enemy)) continue;
    const target=chest(enemy);
    if(!beamTouchesBody(s,s.dir,length,enemy,BIND_RADIUS) || !unobstructed(w,s.pos,target)) continue;
    if(w.hit(s.a,enemy,move,"beam",s.dir)) s.volley.bound.add(enemy);
  }
}
function advanceArray(w,s) {
  if(s.a.move!==s.m) { s.phase="return"; s.beamLength=0; return; }
  const t=Math.min(1,s.age/10), spread=t*t*(3-2*t);
  const station=socket(s.a,s.index).lerp(s.a.pos.clone().add(s.offset),spread);
  s.pos.copy(clippedPoint(w,chest(s.a),station));
  if(s.phase==="sight") {
    // Very close targets cannot fold the fan backwards across its owner.
    const focus=s.lastAim.clone();
    focus.y+=s.offset.y-1; // Keep the two beam heights parallel on level ground.
    const depth=focus.clone().sub(chest(s.a)).dot(s.bearing);
    if(depth<3) focus.addScaledVector(s.bearing,3-depth);
    pointAt(s,focus);
    if(s.age<s.fireAt) return;
  }
  bindRay(w,s,24);
}
function advanceEmitter(w,s,fireBolt) {
  const {a,b,m,index}=s, score=firingScore[index];
  if(s.phase==="orbit") {
    const reached=flyTo(w,s,firingStation(w,s),index===1 ? 1.05 : .88);
    if(!reached && s.age<64) return;
    s.phase="sight";
    s.stationAt=s.age;
    s.fireAt=s.stationAt+score[0]+(s.bindSightTicks ?? 0);
  } else if(s.phase==="sight" && index===1 && s.locked) {
    // Keep altitude above a climbing target without resetting the firing clock.
    flyTo(w,s,firingStation(w,s),1.05);
  }
  if(s.phase==="sight") {
    const focus=s.lastAim.clone();
    if(!s.bindMove)
      focus.addScaledVector(s.drift,Math.min(.24,s.pos.distanceTo(focus)/m.projectile_speed_mps)*.8);
    pointAt(s,focus);
    if(s.age<s.fireAt) return;
    if(!s.bindMove) {
      const shot={...m,variant:index===1 ? "overheadPulse" : "satellitePulse",
        visual_color:index===1 ? [1,.72,.35,1] : m.visual_color,
        projectile_visual_style:"vulcan_round",visual_size_scale:.94};
      fireBolt(w,a,b,shot,0,s.fired,s);
      s.fired++;
      if(s.fired===score.length) s.phase="return";
      else s.fireAt=s.stationAt+score[s.fired];
      return;
    }
  }
  bindRay(w,s,21);
}
function recordBladeTrail(s,tip) {
  s.trail ??= [];
  s.trail.unshift({hilt:s.pos.clone(),tip});
  if(s.trail.length>6) s.trail.pop();
}
export function launchOrbitArm(w,a,b,m) {
  const pos=socket(a,0), bearing=a.launchDir.clone();
  a.partsAway |= 1;
  w.weapons.push({type:"limb",a,b,m,index:0,mask:1,age:0,pos,bearing,
    dir:bearing.clone(),swordDir:bearing.clone(),phase:"orbit",trail:[]});
}
function advanceOrbitArm(w,s) {
  const {a,m}=s;
  const frame=a.frame-m.startup_ticks;
  if(frame>=m.active_ticks-1) {
    a.relayApproaching &= ~s.mask; a.partsAway &= ~s.mask;
    return false;
  }
  if(frame===s.sampleFrame) return true;
  s.sampleFrame=frame;
  const t=frame/(m.active_ticks-2), spread=Math.sin(Math.PI*t);
  const radial=s.bearing.clone().applyAxisAngle(up,m.orbitSign*(t-.5)*Math.PI*1.72);
  const dock=socket(a,0);
  const position=dock.clone().addScaledVector(radial,1.55*spread);
  position.y+=.43*spread;
  const previous=s.pos.clone();
  s.pos.copy(clippedPoint(w,chest(a),position));
  s.dir.subVectors(s.pos,previous);
  if(s.dir.lengthSq()<1e-6) s.dir.copy(radial);
  s.dir.normalize();
  s.swordDir.copy(radial).addScaledVector(up,.20-.46*t).normalize();
  const tip=s.pos.clone().addScaledVector(s.swordDir,clearDistance(w,s.pos,s.swordDir,chloeSwordLength));
  recordBladeTrail(s,tip);
  s.dockBlend=Math.max(0,1-spread/.55);
  s.phase=s.dockBlend ? "return" : "orbit";
  if(t>.15 && t<.8) for(const enemy of w.enemies(a)) {
    if(!a.struckAt.has(enemy.slot) && touches(w,s.pos,tip,enemy,.70) &&
        w.hit(a,enemy,m,"contact",s.swordDir)) a.struckAt.set(enemy.slot,a.frame);
  }
  return true;
}
export function advancePart(w,s,fireBolt) {
  const {a,b,m,pos,dir,index}=s;
  if (a.dead || !a.hp) { a.relayApproaching &= ~s.mask; a.partsAway &= ~s.mask; return false; }
  if (a.move?.variant === "bindArray" && a.frame < a.move.startup_ticks) {
    s.phase="return";
    s.beamLength=0;
  }
  if(m.variant==="orbitCut") {
    if(a.move===m) return advanceOrbitArm(w,s);
    // On interruption stop cutting immediately and let the detached jet fly home.
    s.phase="return"; s.dockBlend=undefined; s.lastAim ??= chest(a);
    s.trail.length=0;
  }
  if (s.targetEpoch!==b.trackEpoch || yellowLock(b) || lockBroken(b) || b.dead || !a.lock) {
    s.locked=false;
  }
  if(s.locked && !(s.bindMove && s.phase==="sight" && s.age>s.fireAt-4)) {
    s.lastAim.copy(b.pos).add(up);
    if(s.drift) s.drift.lerp(b.vel.clone().setY(0).clampLength(0,10),.3);
  } else if(!s.locked && s.drift) {
    // Only the last observed lateral velocity survives a guidance break.
    s.lastAim.addScaledVector(s.drift,1/60);
    s.drift.multiplyScalar(.875);
  }
  if(s.phase==="return") {
    const dock=clippedPoint(w,chest(a),socket(a,index));
    const calledBack=m.variant==="relay" && (a.queue.has("main_shot") && a.queue.get("main_shot")===a.relayReservedAt ||
      a.move?.variant==="relay" && !a.moveSpent && a.relayApproaching);
    if(calledBack && pos.distanceToSquared(dock)<=(6*5.4)**2 && unobstructed(w,pos,dock))a.relayApproaching|=s.mask;
    const speed=calledBack ? 5.4 : 1.22;
    // Follow the surface on the way home too. If pilot and part end up on
    // opposite sides of sealed geometry, eventually restore the occupied slot.
    s.recallFrames=(s.recallFrames??0)+1;
    if((pos.distanceTo(dock)<=speed && unobstructed(w,pos,dock)) || s.recallFrames>=150) {
      a.relayApproaching &= ~s.mask; a.partsAway &= ~s.mask;
      return false;
    }
    flyTo(w,s,dock,speed);
    return true;
  }
  if(s.swordDir) { advanceSword(w,s); return true; }
  if(m.variant==="bindArray") { advanceArray(w,s); return true; }
  if(s.phase==="strike") {
    const start=pos.clone(), step=s.speed/60, heading=s.heading;
    if (s.locked) {
      const goal=s.lastAim.clone().sub(pos).normalize();
      const angle=heading.angleTo(goal);
      if (angle>.0001) heading.lerp(goal,Math.min(1,s.turnRate/(60*angle))).normalize();
    }
    const obstruction={};
    const blocked=hoverStep(w.terrain,pos,start.clone().addScaledVector(heading,step),.78,obstruction);
    // Limit the climb at launch until the heel and the trailing thigh clear
    // the floor; the forward-facing heel remains the flight origin.
    const rise=Math.min(.99,Math.max(0,(start.y-(w.terrain.floorBase??0)-s.radius)/s.back));
    if(rise<.99) pos.y=Math.min(pos.y,start.y+Math.hypot(pos.x-start.x,pos.z-start.z)*rise/Math.sqrt(1-rise*rise));
    const travel=pos.clone().sub(start);
    if(travel.lengthSq()>.0001) dir.copy(travel.normalize());
    const distance=start.distanceTo(pos);
    const wall={};
    const clear=projectileClearance(w.terrain,start,dir,distance,s,wall);
    let contact, surface, nearest=Infinity;
    for(const enemy of w.enemies(a)) {
      if(enemy.dead || yellowLock(enemy)) continue;
      const entry=bodyEntry(start,dir,enemy,s);
      if(entry>clear || (entry===clear && clear<distance) || entry>=nearest) continue;
      const head=start.clone().addScaledVector(dir,entry);
      const touch=impactSurface(w.terrain,head,dir,s,enemy);
      if(!unobstructed(w,head,touch)) continue;
      contact=enemy; surface=touch; nearest=entry;
    }
    pos.copy(start).addScaledVector(dir,Math.min(clear,nearest));
    if(contact && w.hit(a,contact,m,"shot",dir,1,surface)) {
      if(s.primaryContact) s.primaryContact.target=contact;
      w.emit("projectileImpact",a,{pos:surface,radius:s.radius,color:m.visual_color});
    }
    if(!contact) damageCover(w,a,wall.box ?? (blocked && obstruction.box),m.damage);
    if(contact || blocked || wall.box || clear<distance || s.age>=66) s.phase="return";
    return true;
  }

  advanceEmitter(w,s,fireBolt);
  return true;
}
export function launchHorizon(w,a,b,m,aim) {
  const pos=chest(a), {dir}=aim(a,b,m,pos);
  const base=dir.clone().setY(0).normalize();
  if(!base.lengthSq()) base.copy(a.face);
  const side=new Vector3(base.z,0,-base.x);
  if(m.variant==="horizonVertical") side.copy(up).negate();
  else {
    // Commit the horizontal sweep's shallow aim correction at release.
    const pitch=Math.max(-Math.PI/15,Math.min(Math.PI/15,Math.asin(dir.y)));
    base.multiplyScalar(Math.cos(pitch)).addScaledVector(up,Math.sin(pitch));
    if(m.reverseSweep) side.negate();
  }
  w.weapons.push({type:"horizon",a,b,m,pos,base,side,dir:base.clone(),length:0,age:0,victims:new Set()});
  w.emit("fire",a,{pos:pos.clone(),move:m,color:m.visual_color});
}
function bladeDirection(s,angle,out) {
  return out.copy(s.base).multiplyScalar(Math.cos(angle)).addScaledVector(s.side,Math.sin(angle));
}
function bladeLength(w,s,dir,contact) {
  const floor=dir.y<0 ? (s.pos.y-(w.terrain.floorBase??0))/-dir.y : Infinity;
  const limit=Math.max(0,Math.min(s.m.sword_length_m,floor));
  return w.terrain.clip?.(s.pos,dir,limit,contact) ?? limit;
}
function bladeTouches(w,s,dir,b) {
  const axis=new Line3(b.pos.clone().addScaledVector(up,.38),b.pos.clone().addScaledVector(up,1.47));
  const onBlade=new Vector3(),onBody=new Vector3(),reach=bladeLength(w,s,dir);
  if(reach<=0) return false;
  new Ray(s.pos,dir).distanceSqToSegment(axis.start,axis.end,onBlade,onBody);
  if(onBlade.distanceToSquared(s.pos)>reach*reach) {
    onBlade.copy(s.pos).addScaledVector(dir,reach);
    axis.closestPointToPoint(onBlade,true,onBody);
  }
  if(s.m.radiantBlade) {
    const lateral=(onBody.x-onBlade.x)*s.base.z-(onBody.z-onBlade.z)*s.base.x;
    const inPlaneSq=Math.max(0,onBody.distanceToSquared(onBlade)-lateral*lateral);
    if((lateral/s.m.bladeRadius)**2+inPlaneSq/s.m.bladeThickness**2>1) return false;
  } else if(onBlade.distanceToSquared(onBody)>(s.m.bladeRadius ?? .83)**2) return false;
  return unobstructed(w,s.pos,onBody);
}
export function advanceHorizon(w,s) {
  const {a,m}=s;
  if (a.dead || !a.hp || a.move!==m) return false;
  const frame=a.frame-m.startup_ticks;
  if(frame<0 || frame>=m.active_ticks) return false;
  s.pos.copy(a.pos).add(up);
  const yaw=cleaverAngle(m,frame/(m.active_ticks-1));
  const prev=s.lastYaw??yaw;
  s.lastYaw=yaw;
  bladeDirection(s,yaw,s.dir);
  s.length=bladeLength(w,s,s.dir);
  if(m.variant==="horizonVertical" && s.sampleFrame!==frame) {
    const tip=s.pos.clone().addScaledVector(s.dir,s.length);
    recordBladeTrail(s,tip);
    s.sampleFrame=frame;
    if(!s.grounded && s.dir.y<0 && tip.y<=(w.terrain.floorBase??0)+.001) {
      s.grounded=true;
      w.emit("cleaverGround",a,{move:m,pos:tip});
    }
  }
  for (const b of w.enemies(a)) {
    if (s.victims.has(b) || b.dead || yellowLock(b)) continue;
    const relative=chest(b).sub(s.pos);
    const theta=Math.atan2(relative.dot(s.side),relative.dot(s.base));
    const dir=bladeDirection(s,Math.max(prev,Math.min(yaw,theta)),new Vector3());
    if(bladeTouches(w,s,dir,b) && w.hit(a,b,m,"contact",dir)) {
      s.victims.add(b);
      a.struckAt.set(b.slot,a.frame);
    }
  }
  // Test the portion between successive poses too. Resolve all contacts before
  // breaking anything so a single swing sample cannot cut through two layers.
  const struck=[];
  for (const cover of w.terrain.breakableCover?.values() ?? []) {
    if (!cover.hp || s.victims.has(cover.box)) continue;
    const relative=cover.box.getCenter(new Vector3()).sub(s.pos);
    const theta=Math.atan2(relative.dot(s.side),relative.dot(s.base));
    for (const angle of [yaw,Math.max(prev,Math.min(yaw,theta)),prev]) {
      const hit={};
      bladeLength(w,s,bladeDirection(s,angle,new Vector3()),hit);
      if (hit.box===cover.box) { struck.push(cover.box); break; }
    }
  }
  for (const box of struck) {
    s.victims.add(box);
    damageCover(w,a,box,m.damage*1.5);
  }
  return true;
}
