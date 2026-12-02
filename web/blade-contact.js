// Collect live, attached blades for this tick before deciding a simultaneous
// contact. A remote slash or a hurtbox entering a wind-up remains a normal hit.
export function duelingBlade(p) {
  const m=p.move;
  return m?.move_id.startsWith("melee") && !m.ultimateName && !m.remoteContact &&
    !p.down && !p.stun && !p.wake && !p.spawnGuard && !p.escapeGuard && !p.cloak &&
    !m.whipSweepDeg && !m.sonicCone;
}
function protectedAt(p) {
  const m=p.move;
  if(m.invincible_end_tick>0 && p.frame>=m.invincible_start_tick && p.frame<=m.invincible_end_tick)return 2;
  return Number(m.super_armor_end_tick>0 && p.frame>=m.super_armor_start_tick && p.frame<=m.super_armor_end_tick);
}
export function resolveBladePairs(w,blades,contacts) {
  for(let i=0;i<blades.length;i++)for(let j=i+1;j<blades.length;j++) {
    const p=blades[i],q=blades[j],a=p.actor,b=q.actor;
    if(a.team===b.team || a.struckAt.size || b.struckAt.size || a.move!==p.move || b.move!==q.move || !duelingBlade(a) || !duelingBlade(b) ||
        protectedAt(a)===2 || protectedAt(a)!==protectedAt(b))continue;
    const dir=b.pos.clone().sub(a.pos), gap=dir.length();
    if(gap<.001 || Math.abs(dir.y)>1.25 || gap>p.reach+q.reach+.65)continue;
    dir.normalize();
    if(a.face.dot(dir)<.65 || b.face.dot(dir)>-.65)continue;
    const contactDistance=gap*p.reach/(p.reach+q.reach);
    const sineA=1-a.face.dot(dir)**2,sineB=1-b.face.dot(dir)**2;
    if(sineA*contactDistance**2>.65**2 || sineB*(gap-contactDistance)**2>.65**2)continue;
    const chest=a.pos.clone();chest.y+=1;
    if((w.terrain.clip?.(chest,dir,gap)??gap)<gap-.001)continue;
    const tip=chest.addScaledVector(dir,contactDistance);
    for(const [fighter,sign] of [[a,-1],[b,1]]) {
      const away=dir.clone().setY(0).normalize().multiplyScalar(sign);
      fighter.stun=4;
      w.interrupt(fighter,0,away,"light","contact");
      fighter.clashStepUntil=w.frame+10;
      fighter.bufferedBranch=null;
      fighter.stop=5;
      fighter.vel.x=away.x*13;fighter.vel.z=away.z*13;
    }
    w.emit("bladeClash",a,{other:b,pos:tip,direction:dir,color:[1,.85,.55,1],radius:1});
  }
  // Both blades now see the completed positions for this tick. A blade which
  // reaches active armor deals its chip before the armored stroke interrupts it.
  const pending=contacts.filter(hit=>hit.actor.move===hit.move && hit.touchesBody());
  const armoredVictim=hit=>hit.victim.move && protectedAt(hit.victim)===1 ? 1 : 0;
  pending.sort((left,right)=>armoredVictim(right)-armoredVictim(left));
  for(const hit of pending)if(hit.actor.move===hit.move && !hit.actor.stun && hit.victim.hp)hit.apply();
}
