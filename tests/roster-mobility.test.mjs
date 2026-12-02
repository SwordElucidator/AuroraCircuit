import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { measureMobility, mobilityRoster } from "../scripts/measure-roster-mobility.mjs";
import { projectileDuel } from "../scripts/measure-projectiles.mjs";

const approved = JSON.parse(readFileSync(new URL("../media/gameplay/air-mobility/ground.json", import.meta.url)));

test("all official pilots keep their measured short dash, Step window, ballistic arc and landing", () => {
  assert.deepEqual(approved.map(row => row.id).sort(), [...mobilityRoster].sort());
  for (const expected of approved) {
    const actual = measureMobility(expected.id);
    assert.equal(actual.rainbow, true, expected.id + " rainbow cuts live guidance on entry");
    for (const key of ["cancel", "airFrames", "landingLag"])
      assert.equal(actual[key], expected[key], expected.id + " " + key);
    for (const key of ["opening", "coast", "bd", "cruise36", "step", "jump", "apex", "landingSlide"])
      assert.ok(Math.abs(actual[key] - expected[key]) <= .025,
        expected.id + " " + key + ": " + actual[key] + " vs " + expected[key]);
  }
});

test("inertia-jump landing brakes in three ticks and only carries surviving horizontal velocity", () => {
  for (const mode of ["uninterrupted", "overheat", "wall"]) {
    const world = projectileDuel("melody", 25);
    const [a] = world.f;
    for (let f = 1; f <= 12; f++) world.tick([{ x: 1, held: { boost: true } }]);
    world.tick([{ press: ["jump"] }]);
    for (let f = 0; !a.ground && f < 120; f++) world.tick();
    assert.ok(a.land && a.vel.x > 0);
    const contact = a.pos.x;
    if (mode === "overheat") { a.hot = true; a.boost = 0; }
    if (mode === "wall") world.terrain.slide = (_old, pos) => { pos.x = Math.min(pos.x, contact); };
    let previous = a.vel.x;
    for (let f = 1; f <= 4; f++) {
      world.tick();
      if (mode === "uninterrupted" && f <= 3) {
        assert.ok(a.vel.x > 0 && a.vel.x < previous);
      } else {
        assert.ok(Math.abs(a.vel.x) < 1e-8, mode + " frame " + f);
      }
      assert.ok(a.land > 0);
      previous = a.vel.x;
    }
    if (mode === "uninterrupted") assert.ok(a.pos.x - contact > .05);
    else assert.equal(a.pos.x, contact);
  }
});
