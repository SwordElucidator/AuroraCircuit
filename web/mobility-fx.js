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
  // A continuous cyan core joins the fan at the nozzle, including in rear view.
  const core=[
    [0,.08,1,1,1,1],[.16,.18,.70,1,1,1],
    [.43,.14,.12,.91,1,.90],[.95,.01,.04,.36,1,0],
  ];
  for(const [row,[z,r,red,green,blue,alpha]] of core.entries()) {
    for(let j=0;j<8;j++) {
      const theta=j*Math.PI/4;
      vertices.push(r*Math.cos(theta),r*Math.sin(theta),z);
      colors.push(red,green,blue,alpha);
      if (row>0) {
        const from=(row-1)*8+j,next=(row-1)*8+(j+1)%8;
        indices.push(from,next,from+8,next,next+8,from+8);
      }
    }
  }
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
        if (edge) colors.push(.025 + .06 * z, .16 - .10 * z, .95, alpha * .94);
        else colors.push(1 - .75 * z, 1 - .18 * z, 1, alpha);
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
  [.87, 0, .26, .09, new Color(0x30ffcb),new Color(0x8bed32)],
  [1.09, -.16, .15, .38, new Color(0xffc843),new Color(0xff4581)],
  [.65, .17, .16, -.23, new Color(0x489dff),new Color(0xb350ff)],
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
export function startMobilityFx(fx, e, meleeCancel=false) {
  fx.kind = e.type;
  fx.start = e.frame - 1;
  fx.direction.copy(e.a.impulse).normalize();
  fx.path[0].copy(e.pos);
  fx.meleeCancel=meleeCancel;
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
function placeSweep(fx, a, age, reduced) {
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
    const width = (.66 + .80 * Math.sin(Math.PI * tail)) * (1 - tail) * (fx.meleeCancel ? 1.20 : 1);
    const opacity = (1 - tail * tail) * fade * (reduced ? .52 : 1);
    for (const [b, [height, side, radius, climb, tint, end]] of bands.entries()) {
      const blend=Math.min(1,tail*1.4);
      const r=tint.r+(end.r-tint.r)*blend,g=tint.g+(end.g-tint.g)*blend,blue=tint.b+(end.b-tint.b)*blend;
      for (const edge of [-1, 0, 1]) {
        const i = (row * bands.length + b) * 3 + edge + 1;
        const lateral = side * (1 + tail) + edge * radius * width * .72;
        const arc = climb * (tail * tail - .55 * Math.sin(Math.PI * tail));
        position.setXYZ(i, p.x + nx * lateral, p.y + height + arc +
          edge * radius * width, p.z + nz * lateral);
        if (edge) color.setXYZW(i,r*.75,g*.75,blue*.75,opacity*.66);
        else {
          const white=(b===0 ? .88 : .12)*(1-tail);
          color.setXYZW(i,r+(1-r)*white,g+(1-g)*white,blue+(1-blue)*white,opacity);
        }
      }
    }
  }
  geometry.setDrawRange(0, head * bands.length * 12);
  position.needsUpdate = color.needsUpdate = true;
  fx.sweep.visible = true;
}
export function placeMobilityFx(fx, a, frame, reduced=false) {
  fx.flare.visible = fx.glint.visible = fx.sweep.visible = false;
  const age = frame - fx.start;
  if (age < 0 || age >= 17 || a.dead || a.down || a.stun || a.cloak) return;
  if (fx.kind === "step" && (a.mobility === "step" || a.mobility === "stepBrake")) {
    placeSweep(fx,a,age,reduced);
    // Anchor the glint to take-off, so the moving silhouette separates from it.
    if (!reduced && age<6) {
      fx.glint.position.copy(fx.path[0]);
      fx.glint.position.y+=.98;
      fx.glint.material.color.setHex(0xffe5cc);
      fx.glint.material.opacity=.92*(1-age/6);
      fx.glint.scale.set(3.6+(fx.meleeCancel ? 1.2 : 0),2.3,1);
      fx.glint.visible=true;
    }
  } else if (fx.kind === "dash" && a.mobility === "bd" && !a.hot && age < 14) {
    if (frostSprinting(a)) {
      // The submerged ground dash reads at the ice surface. Keep its wake ice-blue.
      if (!reduced && age<7) {
        fx.glint.position.copy(fx.path[0]);fx.glint.position.y+=.22;
        fx.glint.material.color.setHex(0x9cefff);
        fx.glint.material.opacity=.88*(1-age/7);
        fx.glint.scale.set(3.2,1.25,1);fx.glint.visible=true;
      }
      return;
    }
    const jet = fx.flare, t = age / 14;
    axis.copy(fx.direction).negate();
    jet.position.copy(a.pos).addScaledVector(axis, .40);
    jet.position.y += .92;
    jet.quaternion.setFromUnitVectors(localZ, axis);
    const spread = 1.32 + .83 * Math.sin(Math.PI * t);
    jet.scale.set(spread, spread, 2.65 + 1.25 * Math.sin(Math.PI * t));
    jet.material.opacity = (1 - t * t)*(reduced ? .55 : 1);
    jet.visible = true;
    fx.glint.position.copy(jet.position).addScaledVector(axis, .58);
    fx.glint.scale.setScalar(3.6 - 1.8*t);
    fx.glint.material.color.setHex(0xb4efff);
    fx.glint.material.opacity = (1 - t) ** 1.8;
    fx.glint.visible = !reduced;
  }
}
