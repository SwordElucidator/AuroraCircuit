import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { prepare } from "../web/combat.js";
import { randomFighterPools, resolveFighter } from "../web/fighter-selection.js";

test("each random choice can draw every fighter in its COST pool, while a manual pick stays fixed", t => {
  const {roster} = prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
  const pools = randomFighterPools(roster);
  let roll = 0;
  t.mock.method(Math,"random",()=>roll);
  for (const cost of [0,2000,2500,3000]) {
    const id = cost ? "random-"+cost : "random";
    const eligible = Object.keys(roster).filter(k=>!cost || roster[k].cost===cost);
    const results = eligible.map((_,index) => {
      roll = (index+.5)/eligible.length;
      return resolveFighter(id,pools);
    });
    assert.deepEqual(results,eligible);
  }
  assert.equal(resolveFighter("noel",pools),"noel");
});
