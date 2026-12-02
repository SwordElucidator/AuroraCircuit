import assert from "node:assert/strict";
import {Box3, BoxGeometry, Euler, Object3D, OctahedronGeometry, PlaneGeometry, Ray, Vector3} from "three";
import {buildPlayfieldCover} from "../web/arena-art.js";
import {buildCourtyardTrees,courtBridge} from "../web/arena-campus.js";
import {districtCrossing} from "../web/arena-districts.js";
import {fitSolidSkin} from "../web/arena-skin.js";
const v = (x,y,z) => new Vector3(x,y,z);

// Collect the transforms emitted by the actual campus/district builders. Use
// their unit primitive extents rather than manufacturing boxes from stage.json.
export function renderedSolids(id,stage) {
  const boxes=[], obj=new Object3D(), cube=new BoxGeometry(), plane=new PlaneGeometry(), facet=new OctahedronGeometry();
  let parts;
  function put(shape,color,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
    if(!parts) return;
    if(shape==="facet" && ["cloud_harvest","verdant_vault"].includes(id)) return; // leaves
    const geometry=["coverMark","instrument"].includes(shape) ? plane : shape==="facet" ? facet : cube;
    geometry.computeBoundingBox();
    obj.position.set(x,y,z);obj.scale.set(w,h,d);obj.rotation.set(rx,ry,rz);obj.updateMatrix();
    const matrix=obj.matrix.clone(), local=geometry.boundingBox;
    parts.push({shape,matrix,local,bounds:local.clone().applyMatrix4(matrix)});
  }
  const kit={put,box:(...args)=>put("box",...args),mark:(_cell,...args)=>put("coverMark",0,...args),
    spar(color,x,y,z,X,Y,Z,width) {
      const start=v(x,y,z), delta=v(X,Y,Z).sub(start), length=delta.length();
      const rot=new Euler().setFromQuaternion(obj.quaternion.setFromUnitVectors(v(0,1,0),delta.normalize()));
      put("box",color,(x+X)/2,(y+Y)/2,(z+Z)/2,width,length,width,rot.x,rot.y,rot.z);
    },
    solid(x,z,w,d,y,h,build) {
      parts=[];build();
      fitSolidSkin(parts,x,z,w,d,y,h);
      const box=new Box3();
      const faces=parts.map(p=>p.local.clone().applyMatrix4(p.matrix));
      for(const face of faces) box.union(face);
      // At flyover distance a second hard face immediately under roof paint
      // can win the depth test. Sample the field buildings and crossing decks.
      const deck=[...stage.cover,...stage.crossings].some(([X,Z,W,D])=>X===x && Z===z && W===w && D===d);
      if(deck) for(const u of [-.42,-.29,-.137,.003,.16,.41]) for(const t of [-.31,.08,.28]){
        const X=x+w*u,Z=z+d*t;
        const nearTop=faces.filter(f=>X>f.min.x && X<f.max.x && Z>f.min.z && Z<f.max.z && f.max.y>y+h-.08);
        assert.equal(nearTop.length,1,id+" roof surfaces at "+[X,Z]);
      }
      // Signs are planes facing either way on either wall axis. Check their
      // rendered depth against the wall that would otherwise draw over them.
      const wallIndex=parts.findIndex(p=>["fieldWall","facade","panel"].includes(p.shape));
      if(wallIndex>=0) for(const [i,part] of parts.entries()) {
        if(part.shape!=="coverMark" && part.shape!=="instrument") continue;
        const sign=faces[i], wall=faces[wallIndex];
        const axis=sign.max.x-sign.min.x < sign.max.z-sign.min.z ? "x" : "z";
        const gap=Math.max(sign.min[axis]-wall.max[axis],wall.min[axis]-sign.max[axis]);
        assert.ok(gap>.008,id+" "+part.shape+" wall clearance "+gap);
      }
      // An oversized eave can have the correct overall AABB and leave an
      // invisible wall below. Probe the actual wall courses at three heights.
      for (const axis of ["x","z"]) for(const sign of [-1,1]) for(const level of [.12,.55,.94]) {
        const at=v(x,y+h*level,z), heading=v(0,0,0), size=axis==="x"?w:d;
        at[axis]+=sign*(size/2+1); heading[axis]=-sign;
        const ray=new Ray(at,heading), point=v(0,0,0);
        const distance=Math.min(...faces.map(b=>ray.intersectBox(b,point)?point.distanceTo(at):Infinity));
        // The complete shell still meets the collision box exactly. Between
        // decorations the wall can sit behind it by the depth of the relief.
        assert.ok(distance>=1-1e-6 && distance<=1.058,id+" "+axis+" "+distance);
      }
      parts=null;
      boxes.push(box);
    },
  };
  buildPlayfieldCover(kit,id,stage);
  if (["cloud_harvest","polar_dock"].includes(id))
    for(const layout of stage.crossings) districtCrossing(kit,layout,id==="cloud_harvest");
  else courtBridge(kit,stage,id);
  if(id==="verdant_vault") buildCourtyardTrees(kit);
  return boxes;
}
