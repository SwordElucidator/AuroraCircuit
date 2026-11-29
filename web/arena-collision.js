export function keepInsideArena(pos, radius) {
  const distance = Math.hypot(pos.x, pos.z);
  if (distance > radius) {
    pos.x *= radius / distance;
    pos.z *= radius / distance;
  }
}

// Sweep a fighter's horizontal capsule footprint against the authored cover.
// The second pass retains the tangential part of its motion along the first wall.
export function slideAgainstCover(solids, old, p) {
  let x = old.x,
    z = old.z,
    dx = p.x - x,
    dz = p.z - z;
  for (let pass = 0; pass < 2; pass++) {
    let time = 1,
      nx = 0,
      nz = 0;
    for (const b of solids) {
      if (
        Math.min(p.y, old.y) >= b.max.y - 0.19 ||
        Math.max(p.y, old.y) + 1.6 <= b.min.y
      )
        continue;
      const lx = b.min.x - 0.32,
        hx = b.max.x + 0.32,
        lz = b.min.z - 0.32,
        hz = b.max.z + 0.32;
      // An axis with no movement must overlap the open slab.
      if ((!dx && (x <= lx || x >= hx)) || (!dz && (z <= lz || z >= hz)))
        continue;
      const tx = dx ? ((dx > 0 ? lx : hx) - x) / dx : -Infinity,
        tz = dz ? ((dz > 0 ? lz : hz) - z) / dz : -Infinity;
      const ex = dx ? ((dx > 0 ? hx : lx) - x) / dx : Infinity,
        ez = dz ? ((dz > 0 ? hz : lz) - z) / dz : Infinity;
      const enter = Math.max(tx, tz);
      if (enter < 0 || enter > time || enter > Math.min(ex, ez)) continue;
      const y = old.y + (p.y - old.y) * enter;
      if (y >= b.max.y - 0.19 || y + 1.6 <= b.min.y) continue;
      time = enter;
      nx = tx >= tz ? 1 : 0;
      nz = tz >= tx ? 1 : 0;
    }
    x += dx * time;
    z += dz * time;
    if (time === 1) break;
    dx = nx ? 0 : dx * (1 - time);
    dz = nz ? 0 : dz * (1 - time);
  }
  p.x = x;
  p.z = z;
  // Sweep the head through the underside of an elevated deck. Its top still
  // uses the normal landing test, and the open passage below stays traversable.
  const rise = p.y - old.y;
  if (rise > 0) {
    const head = old.y + 1.6;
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
