// Sweep a caster along the sun direction. If an entire bounding sphere lies
// outside a camera plane and its shadow travels farther out, it cannot contribute.
import {Frustum, Matrix4, Sphere, Vector3} from "three";
const scenes=new WeakMap(),installed=new WeakSet();
export function cullPortraitShadows(view){
  const {renderer,scene}=view,points=[];
  for(const actor of view.models)for(const model of [actor,actor.alt]){
    model?.root.traverse(o=>{if(o.isMesh && o.frustumCulled)points.push(o);});
  }
  scenes.set(scene,{view,points});
  if(installed.has(renderer))return;
  installed.add(renderer);
  const maps=renderer.shadowMap,render=maps.render;
  const clip=new Matrix4(),frustum=new Frustum(),direction=new Vector3(),sphere=new Sphere(),omitted=[];
  maps.render=function(lights,sc,camera){
    const entry=scenes.get(sc),v=entry?.view,sun=v?.sun;
    if(!v || v.splitCount!==1 || lights.length!==1 || lights[0]!==sun || !maps.autoUpdate ||
       !sun.shadow.autoUpdate || !camera.isPerspectiveCamera ||
       !v.models.some(m=>m.root.visible && sphere.center.setFromMatrixPosition(m.rig.head.matrixWorld).distanceToSquared(camera.position)<6.25)){
      return render.call(this,lights,sc,camera);
    }
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    direction.subVectors(sun.target.position,sun.position).normalize();
    const margin=1.+3*(sun.shadow.camera.right-sun.shadow.camera.left)/sun.shadow.mapSize.x;
    try{
      for(const obj of entry.points){
        if(!obj.castShadow)continue;
        const bound=obj.boundingSphere??obj.geometry.boundingSphere;
        if(!bound)continue;
        sphere.copy(bound).applyMatrix4(obj.matrixWorld);
        if(frustum.planes.some(p=>p.normal.dot(direction)<=0 && p.distanceToPoint(sphere.center)<-sphere.radius-margin)){
          omitted.push(obj);obj.castShadow=false;
        }
      }
      return render.call(this,lights,sc,camera);
    }finally{for(const obj of omitted)obj.castShadow=true;omitted.length=0;}
  };
}
