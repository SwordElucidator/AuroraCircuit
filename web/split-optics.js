// The four seats share one animated pose. Group matching wing fittings for
// the small viewports, preserving each source mesh for pose and visibility.
import { DynamicDrawUsage, InstancedMesh, Matrix4 } from "three";

export function installSplitOptics(view) {
  if (view.models.length < 4) return;
  const inverse = new Matrix4(), local = new Matrix4(), mirror = new Matrix4().makeScale(-1,1,1);
  const batches = [], panes = new Map();
  for (const actor of view.models) {
    if (!actor.spectrum) continue;
    actor.root.updateWorldMatrix(true,true);
    const groups = new Map();
    function collect(mesh) {
      if (!mesh.isMesh) return;
      if (mesh.material.transparent) {
        panes.set(mesh.material,mesh.material.forceSinglePass);
        return;
      }
      const negative = mesh.matrixWorld.determinant() * actor.root.matrixWorld.determinant() < 0;
      const key = [mesh.geometry.id,mesh.material.id,negative,mesh.castShadow,mesh.receiveShadow,mesh.layers.mask,mesh.renderOrder].join("/");
      let group = groups.get(key);
      if (!group) groups.set(key,group={sources:[],root:actor.root,mask:mesh.layers.mask,negative});
      group.sources.push(mesh);
    }
    for (const {mount,strut} of actor.spectrum.mounts) { mount.traverse(collect); collect(strut); }
    for (const group of groups.values()) {
      if (group.sources.length < 2) continue;
      const original=group.sources[0], batch=new InstancedMesh(original.geometry, original.material, group.sources.length);
      batch.name="SplitWingFittings"; batch.castShadow=original.castShadow; batch.receiveShadow=original.receiveShadow;
      batch.renderOrder=original.renderOrder; batch.layers.mask=group.mask;
      if (group.negative) batch.scale.x=-1;
      batch.updateMatrix(); batch.matrixAutoUpdate=false;
      batch.instanceMatrix.setUsage(DynamicDrawUsage);
      batch.visible=false; group.root.add(batch); group.batch=batch; batches.push(group);
    }
  }
  if (!batches.length && !panes.size) return;
  const before=view.scene.onBeforeRender;
  let active=false, serial=-1;
  view.scene.onBeforeRender=function(renderer,scene,camera,...args) {
    before.call(this,renderer,scene,camera,...args);
    const grid=view.splitCount===4;
    if (active!==grid) {
      active=grid;
      for(const g of batches) {
        for(const mesh of g.sources)mesh.layers.mask=grid?0:g.mask;
        if(!grid)g.batch.visible=false;
      }
      for(const [pane,original] of panes)pane.forceSinglePass=grid || original;
    }
    if(!grid || serial===view.poseSerial)return;
    serial=view.poseSerial;
    for(const g of batches) {
      inverse.copy(g.root.matrixWorld).invert();
      let count=0;
      for(const mesh of g.sources) {
        let node=mesh;
        while(node!==g.root && node.visible)node=node.parent;
        if(node!==g.root)continue;
        local.multiplyMatrices(inverse,mesh.matrixWorld);
        if(g.negative)local.premultiply(mirror);
        g.batch.setMatrixAt(count++,local);
      }
      g.batch.count=count;g.batch.visible=count>0;g.batch.instanceMatrix.needsUpdate=true;
      if(count)g.batch.computeBoundingSphere();
    }
  };
}
