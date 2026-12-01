// A collider carries its authored stage index throughout a match. Permanent
// solids have no index and never participate in structural damage.
import {Vector3} from "three";

export function damageCover(w,owner,box,damage) {
  if (box?.coverIndex===undefined || !(damage>0)) return;
  const index=box.coverIndex, cover=w.terrain.breakableCover.get(index);
  if (!cover?.hp || !w.terrain.setCoverHp(index,cover.hp-Math.round(damage))) return;
  w.emit(cover.hp ? "coverHit" : "coverBreak",owner,{
    coverIndex:index,hp:cover.hp,maxHp:cover.maxHp,
    pos:box.getCenter(new Vector3()),size:box.getSize(new Vector3()),
  });
}

export function damageCoverInRadius(w,a,pos,radius,damage,victims) {
  if (!w.terrain.breakableCover?.size || !(damage>0)) return;
  // Resolve visibility before applying any damage from this wave.
  const exposed=[], dir=new Vector3(), start=new Vector3();
  for (const {box,hp} of w.terrain.breakableCover.values()) {
    if (!hp || victims?.has(box)) continue;
    box.clampPoint(pos,dir).sub(pos);
    const distance=dir.length();
    if (distance>radius) continue;
    if (distance>1e-6) {
      // A surface-origin explosion can reach outwards from that face.
      dir.divideScalar(distance);
      start.copy(pos).addScaledVector(dir,1e-6);
      if (w.terrain.clip(start,dir,distance-1e-6)<distance-2e-6) continue;
    }
    exposed.push(box);
  }
  for (const box of exposed) {
    victims?.add(box);
    damageCover(w,a,box,damage);
  }
}
