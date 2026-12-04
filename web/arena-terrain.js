import {meadowHeight,meadowClearance} from "./mondstadt-ground.js";
import { crossingPosts, courtyardTrees } from "./arena-structures.js";
import * as T from "three";
import { slideAgainstCover } from "./arena-collision.js";

const clipRay = new T.Ray(), clipPoint = new T.Vector3();

// Both the room server and the local renderer use the same collision volumes.
export class ArenaTerrain {
  constructor() {
    this.solids = [];
    this.floorBase = 0;
    this.breakableCover = new Map();
  }
  setStage(stage, id) {
    id = stage.theme ?? id;
    this.layout = stage;
    this.groundHeight = stage.id==="gi_mondstadt" ? meadowHeight : null;
    this.groundClearance = this.groundHeight ? meadowClearance : null;
    this.theme = id;
    this.breakableCover = new Map();
    const solids = [];
    function box(x, z, width, depth, bottom, height) {
      solids.push(new T.Box3(
        new T.Vector3(x-width/2, bottom, z-depth/2),
        new T.Vector3(x+width/2, bottom+height, z+depth/2),
      ));
    }
    for (const [x,z,w,d,h] of stage.cover) box(x,z,w,d,0,h);
    for (const [index,maxHp] of stage.breakableCover ?? []) {
      const box=solids[index];
      box.coverIndex=index;
      this.breakableCover.set(index,{box,maxHp,hp:maxHp});
    }
    for (const layout of stage.crossings ?? []) {
      box(...layout);
      for (const post of crossingPosts(id,layout)) box(...post);
    }
    if (id === "verdant_vault")
      for (const tree of courtyardTrees) box(tree.x,tree.z,tree.trunkWidth,tree.trunkWidth,tree.base,tree.height*.62);
    this.solids = solids;
    return this;
  }
  setCoverHp(index,hp) {
    const cover=this.breakableCover.get(index);
    if (!cover || cover.hp===0 || hp>=cover.hp) return false;
    cover.hp=Math.max(0,hp);
    if (!cover.hp) this.solids.splice(this.solids.indexOf(cover.box),1);
    return true;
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
    return Math.max(this.supportAt(p, old)?.max.y ?? this.floorBase, this.groundHeight?.(p.x,p.z) ?? this.floorBase);
  }
  slide(old, p) {
    slideAgainstCover(this.solids, old, p);
  }
  clip(pos, dir, limit, contact) {
    if (contact) contact.box=null;
    clipRay.set(pos, dir);
    let best = this.groundClearance?.(pos,dir,limit) ?? limit;
    for (const box of this.solids) {
      if (box.containsPoint(pos)) {
        if (contact) contact.box=box;
        return 0;
      }
      if (clipRay.intersectBox(box, clipPoint)) {
        const distance=clipPoint.distanceTo(pos);
        if (distance<best || (contact && !contact.box && distance===best)) {
          best=distance;
          if (contact) contact.box=box;
        }
      }
    }
    return best;
  }
}
