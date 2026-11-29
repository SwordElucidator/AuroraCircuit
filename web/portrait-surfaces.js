import {Scene, Camera, Mesh, MeshBasicMaterial} from "three";
import {portraitPages} from "./portrait-pages.js";
// At portrait distances, head pixels need fibre and skin filtering. Cloth and
// metal triangles outside that region can use shorter programs with the same
// inputs. All ranges point at the original vertices and use the same pose.
export function partitionPortrait(geometry, indices, range) {
  const {headRegion, weave, skinWeight}=geometry.attributes;
  if(!headRegion || !weave || !skinWeight)return;
  const [start,count]=range,vertices=new Uint8Array(headRegion.count);
  for(let i=0;i<vertices.length;i++){
    const head=headRegion.getX(i)>0,metal=weave.getX(i)>0;
    const fabric=weave.getY(i)>0 || weave.getZ(i)>0 || weave.getW(i)>0;
    vertices[i]=(head?8:fabric?4:metal?2:0) | Number(skinWeight.getX(i)!==1);
  }
  const classes=new Uint8Array(count/3),sizes=new Uint32Array(8);
  for(let t=0;t<classes.length;t++){
    const at=start+3*t,mask=vertices[indices[at]]|vertices[indices[at+1]]|vertices[indices[at+2]];
    const family=mask&8?3:mask&4?2:mask&2?1:0;
    const group=family*2+Number(!(mask&1));
    classes[t]=group;sizes[group]+=3;
  }
  let offset=start;
  const parts=Array.from(sizes,size=>{const span=[offset,size];offset+=size;return span;});
  const cursors=parts.map(([at])=>at-start),sorted=new indices.constructor(count);
  for(let t=0;t<classes.length;t++){
    const group=classes[t],dst=cursors[group],src=start+3*t;
    sorted[dst]=indices[src];sorted[dst+1]=indices[src+1];sorted[dst+2]=indices[src+2];
    cursors[group]+=3;
  }
  indices.set(sorted,start);
  geometry.userData.portraitParts=parts;
}

const records=new WeakMap(),installed=new WeakSet(),pagesByRenderer=new WeakMap();
export function specializePortrait(mesh,renderer){
  if(!mesh.geometry.userData.portraitParts || !renderer.capabilities.isWebGL2 || mesh.material.defines.COMPACT_GARMENT)return;
  const base=mesh.material;
  const materials=mesh.geometry.userData.portraitParts.map(([,count],i)=>{
    if(!count)return null;
    const material=base.clone();
    material.defines={...base.defines,FIGHTER_DETAIL:2,PORTRAIT_STILL:1};
    if(i<6)material.defines.PORTRAIT_BODY=1;
    if(i<4)material.defines.ONLY_METAL=1;
    if(i<2)material.defines.NO_TRIM=1;
    if(i%2)material.defines.PORTRAIT_RIGID=1;
    material.defaultAttributeValues=base.defaultAttributeValues;
    material.onBeforeCompile=base.onBeforeCompile;
    material.customProgramCacheKey=base.customProgramCacheKey;
    return material;
  });
  let sharedPages=pagesByRenderer.get(renderer);
  if(!sharedPages){sharedPages=new WeakMap();pagesByRenderer.set(renderer,sharedPages);}
  let buffers=sharedPages.get(mesh.geometry);
  if(!buffers){
    const pages=portraitPages(mesh.geometry);
    // Register the section attributes through Three's normal upload path.
    // With invisible materials this performs no colour or depth draws.
    const staging=new Scene(),hidden=new MeshBasicMaterial({visible:false});
    for(const page of pages){
      const proxy=new Mesh(page.geometry,hidden);
      proxy.frustumCulled=false;
      staging.add(proxy);
    }
    const clear=renderer.autoClear,sort=renderer.sortObjects;
    try{renderer.autoClear=false;renderer.sortObjects=false;renderer.render(staging,new Camera());}
    finally{renderer.autoClear=clear;renderer.sortObjects=sort;hidden.dispose();}
    buffers={pages,owners:0};
    sharedPages.set(mesh.geometry,buffers);
  }
  buffers.owners++;
  mesh.geometry.userData.disposePortraitPages ??= () => {
    if (sharedPages.get(mesh.geometry) === buffers && buffers.owners === 0) {
      sharedPages.delete(mesh.geometry);
      for (const page of buffers.pages) page.geometry.dispose();
    }
  };
  records.set(mesh,{base,materials,pages:buffers.pages});
  base.addEventListener("dispose",()=>{
    if(!records.delete(mesh))return;
    for(const m of materials)m?.dispose();
    if(--buffers.owners===0 && !mesh.geometry.userData.cachedAsset){
      sharedPages.delete(mesh.geometry);
      for(const page of buffers.pages)page.geometry.dispose();
    }
  });
  if(installed.has(renderer))return;
  installed.add(renderer);
  const draw=renderer.renderBufferDirect;
  renderer.renderBufferDirect=function(camera,scene,g,material,object,group){
    const entry=records.get(object),range=g.userData.portraitRange;
    if(!entry || material!==entry.base || object.morphTargetInfluences?.some(weight=>weight!==0) || material.defines.FIGHTER_DETAIL!==2 ||
       g.drawRange.start!==range[0] || g.drawRange.count!==range[1]){
      return draw.call(this,camera,scene,g,material,object,group);
    }
    for(const page of entry.pages)draw.call(this,camera,scene,page.geometry,entry.materials[page.group],object,null);
  };
}
