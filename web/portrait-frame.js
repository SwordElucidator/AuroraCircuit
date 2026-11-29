// Head orientation is shared by all pixels and all cameras for one pose.
import {Matrix4, Vector2, Vector3, Vector4} from "three";
const matrix=new Matrix4(),light=new Vector3(),target=new Vector3();
const right=new Vector3(),front=new Vector3(),viewport=new Vector4();
export function portraitFrame(mesh,frame,owner){
  const up={value:new Vector3(0,1,0)},key={value:new Vector3(0,1,0)};
  const upView={value:new Vector3()}, gaze={value:new Vector2()};
  const across=new Vector3(), center=new Vector3(), ray=new Vector3();
  const skeleton=mesh.skeleton;
  const index=skeleton?.bones.findIndex(b=>b.name.toLowerCase()==="head")??-1;
  let stamp=-1;
  mesh.material.onBeforeRender=(renderer,scene,camera,geometry,object)=>{
    const logicalVpH = renderer.getCurrentViewport(viewport).w / Math.max(1, renderer.getPixelRatio());
    const split = renderer.getScissorTest() && logicalVpH <= (owner?.splitCount === 4 ? 600 : 480);
    // screenHeight is assigned by the main LOD hook before material selection.
    const material=mesh.material;
    const cur = material.defines.FIGHTER_DETAIL ?? 2;
    const sh = object.userData.screenHeight ?? Infinity;
    const detail = split && sh < 410 ? 0 : sh > (cur === 2 ? 175 : 210) ? 2 : 1;
    if(material.defines.FIGHTER_DETAIL!==detail){material.defines.FIGHTER_DETAIL=detail;material.needsUpdate=true;}
    const sun=owner?.sun??scene.children.find(n=>n.isDirectionalLight);
    const pose=owner?.poseSerial??renderer.info.render.frame;
    if(frame && index>=0 && sun && stamp!==pose){
      stamp=pose;
      matrix.multiplyMatrices(mesh.matrixWorld,mesh.bindMatrixInverse)
        .multiply(skeleton.bones[index].matrixWorld).multiply(skeleton.boneInverses[index]).multiply(mesh.bindMatrix);
      up.value.copy(frame.up).transformDirection(matrix);right.copy(frame.across).transformDirection(matrix);
      front.crossVectors(right,up.value).normalize();
      across.copy(right);center.copy(frame.center).applyMatrix4(matrix);
      light.setFromMatrixPosition(sun.matrixWorld).sub(target.setFromMatrixPosition(sun.target.matrixWorld)).normalize();
      const x=right.dot(light),y=front.dot(light);
      key.value.set(x,y,Math.atan2(x,y+.0001));
    }
    ray.setFromMatrixPosition(camera.matrixWorld).sub(center).normalize();
    gaze.value.set(ray.dot(across),ray.dot(up.value));
    upView.value.copy(up.value).transformDirection(camera.matrixWorldInverse);
  };
  const fierceAmount={get value(){return mesh.morphTargetInfluences?.[mesh.morphTargetDictionary?.fierce]??0;}};
  const lidAmount={get value(){
    const w=mesh.morphTargetInfluences,d=mesh.morphTargetDictionary;
    return (w?.[d?.hitBlink]??0)+(w?.[d?.blink]??0);
  }};
  return {fierceAmount,lidAmount,headUpView:upView,headLight:key,headGaze:gaze};
}
