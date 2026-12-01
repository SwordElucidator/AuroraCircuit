// Whitebox trial stage. A blockout arena for training: one perfectly flat
// disc, grey-scale blockout volumes and nothing else. No campus dressing, no
// district art, no horizon props, so anything you see in the frame is either
// the floor, a cover box or a fighter.
import * as T from "three";

function floorTexture(stage, anisotropy = 4) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2048;
  const g = canvas.getContext("2d");
  const r = stage.radius;
  const scale = canvas.width / (r * 2);
  g.translate(canvas.width / 2, canvas.height / 2);
  g.scale(scale, scale);
  g.fillStyle = "#f2f4f7";
  g.fillRect(-r, -r, r * 2, r * 2);
  // One metre cells with a heavier five metre major grid. These are the
  // reference marks a blockout is measured against.
  g.lineWidth = 1 / scale;
  for (let i = -Math.ceil(r); i <= Math.ceil(r); i++) {
    const major = i % 5 === 0;
    g.strokeStyle = major ? "rgba(88,102,120,.34)" : "rgba(140,153,168,.20)";
    g.beginPath(); g.moveTo(i, -r); g.lineTo(i, r); g.stroke();
    g.beginPath(); g.moveTo(-r, i); g.lineTo(r, i); g.stroke();
  }
  // Playable rim, centre circle and the two facing start marks.
  g.lineWidth = .22;
  g.strokeStyle = "rgba(78,90,106,.62)";
  g.beginPath(); g.arc(0, 0, r - 1.4, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(0, 0, 6, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(-6, 0); g.lineTo(6, 0); g.moveTo(0, -6); g.lineTo(0, 6); g.stroke();
  g.strokeStyle = "rgba(120,132,148,.42)";
  g.lineWidth = .14;
  for (const spawn of [stage.P1Spawn, stage.EnemySpawn]) {
    g.beginPath(); g.arc(spawn[0], spawn[2], 2.2, 0, Math.PI * 2); g.stroke();
  }
  // A soft darkening towards the rim keeps the far edge readable.
  const vignette = g.createRadialGradient(0, 0, r * .55, 0, 0, r);
  vignette.addColorStop(0, "rgba(96,110,128,0)");
  vignette.addColorStop(1, "rgba(96,110,128,.16)");
  g.fillStyle = vignette;
  g.fillRect(-r, -r, r * 2, r * 2);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

export function isWhiteboxStage(id) {
  return id === "whitebox_trial";
}

export function buildWhiteboxArena(view, id, s) {
  const env = view.environment;
  const r = s.radius;
  // The blast pass reads both of these; a blockout has no bridges to occlude.
  env.userData.bridgeOccluders = [];
  const anisotropy = Math.min((view.quality ?? 1.3) >= 2 ? 8 : 4,
    view.renderer?.capabilities?.getMaxAnisotropy?.() ?? 4);

  const floor = new T.Mesh(
    new T.CircleGeometry(r, 128),
    new T.MeshStandardMaterial({ map: floorTexture(s, anisotropy), roughness: .95, metalness: 0 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  env.add(floor);

  // A thin lip so the disc does not float in the sky when the camera looks low.
  const lip = new T.Mesh(
    new T.CylinderGeometry(r, r, .5, 128, 1, true),
    new T.MeshStandardMaterial({ color: 0xd8dee6, roughness: .92, metalness: 0, side: T.DoubleSide }),
  );
  lip.position.y = -.25;
  lip.receiveShadow = true;
  env.add(lip);

  // Cover volumes: opaque blockout boxes plus their wire edges. The bodies are
  // one instanced draw; the edges are line segments, which cannot join an
  // InstancedMesh (that path renders triangles), so they share one geometry per
  // distinct box size instead.
  const boxes = s.cover ?? [];
  if (boxes.length) {
    const body = new T.BoxGeometry(1, 1, 1);
    const solid = new T.InstancedMesh(body, new T.MeshStandardMaterial({
      color: 0xe7ecf2, roughness: .88, metalness: 0, side: T.FrontSide,
    }), boxes.length);
    const edgeMaterial = new T.LineBasicMaterial({ color: 0x2f3742, transparent: true, opacity: .55 });
    const edges = new Map();
    const tmp = new T.Object3D();
    boxes.forEach(([x, z, w, d, h], i) => {
      tmp.position.set(x, h / 2, z);
      tmp.scale.set(w, h, d);
      tmp.rotation.set(0, 0, 0);
      tmp.updateMatrix();
      solid.setMatrixAt(i, tmp.matrix);
      const key = w + "x" + h + "x" + d;
      if (!edges.has(key)) {
        const source = new T.BoxGeometry(w, h, d);
        const geometry = new T.EdgesGeometry(source);
        source.dispose();
        edges.set(key, geometry);
      }
      const wire = new T.LineSegments(edges.get(key), edgeMaterial);
      wire.position.set(x, h / 2, z);
      env.add(wire);
    });
    solid.instanceMatrix.needsUpdate = true;
    solid.castShadow = solid.receiveShadow = true;
    solid.computeBoundingSphere();
    env.add(solid);
  }

  // No drifting particles, no cloud banks and no shoreline fixtures: the only
  // animation is the clock the rest of the renderer already drives.
  const animate = env.userData.animate;
  env.userData.animate = frame => animate?.(frame);
  return Promise.resolve();
}
