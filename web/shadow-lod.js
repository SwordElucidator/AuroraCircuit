import { BufferAttribute } from "three";

const ranges = new WeakMap();
const components = ["getX", "getY", "getZ", "getW"];
const divisions = 96, stride = divisions + 2;

// A shadow texel covers several centimetres on these maps. Collapse triangles
// in bind space, keeping opposite limbs in separate cells even if they touch.
export function buildShadowRange(geometry) {
  const { position, skinIndex, skinWeight } = geometry.attributes;
  const original = geometry.index.array;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const {min, max} = geometry.boundingBox;
  const span = Math.max(max.x - min.x, max.y - min.y, max.z - min.z);
  if (span <= 0) return null;
  const scale = divisions / span;
  const cells = new Map(), cellOf = new Uint32Array(position.count);
  const nearest = [], distances = [];
  for (let i = 0; i < position.count; i++) {
    const x = (position.getX(i) - min.x) * scale;
    const y = (position.getY(i) - min.y) * scale;
    const z = (position.getZ(i) - min.z) * scale;
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    let strongest = "getX", weight = skinWeight.getX(i);
    for (let j = 1; j < 4; j++) {
      const next = skinWeight[components[j]](i);
      if (next > weight) { strongest = components[j]; weight = next; }
    }
    const bone = skinIndex[strongest](i);
    const key = ((bone * stride + iz) * stride + iy) * stride + ix;
    let cell = cells.get(key);
    if (cell === undefined) {
      cell = nearest.length;
      cells.set(key, cell);
      nearest.push(i);
      distances.push(Infinity);
    }
    const d = (x - ix - .5) ** 2 + (y - iy - .5) ** 2 + (z - iz - .5) ** 2;
    if (d < distances[cell]) { distances[cell] = d; nearest[cell] = i; }
    cellOf[i] = cell;
  }
  const proxy = [];
  for (let i = 0; i < original.length; i += 3) {
    const a = cellOf[original[i]], b = cellOf[original[i+1]], c = cellOf[original[i+2]];
    if (a !== b && b !== c && c !== a) proxy.push(nearest[a], nearest[b], nearest[c]);
  }
  if (!proxy.length || proxy.length >= original.length * .75) return null;
  // Both passes use the same vertex buffers, morph targets and bone palette.
  // One index buffer lets r160 change ranges without rebinding its VAO.
  const indices = new original.constructor(original.length + proxy.length);
  indices.set(original);
  indices.set(proxy, original.length);
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.setDrawRange(0, original.length);
  return { full: original.length, shadow: proxy.length };
}

export function prepareShadowLod(mesh) {
  const g = mesh.geometry;
  if (!mesh.isSkinnedMesh || !g.index || g.index.count < 90000 || g.groups.length) return;
  if (!ranges.has(g)) {
    if (g.drawRange.start !== 0 || g.drawRange.count < g.index.count) return;
    ranges.set(g, buildShadowRange(g));
  }
  const range = ranges.get(g);
  if (!range) return;
  mesh.onBeforeShadow = () => g.setDrawRange(range.full, range.shadow);
  mesh.onAfterShadow = () => g.setDrawRange(0, range.full);
}
