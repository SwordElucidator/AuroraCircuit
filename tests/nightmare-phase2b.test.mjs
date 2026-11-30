import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {Cpu} from "../web/ai.js";
import {Match,prepare} from "../web/combat.js";

const data=prepare(JSON.parse(fs.readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const duel=(ids,distance)=>new Match(data,ids,{radius:90,P1Spawn:[0,0,0],EnemySpawn:[distance,0,0]});
const pilot=()=>new Cpu(4,()=>.73);

test("solo pressure can rise out of BD on a safe pass without spending a reserved Zunda shot",()=>{
  function pass(reserved){
    const w=duel(["melody","rin"],29),[a,b]=w.f,ai=pilot();
    w.tick([{x:1,press:["boost"]}]);
    while(a.motionFrame<5)w.tick();
    ai.tactics.arc=true;
    if(reserved){ai.tactics.zundaUntil=w.frame+24;ai.tactics.zundaTarget=b.slot;}
    const input=ai.sample(w,a);
    w.tick([input]);
    return {motion:a.mobility,input};
  }
  assert.equal(pass(false).motion,"inertiaJump");
  const second=pass(true);
  assert.notEqual(second.motion,"inertiaJump");
  assert.ok(second.input.releaseShot);
});

test("a healthy duelist steps across a timed rifle round and can act again after the step brake",()=>{
  const w=duel(["melody","melody"],20),[a,b]=w.f,ai=pilot();
  b.begin("main_shot");
  let stepped=false,follow=false;
  for(let t=0;t<100;t++){
    // Give the pilot a fresh decision as the live rifle round enters Step range.
    const incoming=w.weapons.some(s=>s.type==="bolt" && s.b===a && s.pos.distanceTo(a.pos)<9);
    const c=incoming || stepped?ai.sample(w,a):{};
    w.tick([c]);
    for(const e of w.events){
      if(e.a!==a)continue;
      if(e.type==="step")stepped=true;
      if(stepped && (e.type==="dash" || e.type==="moveRelease" && e.move.damage>0))follow=true;
      assert.notEqual(e.type,"shieldBlock");
    }
    if(follow)break;
  }
  assert.ok(stepped && follow);
  assert.equal(a.hp,a.def.hp_max);
});

test("a chased support exits diagonally on middle boost even while its partner has another lock",()=>{
  const w=duel(["caster_a","dual_k","rin","melody"],14),[a,b,mate,other]=w.f,ai=pilot();
  w.frame=80;a.boost=48;a.hp=Math.round(a.hp*.45);
  a.pos.set(0,0,0);b.pos.set(14,0,0);mate.pos.set(8,0,9);other.pos.set(25,0,16);
  mate.opponent=other;b.opponent=a;
  const c=ai.sample(w,a);
  assert.ok(c.x<0 && Math.abs(c.z)>.1);
  w.tick([c]);
  assert.ok(w.events.some(e=>e.type==="dash" && e.a===a));
  assert.equal(a.opponent,b);assert.ok(!a.hot && a.boost>0);
});

test("a healthy descending support opens a legal drop route before reaching low boost",()=>{
  const w=duel(["suzune","melody"],17),[a]=w.f,ai=pilot();
  a.pos.y=6;a.ground=false;a.boost=120;a.vel.z=5;a.vel.y=-2;
  const log=[];let frames=0;
  for(let t=0;t<100;t++){
    w.tick([ai.sample(w,a)]);
    for(const e of w.events)if(e.a===a && e.type==="moveRelease")log.push(e.move.move_id);
    if(a.mobility==="freefall"){frames++;assert.ok(a.routedShot);}
    if(frames && a.land)break;
  }
  assert.equal(log[0],"sub_shot");
  assert.ok(log.includes("main_shot") && frames>5 && a.land && !a.hot);
});

test("F awakening takes the shot-to-melee route at a confirmed close opening",()=>{
  const w=duel(["rin","melody"],3),[a,b]=w.f,ai=pilot();
  a.awake=220;b.stun=45;
  assert.ok(a.begin("main_shot"));
  a.moveSpent=true;a.frame=a.move.cancel_window_start;
  assert.ok(a.weaponCancelRoutes().includes("melee"));
  const before=a.move;
  w.tick([ai.sample(w,a)]);
  assert.equal(a.canceledMove,before);
  assert.equal(a.move.move_id,"melee");
});

test("a rear does not take a match-point lock while its partner's lethal rifle salvo is arriving",()=>{
  const w=duel(["melody","rin","dual_k","knight_x"],22),[a,primary,mate,other]=w.f,ai=pilot();
  w.frame=620;other.hp=40;other.cost=1500;mate.opponent=other;
  const from=other.pos.clone().setY(1);from.x-=3;
  w.weapons.push({type:"bolt",a:mate,b:other,m:mate.kit.main_shot,pos:from,
    dir:from.clone().set(1,0,0),speed:60,radius:.4,hit:false,locked:true,targetEpoch:other.trackEpoch});
  const c=ai.sample(w,a);
  assert.equal(a.opponent,primary);assert.ok(!c.press?.includes("lock"));
});
