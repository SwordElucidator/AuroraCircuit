// Local +Z follows the lance. Shared strips have a dark enamel edge, a bright
// crystal ridge and a second face whose tint travels with the action clock.
import {
  BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group,
  Mesh, OctahedronGeometry, PlaneGeometry, ShaderMaterial, Vector3,
} from "three";
import { iceCrystal } from "./ice-crystal.js";

const tau=2*Math.PI, forward=new Vector3(0,0,1), up=new Vector3(0,1,0), axis=new Vector3(), tip=new Vector3();
const clamp=t=>Math.min(1,Math.max(0,t));
const reusable=g=>{ g.userData.reusable=true; return g; };

const beadFace=reusable(new PlaneGeometry(2,2));
const beadInks=[0x30cfef,0xa983ff,0xff72ac].map(tint=>{
  const material=new ShaderMaterial({
    uniforms:{ink:{value:new Color(tint)}}, transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      varying vec2 disc;
      void main() {
        disc=position.xy;
        vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
        center.xy+=disc*length(modelMatrix[0].xyz);
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader:`
      varying vec2 disc;
      uniform vec3 ink;
      void main() {
        float r=length(disc);
        if(r>1.) discard;
        vec3 color=mix(vec3(1.),ink,smoothstep(.20,.49,r));
        color*=1.-.56*smoothstep(.51,.65,r);
        float alpha=max(1.-smoothstep(.62,.69,r),.34*(1.-smoothstep(.67,1.,r)));
        gl_FragColor=vec4(color,alpha);
        #include <colorspace_fragment>
      }`,
  });
  material.userData.reusable=true;
  return material;
});
export function starBead(index) {
  return new Mesh(beadFace,beadInks[index%beadInks.length]);
}

function bands(count,segments,sample) {
  const vertices=[], uv=[], index=[];
  for (let lane=0;lane<count;lane++) {
    const first=vertices.length/3;
    for (let i=0;i<=segments;i++) {
      const t=i/segments;
      for (const edge of [-1,1]) {
        vertices.push(...sample(lane,t,edge));
        uv.push(t,(edge+1)/2);
      }
      const k=first+2*i;
      if (i) index.push(k-2,k-1,k,k,k-1,k+1);
    }
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(vertices,3));
  g.setAttribute("uv",new Float32BufferAttribute(uv,2));
  g.setIndex(index);
  return reusable(g);
}
const shell=bands(4,40,(lane,t,edge)=>{
  const r=.025+.66*(1-t)**.82;
  const a=tau*(lane/4+.63*t)+edge*(.035+.17*Math.sin(Math.PI*t));
  return [r*Math.cos(a),r*Math.sin(a),-.42+2.75*t];
});
const wake=bands(4,28,(lane,t,edge)=>{
  const a=tau*(lane/4+.23*t);
  const r=.29+.49*Math.sin(Math.PI*t)+edge*.095*(1-t);
  return [r*Math.cos(a),r*Math.sin(a),-.27-3.12*t+.17*Math.sin(a)];
});
const orbit=bands(2,44,(lane,t,edge)=>{
  const a=tau*(lane*.5+.79*t);
  const r=(lane ? .79 : 1)+edge*(.016+.073*Math.sin(Math.PI*t));
  return [r*Math.cos(a),r*Math.sin(a),.19*Math.sin(2*a+lane)];
});
const front=bands(12,8,(lane,t,edge)=>{
  const a=tau*(lane+.04+.91*t)/12;
  const r=1-.07*Math.sin(Math.PI*t)+edge*(.014+.034*Math.sin(Math.PI*t));
  return [r*Math.cos(a),.035+.06*Math.sin(2*a),r*Math.sin(a)];
});
const shard=reusable(new OctahedronGeometry(1));
const disk=reusable(new PlaneGeometry(2,2).rotateX(-Math.PI/2));
const laser=reusable(new CylinderGeometry(.015,.034,1,5,1,true).rotateX(Math.PI/2).translate(0,0,.5));

const crystalVertex=`
  varying vec2 crystalUV;
  void main(){
    crystalUV=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
function aurora(ice=0x51f5df) {
  return new ShaderMaterial({
    side:DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{phase:{value:0},strength:{value:1},tint:{value:new Color(ice)}},
    vertexShader:crystalVertex,
    fragmentShader:`
      varying vec2 crystalUV;
      uniform vec3 tint;
      uniform float phase,strength;
      void main(){
        float u=crystalUV.x, v=crystalUV.y;
        float facet=fract(6.*u+v*.62-phase*.041);
        float edge=smoothstep(.75,.99,v)+.68*(1.-smoothstep(.02,.12,v));
        float glint=pow(max(0.,cos(16.*u-3.*v-phase*.31)),10.);
        vec3 enamel=mix(vec3(.041,.045,.34),tint,.10+.71*step(.39,facet));
        vec3 rgb=mix(enamel,vec3(.85,1.,1.),min(1.,edge+.53*glint));
        gl_FragColor=vec4(rgb,strength*(.68+.24*edge));
        #include <colorspace_fragment>
      }`,
  });
}
function frostFlash() {
  return new ShaderMaterial({
    side:DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{progress:{value:0}},
    vertexShader:crystalVertex,
    fragmentShader:`
      varying vec2 crystalUV;
      uniform float progress;
      void main(){
        vec2 p=2.*crystalUV-1.;
        float r=length(p), a=atan(p.y,p.x+.00001);
        float sector=mod(a+.523599,1.047198)-.523599;
        float hex=r*cos(sector);
        float rim=exp(-92.*abs(hex-.77))+.64*exp(-110.*abs(hex-.68));
        float flare=exp(-4.8*r)*exp(-1.7*progress);
        float ray=exp(-25.*r*abs(sin(3.*a)))*(1.-smoothstep(.38,.86,r));
        float forks=exp(-40.*abs(r-.52+abs(sin(3.*a))*.47));
        float alpha=(.83*rim+flare+.76*ray+.50*forks)*(1.-progress);
        if(alpha<.014) discard;
        vec3 rgb=mix(vec3(.22,.39,1.),vec3(.31,1.,.89),clamp(rim+forks,0.,1.));
        rgb=mix(rgb,vec3(.92,1.,1.),min(1.,ray+flare));
        gl_FragColor=vec4(rgb,min(.92,alpha));
        #include <colorspace_fragment>
      }`,
  });
}
function surface(group,g,material) {
  const mesh=new Mesh(g,material);
  mesh.renderOrder=3;
  group.add(mesh);
  return mesh;
}

export function buildSeleneCast(kind) {
  const group=new Group(), material=aurora();
  group.name=kind;
  if (kind==="auroraLance") {
    surface(group,shell,material);
    surface(group,wake,material);
    const wing=new Group();
    group.add(wing);
    for (let i=0;i<4;i++) {
      const pod=iceCrystal("funnel");
      pod.scale.setScalar(.66);
      wing.add(pod);
    }
    group.userData.wing=wing;
    const point=surface(group,shard,material);
    point.position.z=1.40; point.scale.set(.095,.095,.98);
    const petals=new Group();
    group.add(petals); group.userData.petals=petals;
    for (let i=0;i<8;i++) surface(petals,shard,material);
  } else surface(group,kind==="prismWake" ? wake : orbit,material);
  return group;
}

export function placeSeleneCast(cur,a) {
  const m=a.move;
  const kind=m?.variant==="auroraLance" ? "auroraLance" : m?.prismVolley ? "prismWake" :
    ["crossSpin","astrolabe"].includes(m?.staffBeat) ? m.staffBeat : null;
  if (!kind) return;
  const age=a.frame-m.startup_ticks, fade=1-clamp((age-m.active_ticks)/5);
  if (!fade || (kind==="prismWake" && age<0)) return;
  const fx=cur.skillFx, mesh=fx[kind] ??= buildSeleneCast(kind);
  if (!mesh.parent) fx.root.add(mesh);
  mesh.visible=true;
  const material=mesh.children[0].material;
  material.uniforms.phase.value=a.frame;
  material.uniforms.strength.value=fade;
  if (kind==="prismWake") {
    // Leave the tails in the departure direction even as the body pivots.
    mesh.position.set(0,.98,0);
    axis.copy(a.launchDir).applyAxisAngle(up,-cur.root.rotation.y);
    mesh.quaternion.setFromUnitVectors(forward,axis);
    mesh.scale.set(1,1,.33+clamp((age+1)/4)*.92);
    return;
  }
  const gear=cur.gear[0].group;
  tip.set(0,kind==="auroraLance" ? .82 : 1.03,0).applyQuaternion(gear.quaternion);
  mesh.position.copy(gear.position).add(tip);
  mesh.quaternion.setFromUnitVectors(forward,axis.set(0,1,0).applyQuaternion(gear.quaternion));
  mesh.rotateZ(a.frame*(kind==="crossSpin" ? -.33 : .21));
  const gather=clamp(a.frame/m.startup_ticks);
  mesh.scale.setScalar((.38+.62*gather)*fade);
  if (kind==="auroraLance") {
    const wing=mesh.userData.wing;
    wing.userData.crystalAge=a.frame;
    for (const [i,pod] of wing.children.entries()) {
      const angle=i*tau/4, radius=.62+1.18*(1-gather);
      pod.position.set(radius*Math.cos(angle),radius*Math.sin(angle),-.44-.65*(1-gather));
      pod.rotation.set(.34*Math.sin(angle),-.34*Math.cos(angle),angle);
    }
    for (let i=0;i<8;i++) {
      const petal=mesh.userData.petals.children[i], t=(a.frame*.051+i/8)%1;
      const angle=i*2.40+t*.54, r=.52+.45*t;
      petal.position.set(r*Math.cos(angle),r*Math.sin(angle),-.6-2.65*t);
      petal.scale.set(.05*(1-t),.085*(1-t),.23*(1-t));
    }
  } else {
    mesh.rotateX(kind==="crossSpin" ? .79 : 1.07);
    mesh.scale.multiplyScalar(kind==="crossSpin" ? .93 : 1.12);
  }
}

export function buildPrismSight() {
  const mesh=new Mesh(laser,aurora(0x87eaff));
  mesh.name="PrismTargetLine";
  mesh.renderOrder=3;
  return mesh;
}
export function placePrismSight(mesh,s) {
  mesh.visible=!s.prismFired && s.sightLength>.02;
  mesh.scale.z=s.sightLength || .001;
  mesh.material.uniforms.phase.value=s.age;
  mesh.material.uniforms.strength.value=.44+.52*clamp(s.age/s.m.prism_snap_ticks);
}

// The nova stays at the release point. Impacts stay on their actual victim
// after a cancel, knockdown, or camera transition.
export function seleneBurst(e) {
  const departure=e.type==="moveRelease" && e.move?.prismVolley;
  const impact=e.type==="hit" && e.delivery==="contact" &&
    (e.move?.staffBeat==="meteor" || e.move?.variant==="auroraLance");
  if (!departure && !impact) return;
  const mesh=new Group(), material=aurora(departure ? 0x8cfff9 : 0xb4bfff);
  mesh.name=departure ? "PrismDeparture" : "StaffImpact";
  mesh.position.copy(e.pos);
  mesh.position.y+=departure ? .48 : e.move.staffBeat==="meteor" ? .22 : .92;
  const ring=surface(mesh,front,material);
  const inner=surface(mesh,front,material);
  inner.rotation.y=.27;
  const flash=surface(mesh,disk,frostFlash());
  flash.position.y=.012;
  const shards=new Group();
  mesh.add(shards);
  for (let i=0;i<12;i++) surface(shards,shard,material);
  const effect={mesh,ring,inner,flash,shards,material,at:e.frame,duration:departure ? 18 : 22,
    radius:departure ? 2.15 : 2.72,seleneBurst:true};
  placeSeleneBurst(effect,e.frame);
  return effect;
}
export function placeSeleneBurst(f,frame) {
  const t=clamp((frame-f.at)/f.duration), sweep=1-(1-t)**2;
  f.material.uniforms.phase.value=frame-f.at;
  f.material.uniforms.strength.value=1-t*t;
  const radius=.36+f.radius*sweep;
  f.flash.scale.setScalar(radius*1.13);
  f.flash.material.uniforms.progress.value=t;
  f.ring.scale.setScalar(radius);
  f.inner.scale.setScalar(radius*.75); f.inner.rotation.y=.27-.40*sweep;
  for (let i=0;i<12;i++) {
    const crystal=f.shards.children[i], a=tau*i/12, r=radius*(.65+.10*(i%4));
    crystal.position.set(r*Math.cos(a),.08+(.35+.24*(i%3))*Math.sin(Math.PI*t),r*Math.sin(a));
    crystal.rotation.set(.92*Math.sin(a),0,-.92*Math.cos(a));
    crystal.scale.set(.095*(1-t),(.24+.07*(i%3))*(1-t),.075*(1-t));
  }
  return t<1;
}

export const frostRibbonEngraving=`
  float secondRail=1.-smoothstep(.025,.12,abs(strip.y-.45));
  body=mix(body,vec3(.56,.69,1.),secondRail);
  alpha*=.16+.84*max(secondRail,smoothstep(.62,.83,strip.y));
`;
