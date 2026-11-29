// Closed armour panels lofted through transverse sections [y, x, z, half-width, half-depth].
// A rounded cross-section reflects light across the panel; the raised centreline
// and narrow bevel along either edge still read as a stamped shell.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { cel, roundedSections } from "./anime-modeling.js";

function loft(sections, angular = 40) {
  const coords = [],
    index = [];
  const rows = roundedSections(sections, 5);
  for (const [row, [y, x, z, w, depth]] of rows.entries()) {
    for (let j = 0; j < angular; j++) {
      const angle = (2 * Math.PI * j) / angular;
      const sx = Math.sin(angle),
        cz = Math.cos(angle);
      coords.push(x + w * sx, y, z + depth * Math.sign(cz) * Math.abs(cz) ** 0.81);
      if (row === 0) continue;
      const next = (j + 1) % angular;
      const lo = (row - 1) * angular,
        hi = row * angular;
      index.push(lo + j, lo + next, hi + j, lo + next, hi + next, hi + j);
    }
  }
  // Keep the cap normal separate from the rim. Sections are ordered bottom to top.
  for (const row of [0, rows.length - 1]) {
    const [y, x, z] = rows[row];
    const centre = coords.length / 3;
    coords.push(x, y, z);
    coords.push(...coords.slice(row * angular * 3, (row + 1) * angular * 3));
    for (let j = 0; j < angular; j++) {
      const p = centre + 1 + j,
        q = centre + 1 + ((j + 1) % angular);
      if (row === 0) index.push(centre, q, p);
      else index.push(centre, p, q);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

// Form a shallow stamped plate around a drawn 3-D perimeter. Rounding each
// corner in the plane preserves the pointed outline while catching a thin rim.
function stampedPlate(outline, relief, rear, surfaceAt) {
  const sign = rear ? -1 : 1;
  const border = outline.map((p) => new T.Vector3(...p));
  const centre = border.reduce((sum, v) => sum.add(v), new T.Vector3()).divideScalar(border.length);
  const winding = border.reduce((sum, p, i) => {
    const q = border[(i + 1) % border.length];
    return sum + p.x * q.y - q.x * p.y;
  }, 0);
  if (sign * winding < 0) border.reverse();
  const edge = [];
  border.forEach((p, i) => {
    const near = border[(i + border.length - 1) % border.length];
    const far = border[(i + 1) % border.length];
    const curve = new T.QuadraticBezierCurve3(p.clone().lerp(near, 0.11), p, p.clone().lerp(far, 0.11));
    edge.push(...curve.getPoints(4));
  });
  const coords = [],
    indices = [],
    count = edge.length;
  const steps = [
    [1, -0.2],
    [1, 0],
    [0.91, 0.48],
    [0.72, 0.68],
    [0.48, 0.85],
    [0.24, 0.96],
  ];
  for (const [row, [scale, height]] of steps.entries()) {
    for (let j = 0; j < count; j++) {
      const p = centre.clone().lerp(edge[j], scale);
      coords.push(p.x, p.y, surfaceAt(p, sign) + sign * relief * height);
      if (row === 0) continue;
      const a = (row - 1) * count + j,
        b = (row - 1) * count + ((j + 1) % count);
      indices.push(a, b, a + count, b, b + count, a + count);
    }
  }
  const tip = coords.length / 3;
  coords.push(centre.x, centre.y, surfaceAt(centre, sign) + sign * relief);
  for (let j = 0; j < count; j++) indices.push(tip - count + j, tip - count + ((j + 1) % count), tip);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Fit appliqués to the actual shell, including the curved area between their
// corners. The XY grid is used only while building a joint. In a match the
// fitted plate and its supporting shell are one static vertex buffer.
function shellProfile() {
  const cells = new Map(),
    cell = 0.035;
  const key = (x, y) => x + 256 * y;
  return {
    record(geometry) {
      const pos = geometry.attributes.position.array,
        index = geometry.index.array;
      for (let i = 0; i < index.length; i += 3) {
        const a = index[i] * 3,
          b = index[i + 1] * 3,
          c = index[i + 2] * 3;
        const x = pos[a],
          y = pos[a + 1],
          z = pos[a + 2];
        const bx = pos[b] - x,
          by = pos[b + 1] - y,
          cx = pos[c] - x,
          cy = pos[c + 1] - y;
        const area = bx * cy - by * cx;
        if (Math.abs(area) < 1e-10) continue;
        const tri = [x, y, z, cy / area, -cx / area, -by / area, bx / area, pos[b + 2] - z, pos[c + 2] - z];
        const x1 = Math.floor((x + Math.min(0, bx, cx)) / cell),
          x2 = Math.floor((x + Math.max(0, bx, cx)) / cell);
        const y1 = Math.floor((y + Math.min(0, by, cy)) / cell),
          y2 = Math.floor((y + Math.max(0, by, cy)) / cell);
        for (let row = y1; row <= y2; row++)
          for (let col = x1; col <= x2; col++) {
            const id = key(col, row);
            if (!cells.has(id)) cells.set(id, []);
            cells.get(id).push(tri);
          }
      }
    },
    depth(p, sign) {
      const triangles = cells.get(key(Math.floor(p.x / cell), Math.floor(p.y / cell)));
      let outer = sign * p.z;
      if (triangles)
        for (const t of triangles) {
          const x = p.x - t[0],
            y = p.y - t[1],
            u = x * t[3] + y * t[4],
            v = x * t[5] + y * t[6];
          if (u >= 0 && v >= 0 && u + v <= 1)
            outer = Math.max(outer, sign * (t[2] + u * t[7] + v * t[8]) + 0.0025);
        }
      return sign * outer;
    },
  };
}

// Bake stationary pieces into a coloured mesh per joint and finish. Movable
// sleeves and the two folding wing cases keep independent transforms.
export function armourWorkshop() {
  const groups = new Map(),
    profiles = new Map(),
    surface = cel(0xffffff, true, 0);
  const lamp = cel(0xffffff, true, 0);
  const matrix = new T.Matrix4(),
    rotation = new T.Quaternion(),
    paint = new T.Color();
  function add(parent, geometry, tint, at = [0, 0, 0], angles = [0, 0, 0], scale = [1, 1, 1], glow = false) {
    matrix.compose(
      new T.Vector3(...at),
      rotation.setFromEuler(new T.Euler(...angles)),
      new T.Vector3(...scale),
    );
    geometry.applyMatrix4(matrix);
    geometry.deleteAttribute("uv");
    paint.setHex(tint);
    const rgb = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) paint.toArray(rgb, i);
    geometry.setAttribute("color", new T.BufferAttribute(rgb, 3));
    if (!groups.has(parent)) groups.set(parent, [[], []]);
    groups.get(parent)[glow ? 1 : 0].push(geometry);
    profiles.get(parent)?.record(geometry);
  }
  return {
    plate(parent, tint, outline, relief = 0.012, rear = false, glow = false) {
      if (!profiles.has(parent)) {
        const profile = shellProfile();
        for (const batch of groups.get(parent) || []) for (const geo of batch) profile.record(geo);
        profiles.set(parent, profile);
      }
      const geometry = stampedPlate(outline, relief, rear, profiles.get(parent).depth);
      add(parent, geometry, tint, undefined, undefined, undefined, glow);
    },
    panel(parent, tint, sections, at, angles) {
      add(parent, loft(sections), tint, at, angles);
    },
    oval(parent, tint, at, scale, angles, glow = false) {
      add(parent, new T.SphereGeometry(1, 24, 16), tint, at, angles, scale, glow);
    },
    seam(parent, tint, points, r, glow = false) {
      const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
      add(
        parent,
        new T.TubeGeometry(path, Math.max(8, points.length * 3), r, 8, false),
        tint,
        undefined,
        undefined,
        undefined,
        glow,
      );
    },
    ring(parent, tint, at, radius, tube, angles = [0, 0, 0]) {
      add(parent, new T.TorusGeometry(radius, tube, 8, 32), tint, at, angles);
    },
    finish() {
      lamp.emissive.setRGB(1,1,1);
      lamp.emissiveIntensity = .92;
      // dressEquipment shares a program key across mounts. Keep the coloured
      // emission hook distinct from unlit panels with the same vertex layout.
      lamp.defines.PIGMENT_LAMP=1;
      // Both scabbards share the batch but retain the authored cyan and violet.
      lamp.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace("#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\ntotalEmissiveRadiance*=vColor.rgb;");
      };
      for (const [parent, batches] of groups) {
        batches.forEach((pieces, i) => {
          if (pieces.length) parent.add(new T.Mesh(mergeGeometries(pieces), i ? lamp : surface));
        });
      }
    },
  };
}
