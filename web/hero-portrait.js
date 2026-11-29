import {Matrix4, Vector3} from "three";
import {headFrame} from "./head-region.js";

const transform = new Matrix4(), center = new Vector3(), forward = new Vector3();
const side = new Vector3(), worldUp = new Vector3(0,1,0), eyeRay = new Vector3();


// Each shot gives the horizontal shoulder offset, eye-line elevation, camera
// distance in metres, and vertical aim relative to the eyes. Keep face shape
// and expression on the model; frame headwear, hands and weapons with the lens.
const shots = {
  //                 sortie                       burst                        ultimate                      victory
  ak_amiya:      {sortie:[ .18,.045,1.10,.092], burst:[-.28,.075,1.08,.103], ultimate:[ .32,.04,1.48,-.005], victory:[-.18,.08,1.54,.037]},
  polearm_z:     {sortie:[ .18,.07,1.20,.015], burst:[-.10,.055,1.12,.025], ultimate:[.26,.03,1.25,-.035], victory:[-.35,.11,1.43,-.13]},
  melody:        {sortie:[-.23,.04,1.02,-.025], burst:[-.09,.065,.94,-.013], ultimate:[.23,.035,1.12,-.065], victory:[-.34,.11,1.49,-.17]},
  rin:           {sortie:[ .16,.025,.99,-.03], burst:[-.08,.055,.92,-.02], ultimate:[.30,.045,1.19,-.07], victory:[.34,.09,1.43,-.16]},
  caster_a:      {sortie:[ .22,.065,1.12,.008], burst:[.09,.045,1.04,.012], ultimate:[-.21,.06,1.20,-.035], victory:[.36,.095,1.50,-.15]},
  pyro_f:        {sortie:[-.14,-.12,1.05,.012], burst:[.12,-.11,.99,.006], ultimate:[-.22,-.09,1.16,-.034], victory:[.34,.012,1.50,-.105]},
  knight_x:      {sortie:[ .20,.055,1.10,.005], burst:[.08,.065,1.04,.01], ultimate:[-.26,.035,1.28,-.055], victory:[-.30,.085,1.52,-.145]},
  dual_k:        {sortie:[ .17,.045,1.02,-.02], burst:[-.10,.03,.95,-.012], ultimate:[.06,-.18,1.18,-.06], victory:[.32,.08,1.46,-.155]},
  eleanor:       {sortie:[-.17,.055,1.14,-.035], burst:[.11,.035,.99,-.018], ultimate:[.28,-.035,1.23,-.070], victory:[.24,.075,1.49,-.15]},
  suzune:        {sortie:[ .18,.05,1.05,-.01], burst:[-.10,.055,.98,.005], ultimate:[.25,.035,1.16,-.045], victory:[.32,.08,1.48,-.145]},
  yura:          {sortie:[-.20,.055,1.14,.025], burst:[-.09,.06,1.09,.035], ultimate:[.21,.04,1.21,-.015], victory:[-.31,.085,1.50,-.12]},
  chloe:         {sortie:[-.29,.055,1.06,.002], burst:[-.14,.065,.99,.008], ultimate:[-.35,.035,1.21,-.055], victory:[-.32,.09,1.46,-.14]},
  mecha_s_human: {sortie:[ .21,.055,1.14,.025], burst:[.10,.05,1.09,.035], ultimate:[-.25,.055,1.26,-.015], victory:[-.12,.055,1.42,-.11]},
  mecha_s_mecha: {burst:[-.2,.04,1.75,-.08], ultimate:[-.25,.045,2,-.1]},
  noel:          {sortie:[ .20,.055,1.10,.02], burst:[.07,.06,1.04,.025], ultimate:[.24,.07,1.29,-.045], victory:[-.24,.09,1.47,-.13]},
  sylvie:        {sortie:[-.31,-.075,.99,.008], burst:[-.17,-.085,.90,.015], ultimate:[-.37,-.14,1.12,-.035], victory:[-.34,-.055,1.42,-.105]},
  meridian:      {sortie:[ .22,.04,1.06,-.018], burst:[.10,.065,.98,-.012], ultimate:[.31,.04,1.29,-.065], victory:[.33,.055,1.32,-.12]},
};
const fallback = {
  sortie:[.40,.045,.84,-.018], burst:[.40,.045,.72,-.018],
  ultimate:[.40,.045,.76,-.018], victory:[.40,.045,1.04,-.070],
};

export function portraitAnchor(id, meshes, rig) {
  const frame = headFrame(id);
  for (const mesh of meshes) {
    const index = mesh.skeleton?.bones.indexOf(rig.head) ?? -1;
    if (frame && index >= 0) return {mesh, index, frame};
  }
  return null;
}

export function placeHeroLens(camera, model, aspect, beat, terrain, offset = 0) {
  const anchor = model.portrait;
  if (anchor) {
    const {mesh, frame, index} = anchor;
    mesh.updateWorldMatrix(true,false);
    // Attached skins normally refresh their inverse during renderer traversal.
    // The lens is placed earlier, including the very first frame after spawning.
    mesh.updateMatrixWorld(true);
    model.rig.head.updateWorldMatrix(true,false);
    transform.copy(mesh.matrixWorld).multiply(mesh.bindMatrixInverse).multiply(model.rig.head.matrixWorld)
      .multiply(mesh.skeleton.boneInverses[index]).multiply(mesh.bindMatrix);
    center.copy(frame.center).applyMatrix4(transform);
    forward.copy(frame.front).transformDirection(transform);
  } else {
    model.rig.head.getWorldPosition(center);
    forward.set(Math.sin(model.root.rotation.y),0,Math.cos(model.root.rotation.y));
  }
  // Use the horizontal facial bearing. A tilted eyelid or attack pose must
  // never tilt the horizon. Look toward the open shoulder, clear of the weapon.
  forward.setY(0).normalize();
  side.crossVectors(worldUp,forward);
  const kind = beat.kind;
  const [sideOffset,elevation,metres,aimHeight] = shots[model.rig.id]?.[kind] ?? fallback[kind] ?? fallback.victory;
  const introduction = kind === "sortie" || kind === "burst";
  const progress = Math.max(0,Math.min(1,(beat.age ?? 0)/(kind === "burst" ? 14 : 35)));
  const ease = progress*progress*(3-2*progress);
  const travel = introduction ? (kind === "burst" ? -.085 : .09)*(1-ease) : 0;
  const shoulder = sideOffset + Math.sign(sideOffset)*travel;
  const narrowScale = Math.max(1,.96/aspect);
  const distance = metres * (introduction ? 1+.04*(1-ease) : 1) * (kind === "victory" ? narrowScale : Math.min(1.70,narrowScale));
  let clear = 0, bestAngle = shoulder;
  for (const angle of [shoulder, -shoulder, 0]) {
    eyeRay.copy(forward).addScaledVector(side,angle).addScaledVector(worldUp,elevation).normalize();
    const available = terrain.clip(center,eyeRay,distance);
    if (available > clear) { clear = available; bestAngle = angle; }
    if (clear >= distance*.72) break;
  }
  if (kind !== "victory" && clear < distance*.72) return false;
  eyeRay.copy(forward).addScaledVector(side,bestAngle).addScaledVector(worldUp,elevation).normalize();
  camera.position.copy(center).addScaledVector(eyeRay,Math.max(.16,Math.min(distance,clear-.025)));
  center.y += aimHeight;
  aimLens(camera,aspect,kind === "victory" ? 34 : 31,offset);
  return true;
}

function aimLens(camera, aspect, fov, offset = 0) {
  camera.up.copy(worldUp);
  camera.lookAt(center);
  camera.aspect=aspect;
  camera.fov=fov;
  if (offset) camera.setViewOffset(1000*aspect,1000,-1000*aspect*offset,0,1000*aspect,1000);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
