// All distances use the real 60 Hz match, with the same empty arena as the ground audit.
import { pathToFileURL } from "node:url";
import { projectileDuel } from "./measure-projectiles.mjs";
import { mobilityRoster } from "./measure-roster-mobility.mjs";
import { flightStates, setFlightForm } from "./flight-chain-cases.mjs";

export const airBatches = [
  ["melody","caster_a","eleanor","ak_amiya"],
  ["rin","dual_k","polearm_z","chloe"],
  ["mecha_s","knight_x","pyro_f","suzune"],
  ["yura","noel","sylvie","meridian"],
];
const round = value => Math.round(value * 1000) / 1000;
const powered = x => ({x, held:{boost:true}});
function trial(id, state) {
  const w = projectileDuel(id, 25);
  const [a] = w.f;
  setFlightForm(a,state);
  a.pos.y = 6;
  a.ground = false;
  return w;
}
function landing(id, state, fraction) {
  const w = trial(id,state), [a] = w.f;
  a.pos.y = .03;
  a.vel.y = -4;
  a.boost = Math.floor(a.def.boost_max * fraction);
  a.hot = fraction === 0;
  w.tick();
  if (!a.land) throw Error(id + " missed touchdown");
  const lag = a.land, entryFuel = a.boost;
  let refill = 0, firstAction = 0;
  for (let i = 1; i <= lag + 3; i++) {
    w.tick([{x:1, press:["step"]}]);
    if (!refill && w.events.some(e => e.a === a && e.type === "boostRecover")) {
      refill = i;
      if (a.boost !== a.def.boost_max) throw Error(id + " incomplete refill");
    }
    if (!refill && a.boost !== entryFuel) throw Error(id + " fuel during landing");
    if (w.events.some(e => e.a === a && e.type === "step")) { firstAction = i; break; }
  }
  return {lag,refill,firstAction};
}
export function measureAir(id, form = "base", awake = false) {
  const state = {form,awake}, scene = () => trial(id,state);
  const dash = scene(), [a] = dash.f, capacity = a.boost;
  let startCost, release, stop = 0;
  for (let f = 1; f <= 50; f++) {
    dash.tick([f <= 12 ? {x:1,press:f === 1 ? ["boost"] : []} : {}]);
    if (f === 1) startCost = capacity - a.boost;
    if (f === 12) release = a.pos.x;
    if (f > 12 && !stop && Math.abs(a.vel.x) < .001) stop = f;
  }
  const held = scene(), [h] = held.f;
  for (let f = 1; f <= 60; f++) held.tick([powered(1)]);
  const burn = capacity - h.boost - startCost, cruise = Math.abs(h.vel.x);
  const step = scene(); step.tick([{x:1,press:["step"]}]);
  const turn = scene(), [t] = turn.f;
  for (let i = 0; i < 12; i++) turn.tick([powered(1)]);
  const origin = t.pos.x;
  let rightAngle, reversed, farthest = origin;
  for (let i = 1; i <= 100; i++) {
    turn.tick([powered(-1)]);
    farthest = Math.max(farthest,t.pos.x);
    if (!rightAngle && t.vel.x <= 0) rightAngle = i;
    if (!reversed && -t.vel.x / Math.hypot(t.vel.x,t.vel.z) >= Math.cos(Math.PI/12)) { reversed = i; break; }
  }
  const sky = scene(), [j] = sky.f;
  for (let f = 1; f <= 12; f++) sky.tick([powered(1)]);
  const takeoff = j.pos.clone();
  let apex = j.pos.y, apexFrame = 0, hover = 0, downFrames = 0, touchdown = 0, impact;
  let previousVy = Infinity, fallRebounds = 0;
  for (let f = 1; f <= 150; f++) {
    sky.tick([f === 1 ? {press:["jump"]} : {}]);
    if (f === 1 && j.mobility !== "inertiaJump") throw Error(id + " jump rejected");
    if (j.pos.y > apex) { apex = j.pos.y; apexFrame = f; }
    if (j.ground) { touchdown = f; impact = j.landingSpeed; break; }
    if (Math.abs(j.vel.y) < .35) hover++;
    if (j.vel.y < 0) { downFrames++; if (j.vel.y > previousVy + .001) fallRebounds++; }
    previousVy = j.vel.y;
  }
  const drop = scene(), [d] = drop.f;
  d.vel.y = -7.2;
  let frozen = 0;
  for (let f = 1; f <= 12; f++) {
    drop.tick([{x:1,press:f === 1 ? ["boost"] : []}]);
    if (Math.abs(d.vel.y) < .05) frozen++;
  }
  if (!stop || !rightAngle || !reversed || !touchdown) throw Error(id + " incomplete air trial");
  return {id,form,awake,type:a.def.awaken_type, capacity, airBD:round(a.pos.x), coast:round(a.pos.x-release), stop,
    turn90:rightAngle, turn165:reversed, turnOverrun:round(farthest-origin), cruise:round(cruise),
    launchCost:startCost, holdCost:burn, stepCost:capacity-step.f[0].boost,
    jumpRange:round(j.pos.x-takeoff.x), apex:round(apex-takeoff.y), apexFrame, hover, downFrames,
    touchdown, impact:round(impact), fallRebounds, descendingBDDrop:round(6-d.pos.y), descendingBDHover:frozen,
    green:landing(id,state,.75), low:landing(id,state,.1), red:landing(id,state,0)};
}
export function airRows(ids = mobilityRoster) {
  return flightStates(ids).map(({id,form,awake}) => measureAir(id,form,awake));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ids=process.argv.slice(2);
  console.log(JSON.stringify(airRows(ids.length ? ids : mobilityRoster),null,2));
}
