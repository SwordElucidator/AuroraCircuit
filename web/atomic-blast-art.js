import { assetUrl } from "./assets.js";
import * as T from "three";

// Each texel packs two adjacent Z slices. Linear filtering in XY gives a
// seamless animated 3D field with one texture read per noise octave.
function makeNoise() {
  const size = 128, mask = size-1;
  const cells = new Uint8Array(size*size), pixels = new Uint8Array(size*size*4);
  let seed = 2903;
  for (let i=0; i<cells.length; i++) {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    cells[i] = seed >>> 24;
  }
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    const i = y*size+x;
    pixels[4*i] = cells[i];
    pixels[4*i+1] = cells[((y+17)&mask)*size+((x+37)&mask)];
    pixels[4*i+3] = 255;
  }
  const map = new T.DataTexture(pixels,size,size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.minFilter = map.magFilter = T.LinearFilter;
  map.userData.sharedFx = true;
  map.needsUpdate = true;
  return map;
}

const texture = makeNoise();
let volumeField,fieldReady;
export function loadBlastField(){
  return fieldReady??=fetch(assetUrl("assets/vfx/blast-volume.bin")).then(async response=>{
    if(!response.ok)throw Error("Cannot load blast volume");
    const data=new Uint8Array(await response.arrayBuffer());
    if(data.length!==64**3*4)throw Error("Invalid blast volume");
    volumeField=new T.Data3DTexture(data,64,64,64);volumeField.format=T.RGBAFormat;
    volumeField.wrapS=volumeField.wrapT=volumeField.wrapR=T.RepeatWrapping;
    volumeField.magFilter=volumeField.minFilter=T.LinearFilter;volumeField.needsUpdate=true;
    return volumeField;
  }).catch(error=>{fieldReady=null;throw error;});
}
const hardwareNoise=`
  uniform highp sampler3D volumeField;
  float noise3(vec3 p){return texture(volumeField,(p+.0625)/8.).r;}
`;
const noise = `
  uniform sampler2D field;
  float noise3(vec3 p) {
    vec3 cell = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    vec2 uv = cell.xy + f.xy + cell.z*vec2(37.,17.);
    vec2 pair = texture2D(field,(uv+.5)/128.).rg;
    return mix(pair.x,pair.y,f.z);
  }
`;

const volume = new T.SphereGeometry(1,48,30);
// The turned cross section is a low bank of dust with a narrow leading lip.
const dustBank = new T.LatheGeometry([
  [.58,.004],[.68,.038],[.78,.105],[.87,.125],[.94,.082],[.98,.027],[1.,.004],
].map(([r,h])=>new T.Vector2(r,h)),112);
volume.userData.reusable = dustBank.userData.reusable = true;

// Updated only around the current seat's draw, including its low-resolution
// raymarch. Values are world metres; a zero radius disables the cutaway.
export const blastViewer=new T.Vector4(0,0,0,0);
function fireballMaterial(native=false, low=false) {
  return new T.ShaderMaterial({
    transparent:true, depthWrite:false, side:T.BackSide, toneMapped:false,
    extensions:{fragDepth:!low}, blending:low?T.NoBlending:T.NormalBlending,
    uniforms:{age:{value:0},ground:{value:0},field:{value:texture}, volumeField:{value:native?volumeField:null},blastViewer:{value:blastViewer},
      solidDepth:{value:null}, clipPlanes:{value:new T.Vector2()}, inverseSize:{value:new T.Vector2()}},
    vertexShader:`
      varying vec3 shell, eye;
      uniform vec4 blastViewer;
      varying vec4 pilot;
      varying float viewZ;
      void main() {
        shell = position;
        eye = (cameraPosition-modelMatrix[3].xyz)/length(modelMatrix[0].xyz);
        pilot=vec4(blastViewer.xyz-modelMatrix[3].xyz,blastViewer.w)/length(modelMatrix[0].xyz);
        vec4 mv = modelViewMatrix*vec4(position,1.);
        viewZ = mv.z;
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec3 shell, eye;
      varying vec4 pilot;
      varying float viewZ;
      uniform mat4 projectionMatrix;
      uniform float age, ground;
      ${native ? hardwareNoise : noise}
      ${low ? "uniform sampler2D solidDepth; uniform vec2 clipPlanes,inverseSize;" : ""}
      vec3 fireColor(float heat) {
        vec3 c = mix(vec3(.052,.042,.046),vec3(.25,.069,.023),smoothstep(.02,.29,heat));
        c = mix(c,vec3(1.,.20,.014),smoothstep(.25,.49,heat));
        c = mix(c,vec3(1.,.70,.13),smoothstep(.43,.69,heat));
        return mix(c,vec3(1.,.99,.86),smoothstep(.62,.83,heat));
      }
      void main() {
        vec3 ray = normalize(shell-eye);
        float along = dot(-eye,ray);
        vec3 nearAxis = eye+ray*along;
        float span = sqrt(max(0.,1.-dot(nearAxis,nearAxis)));
        float enter = max(0.,along-span), leave = along+span;
        // Clip the sampled volume at the arena floor, including airborne bursts.
        if (abs(ray.y)>.0001) {
          float crossing = (ground-eye.y)/ray.y;
          if (ray.y<0.) leave=min(leave,crossing);
          else enter=max(enter,crossing);
        }
        ${low ? `
          float d=texture2D(solidDepth,gl_FragCoord.xy*inverseSize).r;
          float surfaceZ=clipPlanes.x*clipPlanes.y/(clipPlanes.y-d*(clipPlanes.y-clipPlanes.x));
          float solidDist=surfaceZ*length(shell-eye)/max(.00001,-viewZ);
          // Keep solid architectural faces in front of the blast centre clean.
          // The open ground and characters still resolve against the true front.
          if(length(eye)>1.12 && solidDist+.02<along)discard;
          leave=min(leave,solidDist);
        ` : ""}
        if (leave<=enter) discard;
        float steps=${native?"clamp(ceil((leave-enter)*5.8),6.,12.)":"18."};
        float stepLen=(leave-enter)/steps;
        float distanceAlong=enter+${native?'(.24+.45*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))':'.43'}*stepLen;
        float first=leave, opacity=0.;
        vec3 light=vec3(0.);
        float fade=1.-smoothstep(.65,1.,age);
        float core=(1.-smoothstep(.02,.76,length(nearAxis)))*(1.-smoothstep(.39,.78,age));
        for(int i=0;i<${native?12:18};i++){
          ${native?"if(float(i)>=steps)break;":""}
          vec3 p=eye+ray*distanceAlong;
          float radius=length(p);
          // The outer fire rolls outwards while the interior lifts through it.
          vec3 flow=p*(3.6+age*.7);
          flow.y-=age*2.7;
          ${native?`
            float roll=noise3(flow);
            vec3 eddy=2.12*flow+vec3(2.*roll,roll,-roll)+vec3(1.,-age*2.5,4.);
            vec2 detail=texture(volumeField,(eddy+.0625)/8.).rg;
            float folds=detail.r,grain=detail.g;
          `:`
          float roll=noise3(flow+vec3(.6,4.,7.));
          vec3 eddy=flow*2.12+vec3(roll*2.,roll,-roll)+vec3(1.,-age*2.5,4.);
          float folds=noise3(eddy), grain=noise3(eddy*2.14+vec3(5.,age,1.));
          `}
          float billow=.51*roll+.38*folds+.11*grain;
          float edge=.69+.33*billow+.085*sin(flow.y+roll*4.2)+.047*(folds-.5);
          float density=smoothstep(-.025,.10,edge-radius)*(.64+.99*billow);
          float alpha=(1.-exp(-density*stepLen*6.5))*fade;
          ${low ? "alpha*=smoothstep(0.,.075,solidDist-distanceAlong);" : ""}
          // Heat follows the rising lobe and its up-sun shoulder. A narrow
          // isodensity band would draw the same contour around every eddy.
          float curl=smoothstep(.32,.83,folds+.12*(grain-.5))*smoothstep(.10,.65,roll);
          float shoulder=dot(p,vec3(-.14,.13,.11));
          float heat=${low?".90":".99"}-.63*radius-.145+shoulder+(billow-.5)*1.72+.22*(grain-.5)+.19*curl+.24*core
            +.28*(1.-smoothstep(0.,.25,age))-.68*smoothstep(.32,1.,age)-.12*(1.-smoothstep(.28,.65,folds))*smoothstep(.09,.39,age);
          if (alpha>.006) first=min(first,distanceAlong);
          light+=(1.-opacity)*alpha*fireColor(heat);
          opacity+=(1.-opacity)*alpha;
          if(opacity>.98)break;
          distanceAlong+=stepLen;
        }
        // Broken ivory streamers sweep over the outer front. Sampling them on
        // the sphere keeps the silhouette sharp at any camera distance.
        vec3 frontPoint=eye+max(0.,along-span)*ray;
        if(length(eye)>1. && frontPoint.y>=ground){
          vec3 skin=normalize(frontPoint);
          float gust=noise3(skin*5.+vec3(0.,-age*2.,5.));
          float phase=skin.y*7.+skin.x*2.+gust*7.3-age*8.;
          float rim=1.-smoothstep(.10,.55,abs(dot(skin,ray)));
          float streak=smoothstep(.83,.99,cos(phase))*smoothstep(.23,.64,gust);
          float wind=(.13*rim*smoothstep(.20,.70,gust)+.38*streak)*fade;
          ${low?"wind*=smoothstep(.015,.14,solidDist-max(0.,along-span));":""}
          light=mix(light,vec3(1.,.92,.65),wind);
          opacity+=wind*(1.-opacity);
          if(wind>.02)first=enter;
        }
        if(pilot.w>0. && length(pilot.xyz)<1.+pilot.w){
          vec3 toPilot=pilot.xyz-eye;
          float depth=dot(toPilot,ray);
          if(depth>0.){
            float across=length(toPilot-depth*ray)/pilot.w;
            float reveal=mix(.13,1.,smoothstep(.35,1.45,across));
            light*=reveal;
            opacity*=reveal;
          }
        }
        if(opacity<.008)discard;
        // Test the visible front against opaque scenery, even when a local
        // camera enters the sphere. The far proxy surface is only the ray exit.
        #if ${low?0:1} && (__VERSION__ >= 300 || defined(GL_EXT_frag_depth))
          float z=min(-.001,viewZ*first/max(.0001,length(shell-eye)));
          gl_FragDepthEXT=clamp(.5+.5*(projectionMatrix[2].z*z+projectionMatrix[3].z)/(-z),0.,1.);
        #endif
        ${low ? `
          float transmission=mix(.42,1.,smoothstep(.35,1.15,length(eye)));
          gl_FragColor=vec4(light*transmission,opacity*transmission);
        ` : "gl_FragColor=vec4(light/opacity,opacity);"}
        #include <colorspace_fragment>
      }`,
  });
}

export const lowFireballMaterial = () => fireballMaterial(true,true);

function pressureMaterial() {
  return new T.ShaderMaterial({
    transparent:true, depthWrite:false, side:T.DoubleSide, forceSinglePass:true, toneMapped:false,
    uniforms:{age:{value:0},field:{value:texture}},
    vertexShader:`
      uniform float age;
      varying vec3 local;
      ${noise}
      void main() {
        local=position;
        float swirl=noise3(vec3(position.xz*8.,age*4.));
        vec3 p=position;
        p.y*=.48+swirl*1.4;
        p.xz*=.987+.013*swirl;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float age;
      varying vec3 local;
      ${noise}
      void main() {
        float r=length(local.xz);
        vec3 stream=vec3(local.xz*(17.-age*3.),age*5.);
        float dust=.7*noise3(stream)+.3*noise3(stream*2.4);
        float bank=smoothstep(.59,.78,r)*(1.-smoothstep(.87,.98,r));
        float lip=1.-smoothstep(.004,.021,abs(r-(.965+.009*dust)));
        float opacity=(bank*(.23+.6*dust)+lip*.85)*(1.-smoothstep(.58,.99,age));
        if(opacity<.012)discard;
        vec3 color=mix(vec3(.35,.23,.17),vec3(.90,.75,.50),dust);
        gl_FragColor=vec4(mix(color,vec3(1.,.93,.70),lip),opacity);
        #include <colorspace_fragment>
      }`,
  });
}

export function buildAtomicBlast(floor, shellMaterial = fireballMaterial()) {
  const group = new T.Group();
  const ball = new T.Mesh(volume,shellMaterial);
  const front = new T.Mesh(dustBank,pressureMaterial());
  group.add(ball,front);
  group.userData.blast = {ball,front,floor};
  return group;
}

export function placeAtomicBlast(group,s) {
  const {ball,front,floor} = group.userData.blast;
  const age = s.age/s.m.blast_ticks, radius = s.radius;
  group.position.copy(s.pos);
  ball.scale.setScalar(radius);
  const volumeUniforms=(ball.userData.volume??ball.material).uniforms;
  volumeUniforms.age.value=age;
  const height=Math.max(0,s.pos.y-floor);
  volumeUniforms.ground.value=-height/radius;
  front.visible=height<radius;
  if(front.visible){
    const reach=Math.sqrt(radius*radius-height*height);
    front.position.y=.035-height;
    front.scale.setScalar(reach);
    front.material.uniforms.age.value=age;
  }
}
