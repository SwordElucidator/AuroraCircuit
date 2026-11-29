import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Match,prepare} from "../web/combat.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const duel=()=>new Match(data,["polearm_z","rin","dual_k","melody"],{radius:90,P1Spawn:[0,0,0],EnemySpawn:[8,0,0]});
test("a 75-power rifle deals 75, 53 and 30; teammates and simultaneous strikes share the target's rate",()=>{
  const w=duel(),[a,b,ally,other]=w.f;
  const gun=a.kit.main_shot;
  for(const attacker of [a,ally,a])w.hit(attacker,b,gun,"shot");
  const hits=w.events.filter(e=>e.type==="hit");
  assert.deepEqual(hits.map(e=>e.hpLost),[75,53,30]);
  assert.deepEqual(hits.map(e=>e.correction),[100,70,40]);
  assert.equal(hits.at(-1).comboDamage,158);
  w.hit(ally,other,gun,"shot");assert.equal(w.events.at(-1).hpLost,75);
});
test("a mixed long combo never regains correction, and 350 compression applies only to excess damage",()=>{
  const w=duel(),[a,b]=w.f;
  const m={...a.kit.main_shot,damage:200,down_value:0,damage_correction_per_hit_pct:0};
  for(let n=0;n<3;n++)w.hit(a,b,m);
  assert.deepEqual(w.events.filter(e=>e.type==="hit").map(e=>e.hpLost),[200,163,50]);
  const c=w.f[3];
  w.hit(a,c,{...m,damage:10,damage_correction_per_hit_pct:95});
  w.hit(a,c,{...m,damage:75,damage_correction_floor_pct:62});
  assert.equal(w.events.at(-1).hpLost,8);assert.equal(c.rate,10);
  w.hit(a,c,{...m,damage:50,down_value:100});assert.equal(c.comboDamage,0);
});
test("a primed defending counter obeys the victim's current correction",()=>{
  const w=duel(),[a,b]=w.f;
  w.hit(a,b,{...a.kit.main_shot,damage:30,down_value:0,damage_correction_per_hit_pct:30});
  b.stun=b.stop=0;a.begin("sub_shot");a.frame=a.move.counter_window_start;
  const hp=b.hp;assert.equal(w.hit(b,a,b.kit.melee,"contact"),false);
  assert.equal(hp-b.hp,49);assert.equal(w.events.at(-1).comboDamage,79);
});
