import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CHARGE_TICKS, Match, prepare, yellowLock } from "../web/combat.js";
import { skillCombatInfo } from "../web/armament-hud.js";
import { ArenaTerrain } from "../web/arena-terrain.js";

const data = prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const forms = Object.keys(data.roster).flatMap(id => data.roster[id].has_mecha_form ? [[id,false],[id,true]] : [[id,false]]);

function duel(id, range=15, mecha=false, terrain={}) {
  const match = new Match(data,[id,"dual_k"],{P1Spawn:[0,0,0],EnemySpawn:[range,0,0],radius:120},terrain);
  if (mecha) match.f[0].transform(true);
  return match;
}
function advance(w,n,input={}) {
  for (let i=0;i<n;i++) w.tick([input,{}]);
}
function cast(w,key,axis={}) {
  if (key === "charge_shot") advance(w,CHARGE_TICKS,{held:{main_shot:true}});
  const input = ["main_shot","charge_shot"].includes(key) ? {releaseShot:true} : {press:[key]};
  w.tick([{...axis,...input},{}]);
}
function impacts(w,frames) {
  const hits=[];
  for (let i=0;i<frames;i++) {
    hits.push(...w.events.filter(e=>e.type==="hit"));
    w.tick();
  }
  return hits;
}

test("a stocked trigger cancels every other move and awakening stage at startup, active or recovery",()=>{
  for (const [id,mecha] of forms) for (const sail of data.roster[id].phantomKit ? [false,true] : [false]) {
    const w=duel(id,80,mecha), [a]=w.f;
    if (sail) a.phantomTicks=600;
    const kit=a.kit;
    const visited=new Set();
    function check(move) {
      if (!move || visited.has(move)) return;
      visited.add(move);
      if (move.move_id !== "charge_shot" || move.ultimateName) {
        for (const frame of [0,move.startup_ticks,move.startup_ticks+move.active_ticks+move.recovery_ticks-1]) {
          const label=[id,mecha,sail,move.ultimateName,move.variant || move.name || move.move_id,frame].join(" ");
          a.charge=CHARGE_TICKS; a.chargeHeld=true;
          if (mecha) a.form=600;
          if (sail) a.phantomTicks=600;
          a.awake=move.ultimateName ? 100 : 0;
          a.startMove(move,a.axis,a.opponent,frame>=move.startup_ticks);
          const source=a.move;
          a.frame=frame;
          assert.ok(a.weaponCancelRoutes().includes("charge_shot"),label);
          w.tick();
          assert.equal(a.canceledMove,source,label);
          assert.equal(a.move,kit.charge_shot,label);
          assert.equal(a.charge,0,label);
        }
      }
      for (const next of [move.branch,move.followup,move.onHitRush,move.nextMelee,move.nextStage,
        ...Object.values(move.branches ?? {}),...(move.extraBranches ?? [])]) check(next);
    }
    for (const move of [...Object.values(kit),a.ultimate]) check(move);
  }
});

test("CS uses the release direction, preempts a buffered melee follow-up after hitstop, and requires full charge",()=>{
  const w=duel("polearm_z",2), [a,b]=w.f, held={main_shot:true};
  advance(w,CHARGE_TICKS,{held});
  w.tick([{held,press:["melee"]}]);
  const opener=a.move;
  for (let i=0;i<80 && !a.stop;i++) w.tick([{held}]);
  assert.ok(a.stop && b.stun);
  w.tick([{held,press:["melee"]}]);
  assert.ok(a.bufferedBranch);
  w.tick([{x:-1}]);
  while (a.stop) w.tick();
  w.tick();
  assert.equal(a.canceledMove,opener);
  assert.equal(a.move.variant,"pressure");
  assert.equal(a.bufferedBranch,null);

  const early=duel("mecha_s"), [lily]=early.f;
  advance(early,CHARGE_TICKS-2,{held});
  early.tick([{held,press:["special_shot"]}]);
  early.tick();
  assert.equal(lily.move,lily.kit.special_shot);
  assert.equal(lily.charge,0);
});

test("complete primary salvos reach the down limit on Eleanor's first shot and other pilots' third",()=>{
  for (const [id,form] of forms) for (const last of [false,true]) {
    const required=id==="eleanor" ? 1 : 3, salvos=last ? required : required-1;
    const w=duel(id,15,form), [a,b]=w.f;
    let fired=0, knockedDown=false;
    for (let i=0;i<220;i++) {
      if (fired<salvos && !a.move && a.available("main_shot")) { cast(w,"main_shot"); fired++; }
      else w.tick();
      if (b.down) { knockedDown=yellowLock(b); break; }
    }
    assert.equal(fired,salvos,id);
    assert.equal(knockedDown,last,id);
  }
});

test("every advertised weapon cancel is executable from player inputs during the outgoing move",()=>{
  for (const [id,form] of forms) {
    const [pilot]=duel(id,3,form).f;
    for (const [from,base] of Object.entries(pilot.kit)) {
      for (const source of [base,base.branch].filter(Boolean)) for (const to of source.cancel_routes || []) {
        const w=duel(id,3,form), [a]=w.f;
        const held = to==="charge_shot" ? {main_shot:true} : {};
        if (held.main_shot) advance(w,CHARGE_TICKS,{held});
        const axis = source.input==="side" ? {z:1} : source.input==="back" ? {x:-1}
          : source.input==="front" ? {x:1} : {};
        if (held.main_shot) w.tick([{press:[from],held,...axis},{}]);
        else cast(w,from,axis);
        const m=a.move, label=id+" "+(m?.variant || from)+" → "+to;
        assert.equal(m,source,label);
        for (let i=0;i<140 && a.move===m && (a.frame<m.cancel_window_start || !a.available(to));i++) w.tick([{held},{}]);
        assert.equal(a.move,m,label);
        assert.ok(a.frame<m.cancel_window_end,label);
        assert.ok(skillCombatInfo(m).includes("取消"),label);
        if (to==="charge_shot") w.tick();
        else cast(w,to);
        assert.equal(a.canceledMove,m,label);
        assert.equal(a.move?.move_id,to,label);
      }
    }
  }
});

test("weapon cancels respect the eight-frame buffer, sampled direction and destination magazine",()=>{
  for (const mode of ["early","buffered","empty"]) {
    const w=duel("caster_a"), [a]=w.f;
    cast(w,"main_shot");
    const main=a.move;
    if (mode==="empty") a.ammo.sub_shot.n=0;
    if (mode!=="early") advance(w,main.cancel_window_start-a.frame-5);
    w.tick([{press:["sub_shot"],z:-1},{}]);
    while (a.move===main && a.frame<=main.cancel_window_start) w.tick();
    if (mode==="buffered") {
      assert.equal(a.move.variant,"flankBeams");
      assert.equal(a.castAxis.z,-1);
      advance(w,a.move.startup_ticks);
      assert.equal(a.ammo.sub_shot.n,0);
    } else assert.equal(a.move,main);
  }
});

test("sweeping beams catch a stationary hurtbox inside the swept arc between ticks, and stop at cover",()=>{
  for (const range of [15,25,44]) for (const covered of [false,true]) {
    const terrain=covered ? {clip:(p,d,len)=>d.x>0 ? Math.min(len,Math.max(0,(5-p.x)/d.x)) : len} : {};
    const w=duel("knight_x",range,false,terrain);
    cast(w,"special_shot");
    const hits=impacts(w,80);
    assert.equal(hits.filter(e=>e.delivery==="beam").length,covered ? 0 : 1);
    assert.equal(!!w.f[1].down,!covered);
  }
});

test("different ranged payloads finish, launch, bind or build down by actual contacts",()=>{
  for (const [id,form,key,count,down] of [
    ["noel",false,"sub_shot",2,true], ["noel",false,"charge_shot",1,true],
    ["dual_k",false,"special_shot",3,true], ["pyro_f",false,"special_shot",6,true],
    ["mecha_s",false,"special_melee",1,true], ["mecha_s",true,"special_melee",1,true],
    ["mecha_s",false,"special_shot",1,true], ["chloe",false,"special_melee",1,true],
    ["polearm_z",false,"charge_shot",2,true], ["knight_x",false,"charge_shot",2,true],
    ["melody",false,"sub_shot",2,true], ["mecha_s",true,"charge_shot",4,true],
    ["caster_a",false,"special_shot",9,true], ["caster_a",false,"sub_shot",12,true],
    ["eleanor",false,"special_shot",9,true], ["suzune",false,"special_shot",4,false],
    ["rin",false,"charge_shot",1,true], ["chloe",false,"charge_shot",1,false],
    ["pyro_f",false,"charge_shot",1,false], ["dual_k",false,"charge_shot",1,false],
  ]) {
    const w=duel(id,15,form);
    cast(w,key);
    const hits=impacts(w,200);
    assert.equal(hits.length,count,id+" "+key);
    assert.equal(hits.some(e=>e.kind==="knockdown"),down,id+" "+key);
    if (!down && key==="charge_shot") {
      const chase=duel(id);
      cast(chase,key);
      for(let t=0;t<120 && !chase.f[1].stun;t++) chase.tick();
      const target=chase.f[1];
      assert.ok(target.stun && !yellowLock(target));
      if (id==="dual_k") { advance(chase,target.stop+3); assert.ok(target.pos.y>0); }
    }
  }
});

test("either barrel of Noel's paired cannon can be screened independently by cover",()=>{
  for (const side of [-1,1]) {
    const terrain = new ArenaTerrain().setStage({cover:[[4,side*.6,1,1,3]],crossings:[]});
    const w = duel("noel",24,false,terrain);
    cast(w,"sub_shot");
    assert.deepEqual(impacts(w,45).map(e=>e.hpLost),[83]);
    const target = w.f[1];
    assert.equal(target.dv,50);
    assert.ok(target.stun && !yellowLock(target));
  }
});

test("DeepSeek and Eleanor can finish a clean neutral three-hit melee string",()=>{
  for (const id of ["chloe","eleanor"]) {
    const w=duel(id,2), [a,b]=w.f;
    cast(w,"melee");
    for (const slot of ["melee","melee_2"]) {
      assert.equal(a.move?.move_id,slot,id);
      for (let i=0;i<80 && (a.stop || !a.struckAt.size || a.frame<a.move.cancel_window_start);i++) w.tick();
      assert.ok(b.stun && !b.down,id);
      cast(w,"melee");
    }
    assert.equal(a.move?.move_id,"melee_3");
    assert.equal(impacts(w,50).at(-1)?.kind,"knockdown",id);
  }
});

test("BD from a fired main permits a three-shot confirm against a defender mashing Step",()=>{
  const w=duel("dual_k"), [a,b]=w.f;
  let shots=0, boosts=0, dodged=false, hits=0;
  for (let t=0;t<170 && !b.down;t++) {
    let input={};
    if (a.move?.move_id==="main_shot" && a.moveSpent && shots<3) input={press:["boost"],x:1};
    else if (!a.move && !a.land && a.available("main_shot") && shots<3 && (a.mobility!=="bd" || a.motionFrame>=5))
      {input={releaseShot:true}; shots++;}
    w.tick([input,hits ? {press:["step"],z:1} : {}]);
    boosts+=w.events.filter(e=>e.type==="dash").length;
    hits+=w.events.filter(e=>e.type==="hit").length;
    if(b.mobility==="step") dodged=true;
  }
  assert.equal(shots,3);
  assert.equal(boosts,2);
  assert.equal(hits,3);
  assert.ok(b.down && !dodged);
});

test("standard rifles confirm three shots through two BD cancels in either seat",()=>{
  const rifles=Object.keys(data.roster).filter(id=>data.roster[id].moves.main_shot.paceClass==="rifle");
  for(const id of rifles) for(const seat of [0,1]) {
    // Retreat from close range so even Rin's shorter blade waves stay in range.
    const routes=[["forward",15],["back",9],["side",9],["side",15],["side",id==="rin" ? 17 : 26]];
    for(const [route,range] of routes)checkConfirm(id,seat,route,range);
  }
  function checkConfirm(id,seat,route,range) {
    const ids=["dual_k","dual_k"]; ids[seat]=id;
    const w=new Match(data,ids,{radius:120,P1Spawn:[0,0,0],EnemySpawn:[range,0,0]});
    const a=w.f[seat],b=w.f[1-seat],label=[id,seat,route,range].join(" ");
    let releases=0,dashes=0,hits=0,lastRelease=-Infinity;
    for(let tick=1;tick<=160 && !b.down;tick++){
      let attack={};
      if(a.moveSpent && a.move?.move_id==="main_shot" && releases<3 && tick>=lastRelease+4) {
        const forward=seat ? -1 : 1;
        const axis=route==="side" ? {z:dashes%2 ? -1 : 1} : {x:route==="forward" ? forward : -forward};
        attack={press:["boost"],...axis};
      } else if(!a.move && releases<3 && a.available("main_shot") && (a.mobility!=="bd" || a.motionFrame>=5))
        attack={releaseShot:true};
      const evade=hits ? {press:["step"],z:1} : {};
      w.tick(seat ? [evade,attack] : [attack,evade]);
      for(const e of w.events){
        if(e.type==="moveRelease" && e.a===a){releases++;lastRelease=tick;}
        if(e.type==="dash" && e.a===a)dashes++;
        if(e.type==="hit" && e.a===b)hits++;
        assert.ok(e.type!=="step" || e.a!==b,label+" escaped on tick "+tick);
      }
    }
    assert.deepEqual([releases,dashes,hits,!!b.down],[3,2,3,true],label);
  }
});

test("after 120 recovered frames the next hit starts a fresh combo on the ground and in the air",()=>{
  for(const y of [0,50]) {
    const w=duel("dual_k"),[a,b]=w.f, m=a.kit.main_shot;
    b.pos.y=y; b.ground=!y;
    w.hit(a,b,m,"shot");
    advance(w,b.stop+b.stun+119);
    assert.equal(b.dv,40);
    w.tick();
    assert.deepEqual([b.dv,b.combo,b.rate],[0,0,100]);
    w.hit(a,b,m,"shot");
    assert.deepEqual([b.dv,b.combo],[40,1]);
  }
});
