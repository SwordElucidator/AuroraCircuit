import test from "node:test";
import assert from "node:assert/strict";
import {Color,Vector3} from "three";
import {shotParticles,particleFamilies} from "../web/shot-particles.js";

test("quarter-screen dust reduction keeps the full ribbon and restores full-view particles across shared geometry",()=>{
  const shot={pos:new Vector3(),dir:new Vector3(0,0,1),radius:.12};
  const palette=[0xccffff,6,1,.5,-1,particleFamilies.ice];
  const trail={width:4,ticks:6,color:0x22ffff,ink:0x142544};
  const traced=shotParticles(shot,new Color(0xffffff),palette,trail);
  const dust=shotParticles(shot,new Color(0xffffff),palette);
  const renderer={domElement:{width:1920,height:1080},getCurrentViewport(v){return v.set(960,0,960,540);}};
  traced.onBeforeRender(renderer);
  const {geometry,material:{uniforms}}=traced;
  assert.deepEqual(uniforms.viewportPx.value.toArray(),[960,540]);
  assert.equal(uniforms.trailWidth.value,4*.78);
  assert.ok(geometry.drawRange.start>0);
  assert.equal(geometry.drawRange.start+geometry.drawRange.count,geometry.index.count);
  // The first retained vertices are still grains. Their following filaments are intact.
  assert.equal(geometry.attributes.role.getX(geometry.index.getX(geometry.drawRange.start)),0);
  const secondRibbon=shotParticles(shot,new Color(0xffffff),palette,trail);
  const secondDust=shotParticles(shot,new Color(0xffffff),palette);
  assert.equal(secondRibbon.geometry,geometry);
  assert.equal(secondDust.geometry,dust.geometry);
  assert.equal(dust.geometry.attributes.position,geometry.attributes.position);
  assert.notEqual(dust.geometry.index,geometry.index);
  dust.onBeforeRender(renderer);
  assert.equal(dust.geometry.drawRange.start,geometry.drawRange.start);
  renderer.getCurrentViewport=v=>v.set(960,0,960,1080);
  dust.onBeforeRender(renderer);
  assert.equal(dust.geometry.drawRange.start,0);
  assert.equal(dust.geometry.drawRange.count,dust.geometry.index.count);
  renderer.getCurrentViewport=v=>v.set(0,0,1920,1080);
  traced.onBeforeRender(renderer);
  assert.equal(geometry.drawRange.start,0);
  assert.equal(uniforms.trailWidth.value,4);
  assert.deepEqual(uniforms.viewportPx.value.toArray(),[1920,1080]);
});
