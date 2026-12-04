// Authored projectile origins, capsule cap centres and sectioned cutting edges.
import {Box3, Ray, Vector3} from "three";
import {FIGHTER_RADIUS,FIGHTER_HEIGHT} from "./arena-collision.js";

import {ArenaTerrain} from "./arena-terrain.js";
import {slicedBody,slicedCover,slicedFloor,slicedClip,slicedWard} from "./projectile-slices.js";

export function shotEntry(origin,dir,center,radius) {
  const x=origin.x-center.x,y=origin.y-center.y,z=origin.z-center.z;
  const along=x*dir.x+y*dir.y+z*dir.z, outside=x*x+y*y+z*z-radius*radius;
  if(outside<=0) return 0;
  const disc=along*along-outside;
  return along>=0 || disc<0 ? Infinity : -along-Math.sqrt(disc);
}

// First contact with an axis-aligned segment inflated by radius, including its end caps.
const cap=new Vector3();
function capsuleEntry(p,d,base,axis,length,radius) {
  const x=p.x-base.x,y=p.y-base.y,z=p.z-base.z;
  const h=p[axis]-base[axis], rise=d[axis], a=1-rise*rise;
  const outside=x*x+y*y+z*z-h*h-radius*radius;
  if(outside<=0 && h>=0 && h<=length) return 0;
  const b=x*d.x+y*d.y+z*d.z-h*rise, disc=b*b-a*outside;
  if(a>1e-10 && disc>=0) {
    const t=(-b-Math.sqrt(disc))/a, height=h+t*rise;
    if(t>=0 && height>=0 && height<=length) return t;
  }
  cap.copy(base);cap[axis]+=length;
  return Math.min(shotEntry(p,d,base,radius),shotEntry(p,d,cap,radius));
}
const foot=new Vector3(),rear=new Vector3(),nose=new Vector3();
const radiusOf=s=>typeof s==="number" ? s : s.radius;
const spanOf=s=>(s.front??0)+(s.back??0);
function fromRear(p,d,s){ return rear.copy(p).addScaledVector(d,-(s.back??0)); }
function centerEntry(distance,s){return Math.max(0,distance-spanOf(s));}
export function sphericalTargetEntry(p,d,s,center,radius,limit,touch) {
  if(s.slices) return slicedBody(p,d,s,center,limit,touch,radius);
  const start=fromRear(p,d,s),entry=shotEntry(start,d,center,radius+radiusOf(s));
  if(touch && entry<Infinity) {
    nose.copy(start).addScaledVector(d,entry).sub(center).normalize();
    touch.copy(center).addScaledVector(nose,radius);
  }
  return centerEntry(entry,s);
}
export function bodyEntry(origin,dir,actor,s,limit=Infinity,touch) {
  if(s.slices) return slicedBody(origin,dir,s,actor,limit,touch);
  foot.copy(actor.pos);foot.y+=FIGHTER_RADIUS;
  return centerEntry(capsuleEntry(fromRear(origin,dir,s),dir,foot,"y",FIGHTER_HEIGHT-2*FIGHTER_RADIUS,radiusOf(s)+FIGHTER_RADIUS),s);
}

// Distance from the fighter capsule's vertical spine to a finite, oriented
// disk. The squared distance is convex along the spine, even for tilted shots.
export function diskTouches(center,dir,radius,back,front,actor,tipRadius=radius) {
  const x=actor.pos.x-center.x,z=actor.pos.z-center.z;
  function distanceSq(y) {
    const along=x*dir.x+y*dir.y+z*dir.z;
    const radial=Math.sqrt(Math.max(0,x*x+y*y+z*z-along*along));
    if(tipRadius===radius)return Math.max(0,radial-radius)**2 + Math.max(0,-back-along,along-front)**2;
    const span=back+front,dr=tipRadius-radius,h=along+back;
    if(h>=0 && h<=span && radial<=radius+dr*h/span)return 0;
    const u=Math.min(1,Math.max(0,(h*span+(radial-radius)*dr)/(span*span+dr*dr)));
    return Math.min((h-u*span)**2+(radial-radius-u*dr)**2,
      h*h+Math.max(0,radial-radius)**2,(span-h)**2+Math.max(0,radial-tipRadius)**2);
  }
  let lo=actor.pos.y+FIGHTER_RADIUS-center.y, hi=lo+FIGHTER_HEIGHT-2*FIGHTER_RADIUS;
  if(Math.hypot(x,z)>Math.max(radius,tipRadius)+Math.max(back,front)+FIGHTER_RADIUS) return false;
  for(let i=0;i<16;i++) {
    const third=(hi-lo)/3;
    if(distanceSq(lo+third)<=distanceSq(hi-third)) hi-=third;
    else lo+=third;
  }
  return distanceSq((hi+lo)/2)<=FIGHTER_RADIUS**2;
}

const broad=new Box3(), ray=new Ray(), point=new Vector3(), edge=new Vector3();
const axes=["x","y","z"];
function coverEntry(box,p,d,r,limit) {
  broad.copy(box).expandByScalar(r);
  let t=0;
  if(!broad.containsPoint(p)) {
    if(!ray.set(p,d).intersectBox(broad,point)) return Infinity;
    t=p.distanceTo(point);
    if(t>limit) return Infinity;
  }
  point.copy(p).addScaledVector(d,t);
  if(box.distanceToPoint(point)<=r+1e-8) return t;
  // At a corner the expanded box is conservative. Test the twelve rounded
  // edges (including vertices) so diagonal near misses can pass the cover.
  let first=Infinity;
  for(let i=0;i<3;i++) {
    const axis=axes[i],u=axes[(i+1)%3],v=axes[(i+2)%3];
    // A ray can leave the rounded corner through a flat face, too.
    if(d[axis]) {
      const face=d[axis]>0 ? box.min[axis]-r : box.max[axis]+r;
      const at=(face-p[axis])/d[axis], x=p[u]+d[u]*at, y=p[v]+d[v]*at;
      if(at>=0 && x>=box.min[u] && x<=box.max[u] && y>=box.min[v] && y<=box.max[v]) first=Math.min(first,at);
    }
    for(let j=0;j<2;j++) for(let k=0;k<2;k++) {
      const side=j?box.max:box.min,end=k?box.max:box.min;
      edge[axis]=box.min[axis];edge[u]=side[u];edge[v]=end[v];
      first=Math.min(first,capsuleEntry(p,d,edge,axis,box.max[axis]-box.min[axis],r));
    }
  }
  return first;
}
const probe={}, witness=new Vector3();
export function projectileClearance(terrain,p,d,limit,s,contact) {
  if(contact) contact.box=null;
  const r=radiusOf(s),span=spanOf(s),start=fromRear(p,d,s);
  let clear=terrain.groundClearance?.(p,d,limit,r) ?? limit;
  // Some custom terrains supply just a ray clip. Built-in arenas expose the
  // actual solids, so the edge and face tests below take precedence there.
  const customClip=terrain.clip && terrain.clip!==ArenaTerrain.prototype.clip;
  if(s.slices && customClip) clear=slicedClip(terrain,p,d,s,clear);
  else if(customClip){
    const reach=limit+(s.front??0)+r;
    const rayHit=terrain.clip(p,d,reach,probe);
    if(rayHit<reach) {
      const distance=Math.max(0,rayHit-((s.front??0)+r));
      if(distance<=clear){clear=distance;if(contact) contact.box=probe.box;}
    }
  }
  for(const box of terrain.solids ?? []) {
    if(s.slices){
      const pad=s.radius,lo=-(s.back+pad),hi=s.front+pad+clear;
      // Reject distant solids before resolving the individual blade strips.
      let apart=false;
      for(const axis of axes){
        const a=p[axis]+d[axis]*lo,b=p[axis]+d[axis]*hi;
        if(Math.max(a,b)+pad<box.min[axis] || Math.min(a,b)-pad>box.max[axis]) {apart=true;break;}
      }
      if(apart) continue;
    }
    const distance=s.slices ? slicedCover(p,d,s,box,clear) : centerEntry(coverEntry(box,start,d,r,clear+span),s);
    if(distance<clear || (contact && !contact.box && distance===clear)) {
      clear=distance;
      if(contact) contact.box=box;
    }
  }
  const floor=terrain.floorBase ?? 0;
  const bottom=Math.min(start.y,p.y+d.y*(s.front??0))-r;
  const ground=s.slices ? slicedFloor(p,d,s,floor) : bottom<floor-1e-8 ? 0 : d.y<0 ? Math.max(0,(floor-bottom)/d.y) : Infinity;
  if(ground<clear) {clear=ground;if(contact) contact.box=null;}
  return clear;
}

export function impactSurface(terrain,center,dir,s,victim,wall,out=new Vector3()) {
  const r=radiusOf(s),span=spanOf(s),start=fromRear(center,dir,s);
  if(victim){
    if(s.slices){slicedBody(center,dir,s,victim,.0001,witness);return out.copy(witness);}
    foot.copy(victim.pos);foot.y+=FIGHTER_RADIUS;
    const t=capsuleEntry(start,dir,foot,"y",FIGHTER_HEIGHT-2*FIGHTER_RADIUS,r+FIGHTER_RADIUS+1e-8);
    nose.copy(start).addScaledVector(dir,Math.min(t,span));
    point.copy(victim.pos);
    point.y+=Math.max(FIGHTER_RADIUS,Math.min(FIGHTER_HEIGHT-FIGHTER_RADIUS,nose.y-point.y));
    return out.copy(point).addScaledVector(nose.sub(point).normalize(),FIGHTER_RADIUS);
  }
  for(const box of terrain.solids ?? []) {
    if(wall && box!==wall) continue;
    if(s.slices){
      if(slicedCover(center,dir,s,box,.0001,witness)<Infinity) return out.copy(witness);
    }else{
      const t=coverEntry(box,start,dir,r+1e-8,span+.0001);
      if(t<=span+.0001) return box.clampPoint(nose.copy(start).addScaledVector(dir,Math.min(t,span)),out);
    }
  }
  const floor=terrain.floorBase ?? 0;
  if(s.slices && terrain.clip && terrain.clip!==ArenaTerrain.prototype.clip && slicedClip(terrain,center,dir,s,.0001,witness)<.0001) return out.copy(witness);
  if(s.slices && slicedFloor(center,dir,s,floor,witness)<.0001) return out.copy(witness);
  nose.copy(start).addScaledVector(dir,dir.y<=0 ? span : 0);
  const surface=terrain.groundHeight?.(nose.x,nose.z) ?? floor;
  if(nose.y-r<=surface+.002) return out.copy(nose).setY(surface);
  return out.copy(center).addScaledVector(dir,(s.front??0)+r);
}

// First contact against a finite, one-sided shield disk. Advancing along the
// separating normal accounts for oblique rim hits as well as head-on shots.
const diskDelta=new Vector3(), radial=new Vector3();
export function wardEntry(p,d,s,center,n,diskRadius,limit,touch) {
  if(d.dot(n)>=-.001) return Infinity;
  if(s.slices) return slicedWard(p,d,s,center,n,diskRadius,limit,touch);
  const start=fromRear(p,d,s),r=s.radius,span=spanOf(s);
  if(diskDelta.subVectors(start,center).dot(n)<-r) return Infinity;
  let t=0;
  for(let i=0;i<40 && t<=limit+span+1e-8;i++) {
    nose.copy(start).addScaledVector(d,t);
    diskDelta.subVectors(nose,center);
    radial.copy(diskDelta).addScaledVector(n,-diskDelta.dot(n)).clampLength(0,diskRadius);
    touch.copy(center).add(radial);
    diskDelta.subVectors(nose,touch);
    const distance=diskDelta.length();
    if(distance<=r+1e-8) return Math.max(0,t-span);
    const closing=-diskDelta.dot(d);
    if(closing<=0) break;
    t+=(distance-r)*distance/closing;
  }
  return Infinity;
}
