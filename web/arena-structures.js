// Shared bridge footprint for the room server, the renderer and its contact shadows.
export function crossingPosts(id, [x,z,w,d,clearance]) {
  const district = id === "cloud_harvest" || id === "polar_dock";
  const inset = district ? .48 : .39;
  const width = district ? (id === "cloud_harvest" ? .58 : .72) : (id === "tidal_lock" ? .39 : .53);
  const posts = [];
  for (const i of [-1,1]) for (const j of [-1,1])
    posts.push([x+i*(w/2-inset),z+j*(d/2-inset),width,width,0,clearance]);
  return posts;
}

// The two courtyard trees are rooted in the open ground beside the crossing.
export const courtyardTrees = [-1,1].map(side => ({
  x:side*13.3, z:-side*26, base:0, height:6.4, trunkWidth:.5, phase:side*.8,
}));
