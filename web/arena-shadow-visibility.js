import { installSplitOptics } from "./split-optics.js";
import { cullPortraitShadows } from "./portrait-shadow.js";
// The beach horizon can see only static scenery. A cached map is safe when
// neither the last shadow footprints nor the current ones intersect the view.
import { Frustum, Matrix4, Sphere, Vector3 } from "three";
export function cacheCoastShadow(view){
  installSplitOptics(view);
  if(view.districtId!=="tidal_lock"){cullPortraitShadows(view);return;}
  const {scene,sun}=view,previous=scene.onBeforeRender;
  const clip=new Matrix4(),frustum=new Frustum(),swept=new Sphere(),slope=new Vector3();
  const last=view.models.map(()=>new Vector3()),direction=new Vector3();
  let valid=false;
  function inFrame(point){
    // Cover tall weapons and detached equipment, then sweep down to the
    // seafloor. A sphere enclosing that entire capsule is conservative.
    const drop=Math.max(0,point.y+12.);
    swept.center.copy(point).addScaledVector(slope,.5*drop);
    swept.radius=8.+.5*drop*slope.length();
    return frustum.intersectsSphere(swept);
  }
  scene.onBeforeRender=function(r,sc,cam,...rest){
    previous.call(this,r,sc,cam,...rest);
    if(!cam.isPerspectiveCamera)return;
    slope.subVectors(sun.target.position,sun.position);
    slope.multiplyScalar(1./Math.max(.01,-slope.y));
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
    const dynamic=view.splitCount!==1 || !valid || !sun.shadow.map || direction.distanceToSquared(slope)>1e-8 ||
      view.models.some((m,i)=>m.parts || inFrame(m.root.position) || inFrame(last[i]));
    sun.shadow.autoUpdate=dynamic;
    if(dynamic){
      valid=true;direction.copy(slope);
      view.models.forEach((m,i)=>last[i].copy(m.root.position));
    }
  };
}
