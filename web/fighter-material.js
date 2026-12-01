import { fighterPalettes } from "./fighter-colors.js";
import { specializePortrait } from "./portrait-surfaces.js";
import { illustrationRamp, fringeTexture, facialShadow, materialBands, fringeShade, portraitStudio, cornea, fibreLight, wardrobe, metalMatcap } from "./portrait-lighting.js";
import { portraitFrame } from "./portrait-frame.js";
import { fighterContour } from "./fighter-ink.js";
import { animeShoulder } from "./anime-film.js";
import { bakeCavity } from "./cavity.js";
import { Color, Matrix4, MeshDepthMaterial, RGBADepthPacking, MeshToonMaterial, Uint8BufferAttribute, UniformsLib, UniformsUtils, Vector3, Vector4 } from "three";
import {mouthContours} from "./face-landmarks.js";
import { headFrame, addHeadRegion } from "./head-region.js";

const shading = /* glsl */ `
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
    mediump float glove=(1.-smoothstep(0.,.025,vHeadRegion.x))*vHeadRegion.w*smoothstep(.20,.56,peak);
    lit+=glove*paint*vec3(.089,.055,.043);
    lit += circuitMask*(.012+.28*circuit.rgb)*mix(.70,1.,smoothstep(.18,.82,peak))*circuit.w*(.72+.35*(1.-visibleKey*band));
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
  #ifdef NIGHT_FORM
    // Charcoal midtones keep the face, coat folds and blade bevel readable.
    float charcoal=.004+.023*clamp(dot(lit,vec3(.2126,.7152,.0722)),0.,1.)+.018*rim;
    lit=mix(lit,charcoal*vec3(.78,.84,1.),nightForm);
  #endif
  #ifdef OPTICAL_VEIL
    lit += cloakEdge*vec3(.12,.86,1.18);
  #endif
  outgoingLight = animeShoulder(lit);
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
      shader.uniforms.metalStudio={value:metalMatcap()};
      shader.uniforms.mouthContour={value:new Vector4(...(mouthContours[id]??[384,526,0,0]))};
      shader.uniforms.fringeStrip={value:fringeTexture(id)};
      shader.uniforms.illustrationLUT={value:illustrationRamp()};
      shader.uniforms.faceRight = {value: frame?.across ?? new Vector3(1,0,0)};
      shader.uniforms.faceUp = {value: frame?.up ?? new Vector3(0,1,0)};
      shader.vertexShader = `
        #ifdef PORTRAIT_STILL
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
    ` + shader.fragmentShader.replace("#include <opaque_fragment>", shading + "\n#include <opaque_fragment>");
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
  mesh.material.defines.FIGHTER_ATLAS = 1;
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
  palette.ironEmission={value:new Color(0xff334c)};
  material.map.anisotropy = anisotropy;
  material.envMapIntensity=3.0; material.roughness*=.92; material.emissiveIntensity=2.2; bakeCavity(mesh.geometry);
  const rough=material.roughnessMap,metal=material.metalnessMap;
  const sameUv=(a,b)=>a && b && a.channel===b.channel &&
    a.offset.equals(b.offset) && a.repeat.equals(b.repeat) && a.center.equals(b.center) &&
    a.rotation===b.rotation && a.matrix.equals(b.matrix);
  const packed=rough && metal && rough.source===metal.source && sameUv(rough,metal);
  const oneUv=[rough,metal,material.normalMap,material.emissiveMap].every(tex=>sameUv(material.map,tex));

  material.onBeforeCompile = shader => {
    shader.vertexShader="attribute float cavity; varying float vCavity;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvCavity=cavity;");
    shader.fragmentShader="varying float vCavity;\n"+shader.fragmentShader;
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
      "float metalnessFactor = metalness * texelRoughness.b;");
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
    shader.fragmentShader = "uniform vec3 ironEmission; uniform vec4 stateTint, skillRim, circuit;\n" + shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",`#include <emissivemap_fragment>
        totalEmissiveRadiance=ironEmission*max(totalEmissiveRadiance.r,max(totalEmissiveRadiance.g,totalEmissiveRadiance.b));`
    ).replace(
      "#include <opaque_fragment>", `
        outgoingLight *= mix(vec3(1.),vec3(.51,.58,.66),smoothstep(.09,.88,vCavity));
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
