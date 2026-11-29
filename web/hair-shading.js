// Opposite texels along the two atlas axes provide stable directional candidates.
// Give coherent pairs along an ink stroke more weight. A lone outlier can
// move toward its neighbours even when its own colour is far from theirs.
export const hairFilter = /* glsl */ `
  #if __VERSION__ >= 300
    vec4 strandPair(vec2 uv, vec2 offset, float mip, vec3 center) {
      vec3 a = textureLod(map, uv - offset, mip).rgb;
      vec3 b = textureLod(map, uv + offset, mip).rgb;
      float scale = .09 + max(dot(center, vec3(.23,.63,.14)), dot(.5*(a+b), vec3(.23,.63,.14)));
      vec3 span = (a-b) / scale;
      vec3 da = (a-center) / scale, db = (b-center) / scale;
      float weight = 1. / (1. + 20.*dot(span,span) + 18.*min(dot(da,da),dot(db,db)));
      weight *= weight;
      vec3 median = clamp(center, min(a,b), max(a,b));
      return vec4(mix(median, .5*(a+b), .64) * weight, weight);
    }
    vec3 cleanStrands(vec2 uv, vec3 center, vec2 radius, float mip) {
      vec4 sum = strandPair(uv, vec2(radius.x,0.), mip, center)
               + strandPair(uv, vec2(0.,radius.y), mip, center);
      // A narrow UV island may put every neighbour on unrelated paint.
      // Retain the centre when even the best directions lack support, and
      // bound the correction in dark locks where stray bright texels stand out.
      vec3 residual = sum.rgb / max(sum.a, 1.e-12) - center;
      vec3 limit = .005 + .28 * center;
      return center + smoothstep(.024,.22,sum.a) * clamp(residual,-limit,limit);
    }
  #endif
`;
