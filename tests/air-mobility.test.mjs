import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { airRows } from "../scripts/measure-air-mobility.mjs";
import { measureMobility } from "../scripts/measure-roster-mobility.mjs";
import { projectileDuel } from "../scripts/measure-projectiles.mjs";

const approved = JSON.parse(readFileSync(new URL("../media/gameplay/flight-chains/air-after.json", import.meta.url)));
test("all pilots and their modes keep the calibrated turn, fuel, fall and touchdown clocks", () => {
  const all = airRows();
  assert.equal(all.length, approved.length);
  for (const [i, row] of all.entries()) {
    const tag = [row.id,row.form,row.awake].join("/");
    // The historical snapshot predates level flight. The other calibration
    // values still apply to turning, fuel, ballistic jumps and real landings.
    assert.deepEqual(row, {...approved[i], descendingBDDrop:0, descendingBDHover:12}, tag);
    assert.ok(row.green.lag < row.low.lag && row.low.lag < row.red.lag,tag);
    for (const landing of [row.green,row.low,row.red]) {
      assert.equal(landing.refill,landing.lag,tag);
      assert.equal(landing.firstAction,landing.refill + 1,tag);
    }
    assert.ok(row.hover <= 3 && row.fallRebounds === 0,tag);
    assert.ok(row.turn165 > row.turn90 && row.turn165 <= 45,tag);
    if (!row.awake) {
      const burst = all.find(candidate => candidate.id === row.id && candidate.form === row.form && candidate.awake);
      assert.ok(burst.launchCost < row.launchCost && burst.holdCost < row.holdCost && burst.stepCost < row.stepCost,tag);
      assert.ok(burst.green.lag < row.green.lag && burst.low.lag < row.low.lag && burst.red.lag === row.red.lag,tag);
      const scale = {blast:1.40,assault:1.18,extend:1.10}[row.type];
      // Flat-course lateral displacement changes the pilot's retreat angle slightly.
      assert.ok(Math.abs(burst.airBD / row.airBD - scale) < .012,tag);
    }
  }
});

test("the four former F13 pilots accept the buffered Step on F12", () => {
  for (const id of ["caster_a","eleanor","ak_amiya","rin"])
    assert.equal(measureMobility(id).cancel,12,id);
});

test("awakening and temporary flight modes expire during the same powered BD", () => {
  for (const [id,timer,boost] of [["rin","awake",1.18],["sylvie","phantomTicks",1.30],
    ["noel","mepeTicks",1.22],["mecha_s","form",1.08]]) {
    const w = projectileDuel(id,25), [a] = w.f;
    a.pos.y = 6; a.ground = false;
    if (timer === "form") a.transform(true);
    if (timer === "awake") a.awaken();
    a[timer] = 32;
    const input = {z:1,held:{boost:true}};
    for (let i=0;i<30;i++) w.tick([input]);
    const before = a.vel.z;
    for (let i=0;i<20;i++) w.tick([input]);
    assert.equal(a.mobility,"bd",id);
    assert.equal(a[timer],0,id);
    assert.ok(Math.abs(before / a.vel.z - boost) < .005,id);
  }
});

test("descending air BD levels at ignition above a raised platform", () => {
  const terrain = {height:() => 4};
  for (const start of [4.22,10]) {
    const w=projectileDuel("melody",25,terrain),[a]=w.f;
    a.pos.y=start; a.ground=false; a.vel.y=-7.2;
    for (let i=0;i<12;i++) w.tick([{x:1,held:{boost:true}}]);
    assert.equal(a.pos.y,start);
    assert.equal(a.vel.y,0);
    assert.equal(a.land,0);
  }
});
