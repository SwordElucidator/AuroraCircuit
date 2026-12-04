import assert from "node:assert/strict";
import test from "node:test";
import {PerspectiveCamera, Vector3} from "three";
import {applyFireCutLens, buildImpact, placeImpact, triggerImpact} from "../web/hit-impact.js";

const hit={
  type:"hit", kind:"knockdown", delivery:"contact", move:{variant:"flameRush"},
  attacker:{slot:0,def:{character_id:"rin"},launchDir:new Vector3(0,0,1)},
  direction:new Vector3(0,0,1), contactPoint:new Vector3(1,.3,-5),
};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} vs ${b}`);

test("Rin's cut enlarges around the composed contact, rebounds once and settles in hitstop",()=>{
  const cam=new PerspectiveCamera(55,16/9,.1,120);
  cam.setViewOffset(1600,900,100,45,1400,820);
  const fx=buildImpact();triggerImpact(fx,hit,44);
  const initial=fx.at.clone().project(cam);
  for(const [age,scale,shift] of [[0,1.055,.016],[1,1.055,.016],[3,1+.055*(5/7)**2,-.010],[6,1+.055*(2/7)**2,0],[8,1,0],[14,1,0]]){
    const lens=cam.clone();
    applyFireCutLens(lens,fx,44+age);
    near(lens.projectionMatrix.elements[5]/cam.projectionMatrix.elements[5],scale);
    const anchor=fx.at.clone().project(lens);
    near(anchor.x,initial.x);near(anchor.y,initial.y+shift);
    near(anchor.unproject(lens).distanceTo(fx.at),0);
    assert.deepEqual(lens.matrixWorld.elements,cam.matrixWorld.elements);
  }
  for(const [point,muted] of [[fx.at.clone(),true],[new Vector3(0,0,2),false],[new Vector3(50,0,-2),false]]){
    const lens=cam.clone();fx.at.copy(point);fx.kickMuted=muted;
    applyFireCutLens(lens,fx,44);
    assert.deepEqual(lens.projectionMatrix.elements,cam.projectionMatrix.elements);
  }
});

test("the fire cut sheds along the sword with a two-frame core on both seats and resets on the next hit",()=>{
  const cam=new PerspectiveCamera(50,16/9,.1,120);
  const fx=buildImpact();triggerImpact(fx,hit,44);
  assert.equal(fx.fireCut,true);
  assert.ok(fx.bladeSweep.x>.8 && fx.bladeSweep.y<0);
  for(const receiving of [false,true]){
    placeImpact(fx,44,cam,630,receiving);assert.equal(fx.pieces[1].material.opacity,1);
    placeImpact(fx,46,cam,630,receiving);assert.equal(fx.pieces[1].material.opacity,0);
    assert.ok(fx.pieces[0].material.opacity>0 && fx.sparks.material.opacity>0);
  }
  for(const change of [{delivery:"shot"},{kind:"armor"},{move:{variant:"vaultCut"}},{type:"counter"},
    {attacker:{slot:1,def:{character_id:"noel"}}}]){
    triggerImpact(fx,{...hit,...change},64);
    assert.equal(fx.fireCut,false);
    const lens=cam.clone();applyFireCutLens(lens,fx,64);
    assert.deepEqual(lens.projectionMatrix.elements,cam.projectionMatrix.elements);
  }
});
