import {portraitAct} from "./portrait-cast.js";
import { BufferGeometry, DynamicDrawUsage, Float32BufferAttribute, MathUtils } from "three";

import {headFrame} from "./head-region.js";
import { faceLandmarks as faces, lidContours } from "./face-landmarks.js";

const falloff = (distance, start, end) => 1 - MathUtils.smoothstep(distance,start,end);
const name = "hitBlink";
const prepared = new WeakMap();

function makeHumanDeltas(positions, [left,right,mouth,width,height,lipWidth],id,painted) {
  const calibrated=lidContours[id],frame=calibrated&&headFrame(id);
  const delta = new Float32Array(positions.count*3);
  const blink=new Float32Array(delta.length), fierce=new Float32Array(delta.length), smile=new Float32Array(delta.length);
  const tilt = Math.atan2(right[1]-left[1],right[0]-left[0]);
  const cos = Math.cos(tilt), sin = Math.sin(tilt);
  let changed = false;
  const eyes=[left,right];
  for (let i=0; i<positions.count; i++) {
    const x=positions.getX(i), y=positions.getY(i), z=positions.getZ(i);
    if (y<mouth[1]-.055 || y>Math.max(left[1],right[1])+.075) continue;
    let up=0, brow=0, squint=0;
    for (const eye of eyes) {
      const side=eye===left ? -1 : 1;
      const dx=x-eye[0], dy=y-eye[1];
      const u=(dx*cos+dy*sin)/width, v=(-dx*sin+dy*cos)/height;
      const depth=z-eye[2];
      const mask=falloff(Math.abs(u),.85,1.33)*
        falloff(Math.abs(depth),.023,.047)*falloff(depth,.014,.033);
      const arch=Math.sqrt(Math.max(0,1-u*u));
      const corner=.14*u*side;
      const upper=corner+.84*arch, lower=corner-1.07*arch;
      const seam=corner-.45*arch;
      // Slide the original upper and lower lash strokes intact. Only the
      // opening between them collapses; the displacement fades toward the brow.
      const lid=MathUtils.clamp(v,lower,upper);
      const skin=falloff(Math.abs(v-lid),.38,1.45);
      up+=(seam-lid)*height*mask*skin;
      const inner=1-MathUtils.smoothstep(side*u,-.80,.78);
      brow-=height*.40*inner*mask*falloff(Math.abs(v-1.16),.31,1.38);
      squint+=height*.30*arch*mask*falloff(Math.abs(v-lower),.20,1.26);

    }
    const dx=x-mouth[0], dy=y-mouth[1];
    const u=(dx*cos+dy*sin)/lipWidth, v=(-dx*sin+dy*cos)/lipWidth;
    const lips=falloff(Math.abs(u),.92,1.43)*falloff(Math.abs(v),.28,.86)*
      falloff(Math.abs(z-mouth[2]),.021,.04);
    // Pull along the character's own lip line, including on tilted heads.
    const across=lipWidth*.12*u*MathUtils.smoothstep(Math.abs(u),.23,.75)*lips;
    const corner=MathUtils.smoothstep(Math.abs(u),.26,.93)*lips;
    const lift=.23*lipWidth*corner;
    const opening=.16*lipWidth*Math.tanh(5*v)*(1-MathUtils.smoothstep(Math.abs(u),.55,1.04))*lips;
    const i3=i*3;
    blink[i3]=-up*sin;blink[i3+1]=up*cos;
    fierce[i3]=-(brow+opening)*sin;fierce[i3+1]=(brow+opening)*cos;
    smile[i3]=.55*across*cos-(squint+lift)*sin;
    smile[i3+1]=.55*across*sin+(squint+lift)*cos;
    if(frame){
      const {center,front,across:axis,up:vertical}=frame;
      const px=x-center.x,py=y-center.y,pz=z-center.z;
      const cx=384+146*(px*axis.x+py*axis.y+pz*axis.z)/frame.width;
      const cy=380-148*(px*vertical.x+py*vertical.y+pz*vertical.z)/frame.height;
      const depth=px*front.x+py*front.y+pz*front.z;
      let closure=0;
      for(const [ex,ey,rx,ry,slope] of calibrated){
        const u=(cx-ex)/rx,v=(cy-ey-slope*(cx-ex))/ry;
        const curve=Math.sqrt(Math.max(0,1-u*u));
        const lid=MathUtils.clamp(v,-curve,curve);
        const mask=falloff(Math.abs(u),.93,1.2)*falloff(Math.abs(depth),.027,.052);
        closure+=(lid-.24*curve)*ry*frame.height/148*mask*falloff(Math.abs(v-lid),.4,1.65);
      }
      for(let c=0;c<3;c++)blink[i3+c]=closure*vertical.getComponent(c);
    }
    // The dedicated painted eyelid covers the iris on a seamless scan.
    // Keep some volume underneath it throughout the closure.
    if(painted)for(let k=0;k<3;k++)blink[i3+k]*=.27;
    if (across || up || blink[i3+1]) {
      delta[i*3]=blink[i3];
      delta[i*3+1]=blink[i3+1];
      delta[i*3+2]=blink[i3+2];
      changed=true;
    }
  }
  return changed ? {hitBlink:delta,blink,fierce,smile} : null;
}

// Iron Angel's exposed circular optic contracts inside the fixed metal bezel.
function opticDeltas(positions) {
  const delta=new Float32Array(positions.count*3);
  let changed=false;
  for (let i=0; i<positions.count; i++) {
    const x=positions.getX(i), y=positions.getY(i)-1.785, z=positions.getZ(i)-.1198;
    const amount=falloff(Math.hypot(x,y),.016,.029)*falloff(Math.abs(z),.016,.035);
    if (!amount) continue;
    delta[i*3+1]=-y*.78*amount;
    changed=true;
  }
  return changed ? delta : null;
}

// On GL1 Three reserves eight shader inputs even for one blink target.
// Keep the original pose weights and LOD indices, and update only affected
// positions on adapters with too few slots. Mirror picks own the writable stream.
const compactFaces=new WeakMap(), compactShapes=new WeakMap(), compactOwners=new WeakMap();
function bindCompactFace(mesh) {
  const source=mesh.geometry, base=source.attributes.position;
  let shape=compactShapes.get(source);
  if(!shape){
    const targets=source.morphAttributes.position;
    const vertices=[],neutral=[],deltas=[];
    const offsets=new Float32Array(3*targets.length);
    for(let i=0;i<base.count;i++){
      const x=base.getX(i),y=base.getY(i),z=base.getZ(i);
      let changed=false;
      for(let j=0;j<targets.length;j++){
        const target=targets[j],k=3*j;
        offsets[k]=target.getX(i)-(source.morphTargetsRelative?0:x);
        offsets[k+1]=target.getY(i)-(source.morphTargetsRelative?0:y);
        offsets[k+2]=target.getZ(i)-(source.morphTargetsRelative?0:z);
        changed ||= offsets[k]!==0 || offsets[k+1]!==0 || offsets[k+2]!==0;
      }
      if(changed){vertices.push(i);neutral.push(x,y,z);deltas.push(...offsets);}
    }
    shape={vertices:Uint32Array.from(vertices),neutral:Float32Array.from(neutral),deltas:Float32Array.from(deltas)};
    compactShapes.set(source,shape);
  }
  const g=new BufferGeometry();
  g.name=source.name;g.index=source.index;g.attributes={...source.attributes};
  g.groups=source.groups;g.userData={...source.userData,cachedAsset:false};
  // Each seat has its own positions but shares the original skin and index
  // streams. Let Three see all attributes when the last sibling retires,
  // including when only a compact geometry was ever registered with GL.
  let owners=compactOwners.get(source);
  if (!owners) {
    owners={live:new Set(),retired:[]};
    compactOwners.set(source,owners);
  }
  owners.live.add(g);
  g.dispose=()=>{
    if (!owners.live.delete(g)) return;
    owners.retired.push(g);
    if (owners.live.size) return;
    for (const retired of owners.retired) BufferGeometry.prototype.dispose.call(retired);
    owners.retired.length=0;
    compactOwners.delete(source);
  };
  g.drawRange={...source.drawRange};
  g.boundingBox=source.boundingBox;g.boundingSphere=source.boundingSphere;
  const pos=new Float32BufferAttribute(new Float32Array(base.count*3),3).setUsage(DynamicDrawUsage);
  for(let i=0;i<base.count;i++)pos.setXYZ(i,base.getX(i),base.getY(i),base.getZ(i));
  g.setAttribute("position",pos);mesh.geometry=g;
  compactFaces.set(mesh,{...shape,pos,previous:mesh.morphTargetInfluences.map(()=>0)});
}

function applyCompactFace(face,weights) {
  const {vertices,neutral,deltas,pos,previous}=face;
  if(weights.every((w,i)=>w===previous[i]))return;
  for(let i=0;i<vertices.length;i++){
    const dest=vertices[i]*3, src=i*3;
    for(let c=0;c<3;c++){
      let v=neutral[src+c];
      for(let j=0;j<weights.length;j++)v+=weights[j]*deltas[src*weights.length+3*j+c];
      pos.array[dest+c]=v;
    }
  }
  for(let j=0;j<weights.length;j++)previous[j]=weights[j];
  pos.clearUpdateRanges();
  if(vertices.length)pos.addUpdateRange(vertices[0]*3,(vertices.at(-1)-vertices[0]+1)*3);
  pos.needsUpdate=true;
}

// Geometry (including the target) is shared by mirror picks. Three keeps
// morphTargetInfluences on each mesh, so only the victim's face moves.
export function bindHurtFace(mesh,id,compact=false) {
  if(compactFaces.has(mesh))return true;
  const optic=id==="mecha_s_mecha";
  if (!optic && !faces[id]) return false;
  const g=mesh.geometry;
  if (!prepared.has(g)) {
    const positions=g.attributes.position;
    const shapes=optic ? {hitBlink:opticDeltas(positions)} : makeHumanDeltas(positions,faces[id],id,g.hasAttribute("headRegion"));
    if (shapes?.hitBlink) {
      const targets=g.morphAttributes.position ??= [];
      if (!targets.length) g.morphTargetsRelative=true;
      for(const [expression,delta] of Object.entries(shapes)){
      if (!g.morphTargetsRelative) {
        for (let i=0; i<positions.count; i++) {
          delta[i*3]+=positions.getX(i);
          delta[i*3+1]+=positions.getY(i);
          delta[i*3+2]+=positions.getZ(i);
        }
      }
      const target=new Float32BufferAttribute(delta,3);
      target.name=expression;
      targets.push(target);
      }
    }
    prepared.set(g,!!shapes?.hitBlink);
  }
  if (!prepared.get(g)) return false;
  if (mesh.morphTargetDictionary?.[name] === undefined) {
    const weights=mesh.morphTargetInfluences;
    mesh.updateMorphTargets();
    weights?.forEach((value,i)=>{ mesh.morphTargetInfluences[i]=value; });
  }
  if(compact)bindCompactFace(mesh);
  return true;
}

const peaks={armor:.45,light:1,heavy:1,knockdown:1};
const timing={armor:[1,7],light:[2,9],heavy:[5,14],knockdown:[8,20]};
export function painWeight(hit, time) {
  if (!hit) return 0;
  const [hold,end]=timing[hit.kind];
  return hit.peak*falloff(time-hit.at,hold,end);
}

export function faceOnHit(previous,kind,time) {
  return {kind,at:time,peak:Math.max(peaks[kind],painWeight(previous,time))};
}

export function expressionPose(actor, portrait=false) {
  // The eye and lip artwork already carries the pilot's expression. Keep
  // it readable throughout short editorial cuts, even on the blink tick.
  const phase=(actor.time+63*actor.slot)%211;
  const blink=portrait ? 0 : phase<4 ? MathUtils.smoothstep(phase,0,4) : 1-MathUtils.smoothstep(phase,4,10);
  const t=portrait?.age ?? 0;
  if(portrait?.kind!=="burst")return {blink,fierce:0,smile:0};
  const press=MathUtils.smoothstep(t,1,7),release=MathUtils.smoothstep(t,9,14);
  switch(actor.def?.character_id){
    case "rin": return {blink,fierce:press*(.74-.25*release),smile:0};
    case "yura": return {blink,fierce:.36*press*(1-release),smile:.65*MathUtils.smoothstep(t,5,13)};
    case "ak_amiya": return {blink,fierce:.67*press*(1-.42*release),smile:.20*release};
    default: {
      const act=portraitAct[actor.def?.character_id==="mecha_s" && !actor.form ? "mecha_s_human" : actor.def?.character_id];
      return act ? {blink,fierce:press*(act[0]+(act[1]-act[0])*release),smile:act[2]*release} : {blink,fierce:0,smile:0};
    }
  }
}

export function poseHurtFace(meshes, weight, expression={}) {
  for (const mesh of meshes) {
    const weights=mesh.morphTargetInfluences;
    const dict=mesh.morphTargetDictionary;
    weights[dict[name]]=weight;
    if(dict.blink!==undefined){
      const awake=1-weight,blink=(expression.blink??0)*awake;
      weights[dict.blink]=blink;
      weights[dict.smile]=(expression.smile??0)*(awake-blink);
      weights[dict.fierce]=(expression.fierce??0)*(awake-blink-weights[dict.smile]);
    }
    const compact=compactFaces.get(mesh);
    if(compact)applyCompactFace(compact,weights);
  }
}
