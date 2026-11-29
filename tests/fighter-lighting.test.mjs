import test from "node:test";
import assert from "node:assert/strict";
import { Bone, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  Skeleton, SkinnedMesh, Texture, Uint16BufferAttribute, Vector3 } from "three";
import { dressHuman, fighterPalette } from "../web/fighter-material.js";
import { faceLandmarks } from "../web/face-landmarks.js";
import { reflectDistrict } from "../web/arena-lighting.js";
import { prepareLegacySkinning } from "../web/legacy-skinning.js";
import { prepareShadowLod } from "../web/shadow-lod.js";
import { buildShadow, placeShadow } from "../web/fighter-shadow.js";

test("mirror picks reuse shadow indices, keep touching joints separate and restore the full colour pass", () => {
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute([0,0,0, .001,0,0, .002,0,0, 1,0,0, 0,1,0], 3));
  geo.setAttribute("skinIndex", new Uint16BufferAttribute([0,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,0,0, 0,0,0,0], 4));
  geo.setAttribute("skinWeight", new Float32BufferAttribute(Array.from({length:5}, () => [1,0,0,0]).flat(), 4));
  const original = new Uint16Array(90000);
  for (let i = 0; i < original.length; i += 9) original.set([0,1,3, 0,2,4, 0,1,4], i);
  geo.setIndex(new Uint16BufferAttribute(original, 1));
  const twins = [new SkinnedMesh(geo), new SkinnedMesh(geo)];
  twins.forEach(prepareShadowLod);
  assert.deepEqual(geo.index.array.subarray(0,90000), original);
  assert.equal(geo.index.count, 120000);
  for (const mesh of twins) {
    mesh.onBeforeShadow();
    assert.deepEqual(geo.drawRange, {start:90000, count:30000});
    assert.deepEqual(Array.from(geo.index.array.slice(90000,90003)), [1,2,4]);
    mesh.onAfterShadow();
    assert.deepEqual(geo.drawRange, {start:0, count:90000});
  }
});

test("sole shadows follow planted boots and release on lift, detachment and knockdown", () => {
  const feet = [new Bone(), new Bone()], rig = {feet, head:new Bone(), soles:.1};
  feet[0].position.set(.2, 2.1, .1);
  feet[1].position.set(-.2, 2.6, -.1);
  const actor = {pos:new Vector3(0,2,0), face:new Vector3(0,0,1)};
  const shadow = buildShadow(), {leftSole, rightSole} = shadow.material.uniforms;
  placeShadow(shadow, rig, actor, 0, null, 2);
  assert.ok(leftSole.value.distanceTo(new Vector3(.2,.1,1)) < 1e-8);
  assert.equal(rightSole.value.z, 0);
  actor.partsAway = 8;
  placeShadow(shadow, rig, actor, 0, null, 2);
  assert.equal(leftSole.value.z, 0);
  actor.partsAway = 0;
  placeShadow(shadow, rig, actor, 1, null, 2);
  assert.equal(leftSole.value.z, 0);
  actor.pos.y = 4;
  placeShadow(shadow, rig, actor, 0, null, 2);
  assert.equal(leftSole.value.z, 0);
});

test("metal, glass and damp ground share the district probe while matte courts use hemisphere lighting", () => {
  const root = new Group(), probe = new Texture();
  const finishes = [
    new MeshStandardMaterial({metalness: .6, roughness: .7}),
    new MeshStandardMaterial({roughness: .24}),
    new MeshStandardMaterial({roughnessMap: new Texture(), roughness: .94}),
    new MeshStandardMaterial({roughness: .94}),
  ];
  for (const material of finishes) root.add(new Mesh(undefined, material));
  reflectDistrict(root, probe);
  assert.deepEqual(finishes.map(m => m.envMap === probe), [true, true, true, false]);
});

test("legacy colour and shadow passes address the same bone texture for both mech LODs", () => {
  const root = new Group(), mat = new MeshStandardMaterial();
  mat.onBeforeCompile = shader => { shader.uniforms.stateTint = {value: 0}; };
  const rig = new Skeleton(Array.from({length: 41}, () => new Bone()));
  const lods = [new SkinnedMesh(undefined, mat), new SkinnedMesh(undefined, mat)];
  for (const mesh of lods) {
    mesh.bind(rig);
    root.add(mesh);
  }
  prepareLegacySkinning(root);
  assert.equal(lods[0].customDepthMaterial, lods[1].customDepthMaterial);
  for (const pass of [mat, lods[0].customDepthMaterial]) {
    const shader = {uniforms: {}, vertexShader: "#include <skinning_pars_vertex>"};
    pass.onBeforeCompile(shader);
    assert.equal(Number(pass.defines.BONE_MAP_SIZE), rig.boneTexture.image.width);
    assert.match(shader.vertexShader, /texture2D\(boneTexture/);
    if (pass === mat) assert.ok(shader.uniforms.stateTint);
  }
});

test("hair coverage follows the tilted head, separates fringe from cheek and is shared by mirror picks", () => {
  const [left, right, mouth] = faceLandmarks.yura.slice(0, 3).map(p => new Vector3(...p));
  const center = left.clone().lerp(right, .5);
  const across = right.clone().sub(left).normalize();
  const up = center.clone().sub(mouth);
  up.addScaledVector(across, -up.dot(across));
  const height = up.length(), width = left.distanceTo(center);
  const front = new Vector3().crossVectors(across, up.normalize());
  function point(x, y, z) {
    return center.clone().addScaledVector(across, x * width).addScaledVector(up, y * height)
      .addScaledVector(front, z * width).toArray();
  }
  const points = [point(0, 1.4, -.9), point(0, .4, .6), point(.6, -.6, -.05),
    point(1.9, -1.2, -1.6), point(1.9, -1.2, -1.6)];
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(points.flat(), 3));
  geo.setAttribute("skinIndex", new Uint16BufferAttribute(points.flatMap((_, i) => [i === 4 ? 1 : 0,0,0,0]), 4));
  geo.setAttribute("skinWeight", new Float32BufferAttribute(points.flatMap(() => [1,0,0,0]), 4));
  const source = new MeshStandardMaterial({map: new Texture()});
  const head = new Bone(); head.name = "Head";
  const skeleton = new Skeleton([head, new Bone()]);
  const dress = () => {
    const mesh = new SkinnedMesh(geo, source);
    mesh.bind(skeleton);
    dressHuman(mesh, fighterPalette(), 1, "yura");
  };
  dress();
  const hair = geo.attributes.hairShell, face = geo.attributes.headRegion;
  assert.ok(hair.getW(0) > .95 && hair.getW(1) > .95 && hair.getW(3) > .95);
  assert.ok(face.getW(1) < .2 && face.getW(2) > .95);
  assert.equal(hair.getW(2), 0);
  assert.equal(hair.getW(4), 0);
  dress();
  assert.equal(geo.attributes.hairShell, hair);
  assert.deepEqual(geo.attributes.position.array, new Float32Array(points.flat()));
});

test("packed bind-pose cavity decodes odd vertex counts and shares the result across model clones", async () => {
  const { bakeCavity } = await import("../web/cavity.js");
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute([0,0,0, 0,1,0, 1,0,0], 3));
  // Low nibble first. Six baked levels map to the full normalized byte range.
  g.userData.cavityPairsV1 = Buffer.from([0x25, 0x01]).toString("base64");
  bakeCavity(g);
  const attr = g.getAttribute("cavity");
  assert.equal(attr.normalized, true);
  assert.deepEqual([...attr.array], [255,102,51]);
  bakeCavity(g);
  assert.equal(g.getAttribute("cavity"), attr);
});

test("painted neck and fringe coverage survives both pigment changes and weak head weights", async () => {
  const { deflateSync } = await import("node:zlib");
  const { addHeadRegion, headFrame } = await import("../web/head-region.js");
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute([0,1.60,.18, 0,1.50,.17, 0,1.61,.20], 3));
  g.setAttribute("skinIndex", new Uint16BufferAttribute([0,0,0,0, 1,0,0,0, 0,0,0,0], 4));
  g.setAttribute("skinWeight", new Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0], 4));
  g.userData.complexionV1 = deflateSync(Uint8Array.of(255,255,1)).toString("base64");
  addHeadRegion(g, ["Head","Spine"], headFrame("yura"), "yura");
  const region = g.attributes.headRegion;
  assert.equal(region.getW(0), 1);
  assert.equal(region.getX(1)*region.getW(1), 1);
  assert.equal(region.getW(2), 0);
});
