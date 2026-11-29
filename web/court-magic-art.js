import * as T from "three";

const disk=new T.PlaneGeometry(2,2), shell=new T.SphereGeometry(1,40,24);
disk.userData.reusable=shell.userData.reusable=true;
const motes=new T.BufferGeometry();
const dust=new Float32Array(96*3);
for(let i=0;i<96;i++) dust.set([i/96,(i*.6180339)%1,(i*.4142135)%1],i*3);
motes.setAttribute("position",new T.BufferAttribute(dust,3)); motes.userData.reusable=true;
function starDust() {
  const points=new T.Points(motes,new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,uniforms:{age:{value:0}},
    vertexShader:`uniform float age;varying float light;void main(){
      float t=fract(position.x-age*.009);float a=6.28318*position.y+6.*(1.-t);
      float r=.90+3.9*t;vec3 p=vec3(cos(a)*r,(position.z-.4)*1.55*t+.22*r*cos(a+.8),sin(a)*r);
      vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp(28./max(.1,-mv.z),1.,5.);light=.8*sin(3.14159*t);}`,
    fragmentShader:`varying float light;void main(){float r=length(gl_PointCoord*2.-1.);gl_FragColor=vec4(1.,.83,.61,light*(1.-smoothstep(.45,1.,r)));}`
  }));
  points.frustumCulled=false;return points;
}
const front=new T.Vector3(0,0,1);
const faceVertex=`
varying vec2 p;
void main(){p=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
const etching=`
varying vec2 p;
uniform float age;
uniform float flash;
float line(float x,float thickness){
  float aa=max(fwidth(x),.001);
  return 1.-smoothstep(thickness,thickness+aa,abs(x));
}
float polygon(vec2 pt,float n){
  float a=atan(pt.y,pt.x), b=6.283185/n;
  return length(pt)*cos(mod(a+.5*b,b)-.5*b);
}
`;
function etched(fragment,order) {
  const mat=new T.ShaderMaterial({extensions:{derivatives:true},uniforms:{age:{value:0},flash:{value:0}},
    vertexShader:faceVertex,fragmentShader:etching+fragment,side:T.DoubleSide,transparent:true,
    depthWrite:false,toneMapped:false});
  const mesh=new T.Mesh(disk,mat); mesh.renderOrder=order;
  return mesh;
}
const wardInk=`
uniform vec2 contact;
void main(){
  float r=length(p), a=atan(p.y,p.x);
  if(r>.997)discard;
  float border=line(r-.965,.012)+line(r-.918,.004)+line(r-.79,.008);
  float divisions=smoothstep(.79,.81,r)*(1.-smoothstep(.887,.9,r))*pow(max(0.,cos(40.*a)),12.);
  float petal=line(r-.37-.20*cos(6.*a-age*.013),.008);
  float t=age*.012;
  vec2 q=mat2(cos(t),-sin(t),sin(t),cos(t))*p;
  float lattice=line(polygon(q,6.)-.68,.006)+line(polygon(vec2(q.y,-q.x),6.)-.68,.006);
  float gimbal=line(length(q*vec2(1.,2.9))-.77,.009)+line(length(q*vec2(2.9,1.))-.77,.006);
  float wave=length(p-contact)-(1.-flash)*1.65;
  float ripple=flash*(line(wave,.023)+.5*line(wave+.12,.012));
  float cross=line(length(p*vec2(1.3,1.))-.10,.008);
  float engraving=clamp(border+divisions+petal+lattice+cross+.71*gimbal+ripple,0.,1.);
  float facet=.5+.5*cos(floor((a+3.14159)*6./3.14159)*1.72);
  float glint=pow(.5+.5*cos(7.*p.x+4.*p.y-age*.16),10.);
  vec3 plate=mix(vec3(.63,.29,.025),vec3(1.,.89,.34),.34*facet+.55*glint+.11*r);
  vec3 metal=mix(vec3(1.,.71,.18),vec3(1.,.99,.86),clamp(engraving+.65*flash,0.,1.));
  float fill=.31+.13*facet+.20*glint+.27*flash;
  gl_FragColor=vec4(mix(plate,metal,clamp(engraving+.52*flash,0.,1.))+ripple*.45,max(fill,engraving*.98));
}`;
const discInk=`
void main(){
  float r=length(p), a=atan(p.y,p.x);
  if(r>1. || r<.14) discard;
  float s=a-7.*r+age*.054;
  float bands=pow(.5+.5*cos(6.*s+3.*sin(2.*a-4.*r)),5.);
  float reach=sin(3.14159*clamp((r-.14)/.86,0.,1.));
  float braid=a+age*.023+5.*log(max(.14,r));
  float filament=line(sin(4.*braid+.42*sin(3.*a+age*.017)),.043);
  float energy=(bands+.63*filament)*reach+line(r-.23,.018)*.8+line(r-.86,.003)*.48;
  gl_FragColor=vec4(mix(vec3(.83,.035,.08),vec3(1.,.84,.60),smoothstep(.32,1.02,energy)),
    clamp(energy+.16*reach,0.,.95));
}`;
const floorInk=`
void main(){
  float r=length(p),a=atan(p.y,p.x);
  float graduation=pow(max(0.,cos(48.*a)),20.)*step(.924,r)*step(r,.976);
  float value=line(r-.984,.004)+line(r-.905,.002)*.55+graduation*.7;
  if(value<.01)discard;
  gl_FragColor=vec4(.95,.68,.40,min(1.,value)*.66);
}`;
// The stellar limb uses a spherical shell so its corona surrounds the core
// from either seat, including when the tilted accretion disc is edge-on.
const sphereVertex=`varying vec3 n,e;void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.);
  n=normalMatrix*normal;e=-mv.xyz;gl_Position=projectionMatrix*mv;}`;
function coronaShell() {
  return new T.Mesh(shell,new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,uniforms:{age:{value:0}},vertexShader:sphereVertex,
    fragmentShader:`varying vec3 n,e;uniform float age;void main(){
      vec3 normal=normalize(n);
      float mu=clamp(dot(normal,normalize(e)),0.,1.), r=sqrt(1.-mu*mu);
      float a=atan(normal.y,normal.x);
      float flame=.73+.065*sin(7.*a+age*.044)+.038*sin(13.*a-age*.055);
      float spine=exp(-55.*abs(r-.685)), halo=exp(-26.*abs(r-flame));
      float plume=halo*(.68+.32*cos(11.*a-8.*r+age*.073));
      float veil=exp(-13.*abs(r-.73))*(.42+.35*cos(5.*a+age*.025)+.18*cos(12.*a-age*.041));
      float cusp=exp(-48.*abs(r-flame-.075*sin(3.*a-age*.04)))*pow(.5+.5*sin(5.*a),4.);
      float alpha=clamp(spine+.80*plume+.65*veil+.70*cusp,0.,1.)*smoothstep(.60,.67,r);
      gl_FragColor=vec4(mix(vec3(.97,.10,.08),vec3(1.,.91,.72),spine+.4*plume),alpha);
    }`
  }));
}
const castInk=`
void main(){
  float r=length(p), a=atan(p.y,p.x)-age*.035;
  float ticks=line(sin(16.*a),.08)*step(.78,r)*step(r,.95);
  float compass=line(r-.25-.38*pow(abs(cos(4.*a)),9.),.012);
  float ink=max(compass,max(ticks,line(r-.73,.012)+line(r-.97,.008)));
  if(ink<.02)discard;
  gl_FragColor=vec4(mix(vec3(.63,.33,.92),vec3(1.,.82,.37),.5+.5*cos(4.*a)),ink*flash);
}`;
export function castSigil() { return etched(castInk,4); }

export function gravityCane() {
  const group=new T.Group();
  const ebony=new T.MeshStandardMaterial({color:0x251c26,metalness:.52,roughness:.29});
  const brass=new T.MeshStandardMaterial({color:0xdba05a,metalness:.65,roughness:.31});
  const shaft=new T.Mesh(new T.CylinderGeometry(.035,.022,1.22,10),ebony);
  shaft.position.y=-.57;
  const cap=new T.Mesh(new T.CylinderGeometry(.049,.043,.12,10),brass);
  cap.position.y=-1.13;
  const grip=new T.Mesh(new T.CapsuleGeometry(.048,.26,3,10),brass);
  grip.rotation.z=1.37;grip.position.set(.063,.075,0);
  const stone=new T.Mesh(new T.OctahedronGeometry(.075),new T.MeshBasicMaterial({color:0xff574b}));
  stone.position.set(.22,.105,0);
  group.add(shaft,cap,grip,stone);
  return group;
}

export function courtArt(s) {
  const obj=new T.Group();
  if(s.type==="ward") {
    const mirror=etched(wardInk,3);
    mirror.material.uniforms.contact={value:new T.Vector2()};
    obj.add(mirror);
  } else {
    const core=new T.Mesh(shell,new T.ShaderMaterial({
      vertexShader:sphereVertex,
      fragmentShader:`varying vec3 n,e;void main(){float rim=pow(1.-abs(dot(normalize(n),normalize(e))),4.);gl_FragColor=vec4(mix(vec3(.008,.002,.009),vec3(.94,.13,.075),rim),1.);}`,
      toneMapped:false
    }));
    const disc=etched(discInk,2), boundary=etched(floorInk,1);
    disc.rotation.set(-1.26,.10,.31); boundary.rotation.x=-Math.PI/2;
    obj.add(core,disc,boundary,starDust(),coronaShell());
  }
  return obj;
}
export function placeCourtArt(obj,s) {
  obj.position.copy(s.pos);
  if(s.type==="ward") {
    const face=obj.children[0];
    obj.quaternion.setFromUnitVectors(front,s.dir);
    face.material.uniforms.age.value=s.age;
    face.material.uniforms.flash.value=Math.max(0,1-(s.a.time-(s.a.wardPulseAt??-100))/10);
    if (s.a.wardRipple) face.material.uniforms.contact.value.fromArray(s.a.wardRipple);
    face.scale.setScalar(1.55);
    return;
  }
  const [core,disc,boundary,dust,corona]=obj.children;
  dust.material.uniforms.age.value=s.age;
  const warm=Math.min(1,s.age/s.m.field_windup);
  const fade=Math.min(1,(s.m.field_windup+s.m.field_ticks-s.age)/(s.m.collapseDamage ? 23 : 12));
  dust.scale.setScalar(Math.max(.02,warm*fade));
  core.scale.setScalar((.28+warm*.91)*fade);
  corona.scale.setScalar(core.scale.x*1.50);
  corona.material.uniforms.age.value=s.age;
  disc.material.uniforms.age.value=s.age;
  disc.scale.setScalar((.4+4.4*warm)*fade);
  boundary.position.y=s.floorY+.035-s.pos.y;
  boundary.scale.setScalar(s.m.field_radius_m*(.60+.40*warm));
}

