import { animeShoulder } from "./anime-film.js";
import {beamProfile} from "./beam-profile.js";
// UV.y runs from the muzzle to the clipped endpoint on both the arena beams
// and Chloe's independently aimed binders. Flow is measured in world metres.
import { Color, ShaderMaterial, Vector3 } from "three";

function style(core,dye,edge,spiralSpeed,arcFreq,muzzleRings) {
  return {core,dye,edge,spiralSpeed,arcFreq,muzzleRings};
}
export const beamDyes = {
  caster_a: style(0xf6ffff,0x39eddf,0xab81ff,.19,1.12,2),
  dual_k:   style(0xfffffc,0x508fff,0x9643ff,.47,2.70,2),
  polearm_z:style(0xfff7d5,0xff9122,0xe53c16,.42,1.48,3),
  mecha_s:  style(0xfff4dc,0xf53867,0x49efbf,.38,2.24,3),
  knight_x: style(0xffeec0,0xdc234f,0x37132c,.32,1.56,2),
  pyro_f:   style(0xeeffff,0x92bcff,0x7360ed,.27,1.72,2),
  chloe:    style(0xeafff5,0x39e2ca,0x2f83e4,.41,2.30,3),
  eleanor:  style(0xfffaea,0xfbc563,0xce79da,.20,1.56,3),
  melody:   style(0xf2ffff,0x73f3ff,0xb256fe,.46,2.45,3),
  rin:      style(0xfff5d3,0xff7553,0xbe354f,.40,2.10,2),
  suzune:   style(0xffeef9,0xf094cd,0x61dfcc,.33,2.04,2),
  sylvie:style(0xeaffdf,0x54ffab,0xffdc8d,.33,2.22,3),
  meridian: style(0xffeeff,0xc375ff,0x6f28d8,.67,2.52,2),
  noel:     style(0xfaffff,0x7ceaff,0xec9edf,.34,2.12,3),
  yura:     style(0xf9f1ff,0xad92ff,0x664cca,.25,1.42,2),
};
export function beamMaterial(tint, character, axis = new Vector3(0,1,0)) {
  const profile = beamDyes[character];
  return new ShaderMaterial({
    defines:character==="mecha_s" ? {ANGEL_BEAM:1} : character==="caster_a" ? {AURORA_BEAM:1} : character==="polearm_z" ? {DRAGON_BEAM:1} : character==="meridian" ? {MERIDIAN_BEAM:1} : character==="knight_x" ? {CRIMSON_BEAM:1} : {},
    uniforms:{
      core:{value:new Color(profile?.core ?? 0xffffff).lerp(tint,.10)},
      dye:{value:profile ? new Color(profile.dye) : tint.clone()},
      edge:{value:profile ? new Color(profile.edge) : tint.clone()},
      spiralSpeed:{value:profile?.spiralSpeed ?? .29}, arcFreq:{value:profile?.arcFreq ?? 1.35},
      age:{value:0},span:{value:1},axisDirection:{value:axis},shaftProfile:{value:new Vector3(...beamProfile(character))}
    },
    transparent:true,depthWrite:false,toneMapped:false,extensions:{derivatives:true},
    vertexShader:`
      uniform vec3 axisDirection,shaftProfile;
      uniform float span;
      varying vec2 along;
      varying float facingViewer;
      void main(){
        vec3 tube=position;
        along=uv;
        #if defined(MERIDIAN_BEAM) || defined(ANGEL_BEAM)
          float travel=uv.y<.75 ? uv.y*2.*min(span,shaftProfile.z) : span;
          tube.y=travel/max(.001,span)-.5;
          tube.xz*=mix(shaftProfile.x,shaftProfile.y,min(1.,travel/shaftProfile.z));
          along.y=travel/max(.001,span);
        #endif
        vec4 p=modelViewMatrix*vec4(tube,1.);
        vec3 axis=normalize(mat3(modelViewMatrix)*axisDirection);
        vec3 across=axis*dot(p.xyz,axis)-p.xyz;
        facingViewer=abs(dot(normalize(normalMatrix*normal),across))/max(length(across),.001);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      ${animeShoulder}
      uniform vec3 core,dye,edge;
      uniform float age,span,spiralSpeed,arcFreq;
      varying vec2 along;
      varying float facingViewer;
      void main(){
        float axis=smoothstep(.57,.998,facingViewer);
        float axial=along.y*span, theta=along.x*12.56637;
        float phase=axial*arcFreq-age*spiralSpeed;
        vec2 helices=cos(vec2(theta+phase,theta-phase*1.21+2.4));
        vec2 threads=smoothstep(vec2(.76),vec2(.98),helices)/(1.+fwidth(phase));
        float filament=pow(axis,9.), rim=pow(1.-facingViewer,2.);
        float surge=pow(.5+.5*cos(axial*2.2-age*.42),8.);
        float ends=1.-smoothstep(0.,.08,along.y)+smoothstep(.92,1.,along.y);
        float opacity=.07+.32*rim+.60*filament+dot(threads,vec2(.31,.22))+.19*axis+.14*ends;
        vec3 col=mix(dye,edge,clamp(rim+.48*threads.y,0.,1.));
        col=mix(col,core,clamp(filament+.37*threads.x+.22*surge+.34*ends,0.,1.));
        #ifdef AURORA_BEAM
          float razor=pow(axis,22.);
          col=mix(dye,edge,threads.y*.66);
          col=mix(col,core,clamp(razor+.25*threads.x+.21*ends,0.,1.));
          opacity=.20+.42*rim+.68*razor+.26*threads.y+.14*surge;
        #endif
        #ifdef ANGEL_BEAM
          float lance=pow(axis,24.);
          col=mix(dye,edge,clamp(.82*rim+.77*threads.y,0.,1.));
          col=mix(col,core,clamp(lance+.28*threads.x,0.,1.));
          opacity=.11+.36*rim+.80*lance+.45*threads.y+.18*threads.x;
        #endif
        #ifdef CRIMSON_BEAM
          float razor=pow(axis,18.);
          col=mix(dye,edge,.22*(1.-threads.x));
          col=mix(col,vec3(1.,.53,.16),threads.y*.90);
          col=mix(col,core,razor);
          opacity=.09+.12*rim+.74*razor+.30*threads.x+.32*threads.y+.08*surge;
        #endif
        #ifdef MERIDIAN_BEAM
          // Two coloured seams twist around the pearl filament.
          float seam=pow(axis,27.);
          float shear=sin(theta+axial*.44-age*.46);
          float cut=1.-smoothstep(.025,.15,abs(shear));
          vec3 pole=mix(vec3(.08,.49,1.),vec3(1.,.09,.38),.5+.5*cos(theta+phase*.15));
          col=mix(edge,dye,.46+.38*threads.x);
          col=mix(col,pole,cut*.84);col=mix(col,core,clamp(seam+.47*cut,0.,1.));
          opacity=.09+.18*rim+.73*seam+.40*cut+.12*threads.y;
        #endif
        #ifdef DRAGON_BEAM
          float spine=pow(axis,5.);
          col=mix(edge*.69,dye,threads.x*.91+.09);
          col=mix(col,edge*1.5,threads.y);
          col=mix(col,core,clamp(spine+.26*threads.x+.20*surge+.24*ends,0.,1.));
          opacity=.09+.24*rim+.83*spine+.52*threads.x+.40*threads.y;
        #endif
        // Fade at grazing angles so even a broad shaft has no hard silhouette.
        float feather=smoothstep(.05,.55,facingViewer);
        gl_FragColor=vec4(animeShoulder(col*(1.+.55*filament+.19*surge)),min(opacity,1.)*feather);
        #include <colorspace_fragment>
      }`,
  });
}
