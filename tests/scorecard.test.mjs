import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Match, prepare } from "../web/combat.js";

const data = prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json", import.meta.url))));
const teamFight = () => new Match(data, ["caster_a", "dual_k", "mecha_s", "polearm_z"], data.stages.tidal_lock);

test("a team KO credits effective damage, the final blow and one assist per life", () => {
  const w = teamFight(), [a, b, ally] = w.f;
  const shot = {...a.kit.main_shot, damage:20, down_value:0, damage_correction_per_hit_pct:0};
  b.hp = 50;
  assert.equal(w.hit(a, ally, shot), false);
  b.wake = 1;
  assert.equal(w.hit(a, b, shot), false);
  assert.equal(a.stats.damage, 0);
  b.wake = 0;
  w.hit(a, b, shot);
  w.hit(a, b, shot);
  w.hit(ally, b, shot);
  assert.equal(w.hit(a, b, shot), false);
  w.tick();
  assert.deepEqual(a.stats, {damage:40, kills:0, assists:1, deaths:0});
  assert.deepEqual(ally.stats, {damage:10, kills:1, assists:0, deaths:0});
  assert.equal(b.stats.deaths, 1);
  const firstLife = w.scorecard(0);
  for (let i = 0; i < 300; i++) w.tick();
  assert.equal(b.hp, b.def.hp_max);
  w.hit(ally, b, {...shot, damage:4*b.hp});
  w.tick();
  assert.equal(a.stats.assists, 1);
  assert.equal(ally.stats.kills, 2);
  assert.equal(ally.stats.damage, 10 + b.def.hp_max);
  assert.equal(b.stats.deaths, 2);
  assert.equal(firstLife[1].deaths, 1);
  assert.ok(teamFight().scorecard().every(row => !row.damage && !row.deaths && !row.kills && !row.assists && !row.mvp));
});

test("a lethal counter credits its defender for the remaining HP and the KO", () => {
  const w = new Match(data, ["polearm_z", "caster_a"], data.stages.tidal_lock);
  const [guard, attacker] = w.f;
  guard.begin("sub_shot");
  for (let i=0; i<guard.move.counter_window_start; i++) w.tick();
  attacker.hp = 5;
  assert.equal(w.hit(attacker, guard, attacker.kit.melee, "contact"), false);
  w.tick();
  assert.deepEqual(guard.stats, {damage:5, kills:1, assists:0, deaths:0});
  assert.deepEqual(attacker.stats, {damage:0, kills:0, assists:0, deaths:1});
});

test("simultaneous final KOs settle both sides' scores before awarding MVP", () => {
  const w = teamFight(), [a,b] = w.f;
  a.hp = b.hp = 11;
  a.cost = a.def.cost;
  b.cost = b.def.cost;
  w.hit(a, b, a.kit.main_shot);
  w.hit(b, a, b.kit.main_shot);
  w.tick();
  assert.equal(w.result, -1);
  const scores = w.scorecard();
  assert.deepEqual(scores.filter(row => row.mvp).map(row => row.slot), [0,1]);
  for (const row of scores.slice(0,2)) {
    assert.equal(row.kills, 1);
    assert.equal(row.deaths, 1);
    assert.equal(row.damage, 11);
  }
});

test("MVP is selected from the winners or both teams in a draw, with shared and empty awards", () => {
  const w = teamFight(), [a,b,c] = w.f;
  const mvps = winner => w.scorecard(winner).filter(row => row.mvp).map(row => row.slot);
  assert.deepEqual(mvps(-1), []);
  b.stats.damage = 90;
  assert.deepEqual(mvps(0), []);
  a.stats.damage = c.stats.damage = 70;
  assert.deepEqual(mvps(0), [0,2]);
  assert.deepEqual(mvps(-1), [1]);
  a.stats.kills = 1;
  assert.deepEqual(mvps(0), [0]);
  c.stats.kills = c.stats.assists = 1;
  assert.deepEqual(mvps(0), [2]);
  a.stats.assists = a.stats.deaths = 1;
  assert.deepEqual(mvps(0), [2]);
  b.stats.damage = 70;
  b.stats.kills = b.stats.assists = 1;
  assert.deepEqual(mvps(-1), [1,2]);
});
