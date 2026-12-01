import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {Match,prepare} from "../web/combat.js";
import {Cpu} from "../web/ai.js";
import {crossPosition,incoming,flankExposure} from "../web/nightmare-awareness.js";
import {coverTrials} from "../media/rsi-ai-phase2/cover.mjs";
import {Cpu as Old} from "../media/rsi-ai-phase2/frozen.mjs";
const d=prepare(JSON.parse(fs.readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const duel=(ids,gap=13)=>new Match(d,ids,{radius:90,P1Spawn:[0,0,0],EnemySpawn:[gap,0,0]});
const mind=()=>new Cpu(4,()=>.73);
test("an idle support interrupts the hostile actor who has actually struck its partner",()=>{
  const w=duel(["eleanor","dual_k","rin","pyro_f"],9),[a,b,mate]=w.f,ai=mind();
  mate.pos.copy(b.pos);mate.pos.x-=2;b.opponent=mate;b.face.set(-1,0,0);
  w.tick([{}, {press:["melee"]}]);
  while(!mate.stun && w.frame<36)w.tick();
  assert.ok(mate.stun && b.struckAt.has(mate.slot));
  let interrupted=false;
  for(let t=0;t<45;t++){
    const engaging=b.move && b.castOpponent===mate;
    w.tick([ai.sample(w,a),{held:{melee:true}}]);
    if(engaging && !b.move && w.events.some(e=>e.type==="hit" && e.attacker===a && e.a===b)){interrupted=true;break;}
  }
  assert.ok(interrupted);
});
test("an airborne gun converts sub to main and coasts until landing on reserve boost",()=>{
  const w=duel(["suzune","melody"],18),[a]=w.f,ai=mind();
  a.pos.y=6;a.ground=false;a.boost=32;a.vel.z=6;
  w.tick([{press:["sub_shot"]}]);
  let fall=0,landed=false;
  for(let t=0;t<90;t++){
    w.tick([ai.sample(w,a)]);
    if(a.mobility==="freefall"){fall++;assert.ok(a.routedShot);}
    if(fall && a.land){landed=true;break;}
  }
  assert.ok(fall>=10 && landed && a.boost>0 && !a.hot);
});
test("a support sends its fast shot on a visible melee windup against a low-health partner",()=>{
  const w=duel(["eleanor","dual_k","rin","pyro_f"],15),[a,b,mate]=w.f,ai=mind();
  mate.pos.copy(b.pos);mate.pos.x-=2;mate.hp=Math.floor(mate.hp*.4);
  b.opponent=mate;b.face.set(-1,0,0);
  assert.ok(b.begin("melee"));
  assert.equal(mate.stun,0);
  w.tick([ai.sample(w,a)]);
  assert.equal(a.move?.move_id,"main_shot");
  assert.equal(a.castOpponent,b);
});
test("a predicted landing becomes a live BR, boost cancel and second BR",()=>{
  const w=duel(["melody","melody"],16),[a,b]=w.f,ai=mind();
  b.pos.y=3;b.ground=false;b.vel.y=-4;b.boost=30;
  for(const k of ["sub_shot","special_melee","special_shot"])a.ammo[k].cd=120;
  const log=[];
  for(let i=0;i<100;i++){
    w.tick([ai.sample(w,a)]);
    for(const e of w.events)if(e.a===a && (e.type==="dash" || e.type==="moveRelease" && e.move.move_id==="main_shot"))
      log.push([e.type,w.frame]);
  }
  assert.ok(log.some(([type,t],i)=>type==="moveRelease" && log[i+1]?.[0]==="dash" &&
    log[i+2]?.[0]==="moveRelease" && log[i+2][1]-t>=22 && log[i+2][1]-t<=35),JSON.stringify(log));
});
test("a low-boost pilot stops a real frontal beam with shield and retains its landing reserve",()=>{
  const w=duel(["melody","caster_a"],14),[a,b]=w.f,ai=mind();a.boost=20;
  w.tick([{}, {press:["special_shot"]}]);
  while(b.frame<b.move.startup_ticks-9)w.tick();
  a.boost=20;
  let blocked=false;
  for(let t=0;t<70;t++){
    w.tick([ai.sample(w,a)]);
    if(w.events.some(e=>e.type==="shieldBlock" && e.a===a)){blocked=true;break;}
  }
  assert.ok(blocked && a.boost>0 && !a.hot);assert.equal(a.hp,a.def.hp_max);
});
test("the rear forms an L with its partner and preserves space when their next loss costs a life",()=>{
  const w=duel(["caster_a","dual_k","rin","melody"],16),[a,b,mate]=w.f;
  const lane=crossPosition(a,b,mate,25).sub(b.pos).setY(0);
  const angle=lane.angleTo(mate.pos.clone().sub(b.pos).setY(0))*180/Math.PI;
  assert.ok(angle>=60 && angle<=90);
  const approach=(reserve)=>{
    const w=duel(["caster_a","dual_k","rin","melody"],19),[a,b]=w.f;
    w.frame=100;a.cost=reserve;a.pos.z+=1;b.pos.y=4;b.ground=false;b.vel.y=7;
    return mind().sample(w,a);
  };
  const atRisk=approach(2000),healthy=approach(6000);
  assert.ok(atRisk.press?.includes("boost"));assert.ok(atRisk.x<healthy.x || atRisk.x<0);
});
test("remote stations, guided rounds, area pulses and long rushes are seen even off lock",()=>{
  const w=duel(["melody","chloe","rin","yura"],14),[a,b,,other]=w.f;
  const pos=a.pos.clone().setY(1),dir=pos.clone().set(1,0,0);
  for(const type of ["funnel","limb","bolt","blast","resonanceDome","gravityWell"]){
    w.weapons=[{type,pos:pos.clone().addScaledVector(dir,-2),dir,a:other,b:a,locked:true,speed:40,m:{shockwave_radius_m:5}}];
    assert.ok(incoming(w,a,other),type);assert.equal(a.opponent,b);
  }
  w.weapons=[];other.pos.copy(a.pos);other.pos.x+=10;other.opponent=a;
  other.begin("sub_shot");other.frame=other.move.startup_ticks-1;
  assert.ok(incoming(w,a,other));
});
test("every obstructed approach to the eight maps' authored cover regains a firing lane",()=>{
  const cases=coverTrials();assert.equal(new Set(cases.map(r=>r.id)).size,8);
  for(const stage of Object.values(d.stages)){
    const rows=cases.filter(r=>r.id===stage.id);
    assert.equal(rows.length,stage.cover.length*4,stage.id+" four approaches per building");
    assert.ok(rows.filter(r=>r.open).length>=rows.length*.9,stage.id+" obstructed approaches exercised");
  }
  assert.deepEqual(cases.filter(r=>!r.skipped && (!r.open || !r.attack)),[]);
});
test("all four lower difficulties produce the frozen input stream",()=>{
  for(let level=0;level<4;level++){
    const w=duel(["melody","yura"]),[a]=w.f,n=new Cpu(level,()=>.72),old=new Old(level,()=>.72);
    for(let t=0;t<360;t++){const c=n.sample(w,a);assert.deepEqual(c,old.sample(w,a));w.tick([c]);}
  }
});

test("a projected flank beam makes an otherwise clear peek unsafe",()=>{
  const w=duel(["melody","dual_k","rin","caster_a"]),[a,b,,other]=w.f;
  const exit=a.pos.clone().set(4,1,3), dir=exit.clone().set(0,0,1);
  w.weapons=[{type:"beam",a:other,dir,pos:exit.clone().addScaledVector(dir,-6),length:13,radius:.8}];
  assert.ok(flankExposure(w,a,b,exit)>0);
  assert.equal(flankExposure(w,a,b,exit.clone().setX(-3)),0);
});
test("a lethal Cost Over target takes precedence over the healthy front, without an immediate reverse lock",()=>{
  const w=duel(["melody","rin","dual_k","knight_x"],22),[a,b,,other]=w.f,ai=mind();
  w.frame=620;other.hp=95;other.cost=1500;
  a.opponent=b;w.tick([ai.sample(w,a)]);assert.equal(a.opponent,other);
  for(let t=0;t<30;t++){const input=ai.sample(w,a);assert.ok(!input.press?.includes("lock"));w.tick([input]);}
});
test("an observed red-lock teleport is a threat beyond its unguided travel distance",()=>{
  const w=duel(["melody","knight_x"],12),[a,b]=w.f,m=b.kit.special_melee;
  assert.ok(m.teleport_strike && m.max_distance_m<12);
  b.begin("special_melee",m);b.frame=m.startup_ticks-7;
  assert.equal(incoming(w,a,b)?.warp,true);
  a.trackEpoch++;
  assert.notEqual(incoming(w,a,b)?.warp,true);
});
