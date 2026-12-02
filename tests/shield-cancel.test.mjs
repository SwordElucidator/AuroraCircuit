import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PerspectiveCamera } from "three";
import { Match, prepare, redReticle, v } from "../web/combat.js";
import { Controls, defaults } from "../web/input.js";
import { Cpu } from "../web/ai.js";
import { dispatch } from "../web/weapons.js";

const data = prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const fight = (ids = ["melody","dual_k"], range = 16) =>
  new Match(data,ids,{P1Spawn:[0,0,0], EnemySpawn:[range,0,0], radius:120});
const press = key => ({press:[key]});
const gesture = {directionTaps:[{id:"down",x:-1,z:0},{id:"up",x:1,z:0}]};
const hold = {held:{up:true}};
function advance(w, ticks, p1 = {}, p2 = {}) {
  for (let i=0; i<ticks; i++) w.tick([p1,p2]);
}
function until(w, condition, input = {}) {
  for (let i=0; i<180 && !condition(); i++) w.tick([input,{}]);
  assert.ok(condition(),"expected combat state within 180 ticks");
}

test("keyboard and controller raise shield relative to the screen and holding forward has a finite cost",t=>{
  const cam = new PerspectiveCamera();
  const pad = {index:0, axes:[0,0], buttons:[]};
  Object.defineProperty(navigator,"getGamepads",{configurable:true,value:()=>[pad]});
  t.after(()=>delete navigator.getGamepads);
  for (const device of ["pad","keyboard"]) {
    const w=fight(), [a]=w.f, controls=new Controls({binds:defaults});
    const frame=()=>{ w.tick([controls.get(0,1,cam)]); controls.endFrame(); };
    a.face.set(-1,0,0);
    if (device==="pad") pad.axes[1]=1;
    else controls.down("KeyS");
    frame();
    if (device==="pad") pad.axes[1]=-1;
    else { controls.up("KeyS"); controls.down("KeyW"); }
    frame();
    assert.equal(a.mobility,"shield");
    assert.ok(a.face.x>.99);
    const base=a.boost, pos=a.pos.clone();
    for (let i=1;i<90;i++) frame();
    assert.equal(a.mobility,"shield");
    assert.equal(a.boost,base-78);
    assert.deepEqual(a.pos,pos);
    frame();
    assert.equal(a.mobility,"shieldRecovery");
    pad.axes[1]=0;
  }
});

test("tap guard, recovery, directional Step and simultaneous BD have distinct inputs",()=>{
  for (const elapsed of [12,13]) {
    const w=fight(), [a]=w.f;
    w.tick([{directionTaps:[gesture.directionTaps[0]]}]);
    advance(w,elapsed-1);
    w.tick([{directionTaps:[gesture.directionTaps[1]]}]);
    assert.equal(a.mobility,elapsed===12 ? "shield" : "free");
  }
  const w=fight(), [a]=w.f;
  w.tick([gesture]);
  advance(w,11);
  assert.equal(a.mobility,"shield");
  advance(w,10,press("melee"));
  assert.equal(a.mobility,"shieldRecovery");
  assert.equal(a.move,null);
  w.tick([press("melee")]);
  assert.equal(a.move,a.kit.melee);
  for (const [input,mode] of [
    [{...gesture,press:["boost"]},"bd"],
    [{directionTaps:Array(2).fill(gesture.directionTaps[0])},"step"],
  ]) {
    const duel=fight();
    duel.tick([input]);
    assert.equal(duel.f[0].mobility,mode);
  }
});

test("shield resolves before attacks in either seat, repels attached melee and only rewards the first impact",()=>{
  for (const slot of [0,1]) {
    const w=fight(["dual_k","dual_k"],2), a=w.f[slot], b=w.f[1-slot];
    b.begin("melee");
    b.frame=b.move.startup_ticks-1;
    a.boost=40;
    const input=[{},{}]; input[slot]=gesture;
    w.tick(input);
    assert.equal(a.hp,a.def.hp_max);
    assert.equal(a.mobility,"shield");
    assert.ok(b.stun && !b.move);
    assert.deepEqual([a.dv,a.combo,a.aw,a.boost,b.hitCount,b.stats.damage],[0,0,1.5,48,0,0]);
    assert.ok(w.events.some(e=>e.type==="shieldBlock"));
    for (let i=0;i<20;i++) {
      w.tick();
      assert.equal(w.hit(b,a,b.kit.main_shot,"beam",a.face.clone().negate()),false);
    }
    assert.deepEqual([a.aw,a.boost],[1.5,48]);
    w.tick(input.map((_,i)=>i===slot ? press("boost") : {}));
    assert.equal(a.mobility,"shield");
  }
});

test("a held shield catches a real frontal beam and bolt but not crossfire, rear hits or a deployed field",()=>{
  for (const delivery of ["shot","beam","contact","field"]) {
    for (const degrees of [0,69,71,180]) {
      const w=fight(), [a,b]=w.f;
      w.tick([gesture]);
      const dir=v(-Math.cos(degrees*Math.PI/180),0,Math.sin(degrees*Math.PI/180));
      assert.equal(w.hit(b,a,b.kit.melee,delivery,dir),degrees>70 || delivery==="field");
    }
  }
  for (const key of ["main_shot","special_shot"]) {
    const w=fight(["dual_k","caster_a"],10), [a,b]=w.f;
    w.tick([gesture]);
    b.begin(key);
    b.frame=b.move.startup_ticks-1;
    let blocks=0;
    for (let i=0;i<40;i++) {
      w.tick([hold,{}]); blocks+=w.events.filter(e=>e.type==="shieldBlock").length;
    }
    assert.ok(blocks>0,key);
    assert.equal(a.hp,a.def.hp_max,key);
    assert.equal(a.dv,0);
    assert.equal(a.aw,1.5);
  }
});

test("guard cannot interrupt a weapon or hitstun, can be used in airborne overheat, and BD leaves a whiffed guard",()=>{
  for(const state of ["attack","stun","land","down","spawnGuard"]) {
    const w=fight(), [a]=w.f;
    if (state==="attack") a.begin("special_shot"); else a[state]=20;
    w.tick([gesture]);
    assert.notEqual(a.mobility,"shield",state);
    advance(w,25);
    assert.notEqual(a.mobility,"shield",state);
  }
  const w=fight(), [a,b]=w.f;
  a.pos.y=8; a.ground=false; a.hot=true; a.boost=0;
  w.tick([gesture]);
  w.hit(b,a,b.kit.main_shot,"shot",v(-1,0,0));
  assert.deepEqual([a.mobility,a.hot,a.boost,a.pos.y],["shield",false,8,8]);
  const fresh=fight();
  fresh.tick([gesture]); fresh.tick([press("boost")]);
  assert.equal(fresh.f[0].mobility,"bd");
});

test("CPU can guard an approaching round when boost is too low for Step",()=>{
  const w=fight(["dual_k","dual_k"],6), [a,b]=w.f;
  a.boost=10;
  dispatch(w,b,a,b.kit.main_shot);
  const input=new Cpu(3,()=>1).sample(w,a);
  w.tick([input,{}]);
  assert.equal(a.mobility,"shield");
});

test("a routed shot inherits range and target, reacquires after a prior Step and loses guidance to a later Step",()=>{
  for (const outcome of ["red","green","greenToRed","stepBefore","stepAfter","yellow","afterBD"]) {
    const w=fight(["melody","dual_k","caster_a","caster_a"],outcome.startsWith("green") ? 85 : 16);
    const [a,b,,other]=w.f;
    w.tick([{releaseShot:true}]);
    until(w,()=>a.weaponCancelRoutes()?.includes("sub_shot"));
    b.pos.set(outcome==="greenToRed" ? 10 : 65,0,0);
    if (outcome==="stepBefore") w.tick([{},press("step")]);
    if (outcome==="yellow") b.spawnGuard=60;
    if (outcome==="afterBD") {
      w.tick([press("boost")]);
      advance(w,7);
    }
    w.tick([{press:["lock","sub_shot"]}]);
    assert.equal(a.move,a.kit.sub_shot);
    assert.equal(a.opponent,other);
    const target=outcome==="afterBD" ? other : b;
    assert.equal(a.castOpponent,target);
    if (outcome==="stepAfter") w.tick([{},press("step")]);
    if (outcome==="afterBD") target.pos.x=65;
    until(w,()=>w.weapons.some(s=>s.m===a.kit.sub_shot));
    for (const bolt of w.weapons.filter(s=>s.m===a.kit.sub_shot)) {
      assert.equal(bolt.b,target);
      assert.equal(bolt.locked,outcome==="red" || outcome==="stepBefore",outcome);
    }
  }
});

test("a red cancel chain keeps its guidance through a second link while the range reticle is green",()=>{
  const w=fight(["knight_x","dual_k"],34.95), [a,b]=w.f;
  assert.ok(redReticle(a,b));
  w.tick([{x:-1,releaseShot:true}]);
  until(w,()=>a.weaponCancelRoutes()?.includes("sub_shot"),{x:-1});
  assert.equal(redReticle(a,b),false);
  w.tick([press("sub_shot")]);
  assert.ok(a.castRed);
  assert.equal(redReticle(a,b),false);
  until(w,()=>a.weaponCancelRoutes()?.includes("main_shot"));
  const firstShots=new Set(w.weapons);
  w.tick([{releaseShot:true}]);
  assert.equal(a.move,a.kit.main_shot);
  assert.equal(redReticle(a,b),false);
  const secondShot=()=>w.weapons.find(s=>!firstShots.has(s) && s.m===a.kit.main_shot);
  until(w,secondShot);
  assert.ok(secondShot().locked);
  assert.equal(secondShot().b,b);
});

test("a charged release during an attack uses the newly selected enemy and its current range",()=>{
  for (const range of [15,80]) {
    const w=fight(["melody","dual_k","caster_a","rin"],16), [a,,,other]=w.f;
    other.pos.set(0,0,range);
    advance(w,60,{held:{main_shot:true}});
    w.tick([{held:{main_shot:true},press:["sub_shot"]}]);
    assert.equal(a.move,a.kit.sub_shot);
    assert.ok(a.castRed);
    w.tick([{press:["lock"]}]);
    assert.equal(a.move,a.kit.charge_shot);
    assert.equal(a.castOpponent,other);
    assert.equal(a.castRed,range===15);
    assert.equal(a.routedShot,false);
  }
});

test("a red shot cancelled into melee tracks its moving victim beyond blade lock after a search switch",()=>{
  const w=fight(["rin","dual_k","melody","caster_a"],12), [a,b,,other]=w.f;
  a.awaken();
  w.tick([{releaseShot:true}]);
  until(w,()=>a.weaponCancelRoutes()?.includes("melee"));
  a.pos.x=-55;
  w.tick([{press:["lock","melee"]}]);
  assert.equal(a.opponent,other);
  assert.equal(a.castOpponent,b);
  assert.equal(a.move,a.kit.melee);
  assert.ok(a.castRed);
  assert.equal(a.routedShot,false);
  b.pos.z+=8;
  w.tick();
  assert.equal(a.aimPoint.z,b.pos.z);
  assert.equal(a.hitCount,0);
  w.tick([press("step")]);
  until(w,()=>!a.move && a.mobility==="free");
  w.tick([press("melee")]);
  assert.equal(a.castOpponent,other);
  assert.equal(a.castRed,false);
});

test("a direct cancel snapshots damage across BD, awakening waives it, and down value is unchanged",()=>{
  for (const route of ["standalone","cancel","awakened"]) {
    const w=fight(["melody","dual_k"],26), [a,b]=w.f;
    if (route==="awakened") a.awaken();
    if (route!=="standalone") {
      w.tick([{releaseShot:true}]);
      until(w,()=>a.weaponCancelRoutes()?.includes("sub_shot"));
    }
    w.tick([press("sub_shot")]);
    const m=a.kit.sub_shot;
    until(w,()=>w.weapons.some(s=>s.m===m));
    w.tick([press("boost")]);
    assert.equal(a.move,null);
    let hits=0;
    for(let i=0;i<95 && !hits;i++) {
      const rate=b.rate, dv=b.dv;
      w.tick();
      const impact=w.events.find(e=>e.type==="hit" && e.move===m);
      if (!impact) continue;
      hits++;
      const scale=route==="cancel" ? .7 : 1;
      assert.equal(impact.damage,Math.ceil(m.damage*scale*rate/100-1e-9),route);
      assert.ok(b.down || b.dv>=dv+m.down_value,route);
    }
    assert.equal(hits,1,route);
  }
});

test("routed beam ticks get the direct-shot correction while detached funnel rounds keep their own damage",()=>{
  for (const [id,key,delivery,scale] of [
    ["melody","special_shot","beam",.7], ["caster_a","sub_shot","shot",1],
  ]) {
    const w=fight([id,"dual_k"],15), [a,b]=w.f;
    w.tick([{releaseShot:true}]);
    until(w,()=>a.weaponCancelRoutes()?.includes(key));
    w.tick([press(key)]);
    let landed=false;
    for (let t=0;t<150 && !landed;t++) {
      let rate=b.rate;
      w.tick();
      for (const e of w.events.filter(e=>e.type==="hit")) {
        if (e.move.move_id===key && e.delivery===delivery) {
          assert.equal(e.damage,Math.ceil(e.move.damage*scale*rate/100-1e-9),id);
          landed=true;
          break;
        }
        rate=Math.max(e.move.damage_correction_floor_pct,rate-e.move.damage_correction_per_hit_pct);
      }
    }
    assert.ok(landed,id);
  }
});
