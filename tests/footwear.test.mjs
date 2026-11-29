import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function readSkin(name) {
  const raw = readFileSync(new URL("../assets/fighters/" + name + ".glb", import.meta.url));
  const jsonSize = raw.readUInt32LE(12);
  const gltf = JSON.parse(raw.subarray(20, 20 + jsonSize));
  const bin = raw.subarray(28 + jsonSize);
  function accessor(i) {
    const a = gltf.accessors[i],
      view = gltf.bufferViews[a.bufferView];
    const Type = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[
      a.componentType
    ];
    const components = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
    const values = new Type(
      bin.buffer,
      bin.byteOffset + (view.byteOffset || 0) + (a.byteOffset || 0),
      (view.byteLength - (a.byteOffset || 0)) / Type.BYTES_PER_ELEMENT,
    );
    const stride = view.byteStride ? view.byteStride / Type.BYTES_PER_ELEMENT : components;
    return { count: a.count, get: (row, col = 0) => values[row * stride + col] };
  }
  const p = gltf.meshes[0].primitives[0];
  return {
    positions: accessor(p.attributes.POSITION),
    joints: accessor(p.attributes.JOINTS_0),
    weights: accessor(p.attributes.WEIGHTS_0),
    indices: accessor(p.indices),
    names: gltf.skins[0].joints.map((i) => gltf.nodes[i].name),
  };
}

test("Lily and Yukino can separate their shoes without stretching a triangle between opposite feet", () => {
  for (const name of ["mecha_s_human", "pyro_f"]) {
    const { positions, joints, weights, indices, names } = readSkin(name);
    const sides = new Uint8Array(positions.count);
    for (let i = 0; i < sides.length; i++) {
      if (positions.get(i, 1) >= 0.14) continue;
      for (let k = 0; k < 4; k++)
        if (weights.get(i, k) > 0) {
          const joint = names[joints.get(i, k)];
          if (joint.startsWith("Left")) sides[i] |= 1;
          if (joint.startsWith("Right")) sides[i] |= 2;
        }
    }
    let left = 0,
      right = 0;
    for (let i = 0; i < indices.count; i += 3) {
      const a = indices.get(i),
        b = indices.get(i + 1),
        c = indices.get(i + 2);
      if (Math.max(positions.get(a, 1), positions.get(b, 1), positions.get(c, 1)) >= 0.14) continue;
      const side = sides[a] | sides[b] | sides[c];
      assert.ok(side === 1 || side === 2, name + " has a cross-bound shoe triangle");
      if (side === 1) left++;
      else right++;
    }
    assert.ok(left > 0 && right > 0);
  }
});

test("drawing Rin's sword cannot pull vertices out of either boot", () => {
  const {positions, joints, weights, names} = readSkin("rin");
  const counts = {Left:0, Right:0};
  for (let i=0; i<positions.count; i++) {
    if (positions.get(i,1)>.49) continue;
    const side = positions.get(i,0)>0 ? "Left" : "Right";
    for (let k=0; k<4; k++) {
      if (!weights.get(i,k)) continue;
      assert.ok([side+"UpLeg",side+"Leg",side+"Foot"].includes(names[joints.get(i,k)]));
    }
    counts[side]++;
  }
  assert.ok(counts.Left>100 && counts.Right>100);
});
