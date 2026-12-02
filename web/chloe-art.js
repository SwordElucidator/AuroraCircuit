import * as T from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import { jetNames } from "./chloe.js";
import { BIND_RADIUS } from "./beam-flight.js";
import { beamMaterial } from "./projectile-beam.js";
import { horizonBlade, addBladeWake, placeBladeWake } from "./chloe-fx.js";
import { radiantSteel } from "./oath-blade.js";

// Vertex alpha selects the shell or the hot inner cone in a single transparent draw.
const nozzleCone=new T.ConeGeometry(1,1,16).rotateX(-Math.PI/2);
const flameCone=nozzleCone.clone().scale(.65,.65,.87).translate(0,0,.056);
const pearlTip=new T.Color(0xf3fffa),nozzleLip=new T.Color(0x09334d);
for(const cone of [nozzleCone,flameCone]){
  const positions=cone.getAttribute("position"),colors=[];
  const shell=cone===nozzleCone;
  for(let i=0;i<positions.count;i++){
    const color=positions.getZ(i)<0 ? pearlTip : nozzleLip;
    colors.push(color.r,color.g,color.b,shell ? 1 : 0);
  }
  cone.setAttribute("color",new T.Float32BufferAttribute(colors,4));
}
const exhaust=mergeGeometries([nozzleCone,flameCone]);
const collar = new T.TorusGeometry(1,.13,8,32);
const sight = new T.RingGeometry(.82,1,6);
const ray = new T.CylinderGeometry(1,1,1,12,1,true).rotateX(Math.PI/2).translate(0,0,.5);
for(const shape of [exhaust,collar,sight,ray]) shape.userData.reusable=true;
const forward=new T.Vector3(0,0,1), tip=new T.Vector3(), centre=new T.Vector3();
const tangent=new T.Vector3(), normal=new T.Vector3(), basis=new T.Matrix4();
const dockRotation=new T.Quaternion(), dockScale=new T.Vector3(), dockPosition=new T.Vector3();
const thighSkin=new T.Matrix4();
export const chloeDockBlend=distance=>1-T.MathUtils.smoothstep(distance,1.25,3.7);

// A detached pulse uses the same +Z shaft and shader as the mounted emitter.
export function bindBeamArt() {
  const beam=new T.Mesh(ray,beamMaterial(new T.Color(0xbcffef),"chloe",forward));
  beam.scale.set(BIND_RADIUS,BIND_RADIUS,0);
  return beam;
}
export function placeBindBeam(beam,length,age) {
  beam.visible=length>0;
  beam.scale.z=length;
  beam.material.uniforms.span.value=length;
  beam.material.uniforms.age.value=age;
}

export function chloeParts(model) {
  return jetNames.map(name=>model.getObjectByName(name));
}
function luminous(geometry,color,opacity) {
  return new T.Mesh(geometry,new T.MeshBasicMaterial({
    color,transparent:opacity<1,opacity,depthWrite:opacity===1,side:T.DoubleSide,forceSinglePass:true,toneMapped:false
  }));
}
export function detachedPart(source, material = new T.MeshStandardMaterial({map:source.material.map,roughness:.68})) {
  const mesh=new T.Mesh(source.geometry,material);
  mesh.userData.borrowedGeometry=true;
  return mesh;
}
export function chloeArmament(s,cur) {
  if (s.m.radiantBlade) {
    const group=new T.Group(), blade=radiantSteel();
    group.add(blade);
    blade.scale.set(s.m.bladeThickness/.20,1,s.m.bladeRadius);
    group.userData.tick=blade.material.uniforms.tick;
    addBladeWake(group,true);
    return group;
  }
  if(s.type==="horizon") return horizonBlade(s.m.variant==="horizonVertical");
  const group=new T.Group();
  const source=cur.parts[s.index], geo=source.geometry;
  geo.computeBoundingBox();
  geo.boundingBox.getCenter(centre);
  // Bind-space anchors keep the physical palm, heel and gun ports on the simulated point.
  const side=s.index%2 ? "Left" : "Right";
  const bindJoint=name=>{
    const j=source.skeleton.bones.findIndex(b=>b.name===side+name);
    return new T.Vector3().setFromMatrixPosition(source.skeleton.boneInverses[j].clone().invert());
  };
  if(s.index<2) centre.copy(bindJoint("Hand")).addScaledVector(T.Object3D.DEFAULT_UP,-.081);
  else if(s.index>=4) centre.copy(bindJoint("Leg"));
  else { centre.copy(bindJoint("Foot")); centre.y=geo.boundingBox.min.y+.035; }
  const anchor=source.skeleton.bones.findIndex(b=>b.name===side+(s.index<2 ? "ForeArm" : s.index<4 ? "Leg" : "UpLeg"));
  group.userData.dockBone=source.skeleton.bones[anchor];
  group.userData.dockOffset=source.skeleton.boneInverses[anchor].clone()
    .multiply(basis.makeTranslation(centre.x,centre.y,centre.z)).multiply(basis.makeRotationX(Math.PI/2));
  const part=detachedPart(source);
  const cradle=new T.Group();
  part.position.copy(centre).negate();
  cradle.add(part); cradle.rotation.x=-Math.PI*.5; group.add(cradle);
  const joined=s.index>=2 && s.index<4 && !!(s.mask & (1<<(s.index+2)));
  const jet=new T.Group();
  const inlet=bindJoint(s.index<2 ? "Arm" : joined || s.index>=4 ? "UpLeg" : "Leg");
  if(joined) {
    const knee=bindJoint("Leg"), hinge=new T.Group();
    hinge.position.copy(knee).sub(centre);
    const thigh=detachedPart(cur.parts[s.index+2],part.material);
    thigh.position.copy(knee).negate();
    jet.position.copy(inlet).sub(knee);
    hinge.add(thigh,jet); cradle.add(hinge);
    group.userData.knee=hinge;
    const hip=source.skeleton.bones.findIndex(b=>b.name===side+"UpLeg");
    group.userData.thighBone=source.skeleton.bones[hip];
    group.userData.thighInverse=source.skeleton.boneInverses[hip];
    group.userData.shinInverse=source.skeleton.boneInverses[anchor];
  } else {
    jet.position.copy(inlet).sub(centre);
    cradle.add(jet);
  }
  jet.rotation.x=Math.PI*.5;
  const ring=luminous(collar,0x68f2ff,.95);
  ring.scale.setScalar(s.m.variant==="relay" ? .073 : s.index<2 ? .049 : .042);jet.add(ring);
  const plume=luminous(exhaust,0xffffff,.94);
  plume.material.vertexColors=true;
  plume.material.onBeforeCompile=shader=>{
    shader.uniforms.innerTint={value:new T.Color(s.index===1 ? 0xffedb6 : 0xbffff9)};
    shader.fragmentShader="uniform vec3 innerTint;\n"+shader.fragmentShader.replace(
      "#include <color_fragment>",
      "#include <color_fragment>\nif(vColor.a<.5) diffuseColor=vec4(innerTint,.92);"
    );
  };
  plume.scale.set(.045,.045,.35);plume.position.z=-.175;jet.add(plume);
  group.userData.plume=plume;
  if(s.m.variant==="orbitCut") addBladeWake(group);
  if(s.bindMove) {
    const emitter=luminous(collar,0x89ffdc,.95);
    group.add(emitter); group.userData.emitter=emitter;
    const reticle=luminous(sight,0x9cffee,.75);
    group.add(reticle); group.userData.reticle=reticle;
    const beam=bindBeamArt();
    group.add(beam); group.userData.beam=beam;
  }
  return group;
}
export function placeChloeArmament(obj,s,cur) {
  obj.position.copy(s.pos);
  if(obj.userData.wake) placeBladeWake(obj,s);
  if(s.type==="limb") {
    obj.quaternion.setFromUnitVectors(forward,s.dir);
    obj.scale.setScalar(1);
    const plume=obj.userData.plume;
    plume.visible=true;
    plume.material.opacity=.48+.18*Math.cos(s.age*.63);
    const thrust=s.phase==="return" || s.phase==="orbit" || s.phase==="strike";
    if(s.m.variant==="relay"){
      const outbound=s.phase==="strike";
      plume.material.color.setHex(outbound ? 0xebfff8 : 0x687a8b);
      plume.material.opacity=outbound ? .96 : .29;
    }
    const length=(thrust ? .78 : .16)+.075*Math.cos(s.age*.83+s.index);
    const nozzle=s.m.variant==="relay" && s.phase==="strike" ? .095 : .055;
    plume.scale.set(nozzle,nozzle,length); plume.position.z=-length/2;
    if(obj.userData.beam) {
      placeBindBeam(obj.userData.beam,s.phase==="bind" ? s.beamLength : 0,s.age);
      const charge=s.phase==="sight" ? 1-Math.min(1,(s.fireAt-s.age)/12) : 0;
      // A second aperture marks the bore axis. It closes onto the near
      // collar as the guidance line fixes its bearing and ignites.
      const reticle=obj.userData.reticle;
      reticle.visible=charge>0;
      reticle.position.z=.08+.29*charge;
      reticle.rotation.z=charge*Math.PI/3;
      reticle.scale.setScalar(.16-.085*charge);
      obj.userData.emitter.scale.setScalar(.05+.095*charge+(s.phase==="bind" ? .036 : 0));
      obj.userData.emitter.material.color.setHex(s.phase==="bind" ? 0xdbfff4 : 0x55e9db);
    }
    if(s.m.variant==="bindArray") {
      const spread=Math.min(s.age/10,1);
      if(obj.userData.knee) obj.userData.knee.rotation.x=-.18*spread;
      const length=s.phase==="bind" ? .18 : .32;
      plume.scale.set(.041,.041,length);
      plume.position.z=-length/2;
    }
    if(s.phase==="return") {
      // Resolve the last metres against this frame's posed joint, including
      // model scale. The original skinned piece resumes on the docking tick.
      const bone=obj.userData.dockBone;
      bone.updateWorldMatrix(true,false);
      basis.multiplyMatrices(bone.matrixWorld,obj.userData.dockOffset).decompose(dockPosition,dockRotation,dockScale);
      const blend=s.dockBlend ?? chloeDockBlend(s.pos.distanceTo(dockPosition));
      obj.position.lerp(dockPosition,blend);
      obj.quaternion.slerp(dockRotation,blend);
      obj.scale.setScalar(1).lerp(dockScale,blend);
      plume.material.opacity*=1-blend;
      plume.visible=blend<.95;
      if(obj.userData.knee) {
        const {thighBone,thighInverse,shinInverse,knee}=obj.userData;
        // Both segments share the bind-space knee. Undo the shin's skin
        // transform before seating the thigh onto its own posed joint.
        thighSkin.multiplyMatrices(thighBone.matrixWorld,thighInverse);
        basis.multiplyMatrices(bone.matrixWorld,shinInverse).invert().multiply(thighSkin);
        knee.rotation.set(s.m.variant==="bindArray" ? -.18 : 0,0,0);
        knee.quaternion.slerp(dockRotation.setFromRotationMatrix(basis),blend);
      }
    }
    return;
  }
  // The simulated cutting edge and rendered tip meet the same wall and stop there.
  tip.copy(s.pos).addScaledVector(s.dir,s.length);
  cur.gear[0].group.getWorldPosition(obj.position);
  const length=tip.sub(obj.position).length();
  if(length>.001) {
    tip.divideScalar(length);
    normal.crossVectors(s.side,s.base).normalize();
    tangent.crossVectors(tip,normal).normalize();
    normal.crossVectors(tangent,tip);
    obj.quaternion.setFromRotationMatrix(basis.makeBasis(tangent,tip,normal));
  }
  obj.visible=s.length>.001 && length>.001;
  obj.userData.tick.value=s.a.frame;
  const width=s.m.radiantBlade ? Math.min(1,length/(s.m.sword_length_m*.72)) : 1;
  obj.scale.set(width,length,width);
}
