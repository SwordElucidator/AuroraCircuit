import test from "node:test";
import assert from "node:assert/strict";
import {canAimAt, redReticle, yellowLock, WAKE_GUARD_FRAMES} from "../web/combat.js";
import {dispatch} from "../web/weapons.js";
import {lockPhase} from "../web/battle-hud.js";
import {fighterPalette,fighterTint} from "../web/fighter-material.js";
import {Cpu} from "../web/ai.js";
import {projectileDuel} from "../scripts/measure-projectiles.mjs";

const press = key => ({press:[key]});
function inputs(actor,input) {
  const seats=[{},{}];
  seats[actor.slot]=input;
  return seats;
}
// Leave one tick of a real knockdown. The next simulation tick is get-up F1.
function knockdown(w,b) {
  const a=w.enemy(b);
  assert.ok(w.hit(a,b,{...a.kit.main_shot,damage:10,down_value:100},"shot"));
  for(let n=0;n<150 && (b.stop || b.down>1);n++) w.tick();
  assert.equal(b.down,1);
}
function scene(slot=1) {
  const w=projectileDuel("melody",12), b=w.f[slot],a=w.enemy(b);
  knockdown(w,b);
  return {w,a,b};
}
function lock(a,b) {return lockPhase(yellowLock(b),redReticle(a,b));}

// Overlap an ordinary round with the torso for this tick only, independently
// of target speed or guidance. The normal projectile and damage pipeline runs.
function incoming(w,a,b) {
  dispatch(w,a,b,a.kit.main_shot);
  const round=w.weapons.at(-1);
  round.pos.copy(b.pos);round.pos.y+=1;
  round.lifetime=1;
  return round;
}
function maneuver(f) {
  if (f<=4) return {x:1};
  if (f===5) return {x:1,press:["step"]};
  if (f===16) return {x:1,held:{boost:true},press:["boost"]};
  if (f>16 && f<23) return {x:1,held:{boost:true}};
  if (f===23) return {x:1,press:["jump"]};
  if (f===30) return {press:["shield"],held:{up:true}};
  if (f>30 && f<=39) return {held:{up:true}};
  return {};
}

test("idle or maneuvering, natural get-up is yellow and immune on F1–72 and hittable on F73 in either seat",()=>{
  assert.equal(WAKE_GUARD_FRAMES,72);
  for(const slot of [0,1]) for(const moving of [false,true]) {
    const {w,a,b}=scene(slot),hp=b.hp,origin=b.pos.clone();
    const phases=new Map([[5,"step"],[16,"bd"],[23,"inertiaJump"],[30,"shield"]]);
    for(let f=1;f<=73;f++) {
      incoming(w,a,b);
      w.tick(inputs(b,moving ? maneuver(f) : {}));
      const protectedFrame=f<=72;
      assert.equal(b.wake,Math.max(0,73-f),"F"+f);
      assert.equal(lock(a,b),protectedFrame ? "immune" : "engaged");
      assert.equal(canAimAt(a,b,a.kit.main_shot),!protectedFrame);
      assert.equal(w.events.some(e=>e.type==="hit" && e.a===b),!protectedFrame,"pressure F"+f);
      assert.equal(b.hp===hp,protectedFrame);
      if(moving && phases.has(f)) assert.equal(b.mobility,phases.get(f));
      if(f===4) assert.equal(b.pos.distanceTo(origin)>.05,moving);
      if(f===23 && moving) assert.ok(b.vel.y>0 && !b.ground);
      if(f===30 && moving) assert.ok(!w.events.some(e=>e.type==="shieldBlock"));
    }
  }
});

test("F15 main, melee, weapon and charged release drop get-up protection on the accepted startup frame",()=>{
  const actions=[
    ["main_shot",{releaseShot:true}], ["melee",press("melee")],
    ["sub_shot",press("sub_shot")], ["special_shot",press("special_shot")],
    ["special_melee",press("special_melee")], ["charge_shot",{releaseShot:true}],
  ];
  for(const slot of [0,1]) for(const [key,input] of actions) {
    const w=projectileDuel("melody",12),b=w.f[slot],a=w.enemy(b);
    if(key==="charge_shot") {
      assert.ok(w.hit(a,b,{...a.kit.main_shot,damage:10,down_value:100},"shot"));
      while(b.down>1 || b.stop) w.tick(inputs(b,{held:{main_shot:true}}));
    } else knockdown(w,b);
    for(let f=1;f<=14;f++) {
      w.tick(inputs(b,key==="charge_shot" ? {held:{main_shot:true}} : {}));
      assert.equal(b.wake,73-f);
      assert.equal(lock(a,b),"immune");
      assert.equal(w.hit(a,b,a.kit.main_shot),false);
    }
    w.tick(inputs(b,input));
    assert.equal(b.move?.move_id,key);
    assert.equal(b.wake,0);
    assert.equal(lock(a,b),"engaged");
    assert.ok(w.hit(a,b,a.kit.main_shot),"first startup tick "+key);
    assert.equal(b.move,null);
  }
});

test("same-tick melee pressure catches an F15 startup independent of slot order",()=>{
  for(const slot of [0,1]) {
    const {w,a,b}=scene(slot);
    for(let f=1;f<15;f++) w.tick();
    a.pos.copy(b.pos).addScaledVector(a.face,-1.5);
    const strike=a.kit.melee;
    assert.ok(a.begin("melee"));
    a.frame=strike.startup_ticks-1;
    const hp=b.hp;
    w.tick(inputs(b,{releaseShot:true}));
    assert.equal(b.wake,0);
    assert.ok(b.hp<hp && !b.move && b.stun>0);
    assert.ok(w.events.some(e=>e.type==="hit" && e.a===b && e.delivery==="contact"));
    assert.equal(lock(a,b),"engaged");
  }
});

test("F1 allows jump and shield; an unavailable or buffered weapon consumes no protection",()=>{
  for(const key of ["jump","shield"]) {
    const {w,a,b}=scene();
    w.tick(inputs(b,press(key)));
    if(key==="jump") assert.ok(!b.ground && b.vel.y>0);
    else assert.equal(b.mobility,"shield");
    assert.equal(b.wake,72);
    assert.equal(lock(a,b),"immune");
  }
  const {w,a,b}=scene();
  w.tick();b.ammo.main_shot.n=0;
  w.tick(inputs(b,{releaseShot:true}));
  assert.ok(w.events.some(e=>e.type==="ammoEmpty" && e.a===b));
  assert.equal(b.move,null);assert.equal(b.wake,71);
  w.tick(inputs(b,{x:1,press:["step","melee"]}));
  assert.equal(b.mobility,"step");
  assert.equal(b.move,null);assert.equal(b.wake,70);
  assert.equal(lock(a,b),"immune");
});

test("ordinary awakening keeps the wake guard through the cut-in; starting the ultimate removes it",()=>{
  const {w,a,b}=scene();
  for(let f=1;f<15;f++) w.tick();
  b.aw=b.def.awaken_max;
  w.tick(inputs(b,press("awaken")));
  assert.ok(w.events.some(e=>e.type==="awaken" && !e.escape));
  assert.ok(b.awake && b.wake===58 && !b.escapeGuard);
  const palette=fighterPalette(b.def);
  fighterTint(palette,b,{},0);
  assert.ok(palette.stateTint.value.z>palette.stateTint.value.x);
  while(w.burstCutIn?.remaining) {
    w.tick();assert.equal(b.wake,58);assert.equal(lock(a,b),"immune");
  }
  w.tick(inputs(b,press("awaken")));
  assert.ok(b.ultimateUsed && b.move.ultimateName);
  assert.equal(b.wake,0);
  assert.equal(w.events.filter(e=>e.type==="ultimate" && e.a===b).length,1);
  assert.equal(lock(a,b),"engaged");
});

test("the reticle reacquires on wake exit; a cast made on yellow never regains guidance",()=>{
  for(const early of [false,true]) for(const slot of [0,1]) {
    const {w,a,b}=scene(slot);
    const exit=early ? 15 : 73;
    for(let f=1;f<exit-1;f++) w.tick();
    w.tick(inputs(a,{releaseShot:true}));
    assert.ok(a.castYellow && !a.hadAim);
    const round=incoming(w,a,b);
    round.pos.copy(a.pos);round.pos.y+=1;round.lifetime=30;
    assert.ok(!round.locked);
    w.tick(inputs(b,early ? {releaseShot:true} : {}));
    assert.ok(!b.wake && a.castYellow && !round.locked);
    assert.equal(lock(a,b),"engaged");
    while(a.move && !a.moveSpent) w.tick();
    const s=w.weapons.find(s=>s.a===a && s!==round);
    assert.ok(s && !s.locked);
  }
});

test("two fighters attacking from yellow on the same tick see each other's new lock",()=>{
  const w=projectileDuel("melody",12),[a,b]=w.f;
  // Simultaneous knockdowns naturally occur in a team fight.
  a.down=b.down=1;
  w.tick([{releaseShot:true},{releaseShot:true}]);
  for(const fighter of [a,b]) {
    assert.equal(fighter.wake,0);
    assert.ok(fighter.move && fighter.castRed && !fighter.castYellow);
    assert.equal(lock(fighter,fighter.opponent),"engaged");
  }
});

test("spawn protection still blocks weapons, shield and awakening",()=>{
  const w=projectileDuel("melody",12),[a,b]=w.f;
  b.hp=0;b.dead=1;b.respawnHp=b.def.hp_max;
  w.tick();
  assert.equal(b.spawnGuard,120);assert.equal(b.wake,0);b.aw=b.def.awaken_max;
  for(const cmd of [{releaseShot:true},press("melee"),press("shield"),press("awaken")]) {
    w.tick(inputs(b,cmd));assert.equal(lock(a,b),"immune");assert.equal(b.move,null);
    assert.equal(b.begin("main_shot"),false);assert.ok(!b.awake && b.mobility!=="shield");
    assert.equal(w.hit(a,b,a.kit.main_shot),false);
  }
});

test("Normal and Nightmare CPUs use live inputs and can counterattack during their own wake guard",()=>{
  for(const level of [1,4]) {
    const {w,a,b}=scene();w.tick();
    const cpu=new Cpu(level,()=>.88);
    let acted=false;
    for(let f=2;f<=48;f++) {
      const input=cpu.sample(w,b);
      w.tick(inputs(b,input));
      if(b.move) {assert.equal(b.wake,0);acted=true;break;}
      assert.ok(b.wake>0 && yellowLock(b));
    }
    assert.ok(acted,"CPU level "+level);
    assert.equal(b.castOpponent,a);
  }
});


test("CPUs reposition without spending get-up immunity and can raise a shield before it expires",()=>{
  for(const level of [1,4]) {
    const {w,a,b}=scene();w.tick();a.down=30;a.pos.z-=50;
    const origin=b.pos.clone(),cpu=new Cpu(level,()=>.88);
    w.tick(inputs(b,cpu.sample(w,b)));
    assert.ok(b.pos.distanceTo(origin)>.01);
    assert.ok(b.wake===71 && !b.move);
  }
  const {w,a,b}=scene();
  for(let f=1;f<=70;f++) w.tick();
  a.pos.copy(b.pos).addScaledVector(b.face,7);
  a.face.copy(b.face).negate();b.boost=8;
  dispatch(w,a,b,a.kit.main_shot);
  assert.equal(w.weapons.at(-1).locked,false);
  const cpu=new Cpu(4,()=>.88);
  w.tick(inputs(b,cpu.sample(w,b)));
  assert.equal(b.mobility,"shield");assert.equal(b.wake,2);assert.equal(lock(a,b),"immune");
  w.tick(inputs(b,{held:{up:true}}));
  incoming(w,a,b);w.tick(inputs(b,{held:{up:true}}));
  assert.equal(b.wake,0);assert.equal(lock(a,b),"engaged");
  assert.ok(w.events.some(e=>e.type==="shieldBlock" && e.a===b));
});
