import test from "node:test";
import assert from "node:assert/strict";
import {PerspectiveCamera} from "three";
import {defenseWorld} from "../scripts/measure-defense.mjs";
import {flightBatches} from "../scripts/flight-chain-cases.mjs";
import {runBurstTrial,burstThreats} from "../scripts/burst-defense-cases.mjs";
import {burstStates,measureBurst} from "../scripts/measure-burst-defense.mjs";
import {Controls,defaults} from "../web/input.js";
import {BURST_STOP_TICKS} from "../web/awakening.js";
import {startWhiffTrial} from "../scripts/shield-whiff-cases.mjs";

for(const [i,ids] of flightBatches.entries()) test("burst escape under rifle, launch and melee pressure, batch "+(i+1),()=>{
  for(const r of measureBurst(ids)) {
    const label=[r.id,r.form,r.meter,r.threat,r.timing,r.action].join("/");
    assert.ok(r.hitstun && r.combo===(r.threat==="melee"?2:1),label);
    const legal=r.meter===1 || r.type==="extend";
    assert.equal(r.activated,legal,label);
    if(!legal) { assert.ok(r.hot && r.gas===0 && !r.cut && !r.cleared,label); continue; }
    assert.ok(r.cut && r.cleared && !r.hot && r.gas===r.gasMax && r.guard>0,label);
    assert.equal(r.start,BURST_STOP_TICKS+1,label);
    if(r.action.startsWith("lock")) assert.equal(r.target,3,label);
    if(r.angle!==null)assert.ok(r.angle<.001,label);
  }
});

const pressed=(...keys)=>({press:keys});
function burst(w) {
  const [a]=w.f;a.aw=a.def.awaken_max;w.tick([pressed("awaken")]);
  assert.equal(w.burstCutIn.remaining,BURST_STOP_TICKS);
}

test("each delayed caster keeps its own axis and follow-up across two consecutive portraits",()=>{
  const w=defenseWorld("sylvie"),[p,q]=w.f;
  for(const a of [p,q]){a.stun=18;a.aw=a.def.awaken_max;}
  w.tick([pressed("awaken")]);
  for(let f=1;f<=48;f++)w.tick([
    f===3?{x:-1,...pressed("boost")}:{},
    f===2?pressed("awaken"):f===4?{z:1,...pressed("step")}:{}
  ]);
  w.tick();assert.equal(p.mobility,"bd");assert.ok(p.impulse.x<0);
  assert.deepEqual(w.burstCutIn.casts.map(c=>c.slot),[1]);
  for(let f=0;f<48;f++)w.tick([null,null]);
  w.tick();assert.equal(q.mobility,"step");assert.ok(q.impulse.z>0);
  assert.equal(p.ultimateUsed,false);assert.equal(q.ultimateUsed,false);
});

test("gesture windows use physical input ticks across the last portrait frame",()=>{
  for(const gap of [7,13]) {
    const w=defenseWorld("melody"),[p]=w.f;burst(w);
    const tap={directionTaps:[{id:"pad1",x:.8,z:.6}]};
    for(let f=1;f<=48;f++)w.tick([f===49-gap?tap:{}]);
    w.tick([tap]);assert.equal(p.mobility==="step",gap===7);
  }
  const w=defenseWorld("melody"),[p]=w.f;burst(w);
  for(let f=1;f<=48;f++)w.tick([f===32?pressed("jump"):{}]);
  w.tick([{x:-1,held:{jump:true},press:["jump"]}]);
  assert.equal(p.mobility,"bd");assert.ok(p.jumpControlsBD && p.impulse.x<0);
});

test("opposite queued lock presses cancel, and the live weapon axis stays independent of a buffered Step",()=>{
  const w=defenseWorld("melody"),[p]=w.f;burst(w);
  const target=p.opponent;
  for(let f=1;f<=48;f++)w.tick([f===1||f===3?pressed("lock"):f===6?{x:1,...pressed("step")} : {}]);
  w.tick([{z:-1,press:["special_shot"]}]);
  assert.equal(p.opponent,target);assert.equal(p.mobility,"step");assert.ok(p.impulse.x>0);
  assert.equal(p.queuedAxes.get("special_shot").z,-1);
  w.tick();assert.equal(w.events.filter(e=>e.type==="step").length,0);
});

test("analog heading remains continuous through a full sweep while flick sectors resist boundary jitter",t=>{
  const controls=new Controls({binds:defaults}),cam=new PerspectiveCamera(),pad={axes:[0,0],buttons:[]};
  const descriptor=Object.getOwnPropertyDescriptor(navigator,"getGamepads");
  Object.defineProperty(navigator,"getGamepads",{configurable:true,value:()=>[pad]});
  t.after(()=>descriptor?Object.defineProperty(navigator,"getGamepads",descriptor):delete navigator.getGamepads);
  for(const sign of [1,-1]) {
    controls.clear();let taps=0;
    for(let deg=0;deg<360;deg++) {
      const a=sign*deg*Math.PI/180;pad.axes=[Math.cos(a),-Math.sin(a)];
      const s=controls.get(0,1,cam);controls.endFrame();taps+=s.directionTaps.length;
      assert.ok(Math.abs(s.x-Math.cos(a))<1e-9 && Math.abs(s.z+Math.sin(a))<1e-9);
    }
    assert.equal(taps,9);
  }
  controls.clear();let tapCount=0;
  for(const deg of [10,22,23,22,23,22,23]) {
    const a=deg*Math.PI/180;pad.axes=[Math.cos(a),-Math.sin(a)];
    tapCount+=controls.get(0,1,cam).directionTaps.length;controls.endFrame();
  }
  assert.equal(tapCount,1);
  pad.axes=[.2,.15];const neutral=controls.get(0,1,cam);assert.equal(Math.hypot(neutral.x,neutral.z),0);
});

test("an empty shield remains punishable from its flank before a queued paid Step",()=>{
  for(const [angle,range] of [[110,6],[0,6]]) {
    const w=defenseWorld("melody"),trial=startWhiffTrial(w,angle,range,"step");
    for(let f=0;f<58;f++)trial.step(input=>w.tick(input));
    assert.ok(angle?trial.r.hpLost>0 && trial.r.hit<13:trial.r.block>0 && trial.r.hpLost===0);
  }
});


test("taking another hit during an existing half or full burst cannot yield another escape or finisher",()=>{
  for(const state of burstStates(flightBatches.flat()))for(const threat of burstThreats) {
    const w=defenseWorld(state.id);
    const r=runBurstTrial(w,{...state,active:true},threat,"step",1);
    assert.ok(w.f[0].awake && !w.f[0].ultimateUsed);
    assert.ok(!r.activated && r.gas===0 && !r.cut && !r.cleared);
  }
});
