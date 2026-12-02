export const FIGHTER_RADIUS = .32;
export const FIGHTER_HEIGHT = 1.6;

// Stage files retain the radius field as the distance from centre to a side.
export function keepInsideArena(pos, halfSide = Infinity) {
  pos.x = Math.max(-halfSide, Math.min(halfSide, pos.x));
  pos.z = Math.max(-halfSide, Math.min(halfSide, pos.z));
}

// Distance along a bearing to the edge, used by scenery around the playfield.
export function squareRim(halfSide, angle) {
  return halfSide / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)));
}

export function squareRimPoint(halfSide, angle) {
  const distance = squareRim(halfSide, angle);
  return [distance*Math.cos(angle), distance*Math.sin(angle)];
}

// Four axial and four diagonal support planes bound the round fighter at a
// square building. Only the fighter footprint is beveled; weapon rays still
// see the authored wall right up to its corner.
export function slideAgainstCover(solids, old, p) {
  let x = old.x, z = old.z, dx = p.x - x, dz = p.z - z, elapsed = 0;
  for (let pass = 0; pass < 4 && (dx || dz); pass++) {
    let time = 1, nx = 0, nz = 0, assist = 0;
    for (const b of solids) {
      if (Math.min(p.y, old.y) >= b.max.y - .19 || Math.max(p.y, old.y) + FIGHTER_HEIGHT <= b.min.y)
        continue;
      const r = FIGHTER_RADIUS;
      if (Math.max(x,x+dx) < b.min.x-r || Math.min(x,x+dx) > b.max.x+r ||
          Math.max(z,z+dz) < b.min.z-r || Math.min(z,z+dz) > b.max.z+r) continue;
      let enter = -Infinity, exit = time, normalX = 0, normalZ = 0;
      function slab(at, travel, lo, hi, ax, az) {
        if (Math.abs(travel) < 1e-10) return at > lo+1e-10 && at < hi-1e-10;
        const sign = Math.sign(travel);
        const near = ((sign > 0 ? lo : hi) - at) / travel;
        exit = Math.min(exit, ((sign > 0 ? hi : lo) - at) / travel);
        if (near > enter) { enter = near; normalX = -sign*ax; normalZ = -sign*az; }
        return enter <= exit;
      }
      const diagonal = r*Math.SQRT2, unit = Math.SQRT1_2;
      if (!slab(x,dx,b.min.x-r,b.max.x+r,1,0) || !slab(z,dz,b.min.z-r,b.max.z+r,0,1) ||
          !slab(x+z,dx+dz,b.min.x+b.min.z-diagonal,b.max.x+b.max.z+diagonal,unit,unit) ||
          !slab(x-z,dx-dz,b.min.x-b.max.z-diagonal,b.max.x-b.min.z+diagonal,unit,-unit) ||
          enter < -1e-8 || exit < 0) continue;
      const t = Math.max(0,enter);
      const y = old.y + (p.y-old.y)*(elapsed+(1-elapsed)*t);
      if (y >= b.max.y-.19 || y+FIGHTER_HEIGHT <= b.min.y) continue;
      time = t; nx = normalX; nz = normalZ; assist = 0;
      // Just inside the last 30 cm of a flat face, feed a little of the
      // blocked speed towards the free end. Never oppose the player's stick.
      if (!pass && (!nx || !nz)) {
        const at = nx ? z+dz*t : x+dx*t, lo = nx ? b.min.z : b.min.x, hi = nx ? b.max.z : b.max.x;
        const edge = at < (lo+hi)/2 ? -1 : 1;
        const inset = edge < 0 ? at-lo : hi-at;
        if (hi-lo > .6 && inset < .30 && edge*(nx ? dz : dx) >= 0)
          assist = edge*.55*Math.min(1,(.30-inset)/.30);
      }
    }
    x += dx*time; z += dz*time;
    if (time === 1) break;
    elapsed += (1-elapsed)*time;
    const blocked = -(dx*nx+dz*nz), speed = Math.hypot(dx,dz);
    dx += blocked*nx; dz += blocked*nz;
    if (assist && nx) dz += blocked*assist;
    if (assist && nz) dx += blocked*assist;
    const scale = (1-time)*Math.min(1,speed/(Math.hypot(dx,dz) || 1));
    dx *= scale; dz *= scale;
  }
  p.x = x;
  p.z = z;
  // Sweep the head through the underside of an elevated deck. Its top still
  // uses the normal landing test, and the open passage below stays traversable.
  const rise = p.y - old.y;
  if (rise > 0) {
    const head = old.y + FIGHTER_HEIGHT;
    for (const b of solids) {
      const t = (b.min.y - head) / rise;
      if (t < -1e-6 || t > 1) continue;
      const atX = old.x + (x - old.x) * t, atZ = old.z + (z - old.z) * t;
      if (atX > b.min.x - .32 && atX < b.max.x + .32 &&
          atZ > b.min.z - .32 && atZ < b.max.z + .32)
        p.y = Math.min(p.y, b.min.y - 1.6);
    }
  }
}
