// Local +Z follows the wave. The thin crest stays on the collision arc while
// the torn wake and detached grains can drift outside it.
import * as T from "three";
import { historyLength, pathSampler, sampleShotParticles, shotPath } from "./shot-particles.js";

const clock = () => ({value:0});
const material = (uniforms,vertexShader,fragmentShader) => new T.ShaderMaterial({
  uniforms, vertexShader, fragmentShader, transparent:true, depthWrite:false,
  toneMapped:false, side:T.DoubleSide, forceSinglePass:true,
});
const hash = `
  float hash(float k) {return fract(sin(mod(k,373.)*73.31+4.17)*1847.51);}
  float noise1(float x) {float u=fract(x);return mix(hash(floor(x)),hash(floor(x)+1.),u*u*(3.-2.*u));}
`;
const sheet = new T.PlaneGeometry(1,1,88,16);
sheet.userData.reusable=true;
const sheetVertex = `
  uniform float tick, span;
  varying vec2 ink;
  void main() {
    float x=uv.x*2.-1., t=uv.y;
    float taper=pow(max(0.,1.-x*x),.53);
    float fold=sin(x*10.-tick*.20+sin(x*6.+tick*.15));
    float depth=t*taper*(1.15+.45*fold+.23*sin(x*19.+tick*.24));
    vec3 p=vec3(x*span, taper*((.24+.18*fold)*sin(3.8*t)+.18*t*fold), -.85*x*x-depth);
    // Roll the lip up into the light so the cut reads even at eye level.
    p.y+=taper*.11*exp(-16.*t);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    ink=vec2(x,t);
  }`;
const sheetFragment = `
  uniform float tick;
  varying vec2 ink;
  ${hash}
  void main() {
    float x=ink.x, t=ink.y, taper=1.-x*x;
    float gust=noise1(x*11.+tick*.12)*.6+noise1(x*28.-tick*.21)*.4;
    float filament=sin(t*(28.+6.*gust)+x*13.+sin(x*12.-tick*.25)*2.4-tick*.22);
    float wisps=smoothstep(.15,.92,filament);
    float lip=exp(-pow(abs(t-.065)/.055,2.));
    float erode=smoothstep(.02,.28,taper+.05)*(1.-smoothstep(.42+.31*gust,.87+.12*gust,t));
    float a=erode*(.20+.62*wisps)*(1.-.62*t)+.85*lip;
    if(a<.045) discard;
    vec3 col=mix(vec3(.035,.018,.39),vec3(.11,.30,1.),.3+.57*wisps);
    col=mix(col,vec3(.03,.74,1.),exp(-7.*t)*(.55+.45*gust));
    col=mix(col,vec3(.86,1.,1.),lip);
    gl_FragColor=vec4(col,clamp(a,0.,.98));
    #include <colorspace_fragment>
  }`;

// A stroke and its short forks share their junction's parameters. Each strip
// faces the current camera, including the second player's split-screen view.
function arcGeometry() {
  const vertices=[], spec=[], indices=[];
  const strip=(root,extent,layer,branch,steps)=>{
    const first=vertices.length/3;
    for(let i=0;i<=steps;i++){
      for(const edge of [-1,1]){
        vertices.push(i/steps,edge,0);
        spec.push(root,extent,layer,branch);
      }
      const j=first+i*2;
      if(i) indices.push(j-2,j-1,j,j,j-1,j+1);
    }
  };
  strip(-1,2,0,0,48);
  strip(-.91,1.67,1,0,39);
  for(let i=0;i<10;i++)
    strip(-.78+i*.17,(i%2?1:-1)*(.12+.025*(i%3)),i%2,i%3===1?-1:1,9);
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  g.setAttribute("stroke",new T.Float32BufferAttribute(spec,4));
  g.setIndex(indices); g.userData.reusable=true;
  return g;
}
const arcs=arcGeometry();
const arcVertex = `
  attribute vec4 stroke;
  uniform float tick,span;
  varying float across, power, hue;
  ${hash}
  vec3 spine(float x,float layer) {
    float side=max(0.,1.-x*x), lane=layer*45.;
    float phase=tick*.27, key=floor(phase), blend=smoothstep(.32,.98,fract(phase));
    float k=floor((x+1.)*24.+.5)+lane;
    float spike=mix(hash(k+key*7.),hash(k+(key+1.)*7.),blend)-.5;
    float drift=sin(x*10.-tick*.17+layer*1.8);
    return vec3(x*span,side*(.09+layer*.24+drift*.12+spike*(.26+.29*layer)),
      -.85*x*x + side*(.03-layer*.47+drift*.12+spike*.36));
  }
  void main() {
    float t=position.x, layer=stroke.z, branch=stroke.w;
    float x=stroke.x+t*stroke.y;
    vec3 p=spine(x,layer);
    p.y+=branch*t*(.24+.13*sin(stroke.x*23.));
    p.z-=abs(branch)*t*(.60+.20*sin(stroke.x*33.+tick*.14));
    vec4 mv=modelViewMatrix*vec4(p,1.);
    vec2 d=(modelViewMatrix*vec4(spine(x+.022,layer)-spine(x-.022,layer),0.)).xy;
    vec2 n=vec2(-d.y,d.x)/max(.0001,length(d));
    float taper=pow(max(0.,1.-x*x),.42);
    float width=mix(.084,.054,layer)*taper*mix(1.,.77*(1.-t),abs(branch));
    mv.xy+=n*position.y*width;
    gl_Position=projectionMatrix*mv;
    power=mix(.91,.50+.30*sin(stroke.x*32.+tick*.29),abs(branch));
    across=position.y; hue=layer;
  }`;
const arcFragment = `
  varying float across,power,hue;
  void main(){
    float d=abs(across);
    vec3 color=mix(vec3(.035,.41,1.),vec3(.38,.07,.95),hue);
    float core=1.-smoothstep(.04,.34,d);
    gl_FragColor=vec4(mix(color,vec3(.91,1.,1.),core),power*(1.-smoothstep(.1,1.,d)));
    #include <colorspace_fragment>
  }`;

// A quad per grain, one draw call per emitter. Keep the random seeds immutable
// so particles do not re-roll when a frame is paused or a second camera draws.
function grainBatch(count) {
  const quad=new T.PlaneGeometry(2,2);
  const g=new T.InstancedBufferGeometry();
  g.setIndex(quad.index);
  g.setAttribute("position",quad.attributes.position);
  const seeds=new Float32Array(count*4);
  let rng=72061;
  for(let i=0;i<seeds.length;i++){
    rng=(Math.imul(1664525,rng)+1013904223)>>>0;
    seeds[i]=rng/4294967296;
  }
  g.setAttribute("seed",new T.InstancedBufferAttribute(seeds,4));
  g.instanceCount=count; g.userData.reusable=true;
  return g;
}
const grains=grainBatch(512), burstGrains=grainBatch(140);
const grainVaryings = `
  varying vec2 grainUV;
  varying float alpha, tint, kind;
`;
const billboard = `
  void billboard(vec4 mv,vec2 dir,float width,float extent) {
    vec2 axis=length(dir)>.001 ? normalize(dir) : vec2(1.,0.);
    mv.xy+=axis*position.x*extent+vec2(-axis.y,axis.x)*position.y*width;
    grainUV=position.xy;
    gl_Position=projectionMatrix*mv;
  }`;
const flightVertex = `
  attribute vec4 seed;
  uniform vec3 path[${historyLength}], bearing;
  uniform float age,offTime,span,salt;
  ${grainVaryings}
  ${billboard}
  ${pathSampler}
  void main() {
    float life=5.+6.*seed.w, phase=fract(seed.x+(age+offTime)/life+salt);
    float elapsed=phase*life, back=max(0.,elapsed-offTime);
    vec3 origin=previousPoint(back), delta=previousPoint(back)-previousPoint(back+.42);
    vec3 dir=length(delta)>.001 ? normalize(delta) : bearing;
    vec3 side=normalize(cross(vec3(0.,1.,0.),dir)), up=cross(dir,side);
    float cycle=floor(seed.x+(age+offTime)/life+salt);
    float x=2.*fract(seed.y+cycle*.381966)-1.;
    kind=seed.z;
    // Concentrate part of the spray into six curling streams. The remaining
    // embers sample the whole cutting edge, including its tapered tips.
    float stream=step(.55,kind)*(1.-step(.77,kind));
    float lane=(floor((x+1.)*3.)+.5)/3.-1.;
    x=mix(x,lane+.055*sin(phase*5.+lane*13.+cycle*.41)+.036*(seed.w-.5),stream);
    float scatter=sin(seed.y*78.+cycle)*(.12+.69*phase);
    vec3 drift=side*(x*(.030+.10*seed.z))+up*(.14*scatter+.11*(seed.z-.42))+dir*(.10+.13*seed.w);
    vec3 p=origin+side*(x*span)+dir*(-.85*x*x)+up*(.1*sin(x*10.+cycle)) + drift*elapsed;
    p+=stream*(side*sin(phase*6.+lane*15.)+up*cos(phase*6.+lane*15.))*(.03+.29*phase);
    float mist=step(.88,kind);
    float width=mix(.021+.050*seed.w,.13+.13*seed.w,mist)*(1.-.40*phase);
    float extent=width*(1.18+step(.52,kind)*(1.-mist)*(2.+2.8*seed.x));
    alpha=step(elapsed,age+offTime)*step(offTime,elapsed)*(1.-smoothstep(.38,1.,phase));
    tint=fract(seed.w*3.+x*.19);
    vec2 projected=(viewMatrix*vec4(drift-dir*.27,0.)).xy;
    billboard(viewMatrix*vec4(p,1.),projected,width,extent);
  }`;
const grainFragment = `
  ${grainVaryings}
  void main() {
    vec2 p=abs(grainUV);
    float d=p.x+p.y*(.79+.3*p.x), mist=step(.88,kind);
    float body=1.-smoothstep(.35,1.,d);
    float hot=1.-smoothstep(.05,.53,d);
    float glint=step(.81,kind)*(1.-step(.88,kind));
    float rays=exp(-22.*min(p.x,p.y))*(1.-smoothstep(.1,.98,max(p.x,p.y)));
    float fleck=max(body,glint*rays);
    float glow=exp(-3.7*dot(p,p))*(1.-smoothstep(.7,1.,length(p)));
    float a=alpha*mix(fleck,glow*.32,mist);
    if(a<.012) discard;
    vec3 dye=mix(vec3(.29,.047,1.),vec3(.009,.72,1.),smoothstep(.22,.72,tint));
    vec3 lit=mix(dye,vec3(.86,.99,1.),(.42+.51*hot)*(.32+.68*tint));
    gl_FragColor=vec4(mix(lit,dye,mist),a);
    #include <colorspace_fragment>
  }`;

export function buildThunderWave(s) {
  const group=new T.Group(), tick=clock(), span={value:s.m.projectile_span_m/2};
  for(const [geo,vs,fs] of [[sheet,sheetVertex,sheetFragment],[arcs,arcVertex,arcFragment]]){
    const mesh=new T.Mesh(geo,material({tick,span},vs,fs));
    mesh.frustumCulled=false;
    group.add(mesh);
  }
  const origin=s.pos || new T.Vector3();
  const uniforms={age:clock(),offTime:clock(),span,radius:{value:1},lifetime:{value:11},
    bearing:{value:new T.Vector3(0,0,1)},path:{value:shotPath(origin)},
    salt:{value:origin.x*.131+origin.z*.173}};
  const dust=new T.Mesh(grains,material(uniforms,flightVertex,grainFragment));
  dust.frustumCulled=false;
  dust.userData.sampleAge=-1;
  group.add(dust);
  group.userData.particles=dust;
  group.userData.tick=tick;
  return group;
}
export function placeThunderWave(group,s) {
  group.position.copy(s.pos);
  group.rotation.set(-Math.asin(s.dir.y),Math.atan2(s.dir.x,s.dir.z),0,"YXZ");
  group.userData.tick.value=s.age;
  sampleShotParticles(group.userData.particles,s);
}

const burstVertex = `
  attribute vec4 seed;
  uniform float offTime,lifetime,force,salt;
  ${grainVaryings}
  ${billboard}
  void main() {
    float life=lifetime*(.44+.56*seed.w);
    float t=clamp((offTime-seed.z*2.)/life,0.,1.);
    float angle=6.2831853*fract(seed.x+salt);
    // Most fragments leave in a flat cutting fan, a few peel up over the target.
    vec3 ray=normalize(vec3(cos(angle),sin(angle)*(.23+1.5*pow(seed.y,4.)),(seed.z-.46)*1.65));
    float speed=force*(.34+1.85*pow(seed.y,.75));
    float distance=speed*t*(2.-t);
    vec3 p=ray*distance;
    p.y-=force*.28*t*t;
    kind=seed.z;
    float width=(.017+.039*seed.z)*force*(1.-.62*t);
    if(kind>.88)width*=3.2;
    float lengthwise=width*(kind>.88 ? 1.3 : 1.6+4.2*(1.-t));
    alpha=step(seed.z*2.,offTime)*(1.-smoothstep(.40,1.,t));
    tint=seed.w;
    billboard(modelViewMatrix*vec4(p,1.),(modelViewMatrix*vec4(ray,0.)).xy,width,lengthwise);
  }`;
export function thunderBurst(e) {
  const impact=e.type==="hit", launch=e.type==="fire";
  const mesh=new T.Mesh(burstGrains,material({offTime:clock(),lifetime:{value:launch?13:20},
    force:{value:impact?1.52:launch?.85:1.14},salt:{value:(e.frame%61)*.063}},burstVertex,grainFragment));
  mesh.frustumCulled=false;
  mesh.position.copy(e.contactPoint ?? e.pos);
  if(impact && !e.contactPoint) mesh.position.y+=1;
  const dir=e.direction || e.a.face;
  mesh.rotation.y=Math.atan2(dir.x,dir.z);
  return {mesh,releasedAt:e.frame};
}
