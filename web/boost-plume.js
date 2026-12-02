// One soft, tapered exhaust per outlet. Local +Z points away from the fighter.
import {
  BufferGeometry,
  Float32BufferAttribute,
  MeshBasicMaterial,
  Mesh,
  Vector3,
  Quaternion,
} from "three";
const rings = [
  [0, 0.7, 0.98, 1, 1],
  [0.09, 1, 0.94, .74, .97],
  [0.31, 0.72, 0.82, .25, .77],
  [0.64, 0.34, 0.40, .085, .42],
  [1, 0.018, 0, .08, .26],
];
const geometry = new BufferGeometry(),
  vertices = [],
  colors = [],
  indices = [];
for (const [i, [z, r, alpha, red, green]] of rings.entries()) {
  for (let j = 0; j < 10; j++) {
    const angle = (j * Math.PI) / 5;
    vertices.push(r * Math.cos(angle), r * Math.sin(angle), z);
    colors.push(red, green, 1, alpha);
    if (i === 0) continue;
    const a = (i - 1) * 10 + j,
      b = (i - 1) * 10 + ((j + 1) % 10);
    indices.push(a, b, a + 10, b, b + 10, a + 10);
  }
}
geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
geometry.setAttribute("color", new Float32BufferAttribute(colors, 4));
geometry.setIndex(indices);
geometry.userData.reusable = true;
export function buildPlumes(root, sockets, color = 0xffffff) {
  const material = new MeshBasicMaterial({
    color,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  return sockets.map((socket) => {
    const plume = new Mesh(geometry, material);
    root.add(plume);
    plume.visible = false;
    return { socket, plume };
  });
}
const trail = new Vector3(),
  local = new Quaternion(),
  forward = new Vector3(0, 0, 1);
export function placePlumes(cur, a) {
  const mecha = cur.rig.binders.length > 0;
  const m=a.move;
  const burn=mecha && m && (m.variant==="meteorKick" || m.variant==="wingWeave" || m.is_beam ||
    m.move_id==="charge_shot" || m.variant==="roseForm");
  const exhaust=burn ? Math.min(1,(a.frame+1)/m.startup_ticks)*
    Math.max(0,1-Math.max(0,a.frame-m.startup_ticks-m.active_ticks)/8) : 0;
  const power = Math.max(a.hot ? 0 : a.thrust,exhaust*(m?.variant==="meteorKick" ? 1 : .65),mecha && a.awake ? .27 : 0);
  const boost = !a.hot && !a.cloak && (a.mobility === "bd" || a.mobility === "coast") ? power : 0;
  cur.root.getWorldQuaternion(local).invert();
  trail
    .set(-a.vel.x, -Math.max(3, a.vel.y + 2.6), -a.vel.z)
    .normalize()
    .applyQuaternion(local);
  for (const [i, { socket, plume }] of cur.plumes.entries()) {
    plume.visible = power > 0.045 && !a.dead && !a.down && !a.stun;
    if(cur.parts && (a.partsAway & (i===0 ? 8 : 4))) plume.visible=false;
    if (!plume.visible) continue;
    cur.root.worldToLocal(socket.getWorldPosition(plume.position));
    if (!mecha) plume.position.addScaledVector(trail, 0.065);
    plume.quaternion.setFromUnitVectors(forward, trail);
    const flicker = 1 + 0.045 * Math.sin(a.time * 0.71 + i);
    const radius = (mecha ? 0.085 : 0.061) * (0.55 + 0.45 * power) * (1 + 1.55 * boost);
    plume.scale.set(radius, radius, (mecha ? 1.25 : 1.06) * power * flicker * (1 + (a.motionFrame<7?1.6:1.24) * boost));
    plume.material.opacity = Math.min(0.91, power * 1.12);
  }
}
