// The Node measurements and the filmed training match run the same 60 Hz inputs.
import {PHANTOM_TICKS} from "../web/sylvie.js";
import {MEPE_TICKS} from "../web/noel.js";
import {SYNC_TICKS} from "../web/meridian.js";

export const flightBatches = [
  ["melody", "polearm_z", "caster_a", "pyro_f"],
  ["mecha_s", "knight_x", "rin", "noel"],
  ["dual_k", "chloe", "eleanor", "suzune"],
  ["yura", "sylvie", "meridian", "ak_amiya"],
];
const alternate = {mecha_s:"armor", noel:"mepe", sylvie:"sail", meridian:"sync", ak_amiya:"chant"};
export function flightStates(ids) {
  return ids.flatMap(id => (alternate[id] ? ["base", alternate[id]] : ["base"])
    .flatMap(form => [false,true].map(awake => ({id,form,awake}))));
}
export function setFlightForm(a, {form, awake}) {
  if (form === "armor") a.transform(true);
  if (form === "sail") a.phantomTicks = PHANTOM_TICKS;
  if (form === "mepe") a.mepeTicks = MEPE_TICKS;
  if (form === "sync") a.syncTicks = SYNC_TICKS;
  if (form === "chant") a.arts.chantUntil = a.time + 240;
  if (awake) { a.aw = a.def.awaken_max; a.awaken(); }
}
export function placeFlight(w, state, scene) {
  const [a,b] = w.f;
  setFlightForm(a,state);
  // Box 7 is twelve metres wide. The launch line is 15 cm inside its south lip.
  a.pos.set(12,2.98,-32.35);
  b.pos.set(12,0,-51);
  if (scene === "chain") {
    a.pos.x = b.pos.x = 14;
    const nominal = ({2000:37,2500:34,3000:33}[a.def.cost] ?? 34) + (state.form === "armor" ? 3 : 0);
    a.boost = nominal * 3 + 16 + Math.floor(a.def.boost_max * .10);
  }
  if (scene === "wall") { a.pos.set(-23.6,2.7,-16.4); b.pos.set(-13,0,-3); }
  if (scene === "dodge") { a.pos.set(-9,3.4,-26); b.pos.set(-9,0,-49); }
  if (["rise","edge","release"].includes(scene)) { a.pos.set(12,2.3,-32.35); a.ground = true; }
  else a.ground = false;
  if (scene === "threshold") {
    a.pos.set(-9,4,-26); b.pos.set(-9,0,-49);
    a.boost = Math.floor(a.def.boost_max * .10);
  }
  a.vel.set(0,0,0); b.vel.set(0,0,0);
  a.face.copy(b.pos).sub(a.pos).setY(0).normalize();
  b.face.copy(a.face).negate();
}
export const duration = {chain:145, dodge:135, wall:62, rise:350, edge:140, release:190, threshold:44};
export function flightInputs(scene, f, a) {
  let input = {}, enemy = {};
  if (scene === "chain") {
    if (f < 8) input = {x:1,press:f === 1 ? ["boost"] : []};
    if (f === 8) input = {press:["melee"]};
    if (f === 12) input = {x:-1,press:["step"]};
    if (f >= 13 && f < 20) input = {x:-1,press:f === 13 ? ["boost"] : []};
    if (f === 20) input = {press:["jump"]};
    if (f > 20 && f <= 52) input = {x:.80,z:.30};
    if (a.land === 2) input = {x:1,press:["step"]};
    if (f === 1) enemy = {releaseShot:true};
  } else if (scene === "wall") {
    input = f <= 52 ? {x:-.64,z:.77,held:{boost:true}} : {};
  } else if (scene === "dodge") {
    input = f <= 116 ? {x:f <= 12 || f > 64 ? 1 : -1,held:{boost:true}} : {};
    if ([1,48,95].includes(f)) enemy = {releaseShot:true};
  } else if (scene === "edge") {
    if (f <= 35) input = {z:-1,press:f === 1 ? ["jump"] : []};
    if (a.land === 2) input = {x:1,press:["step"]};
  } else if (scene === "release") {
    if (f<=60) input = {held:{jump:true}};
  } else if (scene === "threshold") {
    if (f === 1) input = {press:["jump"]};
    if (f >= 3 && f < 26) input = {x:1,held:{jump:true}};
    if (f >= 31 && f <= 34) input = {held:{jump:true}};
  } else if (scene === "rise") {
    if (!a.hot && (f === 1 || !a.ground)) input = {held:{jump:true}};
  }
  return [input,enemy];
}
export function flightSample(w,f) {
  const [a,b] = w.f, bolts=w.weapons.filter(s => s.a === b && s.type === "bolt");
  return {f,x:a.pos.x,y:a.pos.y,z:a.pos.z,v:a.vel.toArray(),gas:a.boost,hot:a.hot,ground:a.ground,
    land:a.land,mode:a.mobility,move:a.move?.move_id ?? "",epoch:a.trackEpoch,hp:a.hp,
    bolts:bolts.map(s => ({locked:s.locked,epoch:s.targetEpoch,gap:s.pos.distanceTo(a.pos)})),
    ev:w.events.filter(e => e.a === a).map(e => e.type)};
}
