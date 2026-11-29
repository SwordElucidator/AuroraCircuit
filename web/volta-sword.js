// The floating blade draws three chords through its orbit. It can move the
// centre a little between lunges, but commits to a straight line on each pass.
const radius=5.4, orbitTicks=16, thrustTicks=13, sweep=1.35;

function rim(centre,angle,height) {
  return centre.clone().set(centre.x+radius*Math.sin(angle),centre.y+height,centre.z+radius*Math.cos(angle));
}

export function deploySpiritSword(s) {
  const centre=s.locked ? s.b.pos.clone() : s.pos.clone().addScaledVector(s.dir,30);
  if (s.locked) centre.y++;
  const angle=Math.atan2(s.dir.x,s.dir.z)-2.0;
  s.swordOwner=s.a;
  s.flight={phase:"deploy",tick:0,pass:0,centre,angle,origin:s.pos.clone(),
    deployTicks:Math.max(12,Math.ceil(s.pos.distanceTo(rim(centre,angle,.7))*60/s.speed))};
  s.tracerStart=s.pos.clone();
  s.lifetime=300;
}

// Returns the next tip position. Terrain and defenses clip this segment just as for a regular bolt.
export function spiritSwordPoint(s) {
  const f=s.flight, tick=++f.tick;
  if (s.locked && f.phase!=="thrust") {
    const delta=s.b.pos.clone().sub(f.centre); delta.y++;
    f.centre.add(delta.clampLength(0,.085));
  }
  if (f.phase==="deploy") {
    const t=tick/f.deployTicks, point=f.origin.clone().lerp(rim(f.centre,f.angle,.7),t);
    const bow=3.2*Math.sin(Math.PI*t);
    point.x+=Math.sin(f.angle)*bow; point.z+=Math.cos(f.angle)*bow; point.y+=bow*.48;
    if (tick===f.deployTicks) { f.phase="orbit"; f.tick=0; }
    return point;
  }
  if (f.phase==="orbit") {
    const t=tick/orbitTicks, angle=f.angle+sweep*t;
    const point=rim(f.centre,angle,.7+1.55*Math.sin(Math.PI*t));
    if (tick===orbitTicks) {
      f.angle=angle; f.origin=point.clone(); f.aim=f.centre.clone();
      f.phase="thrust"; f.tick=0; f.pass++;
    }
    return point;
  }
  const t=tick/thrustTicks;
  // Pass through the sampled chest, then rise to the opposite edge of the ring.
  const point=f.origin.clone().lerp(rim(f.aim,f.angle+Math.PI,.7),t);
  point.y-=.7*Math.sin(Math.PI*t);
  if (tick===thrustTicks) {
    f.angle+=Math.PI; f.phase="orbit"; f.tick=0;
    if (f.pass>=s.m.passes) s.returning=true;
  }
  return point;
}

export function confirmSpiritSword(s,victim) {
  const a=s.swordOwner;
  s.returning=true; s.hit=true;
  if (!victim.hp || victim.down || !a.hp || a.dead || a.stun || a.down || a.wake || a.move?.ultimateName) return;
  const towards=victim.pos.clone().sub(a.pos).setY(0);
  const distance=Math.max(0,towards.length()-1.25);
  if (towards.lengthSq()>.0001) a.face.copy(towards.normalize());
  const cut={...a.kit.melee_3,variant:"nightfallCut",name:"黑剑落星",damage:s.m.finishDamage,down_value:100,
    red_lock_range_m:120, startup_ticks:1,active_ticks:18,recovery_ticks:26,impactTick:12,hitstop_ticks_override:11,
    is_ashidome:true,rush_distance_m:0,stop_on_contact:true,melee_hitbox_forward_m:1.25,melee_hitbox_radius_m:1.15,
    travel:{approach:true,limit:distance,distance,start:.75,end:.35},followHeight:true,hopHeight:2.9,
    cancel_window_start:19,cancel_window_end:45,cancel_routes:[],weapon_default_visible:true,weapon_frame_events:[]};
  a.startMove(cut,a.axis,victim,true);
}
