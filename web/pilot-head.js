import { BufferGeometry, Float32BufferAttribute, Mesh, Uint8BufferAttribute, Vector3 } from "three";

// Take Lily's own face, fringe and ribbon from her bind pose. The neckline sits
// inside the gorget. Compact the indices so the dress and limbs are not drawn.
export function lilyPilotHead(asset) {
  const scene = asset.scene;
  scene.updateMatrixWorld(true);
  const skin = scene.getObjectByProperty("isSkinnedMesh", true);
  const anchor = scene.getObjectByName("Head").getWorldPosition(new Vector3());
  const original = skin.geometry,
    tri = original.index;
  const point = new Vector3(),
    pos = [],
    normals = [],
    tex = [],
    region = [],
    indices = [];
  const xyz = original.attributes.position,
    uv = original.attributes.uv,
    normal = original.attributes.normal;
  const remap = new Int32Array(xyz.count).fill(-1);
  const mask = (t) => Math.round(Math.max(0, Math.min(1, t)) * 255);
  for (let i = 0; i < xyz.count; i++) {
    skin.getVertexPosition(i, point).applyMatrix4(skin.matrixWorld).sub(anchor);
    // The outer bows can spread beyond the cheeks. Low side hair ends inside
    // the cheek guards; shoulders and outstretched hands fall below this cut.
    if (point.y < -0.022 || Math.abs(point.x) > 0.172 || point.z < -0.181) continue;
    remap[i] = pos.length / 3;
    pos.push(point.x, point.y, point.z);
    normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
    tex.push(uv.getX(i), uv.getY(i));
    region.push(255, mask((point.y + 0.022) / 0.295), mask(0.5 + point.x / 0.24));
  }
  for (let i = 0; i < tri.count; i += 3) {
    const a = remap[tri.getX(i)],
      b = remap[tri.getX(i + 1)],
      c = remap[tri.getX(i + 2)];
    if (a >= 0 && b >= 0 && c >= 0) indices.push(a, b, c);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(tex, 2));
  geometry.setAttribute("headRegion", new Uint8BufferAttribute(region, 3, true));
  geometry.setIndex(indices);
  const head = new Mesh(geometry, skin.material);
  head.name = "LilyPilot";
  return head;
}
