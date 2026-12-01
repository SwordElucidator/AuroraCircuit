import { lockState, frameMeter, moveProgress, hash32, dummyInput } from "../web/training.js";
import { Match, prepare } from "../web/combat.js";
import { readFileSync } from "node:fs";

const P = (x, z) => ({ x, y: 0, z, distanceTo(o) { return Math.hypot(this.x - o.x, this.z - o.z); } });
const actor = (over = {}) => ({
  pos: P(0, 0), lock: true, awake: 0, distracted: 0, move: null, castOpponent: null,
  kit: { main_shot: { move_id: "main_shot", red_lock_range_m: 35 } },
  ...over,
});
const target = (over = {}) => ({
  pos: P(0, 32.2), down: 0, wake: 0, spawnGuard: 0, escapeGuard: 0, cloak: 0, move: null, ...over,
});

let fails = 0;
const check = (name, got, want) => {
  const ok = got === want;
  if (!ok) fails++;
  console.log((ok ? "OK   " : "FAIL ") + name + " · got=" + got + " want=" + want);
};

// Ranged: main_shot range applies.
{
  const p = actor(), t = target();
  p.opponent = t;
  const s = lockState(p, t);
  check("ranged in 35m is engaged", s.state, "engaged");
  check("ranged range comes from main_shot", s.range, 35);
}

// Melee out but not aiming a guided move: redReticle falls back to main_shot,
// so the panel must too, not to the 18m default.
{
  const p = actor({ move: { move_id: "melee", startup_ticks: 17, active_ticks: 3, recovery_ticks: 20 } });
  const t = target();
  p.opponent = t;
  const s = lockState(p, t);
  check("melee falls back to main_shot range", s.range, 35);
  check("melee at 32m stays engaged", s.state, "engaged");
}

// A guided shot at its own target uses that move's range.
{
  const shot = { move_id: "special_shot", red_lock_range_m: 46 };
  const p = actor({ move: shot });
  const t = target();
  p.opponent = t;
  p.castOpponent = t;
  const s = lockState(p, t);
  check("guided shot uses its own range", s.range, 46);
  check("guided shot reports source", s.rangeFrom, "special_shot");
}

// Helpless target is yellow-locked regardless of distance.
{
  const p = actor(), t = target({ down: 1 });
  p.opponent = t;
  check("downed target is immune", lockState(p, t).state, "immune");
}
{
  const p = actor(), t = target({ move: { sustainedLockBreak: true } });
  p.opponent = t;
  check("sustained break is broken", lockState(p, t).state, "broken");
}
{
  const p = actor({ lock: false }), t = target();
  p.opponent = t;
  check("unlocked reports lost", lockState(p, t).state, "lost");
}
{
  const p = actor(), t = target({ pos: P(0, 40) });
  p.opponent = t;
  check("beyond range is search", lockState(p, t).state, "search");
}

// Frame meter reads the settled fields and never invents windows.
{
  const m = frameMeter({
    move_id: "melee", startup_ticks: 17, active_ticks: 3, recovery_ticks: 20,
    cancel_window_start: 20, cancel_window_end: 34,
    super_armor_start_tick: 0, super_armor_end_tick: 0,
    invincible_start_tick: 0, invincible_end_tick: 0,
  });
  check("meter total", m.total, 40);
  check("meter cancel start kept", m.cancelFrom, 20);
  check("meter armour absent is null", m.armorFrom, null);
}

{
  const a = { move: null, frame: 0 };
  check("progress null without a move", moveProgress(a), null);
}

// Determinism: the dummy must not depend on Math.random.
{
  const world = { frame: 240 };
  const d = { dead: 0, kit: {}, ammo: {} };
  const a1 = dummyInput(world, d, { dummy: "random", guard: "none" }, Math.random);
  const a2 = dummyInput(world, d, { dummy: "random", guard: "none" }, Math.random);
  check("random dummy is deterministic", JSON.stringify(a1), JSON.stringify(a2));
  check("hash32 is stable", hash32(12345), hash32(12345));
}

// Guard mode must produce a real input, never undefined.
{
  const d = { dead: 0, kit: { sub_shot: { counter_stun_ticks: 20 } }, ammo: {} };
  const g = dummyInput({ frame: 0 }, d, { dummy: "still", guard: "always" });
  check("guard holds the counter slot", !!(g.held && g.held.sub_shot), true);
  check("guard has no axis", g.x, 0);
}

// The training ground runs without a clock. This is the behaviour that matters:
// past the normal 10800-frame limit the match must still be undecided, and no
// hurry-up or countdown cue may fire.
{
  const data = prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json", import.meta.url))));
  const stage = { radius: 90, P1Spawn: [0, 0, 0], EnemySpawn: [12, 0, 0] };

  const unlimited = new Match(data, ["caster_a", "dual_k"], stage, {}, { timeLimitTicks: 0 });
  check("unlimited limit stored", unlimited.timeLimitTicks, 0);

  // Fast-forward past the standard limit without touching the fighters' state.
  unlimited.frame = 10800;
  unlimited.tick([{}, {}]);
  check("no result past 10800 with no clock", unlimited.result, null);
  check("no matchEnd emitted", unlimited.events.some(e => e.type === "matchEnd"), false);
  check("no hurryUp emitted", unlimited.events.some(e => e.type === "hurryUp"), false);
  check("no countdownTick emitted", unlimited.events.some(e => e.type === "countdownTick"), false);

  // The default constructor still times out exactly where it always did.
  const timed = new Match(data, ["caster_a", "dual_k"], stage);
  check("default limit is 10800", timed.timeLimitTicks, 10800);
  timed.frame = 10800;
  timed.tick([{}, {}]);
  check("default match times out", timed.result !== null, true);

  // hurryUp still fires at floor(limit*5/6), not at a hardcoded frame.
  // tick() increments the frame first, so start one below the trigger: 600*5/6=500.
  const odd = new Match(data, ["caster_a", "dual_k"], stage, {}, { timeLimitTicks: 600 });
  odd.frame = 499;
  odd.tick([{}, {}]);
  check("hurryUp scales with the limit", odd.events.some(e => e.type === "hurryUp"), true);
}

console.log(fails ? "\n" + fails + " FAILED" : "\nall training helpers pass");
process.exitCode = fails ? 1 : 0;