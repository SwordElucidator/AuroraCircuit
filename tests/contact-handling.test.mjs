import test from "node:test";
import assert from "node:assert/strict";
import {gunGroups,meleeGroups,trial} from "../scripts/measure-contact-handling.mjs";
import {projectileDuel} from "../scripts/measure-projectiles.mjs";

for (const [batch,group] of meleeGroups.entries()) {
  test("melee batch "+(batch+1)+" keeps each confirmed input through contact and Step",()=>{
    for (const id of group) for (const form of ["base",...({mecha_s:["armor"],sylvie:["sail"]}[id]??[])]) {
      for (const scenario of ["N","side","BD","turn","early"]) {
        const r=trial(id,scenario,{form}),label=[id,form,scenario].join("/");
        assert.equal(r.moves.length,3,label);assert.ok(r.hits.length>=3,label);
        assert.ok(!r.escapes.some(t=>t<=r.hits.at(-1).t),label);
        if (scenario==="side" || scenario==="BD") assert.equal(r.moves[0].branch,scenario==="BD"?"front":"left",label);
      }
      for (const earlyAt of [1,2,3,4]) {
        const r=trial(id,"early",{form,earlyAt});
        assert.equal(r.moves.length,3,id+" early F"+earlyAt);
        assert.ok(r.hits.length>=3 && !r.escapes.some(t=>t<=r.hits.at(-1).t),id);
      }
      for (const name of ["sideFinish","bdFinish"]) {
        const r=trial(id,name,{form});
        assert.ok(r.down && r.hits.length>=3,id+" "+name);
        assert.ok(!r.escapes.some(t=>t<=r.down.t),id);
      }
      const rainbow=trial(id,"rainbow",{form}),art=trial(id,"art",{form}),shot=trial(id,"shotMelee",{form});
      assert.equal(rainbow.steps.length,1,id);assert.equal(rainbow.moves.length,2,id);
      assert.ok(rainbow.hits.some(h=>h.t>rainbow.steps[0]),id);
      assert.equal(art.moves[1]?.key,"special_melee",id);
      if (id==="eleanor") {assert.ok(shot.down,id);assert.equal(shot.moves.length,1,id);}
      else assert.ok(shot.hits.some(h=>h.key==="melee"),id);
    }
  });
}

for (const [batch,group] of gunGroups.entries()) {
  test("gun batch "+(batch+1)+" keeps one release per tap across three distances",()=>{
    for (const id of group) for(const form of ["base",...({mecha_s:["armor"],sylvie:["sail"]}[id]??[])])
      for (const distance of [9,15,25]) for (const retreat of [false,true]) for (const offset of [0,1,2,4]) {
        const r=trial(id,"gun",{form,distance,retreat,offset}),label=[id,form,distance,retreat,offset].join("/");
        assert.equal(r.moves.length,3,label);
        assert.equal(r.inputs.filter(input=>input.includes("main_shot")).length,3,label);
        const landed=new Set(r.hits.map(hit=>hit.trigger));
        if (id==="eleanor") {assert.equal(r.hits.length,1,label);assert.ok(r.down,label);}
        else {
          assert.deepEqual([...landed],id==="ak_amiya"?[1,2]:[1,2,3],label);
          assert.ok(!r.escapes.some(t=>t<=r.hits.at(-1).t),label);
        }
      }
  });
}

test("close rifle-to-melee needs this cast to hit a vulnerable locked target",()=>{
  const w=projectileDuel("melody",3.4),[a,b]=w.f;
  w.tick([{releaseShot:true},{}]);
  while(!a.moveSpent) w.tick();
  assert.ok(!a.weaponCancelRoutes()?.includes("melee"));
  while(!w.events.some(e=>e.type==="hit")) w.tick();
  assert.ok(a.weaponCancelRoutes()?.includes("melee"));
  a.lock=false;assert.ok(!a.weaponCancelRoutes()?.includes("melee"));
  a.lock=true;b.pos.z+=10;assert.ok(!a.weaponCancelRoutes()?.includes("melee"));
  b.pos.z-=10;b.stun=0;assert.ok(!a.weaponCancelRoutes()?.includes("melee"));
});
