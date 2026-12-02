import test from "node:test";
import assert from "node:assert/strict";
import {PerspectiveCamera} from "three";
import {defenseWorld,measureDefense} from "../scripts/measure-defense.mjs";
import {flightBatches} from "../scripts/flight-chain-cases.mjs";
import {beginDefense} from "../scripts/defense-cases.mjs";
import {Controls,defaults} from "../web/input.js";
import {packInput,unpackInput} from "../web/room-wire.js";
import {dispatch} from "../web/weapons.js";

for(const [n,ids] of flightBatches.entries()) {
  test("four-seat guard, lock, air recovery and get-up clocks, batch "+(n+1),()=>{
    for(const state of measureDefense(ids)) {
      const c=state.cases,tag=[state.id,state.form,state.awake].join("/");
      for(const name of ["switch-hold","switch-boost","switch-step","meleeSwitch-boost","meleeSwitch-step"]) {
        const r=c[name];
        assert.ok(r.switchTo===3 && r.delay===0 && r.angle<.01 && r.motion>.005,tag);
        if(name.endsWith("step")) assert.equal(r.cut,true,tag);
      }
      assert.ok(c["meleeSwitch-step"].faceAngle<40,tag);
      for(const action of ["idle","bd","recovery"])assert.equal(c["entry-"+action].delay,0,tag);
      assert.equal(c["empty-step"].start,13,tag);
      assert.equal(c["empty-boost"].start,2,tag);
      for(const action of ["boost","step"]) {
        const r=c["block-"+action];assert.ok(r.block>0 && r.start===r.block+12 && r.damage===0,tag);
      }
      for(const tail of [8,1]) {
        const r=c["tech-jump-"+tail];
        assert.ok(r.hit && r.tech===r.input && r.cut && !r.protected && r.techDrift>.2 && r.land>r.tech,tag);
      }
      for(const k of ["tech-jump-9","tech-idle","hard-jump"])assert.equal(c[k].tech,null,tag);
      for(const action of ["boost","shield","step"]) {
        const r=c["getup-"+action];assert.ok(r.start===r.getup && r.protected && r.invulEnd===r.getup+72,tag);
        if(action==="boost")assert.equal(r.follow,r.getup+3,tag);
      }
      for(const action of ["jump","step","shield"])for(const offset of [-1,0,1]) {
        const r=c["exit-"+action+"-"+offset];
        assert.equal(r.start,r.getup+72+offset,tag);assert.equal(r.protected,offset<0,tag);
      }
    }
  });
}

test("same controller input and room packet pivot on the new enemy in either team",()=>{
  for(const slot of [0,3]) for(const wire of [false,true]) {
    const w=defenseWorld("melody"),a=w.f[slot],prev=a.opponent;
    const next=w.enemies(a).find(b=>b!==prev);
    a.pos.set(-8,3,-39);a.ground=false;prev.pos.set(-8,0,-24);next.pos.set(9,0,-39);
    const controls=new Controls({binds:defaults}),camera=new PerspectiveCamera();
    camera.lookAt(.4,0,1);
    controls.down("KeyW");controls.down(defaults[0].lock);controls.down("Comma");
    const sample=controls.get(0,1,camera),inputs=[{},{},{},{}];
    assert.ok(sample.lockView && sample.z>.8);
    inputs[slot]=wire?unpackInput(packInput(sample)):sample;w.tick(inputs);
    assert.equal(a.opponent,next);assert.equal(a.mobility,"bd");assert.ok(a.impulse.x>1 && Math.abs(a.impulse.z)<.001);
  }
});

test("a lock-switch Step cuts both real incoming rounds and preserves the outgoing round's target",()=>{
  const w=defenseWorld("melody"),[a,b,,d]=w.f;
  a.pos.set(-8,0,-39);b.pos.set(-8,0,-23);d.pos.set(8,0,-39);d.opponent=a;
  dispatch(w,b,a,b.kit.main_shot);dispatch(w,d,a,d.kit.main_shot);dispatch(w,a,b,a.kit.main_shot);
  const bolts=w.weapons.filter(s=>s.type==="bolt");assert.equal(bolts.length,3);assert.ok(bolts.every(s=>s.locked));
  w.tick([{press:["lock","step"],x:-1,lockView:{x:0,z:1}}]);
  assert.ok(bolts.filter(s=>s.b===a).every(s=>!s.locked));assert.equal(a.opponent,d);
  assert.ok(bolts.some(s=>s.a===a && s.b===b && s.locked));
});

test("guard inputs cannot erase landing, weapon startup or repeated guard hitlock",()=>{
  const w=defenseWorld("melody"),[a,b]=w.f;
  a.land=18;w.tick([{press:["shield"]}]);
  for(let i=0;i<24;i++)w.tick();
  assert.notEqual(a.mobility,"shield");
  w.tick([{releaseShot:true}]);w.tick([{press:["shield"]}]);assert.ok(a.move && a.mobility!=="shield");
  while(a.move)w.tick();
  w.tick([{press:["shield"]}]);const incoming=a.face.clone().negate();
  for(let f=0;f<15;f++){w.hit(b,a,b.kit.main_shot,"shot",incoming);w.tick([{press:f===0?["step"]:[],held:{up:true}}]);assert.equal(a.mobility,"shield");}
  for(let f=0;f<14;f++){w.tick();assert.notEqual(a.mobility,"step");}
});

test("air recovery requires a fresh press and stays vulnerable to follow-up pressure",()=>{
  for(const held of [true,false]) {
    const w=defenseWorld("melody"),[a,b]=w.f;
    const run=beginDefense(w,{id:"melody",form:"base",awake:false},{kind:"tech",action:"idle"});
    let recovered=false;
    for(let f=0;f<82;f++)run.step(inp=>{
      if(a.stun && !a.stop && (held || a.stun===8))inp[0]={held:{jump:true}};
      w.tick(inp);
      if(w.events.some(e=>e.type==="ukemi")){
        assert.ok(!held && !a.wake && !a.escapeGuard);recovered=true;
        assert.ok(w.hit(b,a,b.kit.main_shot,"shot"));assert.ok(a.stun>0 || a.down>0);
      }
    });
    assert.equal(recovered,!held);
  }
});

test("neutral BD after a planted switch faces the new lock and an opposite held dash keeps its inertia",()=>{
  for(const moving of [false,true]){
    const w=defenseWorld("melody"),[a,b,,d]=w.f;
    a.pos.set(-8,3,-39);a.ground=false;b.pos.set(-8,0,-22);d.pos.set(6,0,-39);a.face.set(0,0,1);
    if(moving)a.vel.set(-9,0,0);
    w.tick([{press:["lock","boost"],lockView:{x:0,z:1}}]);
    assert.equal(a.opponent,d);assert.ok((moving?-1:1)*a.impulse.x>1);
  }
});

test("a cross-body Step keeps its new-target turn through hitstop until another tap replaces it",()=>{
  for (const replace of [false,true]) {
    const w=defenseWorld("rin"),[a,b,,d]=w.f;
    a.pos.set(-8,5,-39);a.ground=false;b.pos.set(-8,0,-22);d.pos.set(9,0,-39);
    a.face.set(0,0,-1);a.stop=4;
    w.tick([{press:["lock","step"],x:-1,lockView:{x:0,z:1}}]);
    for(let f=2;f<=4;f++) {
      w.tick([replace && f===3 ? {press:["step"],z:1} : {}]);
      assert.notEqual(a.mobility,"step");
    }
    w.tick();
    assert.equal(a.opponent,d);assert.equal(a.mobility,"step");
    assert.equal(a.lockStepPivot,!replace);assert.ok(a.impulse.z>0);
  }
});
