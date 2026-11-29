// Accessories are fitted on the unposed skin once. Their mounts then follow
// the original skeleton, including during rolls, recoil and transformations.
import { Float32BufferAttribute, Group, Matrix4, SkinnedMesh, Uint16BufferAttribute, Vector3 } from "three";
import { armourWorkshop } from "./armour-surface.js";

function fittingRoom(model) {
  const skin = model.getObjectByProperty("isSkinnedMesh", true);
  const p = new Vector3(),
    samples = [];
  // SkinnedMesh updates its inverse bind transform in updateMatrixWorld.
  // Refresh it after View has applied this fighter's display scale.
  model.updateMatrixWorld(true);
  for (let i = 0; i < skin.geometry.attributes.position.count; i += 4) {
    skin.getVertexPosition(i, p).applyMatrix4(skin.matrixWorld);
    samples.push(p.x, p.y, p.z);
  }
  function surface(x, y, side) {
    // Among nearby points find the exterior of this garment. A distance
    // penalty keeps a raised trim at the rim of the sample off the mount.
    let depth = -Infinity;
    for (let i = 0; i < samples.length; i += 3) {
      const dx = samples[i] - x,
        dy = samples[i + 1] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 0.045 ** 2) depth = Math.max(depth, side * samples[i + 2] - 10 * d2);
    }
    return Number.isFinite(depth) ? side * (depth + 0.007) : null;
  }
  function pin(joint, x, y, side) {
    const bone = model.getObjectByName(joint),
      group = new Group();
    bone.getWorldPosition(group.position);
    group.position.x += x;
    group.position.y += y;
    group.position.z = surface(group.position.x, group.position.y, side) ?? group.position.z;
    group.name = joint + "CostumeMount";
    bone.attach(group);
    return group;
  }
  // Sample the dress on both sides of a fold. Averaging the four influences
  // over the small patch avoids picking a different bone at every atlas seam.
  function clothWeights(point) {
    const influences = new Float32Array(skin.skeleton.bones.length);
    const { skinIndex, skinWeight } = skin.geometry.attributes;
    let closest = 0,
      best = Infinity;
    for (let i = 0; i < samples.length; i += 3) {
      const d =
        (point.x - samples[i]) ** 2 + (point.y - samples[i + 1]) ** 2 + (point.z - samples[i + 2]) ** 2;
      if (d < best) {
        best = d;
        closest = (i / 3) * 4;
      }
      if (d >= 0.075 ** 2) continue;
      const weight = (1 - d / 0.075 ** 2) ** 3 / (0.00012 + d);
      for (let j = 0; j < 4; j++) {
        const vertex = (i / 3) * 4;
        influences[skinIndex.getComponent(vertex, j)] += weight * skinWeight.getComponent(vertex, j);
      }
    }
    if (best >= 0.075 ** 2) {
      for (let j = 0; j < 4; j++)
        influences[skinIndex.getComponent(closest, j)] += skinWeight.getComponent(closest, j);
    }
    return influences;
  }
  return { pin, surface, clothWeights, skin };
}

// Each strip shares the dress skeleton. A rigid belt mount alone leaves the
// hem floating in front when the original skirt bends with a leg.
function sewRibbon(model, room, mount) {
  const origin = mount.getWorldPosition(new Vector3());
  const levels = [-0.39, -0.31, -0.23, -0.15, -0.07, 0.02];
  const bands = levels.map((y) => {
    const x = origin.x + Math.max(0, -y) * 0.21;
    return room.clothWeights(new Vector3(x, origin.y + y, room.surface(x, origin.y + y, 1) ?? origin.z));
  });
  const toBind = new Matrix4().copy(model.matrixWorld).invert().multiply(mount.matrixWorld);
  const { skin } = room;
  for (const mesh of [...mount.children]) {
    const geo = mesh.geometry,
      rows = geo.attributes.position;
    const indices = new Uint16Array(rows.count * 4),
      weights = new Float32Array(rows.count * 4);
    for (let i = 0; i < rows.count; i++) {
      const y = rows.getY(i);
      let k = 0;
      while (k < levels.length - 2 && y > levels[k + 1]) k++;
      const t = Math.max(0, Math.min(1, (y - levels[k]) / (levels[k + 1] - levels[k])));
      const mix = bands[k].map((w, j) => w * (1 - t) + bands[k + 1][j] * t);
      const top = Array.from(mix.keys())
        .sort((a, b) => mix[b] - mix[a])
        .slice(0, 4);
      const sum = top.reduce((n, j) => n + mix[j], 0);
      for (let j = 0; j < 4; j++) {
        indices[4 * i + j] = top[j];
        weights[4 * i + j] = mix[top[j]] / sum;
      }
    }
    geo.applyMatrix4(toBind);
    geo.setAttribute("skinIndex", new Uint16BufferAttribute(indices, 4));
    geo.setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));
    const sewn = new SkinnedMesh(geo, mesh.material);
    sewn.name = "RoseDressRibbon";
    sewn.frustumCulled = false;
    skin.parent.add(sewn);
    sewn.position.copy(skin.position);
    sewn.quaternion.copy(skin.quaternion);
    sewn.scale.copy(skin.scale);
    sewn.bind(skin.skeleton, skin.bindMatrix);
  }
  mount.removeFromParent();
}

const gilt = 0xe7b875,
  ivory = 0xf5e8d0,
  ruby = 0x9c2c52,
  frost = 0x9ee6f6;
export function buildCostume(model, id) {
  if (id === "pyro_f") return; // The Frostblade model wears its own pair of silver hairpins.
  const room = fittingRoom(model),
    { pin, surface } = room;
  let skirt;
  const { panel, plate, seam, oval, ring, finish } = armourWorkshop();
  switch (id) {
    case "caster_a": {
      // Gilded lunar clasp. The open crescent and suspended blue stone sit
      // against the navy shoulder, clear of the hood and of the working hand.
      const g = pin("Spine", 0.155, -0.025, 1);
      const arc = Array.from({ length: 13 }, (_, i) => {
        const a = ((47 + i * 22) * Math.PI) / 180;
        return [0.077 * Math.cos(a), 0.075 * Math.sin(a), 0.018];
      });
      seam(g, gilt, arc, 0.01);
      plate(
        g,
        0x315674,
        [
          [0, 0.051, 0.019],
          [0.036, 0.002, 0.019],
          [0, -0.071, 0.025],
          [-0.036, 0.002, 0.019],
        ],
        0.009,
      );
      plate(
        g,
        frost,
        [
          [0, 0.038, 0.031],
          [0.02, 0.002, 0.036],
          [0, -0.044, 0.038],
          [-0.02, 0.002, 0.036],
        ],
        0.008,
      );
      seam(
        g,
        gilt,
        [
          [0, -0.063, 0.023],
          [0.004, -0.094, 0.028],
          [-0.006, -0.119, 0.03],
        ],
        0.004,
      );
      oval(g, frost, [-0.006, -0.129, 0.03], [0.008, 0.015, 0.008]);
      break;
    }
    case "dual_k": {
      // Twin low-profile scabbards stay on the coat when the swords are drawn.
      // An open bridge and different inset colours identify the two blades.
      const g = pin("Hips", 0, 0.085, -1);
      for (const s of [-1, 1]) {
        const strip = (x, y, z) => [s * x, y, z];
        const inset = s < 0 ? 0x52edff : 0xb688ff;
        // An elliptical guard seat and a luminous U channel frame each throat.
        panel(g, 0x9ab1cc, [
          [.064,s*.095,-.016,.047,.038], [.071,s*.094,-.014,.061,.044],
          [.081,s*.092,-.010,.061,.044], [.087,s*.091,-.009,.046,.033],
        ]);
        seam(g,inset,[strip(.073,.076,-.053),strip(.083,.024,-.072),
          strip(.105,.006,-.076),strip(.125,.028,-.070),strip(.119,.075,-.051)],.005,true);
        panel(g, 0x263649, [
          [-0.68, s * 0.272, -0.091, 0.012, 0.018],
          [-0.55, s * 0.251, -0.1, 0.028, 0.025],
          [-0.23, s * 0.177, -0.087, 0.04, 0.03],
          [0.015, s * 0.104, -0.031, 0.047, 0.04],
          [0.079, s * 0.093, -0.01, 0.043, 0.034],
        ]);
        panel(g, 0x5b7085, [
          [0.023, s * 0.105, -0.035, 0.047, 0.039],
          [0.041, s * 0.1, -0.03, 0.05, 0.042],
          [0.059, s * 0.097, -0.024, 0.047, 0.04],
        ]);
        seam(
          g,
          s < 0 ? 0x64dddc : 0x969dea,
          [strip(0.106, 0.01, -0.073), strip(0.177, -0.236, -0.121), strip(0.238, -0.487, -0.129)],
          0.006,
        );
        seam(
          g,
          0x53687c,
          [[0, 0.087, -0.014], strip(0.052, 0.048, -0.04), strip(0.103, 0.034, -0.042)],
          0.015,
        );
      }
      break;
    }
    case "polearm_z": {
      // A knotted jade toggle and a folded, two-tailed sash on the spear side.
      const g = pin("Hips", -0.137, 0.013, 1);
      panel(g, 0x7f2a28, [
        [-0.39, -0.116, -0.029, 0.005, 0.008],
        [-0.31, -0.085, -0.008, 0.03, 0.01],
        [-0.14, -0.053, 0.012, 0.039, 0.013],
        [-0.031, -0.018, 0.016, 0.033, 0.012],
        [0.002, 0, 0.004, 0.025, 0.01],
      ]);
      panel(g, 0xb65038, [
        [-0.276, 0.002, 0.026, 0.004, 0.006],
        [-0.193, 0.013, 0.032, 0.026, 0.01],
        [-0.055, 0.01, 0.026, 0.026, 0.012],
        [0.007, 0, 0.011, 0.018, 0.01],
      ]);
      ring(g, gilt, [0, 0.014, 0.022], 0.031, 0.006);
      oval(g, 0x518778, [0, 0.01, 0.028], [0.018, 0.024, 0.012]);
      seam(
        g,
        gilt,
        [
          [-0.018, -0.042, 0.029],
          [-0.043, -0.128, 0.028],
          [-0.066, -0.209, 0.015],
        ],
        0.004,
      );
      break;
    }
    case "mecha_s_human": {
      // The original dress has a short bow. Carry its rose colour down into
      // a split riding ribbon, with a different hem on each half.
      const g = pin("Hips", 0.115, 0.072, 1);
      skirt = g;
      const origin = g.getWorldPosition(new Vector3());
      for (const s of [-1, 1]) {
        const end = s < 0 ? -0.39 : -0.28;
        const rows = [
          [end, 0.078 + s * 0.05, 0.005],
          [end + 0.05, 0.071 + s * 0.045, 0.031],
          [-0.13, 0.04 + s * 0.023, 0.036],
          [-0.05, 0.02 + s * 0.017, 0.029],
          [0.009, 0, 0.013],
        ];
        const fitted = rows.map(([y, x, w]) => [
          y,
          x,
          (surface(origin.x + x, origin.y + y, 1) ?? origin.z) - origin.z + 0.005,
          w,
          0.01,
        ]);
        panel(g, s < 0 ? 0x9b2a49 : 0xc4465d, fitted);
        seam(
          g,
          gilt,
          fitted.slice(1, -1).map(([y, x, z, w]) => [x + s * w * 0.55, y, z + 0.011]),
          0.003,
        );
        oval(g, ruby, [s * 0.032, 0.004, 0.015], [0.037, 0.022, 0.015], [0, 0, s * 0.3]);
      }
      oval(g, gilt, [0, 0, 0.035], [0.018, 0.02, 0.008]);
      break;
    }
    case "knight_x": {
      // Split heraldic pennon mounted below the left pauldron. The raised
      // gold border and lancet remain readable against the dark breastplate.
      const g = pin("Spine", 0.117, -0.055, 1);
      // A second velvet fold falls behind the gold-edged heraldic panel.
      panel(g, 0x42182f, [
        [-.261,.091,.015,.003,.004],[-.152,.061,.018,.033,.011],
        [-.066,.049,.008,.046,.013],[.031,.024,-.009,.037,.012],
      ]);
      panel(g, 0x812846, [
        [-0.226, 0.028, 0.036, 0.005, 0.005],
        [-0.158, 0.023, 0.035, 0.054, 0.014],
        [-0.029, 0.01, 0.016, 0.069, 0.015],
        [0.041, 0, -0.002, 0.056, 0.016],
      ]);
      seam(
        g,
        gilt,
        [
          [-0.057, 0.026, 0.022],
          [-0.046, -0.084, 0.04],
          [-0.032, -0.157, 0.045],
          [0.027, -0.213, 0.046],
          [0.076, -0.137, 0.043],
          [0.07, 0.021, 0.021],
        ],
        0.005,
      );
      plate(
        g,
        ivory,
        [
          [0.004, 0.007, 0.032],
          [0.014, -0.04, 0.048],
          [0.045, -0.053, 0.049],
          [0.018, -0.059, 0.049],
          [0.016, -0.133, 0.055],
          [-0.004, -0.061, 0.05],
          [-0.033, -0.046, 0.047],
          [-0.007, -0.04, 0.046],
        ],
        0.004,
      );
      break;
    }
  }
  finish();
  if (skirt) sewRibbon(model, room, skirt);
}
