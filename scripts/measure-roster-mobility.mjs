// Official packages, neutral opponent, level ground and a 60 Hz match clock.
import { pathToFileURL } from "node:url";
import { projectileCasts, projectileDuel } from "./measure-projectiles.mjs";
import { dispatch } from "../web/weapons.js";

export const mobilityRoster = [...new Set(projectileCasts().map(cast => cast.id))];
const held = { x: 1, held: { boost: true } };
const round = n => Math.round(n * 1000) / 1000;
const tap = frame => frame <= 12 ? { x: 1, press: frame === 1 ? ["boost"] : [] } : {};

function trace(id, input, frames) {
  const world = projectileDuel(id, 25);
  const [actor] = world.f;
  const rows = [];
  for (let frame = 1; frame <= frames; frame++) {
    world.tick([input(frame)]);
    rows.push({
      frame, x: actor.pos.x, y: actor.pos.y, state: actor.mobility, land: actor.land,
      events: world.events.filter(event => event.a === actor).map(event => event.type),
    });
  }
  return rows;
}

function rainbowCutsTracking(id) {
  const world = projectileDuel(id, 15);
  const [actor, opponent] = world.f;
  world.tick([{ press: ["melee"] }]);
  if (!actor.move) throw Error(id + " did not start melee");
  dispatch(world, opponent, actor, opponent.kit.main_shot);
  const bolt = world.weapons.find(weapon => weapon.a === opponent && weapon.type === "bolt");
  const tracked = bolt?.locked;
  const epoch = actor.trackEpoch;
  world.tick([{ x: 1, press: ["step"] }]);
  return !!(tracked && !bolt.locked && actor.trackEpoch === epoch + 1 &&
    !actor.move && actor.mobility === "step");
}

export function measureMobility(id) {
  const dash = trace(id, tap, 90);
  const step = trace(id, frame => frame === 1 ? { x: 1, press: ["step"] } : {}, 45);
  const cruise = trace(id, () => held, 36);
  const cancel = trace(id, frame => frame === 1 ? tap(frame) : { z: 1, press: ["step"] }, 20)
    .find(row => row.events.includes("step"));
  const jump = trace(id, frame => {
    if (frame <= 12) return held;
    return frame === 13 ? { press: ["jump"] } : {};
  }, 135);
  const land = jump.find(row => row.frame > 13 && row.events.includes("land"));
  if (!cancel || !land || jump[12].state !== "inertiaJump")
    throw Error(id + " did not complete the cancel, jump and landing sequence");

  return {
    id, bd: round(dash.at(-1).x), opening: round(dash[2].x),
    coast: round(dash.at(-1).x - dash[11].x), cruise36: round(cruise.at(-1).x),
    step: round(step.at(-1).x), cancel: cancel.frame, jump: round(land.x - jump[11].x),
    apex: round(Math.max(...jump.slice(12).map(row => row.y)) - jump[11].y),
    airFrames: land.frame - 12, landingSlide: round(jump.at(-1).x - land.x),
    landingLag: land.land, rainbow: rainbowCutsTracking(id),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ids = process.argv.slice(2);
  console.log(JSON.stringify((ids.length ? ids : mobilityRoster).map(measureMobility), null, 2));
}
