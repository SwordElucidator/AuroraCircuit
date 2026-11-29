import { MeshDepthMaterial, RGBADepthPacking } from "three";

// Three r160 fetches bone matrices with GLSL 3 texelFetch even when running
// its WebGL 1 float-vertex-texture path. Address the same four texel centres.
const skinPars = /* glsl */ `
  #ifdef USE_SKINNING
    uniform mat4 bindMatrix, bindMatrixInverse;
    uniform highp sampler2D boneTexture;
    mat4 getBoneMatrix(const in float i) {
      float j = 4. * i;
      vec2 uv = (vec2(mod(j, BONE_MAP_SIZE), floor(j / BONE_MAP_SIZE)) + .5) / BONE_MAP_SIZE;
      vec2 texel = vec2(1. / BONE_MAP_SIZE, 0.);
      return mat4(texture2D(boneTexture, uv), texture2D(boneTexture, uv + texel),
        texture2D(boneTexture, uv + 2. * texel), texture2D(boneTexture, uv + 3. * texel));
    }
  #endif
`;

function useLegacyFetch(material, size) {
  if (material.defines?.BONE_MAP_SIZE === size) return;
  material.defines = {...material.defines, BONE_MAP_SIZE: size};
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = function(shader, renderer) {
    compile.call(this, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace("#include <skinning_pars_vertex>", skinPars);
  };
}

export function prepareLegacySkinning(model) {
  const depths = new Map();
  model.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const skeleton = mesh.skeleton;
    if (!skeleton.boneTexture) skeleton.computeBoneTexture();
    const size = skeleton.boneTexture.image.width.toFixed(1);
    useLegacyFetch(mesh.material, size);
    if (!depths.has(size)) {
      const depth = new MeshDepthMaterial({depthPacking: RGBADepthPacking});
      useLegacyFetch(depth, size);
      depths.set(size, depth);
    }
    mesh.customDepthMaterial = depths.get(size);
  });
}
