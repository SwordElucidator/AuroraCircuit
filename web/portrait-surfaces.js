import {Scene, Camera, Mesh, MeshBasicMaterial, Box3, Frustum, Matrix4, Vector3} from "three";
import {portraitPages} from "./portrait-pages.js";
// At portrait distances, head pixels need fibre and skin filtering. Cloth and
// metal triangles outside that region can use shorter programs with the same
// inputs. All ranges point at the original vertices and use the same pose.
export function partitionPortrait(geometry, indices, range, slot="portraitParts", separateExpressions=false) {
  const {headRegion, weave, skinWeight}=geometry.attributes;
  if(!headRegion || !weave || !skinWeight)return;
  const [start,count]=range,vertices=new Uint8Array(headRegion.count);
  for(let i=0;i<vertices.length;i++){
    const head=headRegion.getX(i)>0,metal=weave.getX(i)>0;
    const fabric=weave.getY(i)>0 || weave.getZ(i)>0 || weave.getW(i)>0;
    vertices[i]=(head?8:fabric?4:metal?2:0) | Number(skinWeight.getX(i)!==1);
  }
  const deltas=separateExpressions && geometry.morphTargetsRelative ? Object.values(geometry.morphAttributes).flat() : [];
  const motion=deltas.length ? new Uint8Array(headRegion.count) : null;
  function moves(vertex){
    if(!motion[vertex]){
      motion[vertex]=1+Number(deltas.some(delta=>delta.getX(vertex)||delta.getY(vertex)||delta.getZ(vertex)));
    }
    return motion[vertex]===2;
  }
  const classes=new Uint8Array(count/3),sizes=new Uint32Array(motion ? 16 : 8);
  for(let t=0;t<classes.length;t++){
    const at=start+3*t,mask=vertices[indices[at]]|vertices[indices[at+1]]|vertices[indices[at+2]];
    const family=mask&8?3:mask&4?2:mask&2?1:0;
    const moving=motion && (moves(indices[at]) || moves(indices[at+1]) || moves(indices[at+2]));
    const group=family*2+Number(!(mask&1))+(moving?8:0);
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
  geometry.userData[slot]=parts;
  return parts;
}

function uploadPages(renderer,pages,uploadIndices=false){
  // r160 uploads vertex streams on traversal, but allocates the element
  // buffer on the first indexed draw. Prime compact EX indices during load.
  const staging=new Scene(),material=new MeshBasicMaterial({
    visible:uploadIndices,colorWrite:false,depthTest:false,depthWrite:false
  });
  for(const page of pages){
    const proxy=new Mesh(page.geometry,material);
    if(uploadIndices)page.geometry.setDrawRange(0,3);
    proxy.frustumCulled=false;
    staging.add(proxy);
  }
  const clear=renderer.autoClear,sort=renderer.sortObjects;
  try{renderer.autoClear=false;renderer.sortObjects=false;renderer.render(staging,new Camera());}
  finally{
    renderer.autoClear=clear;renderer.sortObjects=sort;material.dispose();
    if(uploadIndices)for(const page of pages)page.geometry.setDrawRange(0,Infinity);
  }
}

const records=new WeakMap(),installed=new WeakSet(),pagesByRenderer=new WeakMap();
export function specializePortrait(mesh,renderer){
  if(!mesh.geometry.userData.portraitParts || !renderer.capabilities.isWebGL2 || mesh.material.defines.COMPACT_GARMENT)return;
  const base=mesh.material;
  const materials=mesh.geometry.userData.portraitParts.map(([,count],i)=>{
    if(!count)return null;
    const material=base.clone();
    material.defines={...base.defines,FIGHTER_DETAIL:2,PORTRAIT_STILL:1};
    if(i>=6 && base.portraitPlate)material.defines.PORTRAIT_PLATE=1;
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
    uploadPages(renderer,pages);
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


// EX uses the near index stream while the eyes and mouth move. Keep the
// original vertex IDs so Three reads the same morph texels in every section.
// Move triangles wholly below the waist to the end of their existing draw.
// The per-bone bounds contain the convex combination produced by skinning.
function waistBounds(geometry,ranges){
  const {position,skinIndex,skinWeight}=geometry.attributes;
  if(!geometry.morphTargetsRelative || !skinIndex || !skinWeight)return null;
  if(!geometry.boundingBox)geometry.computeBoundingBox();
  const box=geometry.boundingBox,waist=box.min.y+.54*(box.max.y-box.min.y);
  const deltas=geometry.morphAttributes.position??[], components=["getX","getY","getZ","getW"];
  const lower=new Uint8Array(position.count),seen=new Uint8Array(position.count),point=new Vector3();
  function belowWaist(i){
    if(!lower[i]){
      const weight=skinWeight.getX(i)+skinWeight.getY(i)+skinWeight.getZ(i)+skinWeight.getW(i);
      const stable=position.getY(i)<waist && Math.abs(weight-1)<=.00001 &&
        !deltas.some(delta=>delta.getX(i)||delta.getY(i)||delta.getZ(i));
      lower[i]=stable?1:2;
    }
    return lower[i]===1;
  }
  const original=geometry.index.array,parts=[];
  for(const [start,count] of ranges){
    let front=0,back=0;
    const tail=new original.constructor(count),bones=[],stamp=parts.length+1;
    for(let at=start;at<start+count;at+=3){
      const a=original[at],b=original[at+1],c=original[at+2];
      if(belowWaist(a)&&belowWaist(b)&&belowWaist(c)){
        tail[back++]=a;tail[back++]=b;tail[back++]=c;
        for(const i of [a,b,c]){
          if(seen[i]===stamp)continue;
          seen[i]=stamp;point.fromBufferAttribute(position,i);
          for(const component of components)if(skinWeight[component](i)>0){
            const bone=skinIndex[component](i);
            (bones[bone]??=new Box3()).expandByPoint(point);
          }
        }
      }else{
        original[start+front++]=a;original[start+front++]=b;original[start+front++]=c;
      }
    }
    original.set(tail.subarray(0,back),start+front);
    parts.push({front,bones});
  }
  return parts;
}
const cropLens=new Matrix4(),cropTransform=new Matrix4(),cropWorld=new Matrix4();
const cropBox=new Box3(),cropTotal=new Box3(),cropFrustum=new Frustum();
function waistInView(mesh,bones){
  cropTotal.makeEmpty();
  bones.forEach((box,index)=>{
    cropTransform.multiplyMatrices(cropWorld,mesh.skeleton.bones[index].matrixWorld)
      .multiply(mesh.skeleton.boneInverses[index]).multiply(mesh.bindMatrix);
    cropTotal.union(cropBox.copy(box).applyMatrix4(cropTransform));
  });
  return !cropTotal.isEmpty() && cropFrustum.intersectsBox(cropTotal.expandByScalar(.003));
}
// The grid uses a single compact range even during EX. Sort its demonstrably
// static lower garment to the end once, then use the same posed bone/frustum
// proof as the full-size portrait. No extra material or draw is required.
export function prepareSplitWaist(geometry){
  const range=geometry.userData.fighterRanges[2];
  geometry.userData.splitWaist=waistBounds(geometry,[range])?.[0];
}
export function splitVisibleCount(mesh,camera,count){
  const lower=mesh.geometry.userData.splitWaist;
  if(!lower?.bones.length || lower.front===count)return count;
  cropLens.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  cropFrustum.setFromProjectionMatrix(cropLens);
  cropWorld.multiplyMatrices(mesh.matrixWorld,mesh.bindMatrixInverse);
  return waistInView(mesh,lower.bones)?count:lower.front;
}
const movingFaces=new WeakMap(), movingRenderers=new WeakSet();
const awakeningPagesByRenderer=new WeakMap();
function compactAwakeningPages(renderer,geometry,ranges,staticSections,painted){
  if(!geometry.userData.awakeningRange)return;
  let cache=awakeningPagesByRenderer.get(renderer);
  if(!cache){cache=new WeakMap();awakeningPagesByRenderer.set(renderer,cache);}
  if(cache.has(geometry))return cache.get(geometry);
  // Keep each selected section in one 16-bit page. The face's compact
  // expression attributes use exactly the same vertex remap as its skin.
  const compactRanges=ranges.map(([start,count],i)=>{
    if(!staticSections[i] && !painted)return [start,0];
    const ids=geometry.index.array.subarray(start,start+count);
    return [start,count<65532 || new Set(ids).size<65532 ? count : 0];
  });
  const pages=portraitPages(geometry,65535,compactRanges,painted && staticSections.map(still=>!still));
  uploadPages(renderer,pages,true);
  const sections=new Map(pages.map(page=>[page.group,page.geometry]));
  cache.set(geometry,sections);
  geometry.addEventListener("dispose",function release(){
    for(const page of pages)page.geometry.dispose();
    cache.delete(geometry);
    geometry.removeEventListener("dispose",release);
  });
  return sections;
}
export function warmAwakeningMaterials(renderer,mesh,camera,scene,split=false){
  const face=movingFaces.get(mesh);
  if(!face)return;
  const base=mesh.material;
  try{
    if(split && face.closeMaterial){
      mesh.material=[face.splitMaterial];
    }else{
      mesh.material=face.sections.map(section=>section.material);
      if(split)mesh.material.push(face.splitMaterial);
      if(face.closeMaterial){
        renderer.initTexture(base.portraitPlate);
        mesh.material.push(face.closeMaterial);
      }
    }
    renderer.compile(mesh,camera,scene);
  }finally{mesh.material=base;}
}
export function specializeAwakening(mesh,root,view){
  const geometry=mesh.geometry, base=mesh.material, renderer=view.renderer;
  const range=geometry.userData.awakeningRange??geometry.userData.fighterRanges?.[1];
  if(!range || !base.defines?.ATELIER_FACE || !base.defines.HERO_PALETTE || base.defines.COMPACT_GARMENT)return;
  let ranges=geometry.userData.movingPortraitParts;
  if(!ranges){
    ranges=partitionPortrait(geometry,geometry.index.array,range,"movingPortraitParts",Boolean(base.portraitPlate));
    if(!ranges)return;
    geometry.index.needsUpdate=true;
  }
  const crop=geometry.userData.waistCrop??=waistBounds(geometry,ranges);
  // A zero relative delta leaves both position and normal intact. Many costume
  // sections never touch an expression vertex, so skip their morph texture reads.
  let staticSections=geometry.userData.awakeningStaticSections;
  if(!staticSections){
    const deltas=Object.values(geometry.morphAttributes).flat();
    const vertices=geometry.index.array;
    staticSections=ranges.length===16 ? ranges.map((_,i)=>i<8) : ranges.map(([start,count])=>{
      if(!geometry.morphTargetsRelative || !deltas.length)return false;
      for(let i=start;i<start+count;i++){
        const index=vertices[i];
        for(const delta of deltas){
          if(delta.getX(index) || delta.getY(index) || delta.getZ(index))return false;
        }
      }
      return true;
    });
    geometry.userData.awakeningStaticSections=staticSections;
  }
  const packed=compactAwakeningPages(renderer,geometry,ranges,staticSections,Boolean(base.portraitPlate));
  const sections=[];
  for(const [i,[start,count]] of ranges.entries()){
    if(!count)continue;
    const material=base.clone();
    material.defines={...base.defines,FIGHTER_DETAIL:2,EX_STUDIO:1};
    const family=i%8;
    if(family>=6 && base.portraitPlate)material.defines.PORTRAIT_PLATE=1;
    if(staticSections[i])material.defines.EX_STATIC_MORPH=1;
    if(family<6)material.defines.PORTRAIT_BODY=1;
    if(family<4)material.defines.ONLY_METAL=1;
    if(family<2)material.defines.NO_TRIM=1;
    if(i%2)material.defines.PORTRAIT_RIGID=1;
    material.defaultAttributeValues=base.defaultAttributeValues;
    material.onBeforeCompile=base.onBeforeCompile;
    material.customProgramCacheKey=base.customProgramCacheKey;
    const page=packed?.get(i);
    if(page && staticSections[i])material.defines.EX_PACKED_STATIC=1;
    const offset=page ? 0 : start;
    sections.push({material,page,range:{start:offset,count,materialIndex:0},
      upper:{start:offset,count:crop?.[i].front??count,materialIndex:0},bones:crop?.[i].bones});
  }
  // A small EX tile uses one studio pass. Its compact geometry still carries
  // every facial morph, cloth mask and the original tier's atlas coordinates.
  const splitMaterial=base.clone();
  splitMaterial.defines={...base.defines,FIGHTER_DETAIL:2,EX_STUDIO:1};
  splitMaterial.defaultAttributeValues=base.defaultAttributeValues;
  splitMaterial.onBeforeCompile=base.onBeforeCompile;
  splitMaterial.customProgramCacheKey=base.customProgramCacheKey;
  // Ordinary directed close-ups keep active blinks and the full rig.
  let closeMaterial;
  if(base.portraitPlate){
    closeMaterial=base.clone();
    closeMaterial.defines={...base.defines,PORTRAIT_PLATE:1};
    closeMaterial.defaultAttributeValues=base.defaultAttributeValues;
    closeMaterial.onBeforeCompile=base.onBeforeCompile;
    closeMaterial.customProgramCacheKey=base.customProgramCacheKey;
  }
  movingFaces.set(mesh,{base,range,root,sections,crop,splitMaterial,closeMaterial});
  base.addEventListener("dispose",()=>{
    movingFaces.delete(mesh);
    splitMaterial.dispose();
    closeMaterial?.dispose();
    for(const section of sections)section.material.dispose();
  });
  if(movingRenderers.has(renderer))return;
  movingRenderers.add(renderer);
  const draw=renderer.renderBufferDirect;
  renderer.renderBufferDirect=function(camera,scene,g,material,object,group){
    const face=movingFaces.get(object);
    if(face?.closeMaterial && material===face.base && view.portraitSubject===face.root &&
       !face.root.userData.nearPortrait && view.splitCount!==4 && material.defines.FIGHTER_DETAIL===2)
      return draw.call(this,camera,scene,g,face.closeMaterial,object,group);
    if(face && material===face.base && view.portraitSubject===face.root && face.root.userData.nearPortrait &&
       view.splitCount===4 && g.userData.portraitRange?.[0]===-1)
      return draw.call(this,camera,scene,g,face.splitMaterial,object,group);
    if(!face || material!==face.base || view.portraitSubject!==face.root || !face.root.userData.nearPortrait ||
        g.drawRange.start!==face.range[0] || g.drawRange.count!==face.range[1])
      return draw.call(this,camera,scene,g,material,object,group);
    if(face.crop){
      cropLens.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      cropFrustum.setFromProjectionMatrix(cropLens);
      cropWorld.multiplyMatrices(object.matrixWorld,object.bindMatrixInverse);
    }
    for(const section of face.sections){
      const visible=section.bones?.length && !waistInView(object,section.bones) ? section.upper : section.range;
      if(visible.count)draw.call(this,camera,scene,section.page??g,section.material,object,visible);
    }
  };
}
