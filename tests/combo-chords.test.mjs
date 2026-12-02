import test from "node:test";
import assert from "node:assert/strict";
import {PerspectiveCamera} from "three";
import {Controls,preferences,save} from "../web/input.js";
import {packInput,unpackInput} from "../web/room-wire.js";
import {batches} from "../scripts/measure-roster-handling.mjs";
import {projectileDuel} from "../scripts/measure-projectiles.mjs";

const keys={A:"main_shot",B:"melee",C:"jump"};
const moves={AB:"sub_shot",AC:"special_shot",BC:"special_melee",ABC:"awaken"};
const camera=new PerspectiveCamera();
camera.lookAt(0,0,1);
function permutations(keys) {
  return keys.length===1 ? [keys] : [...keys].flatMap(k=>permutations(keys.replace(k,"")).map(rest=>k+rest));
}
function devices(t) {
  const pads=Array.from({length:4},(_,index)=>({index,axes:[0,0],buttons:Array.from({length:17},()=>({pressed:false}))}));
  const before=Object.getOwnPropertyDescriptor(navigator,"getGamepads");
  Object.defineProperty(navigator,"getGamepads",{configurable:true,value:()=>pads});
  t.after(()=>{if(before) Object.defineProperty(navigator,"getGamepads",before); else delete navigator.getGamepads;});
  return pads;
}
function controls(pads,device,slot,enabled=true) {
  const cfg=preferences(); cfg.comboChords=enabled;
  if(slot>=2) Object.assign(cfg.binds[slot],{main_shot:"KeyV",melee:"KeyB",jump:"KeyC"});
  for(const p of pads) for(const b of p.buttons) b.pressed=false;
  const c=new Controls(cfg);
  function key(k,down) {
    const action=keys[k] ?? k;
    if(device==="pad") pads[slot].buttons[cfg.padBinds[slot][action]].pressed=down;
    else c[down?"down":"up"](cfg.binds[slot][action]);
  }
  const frame=()=>{const s=c.get(slot,4,camera);c.endFrame();return s;};
  return {key,frame,c,cfg};
}
function schedules(length) {
  return length===2 ? [[0,0],[0,1],[0,2]] : [[0,0,0],[0,0,1],[0,1,1],[0,0,2],[0,1,2],[0,2,2]];
}
for (const device of ["keyboard","pad"]) for (const dash of ["boost","double jump"])
  test(device+" "+dash+": Noel buffers one light tap per BD and downs a defender trying to Step",t=>{
  const {key,frame}=controls(devices(t),device,0);
  const w=projectileDuel("noel",15),[a,b]=w.f;
  const rounds=a.ammo.main_shot.n,shots=[],dashes=[],hits=[];
  let nextDash=Infinity, nextTap=1;
  for(let tick=1;tick<=80 && !b.down;tick++) {
    if(dash==="boost"){
      if(tick===nextDash) key("boost",true);
      if(tick===nextDash+1) key("boost",false);
    } else {
      if(tick===nextDash || tick===nextDash+2) key("C",true);
      if(tick===nextDash+1 || tick===nextDash+9) key("C",false);
    }
    if(tick===nextTap) key("A",true);
    if(tick===nextTap+2) key("A",false);
    w.tick([unpackInput(packInput(frame())),hits.length ? {press:["step"],z:1} : {}]);
    for(const e of w.events) {
      if(e.a===a && e.type==="moveRelease") {
        assert.equal(e.move.move_id,"main_shot");
        shots.push(tick);
        if(shots.length<3){nextDash=tick+1;nextTap=tick+(dash==="boost" ? 2 : 4);}
      }
      if(e.a===a && e.type==="dash") dashes.push(tick);
      if(e.a===b && e.type==="hit") hits.push(e.kind);
      assert.ok(e.a!==b || e.type!=="step");
    }
  }
  assert.deepEqual(shots,[10,32,54]);
  assert.deepEqual(dashes,[14,36]);
  assert.deepEqual(hits,["light","light","knockdown"]);
  assert.equal(a.ammo.main_shot.n,rounds-3);
});

for(const device of ["keyboard","pad"]) test(device+": every order and 0/1/2-frame overlap resolves on all four seats",t=>{
  const pads=devices(t);
  for(let slot=0;slot<4;slot++) for(const [gesture,action] of Object.entries(moves))
    for(const order of permutations(gesture)) for(const schedule of schedules(order.length)) {
      const {key,frame}=controls(pads,device,slot);
      const w=projectileDuel("melody",15),[a,b]=w.f; a.aw=a.def.awaken_max;
      const tank=a.boost,hp=b.hp, releases=[];
      let sample;
      for(let f=0;f<=schedule.at(-1);f++) {
        for(let i=0;i<order.length;i++) if(schedule[i]===f) key(order[i],true);
        sample=frame();w.tick([unpackInput(packInput(sample))]);
        releases.push(...w.events.filter(e=>e.type==="moveRelease"));
      }
      const note=device+" P"+(slot+1)+" "+order+" "+schedule;
      assert.deepEqual(sample.press,[action],note);
      assert.ok(!sample.held.jump && !sample.held.melee && !sample.held.main_shot,note);
      assert.equal(a.boost,tank,note);
      assert.equal(b.hp,hp,note);
      assert.equal(a.pos.y,0,note);
      assert.equal(releases.length,0,note);
      if(action==="awaken") {assert.ok(a.awake,note);assert.equal(a.move,null,note);}
      else assert.equal(a.move?.move_id,action,note);
      for(let f=0;f<3;f++){sample=frame();assert.deepEqual(sample.press,[]);w.tick([sample]);}
      for(const k of order) {
        key(k,false);sample=frame();w.tick([sample]);
        assert.equal(sample.releaseShot,false,note);assert.equal(a.charge,0,note);
      }
      assert.ok(!a.queue.has("main_shot") && !a.queue.has("melee") && !a.queue.has("jump"),note);
    }
});

test("back A+B and side B+C keep the direction at the chord edge, including a late direction",t=>{
  const pads=devices(t);
  for (const device of ["keyboard","pad"]) for (const [gesture,dir,field,variant] of [
    ["BA","down","subAxis","veilSidestep"],["CB","right","specialMeleeAxis","horizon"]]) {
    const {key,frame}=controls(pads,device,0);
    const w=projectileDuel("chloe",15),[a]=w.f;
    key(gesture[0],true); w.tick([frame()]); w.tick([frame()]);
    key(dir,true); key(gesture[1],true);
    if(device==="keyboard") key(dir,false);
    const s=unpackInput(packInput(frame()));
    assert.equal(Math.round(s[field][dir==="down"?"z":"x"]),-1);
    w.tick([s]);
    assert.equal(a.move?.variant,variant);
    assert.equal(a.ground,true); assert.equal(a.boost,a.def.boost_max);
  }
});

test("Yura keeps a tapped vault direction through K, touch, and an A+C room frame", t=>{
  const pads=devices(t);
  for (const shortcut of ["K","touch","AC"]) {
    const {key,frame,c}=controls(pads,"keyboard",0);
    const w=projectileDuel("yura",15),[a]=w.f;
    key("up",true);
    if (shortcut==="AC") { key("A",true); key("C",true); }
    else if (shortcut==="touch") c.touchDown("special_shot");
    else key("special_shot",true);
    key("up",false);
    const input=unpackInput(packInput(frame()));
    assert.equal(input.specialShotAxis.z,1,shortcut);
    w.tick([input]);
    for(let i=0;i<27;i++) w.tick();
    assert.ok(a.pos.y>8 && Math.abs(a.pos.z)<.01,shortcut);
    assert.equal(a.ammo.special_shot.n,1);
  }
});

test("holding A past the overlap window preserves the ordinary trigger and the 60F CS",t=>{
  const pads=devices(t);
  for(const device of ["pad","keyboard"]) {
    const {key,frame}=controls(pads,device,0);
    const w=projectileDuel("melody",15),[a]=w.f;
    key("A",true);
    for (let i=0;i<60;i++) w.tick([frame()]);
    assert.equal(a.charge,60);
    key("B",true); key("C",true);
    let s=frame(); assert.deepEqual(s.press,["special_melee"]); assert.ok(s.held.main_shot);
    w.tick([s]); assert.equal(a.charge,60);
    key("B",false); key("C",false); w.tick([frame()]);
    key("A",false); s=frame(); assert.equal(s.releaseShot,true); w.tick([s]);
    assert.ok(a.move?.move_id==="charge_shot" || a.queue.has("charge_shot"));
    assert.equal(a.charge,0); assert.ok(!a.queue.has("main_shot"));

    const short=controls(pads,device,0);
    short.key("A",true); short.frame(); short.frame(); short.frame();
    short.key("B",true);
    assert.deepEqual(short.frame().press,["melee"],"3F is outside the overlap window");
    short.key("A",false); assert.ok(short.frame().releaseShot);
  }
});

test("physical release ends suppression individually, and separate taps never become a chord",t=>{
  const pads=devices(t);
  for (const device of ["keyboard","pad"]) {
    const {key,frame}=controls(pads,device,0);
    key("A",true);key("B",true);assert.deepEqual(frame().press,["sub_shot"]);
    key("A",false); assert.equal(frame().releaseShot,false);
    key("A",true); let s=frame();assert.ok(s.held.main_shot);assert.ok(!s.held.melee);
    key("A",false);key("B",false);s=frame();assert.ok(s.releaseShot);
    key("B",true);frame();key("B",false);frame();
    key("A",true);s=frame();assert.deepEqual(s.press,["main_shot"]);
  }
});

test("0F chant and paid Chimera cannot leak effects before a two-button prefix becomes a burst",t=>{
  const pads=devices(t);
  for(const order of ["ABC","BCA"]) {
    const {key,frame}=controls(pads,"keyboard",0);
    const w=projectileDuel("ak_amiya",15),[a]=w.f;
    a.arts.emotion=3; a.aw=a.def.awaken_max;
    key(order[0],true); key(order[1],true);
    w.tick([frame()]); w.tick([frame()]);
    key(order[2],true); w.tick([frame()]);
    assert.ok(a.awake); assert.equal(a.arts.emotion,3); assert.equal(a.arts.chantUntil,0);
    assert.equal(a.move,null); assert.equal(w.weapons.length,0);
  }
  for(const shortcut of [true,false]) {
    const {key,frame}=controls(pads,"pad",0), w=projectileDuel("ak_amiya",15),[a]=w.f;
    if(shortcut) key("sub_shot",true);
    else {key("A",true);key("B",true);}
    const spent=[];
    for(let i=1;i<=6;i++) {w.tick([frame()]);if(w.events.some(e=>e.type==="moveRelease")) spent.push(i);}
    assert.deepEqual(spent,[shortcut ? 1 : 3]);assert.ok(a.arts.chantUntil>0);
  }
});

test("a held triple awakens once; release and press again during the cut-in queues one ultimate",t=>{
  const pads=devices(t), {key,frame}=controls(pads,"pad",1);
  const w=projectileDuel("melody",15),a=w.f[1]; a.aw=a.def.awaken_max;
  const tick=()=>w.tick([{},frame()]);
  for (const k of "ABC") key(k,true);
  tick();assert.ok(a.awake);
  for(let f=0;f<5;f++) tick();
  assert.ok(!a.queue.has("ultimate"));
  for(const k of "ABC") key(k,false);
  tick();
  for(const k of "CBA") key(k,true);
  tick();assert.ok(a.queue.has("ultimate"));
  while(w.burstCutIn?.remaining>0) tick();
  tick();assert.equal(a.move,a.ultimate);assert.ok(a.ultimateUsed);assert.ok(!a.queue.has("ultimate"));
});

test("immediate melee, double jump BD, direct shortcuts and touch retain their independent edges",t=>{
  const pads=devices(t);
  for(const device of ["pad","keyboard"]) {
    for(const action of ["B","C",...Object.values(moves)]) {
      const {key,frame}=controls(pads,device,0), w=projectileDuel("melody",15),[a]=w.f;
      a.aw=a.def.awaken_max; key(action,true);w.tick([frame()]);
      if(action==="C") {
        assert.ok(!a.ground && a.pos.y>0);
        key("C",false);w.tick([frame()]);key("C",true);w.tick([frame()]);assert.equal(a.mobility,"bd");
      } else if(action==="awaken") assert.ok(a.awake);
      else assert.equal(a.move?.move_id,keys[action]??action);
    }
    const disabled=controls(pads,device,0,false);
    for(const k of "ABC") disabled.key(k,true);
    const s=disabled.frame();assert.ok(s.held.main_shot && s.held.melee && s.held.jump && !s.chord);
    disabled.key("A",false);
    const release=disabled.frame();
    const w=projectileDuel("melody",15);w.tick([s]);w.tick([release]);
    assert.ok(w.f[0].queue.has("main_shot") || w.f[0].move?.move_id==="main_shot");
  }
  const {c,frame}=controls(pads,"keyboard",0);
  for(const k of Object.values(keys)) c.touchDown(k);
  let s=frame();assert.deepEqual(s.press,Object.values(keys));assert.equal(s.chord,undefined);
  c.touchUp("main_shot");c.touchDown("sub_shot");s=frame();
  assert.ok(s.releaseShot);assert.deepEqual(s.press,["sub_shot"]);
});

test("P1–P4 sample independent gestures in one frame and remapping follows the logical action",t=>{
  const pads=devices(t),cfg=preferences();
  Object.assign(cfg.binds[2],{main_shot:"Digit1",jump:"Digit2"});
  [cfg.padBinds[3].melee,cfg.padBinds[3].lock]=[cfg.padBinds[3].lock,cfg.padBinds[3].melee];
  const c=new Controls(cfg);
  c.down(cfg.binds[0].main_shot);c.down(cfg.binds[0].melee);
  for(const k of "BC") pads[1].buttons[cfg.padBinds[1][keys[k]]].pressed=true;
  c.down("Digit1");c.down("Digit2");
  for(const k of "ABC") pads[3].buttons[cfg.padBinds[3][keys[k]]].pressed=true;
  assert.deepEqual([0,1,2,3].map(i=>c.get(i,4,camera).press),[
    ["sub_shot"],["special_melee"],["special_shot"],["awaken"]]);
});

test("preferences default on, remember opt-out and preserve a custom keyboard binding",t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,"localStorage"),items=new Map();
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{
    getItem:k=>items.get(k),setItem:(k,v)=>items.set(k,v)}});
  t.after(()=>{if(previous) Object.defineProperty(globalThis,"localStorage",previous); else delete globalThis.localStorage;});
  const cfg=preferences();assert.equal(cfg.comboChords,true);
  cfg.binds[1].melee="Digit7";cfg.comboChords=false;save(cfg);
  const restored=preferences();assert.equal(restored.comboChords,false);assert.equal(restored.binds[1].melee,"Digit7");
});

test("every official base kit discards a superseded pair even when burst is unavailable",t=>{
  const pads=devices(t),ids=["caster_a","dual_k","polearm_z","mecha_s","knight_x","pyro_f","chloe","eleanor",
    "melody","rin","suzune","yura","noel","sylvie","meridian","ak_amiya"];
  for (const id of ids) for (const order of ["ABC","ACB","BCA"]) {
    const {key,frame}=controls(pads,"keyboard",0),w=projectileDuel(id,15),[a,b]=w.f;
    const count=()=>Object.values(a.ammo).map(r=>r.n);
    const ammo=count(),pos=a.pos.clone(),hp=b.hp,note=id+" "+order;
    if(a.arts) a.arts.emotion=3;
    a.aw=0;key(order[0],true);key(order[1],true);
    w.tick([frame()]);w.tick([frame()]);
    key(order[2],true);w.tick([frame()]);
    for(let i=0;i<8;i++) w.tick([frame()]);
    assert.equal(a.move,null,note);assert.deepEqual(count(),ammo,note);
    assert.ok(a.pos.distanceTo(pos)<.0001,note);assert.equal(b.hp,hp,note);
    assert.equal(w.weapons.length,0,note);assert.equal(a.awake,0,note);
    if(a.arts) {assert.equal(a.arts.emotion,3,note);assert.equal(a.arts.chantUntil,0,note);}
  }
});

test("a pause keeps a consumed A muted; quick separate keyboard taps keep their own edges",t=>{
  const pads=devices(t);
  for (const device of ["keyboard","pad"]) {
    const {key,frame,c}=controls(pads,device,0);
    key("A",true);key("B",true);frame();c.clear(true);c.clear(true);
    assert.ok(!frame().held.main_shot);key("A",false);assert.ok(!frame().releaseShot);
    key("A",true);assert.ok(frame().held.main_shot);key("A",false);assert.ok(frame().releaseShot);
  }
  const {key,frame}=controls(pads,"keyboard",0);
  key("B",true);key("B",false);key("A",true);key("B",true);
  assert.deepEqual(frame().press,["melee","sub_shot"]);
});

test("upgrading a live jump-tap BD restores its interrupted cast; an independent BD stays paid",t=>{
  const pads=devices(t);
  for(const explicit of [false,true]) {
    const {key,frame}=controls(pads,"keyboard",0), w=projectileDuel("melody",15), [a]=w.f;
    a.startMove(a.kit.main_shot,a.axis,a.opponent);
    a.lastJump=w.frame; const main=a.move,tank=a.boost;
    key("C",true);if(explicit) key("boost",true);
    w.tick([frame()]);assert.equal(a.mobility,"bd");
    key("B",true);w.tick([frame()]);
    if(explicit) {assert.equal(a.mobility,"bd");assert.ok(a.boost<tank);}
    else {assert.equal(a.move,main);assert.equal(a.boost,tank);assert.ok(a.queue.has("special_melee"));}
  }
});

test("get-up protection ends on a confirmed 0F attack and a promoted burst retains remaining protection",t=>{
  const pads=devices(t);
  for(const order of ["ABC","BAC"]) {
    const {key,frame}=controls(pads,"keyboard",0),w=projectileDuel("ak_amiya",15),[a]=w.f;
    a.aw=a.def.awaken_max;a.wake=36;
    key(order[0],true);w.tick([frame()]);
    assert.equal(a.wake,order[0]==="B"?0:35);
    key(order[1],true);w.tick([frame()]);assert.equal(a.wake,34);
    key(order[2],true);w.tick([frame()]);assert.ok(a.awake);assert.equal(a.wake,33);assert.equal(a.arts.chantUntil,0);
  }
  const {key,frame}=controls(pads,"keyboard",0),w=projectileDuel("ak_amiya",15),[a]=w.f;
  a.wake=36;key("A",true);key("B",true);w.tick([frame()]);assert.equal(a.wake,35);
  w.tick([frame()]);assert.equal(a.wake,34);w.tick([frame()]);assert.equal(a.wake,0);assert.ok(a.arts.chantUntil>0);
});

test("the online 60 Hz clock keeps the same overlap at 120 Hz polling",t=>{
  const pads=devices(t),{key,c}=controls(pads,"pad",0);
  const sample=f=>{const s=c.get(0,4,camera,f);c.endFrame();return s;};
  key("A",true);sample(15);sample(15);sample(16);sample(16);key("C",true);
  const s=sample(17);assert.deepEqual(s.press,["special_shot"]);assert.equal(s.chordWait,0);
  assert.ok(!s.releaseShot);assert.equal(packInput(sample(17)),0);
});

for(const device of ["keyboard","pad"]) test(device+": a held second jump leaves fresh A+B and B available during BD",t=>{
  const pads=devices(t);
  for(const [buttons,action] of [["AB","sub_shot"],["B","melee"]]) for(const offset of [1,2]) {
    const {key,frame}=controls(pads,device,0);
    key("C",true);frame();key("C",false);frame();key("C",true);frame();
    for(let i=1;i<offset;i++) frame();
    for(const k of buttons) key(k,true);
    assert.deepEqual(frame().press,[action]);
    for(const k of buttons) key(k,false);
    assert.equal(frame().releaseShot,false);
  }
});

for(const device of ["keyboard","pad"]) test(device+": two lateral retaps reverse Step before one main, sub or special input on every official fighter",t=>{
  const pads=devices(t);
  for(const id of batches.flat()) for(const [gesture,expected] of [["A","main_shot"],["AB","sub_shot"],["AC","special_shot"]]) {
    // Isolate the input from authored on-hit finishers such as the twin blades.
    const {key,frame}=controls(pads,device,0),w=projectileDuel(id,75),[a]=w.f;
    if(a.arts) a.arts.emotion=3;
    const steps=[],releases=[];
    let fire=Infinity;
    for(let f=1;f<=90;f++) {
      if(device==="pad") pads[0].axes[0]=[1,3].includes(f)?-1:[11,13].includes(f)?1:0;
      else {
        if([1,2,3,4].includes(f)) key("left",f%2===1);
        if([11,12,13,14].includes(f)) key("right",f%2===1);
      }
      if(f===fire || f===fire+1) for(const button of gesture) key(button,f===fire);
      w.tick([unpackInput(packInput(frame()))]);
      for(const e of w.events) if(e.a===a) {
        if(e.type==="step") {steps.push(a.impulse.clone());if(steps.length===2) fire=f+1;}
        if(e.type==="moveRelease") releases.push(e.move.move_id);
        assert.ok(!["dash","shield","awaken"].includes(e.type),id+" "+gesture);
      }
    }
    assert.equal(steps.length,2,id);
    assert.ok(steps[0].dot(steps[1])<0,id);
    assert.deepEqual(releases,[expected],id);
  }
});
