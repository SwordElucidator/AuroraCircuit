import * as T from "three";
import { slideAgainstCover } from "./arena-collision.js";

const clipRay = new T.Ray(), clipPoint = new T.Vector3();

// Both the room server and the local renderer use the same collision volumes.
export class ArenaTerrain {
  constructor() {
    this.solids = [];
    this.floorBase = 0;
  }
  setStage(stage, id) {
    id = stage.theme ?? id;
    const solids = [];
    function box(x, z, width, depth, bottom, height) {
      solids.push(new T.Box3(
        new T.Vector3(x-width/2, bottom, z-depth/2),
        new T.Vector3(x+width/2, bottom+height, z+depth/2),
      ));
    }
    for (const [x,z,w,d,h] of stage.cover) box(x,z,w,d,0,h);
    const district = id === "cloud_harvest" || id === "polar_dock";
    for (const [x,z,w,d,clearance,thickness] of stage.crossings) {
      box(x,z,w,d,clearance,thickness);
      const inset = district ? .48 : .39;
      const post = district ? (id === "cloud_harvest" ? .58 : .72) : (id === "tidal_lock" ? .39 : .53);
      for (const a of [-1,1]) for (const b of [-1,1])
        box(x+a*(w/2-inset), z+b*(d/2-inset), post, post, 0, clearance);
      if (!district && id !== "tidal_lock")
        for (const side of [-1,1]) box(x+side*(w/2-.09),z,.16,d,clearance+thickness,.78);
    }
    if (id === "verdant_vault")
      for (const side of [-1,1]) box(side*13.3,-side*26,.5,.5,2.2,6.4*.62);
    this.solids = solids;
    return this;
  }
  supportAt(p, old) {
    let surface = null;
    for (const b of this.solids)
      if (
        p.x > b.min.x - 0.18 &&
        p.x < b.max.x + 0.18 &&
        p.z > b.min.z - 0.18 &&
        p.z < b.max.z + 0.18 &&
        old.y >= b.max.y - 0.22 &&
        b.max.y > (surface?.max.y ?? this.floorBase)
      )
        surface = b;
    return surface;
  }
  height(p, old) {
    return this.supportAt(p, old)?.max.y ?? this.floorBase;
  }
  slide(old, p) {
    slideAgainstCover(this.solids, old, p);
  }
  clip(pos, dir, limit) {
    clipRay.set(pos, dir);
    let best = limit;
    for (const box of this.solids) {
      if (box.containsPoint(pos)) return 0;
      if (clipRay.intersectBox(box, clipPoint))
        best = Math.min(best, clipPoint.distanceTo(pos));
    }
    return best;
  }
}
