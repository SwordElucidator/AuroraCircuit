import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Match, prepare} from "../web/combat.js";
import {Cpu} from "../web/ai.js";
import {BURST_STOP_TICKS, ESCAPE_GUARD_TICKS} from "../web/awakening.js";

const data = prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json", import.meta.url))));
const button = {held:{awaken:true}};
function scene(id, range = 12, teams = false) {
  const ids = teams ? [id,"caster_a","caster_a","caster_a"] : [id,"caster_a"];
  return new Match(data, ids, {radius:70,P1Spawn:[0,0,0],EnemySpawn:[range,0,0]});
}
function activate(w) {
  w.f[0].aw = w.f[0].def.awaken_max;
  w.tick([button]);
  assert.ok(w.events.some(e=>e.type === "awaken"));
  assert.deepEqual(w.burstCutIn.casts,[{slot:0,mecha:!!w.f[0].form,full:true}]);
  finishCutIn(w);
}
function pressAgain(w) {
  w.tick();
  w.tick([button]);
}
function drainWeapons(a) {
  for (const r of Object.values(a.ammo)) Object.assign(r,{n:0, reload:5, cd:180});
}
function finishCutIn(w) {
  const frame=w.frame, input=w.inputFrame;
  assert.equal(w.burstCutIn.remaining,BURST_STOP_TICKS);
  for (let i=0;i<BURST_STOP_TICKS;i++) {
    w.tick([button]);
    assert.equal(w.frame,frame);
    assert.equal(w.inputFrame,input+i+1);
    assert.deepEqual(w.events,[]);
  }
}

test("awakening reloads ordinary weapons, preserves the MEPE cooling cycle and releases overheat on activation", () => {
  for (const [id,def] of Object.entries(data.roster)) {
    for (const mecha of def.has_mecha_form ? [false,true] : [false]) {
      const w=scene(id), [a]=w.f;
      if (mecha) a.transform(true);
      drainWeapons(a);
      a.hp -= 95;
      a.boost = 0;
      a.hot = true;
      a.land = 57;
      a.formCD = mecha ? 0 : 90;
      activate(w);
      assert.equal(a.aw,0);
      assert.equal(a.hp,def.hp_max-95);
      assert.equal(a.boost,def.boost_max);
      assert.equal(a.hot,false);
      assert.equal(a.land,0);
      assert.equal(a.formCD,0);
      for (const [key,r] of Object.entries(a.ammo)) {
        if((id==="noel" || id==="sylvie") && key==="special_melee")assert.deepEqual(r,{n:0,cd:179,reload:6});
        else assert.deepEqual(r,{n:a.kit[key].ammo_max,cd:0,reload:0},id+"/"+key);
      }
      for (let i=0; i<15; i++) w.tick([button]);
      assert.equal(a.move,null,"holding the same press cannot trigger the finisher");
    }
  }
});

test("every playable form delivers its finisher through the second button press with empty ordinary magazines", () => {
  const ranges = {sylvie:8,noel:8,dual_k:8, polearm_z:16, knight_x:12, rin:13, suzune:10};
  const names = new Set();
  for (const [id,def] of Object.entries(data.roster)) {
    for (const mecha of def.has_mecha_form ? [false,true] : [false]) {
      const w=scene(id,ranges[id] ?? 20), [a,b]=w.f;
      if (mecha) a.transform(true);
      activate(w);
      drainWeapons(a);
      // Natural recharge is deliberately slower than the opening and second stages.
      const cooldown=300;
      for (const r of Object.values(a.ammo)) r.cd=cooldown;
      a.hp -= 200;
      pressAgain(w);
      assert.equal(a.move,a.ultimate,id);
      assert.ok(w.events.some(e=>e.type === "ultimate" && e.move === a.ultimate));
      assert.equal(w.burstCutIn,null);
      assert.ok(!names.has(a.move.ultimateName));
      names.add(a.move.ultimateName);
      const stages=new Set(), hits=[];
      for (let i=0; i<250 && (i<175 || a.move); i++) {
        if (a.move) stages.add(a.move);
        w.tick();
        assert.equal(w.burstCutIn,null,"later stages do not start another cut-in");
        hits.push(...w.events.filter(e=>e.type==="hit" && e.attacker===a));
      }
      assert.ok(a.ultimateUsed && !a.available("ultimate"),id);
      assert.equal(a.move,null,id);
      for (let stage=a.ultimate; stage; stage=stage.nextStage) assert.ok(stages.has(stage),id);
      const damage=b.def.hp_max-b.hp;
      assert.ok(damage >= 225 && damage <= 350,id+" dealt "+damage);
      assert.ok(hits.some(e=>e.kind==="knockdown"),id);
      assert.ok(hits.every(e=>e.move.ultimateName===a.ultimate.ultimateName),id);
      assert.ok(Object.values(a.ammo).every(r=>r.cd>0),"ordinary cooldown overwritten by "+id);
      if (id==="knight_x") assert.ok(a.hp>def.hp_max-160);
      if (id==="suzune") assert.ok(b.dispirited && b.distracted);
      if (id==="rin") assert.deepEqual(hits.map(e=>e.delivery),["shot","contact"]);
      if (id==="dual_k") assert.deepEqual(hits.map(e=>e.delivery),["contact","contact","shot"]);
      pressAgain(w);
      assert.equal(a.move,null);
    }
  }
});

test("hit-confirmed finishers recover on whiff, interruptions and form changes cannot refund the use", () => {
  for (const id of ["dual_k","yura"]) {
    const w=scene(id,55), [a]=w.f;
    activate(w);
    pressAgain(w);
    const opener=a.move;
    for (let i=0; i<120; i++) {
      w.tick();
      assert.notEqual(a.move,opener.nextStage);
    }
    assert.equal(a.hitCount,0);
    assert.equal(a.ultimateUsed,true);
  }
  const w=scene("mecha_s"), [a,b]=w.f;
  activate(w);
  a.transform(true);
  pressAgain(w);
  assert.equal(a.move,a.def.mechaUltimate);
  assert.ok(w.hit(b,a,{...b.kit.main_shot,applies_stun_ticks:42}));
  assert.equal(a.move,null);
  a.transform(false);
  assert.equal(a.available("ultimate"),false);
  for(let i=0;i<80;i++) w.tick();
  assert.equal(a.hitCount,0);
  a.awake=1;
  w.tick();
  activate(w);
  pressAgain(w);
  assert.equal(a.move,a.def.ultimate);
});

test("the last awakening frame accepts a fresh finisher and a later press requires a new full gauge", () => {
  const w=scene("dual_k"), [a]=w.f;
  w.tick([button]);
  assert.equal(a.awake,0);
  assert.equal(w.burstCutIn,null);
  w.tick();
  activate(w);
  w.tick();
  a.awake=1;
  w.tick([button]);
  assert.ok(a.ultimateUsed);
  assert.equal(a.awake,0);
  for(let i=0;i<175;i++) w.tick();
  pressAgain(w);
  assert.equal(a.move,null);
  assert.equal(a.awake,0);
});

test("simultaneous enemy awakenings share one stop, including in-flight shots, respawn and the round deadline", () => {
  const w=scene("melody",38,true), [a,b,c,d]=w.f;
  c.begin("main_shot");
  for(let i=0;i<c.move.startup_ticks;i++) w.tick();
  const bolt=w.weapons.find(s=>s.type==="bolt");
  assert.ok(bolt);
  a.aw=a.def.awaken_max; b.aw=b.def.awaken_max;
  d.dead=100; d.hp=0;
  w.frame=10798;
  w.tick([button,button,{held:{main_shot:true}}]);
  assert.equal(w.events.filter(e=>e.type==="awaken").length,2);
  assert.deepEqual(w.burstCutIn.casts.map(cast=>cast.slot),[0,1]);
  const snapshot=()=>[w.frame,bolt.age,bolt.pos.toArray(),...w.f.map(f=>
    [f.time,f.frame,f.pos.toArray(),f.hp,f.awake,f.dead,f.boost,f.charge,f.ammo.main_shot.reload])];
  const held=snapshot();
  for(let i=0;i<BURST_STOP_TICKS;i++) {
    w.tick([{}, {}, {x:1,held:{main_shot:true},press:["boost"]}]);
    assert.deepEqual(snapshot(),held);
    assert.deepEqual(w.events,[]);
    assert.equal(w.result,null);
  }
  w.tick([{}, {}, {held:{main_shot:true}}]);
  assert.equal(w.burstCutIn,null);
  assert.equal(w.frame,10800);
  assert.equal(bolt.age,held[1]+1);
  assert.equal(d.dead,98);
  assert.equal(c.charge,2);
  assert.notEqual(c.mobility,"bd");
  assert.notEqual(w.result,null);
});

test("a fresh finisher press during the portrait starts once on the next live frame", () => {
  for (const secondPress of [button,{press:["awaken"]}]) {
    const w=scene("melody"), [a]=w.f;
    a.aw=a.def.awaken_max;
    w.tick([button]);
    const frame=w.frame;
    w.tick();
    w.tick([secondPress]);
    for (let i=2;i<BURST_STOP_TICKS;i++) w.tick();
    assert.equal(w.frame,frame);
    assert.equal(a.move,null);
    assert.equal(a.ultimateUsed,false);
    w.tick();
    assert.equal(w.events.filter(e=>e.type==="ultimate").length,1);
    assert.equal(a.move,a.ultimate);
    assert.equal(w.burstCutIn,null);
    const actionFrame=a.frame;
    w.tick();
    assert.equal(w.frame,frame+2);
    assert.equal(a.frame,actionFrame+1);
    assert.ok(!w.events.some(e=>e.type==="ultimate"));
  }
});

test("meter follows actual HP loss, keeps fractional hits and announces the first full crossing", () => {
  const w=scene("melody"), [a,b]=w.f;
  const shot={...a.kit.main_shot,damage:1,down_value:0,damage_correction_per_hit_pct:0};
  for(let i=0;i<100;i++) assert.ok(w.hit(a,b,shot,"beam"));
  assert.deepEqual([a.aw,b.aw],[1,3]);
  a.aw=99.99; b.aw=99.97; b.hp=1;
  assert.ok(w.hit(a,b,{...shot,damage:300},"shot"));
  assert.deepEqual([a.aw,b.aw],[100,100]);
  assert.deepEqual(w.events.filter(e=>e.type==="awakenReady").map(e=>e.a.slot),[0,1]);

  const other=scene("melody"), [c,d]=other.f;
  d.hp=20;
  other.hit(c,d,{...shot,damage:300});
  assert.deepEqual([c.aw,d.aw],[.2,.6]);
});

test("either seat can burst on the hit that fills its meter, escape a combo and act after the freeze", () => {
  for (const slot of [0,1]) for (const down of [false,true]) {
    const w=scene("melody",3), a=w.f[slot], enemy=w.enemy(a);
    enemy.begin("melee");
    a.aw=97;
    const strike={...enemy.kit.melee,damage:100,down_value:down ? 100 : 20,launch_speed:6};
    assert.ok(w.hit(enemy,a,strike,"contact"));
    assert.ok(a.stop && (down ? a.down : a.stun));
    const lostHP=a.hp, before=enemy.pos.distanceTo(a.pos), inputs=[];
    inputs[slot]=button;
    w.tick(inputs);
    assert.ok(w.events.some(e=>e.type==="awaken" && e.a===a && e.escape));
    assert.deepEqual([a.aw,a.stop,a.stun,a.down,a.combo,a.dv,a.rate,a.hp],[0,0,0,0,0,0,100,lostHP]);
    assert.ok(enemy.pos.distanceTo(a.pos)>=before+2.99);
    assert.ok(enemy.stun && !enemy.move);
    assert.equal(enemy.hp,enemy.def.hp_max);
    const frame=w.frame;
    for (let i=0;i<BURST_STOP_TICKS;i++) w.tick(inputs);
    assert.equal(w.frame,frame);
    inputs[slot]={press:["sub_shot"]};
    w.tick(inputs);
    assert.equal(a.move?.move_id,"sub_shot");
    assert.ok(!a.ultimateUsed && !w.burstCutIn);
    for (let i=1;i<=ESCAPE_GUARD_TICKS;i++) {
      if (i>1) w.tick();
      assert.equal(w.hit(enemy,a,strike,"beam"),false);
    }
    w.tick();
    assert.ok(w.hit(enemy,a,strike,"beam"));
  }
});

test("a held early press cannot escape on fill, and a finisher, KO or wake guard cannot burst out", () => {
  const w=scene("melody"), [a,b]=w.f;
  a.stun=30; a.aw=99.7;
  w.tick([button]);
  w.hit(b,a,{...b.kit.main_shot,damage:10,down_value:0});
  assert.equal(a.aw,100);
  w.tick([button]);
  assert.equal(w.burstCutIn,null);
  w.tick(); w.tick([button]);
  assert.ok(w.events.some(e=>e.type==="awaken" && e.escape));
  for(const state of [{awake:90,stun:10},{hp:0},{dead:30,hp:0},{wake:10},{spawnGuard:10}]) {
    const match=scene("melody"); Object.assign(match.f[0],{aw:100},state);
    match.tick([{press:["awaken"]}]);
    assert.equal(match.burstCutIn,null);
    assert.equal(match.f[0].ultimateUsed,false);
  }
});

test("escape repulsion respects teams, cover and distance, and simultaneous escapes share one stop", () => {
  const w=scene("melody",3,true), [a,b,ally,other]=w.f;
  ally.pos.copy(a.pos);
  a.stun=b.stun=12; a.aw=b.aw=100;
  w.tick([button,button]);
  assert.deepEqual(w.burstCutIn.casts.map(c=>c.slot),[0,1]);
  assert.ok(!a.stun && !b.stun);
  assert.ok(ally.stun && other.stun); // Each was in reach of the opposite caster.
  for(const range of [3,12]) {
    const match=scene("melody",range,true), [caster,target,partner]=match.f;
    if(range===3) match.terrain.clip=()=>0;
    caster.stun=18; caster.aw=100; partner.pos.copy(caster.pos);
    const old=target.pos.clone();
    match.tick([button]);
    assert.ok(target.pos.equals(old) && !target.stun && !partner.stun);
  }
});

test("an unspent finisher can cancel regular recovery and a protected target still gets no damage", () => {
  const w=scene("melody"), [a,b]=w.f;
  activate(w);
  w.tick([{press:["sub_shot"]}]);
  while(a.frame<a.move.cancel_window_start) w.tick();
  b.spawnGuard=220;
  w.tick([button]);
  assert.equal(a.move,a.ultimate);
  for(let i=0;i<150;i++) w.tick();
  assert.equal(b.hp,b.def.hp_max);
});

test("CPU makes a second, separate press at attack range; an impact shockwave can knock down both enemies", () => {
  const w=scene("polearm_z",12,true), [a,b,ally,other]=w.f;
  other.pos.copy(b.pos);
  other.pos.z+=4;
  const cpu=new Cpu(2,()=>.9);
  a.hp=Math.floor(a.def.hp_max*.45);
  a.aw=a.def.awaken_max;
  let awakenings=0, finishers=0, splash=false;
  for(let i=0;i<100;i++) {
    w.tick([cpu.sample(w,a)]);
    awakenings+=w.events.filter(e=>e.type==="awaken").length;
    finishers+=w.events.filter(e=>e.type==="ultimate").length;
    if(b.down && other.down) splash=true;
  }
  assert.equal(awakenings,1);
  assert.equal(finishers,1);
  assert.ok(splash);
  assert.equal(ally.hp,ally.def.hp_max);
});
