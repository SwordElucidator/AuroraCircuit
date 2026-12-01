// The local boxes enclose sub-sections of the solid cutting edge, in local +Z flight space.
import {Vector3, Quaternion, Box3} from "three";
import {FIGHTER_HEIGHT,FIGHTER_RADIUS} from "./arena-collision.js";
const axes=[new Vector3(1,0,0),new Vector3(0,1,0),new Vector3(0,0,1)];
const basis=axes.map(()=>new Vector3()), q=new Quaternion(),spin=new Quaternion(), cross=new Vector3();
const box=new Box3(), a=new Vector3(), b=new Vector3(), middle=new Vector3(), delta=new Vector3();
const spine=new Vector3(), closest=new Vector3(), gap=new Vector3(), world=new Vector3(), vertex=new Vector3();
function frame(s,d){
  q.setFromUnitVectors(axes[2],d);
  if(s.m?.projectile_visual_style==="thunder_wave"){
    basis[0].set(d.z,0,-d.x).normalize();basis[1].crossVectors(d,basis[0]);basis[2].copy(d);
  }else{
    if(s.m?.crossedBlades) q.multiply(spin.setFromAxisAngle(axes[2],s.index ? -.72 : .72));
    for(let i=0;i<3;i++) basis[i].copy(axes[i]).applyQuaternion(q);
  }
}
function local(v,out){return out.set(v.dot(basis[0]),v.dot(basis[1]),v.dot(basis[2]));}
function toWorld(p,v,out){
  return out.copy(p).addScaledVector(basis[0],v.x).addScaledVector(basis[1],v.y).addScaledVector(basis[2],v.z);
}
const right=new Vector3(),vertical=new Vector3();
function roll(row){
  if(row.length<7) return;
  right.copy(basis[0]);vertical.copy(basis[1]);
  basis[0].copy(right).multiplyScalar(row[6]).addScaledVector(vertical,row[7]);
  basis[1].copy(vertical).multiplyScalar(row[6]).addScaledVector(right,-row[7]);
}
function section(row,k){
  box.min.set(row[0],row[2],row[4]).multiplyScalar(k);
  box.max.set(row[1],row[3],row[5]).multiplyScalar(k);
}
// Closest points on a vertical fighter spine and this section. The squared
// distance to a convex box has a monotone derivative along the spine.
function separation(t,height) {
  let lo=0,hi=height;
  for(let i=0;i<=25;i++){
    const u=(lo+hi)*.5;
    spine.copy(a).addScaledVector(b,u);spine.z-=t;
    box.clampPoint(spine,closest);gap.subVectors(spine,closest);
    if(gap.dot(b)>0) hi=u;else lo=u;
  }
  return gap.length();
}
export function slicedBody(p,d,s,actor,limit=Infinity,touch,ballRadius){
  const radius=ballRadius??FIGHTER_RADIUS,height=ballRadius===undefined ? FIGHTER_HEIGHT-2*radius : 0;
  frame(s,d);
  delta.subVectors(ballRadius===undefined ? actor.pos : actor,p);
  if(ballRadius===undefined) delta.y+=radius;
  local(delta,a);local(axes[1],b);
  let first=Infinity;
  for(const row of s.slices){
    if(s.column) {
      frame(s,d);roll(row);delta.subVectors(ballRadius===undefined ? actor.pos : actor,p);
      if(ballRadius===undefined) delta.y+=radius;
      local(delta,a);local(axes[1],b);
    }
    section(row,s.sliceScale);
    const birth=row[8]??0,until=Math.min(limit-birth,row[9]??Infinity);
    if(until<0) continue;
    // Slabs whose expanded bounds miss the spine cannot touch this tick.
    const endY=a.y+b.y*height,endX=a.x+b.x*height,endZ=a.z+b.z*height;
    if(Math.max(a.x,endX)<box.min.x-radius || Math.min(a.x,endX)>box.max.x+radius ||
       Math.max(a.y,endY)<box.min.y-radius || Math.min(a.y,endY)>box.max.y+radius ||
       Math.max(a.z,endZ)<box.min.z-radius || Math.min(a.z,endZ)>box.max.z+radius+until) continue;
    let t=0;
    for(let i=0;i<40 && t<=until+1e-7 && birth+t<first;i++){
      const dist=separation(t,height);
      if(dist<=radius+1e-7){
        first=t+birth;
        if(touch){toWorld(p,closest,world);touch.copy(world).addScaledVector(d,t);}
        break;
      }
      if(gap.z<=1e-10) break;
      t+=(dist-radius)*dist/gap.z;
    }
  }
  return first;
}
const ext=new Vector3(), fixedHalf=new Vector3();
let enter,leave,contactAxis=new Vector3(),axisSign=1;
function overlap(axis,d){
  const reach=Math.abs(axis.x)*fixedHalf.x+Math.abs(axis.y)*fixedHalf.y+Math.abs(axis.z)*fixedHalf.z+
    Math.abs(axis.dot(basis[0]))*ext.x+Math.abs(axis.dot(basis[1]))*ext.y+Math.abs(axis.dot(basis[2]))*ext.z;
  const center=delta.dot(axis), rate=d.dot(axis);
  if(Math.abs(rate)<1e-10) return Math.abs(center)<=reach+1e-9;
  const t0=(center-Math.sign(rate)*reach)/rate;
  if(t0>enter){enter=t0;contactAxis.copy(axis);axisSign=Math.sign(rate);}
  leave=Math.min(leave,(center+Math.sign(rate)*reach)/rate);
  return enter<=leave+1e-9;
}
// Swept separating-axis test over both sets of faces and the nine edge pairs.
export function slicedCover(p,d,s,solid,limit,touch){
  frame(s,d);solid.getSize(fixedHalf).multiplyScalar(.5);
  let first=Infinity;
  for(const row of s.slices){
    if(s.column){frame(s,d);roll(row);}
    section(row,s.sliceScale);
    box.getCenter(a);box.getSize(ext).multiplyScalar(.5);
    toWorld(p,a,middle);solid.getCenter(delta).sub(middle);
    const birth=row[8]??0;
    enter=0;leave=Math.min(limit-birth,first-birth,row[9]??Infinity);
    if(leave<0) continue;
    contactAxis.copy(d);axisSign=1;
    let valid=true;
    for(let i=0;i<3 && valid;i++){
      valid=overlap(axes[i],d) && overlap(basis[i],d);
      for(let j=0;j<3 && valid;j++) valid=overlap(cross.crossVectors(axes[i],basis[j]),d);
    }
    if(!valid || birth+enter>=first) continue;
    first=birth+enter;
    if(touch){
      // Pick a point on the touching support face, resolving free coordinates
      // against the solid box so a long blade's contact stays on the wall.
      world.copy(middle).addScaledVector(d,enter);
      solid.clampPoint(world,vertex);vertex.sub(world);
      for(let i=0;i<3;i++){
        const n=contactAxis.dot(basis[i])*axisSign,h=ext.getComponent(i);
        world.addScaledVector(basis[i],Math.abs(n)>1e-8 ? Math.sign(n)*h : Math.max(-h,Math.min(h,vertex.dot(basis[i]))));
      }
      solid.clampPoint(world,touch);
    }
  }
  return first;
}
export function slicedFloor(p,d,s,floor,touch){
  frame(s,d);let first=Infinity;
  for(const row of s.slices){
    if(s.column){frame(s,d);roll(row);}
    section(row,s.sliceScale);
    a.set(basis[0].y>=0?box.min.x:box.max.x,basis[1].y>=0?box.min.y:box.max.y,basis[2].y>=0?box.min.z:box.max.z);
    toWorld(p,a,world);
    const t=world.y<=floor ? 0 : d.y<0 ? (floor-world.y)/d.y : Infinity;
    const time=(row[8]??0)+t;
    if(t<=(row[9]??Infinity) && time<first){
      first=time;
      if(touch) touch.copy(world).addScaledVector(d,t).setY(floor);
    }
  }
  return first;
}

// Intersect the swept section with the ward plane. The intersection polygon
// is convex; the disk centre or its closest boundary point must lie inside.
const verts=Array.from({length:8},()=>new Vector3()), polygon=Array.from({length:24},()=>new Vector3());
const normal=new Vector3(), disk=new Vector3(), line=new Vector3(), offset=new Vector3();
function diskCutsBox(r,out){
  if(box.containsPoint(disk)){out.copy(disk);return true;}
  for(let i=0;i<8;i++) verts[i].set(i&1?box.max.x:box.min.x,i&2?box.max.y:box.min.y,i&4?box.max.z:box.min.z);
  let count=0;
  for(let i=0;i<8;i++) for(let bit=1;bit<=4;bit*=2){
    if(i&bit) continue;
    const x=verts[i],y=verts[i|bit],dx=offset.subVectors(x,disk).dot(normal),dy=offset.subVectors(y,disk).dot(normal);
    if(Math.abs(dx)<1e-8) polygon[count++].copy(x);
    else if(dx*dy<=0) polygon[count++].copy(x).lerp(y,dx/(dx-dy));
  }
  for(let i=0;i<count;i++) for(let j=i;j<count;j++){
    const x=polygon[i];line.subVectors(polygon[j],x);
    const t=Math.max(0,Math.min(1,offset.subVectors(disk,x).dot(line)/(line.lengthSq()||1)));
    out.copy(x).addScaledVector(line,t);
    if(out.distanceToSquared(disk)<=r*r+1e-9) return true;
  }
  return false;
}
export function slicedWard(p,d,s,center,n,r,limit,touch){
  frame(s,d);local(delta.subVectors(center,p),disk);local(n,normal);
  let first=Infinity;
  for(const row of s.slices){
    if(s.column){frame(s,d);roll(row);local(delta.subVectors(center,p),disk);local(n,normal);}
    section(row,s.sliceScale);
    const z=box.max.z;
    const birth=row[8]??0;
    let lo=0,hi=Math.min(first-birth,limit-birth,row[9]??Infinity);
    if(hi<0) continue;
    box.max.z=z+hi;
    if(!diskCutsBox(r,a)) continue;
    for(let i=0;i<26;i++){
      const t=(lo+hi)/2;box.max.z=z+t;
      if(diskCutsBox(r,a)) hi=t;else lo=t;
    }
    box.max.z=z+hi;diskCutsBox(r,a);first=birth+hi;toWorld(p,a,touch);
  }
  return first;
}
// A clip-only custom map lacks solid boxes. Trace the leading edge in every
// blade section, including wing tips, instead of tracing just its centre.
export function slicedClip(terrain,p,d,s,limit,touch){
  frame(s,d);let first=limit;
  for(const row of s.slices){
    if(s.column){frame(s,d);roll(row);}
    section(row,s.sliceScale);
    for(let i=0;i<3;i++){
      a.set(box.min.x+(box.max.x-box.min.x)*i/2,(box.min.y+box.max.y)/2,box.max.z);
      toWorld(p,a,world);
      const birth=row[8]??0,reach=Math.min(first-birth,row[9]??Infinity);
      if(reach<0) continue;
      const t=terrain.clip(world,d,reach+1e-8);
      if(t<=reach && t+birth<first){first=birth+t;if(touch) touch.copy(world).addScaledVector(d,t);}
    }
  }
  return first;
}

export function sectionFrontZ(s) {
  frame(s,s.dir);
  let furthest=-Infinity;
  for(const row of s.slices){
    if(s.column){frame(s,s.dir);roll(row);}
    const z=basis[0].z*row[basis[0].z<0?0:1]+basis[1].z*row[basis[1].z<0?2:3]+basis[2].z*row[basis[2].z<0?4:5];
    furthest=Math.max(furthest,z*s.sliceScale);
  }
  return furthest;
}
