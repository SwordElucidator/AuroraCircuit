import test from "node:test";
import assert from "node:assert/strict";
import { DirectionalLight, Object3D, PerspectiveCamera, Scene } from "three";
import { illustrationRamp, fringeTexture } from "../web/portrait-lighting.js";
import { faceLandmarks } from "../web/face-landmarks.js";
import { fringeProfiles } from "../web/fringe-profiles.js";
import { cacheCoastShadow } from "../web/arena-shadow-visibility.js";

test("illustration LUT keeps every material in its own row and preserves full sun",()=>{
  const {data,width,height}=illustrationRamp().image;
  assert.deepEqual([width,height],[256,8]);
  for(let row=0;row<height;row++){
    const offset=row*width*4;
    assert.ok(data[offset+3]===0 && data[offset+4*255+3]===255);
    assert.deepEqual([...data.subarray(offset+4*255,offset+4*256)],[255,255,255,255]);
  }
});
test("all twelve landmark frames have a nonconstant fringe projected from their model",()=>{
  assert.deepEqual(Object.keys(fringeProfiles).sort(),Object.keys(faceLandmarks).sort());
  for(const id of Object.keys(fringeProfiles)){
    const tex=fringeTexture(id),values=tex.image.data.filter((_,i)=>i%4===0);
    assert.equal(values.length,tex.image.width*tex.image.height);
    assert.ok(new Set(values).size>8);
    const profile=atob(fringeProfiles[id]);
    for(let x=0;x<tex.image.width;x++)
      assert.equal(values[x],profile.charCodeAt(Math.floor((x+.5)*64/tex.image.width)));
    assert.equal(fringeTexture(id),tex);
  }
});
test("coast shadow includes both the old and new footprints when a spectator turns",()=>{
  const scene=new Scene(),sun=new DirectionalLight(),cam=new PerspectiveCamera(38,1,.1,300);
  sun.position.set(0,100,0);sun.shadow.map={};
  const actor={root:new Object3D()};actor.root.position.set(80,0,-24);
  const view={districtId:"tidal_lock",scene,sun,models:[actor],splitCount:1};
  cacheCoastShadow(view);cam.updateMatrixWorld();
  const update=()=>{scene.onBeforeRender(null,scene,cam);return sun.shadow.autoUpdate;};
  assert.equal(update(),true);assert.equal(update(),false);
  actor.root.position.set(-80,0,-24);assert.equal(update(),false);
  cam.lookAt(80,0,-24);cam.updateMatrixWorld();assert.equal(update(),true);
  cam.lookAt(-80,0,-24);cam.updateMatrixWorld();assert.equal(update(),true);
  view.splitCount=4;assert.equal(update(),true);
});
