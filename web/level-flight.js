// Simulation ticks at 60 Hz. One paid horizontal maneuver can carry one primary.
const coastTicks = 8;
const afterShotTicks = 12;

export function trackLevelFlight(a) {
  const mode = a.mobility;
  const travel = mode === "bd" || mode === "step";
  const horizontal = travel || mode === "stepBrake" || mode === "coast" || mode === "free";
  const jumping = mode === "free" && !a.move && (a.vel.y > 0 || (a.held.jump && !a.jumpControlsBD));
  // Resolve jump/guard before a simultaneous primary can consume the previous maneuver.
  if (a.ground || a.hot || !horizontal || jumping) {
    a.levelFlight = null;
    return;
  }
  if (!travel && mode !== "stepBrake") return;
  if (travel && a.motionFrame === 0) {
    a.levelFlight = {until: a.time, shot: null};
    // A ground BD still has its short takeoff arc. Air maneuvers level off in place.
    if (a.airDash || a.mobility === "step") a.vel.y = 0;
  }
  if (a.levelFlight) a.levelFlight.until = Math.max(a.levelFlight.until, a.time + coastTicks);
}

export function carryLevelShot(a, eligible) {
  const flight = a.levelFlight;
  if (!flight) return;
  if (eligible && !flight.shot && a.time <= flight.until) {
    flight.shot = a.move;
    // Budget the normal windup and at most five extra pivot ticks. A blocked
    // returning part must not keep a pilot suspended indefinitely.
    flight.until = a.time + a.move.startup_ticks - 1 + 5 + afterShotTicks;
    a.vel.y = 0;
  } else a.levelFlight = null;
}

export function releaseLevelShot(a, move) {
  if (a.levelFlight?.shot === move) a.levelFlight.until = a.time + afterShotTicks;
}

export function applyLevelFlight(a, wasHurt) {
  const flight = a.levelFlight;
  if (!flight) return;
  if (!a.ground && !a.hot && !wasHurt && a.time <= flight.until) a.vel.y = Math.max(0, a.vel.y);
  else a.levelFlight = null;
}
