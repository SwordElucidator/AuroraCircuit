// Cross-sections are [height, lateral offset, depth offset, half-width, half-depth].
// Separate strips keep the armour folds crisp while normals follow each curved strip.
import * as T from "three";

const rim = [
  [1, 0],
  [0.62, -0.72],
  [0, -1],
  [-0.62, -0.72],
  [-1, 0],
  [-0.57, 0.72],
  [0, 1],
  [0.57, 0.72],
];
const shade = [0.72, 0.67, 0.63, 0.72, 0.86, 1, 0.96, 0.83];
// Shape-preserving cubic interpolation in physical height. The zero-crossing
// rule preserves a sharp tip or a deliberate shoulder between two plates.
export function roundedSections(sections, divisions) {
  const tangent = (a, b) => (a * b > 0 ? (2 * a * b) / (a + b) : 0);
  const rows = [];
  for (let i = 0; i < sections.length - 1; i++) {
    const b = sections[i],
      c = sections[i + 1],
      a = sections[i - 1],
      d = sections[i + 2],
      span = c[0] - b[0];
    for (let j = 0; j < divisions; j++) {
      const t = j / divisions;
      rows.push(
        b.map((v, k) => {
          if (!k) return v + t * span;
          const diff = c[k] - v,
            slope = diff / span;
          const m = a ? span * tangent((v - a[k]) / (b[0] - a[0]), slope) : diff;
          const n = d ? span * tangent(slope, (d[k] - c[k]) / (d[0] - c[0])) : diff;
          return v + diff * t * t * (3 - 2 * t) + t * (1 - t) * ((1 - t) * m - t * n);
        }),
      );
    }
  }
  rows.push(sections.at(-1));
  return rows;
}

export function shellGeometry(control) {
  const sections = roundedSections(control, 4);
  const points = [],
    colors = [],
    index = [];
  for (let face = 0; face < rim.length; face++) {
    const start = points.length / 3;
    for (const [y, x, z, rx, rz] of sections) {
      for (const [u, v] of [rim[face], rim[(face + 1) % rim.length]]) {
        points.push(x + u * rx, y, z + v * rz);
        const c = shade[face];
        colors.push(c, c, c);
      }
    }
    for (let j = 0; j < sections.length - 1; j++) {
      const n = start + j * 2;
      index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
  }
  for (const end of [0, sections.length - 1]) {
    const [y, x, z, rx, rz] = sections[end],
      start = points.length / 3;
    for (const [u, v] of rim) {
      points.push(x + u * rx, y, z + v * rz);
      colors.push(0.8, 0.8, 0.8);
    }
    for (let i = 1; i < rim.length - 1; i++) {
      if (end) index.push(start, start + i, start + i + 1);
      else index.push(start, start + i + 1, start + i);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}
// A honed edge narrows along a curved spine. The ridge shifts towards the tip.
export function bladeGeometry(length, width, sweep = 0, depth = 0.22) {
  return shellGeometry([
    [0, 0, 0, width * 0.52, width * depth],
    [length * 0.09, 0, 0, width, width * depth],
    [length * 0.38, sweep * 0.11, 0, width * 0.91, width * depth * 0.88],
    [length * 0.66, sweep * 0.34, 0, width * 0.72, width * depth * 0.64],
    [length * 0.84, sweep * 0.65, 0, width * 0.45, width * depth * 0.42],
    [length, sweep, 0, 0.0008, 0.0008],
  ]);
}
const ramp = new T.DataTexture(
  new Uint8Array([68, 73, 90, 255, 145, 152, 170, 255, 224, 229, 238, 255, 252, 253, 255, 255]),
  4,
  1,
  T.RGBAFormat,
);
ramp.minFilter = ramp.magFilter = T.NearestFilter;
ramp.needsUpdate = true;
ramp.userData.sharedFx = true;
export function cel(tint, vertexColors = false, light = 0.025) {
  return new T.MeshToonMaterial({
    color: tint,
    gradientMap: ramp,
    vertexColors,
    emissive: tint,
    emissiveIntensity: light,
  });
}
