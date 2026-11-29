// Spear-bound effects follow the solved weapon. The Mach rings use the fixed
// release bearing and the vault streamer samples the path actually flown.
import { CatmullRomCurve3, ConeGeometry, DoubleSide, Float32BufferAttribute, Group,
  Matrix4, Mesh, PlaneGeometry, Quaternion, RingGeometry, ShaderMaterial,
  SphereGeometry, TorusGeometry, TubeGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const geometry = new Map();
function shared(name, make) {
  if (!geometry.has(name)) {
    const g=make();
    g.userData.reusable=true;
    geometry.set(name,g);
  }
  return geometry.get(name);
}
const vertex = `
  varying vec2 st;
  void main() { st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const palette = `
  uniform float tick, fade;
  varying vec2 st;
  const float tau=6.2831853;
  const vec3 crimson=vec3(.56,.004,.019), gold=vec3(1.,.43,.025), ivory=vec3(1.,.89,.51);
  void paint(float ridge,float edge,float alpha) {
    gl_FragColor=vec4(mix(mix(crimson,gold,ridge),ivory,edge),clamp(alpha*fade,0.,1.));
    #include <colorspace_fragment>
  }`;
const vortex = `
  void main() {
    vec2 coil=vec2(st.x*3.-st.y*2.7+tick*.083,st.y);
    float flank=fract(coil.x);
    float plate=abs(fract(coil.y*13.+floor(coil.x)*.33)-.5);
    float crest=.73-.29*plate;
    float scale=1.-smoothstep(.02,.13,abs(flank-crest));
    float body=smoothstep(.09,.21,flank)*(1.-smoothstep(crest,.90,flank));
    float spine=1.-smoothstep(.018,.065,abs(flank-.27));
    paint(.07+.25*body, max(scale,spine), .05+.68*body+.57*max(scale,spine));
  }`;
const mach = `
  void main() {
    float segment=.5+.5*cos(tau*(st.x*6.+tick*.018));
    float edge=.5+.5*cos(tau*(st.y-.18));
    paint(smoothstep(.34,.74,edge),smoothstep(.85,1.,edge),.68+.30*segment);
  }`;
const rupture = `
  void main() {
    vec2 p=st*2.-1.;
    float r=length(p);
    float angle=atan(p.y,p.x)/tau;
    float jag=sin(r*25.+floor(angle*14.+.5))*.13+sin(r*49.)*.065;
    float seam=abs(fract(angle*14.+jag+.5)-.5);
    float fork=abs(fract(angle*14.+jag+r*2.3+.5)-.5);
    float crack=(1.-smoothstep(.015,.063,seam))+
      (1.-smoothstep(.008,.035,fork))*smoothstep(.38,.59,r);
    float rim=1.-smoothstep(.009,.040,abs(r-.95));
    float fissure=1.-smoothstep(.035,.14,seam);
    paint(min(1.,crack+rim),rim,.95*min(1.,rim+crack+fissure)*(1.-smoothstep(.96,1.,r)));
  }`;
const dome = `
  void main() {
    float band=1.-smoothstep(.018,.075,abs(st.y-.13));
    float ribs=pow(.5+.5*cos(tau*(st.x*14.+st.y*1.8)),13.);
    paint(.45+.5*band,band,.48*band+.26*ribs+.045);
  }`;
function material(frag, vert=vertex, uniforms={}) {
  return new ShaderMaterial({vertexShader:vert,fragmentShader:palette+frag,
    uniforms:{tick:{value:0},fade:{value:1},...uniforms},side:DoubleSide,
    forceSinglePass:true,transparent:true,depthWrite:false,toneMapped:false});
}
function part(group,name,geo,mat) {
  const mesh=new Mesh(geo,mat);
  mesh.name=name; mesh.renderOrder=3;
  group.add(mesh);
  return mesh;
}
const up=new Vector3(0,1,0), axis=new Vector3(), tip=new Vector3();
// A back-ridged serpent climbs the surface of the cone. Build its whiskers,
// horns, muzzle and eyes in the tangent frame of the last turn of the coil.
function dragonBody() {
  const parts=[], identity=new Matrix4();
  function add(geo,pigment,transform=identity) {
    geo.applyMatrix4(transform);
    geo.setAttribute("pigment",new Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(pigment),1));
    parts.push(geo);
  }
  const spine=[];
  for (let i=0;i<=40;i++) {
    const t=i/40, y=-1.22+1.86*t, r=.72*(1.35-y)/2.7+.08, angle=t*Math.PI*2.85;
    spine.push(new Vector3(r*Math.cos(angle),y,r*Math.sin(angle)));
  }
  const path=new CatmullRomCurve3(spine);
  add(new TubeGeometry(path,64,.088,8,false),0);
  for (let i=4;i<40;i+=3) {
    const p=spine[i], normal=new Vector3(p.x,0,p.z).normalize();
    const fin=new ConeGeometry(.063,.19,4).rotateZ(-.48).translate(0,.07,0);
    add(fin,.86,new Matrix4().compose(p,new Quaternion().setFromUnitVectors(up,normal),new Vector3(1,1,1)));
  }
  const nose=path.getTangent(1), end=spine.at(-1);
  const side=new Vector3(end.x,0,end.z).cross(nose).normalize();
  const head=new Matrix4().makeBasis(side,new Vector3().crossVectors(nose,side),nose).setPosition(end);
  const oval=(x,y,z,w,h,d,pigment)=>add(new SphereGeometry(1,12,8).scale(w,h,d).translate(x,y,z),pigment,head);
  oval(0,0,0,.19,.16,.22,.08);
  oval(0,-.055,.22,.14,.075,.20,.45);
  for (const sign of [-1,1]) {
    oval(sign*.144,.070,.10,.052,.039,.064,1);
    add(new ConeGeometry(.052,.27,6).rotateX(-.55).rotateZ(-sign*.36)
      .translate(sign*.12,.21,-.10),.91,head);
    const whisker=new CatmullRomCurve3([[.11,-.045,.28],[.26,-.08,.33],[.34,-.03,.14],[.32,.03,.04]]
      .map(([x,y,z])=>new Vector3(sign*x,y,z)));
    add(new TubeGeometry(whisker,10,.012,5,false),.93,head);
  }
  const body=mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return body;
}
const dragonVertex=`
  attribute float pigment;
  varying float dye, light;
  varying vec2 st;
  void main(){
    st=uv; dye=pigment;
    light=.50+.50*dot(normalize(normalMatrix*normal),normalize(vec3(.3,.75,.55)));
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
const dragonFragment=`
  varying float dye,light;
  void main(){
    float scale=pow(.5+.5*cos(tau*(st.x*29.+st.y*3.)),7.);
    paint(clamp(dye+.20*light+.19*scale,0.,1.),smoothstep(.91,1.,dye)*light,.99);
  }`;
function rings(root,n) {
  const g=shared("mach",()=>new TorusGeometry(1,.045,6,64));
  return Array.from({length:n},(_,i)=>part(root,"MachRing"+i,g,material(mach)));
}
const ribbonVertex=`
  uniform vec3 samples[12];
  varying vec2 st;
  void main(){
    st=uv;
    vec3 p=samples[int(floor(uv.x*11.+.5))];
    p.y+=(uv.y-.5)*(.08+.48*(1.-uv.x));
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`;
const ribbonFragment=`
  void main(){
    float lines=.5+.5*cos(st.y*17.+st.x*4.);
    paint(smoothstep(.52,.92,lines),smoothstep(.87,1.,st.y),(1.-st.x)*(.53+.44*lines));
  }`;
export function buildSpearFx(kind) {
  const mesh=new Group(), fx={mesh,kind};
  mesh.name="LongYan-"+kind;
  if (kind==="vault") {
    fx.samples=Array.from({length:12},()=>new Vector3());
    const ribbon=part(mesh,"VaultArc",shared("streamer",()=>new PlaneGeometry(1,1,11,1)),
      material(ribbonFragment,ribbonVertex,{samples:{value:fx.samples}}));
    ribbon.frustumCulled=false;
  } else {
    if (kind!=="piston")
      fx.cone=part(mesh,"DragonVortex",shared("drill",()=>new ConeGeometry(1,1,56,12,true)),material(vortex));
    if (kind==="drill" || kind==="impale")
      fx.dragon=part(mesh,"CoiledDragon",shared("dragon",dragonBody),material(dragonFragment,dragonVertex));
    fx.rings=rings(mesh,kind==="drill" ? 4 : 3);
  }
  return fx;
}
function spearKind(m) {
  if (m?.variant==="dragonVaultSlam") return "vault";
  if (m?.spearStroke==="impale" || m?.spearStroke==="piston") return m.spearStroke;
  if (m?.move_id==="special_melee" && !m.ultimateName) return "drill";
}
export function placeSpearFx(cur,a,scene,retire) {
  const m=a.move, age=m ? a.frame-m.startup_ticks : -1;
  const kind=m && !a.dead && !a.stun && !a.down && age>=0 && age<m.active_ticks && spearKind(m);
  let fx=cur.spearFx;
  if (fx && (!kind || m!==fx.move || age<fx.age)) {
    retire(fx.mesh); cur.spearFx=fx=null;
  }
  if (!kind) return;
  if (!fx) {
    cur.spearFx=fx=buildSpearFx(kind);
    fx.move=m;
    scene.add(fx.mesh);
  }
  const gear=cur.gear[0].group;
  gear.localToWorld(tip.set(0,1.70,0));
  if (fx.samples) {
    const whole=Math.floor(age);
    if (fx.age===undefined) for (const sample of fx.samples) sample.copy(tip);
    else if (whole!==Math.floor(fx.age))
      for (let i=fx.samples.length-1;i>0;i--) fx.samples[i].copy(fx.samples[i-1]);
    fx.samples[0].copy(tip);
  } else {
    const drill=kind==="drill";
    if (fx.cone) {
      gear.getWorldQuaternion(fx.cone.quaternion);
      fx.cone.position.copy(tip);
      fx.cone.scale.set(drill ? .72 : .40,drill ? 2.7 : 1.65,drill ? .72 : .40);
      fx.cone.material.uniforms.tick.value=age;
      fx.dragon.position.copy(tip);
      fx.dragon.quaternion.copy(fx.cone.quaternion);
      fx.dragon.rotateY(age*.32);
      fx.dragon.scale.setScalar(drill ? 1 : .61);
    }
    if (drill) axis.copy(a.launchDir);
    else axis.copy(up).applyQuaternion(gear.getWorldQuaternion(shaftRotation));
    for (const [i,ring] of fx.rings.entries()) {
      const t=(age/(kind==="piston" ? 4 : 8)+i/fx.rings.length)%1;
      ring.position.copy(tip).addScaledVector(axis,kind==="piston" ? .13+t*1.45 : .4-t*(drill ? 4.5 : 2.5));
      ring.quaternion.setFromUnitVectors(ringAxis,axis);
      ring.scale.setScalar((drill ? .33 : .14)+t*(drill ? 1.02 : .49));
      ring.material.uniforms.tick.value=age;
      ring.material.uniforms.fade.value=1-t*t;
    }
  }
  fx.age=age;
}
const ringAxis=new Vector3(0,0,1);
const shaftRotation=new Quaternion();
export function dragonImpact(e) {
  const slam=e.type==="wave" && e.move?.variant==="dragonVaultSlam";
  const impale=e.type==="hit" && e.delivery==="contact" && e.move?.spearStroke==="impale";
  if (!slam && !impale) return;
  const mesh=new Group();
  mesh.position.copy(e.pos);
  mesh.name=slam ? "GroundRupture" : "ImpaleBurst";
  if (slam) {
    mesh.position.y+=.035;
    part(mesh,"Faults",shared("faults",()=>new PlaneGeometry(2,2)),material(rupture)).rotation.x=-Math.PI/2;
    part(mesh,"Halo",shared("halo",()=>new RingGeometry(.96,1,80)),material(mach)).rotation.x=-Math.PI/2;
    part(mesh,"Dome",shared("dome",()=>new SphereGeometry(1,48,12,0,Math.PI*2,0,Math.PI/2)),material(dome));
  } else {
    mesh.position.y+=1;
    mesh.quaternion.setFromUnitVectors(ringAxis,e.attacker.launchDir);
    rings(mesh,3);
  }
  const fx={mesh,dragon:true,start:e.frame,radius:slam ? e.radius : 1,slam};
  advanceDragonImpact(fx,e.frame);
  return fx;
}
export function advanceDragonImpact(fx,frame) {
  const t=Math.max(0,(frame-fx.start)/(fx.slam ? 26 : 15));
  if (t>=1) return false;
  const reach=fx.radius*(.09+.91*(1-(1-t)**3));
  fx.mesh.scale.set(reach,fx.slam ? reach*.26 : reach,reach);
  for (const [i,mesh] of fx.mesh.children.entries()) {
    mesh.material.uniforms.fade.value=1-t*t;
    mesh.material.uniforms.tick.value=t*26;
    if (!fx.slam) { mesh.position.z=i*.73+t*1.1; mesh.scale.setScalar(.9-i*.24); }
  }
  return true;
}
