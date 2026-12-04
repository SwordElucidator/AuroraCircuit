import {paintedPortrait} from "./portrait-cast.js";
import { fighterPalettes } from "./fighter-colors.js";
import { specializePortrait } from "./portrait-surfaces.js";
import { illustrationRamp, fringeTexture, facialShadow, materialBands, fringeShade, portraitStudio, cornea, fibreLight, wardrobe, metalMatcap, portraitHairGrade } from "./portrait-lighting.js";
import { portraitFrame } from "./portrait-frame.js";
import { fighterContour } from "./fighter-ink.js";
import { animeShoulder } from "./anime-film.js";
import { bakeCavity } from "./cavity.js";
import { Color, Matrix4, MeshDepthMaterial, RGBADepthPacking, MeshToonMaterial, Uint8BufferAttribute, UniformsLib, UniformsUtils, Vector3, Vector4 } from "three";
import {mouthContours} from "./face-landmarks.js";
import { headFrame, addHeadRegion } from "./head-region.js";

const sayaFringe = /* glsl */ `
    #if defined(SAYA_FRINGE) && FIGHTER_DETAIL == 2 && !defined(PORTRAIT_BODY)
      vec2 browUV=fringeBind.xy;
      if(browUV.x>425. && browUV.x<635. && browUV.y>252. && browUV.y<374.){
        float x=browUV.x,y=browUV.y;
        float cheekDepth=.86-.00355*(x-450.)-.0075*(y-318.);
        float separation=fringeBind.z-cheekDepth;
        float lid=348.+.00125*(x-586.)*(x-586.);
        float edge=270.+77.*(1.-exp(-max(0.,x-450.)/67.));
        // This second sheet carries a duplicate print of the face. The cheek behind
        // the tapered lock is continuous at these coordinates in both model tiers.
        edge=max(edge,378.-108.*smoothstep(448.,469.,x));
        edge+=36.*smoothstep(595.,625.,x);
        if(separation>.24 && y>edge+3. && y<lid+10.)discard;
        float upper=mix(lid-2.,lid+7.,smoothstep(.22,.27,separation));
        float repairWeight=smoothstep(425.,441.,x)*(1.-smoothstep(623.,635.,x))
          *smoothstep(252.,267.,y)*(1.-smoothstep(upper-1.,upper+1.,y));
        if(separation>-.18 && repairWeight>.001){
          float brow=337.5+.00173*(x-576.)*(x-576.);
          float thickness=1.+2.5*max(0.,1.-abs((x-496.)/43.));
          float ink=(1.-smoothstep(thickness-.65,thickness+.65,abs(y-brow)))*smoothstep(462.,472.,x);
          float lock=smoothstep(.14,.20,separation);
          vec3 flesh=mix(vec3(.982,.617,.491),vec3(.151,.086,.074),ink*(1.-smoothstep(521.,547.,x)));
          paint=mix(paint,flesh,repairWeight*(1.-lock));
        }
      }
    #endif
`;

const opticalCoverage = /* glsl */ `
  #ifdef OPTICAL_VEIL
  float cloakEdge = 0.;
  if (veil > 0.) {
    float fresnel = 1.-abs(dot(normal,normalize(vViewPosition)));
    float scan = .5+.5*cos(vViewPosition.y*31.+veilPhase);
    cloakEdge = fresnel*fresnel*(.4+.6*scan);
    vec2 pixel = mod(floor(gl_FragCoord.xy), 4.);
    float cell = mod(pixel.x * 5. + pixel.y * 3. + 4. * mod(pixel.x + pixel.y, 2.), 16.);
    if ((cell + .5) / 16. < veil-.17*cloakEdge) discard;
  }
  #endif
`;
const formColour = /* glsl */ `
  #ifdef NIGHT_FORM
    // Charcoal midtones keep the face, coat folds and blade bevel readable.
    float charcoal=.004+.023*clamp(dot(lit,vec3(.2126,.7152,.0722)),0.,1.)+.018*rim;
    lit=mix(lit,charcoal*vec3(.78,.84,1.),nightForm);
  #endif
  #ifdef OPTICAL_VEIL
    lit += cloakEdge*vec3(.12,.86,1.18);
  #endif
`;

const shading = /* glsl */ `
  ${opticalCoverage}
  mediump vec3 paint= diffuseColor.rgb;
  mediump vec3 eye= normalize(vViewPosition);
  #if NUM_DIR_LIGHTS > 0
    vec3 key = directionalLights[0].direction;
    vec3 source = directionalLights[0].color;
  #else
    vec3 key = normalize(vec3(-.34, .7, .54));
    vec3 source = vec3(1.);
  #endif
  float visibleKey = 1.;

  mediump float peak= max(max(paint.r, paint.g), paint.b);
  mediump float skin= 0.;
  mediump float hair= 0.;
  mediump vec3 surfaceNormal= normal;
  mediump vec3 diffuseNormal= normal;
  mediump float circuitMask=0.;
  #ifdef FIGHTER_ATLAS
    // Compare the original linear atlas pigment with the signature hue. A coarse
    // mip rejects large flat coat linings that happen to use the same dye.
    float low=min(paint.r,min(paint.g,paint.b)), chroma=peak-low;
    #if FIGHTER_DETAIL > 0
      #if __VERSION__ >= 300
        vec2 circuitDx=dFdx(vMapUv)*16.,circuitDy=dFdy(vMapUv)*16.;
      #else
        vec3 localBase=diffuse*texture2D(map,vMapUv,4.).rgb;
      #endif
    #endif
    if(chroma>.17 && vHeadRegion.x<.99){
      vec3 miss=abs((paint-low)/chroma-circuitKey.rgb);
      float delta=max(miss.r,max(miss.g,miss.b));
      if(delta<.46){
        #if FIGHTER_DETAIL > 0
          #if __VERSION__ >= 300
            vec3 localBase=diffuse*textureGrad(map,vMapUv,circuitDx,circuitDy).rgb;
          #endif
          float localPeak=max(localBase.r,max(localBase.g,localBase.b));
          float detailGain=smoothstep(.012,.16,peak-localPeak);
        #else
          float detailGain=smoothstep(.33,.77,chroma);
        #endif
        circuitMask=(1.-smoothstep(.16,.46,delta))*smoothstep(.17,.42,chroma)
          *smoothstep(.31,.63,chroma/peak)*mix(circuitKey.w,1.,detailGain);
      }
    }
    skin = vHeadRegion.x * vHeadRegion.w;
    vec2 face = vec2((vHeadRegion.z - .5) / .22, (vHeadRegion.y - .5) * 4.);
    mediump float eyes= length(vec2((abs(face.x) - 1.) * 2., face.y * 3.5));
    mediump float lips= length(vec2(face.x * 2.2, (face.y + 1.) * 4.));
    mediump float lineMask= smoothstep(.62, 1.25, min(eyes, lips));
    hair = vHairShell.w * (1.-skin) * mix(1., lineMask, vHeadRegion.w);
    ${sayaFringe}
    mediump vec3 lockNormal= normalize(vHairShell.xyz);
    mediump float outward= smoothstep(-.78,.15,dot(normal,lockNormal));
    surfaceNormal = normalize(mix(normal, lockNormal, .74 * hair * outward));
    circuitMask *= (1.-vHeadRegion.x)*(1.-skin)*(1.-hair);
    diffuseNormal = normalize(mix(surfaceNormal, normalize(vFaceNormal), .99 * skin));

    // The close-up pigment has been repaired on the continuous bind surface.
    // Sample the native atlas once so unrelated islands cannot bleed across ink.
    if(lidAmount>.001 && skin>.005){
      vec2 chart = vec2(384.+146.*face.x,380.-148.*face.y);
      vec2 uvLid=(chart-vec2(112.,275.))/vec2(544.,192.);
      if(all(greaterThan(uvLid,vec2(0.))) && all(lessThan(uvLid,vec2(1.)))){
        vec4 closed=texture2D(fringeStrip,vec2(uvLid.x,.5+.5*uvLid.y));
        vec3 pigment=mix(closed.rgb/12.92,pow((closed.rgb+.055)/1.055,vec3(2.4)),step(vec3(.04045),closed.rgb));
        paint=mix(paint,pigment,closed.a*smoothstep(.15,.94,lidAmount)*smoothstep(.015,.6,skin));
      }
    }
    paint /= .80 + .20 * paint;
    mediump float grey= dot(paint, vec3(.2126, .7152, .0722));
    paint = max(vec3(0.), mix(vec3(grey), paint, 1.065));
  #endif
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow fieldShadow = directionalLightShadows[0];
    if (receiveShadow && skin < .995) visibleKey = getShadow(directionalShadowMap[0], fieldShadow.shadowMapSize,
      fieldShadow.shadowBias, fieldShadow.shadowRadius, vDirectionalShadowCoord[0]);
  #endif
  mediump float nl= dot(diffuseNormal, key);
  mediump float edge= min(.24, fwidth(nl)) * .55 + .10 * hair;
  mediump float band= smoothstep(-.08 - edge, .19 + edge, nl);
  band = mix(band, .18 + .82 * smoothstep(-.62, .60, nl), skin);
  #ifdef FIGHTER_ATLAS
    vec2 vFaceKey=headLight.xy;
    #if FIGHTER_DETAIL == 2
      mediump float noseRelief=0.;
    #endif
    if(skin>.004){ ${facialShadow} }
  #endif
  mediump float facing= clamp(dot(surfaceNormal, eye), 0., 1.);
  mediump vec3 ambient= vec3(.72);
  #if NUM_HEMI_LIGHTS > 0
    ambient = getHemisphereLightIrradiance(hemisphereLights[0], diffuseNormal);
  #endif
  mediump float energy= max(max(source.r, source.g), source.b);
  mediump vec3 keyTint= source / max(.001, energy);
  mediump vec3 shadow= mix(shadowDye, vec3(.99,.77,.75), skin);
  mediump vec3 bounce= shadow * (.48 + .57 * ambient);
  mediump vec3 daylight= (.91 + .105 * min(energy,3.)) * mix(vec3(1.), keyTint, .46 - .17 * skin);
  bounce *= mix(vec3(1.),districtTint,.50)*( .53+.47*districtLevel);
  daylight *= districtLevel*mix(vec3(1.),districtTint,.22+.14*skin);
  #ifdef FIGHTER_ATLAS
    visibleKey=mix(visibleKey,1.,max(min(1.,skin/.995),.67*hair));
    bounce=mix(bounce,mix(vec3(.65,.47,.48),vec3(.87,.67,.62),districtLevel),.82*skin);
    daylight=mix(daylight,mix(vec3(.84,.76,.78),vec3(1.08,.99,.95),districtLevel),.57*skin);
  #endif
  mediump vec3 lit= paint * mix(bounce, daylight, band * visibleKey);
  #ifdef FIGHTER_ATLAS
    ${materialBands}
    #if FIGHTER_DETAIL == 2
    if(skin>.004){ ${fringeShade} }
    #endif
  #endif
  lit += paint * (.060 * ambient);
  mediump vec3 halfDir= normalize(key + eye);
  mediump float spec= max(dot(surfaceNormal, halfDir), 0.);
  mediump float grazing= 1. - facing;
  mediump float rim= grazing * grazing * grazing;
  #ifdef FIGHTER_ATLAS
    // Filter strand frequency before any material-dependent branch.
    float strandPhase=6.283185*vMapUv.x*44.;
    mediump float strand=sin(strandPhase)*clamp(1.-fwidth(strandPhase)*.34,0.,1.);
    if(hair>.008){
      vec3 up=headUpView;
      ${fibreLight}
    }
    if(vHeadRegion.x<.99){
      float fabricShadow=(.037*vWeave.g+.045*vWeave.b)*(1.-smoothstep(.14,.49,peak));
      lit*=1.-fabricShadow*(.75+.25*vCavity);
      #if FIGHTER_DETAIL == 0
        lit+=vWeave.r*.18*smoothstep(.76,.91,spec)*keyTint+vWeave.g*(.004+.022*grazing*grazing)*rimDye
          +vWeave.b*.055*smoothstep(.60,.87,spec)*keyTint+vWeave.a*(.005+.035*grazing*grazing)*vec3(.82,.58,.68);
      #else
        ${wardrobe}
      #endif
    }
    #if FIGHTER_DETAIL == 2
    ${portraitStudio}
    ${cornea}
    #endif
    lit *= mix(vec3(1.),vec3(.87,.84,.89),vCavity*(1.-max(skin,.82*vHeadRegion.x))*(1.-.38*visibleKey*band));
    float lockBand=smoothstep(-.28,.26,nl)*(.35+.65*visibleKey);
    lit*=mix(vec3(1.),mix(vec3(.67,.65,.79),vec3(1.),lockBand),hair*.19);
    lit+=skin*paint*vec3(.13,.061,.035)*harborFill*(1.-band*visibleKey);
    #ifdef BODY_COMPLEXION
      // Neck and arms use the same warm fill as the cheeks, with their own
      // surface normals and no facial projection or eye highlights.
      vec3 bodyShadow=mix(vec3(.61,.44,.43),vec3(.85,.64,.59),districtLevel);
      vec3 bodyLight=mix(daylight,vec3(1.08,.99,.95)*districtLevel,.50);
      float bodyBand=(.23+.77*smoothstep(-.65,.63,nl))*mix(.63,1.,visibleKey);
      lit=mix(lit,paint*mix(bodyShadow,bodyLight,bodyBand),vHeadRegion.w);
    #else
      mediump float glove=(1.-smoothstep(0.,.025,vHeadRegion.x))*vHeadRegion.w*smoothstep(.20,.56,peak);
      lit+=glove*paint*vec3(.089,.055,.043);
    #endif
    lit += circuitMask*(.012+.28*circuit.rgb)*mix(.70,1.,smoothstep(.18,.82,peak))*circuit.w*(.72+.35*(1.-visibleKey*band));
    #ifdef ATELIER_FACE
      float neckPigment=smoothstep(.055,.21,paint.r-paint.b)*smoothstep(.28,.66,paint.r);
      lit*=mix(vec3(1.),vec3(.80,.61,.66),throatShade*neckPigment*(.64+.36*portraitLight));
    #endif
    #ifdef TRAVELER_EYES
    {
      // Atlas pixels belonging to the iris, masked per vertex to exclude hair.
      vec2 iris=(vMapUv-vec2(.6555,.9025))/vec2(.087,.091);
      float cornea=(1.-vHairShell.w)*(1.-smoothstep(.95,1.02,length(iris)));
      // Both native irises run in the same U direction, with one shared key reflection.
      vec2 glint=iris-vec2(-.33,-.35);
      float spot=length(glint/vec2(.139,.11));
      float pin=length((iris-vec2(.40,.42))/vec2(.063,.052));
      float aa=max(.08,fwidth(spot));
      float highlights=(1.-smoothstep(1.-aa,1.+aa,spot))+.64*(1.-smoothstep(.62,1.38,pin));
      vec3 pigment=paint*mix(vec3(.91,.80,.76),vec3(1.26,1.10,.98),smoothstep(-.3,.88,iris.y));
      lit=mix(lit,mix(pigment,vec3(1.15,1.09,.94),clamp(highlights,0.,1.)),cornea);
    }
    #endif
    lit += skin * .009 * pow(max(dot(diffuseNormal, halfDir),0.), 6.) * keyTint * visibleKey;
  #else
    // Elongate the key reflection along the mounted blade or barrel.
    float axial=dot(toolAxis,halfDir)-dot(toolAxis,normal)*spec;
    float bladeLobe=spec*spec+.66*axial*axial;
    float aa=min(.07,fwidth(bladeLobe));
    float bevel=smoothstep(.82-aa,.94+aa,bladeLobe);
    lit+=keyTint*visibleKey*band*((.055+.13*paint)*smoothstep(.40,.83,bladeLobe)+(.30+.24*paint)*bevel);
    vec3 film=mix(vec3(.28,.75,.98),vec3(.76,.49,.94),smoothstep(-.48,.62,dot(toolAxis,eye)));
    vec3 reflected=reflect(-eye,normal);
    float studioY=reflected.y+.38*reflected.x;
    float softbox=smoothstep(-.25,.02,studioY)*(1.-smoothstep(.30,.47,studioY));
    float bladeEdge=smoothstep(.25,.30,studioY)*(1.-smoothstep(.35,.40,studioY));
    lit*=.83+.17*softbox;
    lit+=rim*film*(.083+.10*bevel)+(.06+.13*paint)*softbox*vec3(.48,.79,1.)
        +bladeEdge*vec3(.24,.28,.30);
    #ifdef BAKED_WEAPON
      float channel=smoothstep(.12,.43,min(paint.g,paint.b)-paint.r)*smoothstep(.30,.68,peak);
      lit+=channel*circuit.w*paint*.50;
    #endif
    #ifdef ENVMAP_TYPE_CUBE_UV
      vec3 ray = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
      vec3 reflection = textureCubeUV(envMap, ray, .30).rgb * 4.;
      lit += reflection * (.028 + .16 * paint + .22 * rim);
    #endif
  #endif
  
  mediump float keySide=smoothstep(-.30,.59,nl);
  mediump vec3 edgeTint=mix(mix(districtTint,rimDye,.27),keyTint,keySide);
  float openEdge=1.;
  #ifdef FIGHTER_ATLAS
    openEdge=(1.-.58*vCavity)*(1.-.84*skin);
  #endif
  edgeTint=mix(vec3(1.,.84,.75),edgeTint,.38);
  lit+=grazing*grazing*openEdge*(.019+.047*paint)*edgeTint*(.54+.46*keySide);
  ${fighterContour}
  #if NUM_POINT_LIGHTS > 0
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
      if(all(equal(pointLights[i].color,vec3(0.))))continue;
      IncidentLight lamp;
      getPointLightInfo(pointLights[i], -vViewPosition, lamp);
      if(!lamp.visible)continue;
      float wrap = smoothstep(-.22, .72, dot(diffuseNormal, lamp.direction));
      vec3 lampTint=lamp.color/(vec3(1.)+lamp.color);
      float pointSpec=max(0.,dot(surfaceNormal,normalize(eye+lamp.direction)));
      float gloss=.72;
      #ifdef FIGHTER_ATLAS
        gloss=(.53*vWeave.r+.16*vWeave.b+.07*hair+.14*circuitMask)*(1.-skin);
      #endif
      float lobe=pointSpec*pointSpec; lobe*=lobe; lobe*=lobe;
      lit+=lampTint*(.40*paint*wrap+gloss*wrap*lobe*(.13+.74*lobe*lobe));
    }
  #endif
  lit += totalEmissiveRadiance;
  lit = mix(lit,skillRim.rgb*(.78+.46*peak),skillRim.a*pow(grazing,1.9));
  lit = mix(lit, stateTint.rgb * (.52 + .44 * peak) + .16 * paint, stateTint.a);
  ${formColour}
  outgoingLight = animeShoulder(lit);
`;

// During the frozen EX cut the studio key is the only moving light. The near
// mesh retains its UV, face coverage, material IDs and animated eyelid/iris.
const awakeningShading = /* glsl */ `
  ${opticalCoverage}
  vec3 paint=diffuseColor.rgb;
  vec3 eye=normalize(vViewPosition);
  #if NUM_DIR_LIGHTS > 0
    vec3 key=directionalLights[0].direction;
  #else
    vec3 key=normalize(vec3(-.34,.70,.54));
  #endif
  vec3 halfDir=normalize(key+eye);
  float peak=max(paint.r,max(paint.g,paint.b));
  float skin=vHeadRegion.x*vHeadRegion.w;
  vec2 face=vec2((vHeadRegion.z-.5)/.22,(vHeadRegion.y-.5)*4.);
  float hair=vHairShell.w*(1.-skin);
  ${sayaFringe}
  vec3 n=normalize(mix(normal,normalize(vHairShell.xyz),hair*.71));
  vec3 faceN=normalize(mix(n,vFaceNormal,skin*.90));
  float ndl=dot(faceN,key);
  float band=mix(.54+.28*smoothstep(-.65,.80,ndl),smoothstep(-.20,.32,ndl),max(skin,hair));
  float noseRelief=0.;
  if(skin>.01){ ${facialShadow} }
  vec3 shadow=mix(vec3(.50,.49,.66)*districtTint,vec3(.79,.59,.62),skin);
  vec3 light=mix(vec3(1.06,1.03,1.)*mix(vec3(1.),districtTint,.20),vec3(1.10,1.02,.98),skin);
  paint/=.80+.20*paint;
  vec3 lit=paint*mix(shadow,light,.15+.85*band)*(.83+.17*districtLevel);
  float grazing=1.-clamp(dot(n,eye),0.,1.);
  float rim=grazing*grazing;
  #ifndef PORTRAIT_BODY
    if(skin>.01){
      float fringe=texture2D(fringeStrip,vec2(clamp(.5+(face.x-.17*headLight.x)/3.6,.008,.992),.25)).r*1.51-.31;
      float boundary=max(.44,fringe-.026);
      float shade=smoothstep(boundary-.14,boundary+.04,face.y)*(1.-smoothstep(boundary+.10,boundary+.23,face.y));
      lit*=mix(vec3(1.),vec3(.94,.82,.84),skin*shade*(1.-smoothstep(.8,1.55,abs(face.x))));
      lit*=mix(vec3(1.),vec3(.90,.80,.80),noseRelief*(1.-smoothstep(.13,.44,dot(normal,vec3(-.46,.67,.58)))));
    }
    if(hair>.008){
      vec3 shell=normalize(vHairShell.xyz);
      float ribbon=face.y-.135*face.x*face.x-.81-.20*dot(halfDir,headUpView)-.12*dot(shell,key);
      float grain=dot(halfDir,headUpView)-dot(halfDir,n)*dot(n,headUpView);
      float arc=1.-smoothstep(.055,.21,abs(ribbon+.06*grain));
      float lobe=1.-smoothstep(.10,.44,abs(grain+.14*dot(n,halfDir)));
      lit+=hair*((.047+.22*paint)*arc+(.013+.09*paint)*lobe)*vec3(1.,.84,.76);
      lit+=hair*rim*(.04+.08*paint)*vec3(.72,.79,1.);
    }
    ${cornea}
  #endif
  float spec=max(dot(n,halfDir),0.);
  vec3 ray=reflect(-eye,n);
  #ifndef NO_TRIM
    if(vWeave.r>.01){
      vec3 studio=texture2D(metalStudio,ray.xy*.48+.5).rgb;
      lit+=vWeave.r*(.25*studio+.14*smoothstep(.81,.95,spec))*mix(vec3(.87,.91,1.),vec3(1.,.78,.44),smoothstep(.04,.19,paint.r-paint.b));
    }
    lit+=vWeave.b*(.018+.14*(1.-smoothstep(.06,.24,abs(ray.y+.4*ray.x-.29))))*vec3(.91,.84,1.);
    lit+=vWeave.g*rim*.018+vWeave.a*rim*.024;
  #endif
  float throat=throatShade*smoothstep(.055,.21,paint.r-paint.b)*smoothstep(.28,.66,paint.r);
  lit*=mix(vec3(1.),vec3(.80,.61,.66),throat);
  lit*=1.-.105*vCavity*(1.-skin);
  lit+=rim*(.020+.038*paint)*rimDye;
  lit=mix(lit,skillRim.rgb,skillRim.a*rim);
  lit=mix(lit,stateTint.rgb*(.52+.44*peak)+.16*paint,stateTint.a);
  ${formColour}
  outgoingLight=animeShoulder(lit);
`;

const grades={
  polar_dock:[0x9ab2e0,.66],solar_kiln:[0xffbd99,.87],prism_relay:[0xaeb2eb,.72],
  lunar_velodrome:[0xf9c8be,.89],cloud_harvest:[0xe4efff,1.02],tidal_lock:[0xddf8ff,1.03],
  dune_array:[0xffdfb5,.99],verdant_vault:[0xf8dce4,.96]
};
export function fighterPalette(def = {}, district) {
  const [tint,level]=grades[district]??[0xffffff,1];
  const shadow = new Color(.67, .69, .80);
  const rim = new Color(1, .96, .90);
  if (def.npr_shadow_tint) shadow.lerp(new Color().fromArray(def.npr_shadow_tint), .22);
  if (def.npr_rim_color) rim.fromArray(def.npr_rim_color);
  const style=fighterPalettes[def.character_id];
  const dye=new Color(style?.circuit ?? "#56ddea");
  const pigment=style?.circuitPaint?new Color(style.circuitPaint):dye;
  const lo=Math.min(pigment.r,pigment.g,pigment.b);
  const span=Math.max(.001,Math.max(pigment.r,pigment.g,pigment.b)-lo);
  return {
    circuit:{value:new Vector4(dye.r,dye.g,dye.b,1)},
    circuitKey:{value:new Vector4((pigment.r-lo)/span,(pigment.g-lo)/span,(pigment.b-lo)/span,style?.solidCircuit??.07)},
    portraitLight:{value:0},
    harborFill:{value:district==="polar_dock"?1:0},districtTint:{value:new Color(tint)},districtLevel:{value:level},
    shadowDye: { value: shadow },
    veil: { value: 0 },
    ...(def.character_id==="dual_k" && {nightForm:{value:0}}),
    ...(def.character_id==="chloe" && {veilPhase:{value:0}}),
    rimDye: { value: rim },
    stateTint: { value: new Vector4(0, 0, 0, 0) },
    skillRim: { value: new Vector4(0, 0, 0, 0) },
  };
}

function dress(material, palette, frame, id, orientation) {
  if (palette.veilPhase) material.defines.OPTICAL_VEIL=1;
  if (palette.nightForm) material.defines.NIGHT_FORM=1;
  material.extensions = { derivatives: true };
  const prepare=material.onBeforeCompile;
  material.onBeforeCompile = (shader,renderer) => {
    prepare.call(material,shader,renderer);
    Object.assign(shader.uniforms, palette);
    // The illustration shader evaluates its own direct and indirect lighting.
    shader.fragmentShader = shader.fragmentShader
      .replace(/#include <(?:lights_toon_fragment|lights_fragment_begin|lights_fragment_maps|lights_fragment_end|aomap_fragment)>/g, "")
      .replace("vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;", "vec3 outgoingLight;");
    if(material.defines.EX_STATIC_MORPH){
      shader.vertexShader=shader.vertexShader.replace(/#include <(morphtarget_vertex|morphnormal_vertex)>/g,"");
    }
    shader.vertexShader=shader.vertexShader.replace("#include <skinning_vertex>", `
      #ifdef USE_SKINNING
        transformed=(skinMatrix*vec4(transformed,1.)).xyz;
      #endif`);
    if(material.defines.HERO_PALETTE){
      shader.vertexShader=shader.vertexShader.replace("#include <skinning_pars_vertex>", `
        uniform mat4 heroPalette[HERO_PALETTE];
        mat4 getBoneMatrix(float i){return heroPalette[int(i)];}
      `);
    }
    if (material.envMap) {
      Object.assign(shader.uniforms, UniformsUtils.clone(UniformsLib.envmap));
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `
        #include <common>
        #include <envmap_common_pars_fragment>
        #include <cube_uv_reflection_fragment>
      `);
    }
    if (material.defines.FIGHTER_ATLAS) {
      Object.assign(shader.uniforms,orientation);
      if(material.portraitPlate){
        shader.uniforms.portraitPlate={value:material.portraitPlate};
        shader.uniforms.plateScale={value:1/frame.width};
        const rect=material.userData.portraitPlateRect;
        shader.uniforms.plateRect={value:rect
          ? new Vector4(rect[0],rect[1],1/rect[2],1/rect[3])
          : new Vector4(0,0,1/768,1/768)};
        shader.uniforms.plateMax={value:rect ? new Vector3(.985,.983,.024) : new Vector3(.85,.755,.055)};
        shader.vertexShader=`
          #ifdef PORTRAIT_PLATE
          varying highp vec3 plateBind;
          uniform float plateScale;
          uniform vec4 plateRect;
          #endif
        `+shader.vertexShader.replace("#include <begin_vertex>", `
          #include <begin_vertex>
          #ifdef PORTRAIT_PLATE
          vec3 plateLocal=position-jawPlane.xyz;
          plateBind=vec3((vec2(384.5+146.*dot(plateLocal,faceRight)*plateScale,
                               380.5-148.*dot(plateLocal,faceUp)*jawPlane.w)-plateRect.xy)*plateRect.zw,
                         dot(plateLocal,cross(faceRight,faceUp))*plateScale);
          #endif
        `);
        shader.fragmentShader=`
          #ifdef PORTRAIT_PLATE
          varying highp vec3 plateBind;
          uniform sampler2D portraitPlate;
          uniform vec3 plateMax;
          #endif
        `+shader.fragmentShader.replace("#include <map_fragment>", `
          #ifdef PORTRAIT_PLATE
          // Sample the atlas on the complete quad. Conditional fetches showed
          // dotted lines where the face and fringe coverage met on Metal.
          vec4 pigment=texture2D(map,vMapUv);
          vec2 nearEdge=min(plateBind.xy-vec2(.025),plateMax.xy-plateBind.xy);
          float coverage=smoothstep(0.,plateMax.z,min(nearEdge.x,nearEdge.y))*smoothstep(.18,.75,vHeadRegion.x);
          vec2 plateDx=dFdx(plateBind.xy),plateDy=dFdy(plateBind.xy);
          if(coverage>0.){
            vec4 plate=textureGrad(portraitPlate,plateBind.xy,plateDx,plateDy);
            // Front depth keeps the left fringe in front of the eye as the rig turns.
            float frontDepth=(plate.a*255.-1.)*(4./254.)-1.5;
            float visible=coverage*(1.-smoothstep(.033,.105,abs(frontDepth-plateBind.z)))*smoothstep(.03,.18,plate.a);
            pigment.rgb=mix(pigment.rgb,plate.rgb,visible);
          }
          diffuseColor*=pigment;
          #else
          #include <map_fragment>
          #endif
        `);
      }
      shader.uniforms.metalStudio={value:metalMatcap()};
      shader.uniforms.mouthContour={value:new Vector4(...(mouthContours[id]??[384,526,0,0]))};
      shader.uniforms.fringeStrip={value:fringeTexture(id)};
      shader.uniforms.hairGrade={value:portraitHairGrade(id)};
      shader.uniforms.illustrationLUT={value:illustrationRamp()};
      if(material.defines.SAYA_FRINGE)shader.uniforms.eyeScale={value:1/frame.width};
      if(frame)shader.uniforms.jawPlane={value:new Vector4(frame.center.x,frame.center.y,frame.center.z,1/frame.height)};
      shader.uniforms.faceRight = {value: frame?.across ?? new Vector3(1,0,0)};
      shader.uniforms.faceUp = {value: frame?.up ?? new Vector3(0,1,0)};
      shader.vertexShader = `
        #if defined(PORTRAIT_STILL) || defined(EX_PACKED_STATIC)
          #undef USE_MORPHTARGETS
          #undef USE_MORPHNORMALS
          #undef USE_MORPHCOLORS
        #endif
        attribute vec4 headRegion, hairShell;
        #ifdef COMPACT_GARMENT
          attribute vec4 garmentAO;
        #else
          attribute vec4 weave; attribute float cavity;
        #endif
        uniform vec3 faceRight, faceUp;
        #ifdef ATELIER_FACE
          #ifdef SAYA_FRINGE
            uniform float eyeScale;
            varying highp vec3 fringeBind;
          #endif
          uniform vec4 jawPlane;
          varying mediump float throatShade;
        #endif
        #ifdef PORTRAIT_BODY
        varying mediump float gloveWeight;
        #define vHeadRegion vec4(0.,0.,0.,gloveWeight)
        #define vHairShell vec4(0.,0.,1.,0.)
        #else
        varying mediump vec4 vHeadRegion,vHairShell;
        #endif
        varying mediump float vCavity;
        #ifdef PORTRAIT_BODY
        #define vFaceNormal vec3(0.,0.,1.)
        #else
        varying mediump vec3 vFaceNormal;
        #endif
        #ifdef NO_TRIM
        #define vWeave vec4(0.)
        #elif defined(ONLY_METAL)
        varying mediump float metallicThread;
        #define vWeave vec4(metallicThread,0.,0.,0.)
        #else
        varying mediump vec4 vWeave;
        #endif

      ` + shader.vertexShader.replace("#include <skinnormal_vertex>", `
        #include <skinnormal_vertex>
        #ifdef ATELIER_FACE
          vec3 jawLocal=(position-jawPlane.xyz)*jawPlane.w;
          #ifdef SAYA_FRINGE
            vec3 local=position-jawPlane.xyz;
            fringeBind=vec3(384.+146.*dot(local,faceRight)*eyeScale,380.-148.*dot(jawLocal,faceUp),
                            dot(local,cross(faceRight,faceUp))*eyeScale);
          #endif
          float neck=-dot(jawLocal,faceUp), side=abs(dot(jawLocal,faceRight));
          throatShade=smoothstep(1.26,1.61,neck)*(1.-smoothstep(2.08,2.87,neck))*(1.-smoothstep(.82,1.42,side));
        #endif
        mat3 headToView = normalMatrix;
        #ifdef USE_SKINNING
          headToView *= mat3(skinMatrix);
        #endif
        #ifdef PORTRAIT_BODY
          gloveWeight=headRegion.w;
        #else
          vHeadRegion=headRegion;
        #endif
        #ifdef COMPACT_GARMENT
          float packedAO=floor(garmentAO.a*255.+.5);
          vCavity=floor(packedAO/16.)/15.;
          vWeave=vec4(garmentAO.rgb,mod(packedAO,16.)/15.);
        #else
          vCavity=cavity;
          #ifndef NO_TRIM
            #ifdef ONLY_METAL
              metallicThread=weave.r;
            #else
              vWeave=weave;
            #endif
          #endif
        #endif
        #ifndef PORTRAIT_BODY
        vHairShell = vec4(normalize(headToView * (hairShell.xyz * 2. - 1.)), hairShell.w);
        vec3 smoothFace = cross(faceRight,faceUp) + faceRight * (headRegion.z-.5)*2.9
                        + faceUp * (headRegion.y-.5)*1.85;
        vFaceNormal = normalize(headToView * smoothFace);
        #endif

      `);
    }
    if(material.defines.HERO_PALETTE){
      shader.vertexShader=shader.vertexShader.replace("#include <skinnormal_vertex>", `#ifdef USE_SKINNING
        #ifdef PORTRAIT_RIGID
        mat4 skinMatrix=boneMatX;
        #else
        mat4 skinMatrix=boneMatX*skinWeight.x;
        if(skinWeight.y>0.)skinMatrix+=boneMatY*skinWeight.y;
        if(skinWeight.z>0.)skinMatrix+=boneMatZ*skinWeight.z;
        if(skinWeight.w>0.)skinMatrix+=boneMatW*skinWeight.w;
        #endif
        objectNormal=mat3(skinMatrix)*objectNormal;
        #ifdef USE_TANGENT
          objectTangent=mat3(skinMatrix)*objectTangent;
        #endif
        #endif`);
    }
    if(!material.defines.FIGHTER_ATLAS){
      shader.vertexShader="varying mediump vec3 toolAxis;\n"+shader.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\ntoolAxis=normalize(modelViewMatrix[1].xyz);");
    }
    shader.fragmentShader = `
      #ifndef FIGHTER_ATLAS
      varying mediump vec3 toolAxis;
      #endif
      uniform vec4 circuit,circuitKey;
      ${animeShoulder}
      uniform sampler2D illustrationLUT,fringeStrip,metalStudio;
      uniform vec3 hairGrade;
      #ifdef SAYA_FRINGE
        varying highp vec3 fringeBind;
      #endif
      #ifdef ATELIER_FACE
        varying mediump float throatShade;
      #endif
      uniform float portraitLight,fierceAmount,lidAmount;uniform vec4 mouthContour;uniform vec2 headGaze;uniform vec3 headUpView,headLight;uniform float harborFill;
      uniform float veil, veilPhase;
      uniform vec3 shadowDye, rimDye,districtTint; uniform float districtLevel;
      uniform vec4 stateTint, skillRim;
      #ifdef NIGHT_FORM
      uniform float nightForm;
      #endif
      #ifdef FIGHTER_ATLAS
        #ifdef PORTRAIT_BODY
        varying mediump float gloveWeight;
        #define vHeadRegion vec4(0.,0.,0.,gloveWeight)
        #define vHairShell vec4(0.,0.,1.,0.)
        #else
        varying mediump vec4 vHeadRegion,vHairShell;
        #endif
        varying mediump float vCavity;
        #ifdef PORTRAIT_BODY
        #define vFaceNormal vec3(0.,0.,1.)
        #else
        varying mediump vec3 vFaceNormal;
        #endif
        #ifdef NO_TRIM
        #define vWeave vec4(0.)
        #elif defined(ONLY_METAL)
        varying mediump float metallicThread;
        #define vWeave vec4(metallicThread,0.,0.,0.)
        #else
        varying mediump vec4 vWeave;
        #endif

      #endif
    ` + shader.fragmentShader.replace("#include <opaque_fragment>", "\n#ifdef EX_STUDIO\n" + awakeningShading + "\n#else\n" + shading + "\n#endif\n#include <opaque_fragment>");
  };
  material.customProgramCacheKey = () => "fighter-illustration";
}

export function dressHuman(mesh, palette, anisotropy, id, owner) {
  const frame = headFrame(id);
  if(!mesh.geometry.hasAttribute("headRegion") || !mesh.geometry.hasAttribute("hairShell"))
    addHeadRegion(mesh.geometry,mesh.skeleton.bones.map(b=>b.name),frame,id);
  bakeCavity(mesh.geometry);
  const source = mesh.material;
  mesh.material = new MeshToonMaterial({
    map: source.map,
    color: source.color,
    side: source.side,
  });
  mesh.material.map.anisotropy = anisotropy;
  if(source.portraitPlate){
    mesh.material.portraitPlate=source.portraitPlate;
    mesh.material.userData.portraitPlateRect=source.userData.portraitPlateRect;
  }
  mesh.material.defines.FIGHTER_ATLAS = 1;
  if(id==="gi_lumine" && mesh.geometry.userData.illustrationRegion==="hair")mesh.material.defines.TRAVELER_EYES=1;
  if(mesh.geometry.userData.illustrationRegion==="outfit")mesh.material.defines.BODY_COMPLEXION=1;
  if(id==="rin")mesh.material.defines.SAYA_FRINGE=1;
  if(paintedPortrait(id))mesh.material.defines.ATELIER_FACE=1;
  if(owner && (!owner.renderer.capabilities.isWebGL2 || owner.renderer.capabilities.maxAttributes<9)){
    const g=mesh.geometry;
    if(!g.hasAttribute("garmentAO")){
      const ao=g.attributes.cavity,style=g.attributes.weave;
      const data=new Uint8Array(ao.count*4);
      if(style)data.set(style.array);
      for(let i=0;i<ao.count;i++)data[4*i+3]=Math.round(ao.getX(i)*15)*16+Math.round(data[4*i+3]/17);
      g.setAttribute("garmentAO",new Uint8BufferAttribute(data,4,true));
    }
    mesh.material.defines.COMPACT_GARMENT=1;
  }
  mesh.material.defaultAttributeValues={weave:[0,0,0,0]};
  mesh.material.defines.FIGHTER_DETAIL=2;
  const orientation=portraitFrame(mesh,frame,owner), rig=mesh.skeleton;
  // Leave uniform space for transforms, clipping, lights, and shadow matrices.
  if(rig && rig.bones.length<=60 && owner?.renderer.capabilities.isWebGL2
      && owner.renderer.capabilities.maxVertexUniforms>=4*rig.bones.length+64){
    mesh.material.defines.HERO_PALETTE=rig.bones.length;
    // Conjugate each bone once in object space. Linear blend weights commute
    // with these two matrix products for positions, normals and shadow casters.
    const local=new Matrix4(),matrices=new Float32Array(rig.bones.length*16);
    let lastPose=-1;
    const bones=orientation.heroPalette={get value(){
      if(lastPose!==owner.poseSerial){
        lastPose=owner.poseSerial;
        for(let i=0;i<rig.bones.length;i++){
          local.fromArray(rig.boneMatrices,i*16).premultiply(mesh.bindMatrixInverse).multiply(mesh.bindMatrix);
          local.toArray(matrices,i*16);
        }
      }
      return matrices;
    }};
    if(!mesh.customDepthMaterial){
      const depth=new MeshDepthMaterial({depthPacking:RGBADepthPacking});
      depth.onBeforeCompile=shader=>{
        shader.vertexShader=shader.vertexShader.replace("#include <skinning_vertex>", `#ifdef USE_SKINNING
          vec4 v=vec4(transformed,1.);
          transformed=((boneMatX*v)*skinWeight.x+(boneMatY*v)*skinWeight.y+
                       (boneMatZ*v)*skinWeight.z+(boneMatW*v)*skinWeight.w).xyz;
          #endif`);
        shader.uniforms.depthBones=bones;
        shader.vertexShader=shader.vertexShader.replace("#include <skinning_pars_vertex>", `
          uniform mat4 depthBones[${rig.bones.length}];
          mat4 getBoneMatrix(float i){return depthBones[int(i)];}`);
      };
      depth.customProgramCacheKey=()=>"fighter-shadow-palette-"+rig.bones.length;
      mesh.customDepthMaterial=depth;
    }
  }
  dress(mesh.material,palette,frame,id,orientation);
  if(owner && mesh.material.defines.HERO_PALETTE)specializePortrait(mesh,owner.renderer);
}

// Keep Iron Angel's baked PBR maps. Only the state overlay is per combatant.
export function dressArmour(mesh, palette, anisotropy) {
  const material = mesh.material = mesh.material.clone();
  palette.ironEmission ??= {value:new Color(0xff334c)};
  palette.ironFocus ??= {value:0};
  palette.ironClose ??= {value:0};
  material.map.anisotropy = anisotropy;
  material.envMapIntensity=3.0; material.roughness*=.92; material.emissiveIntensity=2.2; bakeCavity(mesh.geometry);
  const rough=material.roughnessMap,metal=material.metalnessMap;
  const sameUv=(a,b)=>a && b && a.channel===b.channel &&
    a.offset.equals(b.offset) && a.repeat.equals(b.repeat) && a.center.equals(b.center) &&
    a.rotation===b.rotation && a.matrix.equals(b.matrix);
  const packed=rough && metal && rough.source===metal.source && sameUv(rough,metal);
  const oneUv=[rough,metal,material.normalMap,material.emissiveMap].every(tex=>sameUv(material.map,tex));

  material.onBeforeCompile = shader => {
    // Bind-space coordinates stay on the lens during turning and hit flinches.
    shader.vertexShader="attribute float cavity; varying mediump vec3 armourFinish; varying highp vec3 shellPoint;\n"+shader.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
      shellPoint=(position-vec3(0.,1.785,-.010))*8.;
      vec3 lens=position-vec3(0.,1.785,.1198);
      float glass=(1.-smoothstep(.020,.030,length(lens.xy)))*(1.-smoothstep(.015,.030,abs(lens.z)));
      float glint=1.-smoothstep(.003,.014,length(lens.xy-vec2(-.005,.006)));
      armourFinish=vec3(cavity,glass,glint*glass);`);
    shader.fragmentShader="varying mediump vec3 armourFinish; varying highp vec3 shellPoint;\n#define vCavity armourFinish.x\n"+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      vec3 p=shellPoint;
      float dome=(1.-smoothstep(1.03,1.19,length(p*vec3(.94,1.03,1.01))));
      float optic=1.-smoothstep(.279,.324,length(p.xy));
      optic*=smoothstep(.67,.85,p.z);
      float shell=dome*(1.-optic);
      float side=abs(p.x);
      float seam=p.y-(-.36+.16*side+.19*smoothstep(.36,.65,side));
      float aa=clamp(fwidth(seam),.002,.035);
      float groove=1.-smoothstep(.010,.016+aa,abs(seam));
      float lip=1.-smoothstep(.008,.018+aa,abs(seam+.025));
      float vent=length(vec2((side-.51)*.70,(p.y-.43)+.36*(side-.51)));
      float notch=(1.-smoothstep(.043,.051+aa,vent))*smoothstep(.15,.48,p.z);
      float lower=1.-smoothstep(-.016,.016,seam);
      vec3 pearl=mix(vec3(.69,.74,.80),vec3(.41,.52,.64),lower*.80);
      pearl=mix(pearl,vec3(.065,.091,.13),max(.80*groove,notch));
      pearl+=lip*vec3(.085,.09,.099);
      diffuseColor.rgb=mix(diffuseColor.rgb,pearl,.985*shell);
      vec3 bindPos=p*.125+vec3(0.,1.785,-.010);
      float span=abs(bindPos.x);
      float chest=(1.-smoothstep(.19,.245,span))*smoothstep(1.31,1.39,bindPos.y)*(1.-smoothstep(1.62,1.69,bindPos.y));
      float coreDist=length((bindPos.xy-vec2(0.,1.49))*vec2(1.,1.09));
      chest*=smoothstep(.076,.110,coreDist);
      float pauldron=smoothstep(.219,.29,span)*(1.-smoothstep(.51,.64,span))*
        smoothstep(1.40,1.48,bindPos.y)*(1.-smoothstep(1.69,1.79,bindPos.y));
      float shellwork=max(chest,pauldron)*smoothstep(-.12,-.025,bindPos.z);
      float seamDistance=bindPos.y-(1.55+.25*span);
      float partLine=(1.-smoothstep(.001,.0035+fwidth(seamDistance),abs(seamDistance)))*pauldron;
      vec3 panelCoat=mix(vec3(.55,.62,.72),vec3(.77,.80,.83),smoothstep(1.39,1.63,bindPos.y));
      float collarGroove=chest*(1.-smoothstep(.0013,.0039,abs(coreDist-.113)));
      panelCoat*=1.-.56*max(collarGroove,partLine);
      float bevelLight=pauldron*(1.-smoothstep(.0011,.0032,abs(seamDistance+.003)));
      panelCoat+=bevelLight*vec3(.08,.085,.092);
      diffuseColor.rgb=mix(diffuseColor.rgb,panelCoat,shellwork*.96);
      bool machined=vMapUv.x>8.;
      if(machined)diffuseColor.rgb=vec3(.16,.18,.21);
    `).replace("#include <normal_fragment_maps>",`
      vec3 shellNormal=normal;
      #include <normal_fragment_maps>
      normal=normalize(mix(normal,shellNormal,machined?1.:max(.94*shell,.85*shellwork)));
    `).replace("#include <roughnessmap_fragment>",`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,.32,max(shell,shellwork));
    `);
    // The armour atlas applies the same KHR_texture_transform to all maps.
    // Reuse the interpolated coordinates while keeping the generic UV path.
    if(oneUv)shader.fragmentShader=shader.fragmentShader.replace("#include <uv_pars_fragment>", `
      #include <uv_pars_fragment>
      #define vNormalMapUv vMapUv
      #define vEmissiveMapUv vMapUv
      #define vRoughnessMapUv vMapUv
      #define vMetalnessMapUv vMapUv
    `);
    // The GLB stores roughness in G and metalness in B of the same atlas.
    if(packed)shader.fragmentShader=shader.fragmentShader.replace("#include <metalnessmap_fragment>",
      "float metalnessFactor = mix(metalness * texelRoughness.b,.47,max(shell,shellwork));");
    // The arena keeps slots for transient lights. Three marks zero irradiance
    // invisible before the BRDF, including points beyond their cutoff distance.
    shader.fragmentShader=shader.fragmentShader.replace("#include <lights_physical_pars_fragment>", `
      #include <lights_physical_pars_fragment>
      #undef RE_Direct
      #define RE_Direct(light,pos,n,eye,coat,mat,acc) if (light.visible) RE_Direct_Physical(light,pos,n,eye,coat,mat,acc)
    `);
    shader.uniforms.circuit=palette.circuit;
    shader.uniforms.stateTint = palette.stateTint;
    shader.uniforms.skillRim = palette.skillRim;
    shader.uniforms.ironEmission=palette.ironEmission;
    shader.uniforms.ironFocus=palette.ironFocus;
    shader.uniforms.ironClose=palette.ironClose;
    shader.uniforms.ironDistrict=palette.districtTint;
    shader.uniforms.opticStudio={value:metalMatcap()};
    shader.fragmentShader=shader.fragmentShader.replace("#include <lights_fragment_begin>",`
      if(ironClose<.72){
        #include <lights_fragment_begin>
    `).replace("#include <lights_fragment_end>",`
        #include <lights_fragment_end>
      }else{
        // The moving cut uses an illustrated studio reflection on the same normal,
        // packed metal/roughness and emissive inputs as the field material.
        vec3 ray=reflect(-normalize(vViewPosition),normal);
        vec3 studio=texture2D(opticStudio,ray.xy*.48+.5).rgb;
        float key=.5+.5*dot(normal,normalize(vec3(-.46,.68,.56)));
        reflectedLight.indirectDiffuse=diffuseColor.rgb*mix(vec3(.22,.28,.38),vec3(.70,.74,.81),smoothstep(.12,.85,key))
          *mix(vec3(1.),ironDistrict,.40)*(1.-.40*metalnessFactor);
        reflectedLight.indirectSpecular=studio*(.08+.32*metalnessFactor)*(1.-.42*roughnessFactor);
      }
    `);
    shader.fragmentShader = "uniform sampler2D opticStudio; uniform vec3 ironEmission,ironDistrict; uniform float ironClose,ironFocus; uniform vec4 stateTint, skillRim, circuit;\n" + shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",`#include <emissivemap_fragment>
        totalEmissiveRadiance=ironEmission*max(totalEmissiveRadiance.r,max(totalEmissiveRadiance.g,totalEmissiveRadiance.b));`
    ).replace(
      "#include <opaque_fragment>", `
        outgoingLight *= mix(vec3(1.),vec3(.51,.58,.66),smoothstep(.09,.88,vCavity)*(1.-.94*shell));
        mediump float rim= pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 2.0);
        float lacquer=smoothstep(.36,.79,rim);
        outgoingLight+=lacquer*(.045+.14*metalnessFactor)*mix(vec3(.50,.65,.96),vec3(1.,.79,.60),saturate(normal.y*.5+.5));
        float ceramic=smoothstep(.19,.69,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)));
        outgoingLight*=mix(vec3(.46,.54,.63),vec3(1.06,1.05,1.03),ceramic);
        #if NUM_DIR_LIGHTS > 0
          vec3 h=normalize(directionalLights[0].direction+normalize(vViewPosition));
          mediump float spec=max(0.,dot(normal,h));
          outgoingLight+=(.11*pow(spec,14.)+.32*pow(spec,62.))*vec3(1.,.87,.71)*(.42+.58*ceramic);
        #endif
        outgoingLight+=vec3(.14,.28,.43)*smoothstep(.43,.91,rim)*(.26+.74*ceramic);
        vec3 studioRay=reflect(-normalize(vViewPosition),normal);
        float strip=studioRay.y+.31*studioRay.x;
        float panelLight=smoothstep(.16,.25,strip)-smoothstep(.49,.58,strip);
        outgoingLight+=mix(vec3(.065,.105,.17),vec3(.38,.36,.28),panelLight)*(.12+.68*metalnessFactor)*(.72+.28*ceramic);
        float razor=smoothstep(.42,.46,strip)*(1.-smoothstep(.49,.53,strip));
        outgoingLight+=(1.-vCavity)*razor*(.40+.60*metalnessFactor)*mix(vec3(.07,.16,.21),vec3(.15,.14,.10),ceramic);
        outgoingLight+=(.39+.26*circuit.w)*totalEmissiveRadiance;
        // Evaluate the returned visor's original glass and glint at pixel
        // centres during EX. Vertex interpolation can facet the small highlight.
        vec2 lensFinish=armourFinish.yz;
        if(ironClose>.5 && optic>0.){
          vec2 glassPos=p.xy*.125;
          float glass=(1.-smoothstep(.020,.030,length(glassPos)))*(1.-smoothstep(.015,.030,abs(p.z*.125-.1298)));
          float glint=1.-smoothstep(.003,.014,length(glassPos-vec2(-.005,.006)));
          lensFinish=vec2(glass,glass*glint);
        }
        outgoingLight*=1.-.26*(lensFinish.x-lensFinish.y);
        float domeRibbon=studioRay.y+.30*studioRay.x;
        float softBox=smoothstep(.12,.23,domeRibbon)*(1.-smoothstep(.43,.54,domeRibbon));
        outgoingLight+=shell*(softBox*vec3(.13,.18,.23)+lip*vec3(.07,.09,.12));
        outgoingLight+=lensFinish.y*mix(ironEmission,vec3(1.),.46)*.84;
        float aperture=length(p.xy)-mix(.155,.095,ironFocus);
        float opticRing=(1.-smoothstep(.009,.028,abs(aperture)))*optic;
        // Machine a continuous dark surround around the luminous optical glass.
        // Its highlight turns with the visor while the opening stays on the head.
        float radius=length(p.xy);
        float frontCap=smoothstep(.74,.90,p.z);
        float bezel=frontCap*smoothstep(.177,.191,radius)*(1.-smoothstep(.320,.337,radius));
        float lathe=1.-smoothstep(.004,.012,abs(radius-.278));
        float chamfer=smoothstep(.282,.309,radius)*(1.-smoothstep(.312,.328,radius));
        float polish=smoothstep(-.9,.6,p.y/max(.001,radius)+.24*studioRay.x);
        vec3 titanium=mix(vec3(.038,.048,.071),vec3(.19,.24,.29),polish);
        outgoingLight=mix(outgoingLight,titanium*(.78+.47*panelLight)+lathe*.068+chamfer*(.08+.32*polish),bezel);
        outgoingLight+=ironFocus*opticRing*mix(ironEmission,vec3(1.,.65,.72),.56);
        if(machined){
          // The radius is measured in the original head bind frame. The
          // rounded profile supplies the turning reflections; its 96-segment
          // edge and lens are in front of the old faceted optical insert.
          float rr=radius*.125;
          float edgeAA=max(.00022,fwidth(rr));
          vec3 ray=reflect(-normalize(vViewPosition),normal);
          vec3 box=texture2D(opticStudio,ray.xy*.48+.5).rgb;
          float darkSeat=smoothstep(.0206,.0222,rr)*(1.-smoothstep(.0234,.025,rr));
          vec3 housing=(vec3(.12,.145,.19)+box*vec3(.44,.45,.43))*(1.-.71*darkSeat);
          vec2 eyeUV=p.xy/.17;
          float lensEdge=smoothstep(.0199-edgeAA,.0209+edgeAA,rr);
          float bore=1.-smoothstep(.26,.83,length(eyeUV-vec2(-.07,.02)));
          float glint=1.-smoothstep(.02,.17,length((eyeUV-vec2(-.24,.27))*vec2(.86,1.2)));
          vec3 glass=ironEmission*(.28+.64*bore+.26*ironFocus)+.14*box+vec3(.64,.51,.49)*glint;
          outgoingLight=mix(glass,housing,lensEdge);
        }
        float energy=max(totalEmissiveRadiance.r,max(totalEmissiveRadiance.g,totalEmissiveRadiance.b));
        float peak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
        float hot=max(0.,peak-.76);
        float shoulder=peak-hot+hot/(1.+hot/.19);
        outgoingLight*=mix(1.,shoulder/max(.0001,peak),ceramic*(1.-smoothstep(.04,.30,energy)));
        outgoingLight = mix(outgoingLight, skillRim.rgb, rim * skillRim.a);
        outgoingLight = mix(outgoingLight, stateTint.rgb + .15 * diffuseColor.rgb, stateTint.a);
        #include <opaque_fragment>`,
    );
  };
  material.customProgramCacheKey = () => `iron-angel-state-${Boolean(packed)}-${oneUv}`;
}

export function dressEquipment(root, palette, reflection) {
  const seen = new Set();
  root.traverse(node => {
    const material = node.material;
    if (!material?.isMeshToonMaterial || material.defines.FIGHTER_ATLAS || seen.has(material)) return;
    seen.add(material);
    material.envMap = reflection;
    dress(material, palette);
  });
}

const clear = new Vector4(0, 0, 0, 0),
  cleaverRed = new Vector4(1.7, .024, .055, .39),
  awakened = new Vector4(1, .61, .16, .26),
  frost = new Vector4(.29, .77, 1, .39),
  protectedTint = new Vector4(.55,.92,1,.12),
  contact = new Vector4(.90, .86, .91, .92),
  armour = new Vector4(1, .88, .18, .86);
export function fighterTint(palette, actor, impact, flash, redGlow=0) {
  if (palette.nightForm) palette.nightForm.value=(actor.move?.spiritSword || actor.move?.variant==="nightfallCut") && !actor.dead ? 1 : 0;
  const tint = palette.stateTint.value;
  tint.copy(actor.wake ? protectedTint : actor.awake ? awakened : actor.frozen ? frost : actor.spawnGuard ? protectedTint : clear);
  if (redGlow>0) tint.lerp(cleaverRed,redGlow);
  if (flash <= 0) return;
  const hit = impact.kind === "armor" ? armour : contact;
  const hitAlpha = flash * hit.w;
  const opacity = hitAlpha + tint.w * (1 - hitAlpha);
  tint.lerp(hit, hitAlpha / opacity);
  tint.w = opacity;
}
