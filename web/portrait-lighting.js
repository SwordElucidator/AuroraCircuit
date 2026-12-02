// The RGB channels store artist-authored transmission colour and A stores
// illumination. Sample texel centres to keep adjacent material rows separate.
import {paintedPortrait} from "./portrait-cast.js";
import { DataTexture, LinearFilter, RGBAFormat } from "three";
import {unzlibSync} from "three/addons/libs/fflate.module.js";
import {lidPaints} from "./lid-paints.js";
import { fringeProfiles } from "./fringe-profiles.js";
// Upper half: fringe depth, shadow threshold, local nose relief. The lower
// half contains the pilot's closed eyelids in RGBA.
const locks = new Map();
const width = 256, height = 96;
// Eye-centred bind chart: nose height, half width, half height, relief
// strength. The last three control lock shadow, sheen and lower side-lock tint.
const portraitGrades = {
  dual_k:        [-.56,.37,.36,1.00, .89,.82,.12],
  rin:           [-.52,.26,.29, .63,1.02,.68,.27],
  yura:          [-.57,.25,.27, .66,1.37,.81,.87],
  caster_a:      [-.52,.30,.31, .78,1.32,.89,.74],
  polearm_z:     [-.55,.27,.39, .41, .92,.78,.18],
  mecha_s_human: [-.56,.30,.31, .74,1.17,.91,.51],
  knight_x:      [-.55,.32,.36, .86,1.09,.80,.25],
  pyro_f:        [-.57,.28,.31, .70,1.35,.79,.78],
  chloe:         [-.59,.30,.34, .91,1.07,.96,.40],
  eleanor:       [-.54,.28,.33, .58,1.09,.69,.31],
  melody:        [-.53,.25,.28, .35,1.20,.84,.69],
  suzune:        [-.55,.28,.30, .56,1.24,.83,.40],
  noel:          [-.57,.23,.25, .29,1.31,.82,.87],
  sylvie:        [-.54,.24,.29, .43,1.17,.75,.54],
  meridian:      [-.59,.26,.39, .40,1.43,.81,.43],
  ak_amiya:      [-.53,.25,.29, .52,1.08,.80,.22]
};
export function portraitHairGrade(id){
  const grade=portraitGrades[id];
  return grade ? grade.slice(4) : [1,1,0];
}
export function faceThreshold(x, y, connected=false) {
  if(connected){
    // A monotonic temple-to-jaw boundary keeps the nose connected to the cheek.
    const cheek=.14*Math.exp(-Math.pow((y+.69)/.40,2));
    const nosePlane=.23*Math.exp(-Math.pow((y+.46)/.20,2));
    const jaw=.28*Math.max(0,Math.min(1,-y-.76));
    return Math.min(.995,Math.max(.025,.44+.155*(x+cheek+nosePlane-jaw)));
  }
  const nose = Math.exp(-((y + .47) ** 2) / .025);
  const brow = Math.exp(-((y - .22) ** 2) / .065);
  const cheek = Math.exp(-((y + .57) ** 2) / .18);
  const bridge = Math.exp(-((x + .06) ** 2) / .058);
  return Math.max(.025, Math.min(.995,
    .36 + .215*x + .036*cheek + .20*nose*bridge - .075*brow - .022*Math.abs(y)));
}
export function fringeTexture(id) {
  if (locks.has(id)) return locks.get(id);
  const profile = fringeProfiles[id] ? atob(fringeProfiles[id]) : String.fromCharCode(255).repeat(64);
  const nose=portraitGrades[id];
  const atelier=paintedPortrait(id);
  const bytes = new Uint8Array(width*height*8);
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    const i = 4*(y*width+x);
    bytes[i] = profile.charCodeAt(Math.floor(64*(x+.5)/width));
    const u=4*(x+.5)/width-2, v=3*(y+.5)/height-1.75;
    bytes[i+1] = Math.round(255*faceThreshold(u,v,atelier));
    if(nose){
      const [center,rx,ry,strength]=nose;
      const t=Math.min(1,Math.max(0,((u/rx)**2+((v-center)/ry)**2-.38)/.62));
      bytes[i+2]=Math.round(255*strength*(1-t*t*(3-2*t)));
    }
    bytes[i+3] = 255;
  }
  if(lidPaints[id]) bytes.set(unzlibSync(Uint8Array.from(atob(lidPaints[id]),c=>c.charCodeAt(0))),width*height*4);
  const map = new DataTexture(bytes,width,height*2,RGBAFormat);
  map.minFilter=map.magFilter=LinearFilter;
  map.needsUpdate=true;
  locks.set(id,map);
  return map;
}
export function releaseFringe(id) {
  locks.get(id)?.dispose();
  locks.delete(id);
}
const rows = [
  [[228,192,201],[255,211,190]], [[161,145,209],[220,201,242]],
  [[133,149,207],[206,195,225]], [[165,134,197],[232,181,214]],
  [[125,158,180],[227,210,162]], [[153,145,169],[206,173,148]],
  [[232,179,162],[255,207,177]], [[177,185,220],[239,206,206]]
];
let atlas;
export function illustrationRamp(){
  if(atlas)return atlas;
  const bytes=new Uint8Array(256*8*4);
  for(const [row,[shadow,edge]] of rows.entries())for(let x=0;x<256;x++){
    const t=x/255, shoulder=Math.max(0,1-Math.abs(t-.49)/.34);
    const d=Math.min(1,Math.max(0,(t-.46)/(.22+(row===0?.12:0))));
    const sun=d*d*(3-2*d);
    for(let c=0;c<3;c++)bytes[(row*256+x)*4+c]=Math.round((shadow[c]+(edge[c]-shadow[c])*shoulder)*(1-sun)+255*sun);
    bytes[(row*256+x)*4+3]=Math.round(255*sun);
  }
  atlas=new DataTexture(bytes,256,8,RGBAFormat);atlas.minFilter=atlas.magFilter=LinearFilter;
  atlas.needsUpdate=true;return atlas;
}
export const facialShadow = /* glsl */ `
  float azimuth=mix(headLight.z,.86,portraitLight*.73);
  #ifdef ATELIER_FACE
    // Place the studio key three-quarters to the face, retaining the arena key in play.
    azimuth=mix(headLight.z,1.04+.16*headLight.x,portraitLight*.92);
  #endif
  vec2 chart=clamp(vec2(.5+.25*(azimuth==0.?face.x:sign(azimuth)*face.x),(face.y+1.75)/3.),0.,1.);
  vec4 faceMap=texture2D(fringeStrip,vec2(chart.x,clamp(chart.y*.5,.0026,.4974)));
  float distanceToLight=faceMap.g-abs(azimuth)/3.141593;
  #if FIGHTER_DETAIL == 2
    noseRelief=faceMap.b*skin*portraitLight;
  #endif
  float faceSun=smoothstep(-.051,.051,distanceToLight);
  #ifdef ATELIER_FACE
    float feather=max(.022,fwidth(distanceToLight));
    faceSun=smoothstep(-feather,feather,distanceToLight);
    band=mix(band,.10+.90*faceSun,skin);
  #else
  band=mix(band,.18+.80*faceSun,(.85-.15*portraitLight)*skin);
  #endif
`;
export const materialBands = /* glsl */ `
  float darkCloth=max(vWeave.g,vWeave.a);
  float metalTrim=vWeave.r;
  float row=skin>.26?(districtLevel<.77?7.:districtLevel<.93?6.:0.):hair>.32?1.:metalTrim>.48?4.:vWeave.b>.52?5.:darkCloth>.60?3.:2.;
  vec4 ramp=texture2D(illustrationLUT,vec2((1.+253.*clamp(.5+.48*nl,0.,1.))/256.,(row+.5)/8.));
  float diffuseBand=mix(.17+.81*smoothstep(-.63,.78,nl),band,skin);
  vec3 shade=mix(bounce*mix(vec3(1.),ramp.rgb,.36),daylight,.15);
  lit=paint*mix(shade,daylight,visibleKey*diffuseBand);
  if(skin>0.){
    float peach=4.*band*(1.-band);
    lit+=skin*paint*peach*vec3(.095,.031,.015);
    lit*=mix(vec3(1.),vec3(.91,.82,.84),skin*(1.-band));
    float jaw=smoothstep(.72,1.60,-face.y);
    float cheekSide=smoothstep(.72,1.85,abs(face.x));
    lit*=mix(vec3(1.),vec3(.90,.848,.85),skin*(.64*jaw+.30*cheekSide));
    #ifdef ATELIER_FACE
      lit*=mix(vec3(1.),vec3(.88,.75,.81),skin*(1.-band)*(.32+.68*portraitLight));
    #endif
    float blush=exp2(-4.*(abs(face.x)-.95)*(abs(face.x)-.95)-9.*(face.y+.54)*(face.y+.54));
    lit*=mix(vec3(1.),vec3(1.016,.978,.968),skin*blush);
  }
  // Head form spans many disconnected locks. Keep a broad shadow beneath
  // the crown even on pale hair, following the key around the scalp.
  if(hair>0.){
    float turn=smoothstep(-.63,.69,dot(lockNormal,key));
    lit*=mix(vec3(1.),vec3(.69,.65,.76),hair*.78*(1.-turn)*mix(1.,hairGrade.x,portraitLight));
    #if FIGHTER_DETAIL == 2
      float sideLocks=smoothstep(.84,1.50,abs(face.x))*smoothstep(.20,1.14,-face.y);
      lit*=mix(vec3(1.),vec3(.74,.73,.84),sideLocks*hair*hairGrade.z*portraitLight);
    #endif
  }
`;
export const fringeShade = /* glsl */ `
  // The boundary is anchored to the head, varies with the light side and is
  // softened across each lock. Painted ink and the actual strand pixels survive.
  float lockX=(face.x-.17*vFaceKey.x)/3.6+.5;
  float tip=texture2D(fringeStrip,vec2(clamp(lockX,.008,.992),.25)).r*1.51-.31;
  float browLine=max(.43+.23*(1.-smoothstep(.12,.70,abs(face.x))),tip-.026);
  float underLock=smoothstep(browLine-.15,browLine+.08,face.y)
    *(1.-smoothstep(browLine+.10,browLine+.22,face.y));
  float fringeShade=skin*lineMask*underLock*(1.-smoothstep(.75,1.48,abs(face.x)));
  #ifdef ATELIER_FACE
    lit*=mix(vec3(1.),vec3(.93,.81,.84),fringeShade);
  #else
    lit*=mix(vec3(1.),vec3(.978,.930,.922),fringeShade);
  #endif
`;
// Camera-space softboxes follow the face framing in every district. Pigment
// modulates the diffuse lights, so the SDF terminator and lash ink survive.
export const portraitStudio = /* glsl */ `
  if(portraitLight > .001){
    float keyBox=smoothstep(-.25,.92,dot(diffuseNormal,vec3(-.52,.55,.65)));
    float fillBox=smoothstep(-.45,.95,dot(diffuseNormal,vec3(.76,.12,.63)));
    float edgeBox=smoothstep(-.22,.7,dot(surfaceNormal,vec3(.74,.35,-.57)))*grazing;
    lit+=portraitLight*(1.-.42*hair*smoothstep(.45,.90,peak))*(paint*(.55+.45*band)*(.64*skin+.59*hair+.18)
      *(keyBox*vec3(.14,.085,.055)+fillBox*vec3(.033,.051,.078))
      +edgeBox*(.12+.63*hair+.16*skin)*vec3(.20,.099,.042));
    // Keep the cheeks smooth while the original nose planes turn through the softbox.
    float recess=1.-smoothstep(.12,.46,dot(normal,vec3(-.46,.67,.58)));
    lit*=mix(vec3(1.),vec3(.86,.76,.74),recess*noseRelief);
  }
`;
export const cornea = /* glsl */ `
  vec2 iris=vec2((abs(face.x)-1.)/.38,face.y/.31);
  float irisMask=(1.-smoothstep(.60,1.,dot(iris,iris)))*vHeadRegion.x*vHeadRegion.w
    *(1.-smoothstep(.25,.53,peak))*(1.-hair);
  vec2 opticUV=iris-.12*clamp(headGaze,vec2(-1.),vec2(1.));
  vec2 shine=opticUV-vec2(-.30*sign(face.x),.31);
  float aa=min(.12,fwidth(iris.x));
  float optic=1.-smoothstep(.018,.15+aa,length(shine*vec2(1.,1.34)));
  float glint=1.-smoothstep(.012,.097+aa,length(opticUV-vec2(.30*sign(face.x),-.28)));
  float crescent=(1.-smoothstep(.05,.22,abs(length(opticUV-vec2(0.,.12))-.70)))
    *smoothstep(.24,.63,-opticUV.y);
  lit*=1.-.085*irisMask*smoothstep(.12,.62,iris.y);
  // The lips are painted on a continuous mesh. Keep the interior inside
  // the actor's lip line as the two sides separate in the fierce pose.
  if(fierceAmount>.001 && mouthContour.z>0.){
    vec2 local=vec2(384.+146.*face.x,380.-148.*face.y)-mouthContour.xy;
    float u=local.x/mouthContour.z;
    float arch=max(0.,1.-u*u);
    float seam=local.y-mouthContour.w*local.x+3.*u*u;
    float opening=min(5.0,mouthContour.z*.115)*fierceAmount;
    float inside=(1.-smoothstep(opening*arch-.7,opening*arch+1.2,abs(seam)))
      *smoothstep(0.,.25,arch)*fierceAmount*skin;
    vec3 enamel=mix(vec3(.16,.049,.056),vec3(.32,.106,.11),smoothstep(-2.,5.,seam));
    lit=mix(lit,enamel,inside*.78);
  }
  #ifdef ATELIER_FACE
    // Keep the gold/blue/violet iris pigment, restoring a dark upper limbus
    // and a brighter lower pool under the two reflected windows.
    float pool=smoothstep(.04,.78,-iris.y);
    lit*=1.+irisMask*(.42*pool-.35*smoothstep(-.09,.59,iris.y));
    lit+=irisMask*portraitLight*(vec3(.41,.45,.50)*optic+vec3(.21,.30,.37)*glint
        +pool*crescent*(.045+.24*paint));
  #endif
  lit+=irisMask*(1.+portraitLight*(.42+.78*fierceAmount))*(vec3(.044,.067,.092)*crescent+
                 vec3(.16,.155,.15)*optic+vec3(.050,.066,.083)*glint);
`;
export const fibreLight = /* glsl */ `
  vec3 tangent=up-surfaceNormal*dot(up,surfaceNormal);
  tangent*=inversesqrt(max(.003,dot(tangent,tangent)));
  float th=dot(tangent,halfDir),nh=dot(surfaceNormal,halfDir);
  float primary=th+(.17+.025*strand)*nh;
  float silk=exp2(-20.*primary*primary);
  vec3 pearl=mix(vec3(1.,.85,.74),keyTint,.38);
  pearl*=mix(1.,hairGrade.y,portraitLight);
  lit+=hair*visibleKey*pearl*(.013+.13*paint)*silk*smoothstep(-.32,.73,spec);
  #if FIGHTER_DETAIL == 2
    float crown=dot(lockNormal,up)-(.42+.16*dot(key,up))+.018*strand;
    float arc=exp2(-31.*crown*crown)*smoothstep(-.06,.62,facing);
    #ifdef ATELIER_FACE
      // The shared crown normal joins disconnected locks. The half-vector
      // slides the shoulder across the locks as the head or key turns.
      float height=dot(lockNormal,up)-(.51+.17*dot(halfDir,up)+.09*dot(lockNormal,key));
      float forehead=face.y-.135*face.x*face.x;
      float sweep=.81+.20*dot(halfDir,up)+.12*dot(lockNormal,key);
      float frontal=1.-smoothstep(.063,.19,abs(forehead-sweep+.055*th));
      float ribbon=max(frontal, .63*(1.-smoothstep(.037,.135,abs(height+.054*th))));
      float edge=1.-smoothstep(.015,.051,abs(height+.062+.047*th));
      float coverage=hair*visibleKey*(.24+.76*smoothstep(-.08,.72,dot(lockNormal,eye)));
      lit+=coverage*pearl*((.042+.20*paint)*ribbon+(.012+.083*paint)*edge)*(.30+.70*portraitLight);
      lit+=hair*smoothstep(.39,.83,grazing)*(.025+.070*paint)*mix(vec3(.69,.77,1.),pearl,.44);
    #else
      lit+=hair*arc*visibleKey*pearl*(.010+.053*paint);
    #endif
  #endif
  lit+=hair*rim*vec3(.10,.058,.038)*smoothstep(-.2,.9,-dot(key,eye))*(.4+.6*paint);
`;
export const wardrobe = /* glsl */ `
  vec4 cloth=vWeave;
  vec3 reflected=reflect(-eye,surfaceNormal);
  if(cloth.r>.015){
    vec3 studio=texture2D(metalStudio,reflected.xy*.48+.5).rgb;
    vec3 metalTint=mix(vec3(.77,.87,1.),vec3(1.,.72,.34),smoothstep(.055,.22,paint.r-paint.b));
    float fill=dot(studio,vec3(.21,.72,.07));
    lit*=1.-.11*cloth.r*(1.-fill);
    lit+=cloth.r*metalTint*(studio*(.12+.15*visibleKey)+keyTint*visibleKey*
      (.07*smoothstep(.55,.90,spec)+.16*smoothstep(.83,.98,spec)));
  }
  #ifdef ATELIER_FACE
    // A folded satin band catches a long reflection. The parka's matte panels stay diffuse.
    float ribbonAxis=reflected.y+.40*reflected.x;
    float stripe=1.-smoothstep(.06,.24,abs(ribbonAxis-.29));
    lit+=cloth.b*stripe*(.028+.19*paint)*mix(vec3(.78,.74,1.),keyTint,.35);
  #endif
  // Charlie's sin(theta_h) lobe with a fixed artist-selected roughness,
  // bounded at grazing angles for stable single-sample toon highlights.
  float sin2=max(.0,1.-spec*spec);
  float sheen=sin2*sin2*grazing*(.35+.65*grazing);
  lit+=cloth.g*(.002+.027*sheen+.009*grazing*smoothstep(.32,.76,spec)*visibleKey)*mix(vec3(.48,.53,.85),rimDye,.35);
  lit+=cloth.a*(.005+.039*grazing*grazing)*vec3(.82,.58,.68);
  lit+=cloth.b*(.003+.049*smoothstep(.45,.88,spec)+.038*smoothstep(.77,.97,spec))*keyTint*visibleKey;
  lit+=cloth.b*rim*vec3(.022,.018,.023)*(1.-vCavity);
`;
let studioMap;
export function metalMatcap(){
  if(studioMap)return studioMap;
  const size=128, bytes=new Uint8Array(size*size*4);
  const step=(x,lo,hi)=>{const t=Math.min(1,Math.max(0,(x-lo)/(hi-lo)));return t*t*(3-2*t);};
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=2*(x+.5)/size-1,v=2*(y+.5)/size-1;
    const strip=v+.40*u, top=step(strip,.08,.23)*(1-step(strip,.49,.57));
    const blade=step(strip,.445,.472)*(1-step(strip,.505,.526));
    const ground=step(v-.24*u,-.86,-.68)*(1-step(v-.24*u,-.56,-.38));
    const i=4*(size*y+x);
    bytes.set([5+91*top+151*blade+49*ground,8+140*top+99*blade+42*ground,
      16+168*top+63*blade+57*ground,255],i);
  }
  studioMap=new DataTexture(bytes,size,size,RGBAFormat);
  studioMap.minFilter=studioMap.magFilter=LinearFilter;studioMap.needsUpdate=true;return studioMap;
}
