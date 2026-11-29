// Run from the development server in a WebGL2 browser. Returns one WebP Blob
// per district, ready to save in assets/sky/<id>-reflection.webp.
import * as T from "three";
import { buildArena } from "../web/arena-art.js";
import { prepare } from "../web/combat.js";
import { View } from "../web/view.js";

function encodeAtlas(renderer, atlas) {
  const {width, height} = atlas;
  const pixels = new Uint16Array(width * height * 4);
  renderer.readRenderTargetPixels(atlas, 0, 0, width, height, pixels);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(width, height);
  const color = new T.Color();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = ((height - 1 - y) * width + x) * 4;
      const dst = (y * width + x) * 4;
      // Leave two stops for bright sky and emissive trim in an sRGB atlas.
      color.setRGB(T.DataUtils.fromHalfFloat(pixels[src]), T.DataUtils.fromHalfFloat(pixels[src + 1]),
        T.DataUtils.fromHalfFloat(pixels[src + 2])).multiplyScalar(.25).convertLinearToSRGB();
      image.data[dst] = 255 * color.r;
      image.data[dst + 1] = 255 * color.g;
      image.data[dst + 2] = 255 * color.b;
      image.data[dst + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error("Could not encode the district reflection atlas"));
  }, "image/webp", .98));
}

export async function bakeReflections() {
  const data = prepare(await fetch("assets/game-data.json").then(r => r.json()));
  const view = new View(document.createElement("canvas"));
  const {renderer} = view;
  const pmrem = new T.PMREMGenerator(renderer);
  const cube = new T.WebGLCubeRenderTarget(128, {type: T.HalfFloatType});
  const camera = new T.CubeCamera(.12, 650, cube);
  camera.position.y = 1.8;
  const images = {};
  try {
    for (const [index, [id, stage]] of Object.entries(data.stages).entries()) {
      view.reset();
      view.setStage(stage, id);
      await buildArena(view, id, stage, index + 1);
      camera.update(renderer, view.scene);
      const atlas = pmrem.fromCubemap(cube.texture);
      try {
        images[id] = await encodeAtlas(renderer, atlas);
      } finally {
        atlas.dispose();
      }
    }
  } finally {
    view.reset();
    cube.dispose();
    pmrem.dispose();
    renderer.dispose();
  }
  return images;
}
