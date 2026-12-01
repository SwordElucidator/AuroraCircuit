import {
  BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute,
  Group, Mesh, MeshBasicMaterial, Vector2, Vector3,
} from "three";
import { frostSprinting } from "./locomotion.js";

const axis = new Vector3(), localZ = new Vector3(0, 0, 1);
const targetLens = new Vector2(); // FOV in degrees, roll in radians.
const clamp01 = n => Math.max(0, Math.min(1, n));

// These offsets belong to one viewport. The camera used to read the controls
// keeps its normal heading, even when two players step in opposite directions.
export function sampleMobilityLens(offset, camera, a, dt, snap, motionStyle) {
  const t = a.motionFrame;
  targetLens.set(0, 0);
  if (!a.dead && !a.down && !a.stun) {
    if (a.mobility === "bd") {
      const ignition = Math.exp(-Math.max(0, t - 2) / 5);
      targetLens.x = 1.4 + 1.5 * ignition;
    } else if (a.mobility === "step") {
      axis.copy(a.impulse).transformDirection(camera.matrixWorldInverse);
      targetLens.y = (motionStyle === "steady" ? 0 : motionStyle === "light" ? -.003 : -.011) * axis.x * (.35 + .65 * Math.exp(-t / 5));
    }
  }
  offset.lerp(targetLens, snap ? 1 : -Math.expm1(-dt * 22));
  if (targetLens.lengthSq() === 0 && offset.lengthSq() < 1e-8) offset.set(0, 0);
  return offset.lengthSq() > 0;
}

export function applyMobilityLens(camera, offset) {
  camera.fov += offset.x;
  camera.updateProjectionMatrix();
  camera.rotateZ(offset.y);
}

function energyMesh(geometry) {
  const mesh = new Mesh(geometry, new MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false,
    side: DoubleSide, toneMapped: false, forceSinglePass: true,
  }));
  mesh.visible = false;
  return mesh;
}

// A fan of tapered jet lobes. The white ridgeline occupies only the centre
// of each lobe, leaving a saturated edge visible against a sunlit stage.
function ignitionGeometry() {
  const vertices = [], colors = [], indices = [];
  for (const [i, angle] of [.18, 1.34, 2.75, 3.64, 5.12, 5.78].entries()) {
    const x = Math.cos(angle), y = Math.sin(angle);
    const reach = [.95, .74, 1.08, .67, .83, .60][i];
    const base = vertices.length / 3;
    for (const [z, radius, width, alpha] of [
      [0, .035, .04, .60], [.22, .18, .12, 1], [.58, .38, .095, .83], [1, .62, 0, 0],
    ]) {
      for (const edge of [-1, 0, 1]) {
        vertices.push((x * radius - y * width * edge) * reach,
          (y * radius + x * width * edge) * reach, z * reach);
        if (edge) colors.push(.08 + .18 * z, .31 - .22 * z, 1, alpha * .58);
        else colors.push(.94 - .46 * z, 1 - .24 * z, 1, alpha);
      }
    }
    for (let row = 0; row < 3; row++)
      for (let col = 0; col < 2; col++) {
        const n = base + row * 3 + col;
        indices.push(n, n + 3, n + 1, n + 1, n + 3, n + 4);
      }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  geometry.userData.reusable = true;
  return geometry;
}
const flareGeometry = ignitionGeometry();
const sections = 13;
const bands = [
  // Height, side offset, half-width, climb toward the tail, edge tint.
  [.87, 0, .21, .06, new Color(0x4786ff)],
  [1.02, -.17, .052, .31, new Color(0x8978ff)],
  [.69, .19, .043, -.15, new Color(0x38beff)],
];
function stepGeometry() {
  const geometry = new BufferGeometry(), index = [];
  const count = sections * bands.length * 3;
  geometry.setAttribute("position", new Float32BufferAttribute(count * 3, 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute("color", new Float32BufferAttribute(count * 4, 4).setUsage(DynamicDrawUsage));
  for (let row = 0; row < sections - 1; row++)
    for (let band = 0; band < bands.length; band++)
      for (let col = 0; col < 2; col++) {
        const n = (row * bands.length + band) * 3 + col, next = n + bands.length * 3;
        index.push(n, next, n + 1, n + 1, next, next + 1);
      }
  geometry.setIndex(index);
  return geometry;
}
export function buildMobilityFx(glint) {
  const root = new Group(), flare = energyMesh(flareGeometry), sweep = energyMesh(stepGeometry());
  sweep.frustumCulled = false; // Vertices are written in world space.
  glint.visible = false;
  root.add(flare, glint, sweep);
  return { root, flare, glint, sweep, start: -Infinity, kind: null, direction: new Vector3(),
    path: Array.from({ length: sections }, () => new Vector3()) };
}
export function startMobilityFx(fx, e) {
  fx.kind = e.type;
  fx.start = e.frame - 1;
  fx.direction.copy(e.a.impulse).normalize();
  fx.path[0].copy(e.pos);
  fx.last = 0;
}
// Keep step positions on the simulation clock, including ticks skipped by a slow display.
export function recordStep(fx, a, frame) {
  const i = frame - fx.start;
  if (fx.kind === "step" && i >= 0 && i < sections) {
    fx.path[i].copy(a.pos);
    fx.last = i;
  }
}
function placeSweep(fx, a, age) {
  const { geometry } = fx.sweep;
  const { position, color } = geometry.attributes;
  const last = Math.min(fx.last, Math.ceil(age) - 1);
  const head = Math.min(last + 1, sections - 1);
  if (head < 1 || age >= 17) return;
  // Once the brake begins the trace stays on the traversed path and burns away tail first.
  const fade = clamp01((17 - age) / 6);
  const nx = -fx.direction.z, nz = fx.direction.x;
  for (let row = 0; row <= head; row++) {
    const p = row === head ? a.pos : fx.path[row];
    const behind = row === head ? 0 : age - row;
    const tail = clamp01(behind / Math.min(age, 9));
    const width = (.42 + .72 * Math.sin(Math.PI * tail)) * (1 - tail);
    const opacity = (1 - tail * tail) * fade;
    for (const [b, [height, side, radius, climb, tint]] of bands.entries()) {
      for (const edge of [-1, 0, 1]) {
        const i = (row * bands.length + b) * 3 + edge + 1;
        const lateral = side * (1 + tail) + edge * radius * width * .72;
        const arc = climb * (tail * tail - .55 * Math.sin(Math.PI * tail));
        position.setXYZ(i, p.x + nx * lateral, p.y + height + arc +
          edge * radius * width, p.z + nz * lateral);
        if (edge) color.setXYZW(i, tint.r, tint.g, tint.b, opacity * .05);
        else color.setXYZW(i, .78 - .58 * tail, .96 - .39 * tail, 1, opacity * .96);
      }
    }
  }
  geometry.setDrawRange(0, head * bands.length * 12);
  position.needsUpdate = color.needsUpdate = true;
  fx.sweep.visible = true;
}
export function placeMobilityFx(fx, a, frame) {
  fx.flare.visible = fx.glint.visible = fx.sweep.visible = false;
  const age = frame - fx.start;
  if (age < 0 || age >= 17 || a.dead || a.down || a.stun || a.cloak) return;
  if (fx.kind === "step" && (a.mobility === "step" || a.mobility === "stepBrake")) {
    placeSweep(fx, a, age);
  } else if (fx.kind === "dash" && a.mobility === "bd" && !a.hot && age < 11 && !frostSprinting(a)) {
    const jet = fx.flare, t = age / 11;
    axis.copy(fx.direction).negate();
    jet.position.copy(a.pos).addScaledVector(axis, .19);
    jet.position.y += .92;
    jet.quaternion.setFromUnitVectors(localZ, axis);
    const spread = .66 + .75 * Math.sin(Math.PI * t);
    jet.scale.set(spread, spread, 1.45 + .95 * Math.sin(Math.PI * t));
    jet.material.opacity = (1 - t * t);
    jet.visible = true;
    fx.glint.position.copy(jet.position).addScaledVector(axis, .26);
    fx.glint.scale.setScalar(2.6 - t);
    fx.glint.material.opacity = .95 * (1 - t) ** 1.3;
    fx.glint.visible = true;
  }
}
