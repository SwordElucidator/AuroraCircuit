// The dark body and hot rim use ordinary alpha so the cores read on bright stages.
import {BufferGeometry,Color,DoubleSide,FrontSide,Float32BufferAttribute,Group,Mesh,MeshBasicMaterial,
  PlaneGeometry,SphereGeometry,ShaderMaterial,Vector2,Vector3,Vector4} from "three";

import {sampleShotPath} from "./shot-particles.js";

const front=new Vector3(0,0,1), hand=new Vector3(), other=new Vector3();
const clamp=x=>Math.max(0,Math.min(1,x));
const quad=new PlaneGeometry(2,2);quad.userData.reusable=true;
const pointCore=new SphereGeometry(1,24,16);pointCore.userData.reusable=true;
// The sphere and its spent path share one draw. Only the sphere is a solid.
const tailLength=5;
const baseCount=pointCore.attributes.position.count;
const positions=[...pointCore.attributes.position.array], normals=[...pointCore.attributes.normal.array];
const ribbon=Array(baseCount*2).fill(0),indices=[...pointCore.index.array];
pointCore.userData.contactVertexCount=indices.length;
for(let i=0;i<=tailLength;i++){
  for(const side of [-1,1]){positions.push(0,0,0);normals.push(0,0,1);ribbon.push(i+1,side);}
  if(i){const j=baseCount+(i-1)*2;indices.push(j,j+1,j+2,j+2,j+1,j+3);}
}
pointCore.setAttribute("position",new Float32BufferAttribute(positions,3));
pointCore.setAttribute("normal",new Float32BufferAttribute(normals,3));
pointCore.setAttribute("trailEdge",new Float32BufferAttribute(ribbon,2));
pointCore.deleteAttribute("uv");pointCore.setIndex(indices);
const pointVertex=`
 attribute vec2 trailEdge;
 uniform vec3 trailPath[6],bearing;
 uniform vec2 viewport;
 uniform float bodyRadius;
 varying vec2 p; varying float edgeMark;
 void main(){
   edgeMark=0.;
   if(trailEdge.x>0.){
     int i=int(trailEdge.x-1.);
     vec3 tangent=trailPath[int(max(0.,trailEdge.x-2.))]-trailPath[int(min(5.,trailEdge.x))];
     tangent=length(tangent)>.0001?normalize(tangent):bearing;
     vec4 q=projectionMatrix*viewMatrix*vec4(trailPath[i]-bodyRadius*tangent,1.);
     vec4 h=projectionMatrix*viewMatrix*vec4(trailPath[i]+tangent*(.1-bodyRadius),1.);
     vec2 screen=(h.xy/max(.001,h.w)-q.xy/max(.001,q.w))*viewport;
     vec2 across=vec2(-screen.y,screen.x)/max(.0001,length(screen));
     q.xy+=across*(3.5-.61*float(i))*trailEdge.y*2./viewport*q.w;
     gl_Position=q;p=vec2(trailEdge.y,0.);edgeMark=1.;return;
   }
   p=normalize(normalMatrix*normal).xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`;
function lens(color, mode=0) {
  const mat=new ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,side:DoubleSide,
    uniforms:{ink:{value:new Color(color)},tick:{value:0},strength:{value:1},mode:{value:mode}},
    defines:mode===1?{POINT_WAKE:1}:{},
    vertexShader:mode===1 ? pointVertex : `varying vec2 p; void main(){p=position.xy;
      vec4 o=modelViewMatrix*vec4(0.,0.,0.,1.);
      o.xy+=p*vec2(length(modelViewMatrix[0].xyz),length(modelViewMatrix[1].xyz));
      gl_Position=projectionMatrix*o;}`,
    fragmentShader:`varying vec2 p;
      #ifdef POINT_WAKE
        varying float edgeMark;
      #endif
      uniform vec3 ink;uniform float tick,strength,mode;
      void main(){
        #ifdef POINT_WAKE
          if(edgeMark>.5){
            vec3 c=mix(vec3(.85,.98,1.),vec3(.09,.55,1.),smoothstep(.20,.49,abs(p.x)));
            gl_FragColor=vec4(mix(c,vec3(.008,.016,.085),smoothstep(.46,.72,abs(p.x))),1.);
            #include <colorspace_fragment>
            return;
          }
        #endif
        float r=length(p),a=atan(p.y,p.x+.00001),t=tick*.075;
        if(mode==1.) {if(r>1.) discard; r*=.31;}
        float ripple=.52+.24*r+.07*sin(a*3.+t);
        float lens=1.-smoothstep(.28,.305,r);
        float rim=exp(-abs(r-.30)*85.);
        float coil=pow(.5+.5*cos(3.*a+8.5*log(max(.18,r))+t*2.),8.)*
          smoothstep(.27,.36,r)*(1.-smoothstep(.64,.92,r));
        float orbit=exp(-abs(r-ripple)*80.)*smoothstep(-.55,.76,sin(3.*a-t));
        float star=pow(max(0.,1.-min(abs(p.x+.26*p.y)*15.,abs(p.y-.26*p.x)*23.)),3.)*
          exp(-r*7.);
        float glow=exp(-abs(r-.31)*12.)*.45;
        float glint=exp(-length((p-vec2(-.15,.19))*vec2(1.,2.4))*26.);
        float dust=pow(max(0.,cos(a*19.+r*13.-t)),21.)*exp(-abs(r-.60-.10*sin(a*4.+t))*52.);
        float alpha=max(lens*.94,max(rim,max(glow,max(dust,max(coil*.86,orbit*.85)))));
        vec3 c=mix(ink*.08,ink,clamp(glow+coil+orbit,0.,1.));
        c=mix(c,vec3(1.,.98,1.),clamp(rim*.94+star+glint+dust*.9,0.,1.));
        if(mode==1.){
          // Paint a silver centre and an indigo limb on the sphere itself.
          c=mix(c,vec3(.69,.91,1.),.74*(1.-smoothstep(.11,.21,r)));
          c=mix(c,vec3(.055,.10,.27),.86*smoothstep(.275,.307,r));
        }
        if(mode>1.5){float band=abs(r-.75-.018*sin(a*7.+t));
          float marks=smoothstep(.85,.98,cos(24.*a+t))*smoothstep(.67,.76,r)*(1.-smoothstep(.79,.83,r));
          alpha=exp(-band*65.)*.67+marks*.8;c=mix(ink,vec3(.94,1.,1.),marks);}
        if(alpha*strength<.014)discard; gl_FragColor=vec4(c,alpha*strength);
        #include <colorspace_fragment>
      }`});
  if(mode===1){mat.side=FrontSide;mat.transparent=false;mat.depthWrite=true;}
  const mesh=new Mesh(mode===1 ? pointCore : quad,mat);mesh.frustumCulled=false;mesh.renderOrder=5;
  if(mode===1){
    Object.assign(mat.uniforms,{trailPath:{value:Array.from({length:tailLength+1},()=>new Vector3())},
      bearing:{value:new Vector3(0,0,1)},bodyRadius:{value:1},viewport:{value:new Vector2()}});
    mesh.userData.lastSample=-1;
    const vp=new Vector4();mesh.onBeforeRender=renderer=>{
      renderer.getCurrentViewport(vp);mat.uniforms.viewport.value.set(vp.z,vp.w);
    };
  }
  return mesh;
}
function ribbons(paths) {
  const xyz=[];
  for(const line of paths) for(let i=1;i<line.length;i++){
    const [x,y,z,w]=line[i-1],[u,v,s,h]=line[i];
    const dx=u-x,dy=v-y,d=Math.hypot(dx,dy)||1,nx=-dy/d,ny=dx/d;
    xyz.push(x+nx*w,y+ny*w,z,x-nx*w,y-ny*w,z,u+nx*h,v+ny*h,s,
      u+nx*h,v+ny*h,s,x-nx*w,y-ny*w,z,u-nx*h,v-ny*h,s);
  }
  const g=new BufferGeometry();g.setAttribute("position",new Float32BufferAttribute(xyz,3));g.userData.reusable=true;return g;
}
const rings=ribbons(Array.from({length:12},(_,j)=>Array.from({length:24},(_,i)=>{
  const f=i/23, lane=j%3,r=1-lane*.15,ang=(Math.floor(j/3)+f*.88+lane*.29)*Math.PI/2;
  return [r*Math.cos(ang),r*Math.sin(ang),-lane*.19-.14*Math.sin(f*Math.PI),(.006+.018*(lane===0))*Math.sin(f*Math.PI)**.6];
})));
function crackGeometry(width) {
  return ribbons(Array.from({length:11},(_,j)=>Array.from({length:8},(_,i)=>{
    const f=i/7,ang=j*2.4+.19*Math.sin(j+i*2.8),r=.12+f*(.65+.38*Math.sin(j)**2);
    return [r*Math.cos(ang),r*Math.sin(ang),.31*r*Math.cos(j*3.7),width*(1-f*.94)*(i%3===0?1.15:1)];
  })));
}
const outline=crackGeometry(.062),crack=crackGeometry(.031);
function lineMesh(g,color) {
  return new Mesh(g,new MeshBasicMaterial({color,transparent:true,depthWrite:false,side:DoubleSide,toneMapped:false}));
}
function inwardFlow(){
  const mat=new ShaderMaterial({transparent:true,depthWrite:false,side:DoubleSide,toneMapped:false,
    uniforms:{tick:{value:0},fade:{value:1}},
    vertexShader:`varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;uniform float tick,fade;
      void main(){float r=length(p),a=atan(p.y,p.x+.0001),t=tick*.031;
        float winding=a*4.+7.*r+t;
        float ribbon=pow(max(0.,cos(winding)),18.)*smoothstep(.09,.35,r);
        float sweep=pow(.5+.5*cos(r*19.+tick*.22),4.);
        float marks=pow(max(0.,cos(a*28.+r*3.-t)),22.)*exp(-abs(r-.91)*92.);
        float alpha=(ribbon*(.12+.60*sweep)+marks*.68)*(1.-smoothstep(.84,1.,r))*fade;
        if(alpha<.012)discard;
        gl_FragColor=vec4(mix(vec3(.025,.20,.68),vec3(.68,.96,1.),sweep*.88+marks*.12),alpha);
        #include <colorspace_fragment>
      }`});
  const mesh=new Mesh(quad,mat);mesh.rotation.x=-Math.PI/2;return mesh;
}
export function meridianPayload(s) {
  if(s.type==="repulseFront") {
    const obj=new Group();obj.add(lineMesh(rings,0xff2f50),lineMesh(rings,0xffceb9),lens(0xff375c));
    obj.children[1].scale.setScalar(.84);obj.children[1].position.z=.07;return obj;
  }
  if(s.type==="gravityWell"){
    const obj=new Group();obj.add(lens(0x258aff),inwardFlow());return obj;
  }
  return lens(0x91dfff,1);
}
export function placeMeridianPayload(obj,s) {
  obj.position.copy(s.pos);
  if(s.type==="repulseFront"){
    obj.quaternion.setFromUnitVectors(front,s.dir);obj.rotateZ(s.age*.085);
    obj.scale.setScalar(s.radius);obj.children[2].scale.setScalar(.42/(1+s.age*.13));
    obj.children[2].material.uniforms.tick.value=s.age;
  }else if(s.type==="gravityWell"){
    const [nucleus,flow]=obj.children, phase=s.age-s.m.field_windup;
    const fade=clamp((s.m.field_ticks-phase)/9);
    nucleus.scale.setScalar(.60+s.radius*.30);
    nucleus.material.uniforms.tick.value=s.age;nucleus.material.uniforms.strength.value=fade;
    flow.position.y=s.floorY-s.pos.y+.045;flow.scale.setScalar(Math.max(.02,s.radius));
    flow.material.uniforms.tick.value=s.age;flow.material.uniforms.fade.value=fade;
  }else{
    const u=obj.material.uniforms;
    sampleShotPath(u.trailPath.value,s,obj.userData.lastSample);obj.userData.lastSample=s.age;
    u.bodyRadius.value=s.radius;u.bearing.value.copy(s.dir);
    obj.scale.setScalar(s.radius);u.tick.value=s.age;
  }
}
export function spatialCast(cur,a) {
  const fx=cur.skillFx;
  if(!fx.spatialHands){
    const group=new Group();group.add(lens(0x3399ff),lens(0xff3254),lens(0xb45dff),lens(0xa7dcff,2));
    fx.root.add(group);fx.spatialHands=group;
  }
  const group=fx.spatialHands,[blue,red,mixed,ward]=group.children,m=a.move;
  group.visible=true;
  for(const obj of group.children){obj.visible=false;obj.material.uniforms.tick.value=a.time;}
  if(!m && !a.stun && !a.intervalCooldown){
    ward.visible=true;ward.position.set(0,1.06,0);ward.scale.setScalar(1.22);
    ward.material.uniforms.strength.value=.12+.10*(.5+.5*Math.sin(a.time*.042));
  }
  if(a.stun)return;
  const kind=m?.variant, fusion=kind==="meridianNull", windup=m?clamp(a.frame/m.startup_ticks):0;
  const cast=m && a.frame<m.startup_ticks+5;
  for(const [i,obj] of [blue,red].entries()){
    if(!(cast && (fusion || kind==="meridianSync" || kind===(i?"meridianRecoil":"meridianWell") || (!i && kind==="meridianPoint"))) && !a.syncTicks)continue;
    const side=fusion || kind==="meridianSync" ? i : 0;
    cur.rig.limbs[(a.syncTicks && !cast?i:side)*4+1].tip.getWorldPosition(hand);
    obj.position.copy(cur.root.worldToLocal(hand));
    obj.visible=true;obj.scale.setScalar(cast ? (.15+.30*windup)*(fusion && m.ultimateName?1.25:1) : .21);
    obj.material.uniforms.strength.value=cast && fusion ? 1-clamp((windup-.65)/.36)*.66 : .9;
    if(!fusion && cast && kind!=="meridianSync" && kind!==(i?"meridianRecoil":"meridianWell") && (i || kind!=="meridianPoint"))obj.visible=false;
  }
  if(fusion && cast && windup>.47){
    const u=clamp((windup-.47)/.53);
    other.addVectors(blue.position,red.position).multiplyScalar(.5);other.z+=u*.28;
    blue.position.lerp(other,u*.88);red.position.lerp(other,u*.88);
    mixed.visible=true;mixed.position.copy(other);mixed.scale.setScalar(u*(m.ultimateName ? .91 : .62));
  }
}
export function spatialBurst(e) {
  const defend=e.type==="intervalGuard";
  if(!defend && !(e.type==="hit" && e.syncHit))return null;
  const mesh=new Group();
  mesh.position.copy(e.impactPos??e.pos);
  if(defend || !e.impactPos)mesh.position.y+=1.05;
  if(defend)mesh.add(lens(0xa8dfff,2),lens(0x80b9ff,2));
  else{
    const bright=lineMesh(outline,0xff2b64),dark=lineMesh(crack,0x100917);
    bright.renderOrder=6;dark.renderOrder=7;
    mesh.add(bright,dark);dark.position.z=.018;
    const bearing=e.direction??front;
    mesh.rotation.y=Math.atan2(bearing.x,bearing.z)+.68;
    // Crossed planes keep the ink silhouette legible from either player's view.
    for(const o of [bright,dark]){const side=new Mesh(o.geometry,o.material);side.renderOrder=o.renderOrder;side.rotation.y=Math.PI/2;mesh.add(side);}
  }
  return {spatial:true,mesh,frame:e.frame,defend};
}
export function sampleSpatialBurst(f,frame) {
  const age=frame-f.frame,t=clamp(age/(f.defend?17:14));
  f.mesh.scale.setScalar((f.defend?1.4:1.85)*(.38+.80*(1-(1-t)**3)));
  for(const [i,c] of f.mesh.children.entries()){
    if(f.defend){c.scale.setScalar(i ? .79+t*.07 : 1+t*.17);c.material.uniforms.strength.value=(1-t*t)*(i ? .63 : 1);c.material.uniforms.tick.value=age;}
    else c.material.opacity=1-t*t;
  }
  return t<1;
}
