import {Box3, Matrix4} from "three";

// Keep the outside of the assembled model on the collision envelope. Reserve
// relief inside it for signs, trim and roof courses so the depth buffer can
// distinguish them from the backing wall across the arena.
export function fitSolidSkin(parts,x,z,w,d,bottom,h) {
  const envelope = new Box3();
  for (const part of parts) envelope.union(part.bounds);
  const affine = new Matrix4();
  for (const [axis,lo,hi] of [["x",x-w/2,x+w/2],["y",bottom,bottom+h],["z",z-d/2,z+d/2]]) {
    const min = envelope.min[axis], max = envelope.max[axis];
    if (min >= lo && max <= hi) continue;
    const skin = Math.min(.08, (hi-lo)*.15);
    const fit = n => {
      if (min < lo && n < lo+skin) return lo + skin*(n-min)/(lo+skin-min);
      if (max > hi && n > hi-skin) return hi - skin*(max-n)/(max-hi+skin);
      return n;
    };
    for (const {matrix,bounds} of parts) {
      const a = bounds.min[axis], b = bounds.max[axis], low = fit(a), high = fit(b);
      if (low === a && high === b) continue;
      const scale = b-a > 1e-9 ? (high-low)/(b-a) : 1;
      affine.makeScale(axis==="x"?scale:1,axis==="y"?scale:1,axis==="z"?scale:1);
      const offset = low-a*scale;
      affine.setPosition(axis==="x"?offset:0,axis==="y"?offset:0,axis==="z"?offset:0);
      matrix.premultiply(affine);
    }
  }
}
