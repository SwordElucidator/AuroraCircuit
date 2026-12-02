import {pathToFileURL} from "node:url";
import {PerspectiveCamera} from "three";
import {Controls, defaults} from "../web/input.js";
import {flightStates, flightBatches, setFlightForm} from "./flight-chain-cases.mjs";
import {projectileDuel} from "./measure-projectiles.mjs";

export function levelRun(state, action, y, vy) {
  const w = projectileDuel(state.id, 15), [a] = w.f;
  setFlightForm(a, state);
  const input = new Controls({binds:defaults}), camera = new PerspectiveCamera();
  const tap = key => { input.down(key); input.up(key); };
  const tick = () => { w.tick([input.get(0, 1, camera)]); input.endFrame(); };
  if (action === "Step") {
    tap("KeyD"); tick(); tick();
  }
  a.pos.set(0,y,0); a.ground = false; a.vel.set(0,vy,0); a.face.set(0,0,1);
  // The planted chant sniper has no BD cancel during recovery. Check just its first shot.
  const maneuverFrames = state.form === "chant" ? [1] : state.id === "eleanor" ? [1,32,63] : [1,25,49];
  const gunFrames = maneuverFrames.map(f => f + 6);
  const maneuvers = [], shots = [], hits = [];
  let drift = null, land = null;
  for (let f = 1; f <= 145; f++) {
    if (f === 1) input.down("KeyD");
    if (maneuverFrames.includes(f) && (f !== 1 || action === "BD")) tap("Comma");
    if (gunFrames.includes(f)) tap("KeyJ");
    tick();
    for (const e of w.events) {
      if (e.attacker === a && e.type === "hit") hits.push(f);
      if (e.a !== a) continue;
      if (e.type === "dash" || e.type === "step") maneuvers.push(f);
      if (e.type === "moveRelease" && e.move.move_id === "main_shot") shots.push(f);
      if (e.type === "land") land ??= f;
    }
    if (Math.abs(a.pos.y - y) > 1e-8) drift ??= f;
  }
  return {...state, action, y, vy, maneuverFrames, gunFrames, maneuvers, shots, hits, drift, land};
}

export function levelRuns() {
  const rows = [];
  for (const state of flightStates(flightBatches.flat())) for (const action of ["BD","Step"])
    for (const y of [.03,.12,.35,3]) for (const vy of [-6,4]) rows.push(levelRun(state,action,y,vy));
  return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(levelRuns()));
