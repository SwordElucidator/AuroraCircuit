// Integrate exponential density between the endpoints of each view ray.
// Interpolate its scale and the sun lobe; retain per-pixel depth on large floors.
export function applyHeightFog(scene, sun) {
  const direction = sun.position.clone().normalize();
  const seen = new Set();
  scene.traverse(({material}) => {
    if (!material?.fog || material.isShaderMaterial || seen.has(material)) return;
    seen.add(material);
    const customize = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + "-district-air";
    material.onBeforeCompile = function(shader, renderer) {
      customize.call(this, shader, renderer);
      shader.uniforms.airSun = { value: direction };
      shader.uniforms.airTint = { value: sun.color };
      shader.vertexShader = "uniform vec3 airSun; varying vec2 air;\n" + shader.vertexShader.replace("#include <fog_vertex>", `
        #include <fog_vertex>
        #ifdef USE_FOG
          vec3 ray=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz;
          float dh=clamp(ray.y*.038,-5.,5.);
          float column=abs(dh)<.001?1.:(1.-exp(-dh))/dh;
          air=vec2(1.55*exp(-.038*max(cameraPosition.y,-9.))*column,
            pow(max(0.,dot(ray,airSun)/max(length(ray),.001)),6.));
        #endif`);
      shader.fragmentShader = "uniform vec3 airTint; varying vec2 air;\n" + shader.fragmentShader.replace("#include <fog_fragment>", `
        #ifdef FOG_EXP2
          float depth=fogDensity*vFogDepth*air.x;
          gl_FragColor.rgb=mix(gl_FragColor.rgb,mix(fogColor,airTint,.34*air.y),1.-exp(-depth*depth));
        #endif`);
    };
  });
}
