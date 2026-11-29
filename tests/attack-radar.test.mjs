import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PerspectiveCamera } from "three";
import { Match, prepare } from "../web/combat.js";
import { sampleAttackRadar } from "../web/attack-radar.js";

const data = prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json", import.meta.url))));

function battle(ids = ["caster_a", "dual_k"]) {
  const world = new Match(data, ids, data.stages.tidal_lock);
  const [player, enemy] = world.f;
  player.pos.set(0, 0, 0);
  enemy.pos.set(0, 0, -14);
  const lens = new PerspectiveCamera();
  const levels = [0, 0, 0, 0];
  function radar(subject = player) {
    sampleAttackRadar(levels, world.f, subject, lens);
    return levels;
  }
  return { world, player, enemy, lens, radar };
}

test("a committed attack warns before release, through active frames, and clears on recovery or interruption", () => {
  const { world, player, enemy, radar } = battle();
  assert.deepEqual(radar(), [1, 0, 0, 0]);
  world.tick([{}, {held:{main_shot:true}}]);
  assert.deepEqual(radar(), [1, 0, 0, 0]);
  world.tick();
  assert.ok(enemy.move && !world.weapons.length);
  const release = enemy.move.startup_ticks, recovery = release + enemy.move.active_ticks;
  while (enemy.frame < recovery) {
    assert.deepEqual(radar(), [2, 0, 0, 0]);
    world.tick();
  }
  assert.deepEqual(radar(), [1, 0, 0, 0]);
  enemy.startMove(enemy.kit.melee, enemy.axis, player);
  assert.deepEqual(radar(), [2, 0, 0, 0]);
  world.interrupt(enemy, 60, enemy.face, "light");
  assert.deepEqual(radar(), [1, 0, 0, 0]);
});

test("screen edges follow the render lens yaw, including an off-screen attacker behind the subject", () => {
  const { enemy, lens, radar } = battle();
  lens.position.set(4, 8, 20);
  lens.rotation.set(-.35, Math.PI / 2, 0, "YXZ");
  lens.updateMatrixWorld();
  const positions = [[-12, 0, 0], [0, 5, -12], [12, 0, 0], [0, -2, 12]];
  for (const [edge, pos] of positions.entries()) {
    enemy.pos.fromArray(pos);
    assert.equal(radar().indexOf(1), edge);
  }
});

test("crossfire retains both directions and a switch during startup warns the original victim", () => {
  const { world, player, enemy, radar } = battle(["caster_a", "dual_k", "mecha_s", "polearm_z"]);
  const [, , ally, other] = world.f;
  ally.pos.set(0, 0, 4);
  other.pos.set(0, 0, 14);
  world.cycleTarget(other);
  enemy.begin("main_shot");
  other.begin("melee");
  assert.deepEqual(radar(), [2, 0, 2, 0]);
  // Switching the attacking fighter's lock only transfers the yellow mark.
  world.cycleTarget(enemy);
  assert.deepEqual(radar(), [2, 0, 2, 0]);
  assert.deepEqual(radar(ally), [1, 0, 0, 0]);
  other.move = null;
  other.pos.copy(enemy.pos);
  assert.deepEqual(radar(), [2, 0, 0, 0]);
  enemy.move = null;
  assert.deepEqual(radar(), [1, 0, 0, 0]);
  player.hp = 0;
  assert.deepEqual(radar(), [0, 0, 0, 0]);
});

test("defensive casts stay yellow while mixed movement attacks, beams and funnels warn on startup", () => {
  for (const [id, key, level] of [
    ["mecha_s", "sub_shot", 1], ["chloe", "sub_shot", 1], ["polearm_z", "sub_shot", 1],
    ["eleanor", "sub_shot", 1], ["rin", "special_shot", 1], ["knight_x", "sub_shot", 1],
    ["melody", "special_melee", 2], ["caster_a", "special_shot", 2], ["caster_a", "special_melee", 2],
  ]) {
    const { enemy, radar } = battle(["dual_k", id]);
    assert.ok(enemy.begin(key));
    assert.deepEqual(radar(), [level, 0, 0, 0], id + " " + key);
    enemy.cloak = 1;
    assert.deepEqual(radar(), [0, 0, 0, 0]);
    enemy.cloak = 0;
    enemy.dead = 1;
    assert.deepEqual(radar(), [0, 0, 0, 0]);
  }
});
