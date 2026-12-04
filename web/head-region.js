import { MathUtils, Uint8BufferAttribute, Vector3 } from "three";
import { unzlibSync } from "three/addons/libs/fflate.module.js";
import { faceLandmarks } from "./face-landmarks.js";

// The painted atlases have no material IDs. Work in each face's tilted bind
// frame so long hair, hoods and detached headgear cannot stretch the cheek mask.
export function headFrame(id) {
  // Lumine's lids, eyes and brows are separate surfaces. Her lighting uses
  // the eye centres and lip seam without adding the single-atlas facial morphs.
  const landmarks = id==="gi_lumine" ? [[-.043,1.383,.10],[.043,1.383,.10],[0,1.329,.108]] : faceLandmarks[id];
  if (!landmarks) return null;
  const left = new Vector3(...landmarks[0]);
  const right = new Vector3(...landmarks[1]);
  const mouth = new Vector3(...landmarks[2]);
  const center = left.clone().lerp(right, .5);
  const across = right.clone().sub(left).normalize();
  const up = center.clone().sub(mouth);
  up.addScaledVector(across, -up.dot(across));
  const height = up.length();
  up.normalize();
  return {center, across, up, front: new Vector3().crossVectors(across, up), width: left.distanceTo(right) * .5, height};
}

export function addHeadRegion(geometry, joints, frame, id) {
  if (geometry.hasAttribute("headRegion") && geometry.hasAttribute("hairShell")) return;
  const {position, skinIndex, skinWeight} = geometry.attributes;
  const head = joints.map(name => /^(Head|head_end|headfront)$/i.test(name));
  const hand=joints.map(name=>id==="yura" && /hand|finger/i.test(name));
  const region=geometry.userData.illustrationRegion;
  const encoded=geometry.userData.complexionV1;
  const coverage=encoded && unzlibSync(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)));
  if(coverage && coverage.length!==position.count)throw Error("Stale portrait coverage for "+id);
  const values = new Uint8Array(position.count * 4);
  const hairShell = new Uint8Array(position.count * 4);
  const local = new Vector3(), shell = new Vector3();
  const byte = x => Math.round(255 * MathUtils.clamp(x, 0, 1));
  for (let i = 0; frame && i < position.count; i++) {
    let weight=0,glove=0;
    for (let j = 0; j < 4; j++) {
      const joint=skinIndex.getComponent(i,j),w=skinWeight.getComponent(i,j);
      if(head[joint])weight+=w;
      if(hand[joint])glove+=w;
    }
    // W is the facial mask for head vertices; outside the head it can carry
    // the glove weight without allocating another vertex attribute or varying.
    const painted=coverage?.[i]??0;
    const complexion=Math.max(0,(painted-1)/254);
    weight=Math.max(weight,complexion);
    if(region) weight=region==="outfit" ? 0 : 1;
    if(weight===0){values[4*i+3]=region==="outfit" ? painted : byte(glove);continue;}
    local.fromBufferAttribute(position, i).sub(frame.center);
    const side = local.dot(frame.across) / frame.width;
    const height = local.dot(frame.up) / frame.height;
    const depth = local.dot(frame.front) / frame.width;
    // Use a rounded crown and near-vertical sides to guide the lighting of
    // neighbouring locks. Bake once on the shared geometry, before posing.
    shell.copy(frame.across).multiplyScalar(.71 * side)
      .addScaledVector(frame.front, .86 * (depth + 1.68))
      .addScaledVector(frame.up, 1.22 * Math.max(height - .20, -.16)).normalize();
    hairShell[4 * i] = byte(.5 + .5 * shell.x);
    hairShell[4 * i + 1] = byte(.5 + .5 * shell.y);
    hairShell[4 * i + 2] = byte(.5 + .5 * shell.z);
    const sideOrBack = Math.max(MathUtils.smoothstep(Math.abs(side), 1.08, 1.84),
      1 - MathUtils.smoothstep(depth, -1.15, -.25));
    const crown = MathUtils.smoothstep(height, .04, .81);
    // Bangs sit in front of the eye plane even when their paint is skin-toned.
    const fringe = MathUtils.smoothstep(depth, .15, .49) * MathUtils.smoothstep(height, -.10, .22);
    const curtain = sideOrBack * MathUtils.smoothstep(height, -4.9, -2.9);
    const bounds = (1 - MathUtils.smoothstep(Math.abs(side), 3.2, 4.7))
      * (1 - MathUtils.smoothstep(height, 2.15, 3.25));
    // The traveler packs eyes and hair into the same primitive and UV atlas.
    const iris=region==="hair" && id==="gi_lumine" && geometry.attributes.uv.getY(i)>.81 &&
      Math.abs(position.getX(i))<.061 && position.getZ(i)>.084 && position.getY(i)>1.36 && position.getY(i)<1.403;
    hairShell[4 * i + 3] = region ? (region==="hair" && !iris ? 255 : 0) : byte(weight * bounds * Math.max(crown, curtain, fringe));
    values[4 * i] = byte(weight);
    values[4 * i + 1] = byte(.5 + height * .25);
    values[4 * i + 2] = byte(.5 + side * .22);
    values[4 * i + 3] = region ? (region==="face" ? 255 : 0) : byte(painted ? complexion : (1 - MathUtils.smoothstep(Math.abs(side), 1.24, 1.86))
      * MathUtils.smoothstep(depth, -1.40, -.38)
      * (1 - MathUtils.smoothstep(height, .62, 1.22))
      * MathUtils.smoothstep(height, -1.84, -1.25) * (1 - .90 * fringe));
  }
  geometry.setAttribute("hairShell", new Uint8BufferAttribute(hairShell, 4, true));
  geometry.setAttribute("headRegion", new Uint8BufferAttribute(values, 4, true));
}
