import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { rigFor } from "../web/choreography.js";
import { buildGear } from "../web/held-gear.js";
import { mountIronAngel } from "../web/rose-mecha.js";
import { buildCafeGuitar } from "../web/cafe-guitar.js";
const v = () => new T.Vector3();
const uniq = items => [...new Set(items)];
const read = path => readFileSync(new URL("../"+path,import.meta.url));

// Preserve skins, mesh bounds and animation samplers, skipping only material/texture loading.
// GLTFLoader then applies the same accessor decoding, bind transforms and clip naming as View.
export async function loadRig(form, assetPath) {
  const custom = form === "mecha_s_mecha",
    file = assetPath ?? ("assets/fighters/" + (custom ? "iron_angel" : form) + ".glb");
  const raw = read(file),
    n = raw.readUInt32LE(12),
    doc = JSON.parse(raw.subarray(20, 20 + n));
  const jointNames = uniq(doc.skins.flatMap((s) => s.joints)).map((i) => doc.nodes[i].name);
  for (const mesh of doc.meshes) for (const primitive of mesh.primitives) delete primitive.material;
  const json = Buffer.from(JSON.stringify(doc)),
    padded = (json.length + 3) & ~3;
  const binary = raw.subarray(20 + n),
    glb = Buffer.alloc(20 + padded + binary.length, 32);
  raw.copy(glb, 0, 0, 20);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(padded, 12);
  json.copy(glb, 20);
  binary.copy(glb, 20 + padded);
  const { scene: model, animations } = await new GLTFLoader().parseAsync(
    glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length),
    "",
  );
  model.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(model, true);
  const scale = custom
    ? 1.7 / (model.getObjectByName("Head").getWorldPosition(v()).y - bounds.min.y)
    : 1.9 / (bounds.max.y - bounds.min.y);
  model.scale.multiplyScalar(scale);
  model.position.y -= bounds.min.y * scale;
  const root = new T.Group(),
    body = new T.Group();
  root.add(body);
  body.add(model);
  const gear = buildGear(root, model, form),
    muzzles = custom ? mountIronAngel(model) : [];
  const rig = rigFor(model, form, custom ? [] : animations);
  if (form === "suzune") rig.guitar = buildCafeGuitar(rig);
  const bones = jointNames.map((name) => {
    const joint = model.getObjectByName(name);
    assert(joint, "Missing joint " + name);
    return { name, joint, bind: joint.quaternion.clone().normalize(), max: 0, combatMax: 0 };
  });
  return { root, body, model, gear, muzzles, rig, bones, file, scale, clips: animations.map((c) => c.name) };
}
