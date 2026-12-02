// The visible disk, the key on the fighters, and the shadow camera share one world direction.
import * as T from "three";

export const districtLights = {
  tidal_lock: {
    direction:[-.44,.99,-.62], key:0xffeed0, power:2.07, sky:0xd9eeff, bounce:0xc6bba0, fill:1.17,
    fog:0xbddfdc, density:.0032, disc:0xfff4d8, yaw:.09,
  },
  verdant_vault: {
    direction:[-.83,.85,-.47], key:0xffe0c3, power:2.08, sky:0xe2e9ff, bounce:0xc0aeaa, fill:1.08,
    fog:0xe4d6d0, density:.0036, disc:0xffe7c9, yaw:.13,
  },
  solar_kiln: {
    direction:[-.85,.46,-.55], key:0xffcd99, power:2.16, sky:0xd9c7df, bounce:0xb3998f, fill:1.03,
    fog:0xddae9c, density:.0041, disc:0xffe39f, yaw:.3,
  },
  dune_array: {
    direction:[.47,.9,-.7], key:0xffdfaa, power:2.04, sky:0xd9e7ec, bounce:0xc59e85, fill:1.12,
    fog:0xdac0a6, density:.0039, disc:0xffedca, yaw:.18,
  },
  prism_relay: {
    direction:[.74,.48,-.64], key:0xd0d0ff, power:1.65, sky:0xc9ccef, bounce:0x8f8fae, fill:.99,
    fog:0x968db4, density:.0042, disc:0xe5e8fa, yaw:.22,
  },
  lunar_velodrome: {
    direction:[-.59,.5,.73], key:0xffd2bd, power:1.95, sky:0xd5d6f1, bounce:0xaf9bad, fill:1.06,
    fog:0xc9adbc, density:.0041, disc:0xffe7be, yaw:.37,
  },
  cloud_harvest: {
    direction: [-0.82, 0.77, -0.53], key: 0xffe1b4, power: 2.55,
    sky: 0xd1e5ff, bounce: 0xa3b8b1, fill: 1.12, fog: 0xb1d5ed, density: 0.0041,
    disc: 0xffedbe, yaw: 0.17,
  },
  polar_dock: {
    direction: [0.79, 0.41, -0.64], key: 0xb9d7ff, power: 1.63,
    sky: 0xbbcee9, bounce: 0x777fa0, fill: 0.92, fog: 0x556d95, density: 0.0052,
    disc: 0xebf3ff, yaw: 0.47,
  },
};

// Offline-filtered radiance, shared by both cameras and all material finishes.
// PMREM stores its roughness levels inside this atlas, so hardware mips would
// blend unrelated faces. The scene owns the texture across fighter form swaps.
export function loadDistrictReflection(scene, id) {
  const texture = new T.Texture();
  texture.mapping = T.CubeUVReflectionMapping;
  texture.colorSpace = T.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = T.LinearFilter;
  scene.userData.districtReflection = texture;
  return new T.ImageLoader().loadAsync("assets/sky/" + id + "-reflection.webp").then(image => {
    texture.image = image;
    texture.needsUpdate = true;
  });
}

// Matte walls, court paint and sand already receive the sky/ground hemisphere.
// Reserve the filtered radiance lookups for surfaces that show a reflection.
export function reflectDistrict(root, probe) {
  root.traverse(node => {
    const m = node.material;
    if (m?.isMeshStandardMaterial && (m.metalness > 0 || m.metalnessMap || m.roughnessMap || m.roughness < .55)) {
      m.envMap = probe;
    }
  });
}

export function sizeDistrictShadow(view) {
  if (!view.sun?.castShadow) return;
  const small = window.matchMedia("(max-width: 700px)").matches;
  const resolution = view.quality >= 2 ? (small ? 2048 : 4096)
    : view.quality > 1 ? (small ? 1024 : 2048)
    : view.quality < 1 ? 1024
    : (small ? 1024 : 1536);
  // A 540-pixel chase tile reads the shared directional map four times.
  // Keep filtered contact edges while limiting the depth pass to the tile scale.
  const splitCap = view.reducedShadow ? (view.quality <= 1 ? 768 : 1024) : resolution;
  const size = Math.min(view.renderer.capabilities.maxTextureSize, splitCap, resolution);
  const shadow = view.sun.shadow;
  if (size === shadow.mapSize.x) return;
  shadow.map?.dispose();
  shadow.map = null;
  shadow.mapSize.set(size, size);
  shadow.needsUpdate=true;
}

// Material maps can be shared by a fighter, its LODs and the stage batches.
// Record the authored filter once so changing quality in pause is reversible.
export function collectSamplers(scene) {
  const samplers=new Map();
  scene.traverse(node=>{
    for(const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!material) continue;
      for(const key of ["map","normalMap","roughnessMap","metalnessMap","emissiveMap"]) {
        const texture=material[key];
        if(texture?.anisotropy>2) samplers.set(texture,texture.anisotropy);
      }
    }
  });
  return samplers;
}
export function filterSamplers(samplers,quality,grid=false) {
  if (!samplers) return;
  for(const [texture,authored] of samplers) {
    const value=quality<1 || grid ? Math.min(2,authored) : authored;
    if(texture.anisotropy===value) continue;
    texture.anisotropy=value;
    texture.needsUpdate=true;
  }
}

export function lightDistrict(view, id, radius, assetId = id) {
  const settings = districtLights[id], {scene, sun, hemisphere, renderer} = view;
  const direction = new T.Vector3(...settings.direction).normalize();
  sun.position.copy(direction).multiplyScalar(radius * 2);
  sun.color.setHex(settings.key);
  sun.intensity = settings.power;
  hemisphere.color.setHex(settings.sky);
  hemisphere.groundColor.setHex(settings.bounce);
  hemisphere.intensity = settings.fill;
  scene.fog = new T.FogExp2(settings.fog, settings.density);
  renderer.shadowMap.enabled = sun.castShadow = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const extent = radius * Math.SQRT2 + 9;
  const camera = sun.shadow.camera;
  Object.assign(camera, {left:-extent, right:extent, bottom:-extent, top:extent, near:3, far:radius * 3.7});
  camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.038;
  sun.shadow.bias = -0.00014;
  sizeDistrictShadow(view);

  const map = new T.Texture();
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = T.RepeatWrapping;
  const material = new T.ShaderMaterial({
    side:T.BackSide, depthWrite:false, fog:false, toneMapped:false,
    uniforms:{panorama:{value:map}, keyDir:{value:direction}, disk:{value:new T.Color(settings.disc)}, yaw:{value:settings.yaw}},
    vertexShader:`
      varying vec3 ray;
      void main() {
        ray=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=clip.xyww;
      }`,
    fragmentShader:`
      uniform sampler2D panorama;
      uniform vec3 keyDir, disk;
      uniform float yaw;
      varying vec3 ray;
      void main() {
        vec3 d=normalize(ray);
        // Equal-area latitude gives the horizon more texels than the poles.
        vec2 uv=vec2(.5+atan(d.z,d.x)/6.2831853+yaw,.5+.5*d.y);
        #if __VERSION__ >= 300
          // A pixel quad crossing the longitude seam is still only a few texels wide.
          vec2 dx=dFdx(uv), dy=dFdy(uv);
          dx.x-=floor(dx.x+.5);
          dy.x-=floor(dy.x+.5);
          vec3 sky=textureGrad(panorama,uv,dx,dy).rgb;
        #else
          vec3 sky=texture2D(panorama,uv).rgb;
        #endif
        float facing=max(0.,dot(keyDir,d));
        float disc=smoothstep(.99991,.99995,facing);
        vec3 halo=disk*(.115*pow(facing,110.)+.24*pow(facing,1200.));
        gl_FragColor=vec4(mix(sky+halo,disk*1.13,disc),1.);
        #include <colorspace_fragment>
      }`,
  });
  scene.userData.districtSky = material.uniforms;
  material.addEventListener("dispose", () => map.dispose());
  const dome = new T.Mesh(new T.BoxGeometry(2,2,2), material);
  dome.frustumCulled = false;
  // At far depth, opaque silhouettes reject the panorama before it is sampled.
  dome.renderOrder = 999;
  scene.add(dome);
  // Keep the owned texture disposable even while an interrupted match is still loading.
  const compact = view.quality <= 1 || !renderer.capabilities.isWebGL2 || renderer.capabilities.maxTextureSize < 6144 ||
    window.matchMedia("(pointer: coarse) and (max-width: 1024px)").matches;
  const suffix = compact ? "-compact.webp" : ".webp";
  return new T.ImageLoader().loadAsync("assets/sky/" + assetId + suffix).then(image => {
    map.image = image;
    map.needsUpdate = true;
  });
}
