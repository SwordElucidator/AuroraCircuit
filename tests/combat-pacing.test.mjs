import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CHARGE_TICKS, Match, prepare } from "../web/combat.js";
import { applyCombatPacing } from "../web/combat-pacing.js";

const raw = JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url)));
const data = prepare(raw);
const forms = Object.values(data.roster).flatMap(def => def.has_mecha_form
  ? [[def,true],[def,false]] : [[def,false]]);

test("all 16 forms meet primary and neutral melee timing floors and preparation is idempotent", () => {
  assert.equal(forms.length,16);
  assert.equal(raw.roster.dual_k.moves.main_shot.startup_ticks,2);
  const again = prepare(data);
  for (const [def,armored] of forms) {
    const kit = armored ? def.mecha : def.moves;
    const {main_shot:main, melee, melee_2, melee_3} = kit;
    assert.equal(again.roster[def.character_id],def);
    if (def.character_id==="sylvie") {
      assert.deepEqual([main.startup_ticks,main.active_ticks,main.recovery_ticks,main.cooldown_ticks],[9,4,24,15]);
      assert.deepEqual([melee.startup_ticks,melee_2.startup_ticks,melee_3.startup_ticks],[14,11,14]);
      continue;
    }
    if (main.paceClass==="vulcan") assert.equal(main.startup_ticks,11);
    else if (main.paceClass==="shortBeam") assert.equal(main.startup_ticks,17);
    else if (main.paceClass==="rifle") assert.ok(main.startup_ticks>=7 && main.startup_ticks<=10);
    else assert.ok(main.startup_ticks>=9 && main.startup_ticks<=10);
    assert.ok(main.cooldown_ticks >= 14 && main.cooldown_ticks <= 16);
    const total=main.startup_ticks+main.active_ticks+main.recovery_ticks;
    if (main.paceClass==="shortBeam") assert.equal(total,56);
    else assert.ok(total>=45 && total<=49);
    const neutralOpener = {rin:14,dual_k:15,yura:15,knight_x:15,polearm_z:16};
    assert.equal(melee.startup_ticks,armored ? 18 : neutralOpener[def.character_id] ?? 17,def.character_id);
    assert.ok(melee_2.startup_ticks >= 12 && melee_3.startup_ticks >= 13);
  }
});

test("heavy charged shots fire earlier while Lily's back-input volley stays faster", () => {
  for (const [id, armored, back, releaseFrame] of [
    ["mecha_s",false,false,22], ["mecha_s",true,false,22], ["mecha_s",true,true,20],
    ["knight_x",false,false,22], ["polearm_z",false,false,22], ["dual_k",false,false,12],
  ]) {
    const w = new Match(data,[id,"dual_k"],{radius:90,P1Spawn:[0,0,0],EnemySpawn:[0,0,30]});
    const [a] = w.f;
    if (armored) a.transform(true);
    const move = back ? a.kit.charge_shot.branch : a.kit.charge_shot;
    for (let i=0;i<CHARGE_TICKS;i++) w.tick([{held:{main_shot:true}}]);
    for (let frame=1;frame<=releaseFrame;frame++) {
      w.tick([{z:back ? -1 : 0}]);
      assert.equal(w.weapons.some(s=>s.a===a && s.m===move),frame===releaseFrame,id);
    }
    assert.equal(move.cancel_window_start, releaseFrame + move.active_ticks);
  }
});

test("tapped dash directions survive startup and a held new direction can steer a free dash",()=>{
  for (const [id,key] of [["rin","special_shot"],["yura","special_shot"],["pyro_f","sub_shot"]]) {
    for (const steer of [false,true]) for (const side of [-1,1]) {
      const w=new Match(data,[id,"melody"],{radius:80,P1Spawn:[0,0,0],EnemySpawn:[12,0,0]});
      const [a]=w.f;
      w.tick([{press:[key], z:side}]);
      for(let i=0;i<16;i++) w.tick([steer ? {z:-side} : {}]);
      assert.ok(a.pos.z*(steer ? -side : side)>2,id);
    }
  }
});

test("aimed rail rounds punish a landing at 36 metres while a light landing allows Step",()=>{
  for (const [id,key,windup] of [["melody","sub_shot",16],["noel","charge_shot",18]]) {
    for (const overheat of [false,true]) {
      const w=new Match(data,[id,"melody"],{radius:96,P1Spawn:[0,0,0],EnemySpawn:[36,0,0]});
      const [a,b]=w.f, charge={held:{main_shot:true}};
      if(key==="charge_shot") for(let i=0;i<CHARGE_TICKS;i++) w.tick([charge]);
      b.ground=false;b.pos.y=.01;b.vel.y=-1;b.boost=overheat ? 0 : b.def.boost_max;b.hot=overheat;
      w.tick([key==="charge_shot" ? charge : {}]);
      const landingFrames=overheat ? 43 : 22;
      assert.equal(b.land,landingFrames);
      let fired,hit,stepped;
      for(let t=1;t<=75;t++) {
        const attack=t===1 && key==="sub_shot" ? {press:[key]} : {};
        w.tick([attack,{press:["step"],z:1}]);
        if(w.events.some(e=>e.type==="fire" && e.a===a)) fired??=t;
        if(w.events.some(e=>e.type==="hit" && e.attacker===a)) hit??=t;
        if(w.events.some(e=>e.type==="step" && e.a===b)) stepped??=t;
      }
      assert.equal(fired,windup);
      if(!overheat) {assert.ok(stepped);assert.equal(hit,undefined);}
      else {assert.ok(hit<=landingFrames);assert.ok(!stepped || stepped>hit);}
    }
  }
});

test("a longer beam tell permits a late step and a rifle still gains flight time with distance", () => {
  function primary(pilot,gap,dodgeAt) {
    const w=new Match(data,[pilot,"dual_k"],{radius:90,P1Spawn:[0,0,0],EnemySpawn:[gap,0,0]});
    let release,hit;
    for(let t=1;t<=80;t++) {
      const evade=dodgeAt && t>=dodgeAt;
      w.tick([t===1 ? {releaseShot:true} : {},evade ? {z:1,press:t===dodgeAt ? ["step"] : []} : {}]);
      if(w.events.some(e=>e.type==="moveRelease" && e.a===w.f[0])) release=t;
      if(w.f[1].hp<w.f[1].def.hp_max) hit??=t;
    }
    return [release,hit];
  }
  assert.deepEqual(primary("dual_k",3),[7,9]);
  assert.deepEqual(primary("dual_k",20),[7,40]);
  assert.deepEqual(primary("eleanor",20),[17,26]);
  assert.deepEqual(primary("eleanor",20,16),[17,undefined]);
});

test("the neutral saber shows its tell at four metres, gives a step to either side and keeps its reach", () => {
  for (const [gap,side,expectedHits] of [[4,0,[17]],[4,-1,[]],[4,1,[]],[8,0,[]]]) {
    const w=new Match(data,["melody","dual_k"],{radius:90,P1Spawn:[0,0,0],EnemySpawn:[gap,0,0]});
    const hits=[],steps=[];
    for (let tick=1;tick<=70;tick++) {
      w.tick([tick===1 ? {press:["melee"]} : {}, side && tick===12 ? {z:side,press:["step"]} : {}]);
      for (const e of w.events) {
        if (e.type==="hit") hits.push(tick);
        if (e.type==="step") steps.push(tick);
      }
    }
    assert.deepEqual(hits,expectedHits);
    assert.deepEqual(steps,side ? [12] : []);
  }
});

test("Rin's opener closes earlier while its cutting side and the defender's Step still matter", () => {
  function firstHit(gap,action,side=0) {
    const w=new Match(data,["rin","melody"],{radius:90,P1Spawn:[0,0,0],EnemySpawn:[gap,0,0]});
    for(let f=1;f<=60;f++){
      const defense=action && f>=9 && f<21 ? {z:side,press:f===9 ? [action] : []} : {};
      w.tick([f===1 ? {press:["melee"]} : {},defense]);
      if (w.events.some(e=>e.type==="hit")) return f;
    }
  }
  assert.deepEqual([3,5,7,10].map(gap=>firstHit(gap)),[15,17,20,undefined]);
  assert.ok(firstHit(5,"boost",-1));
  assert.equal(firstHit(5,"boost",1),undefined);
  for(const side of [-1,1]) assert.equal(firstHit(5,"step",side),undefined);
});

test("a defender trying Step each tick regains control after contact, shot and bind recovery in either seat", () => {
  for (const [id,input,hitTick,stun,firstStep] of [
    ["melody",{press:["melee"]},17,40,[62,63]],
    ["melody",{releaseShot:true},12,42,[58,58]],
    ["rin",{press:["sub_shot"]},21,70,[95,95]],
  ]) for (const seat of [0,1]) {
    const ids=["dual_k","dual_k"]; ids[seat]=id;
    const w=new Match(data,ids,{radius:90,P1Spawn:[0,0,0],EnemySpawn:[4,0,0]});
    const defender=w.f[1-seat];
    let hit,step;
    for (let tick=1;tick<=110 && !step;tick++) {
      const attack=tick===1 ? input : {}, evade=hit ? {press:["step"],z:1} : {};
      w.tick(seat ? [evade,attack] : [attack,evade]);
      if (w.events.some(e=>e.type==="hit" && e.a===defender)) {
        hit=tick;
        assert.equal(defender.stun,stun);
      }
      if (w.events.some(e=>e.type==="step" && e.a===defender)) step=tick;
    }
    assert.equal(hit,hitTick);
    assert.equal(step,firstStep[seat]);
  }
});

test("a counter against a detached blade cannot shorten the bind on its pilot", () => {
  const w=new Match(data,["sylvie","chloe"],{radius:90,P1Spawn:[0,0,0],EnemySpawn:[12,0,0]});
  const [guard,pilot]=w.f;
  w.tick([{}, {press:["special_shot"]}]);
  for (let i=0;i<45 && !w.weapons.some(s=>s.cutMove);i++) w.tick();
  const arm=w.weapons.find(s=>s.cutMove);
  assert.ok(arm);
  w.tick([{x:-1,press:["melee"]}]);
  while (guard.frame<guard.move.counter_window_start) w.tick();
  assert.ok(w.hit(guard,pilot,pilot.kit.charge_shot,"beam"));
  const remaining=pilot.stun;
  assert.equal(remaining,76);
  assert.equal(w.hit(pilot,guard,arm.cutMove,"contact"),false);
  assert.equal(w.events.at(-1).type,"counter");
  assert.equal(pilot.stun,remaining);
});

test("shared move references use one retiming across branches, stages and repeated kit visits", () => {
  const attack = {move_id:"melee_2", startup_ticks:10, active_ticks:7, recovery_ticks:20,
    cancel_window_start:16, cancel_window_end:36, melee_rehit_interval_ticks:3,
    melee_lunge_speed:25, hitstun_ticks_override:30};
  const next = {...attack}, stage = {...attack, nextStage:next};
  const parent = {...attack, branch:next, extraBranches:[next], nextMelee:next,
    branches:{left:next}, followup:next, onHitRush:next};
  for (let i=0;i<2;i++) applyCombatPacing({melee:parent, melee_2:next},stage);
  for (const m of [next,stage,parent]) {
    assert.deepEqual([m.startup_ticks,m.active_ticks,m.recovery_ticks,m.melee_rehit_interval_ticks],[13,7,23,3]);
    assert.deepEqual([m.cancel_window_start,m.cancel_window_end,m.hitstun_ticks_override,m.melee_lunge_speed],[19,42,30,22]);
  }
});

test("contact hitstop distinguishes light and heavy hits, finishers, projectiles and overrides", () => {
  for (const [delivery,damage,down,override,expected] of [
    ["contact",99,0,0,5], ["contact",100,0,0,9], ["contact",100,100,0,11],
    ["contact",99,0,20,15], ["contact",100,100,20,16], ["contact",100,0,1,1],
    ["shot",99,0,0,3], ["shot",100,0,0,6], ["beam",100,0,0,2],
  ]) {
    const w=new Match(data,["knight_x","dual_k"],{radius:80,P1Spawn:[0,0,0],EnemySpawn:[2,0,0]});
    const [a,b]=w.f;
    const m={...a.kit.melee, damage,down_value:down,hitstop_ticks_override:override,is_beam:delivery==="beam"};
    assert.ok(w.hit(a,b,m,delivery));
    assert.equal(b.stop,expected);
    assert.equal(a.stop,delivery==="contact" ? expected : 0);
  }
});

for (const [def,armored] of forms) test(def.character_id+(armored ? " armored" : "")+" links all three neutral melee inputs without a gap in hitstun", () => {
  for (const slot of [0,1]) playString(def,armored,slot);
});

function playString(def,armored,slot) {
  const ids = ["caster_a","caster_a"];
  ids[slot] = def.character_id;
  const w = new Match(data,ids,{radius:80,P1Spawn:[0,0,0],EnemySpawn:[2,0,0]});
  const a=w.f[slot], b=w.f[1-slot];
  function tick(input={}) { w.tick(slot ? [{},input] : [input,{}]); }
  if (armored) a.transform(true);
  const order = [], taps = new Set();
  tick({press:["melee"]});
  for (let i=0;i<210 && !b.down;i++) {
    const m = a.move;
    const tap = m && m !== a.kit.melee_3 && a.struckAt.has(b.slot) && !taps.has(m);
    if (tap) taps.add(m);
    if (order.length) assert.ok(b.stop || b.stun,"defender recovered during "+m?.move_id);
    tick(tap ? {press:["melee"]} : {});
    for (const e of w.events) if (e.type==="hit" && e.attacker===a && order.at(-1)!==e.move)
      order.push(e.move);
  }
  assert.deepEqual(order.map(m=>m.move_id),["melee","melee_2","melee_3"]);
  assert.ok(b.down);
}

test("unrouted inputs wait through natural recovery while a legal link can skip its tail", () => {
  function duel() {
    return new Match(data,["melody","caster_a"],{radius:90,P1Spawn:[0,0,0],EnemySpawn:[0,0,30]});
  }
  const w=duel(), [a]=w.f, main=a.kit.main_shot;
  w.tick([{releaseShot:true}]);
  const total=main.startup_ticks+main.active_ticks+main.recovery_ticks;
  assert.equal(main.startup_ticks,8);
  assert.equal(total,47);
  assert.ok(!main.cancel_routes.includes("melee"));
  for (let frame=2;frame<=total;frame++) {
    w.tick([{press:["melee"]}]);
    assert.equal(a.move,frame<total ? main : null);
  }
  w.tick();
  assert.equal(a.move,a.kit.melee);
  const linked=duel(), [gun]=linked.f;
  linked.tick([{releaseShot:true}]);
  while(gun.frame<main.cancel_window_start) linked.tick();
  linked.tick([{press:["sub_shot"]}]);
  assert.equal(gun.move,gun.kit.sub_shot);
  assert.equal(gun.canceledMove,main);
  assert.equal(gun.frame,1);
});
test("an inertia jump after a paid BD cancel cannot bypass BD weapon startup",()=>{
  const w=new Match(data,["melody","caster_a"],{radius:90,P1Spawn:[0,0,0],EnemySpawn:[0,0,25]});
  const [a]=w.f;
  w.tick([{releaseShot:true}]);
  const startBoost=a.boost;
  w.tick([{x:1,press:["boost"]}]);
  assert.ok(w.events.some(e=>e.type==="cancelSnap") && a.boost<startBoost);
  w.tick([{x:1,press:["jump","sub_shot"]}]);
  assert.equal(a.mobility,"inertiaJump");
  for(let i=1;i<6;i++){
    assert.equal(a.move,null);
    w.tick();
  }
  assert.equal(a.move,a.kit.sub_shot);
  assert.equal(a.frame,1);
});
