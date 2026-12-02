// Shade the visible silhouette in the forward pass. Layered bangs and fingers
// crossing the face keep their original atlas colour. No second mesh submission.
export const fighterContour=`
  {
  float ink = (1. - smoothstep(.025, .14, facing)) * (1. - smoothstep(7., 22., vViewPosition.z));
  #ifdef FIGHTER_ATLAS
    float faceCentre=vHeadRegion.x*(1.-smoothstep(.21,.40,abs(vHeadRegion.z-.5)));
    float flesh=smoothstep(.025,.14,paint.r-paint.b)*smoothstep(.25,.55,peak);
    ink *= (1.-max(faceCentre,flesh))*(1.-smoothstep(.16,.62,vCavity));
  #endif
  float pale=smoothstep(.40,.83,peak);
  vec3 pigment=mix(vec3(.79,.68,.85),vec3(.66,.52,.78),pale);
  lit*=mix(vec3(1.),pigment,ink);
  lit+=ink*(1.-pale)*keySide*edgeTint*.020;
  }
`;
