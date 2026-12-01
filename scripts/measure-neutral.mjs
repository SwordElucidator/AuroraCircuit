import assert from "node:assert/strict";
import {projectileDuel} from "./measure-projectiles.mjs";
import {canAimAt,CHARGE_TICKS} from "../web/combat.js";
import {boostDashCost} from "../web/locomotion.js";

// 60 Hz. Start each cast on the Z axis against an already moving target; the
// warm-up is outside the measured distance and does not spend defender boost.
function walkingDuel(id, distance, side, charge = false, defender = "melody") {
  const w = projectileDuel(id, distance, {}, defender);
  const windup = charge ? {held:{main_shot:true}} : {};
  for (let i = 0; i < (charge ? CHARGE_TICKS : 12); i++) w.tick([windup, {x:side}]);
  w.f[1].pos.x = 0;
  return w;
}
const trigger = slot => ["main_shot","charge_shot"].includes(slot) ? {releaseShot:true} : {press:[slot]};

export function firstCast(id, distance, side, {slot="main_shot", evade, delay=0, diagonal=false, defender} = {}) {
  const w = walkingDuel(id, distance, side, slot === "charge_shot", defender);
  const [a,b] = w.f, initialHP = b.hp, epoch = b.trackEpoch;
  const red = canAimAt(a,b,a.kit[slot]);
  let release, firstHit, evaded, spent = 0;
  for (let f = 1; f <= 165; f++) {
    const age = release === undefined ? -Infinity : f - release - delay;
    const input = {x:side};
    if (evade && age >= 0) {
      if (diagonal) Object.assign(input,{x:.7*side,z:.7});
      if (age === 0) input.press = [evade];
      if (evade === "boost" && age < 12) input.held = {boost:true};
    }
    w.tick([f === 1 ? trigger(slot) : {}, input]);
    spent = Math.max(spent, b.def.boost_max - b.boost);
    for (const e of w.events) {
      if (e.a === a && e.type === "moveRelease") {
        assert.equal(e.move.move_id,slot);
        release ??= f;
      }
      if (e.a === b && e.type === "hit" && e.attacker === a) firstHit ??= f;
      if (evade && e.a === b && e.type === (evade === "boost" ? "dash" : "step")) {
        assert.equal(b.trackEpoch > epoch, evade === "step");
        evaded ??= f;
      }
    }
  }
  assert.ok(release);
  if (evade) {
    assert.equal(evaded, release + delay);
    assert.ok(spent > 0);
  } else assert.equal(spent,0);
  return {red, firstHit, damage:initialHP - b.hp};
}

export function landingExchange(id, distance, side, hot, secondSlot, secondFrame) {
  const w = walkingDuel(id,distance,side);
  const [a,b] = w.f, releases = [];
  let firstRelease, landing, recovered, overheated, firstHit, accepted, dash;
  for (let f = 1; f <= 160; f++) {
    const age = firstRelease === undefined ? -Infinity : f - firstRelease;
    const defendAge = age - (distance === 15 ? 9 : 20);
    const attack = f === 1 ? trigger("main_shot") : f === secondFrame ? trigger(secondSlot) : {};
    if (age >= 4 && age < 62) {
      attack.x = side;
      attack.held = {boost:true};
      if (age === 4) attack.press = ["boost"];
    }
    const defend = {x:side};
    if (defendAge === 0) {
      // Seed the two resource conditions at the decision point. From here on,
      // propulsion, boost depletion, touchdown and recovery are all live.
      b.boost = boostDashCost(b,b.axis) + (hot ? 4 : 11);
      defend.press = ["boost"];
    }
    if (defendAge >= 0 && defendAge < 15) defend.held = {boost:true};
    if (defendAge >= 15) defend.x = 0;
    w.tick([attack,defend]);
    if (f === secondFrame) accepted = a.frame === 1 && a.move?.move_id === secondSlot;
    for (const e of w.events) {
      if (e.a === a && e.type === "moveRelease") {
        firstRelease ??= f;
        releases.push({move:e.move,frame:f});
      }
      if (e.a !== b) continue;
      if (e.type === "dash") dash = f;
      if (e.type === "overheat") overheated = f;
      if (e.type === "land" && !landing) landing = {frame:f,recovery:e.frames,fuel:b.boost};
      if (e.type === "boostRecover") recovered ??= f;
      if (e.type === "hit" && e.attacker === a) firstHit ??= {frame:f,move:e.move,hp:e.hpLost,remaining:b.land};
    }
  }
  return {releases, firstRelease, firstHit, landing, accepted, dash, recovered, overheated};
}
