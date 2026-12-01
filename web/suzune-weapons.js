import { Vector3 } from "three";
import { canAimAt } from "./combat.js";
import { keepInsideArena } from "./arena-collision.js";

const up=new Vector3(0,1,0);
const earLevel=a=>a.pos.clone().add(up);

export function launchDuet(w,a,b,m,origin,aim) {
  const {dir,locked}=aim(a,b,m,origin);
  const distance=locked ? Math.min(m.deploy_range_m,origin.distanceTo(earLevel(b))) : m.deploy_range_m;
  const focus=origin.clone().addScaledVector(dir,distance);
  const side=new Vector3(dir.z,0,-dir.x).normalize();
  // At midrange the two emitters sit in front of the target. A lateral dodge
  // crosses their lanes instead of travelling directly down one barrel.
  const setback=Math.min(8,Math.max(0,distance-15)*.75);
  for(const [index,sign] of [-1,1].entries()) {
    const end=focus.clone().addScaledVector(side,sign*m.flank_offset_m).addScaledVector(dir,-setback).addScaledVector(up,.6);
    keepInsideArena(end,w.stage.arena_radius||w.stage.radius);
    const bend=origin.clone().lerp(end,.47).addScaledVector(side,sign*2.5).addScaledVector(up,1);
    w.weapons.push({type:"duetPick",a,b,m,pos:origin.clone(),origin,bend,end,age:0,index,
      fireAt:m.deploy_ticks+index*m.answer_delay_ticks,epoch:b.trackEpoch,locked,lastAim:focus.clone()});
  }
  w.emit("active",a,{move:m,pos:origin.clone(),color:m.visual_color});
}
export function advancePick(w,s,t,bolt) {
  const {a,b,m,pos}=s;
  if(a.dead || !a.hp) return false;
  if(t<=s.fireAt-6 && s.locked && s.epoch===b.trackEpoch && canAimAt(a,b,m)) s.lastAim.copy(earLevel(b));
  if(t<m.deploy_ticks && !s.obstructed) {
    const u=(t+1)/m.deploy_ticks;
    const next=s.origin.clone().lerp(s.bend,u).lerp(s.bend.clone().lerp(s.end,u),u);
    const step=next.sub(pos),length=step.length();
    if(length>1e-6) {
      step.divideScalar(length);
      const clear=w.terrain.clip?.(pos,step,length)??length;
      s.obstructed=clear<length-.001;
      pos.addScaledVector(step,s.obstructed ? Math.max(0,clear-.08) : length);
    }
  }
  if(t===s.fireAt) {
    const dir=s.lastAim.clone().sub(pos);
    if(dir.lengthSq()<.0001) dir.copy(a.face);
    bolt(w,a,b,m,0,s.index,{fixedDirection:true,dir:dir.normalize(),pos});
  }
  return t<s.fireAt+5;
}

// Each encore owns its two confirmations, including when a lingering field from
// a previous cast or another musician reaches the same victim.
function encoreContact(s,enemy,beat) {
  const cast=s.encoreCast, a=s.a;
  if (cast && cast===a.encoreCast && a.move===s.m && beat>cast.beat)
    Object.assign(cast,{beat,at:a.time,targetSlot:enemy.slot});
}

export function advanceNet(w,s,t,visible) {
  const {a,m,pos}=s, elapsed=t-m.field_windup;
  if(a.dead || !a.hp) return false;
  s.radius=m.field_radius_m;
  if(elapsed<0) return true;
  if(elapsed>=m.beat_interval*m.beat_count) return false;
  const beat=Math.floor(elapsed/m.beat_interval), downbeat=elapsed%m.beat_interval===0;
  if(downbeat) w.emit("stageBeat",a,{move:m,pos:pos.clone(),beat});
  s.contacts??=new Map();
  for(const enemy of w.enemies(a)) {
    const last=s.contacts.get(enemy);
    if(last!==undefined && (!downbeat || elapsed-last<m.beat_interval/2)) continue;
    const dy=enemy.pos.y-s.floorY;
    if(dy<-.4 || dy>m.field_height_m || Math.hypot(enemy.pos.x-pos.x,enemy.pos.z-pos.z)>s.radius) continue;
    if(!visible(w,pos,enemy)) continue;
    const hit=last===undefined ? {...m,applies_stun_ticks:m.entry_stun_ticks} : m;
    if(w.hit(a,enemy,hit,"field",earLevel(enemy).sub(pos))) {
      s.contacts.set(enemy,elapsed);
      encoreContact(s,enemy,2);
    }
  }
  return true;
}

export function advanceDome(w,s,t,visible) {
  const {a,m,pos}=s;
  if(a.dead || !a.hp) return false;
  pos.copy(a.pos).add(up);
  const elapsed=t-m.dome_windup_ticks;
  if(elapsed<0) return true;
  if(elapsed===0 && !m.ultimateName) w.emit("maskBreak",a,{move:m,pos:pos.clone()});
  if(elapsed===12 && !m.ultimateName && a.move===m && !a.stun && !a.down)
    w.emit("skillCall",a,{move:m,cue:"maskAside"});
  s.radius=m.dome_radius_m*Math.min(1,(elapsed+1)/m.dome_growth_ticks);
  for(const enemy of w.enemies(a)) {
    const direction=earLevel(enemy).sub(pos);
    if(s.victims.has(enemy) || direction.lengthSq()>s.radius*s.radius || !visible(w,pos,enemy)) continue;
    if(w.hit(a,enemy,m,"wave",direction)) {
      s.victims.add(enemy);
      encoreContact(s,enemy,1);
    }
  }
  return elapsed+1 < m.dome_growth_ticks+m.dome_hold_ticks;
}
