import test from "node:test";
import assert from "node:assert/strict";
import {levelRuns} from "../scripts/measure-level-flight.mjs";
import {projectileDuel} from "../scripts/measure-projectiles.mjs";

test("air BD and Step level at the ignition height through the final primary and twelve handoff ticks", () => {
  for (const r of levelRuns()) {
    const label = [r.id,r.form,r.awake,r.action,r.y,r.vy].join("/");
    assert.equal(r.maneuvers.length,r.maneuverFrames.length,label);
    for (const [i,f] of r.maneuvers.entries()) {
      // A BD pressed in the three-tick muzzle recovery starts when that gate opens.
      assert.ok(f>=r.maneuverFrames[i] && f<=r.maneuverFrames[i]+2,label);
    }
    assert.equal(r.shots.length,r.gunFrames.length,label);
    assert.equal(r.drift,r.shots.at(-1)+13,label);
    assert.ok(r.land >= r.drift,label);
  }
});

test("a tapped BD has a finite coast and a late primary cannot restart it", () => {
  for (const shot of [20,21]) {
    const w=projectileDuel("noel",15), [a]=w.f;
    a.pos.y=3; a.ground=false; a.vel.y=-4; a.face.set(0,0,1);
    let drift,release;
    for (let f=1;f<55;f++) {
      w.tick([{x:1,press:f===1?["boost"]:[],releaseShot:f===shot}]);
      if (w.events.some(e=>e.a===a && e.type==="moveRelease")) release=f;
      if (a.pos.y<3) drift??=f;
    }
    assert.ok(release);
    assert.equal(drift,shot===20?release+13:21);
  }
});

test("shooting on the same tick as a jump preserves the jump impulse", () => {
  for (const maneuver of ["boost","step"]) {
    const heights = [];
    for (const shoot of [false,true]) {
      const w=projectileDuel("noel",15), [a]=w.f;
      a.pos.y=1; a.ground=false;
      for (let f=1;f<=14;f++) w.tick([{x:1,
        press:f===1?[maneuver]:f===14?["jump"]:[],releaseShot:shoot && f===14}]);
      if (shoot) assert.equal(a.move?.move_id,"main_shot");
      assert.ok(a.pos.y>1);
      heights.push(a.pos.y);
    }
    assert.equal(heights[0],heights[1],maneuver);
  }
});

test("a paid Step over a ledge holds world height, while a denied or interrupted Step falls", () => {
  const terrain={height:pos=>pos.x<.3?2:0};
  for (const mode of ["over ledge","empty","hit"]) {
    const w=projectileDuel("noel",15,terrain), [a,b]=w.f;
    a.pos.y=2.12; a.ground=false; a.vel.y=-6;
    if (mode==="empty") a.boost=0;
    w.tick([{x:1,press:["step"]}]);
    if (mode==="empty") {
      assert.ok(a.pos.y<2.12);
      assert.ok(!w.events.some(e=>e.type==="step"));
      continue;
    }
    if (mode==="hit") {
      w.hit(b,a,b.kit.main_shot,"shot");
      assert.equal(a.levelFlight,null);
      while (a.stop) w.tick();
      w.tick();
      assert.ok(a.vel.y<0 || a.ground);
      continue;
    }
    for (let i=0;i<15;i++) w.tick();
    assert.ok(a.pos.x>.3);
    assert.equal(a.pos.y,2.12);
    assert.equal(a.land,0);
  }
});
