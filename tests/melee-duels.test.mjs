import test from "node:test";
import assert from "node:assert/strict";
import {projectileDuel} from "../scripts/measure-projectiles.mjs";
import {trial} from "../scripts/measure-contact-handling.mjs";
import {airSweep,duelTrial,duelGroups,forms} from "../scripts/measure-melee-duels.mjs";

for(const [i,group] of duelGroups.entries()){
  test("blade pursuit and simultaneous contacts, roster batch "+(i+1),()=>{
    for(const id of group)for(const form of forms(id)){
      const {cases,close,ground,extras,special}=airSweep(id,form);
      for(const run of [...cases,...close,...ground]){
        const name=[id,form,run.mode,run.height,run.lateral,run.gap].join("/");
        const hits=run.hits.filter(h=>h.attacker===0);
        assert.deepEqual([...new Set(hits.map(h=>h.releaseNo))],[1,2,3],name);
        assert.ok(!run.steps.some(([t,slot])=>slot===1 && t<=hits.find(h=>h.releaseNo===3).t),name);
      }
      const clash=extras.clash;
      assert.equal(clash.clashes.length,1,id);
      assert.deepEqual(clash.clashes[0].stop,[5,5],id);
      assert.equal(clash.hits.length,0,id);
      assert.deepEqual(clash.steps,[[clash.clashes[0].t+10,0],[clash.clashes[0].t+10,1]],id);
      assert.deepEqual(extras.clashTaps.steps,clash.steps,id);
      assert.deepEqual(extras.clashTaps.cancels,clash.steps,id);
      assert.ok(clash.responses[9].gap>clash.responses[0].gap+.6,id);
      for(const guard of [extras.guard,extras.guardOwn]){
        assert.equal(guard.blocks.length,1,id);
        assert.ok(guard.hits.some(h=>h.attacker===1) && guard.hits.every(h=>h.attacker===1),id);
        const counter=guard.responses.find(s=>s.moves[1]);
        assert.equal(counter.t-guard.blocks[0].t,5,id);
        assert.ok(guard.responses.filter(s=>s.t<=counter.t).every(s=>s.az<s.bz),id);
      }
      for(const [mode,branch] of [["frontLink","front"],["backLink","back"]]){
        const run=extras[mode];
        // Amiya only has front and side palm routes. A back input follows her neutral chain.
        const expected=id==="ak_amiya" && branch==="back"?null:branch;
        assert.equal(run.moves[1].branch,expected,id);
        assert.ok(run.hits.some(h=>h.releaseNo===2 && h.attacker===0),id);
      }
      assert.equal(extras.art.moves[1].key,"special_melee",id);
      for(const route of special){
        assert.equal(route.moves[0].key,"special_melee",id);
        if(route.follow)assert.ok(route.moves.some(m=>m.t>=route.follow.t && m.key===route.follow.route),id);
      }
    }
  });
}

test("blade pursuit releases a stepped lock and cannot cut through cover",()=>{
  for(const mode of ["N","side"]){
    const run=duelTrial("melody",{mode,height:3,evade:true});
    assert.deepEqual(run.steps,[[7,1]]);
    assert.equal(run.hits.length,0);
  }
  const w=projectileDuel("melody",2.5,{clip:()=>0},"melody");
  let contacts=0;
  for(let f=0;f<60;f++){
    w.tick(f===0?[{press:["melee"]},{press:["melee"]}]:[{},{}]);
    contacts+=w.events.filter(e=>["hit","bladeClash"].includes(e.type)).length;
  }
  assert.equal(contacts,0);
});

test("guard counter closes after twelve ticks of a held shield",()=>{
  for(const counterTap of [1,5,12,13]){
    const run=duelTrial("melody",{mode:"guard",holdGuard:true,counterTap});
    const attack=run.responses.find(s=>s.moves[1]);
    if(counterTap===13){assert.equal(attack,undefined);continue;}
    assert.equal(attack.t-run.blocks[0].t,Math.max(5,counterTap));
  }
});

test("long branches escalate impact until the finisher actually lands",()=>{
  for(const [id,form,mode,expected] of [
    ["dual_k","base","side",[5,6,7,8,11]],["yura","base","side",[5,6,7,8,15]],
    ["rin","base","front",[5,6,7,15]],["polearm_z","base","side",[5,6,7,13]],
    ["caster_a","base","front",[5,6,12]],["pyro_f","base","front",[5,6,12]],
    ["mecha_s","base","front",[5,6,11]],["mecha_s","armor","front",[5,6,7,14]]]){
    const run=duelTrial(id,{form,mode,full:true});
    assert.deepEqual(run.hits.map(h=>h.stop),expected,id);
    assert.equal(run.hits.at(-1).kind,"knockdown",id);
  }
});
test("Chloe's returning pair confirms three distinct relay triggers on retreat",()=>{
  for(const distance of [21,25,27])for(const offset of [0,2,4]){
    const run=trial("chloe","gun",{distance,retreat:true,offset});
    assert.deepEqual([...new Set(run.hits.map(h=>h.trigger))],[1,2,3]);
    assert.ok(run.moves[2].t<=72);
    assert.equal(run.escapes.length,0);
  }
});

test("two opposing pairs clash independently in a team match when their active frames coincide",()=>{
  const seed=projectileDuel("rin",3,{},"melody");
  const roster=Object.fromEntries(seed.f.map(p=>[p.def.character_id,p.def]));
  const w=new seed.constructor({roster},["rin","melody","melody","rin"],seed.stage,{});
  for(let i=0;i<30;i++)w.tick();
  for(const [i,p] of w.f.entries()){
    p.pos.set(i<2?0:12,0,i%2?2.5:0);
    p.face.set(0,0,i%2?-1:1);
    p.opponent=w.f[i^1];
  }
  const pairs=[];
  for(let f=1;f<=55;f++){
    // Rin has three fewer startup ticks. Both pairs release on F17 in opposite seat orders.
    w.tick(w.f.map(p=>({press:f===(p.def.character_id==="rin"?4:1)?["melee"]:[]})));
    for(const e of w.events){
      assert.notEqual(e.type,"hit");
      if(e.type==="bladeClash")pairs.push([f,e.a.slot,e.other.slot]);
    }
  }
  assert.deepEqual(pairs,[[17,0,1],[17,2,3]]);
});
