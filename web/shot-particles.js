// Billboards share one mesh per shot. Their centres sample the last flight
// positions in world space, so a returning blade leaves its dust on the turn.
import * as T from "three";

export const particleFamilies = Object.freeze({
  ice:0, sparks:1, petals:2, stars:3, lightning:4, feathers:5, crescent:6, notes:7, flame:8,
});
export const historyLength = 12;
export const shotPath = origin => Array.from({length:historyLength}, () => origin.clone());
const grains = 48, filaments = 12, glints = 12;
const pos = [], random = [], roles = [], indices = [];
let state = 3119;
function noise() {
  state = (Math.imul(state,1664525) + 1013904223) >>> 0;
  return state / 4294967296;
}
for (let i=0; i<grains+filaments+glints+1; i++) {
  const role = i < grains ? 0 : i < grains+filaments ? 1 : i < grains+filaments+glints ? 2 : 3;
  const seed = [noise(), noise(), noise(), noise()];
  for (const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
    pos.push(x,y,0);
    random.push(...seed);
    roles.push(role);
  }
  const j=i*4;
  indices.push(j,j+1,j+2,j,j+2,j+3);
}
const geometry=new T.BufferGeometry();
geometry.setAttribute("position",new T.Float32BufferAttribute(pos,3));
geometry.setAttribute("seed",new T.Float32BufferAttribute(random,4));
geometry.setAttribute("role",new T.Float32BufferAttribute(roles,1));
geometry.setIndex(indices);
geometry.userData.reusable=true;

export const pathSampler = `
  vec3 previousPoint(float t) {
    float i=clamp(t,0.,${historyLength-1}.);
    int a=int(floor(i));
    return mix(path[a],path[int(min(i+1.,${historyLength-1}.))],fract(i));
  }`;

const vertex = `
  attribute vec4 seed;
  attribute float role;
  uniform vec3 path[${historyLength}], bearing;
  uniform float age, offTime, radius, lifetime, spread, flare, nozzle, salt, family, spiral;
  varying vec2 uvDust;
  varying float opacity, pointRole, variation, trailProgress;
  ${pathSampler}
  void main() {
    float cycle=fract(seed.x+salt+(age+offTime)/lifetime);
    trailProgress=cycle;
    float elapsed=cycle*lifetime;
    float back=max(0.,elapsed-offTime);
    vec3 center=previousPoint(back);
    vec3 segment=center-previousPoint(back+.6);
    vec3 dir=length(segment)>.001?normalize(segment):bearing;
    vec3 side=normalize(cross(dir,abs(dir.y)>.97?vec3(0.,0.,1.):vec3(0.,1.,0.)));
    vec3 up=cross(side,dir);
    float angle=6.283185*(seed.y+salt+spiral*cycle);
    if(family==8. && spiral>0.) angle=6.283185*(step(.5,seed.y)*.5+salt+spiral*cycle)+.42*seed.z;
    if(family==5. && spiral>0.) angle=6.283185*(step(.5,seed.y)*.5+salt+spiral*cycle)+.30*seed.z;
    #ifdef FROST_HELIX
      angle=6.283185*(floor(seed.y*3.)/3.+salt+spiral*cycle)+.24*seed.z;
    #endif
    vec3 radial=cos(angle)*side+sin(angle)*up;
    center+=dir*nozzle*radius;
    float width, lengthwise;
    float alive=step(elapsed,age+offTime)*step(offTime,elapsed);
    float fade=(1.-smoothstep(.36,1.,cycle))*smoothstep(0.,.10,cycle);
    float turn=0.;
    if(role<.5) {
      // Individually advected grains. Some are in focus; others bloom softly.
      center+=radial*radius*spread*(.07+.94*cycle)*(.13+.87*sqrt(seed.z));
      width=radius*(.022+.051*pow(seed.w,2.));
      lengthwise=width*(1.1+2.6*seed.z);
      if(family==2.) { width*=1.75; lengthwise=1.5*width; turn=angle+cycle*2.; }
      if(family>=4.) { width*=2.1; lengthwise=width*(family==4.?2.8:1.35); turn=angle+cycle; }
      opacity=alive*fade*(.36+.57*seed.z);
    } else if(role<1.5) {
      // Short overlapping luminous wisps break apart farther down the path.
      back*=.59;
      center=previousPoint(back)+dir*nozzle*radius+radial*radius*spread*(.035+cycle*.23)*seed.z;
      width=radius*(.045+.12*seed.w)*(1.-.60*cycle);
      lengthwise=radius*(.28+.64*seed.z)*(1.-.45*cycle);
      opacity=alive*fade*.48;
    } else if(role<2.5) {
      center=path[0]+dir*radius*(nozzle+.12+1.30*(seed.z-.5))
        +radial*radius*spread*(.07+.29*seed.w);
      width=radius*(.048+.083*seed.y);
      lengthwise=width*(1.4+seed.z);
      turn=angle;
      opacity=max(0.,1.-offTime*1.3)*(.22+.78*pow(.5+.5*cos(age*.17+angle),3.));
    } else {
      center=path[0]+dir*nozzle*radius;
      width=radius*flare;
      lengthwise=width*2.4;
      opacity=max(0.,1.-offTime*1.3);
    }
    vec4 mv=viewMatrix*vec4(center,1.);
    vec3 tangent=mat3(viewMatrix)*dir;
    vec2 axis=length(tangent.xy)>.001?normalize(tangent.xy):vec2(1.,0.);
    axis=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*axis;
    // End-on shots keep a round light source in the defender's view.
    lengthwise=mix(width,lengthwise,length(tangent.xy));
    mv.xy+=axis*position.x*lengthwise+vec2(-axis.y,axis.x)*position.y*width;
    gl_Position=projectionMatrix*mv;
    uvDust=position.xy; pointRole=role; variation=seed.w;
  }`;

const fragment = `
  uniform vec3 coreColor, dye;
  uniform float family, starWake, secondaryFamily;
  varying vec2 uvDust;
  varying float opacity, pointRole, variation, trailProgress;
  void main() {
    vec2 p=uvDust;
    float r2=dot(p,p);
    float soft=exp(-3.8*r2)*(1.-smoothstep(.73,1.,r2));
    float hot=exp(-14.*r2);
    float alpha=soft;
    if(pointRole>2.5){
      // A narrow white centre and broad, low opacity coloured light.
      float spine=exp(-7.*p.x*p.x-70.*p.y*p.y);
      alpha=.23*soft+.32*hot+.45*spine;
      hot=max(hot,spine);
    } else if(pointRole>1.5 && (family==0. || family==3.)) {
      vec2 rays=abs(p);
      float glint=exp(-19.*min(rays.x,rays.y))*(1.-smoothstep(.08,.98,max(rays.x,rays.y)));
      alpha=max(soft,glint*.72);
    } else if(pointRole<.5 && family==2.) {
      float leaf=abs(p.y+.22*p.x*p.x)+abs(p.x);
      alpha=(1.-smoothstep(.45,.94,leaf))*.9;
    }
    if(pointRole<.5 && family==0.) {
      float flake=abs(p.x)*.92+abs(p.y);
      alpha=soft*.30+.70*(1.-smoothstep(.26,.72,flake));
    }
    if(pointRole<.5 && family>=4.) {
      float motif=GRAIN_MOTIF;
      if(motif==4.) {
        float arc=p.y-.52*abs(p.x+.32)+.66*abs(p.x-.17)-.20;
        alpha=(1.-smoothstep(.04,.24,abs(arc)))*(1.-p.x*p.x);
      } else if(motif==5.) {
        float stem=p.y-.40*p.x*p.x, width=.39*(1.-p.x*p.x);
        alpha=(1.-smoothstep(0.,.12,abs(stem)-width))*(.60+.40*cos(16.*p.x+9.*abs(stem)));
      } else if(motif==6.) {
        alpha=(1.-smoothstep(.76,.91,length(p)))*smoothstep(.65,.80,length(p-vec2(.35,.19)));
      } else if(motif==7.) {
        float head=length((p-vec2(-.18,-.32))*vec2(.91,1.3));
        float stem=max(abs(p.x-.08)-.075,abs(p.y-.13)-.48);
        float flag=length((p-vec2(.25,.48))*vec2(.8,2.));
        alpha=max(1.-smoothstep(.20,.33,head),max(1.-smoothstep(0.,.08,stem),1.-smoothstep(.12,.24,flag)));
      } else {
        float taper=clamp(.6-.5*p.y,.08,1.);
        float ember=length(vec2((p.x+.20*p.y*p.y)/taper,p.y));
        alpha=(1.-smoothstep(.28,.95,ember))+.14*soft;
        hot=exp(-5.*ember*ember);
      }
    }
    if(pointRole<.5 && family==1.) {
      alpha=exp(-18.*p.y*p.y)*(1.-smoothstep(.15,1.,abs(p.x)));
    }
    if(family==8. && pointRole>.5 && pointRole<1.5) {
      float curl=p.y+.23*sin(5.*p.x+variation*6.);
      alpha=.58*exp(-5.*curl*curl)*(1.-smoothstep(.2,1.,r2));
      hot*=.28;
    }
    if((starWake>.5 || secondaryFamily==3.) && pointRole<.5 && variation>.72) {
      vec2 rays=abs(p);
      alpha=exp(-17.*min(rays.x,rays.y))*(1.-smoothstep(.14,1.,max(rays.x,rays.y)));
    }
    if(secondaryFamily==1. && pointRole<.5 && variation>.68) {
      alpha=exp(-26.*p.y*p.y)*(1.-smoothstep(.12,1.,abs(p.x)));
      hot=alpha;
    }
    if(secondaryFamily==2. && pointRole<.5 && variation>.62) {
      float petal=abs(p.y+.27*p.x*p.x)+.80*abs(p.x);
      alpha=1.-smoothstep(.43,.90,petal);
      hot*=.32;
    }
    alpha*=opacity;
    if(alpha<.006) discard;
    vec3 col=mix(dye,coreColor,clamp(hot*(.77+.22*variation),0.,1.));
    if(secondaryFamily==3. || secondaryFamily==1.) col=mix(coreColor,dye,smoothstep(.06,.86,trailProgress)*(1.-.30*hot));
    gl_FragColor=vec4(col,alpha);
    #include <colorspace_fragment>
  }`;

// lifetime in combat ticks, lateral spread and halo width in collision radii.
// Options control wake dye, white-core mix, spiral turns and secondary star glints.
export function shotParticles(shot, tint, [color, lifetime, spread, flare, nozzle, family, options = {}]) {
  const origin = shot.pos ?? new T.Vector3();
  const path = shotPath(origin);
  const salt = (shot.index || 0)*.38197 + origin.x*.113 + origin.z*.173;
  const mat = new T.ShaderMaterial({
    transparent:true, depthWrite:false, toneMapped:false,
    defines:{GRAIN_MOTIF:options.grainMotif ?? "family", ...(options.frostHelix ? {FROST_HELIX:1} : {})},
    vertexShader:vertex, fragmentShader:fragment,
    uniforms:{
      path:{value:path}, bearing:{value:new T.Vector3(0,0,1)}, dye:{value:new T.Color(options.edgeColor ?? color).multiply(tint)},
      coreColor:{value:new T.Color(color).multiply(tint).lerp(new T.Color(0xfff9ef),options.coreWhite ?? .82)},
      spiral:{value:options.spiral ?? 0}, starWake:{value:options.starWake ? 1 : 0},
      secondaryFamily:{value:options.secondaryFamily ?? -1},
      age:{value:0}, offTime:{value:0}, radius:{value:1}, lifetime:{value:lifetime}, spread:{value:spread},
      flare:{value:flare}, nozzle:{value:nozzle}, family:{value:family}, salt:{value:salt},
    },
  });
  const mesh=new T.Mesh(geometry,mat);
  // Vertices are positioned in world space. Give each volley its own culling
  // bounds around the head, including curved trails and camera-facing glints.
  mesh.boundingSphere=new T.Sphere(new T.Vector3(),3);
  mesh.userData.sampleAge=-1;
  return mesh;
}
export function sampleShotParticles(mesh, shot) {
  const u=mesh.material.uniforms, path=u.path.value;
  const age=shot.age, last=mesh.userData.sampleAge;
  if(last<0 || age<last) {
    for(const p of path) p.copy(shot.pos);
  } else if(age>last) {
    const ticks=age-last;
    // A KO replay advances the visual clock by fractional simulation ticks.
    for(let i=path.length-1;i>0;i--) {
      const previous=i-ticks;
      if(previous<0) path[i].lerpVectors(shot.pos,path[0],i/ticks);
      else if(Number.isInteger(previous)) path[i].copy(path[previous]);
      else path[i].lerpVectors(path[Math.floor(previous)],path[Math.ceil(previous)],previous%1);
    }
  }
  path[0].copy(shot.pos);
  u.bearing.value.copy(shot.dir);
  u.age.value=age;
  u.radius.value=shot.modelScale ?? shot.radius;
  if(mesh.frustumCulled) {
    let extentSquared=0;
    for(const previous of path) extentSquared=Math.max(extentSquared,previous.distanceToSquared(shot.pos));
    mesh.boundingSphere.radius=Math.sqrt(extentSquared)/Math.max(.001,shot.modelScale ?? shot.radius)+3;
  }
  mesh.userData.sampleAge=age;
}
