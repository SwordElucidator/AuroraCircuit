// A slender, slightly asymmetric seed of ice. Broad faces meet at a small
// polished bevel, so a moving highlight can travel across the edge.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

function crystalGeometry(radius, length) {
  const positions = [], normals = [], bevels = [], sides = 6;
  const tiers = [
    [-.57,.025],[-.40,.70],[-.25,.92],[.18,1],[.31,.83],[.59,.022],
  ];
  function point([z, r], side) {
    const a = side * Math.PI / 3 + .13;
    const variation = 1 + .07 * Math.sin(2.1 * side);
    return new T.Vector3(
      radius * (variation*r*Math.cos(a) + .24*z),
      radius * (.72*variation*r*Math.sin(a) - .11*z),
      length * z,
    );
  }
  const rings = tiers.map(t => Array.from({length:sides}, (_, i) => point(t, i)));
  for (let tier = 1; tier < rings.length; tier++) {
    const lower = rings[tier-1], upper = rings[tier];
    for (let side = 0; side < sides; side++) {
      const next = (side+1) % sides;
      const a=lower[side], b=lower[next], c=upper[side], d=upper[next];
      const faceNormal = new T.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
      for (const p of [a,b,c,b,d,c]) {
        const radial = new T.Vector3(p.x, p.y*1.7, faceNormal.z*radius).normalize();
        positions.push(...p.toArray());
        bevels.push(p===a || p===c ? 0 : 1);
        normals.push(...faceNormal.clone().lerp(radial,.24).normalize().toArray());
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  g.setAttribute("normal",new T.Float32BufferAttribute(normals,3));
  g.setAttribute("facetU",new T.Float32BufferAttribute(bevels,1));
  g.userData.reusable = true;
  return g;
}
// Bake the crown tines and swept wings into the same transparent draw as the spine.
function cluster(kind) {
  const crown = kind === "crown", funnel = kind === "funnel";
  const pieces = [crystalGeometry(crown ? .34 : funnel ? .24 : .18, crown ? 1.92 : funnel ? 1.45 : 3.35)];
  const count = crown ? 6 : 2;
  for (let i=0; i<count; i++) {
    const wing = crystalGeometry(crown ? .16 : .14, crown ? 1.06 : funnel ? 1.22 : 1.35);
    wing.rotateY(crown ? .36 : -.60).translate(crown ? .31 : .37,0,crown ? -.16 : -.42);
    pieces.push(wing.rotateZ(i*2*Math.PI/count));
  }
  // Draw the luminous interior first, then blend the glass facets over it.
  if (funnel) pieces.unshift(crystalGeometry(.17,.65));
  const geometry = mergeGeometries(pieces);
  if (funnel) {
    const emission=new Float32Array(geometry.attributes.position.count);
    emission.fill(1,0,pieces[0].attributes.position.count);
    geometry.setAttribute("coreLight",new T.BufferAttribute(emission,1));
  }
  geometry.userData.reusable = true;
  return geometry;
}
// Arrange polished facets along a crouched guard pose. All pieces, including
// the scarf tails and reverse-gripped blade, share a single refractive draw.
function decoyGeometry() {
  const pieces=[], forward=new T.Vector3(0,0,1);
  function limb(start,end,width,depth=1,sash=0) {
    const p=new T.Vector3(...start), q=new T.Vector3(...end), axis=q.clone().sub(p);
    const segment=crystalGeometry(width,axis.length()/1.16).scale(1,depth,1);
    segment.setAttribute("sash",new T.Float32BufferAttribute(new Float32Array(segment.attributes.position.count).fill(sash),1));
    segment.applyQuaternion(new T.Quaternion().setFromUnitVectors(forward,axis.normalize()));
    p.lerp(q,.5);
    pieces.push(segment.translate(p.x,p.y,p.z));
  }
  limb([0,.65,-.10],[.02,1.46,.14],.34);
  limb([.02,1.39,.15],[.05,1.87,.19],.238,1.15);
  limb([-.17,1.60,.22],[.23,1.63,.23],.16,.76,1); // Dyed facets veil the lower face.
  limb([-.22,.94,-.07],[.25,.88,-.07],.20,.64,.82);
  limb([-.16,1.70,.07],[-.14,1.84,-.10],.14);
  for (const side of [-1,1]) {
    const hip=[side*.15,.84,-.08], knee=[side*.31,.48,side*.25], ankle=[side*.41,.08,side*.33-.09];
    limb(hip,knee,.17); limb(knee,ankle,.13);
    limb(ankle,[ankle[0],.065,ankle[2]+.25],.10);
  }
  limb([-.22,1.35,.11],[-.42,1.03,-.05],.13);
  limb([-.42,1.03,-.05],[-.49,1.25,.24],.105);
  limb([.24,1.35,.11],[.47,1.04,.26],.14);
  limb([.47,1.04,.26],[.18,1.16,.49],.105);
  limb([.24,1.17,.46],[.85,1.59,.18],.071);
  limb([0,1.48,-.02],[-.43,1.35,-.51],.105,1,.82);
  limb([0,1.45,-.06],[-.25,1.13,-.62],.082,1,.62);
  const g=mergeGeometries(pieces);
  g.userData.reusable=true;
  return g;
}
const shapes = {
  prism: crystalGeometry(.30,1.56),
  crown: cluster("crown"),
  funnel: cluster("funnel"),
  crystalLance: cluster("crystalLance"),
  frost: crystalGeometry(.15,2.14),
  frostDecoy: decoyGeometry(),
  frostChain: crystalGeometry(.36,3.14),
};

export const crystalSky = `
  uniform sampler2D skyMap;
  uniform float skyYaw,hasSky;
  vec3 sky(vec3 viewRay) {
    vec3 d=inverseTransformDirection(viewRay,viewMatrix);
    if(hasSky>.5) return texture2D(skyMap,vec2(.5+atan(d.z,d.x)/6.2831853+skyYaw,.5+.5*d.y)).rgb;
    return mix(vec3(.09,.15,.20),vec3(.73,.86,1.),smoothstep(-.35,.55,d.y));
  }`;

export function bindCrystalSky(material,scene) {
  const sky=scene.userData.districtSky, u=material.uniforms;
  u.skyMap.value=sky?.panorama.value ?? null;
  u.skyYaw.value=sky?.yaw.value ?? 0;
  u.hasSky.value=u.skyMap.value ? 1 : 0;
}

function crystalMaterial(aurora,decoy=false,projectile=false) {
  const material = new T.ShaderMaterial({
    defines:aurora ? {SELENE_AURORA:1,...(projectile?{FLIGHT_FACETS:1}:{})} : decoy ? {FROST_DECOY:1} : {},
    transparent:true, depthWrite:false, lights:true,
    uniforms:T.UniformsUtils.merge([T.UniformsLib.lights,{
      skyMap:{value:null}, skyYaw:{value:0}, hasSky:{value:0}, time:{value:0},
    }]),
    vertexShader:`
      attribute float facetU;
      #ifdef FROST_DECOY
        attribute float sash;
        varying float veil;
      #endif
      #ifdef SELENE_AURORA
        attribute float coreLight;
        varying float emission;
      #endif
      varying float facet;
      varying vec3 eye, normalView, local;
      void main() {
        vec4 p = modelViewMatrix * vec4(position,1.);
        facet=facetU; eye=-p.xyz; normalView=normalMatrix*normal; local=position;
        #ifdef FROST_DECOY
          veil=sash;
        #endif
        #ifdef SELENE_AURORA
          emission=coreLight;
        #endif
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      #include <common>
      #include <lights_pars_begin>
      varying float facet;
      varying vec3 eye, normalView, local;
      uniform float time;
      ${crystalSky}
      #ifdef FROST_DECOY
        varying float veil;
      #endif
      #ifdef SELENE_AURORA
        varying float emission;
      #endif
      void main() {
        vec3 n=normalize(normalView), v=normalize(eye);
        vec3 bounce=reflect(-v,n), through=refract(-v,n,1./1.31);
        float nv=clamp(dot(n,v),0.,1.);
        float fresnel=.018+.982*pow(1.-nv,5.);
        vec3 reflection=sky(bounce), interior=sky(through);
        float seam=local.x+.38*local.y-.16*local.z+.019*sin(local.z*13.);
        float frost=.18*exp(-170.*abs(seam))*smoothstep(-.51,-.18,local.z)*(1.-smoothstep(.06,.48,local.z));
        vec3 sun=vec3(0.);
        #if NUM_DIR_LIGHTS > 0
          vec3 h=normalize(v+directionalLights[0].direction);
          sun=directionalLights[0].color*pow(max(0.,dot(n,h)),65.);
        #endif
        float gloss=clamp(dot(sun,vec3(.21,.72,.07)),0.,1.);
        vec3 dye=mix(interior*vec3(.68,.91,.97),reflection,.22+.74*fresnel);
        dye+=vec3(.15,.28,.33)*(.36+fresnel)+sun*.78+frost;
        float bevel=1.-smoothstep(.0,.065,min(facet,1.-facet));
        float catchlight=bevel*(.14+.47*fresnel+.28*gloss);
        dye+=vec3(.68,.88,1.)*catchlight;
        float alpha=.17+catchlight+.49*fresnel+.12*length(reflection-interior)+.32*gloss+frost;
        #ifdef FROST_DECOY
          dye=mix(dye,vec3(.10,.16,.36)+vec3(.30,.68,.93)*catchlight,.78*veil);
          alpha+=.09+.36*veil;
        #endif
        #ifdef SELENE_AURORA
          vec3 dispersion=vec3(sky(refract(-v,n,.79)).r,interior.g,sky(refract(-v,n,.73)).b);
          float curtain=.5+.5*sin(local.z*7.+local.x*13.+through.y*4.);
          float glint=pow(max(0.,cos(local.z*5.-time*2.8+facet*1.4)),18.);
          vec3 aurora=mix(vec3(.12,.84,.87),vec3(.48,.28,.96),curtain);
          dye+=.22*dispersion+.26*aurora*(.3+curtain)+bevel*(.36+.62*glint);
          alpha+=.11+.23*bevel+.13*glint;
          // The emitter and its outer glass already share this draw. The bright
          // inner facet keeps its own colour as beam light rolls over the shell.
          float rail=smoothstep(.70,.96,gloss)*bevel;
          dye+=bevel*fresnel*mix(vec3(.08,.27,.39),vec3(.23,.12,.34),curtain)+rail*.20;
          #if NUM_POINT_LIGHTS > 0
            for(int i=0;i<NUM_POINT_LIGHTS;i++){
              if(all(equal(pointLights[i].color,vec3(0.))))continue;
              IncidentLight lamp;getPointLightInfo(pointLights[i],-eye,lamp);
              float spec=max(0.,dot(n,normalize(v+lamp.direction)));
              dye+=bevel*(lamp.color/(1.+lamp.color))*smoothstep(.84,.98,spec)*.48;
            }
          #endif
          dye=mix(dye,vec3(.31,.98,.91)*(.92+.39*glint+.11*curtain),emission);
          alpha=mix(alpha,1.,emission);
        #endif
        #ifdef FLIGHT_FACETS
          dye=mix(vec3(.012,.029,.13),mix(dye,vec3(.67,1.,1.),.28),smoothstep(.20,.60,nv));
          alpha=max(.90,alpha);
        #endif
        gl_FragColor=vec4(dye,clamp(alpha,0.,.9));
        #include <colorspace_fragment>
      }`,
  });
  material.userData.reusable = true;
  material.defaultAttributeValues.coreLight=[0];
  material.onBeforeRender = (_renderer, scene, _camera, _geometry, object) => {
    bindCrystalSky(material,scene);
    if (aurora) {
      material.uniforms.time.value = (object.parent?.userData.crystalAge ?? 0)/60;
      material.uniformsNeedUpdate = true;
    }
  };
  return material;
}
const frostMaterial = crystalMaterial(false), decoyMaterial = crystalMaterial(false,true), auroraMaterial = crystalMaterial(true);
const flightCrystalMaterial=crystalMaterial(true,false,true);
export function iceCrystal(kind) {
  const material=kind==="frostDecoy" ? decoyMaterial :
    kind==="frost" || kind==="frostChain" ? frostMaterial : kind==="funnel" ? auroraMaterial : flightCrystalMaterial;
  return new T.Mesh(shapes[kind],material);
}

let aura;
export function decoyAura() {
  if (!aura) {
    const bands=[new T.RingGeometry(.77,.80,6)];
    for (let i=0;i<6;i++) {
      const a=i*Math.PI/3;
      bands.push(new T.RingGeometry(.89,.92,9,1,a,.73));
      bands.push(new T.CircleGeometry(.095,4).scale(.48,1,1).translate(0,.8,0).rotateZ(a));
    }
    const geometry=mergeGeometries(bands).rotateX(-Math.PI/2);
    const material=new T.MeshBasicMaterial({color:0xadf4ff,transparent:true,opacity:.76,
      side:T.DoubleSide,depthWrite:false,forceSinglePass:true,toneMapped:false});
    geometry.userData.reusable=material.userData.reusable=true;
    aura=new T.Mesh(geometry,material);
  }
  return aura.clone();
}
