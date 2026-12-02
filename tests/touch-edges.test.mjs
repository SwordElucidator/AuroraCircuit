import test from "node:test";
import assert from "node:assert/strict";
import {PerspectiveCamera} from "three";
import {Controls,defaults} from "../web/input.js";
import {defenseWorld} from "../scripts/measure-defense.mjs";
import {flightStates,flightBatches} from "../scripts/flight-chain-cases.mjs";
import {rearTrial,expiryTrial,boundaryTrial,measureTravel} from "../scripts/mobility-edge-cases.mjs";

const camera=new PerspectiveCamera();
test("touch travel is continuous through neutral and a held circle generates only its initial flick",()=>{
  const c=new Controls({binds:defaults}),s=c.touchStick;
  s.pointer=2;
  for(const radius of [.19,.201,.29,.54,.56,.99,1]) {
    s.move(2,radius,0);
    assert.ok(Math.abs(c.get(0,1,camera).x-Math.max(0,(radius-.20)/.80))<1e-9);
  }
  let taps=0;
  for(let deg=0;deg<=360;deg++) {
    const rad=deg*Math.PI/180;
    s.move(2,Math.cos(rad),Math.sin(rad));
    const q=c.get(0,2,camera);
    assert.ok(Math.abs(q.x-Math.cos(rad))<1e-9 && Math.abs(q.z+Math.sin(rad))<1e-9);
    assert.equal(c.get(1,2,camera).x,0);
    taps+=q.directionTaps.length;
    c.endFrame();
  }
  assert.equal(taps,1);
  s.move(99,0,0);s.release(99);assert.equal(s.pointer,2);
  s.move(2,0,0);s.move(2,.8,.6);s.release(2);
  const q=c.get(0,1,camera);assert.equal(q.x,0);
  assert.deepEqual(q.directionTaps,[{id:"pad1",x:.8,z:-.6}]);
});

test("touch ownership survives a second finger and releases charge exactly once",()=>{
  const c=new Controls({binds:defaults}),frame=()=>{const s=c.get(0,1,camera);c.endFrame();return s};
  c.touchDown("main_shot",1);c.touchDown("main_shot",2);c.touchDown("lock",3);
  assert.deepEqual(frame().press,["main_shot","lock"]);
  c.touchUp("main_shot",1);const still=frame();
  assert.ok(still.held.main_shot && !still.releaseShot);
  c.touchUp("main_shot",2);assert.equal(frame().releaseShot,true);
  c.touchUp("main_shot",1);assert.equal(frame().releaseShot,false);
  c.touchDown("shield",4);const shield=frame();assert.ok(shield.held.up && shield.x===0 && shield.z===0);
  c.clear();c.touchUp("shield",4);assert.equal(frame().held.up,false);
});

test("moving rear primaries use the same braking and first-turn limit across red range",()=>{
  for(const s of flightStates(flightBatches.flat())){
    const make=()=>defenseWorld(s.id),red=rearTrial(make(),s,-.05),green=rearTrial(make(),s,.05);
    if(!red){assert.equal(s.form,"chant");continue;}
    assert.ok(red.red && !green.red,s.id);
    assert.ok(Math.abs(red.travel5-green.travel5)<.001,s.id);
    assert.ok(red.yaw1<28 && green.yaw1<28 && Math.abs(red.yaw2-green.yaw2)<.001,s.id);
    assert.ok(red.fire>0,s.id);
    assert.equal(red.fire,green.fire,s.id);
  }
});
test("a single post-expiry input retains its earliest legal cancel through BD, step and recovery",()=>{
  for(const id of ["melody","mecha_s","noel","sylvie"]) {
    const s=flightStates([id]).at(-1);s.meter=.5;
    for(const mode of ["bd","step","ukemi"])for(const next of ["boost","step","shield"]){
      const clock=s.form==="base"?"burst":"both";
      const r=expiryTrial(defenseWorld(id),s,mode,next,clock);
      const ref=expiryTrial(defenseWorld(id),s,mode,next,clock,true);
      assert.ok(r.frames[1].ended && r.frames[1].awake===0 && r.frames[1].form===0,id);
      assert.ok(r.follow>0 && r.follow===ref.follow,id);
    }
  }
});
test("a lock change during BD rifle startup keeps the mobile trajectory on both sides of the actual range",()=>{
  const state={id:"melody",form:"base",awake:false};
  for(const row of measureTravel(()=>defenseWorld(state.id),state)) {
    assert.ok(row.crossed && row.red15!==row.red16 && row.travel>0,row.action);
    assert.ok(row.yawDifference<1,row.action);
  }
  for(const sign of [-1,1]) {
    const crossing=boundaryTrial(defenseWorld("melody"),state,"weapon",9,sign);
    const stable=boundaryTrial(defenseWorld("melody"),state,"weapon",9,sign,true);
    const f=crossing.frames[8],c=stable.frames[8];
    assert.notEqual(f.red,c.red);
    assert.ok(f.events.includes("lockSwitch") && f.move==="main_shot" && f.travel>.1);
    assert.ok(Math.abs(f.travel-c.travel)<1e-8);
  }
});
