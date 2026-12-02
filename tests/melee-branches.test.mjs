import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Match, prepare, v } from "../web/combat.js";
import { Cpu } from "../web/ai.js";
import { slideAgainstCover } from "../web/arena-collision.js";
import { meleeBearing, meleeDirection } from "../web/melee-branches.js";
import { scoreFor, sequenceAt, handShapes } from "../web/skill-choreography.js";
import { actionPhase } from "../web/move-style.js";

const data = prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const rigs = [...Object.keys(data.roster),"mecha_s_human"];
const directions = {front:{x:1},left:{z:-1},right:{z:1},back:{x:-1}};
const tap = (key,axis={}) => ({...axis,press:[key]});
function scene(id, range=5, height=0, terrain={}) {
  const fighter=id==="mecha_s_human" ? "mecha_s" : id;
  const w = new Match(data,[fighter,"caster_a"],{radius:60,P1Spawn:[0,height,0],EnemySpawn:[range,height,0]},terrain);
  if (id === "mecha_s") w.f[0].transform(true);
  return w;
}
function until(w, predicate, limit=110) {
  for (let i=0; i<limit && !predicate(); i++) w.tick();
  assert.ok(predicate(),"missed condition at tick "+w.frame);
}

test("all directional routes chain one confirmed hit per input and knock down only on the last, on ground and in flight", () => {
  const distribution=new Map();
  for (const id of rigs) for (const height of [0,22]) for (const [dir,axis] of Object.entries(directions)) {
    const w=scene(id,dir==="back" ? 2 : 5,height), [a,b]=w.f;
    w.tick([tap("melee",axis)]);
    const opener=a.move, length=opener.chainLength;
    assert.equal(opener.meleeBranch,dir);
    if (!height) distribution.set(length,1+(distribution.get(length)||0));
    let stage=opener;
    for (let i=1;i<=length;i++) {
      assert.equal(a.move,stage);
      assert.equal(stage.chainStep,i);
      assert.equal(stage.chainLength,length);
      until(w,()=>a.stop && a.struckAt.has(b.slot));
      assert.equal(a.hitCount,i,id+"/"+dir);
      assert.equal(!!b.down,i===length,id+"/"+dir);
      if (i===length) break;
      w.tick([tap("melee")]);
      until(w,()=>a.move!==stage);
      if (i===1 && opener.travel.exit>0) assert.ok(a.pos.x>b.pos.x+1);
      if (i===1 && opener.travel.side) assert.ok(a.pos.z*(dir==="left" ? -1 : 1)>1);
      if (i===1 && dir==="back") assert.ok(a.pos.x < -2);
      stage=stage.nextMelee;
    }
    assert.equal(stage.nextMelee,undefined);
  }
  assert.deepEqual([...distribution.keys()].sort(),[1,2,3,4,5]);
  assert.ok(distribution.get(3)>0 && distribution.get(4)>0 && distribution.get(5)<distribution.get(4));
});

test("ranged back melee knocks down once, completes the retreat on held input, and frees the ranged slot", () => {
  for (const id of ["caster_a","suzune","eleanor","melody","chloe","mecha_s_human","mecha_s"]) {
    const w=scene(id,2), [a,b]=w.f;
    w.tick([{...directions.back,held:{melee:true}}]);
    const back=a.move;
    assert.equal(back.chainLength,1,id);
    assert.equal(back.cancel_window_end,0);
    for (let i=0;i<90 && a.move;i++) w.tick([{held:{melee:true}}]);
    assert.equal(a.move,null,id);
    assert.equal(a.hitCount,1,id);
    assert.ok(a.pos.x <= back.travel.distance+.01,id);
    assert.ok(b.hp<b.def.hp_max);
    w.tick([{held:{main_shot:true}}]);
    w.tick();
    assert.equal(a.move,a.kit.main_shot,id);
  }
});

test("dedicated zoners top out at two hits while the cat's frontal and lateral routes reach five", () => {
  const lengths=id=>Object.keys(directions).map(dir=>scene(id).f[0].kit.melee.branches[dir].chainLength);
  assert.deepEqual(lengths("caster_a"),[3,3,2,1]);
  assert.deepEqual(lengths("suzune"),[3,3,2,1]);
  assert.deepEqual(lengths("eleanor"),[3,4,3,1]);
  assert.deepEqual(lengths("melody"),[3,3,4,1]);
  assert.deepEqual(lengths("yura"),[5,5,5,4]);
});

test("cross-through and reverse pass swap sides twice even when the player stops after the second cut", () => {
  for (const id of ["dual_k","rin"]) for (const height of [0,22]) {
    const w=scene(id,5,height), [a,b]=w.f;
    w.tick([tap("melee",directions.front)]);
    until(w,()=>a.stop);
    w.tick([tap("melee")]);
    until(w,()=>a.move?.chainStep===2);
    assert.ok(a.pos.x>b.pos.x);
    until(w,()=>!a.move);
    assert.ok(a.pos.x<b.pos.x-1);
    assert.equal(a.hitCount,2);
    assert.equal(b.down,0);
  }
});

test("held melee continues through a search switch and ends on release, Step or a miss", () => {
  for (const mode of ["full","release","step","lock","miss"]) {
    const w=new Match(data,["yura","rin","rin","rin"],{radius:90,P1Spawn:[0,0,0],EnemySpawn:[5,0,0]});
    const [a,b,ally,other]=w.f;
    a.pos.set(0,0,0); b.pos.set(mode==="miss" ? 25 : 5,0,0);
    ally.pos.set(26,0,30); other.pos.set(-20,0,20);
    let ended=false, held=true, interrupted=false;
    for (let t=0;t<235;t++) {
      let input={held:{melee:held},...(t===0 ? directions.left : {})};
      if (a.move?.chainStep===2 && a.struckAt.has(b.slot) && !interrupted && mode!=="full") {
        if (mode==="release") { held=false; input={}; }
        if (mode==="step" && !a.stop) input={held:{melee:true},press:["step"],z:1};
        if (mode==="lock") input={held:{melee:true},press:["lock"]};
        interrupted=mode!=="step" || !a.stop;
      }
      w.tick([input]);
      if (!a.move) {ended=true; break;}
    }
    assert.ok(ended,mode);
    const completed=mode==="full" || mode==="lock";
    assert.equal(a.hitCount,completed ? 5 : mode==="miss" ? 0 : 2,mode);
    assert.equal(!!b.down,completed,mode);
    if (mode==="lock") assert.equal(a.opponent,other);
    assert.equal(other.hp,other.def.hp_max);
  }
});

test("agile side melee dodges a live locked primary by moving off its line during startup", () => {
  for (const id of ["dual_k","rin","pyro_f"]) for (const dir of ["idle","left","right"]) {
    const w = new Match(data,[id,"dual_k"],{P1Spawn:[0,0,0],EnemySpawn:[15,0,0],radius:60});
    const [a] = w.f;
    w.tick([{}, {held:{main_shot:true}}]);
    until(w,()=>w.weapons.some(s=>s.type==="bolt" && s.pos.x<3));
    const shot = w.weapons.find(s=>s.type==="bolt");
    assert.ok(shot.locked && shot.b===a);
    w.tick([dir==="idle" ? {} : tap("melee",directions[dir])]);
    if (dir!=="idle") {
      assert.ok(a.pos.z*directions[dir].z>0 && a.frame===1);
      assert.ok(shot.locked);
      assert.equal(a.trackEpoch,shot.targetEpoch);
    }
    until(w,()=>!w.weapons.includes(shot),shot.lifetime+1);
    assert.equal(a.def.hp_max-a.hp,dir==="idle" ? shot.m.damage : 0,id+"/"+dir);
  }
});

test("a wall that blocks the lateral push leaves Kaiden exposed to the same incoming shot", () => {
  for (const dir of ["left","right"]) {
    const wall = {min:v(-20,0,dir==="left"?-2:.42),max:v(20,5,dir==="left"?-.42:2)};
    const w = new Match(data,["dual_k","dual_k"],{P1Spawn:[0,0,0],EnemySpawn:[15,0,0],radius:60},
      {slide:(from,to)=>slideAgainstCover([wall],from,to)});
    const [a] = w.f;
    w.tick([{}, {held:{main_shot:true}}]);
    until(w,()=>w.weapons.some(s=>s.type==="bolt" && s.pos.x<3));
    w.tick([tap("melee",directions[dir])]);
    until(w,()=>a.hp<a.def.hp_max);
    assert.ok(Math.abs(a.pos.z)<=.101);
    assert.equal(a.move,null);
  }
});

test("direction on the button edge selects a branch from either neutral hit, including Kaiden's double contact", () => {
  for (const second of [false,true]) {
    const w = scene("dual_k",2),[a] = w.f;
    w.tick([tap("melee")]);
    if (second) {
      until(w,()=>a.stop);
      w.tick([tap("melee")]);
      until(w,()=>a.move?.move_id==="melee_2");
    }
    until(w,()=>a.stop);
    w.tick([tap("melee",directions.left)]);
    // Change and release the stick while the buffered cut is waiting.
    w.tick([directions.right]);
    until(w,()=>a.move?.meleeBranch==="left");
    assert.ok(a.canceledMove.move_id===(second ? "melee_2" : "melee"));
  }
});

test("left and right mirror between seats and a stick inside the dead zone stays neutral", () => {
  const [p1,p2] = scene("rin").f;
  for(const [a,sign] of [[p1,1],[p2,-1]]) {
    a.axis.set(0,0,-sign); assert.equal(meleeDirection(a),"left");
    a.axis.negate(); assert.equal(meleeDirection(a),"right");
    a.axis.set(sign*.2,0,.2); assert.equal(meleeDirection(a),"neutral");
    a.axis.set(-sign,0,0); assert.equal(meleeDirection(a),"back");
  }
  for(const id of rigs) {
    const w=scene(id);
    w.tick([tap("melee",{z:.18})]);
    assert.equal(w.f[0].move,w.f[0].kit.melee);
  }
});

test("every form buffers each direction from neutral I and neutral II, even if the stick is released in hitstop", () => {
  for (const rig of rigs) for (const second of [false,true]) for (const dir of Object.keys(directions)) {
    const w=scene(rig,2), [a]=w.f;
    w.tick([tap("melee")]);
    if (second) {
      until(w,()=>a.stop);
      w.tick([tap("melee")]);
      until(w,()=>a.move?.move_id==="melee_2");
    }
    until(w,()=>a.stop && a.confirmedMelee());
    const forward=meleeBearing(a,v()), left=v(forward.z,0,-forward.x);
    const axis=({front:forward,left,right:left.clone().negate(),back:forward.clone().negate()})[dir];
    w.tick([tap("melee",{x:axis.x,z:axis.z})]);
    until(w,()=>a.move?.meleeBranch===dir);
    assert.equal(a.canceledMove.move_id,second ? "melee_2" : "melee",rig+"/"+dir);
  }
});

test("every branch has a distinct, frame-stable weapon score with a grounded and airborne pose", () => {
  for (const id of rigs) {
    const a=scene(id).f[0], rig=id==="mecha_s" ? "mecha_s_mecha" : id;
    const hands=new Set(), silhouettes=new Set();
    for (const branch of Object.values(a.kit.melee.branches)) {
      const score=scoreFor(rig,branch);
      for (const hand of score.hands) for (const key of hand) assert.ok(handShapes[key],rig+"/"+key);
      for (let link=branch.nextMelee; link?.nextMelee; link=link.nextMelee) {
        const pose=sequenceAt(scoreFor(rig,link),link,link.startup_ticks,actionPhase(link,link.startup_ticks),0,rig);
        assert.equal(pose.handKeys,link.chainHands);
        for (const hand of pose.handKeys) for (const key of hand) assert.ok(handShapes[key],link.name+"/"+key);
      }
      hands.add(JSON.stringify(score.hands));
      const frame=branch.startup_ticks+2, phase=actionPhase(branch,frame);
      const sample=air=>sequenceAt(score,branch,frame,phase,air,rig);
      const ground=sample(0), flying=sample(1);
      assert.deepEqual(ground,sample(0));
      assert.ok(flying.airKnee>ground.airKnee);
      assert.ok(Object.values(ground).every(Number.isFinite));
      silhouettes.add([ground.pitch,ground.bank,ground.spinYaw,ground.chestYaw,ground.wrist].join("/"));
    }
    assert.equal(hands.size,5,rig);
    assert.equal(silhouettes.size,5,rig);
  }
});

test("authored skill cancels respect the magazine and remember the escape direction until release", () => {
  const w = scene("rin"), [a] = w.f, slot="special_shot";
  w.tick([tap("melee",directions.front)]);
  until(w,()=>a.frame===a.move.startup_ticks-1);
  const rounds = a.ammo[slot].n;
  w.tick([tap(slot,{z:1})]);
  until(w,()=>a.move===a.kit[slot]);
  assert.equal(a.ammo[slot].n,rounds);
  until(w,()=>a.moveSpent);
  assert.equal(a.ammo[slot].n,rounds-1);
  until(w,()=>!a.move);
  assert.ok(a.pos.z>6);
  const dry = scene("rin"), actor=dry.f[0];
  actor.ammo[slot].n=0;
  dry.tick([tap("melee",directions.front)]);
  until(dry,()=>actor.stop);
  dry.tick([tap(slot)]);
  until(dry,()=>!actor.move);
  assert.equal(actor.hitCount,1);
  assert.equal(actor.ammo[slot].n,0);
});

test("whiffs, cover and a target that stepped out of the committed path deny the return cut", () => {
  const block = {min:v(2,0,-6),max:v(3,8,6)};
  const terrain = {
    slide:(from,to)=>slideAgainstCover([block],from,to),
    clip:(from,dir,length)=>dir.x>0 ? Math.min(length,Math.max(0,(2-from.x)/dir.x)) : length,
  };
  for (const type of ["range","wall","step"]) {
    const w = scene("dual_k",type==="range"?18:type==="step"?8:3.65,0,type==="wall"?terrain:{}),[a,b]=w.f;
    w.tick([tap("melee",directions.front)]);
    if (type==="step") {
      until(w,()=>a.frame===a.move.startup_ticks-1);
      w.tick([{},tap("step",{z:1})]);
    }
    until(w,()=>a.frame===a.move.cancel_window_start);
    w.tick([tap("melee")]);
    until(w,()=>!a.move);
    assert.equal(a.hitCount,0,type);
    assert.equal(b.hp,b.def.hp_max);
    if (type==="wall") assert.ok(a.pos.x<2);
    if (type==="step") assert.ok(b.pos.z>2 && Math.abs(a.pos.z)<.02);
  }
});

test("Step, BD and interruption discard a prebuffered return; no hit follows from the abandoned pass", () => {
  for (const cancel of ["step","boost","hit"]) {
    const w=scene("dual_k"), [a,b]=w.f;
    w.tick([tap("melee",directions.front)]);
    until(w,()=>a.stop);
    w.tick([tap("melee")]);
    assert.ok(a.bufferedBranch);
    until(w,()=>!a.stop);
    if (cancel==="hit") w.hit(b,a,b.kit.main_shot,"shot");
    else w.tick([tap(cancel,{z:1})]);
    assert.equal(a.move,null);
    for (let i=0;i<65;i++) w.tick();
    assert.equal(a.hitCount,1);
    assert.equal(a.move,null);
  }
});

test("a buffered follow-up keeps its staggered victim after search switches, even when the opener hits two enemies", () => {
  const w = new Match(data,["dual_k","rin","rin","rin"],{P1Spawn:[0,0,0],EnemySpawn:[4,0,0],radius:45});
  const [a,b,ally,other] = w.f;
  for(const f of [b,ally,other]) f.pos.copy(a.pos).add(v(4,0,0));
  w.tick([tap("melee",directions.front)]);
  until(w,()=>a.stop);
  assert.equal(ally.hp,ally.def.hp_max);
  assert.ok(other.hp<other.def.hp_max);
  const collateralHp=other.hp, originalHp=b.hp;
  other.pos.set(-20,0,15);
  w.tick([tap("melee")]);
  w.tick([tap("lock")]);
  assert.equal(a.opponent,other);
  until(w,()=>a.move?.chainStep===2);
  assert.equal(a.castOpponent,b);
  until(w,()=>!a.move);
  assert.ok(b.hp<originalHp);
  assert.equal(other.hp,collateralHp);
  assert.equal(a.hitCount,3);
});

test("on-hit routes cannot confirm through armor", () => {
  const armored=scene("rin",2), [actor,victim]=armored.f;
  victim.move={...victim.kit.melee, damage:0, startup_ticks:100, super_armor_start_tick:0, super_armor_end_tick:100};
  armored.tick([tap("melee",directions.front)]);
  until(armored,()=>actor.stop);
  assert.equal(victim.stun,0);
  armored.tick([tap("melee")]);
  until(armored,()=>!actor.move);
  assert.equal(actor.hitCount,1);
});

test("a side branch entered after search switches strafes around the struck enemy",()=>{
  const w=new Match(data,["rin","dual_k","melody","caster_a"],{P1Spawn:[0,0,0],EnemySpawn:[2,0,0],radius:80});
  const [a,b,ally,other]=w.f;
  ally.pos.set(-30,0,30);
  other.pos.set(-20,0,a.pos.z);
  w.tick([tap("melee")]);
  until(w,()=>a.confirmedMelee());
  const hp=b.hp;
  w.tick([tap("lock")]);
  w.tick([tap("melee",{z:1})]);
  until(w,()=>a.move?.meleeBranch==="left");
  assert.equal(a.opponent,other);
  assert.equal(a.castOpponent,b);
  assert.ok(a.launchDir.dot(b.pos.clone().sub(a.pos).setY(0).normalize())>.95);
  until(w,()=>b.hp<hp);
  assert.equal(other.hp,other.def.hp_max);
});

test("2v2 search during hitstop lets tapped neutral and held directional strings finish on the first enemy", () => {
  for (const mode of ["neutral","front"]) {
    const w=new Match(data,["dual_k","rin","rin","rin"],{P1Spawn:[0,0,0],EnemySpawn:[2,0,0],radius:60});
    const [a,b,ally,other]=w.f;
    ally.pos.set(-20,0,20);
    other.pos.set(0,0,-15);
    w.tick([tap("melee",directions[mode])]);
    const length=a.move.chainLength ?? 3, stages=new Set();
    until(w,()=>a.confirmedMelee());
    w.tick([tap("lock")]);
    assert.equal(a.opponent,other);
    assert.equal(a.castOpponent,b);
    let last=null;
    for (let i=0;i<250 && !b.down;i++) {
      const tapped=a.confirmedMelee() && last!==a.move;
      if (tapped) { last=a.move; stages.add(a.move); }
      w.tick([mode==="front" ? {held:{melee:true}} : tapped ? tap("melee") : {}]);
      assert.equal(a.opponent,other);
      if (a.move) assert.equal(a.castOpponent,b);
    }
    assert.ok(b.down,mode);
    stages.add(a.move);
    assert.equal(stages.size,length,mode);
    assert.equal(other.hp,other.def.hp_max);
    until(w,()=>!a.move);
    w.tick([{releaseShot:true}]);
    assert.equal(a.castOpponent,other);
    until(w,()=>other.hp<other.def.hp_max);
  }
});

test("wing drain, frost and armored shoulder use the fighter's own combat effects", () => {
  const w=scene("knight_x"), [a,b]=w.f;
  a.hp-=200;
  w.tick([tap("melee",directions.left)]);
  until(w,()=>a.stop);
  assert.equal(a.hp,a.def.hp_max-200+Math.round((b.def.hp_max-b.hp)*.15));
  const ice=scene("pyro_f"), [f,target]=ice.f;
  ice.tick([tap("melee",directions.left)]);
  until(ice,()=>f.stop);
  assert.ok(target.frozen>0 && target.slow<1);
  while (f.move.nextMelee?.nextMelee) {
    const previous=f.move;
    ice.tick([tap("melee")]);
    until(ice,()=>f.move!==previous && f.struckAt.has(target.slot));
  }
  const hp=target.hp, rate=target.rate, end=f.move.nextMelee;
  ice.tick([tap("melee")]);
  until(ice,()=>target.down);
  assert.equal(hp-target.hp,Math.ceil(end.damage*rate/100*1.35));
  const steel=scene("mecha_s"), [angel,enemy]=steel.f;
  steel.tick([tap("melee",directions.front)]);
  until(steel,()=>angel.frame===angel.move.super_armor_start_tick);
  steel.hit(enemy,angel,enemy.kit.main_shot,"shot");
  assert.equal(angel.stun,0);
  assert.equal(angel.move.meleeBranch,"front");
});

test("CPU can commit to a confirmed return through normal input", () => {
  const w = new Match(data,["caster_a","dual_k"],{P1Spawn:[0,0,0],EnemySpawn:[5,0,0],radius:45});
  const cpu = new Cpu(1,()=>.99),a=w.f[1];
  w.tick([{},tap("melee",{x:-1})]);
  until(w,()=>a.stop);
  const length=a.move.chainLength;
  for (let i=0;i<190 && !w.f[0].down;i++) w.tick([{},cpu.sample(w)]);
  assert.ok(w.f[0].down);
  assert.equal(a.hitCount,length);
});
