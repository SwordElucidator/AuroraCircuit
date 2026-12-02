import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Match, prepare} from "../web/combat.js";
import {loadOfficialPackages} from "../web/fighter-packages.js";

const read = path => JSON.parse(readFileSync(new URL("../" + path, import.meta.url)));
const packages = await loadOfficialPackages(read);
const roster = Object.fromEntries(packages.flatMap(p => p.entries.map(e => [e.id, e.definition])));
const data = prepare({defaults:read("assets/game-data.json").defaults, stages:{}, roster}, {legacyRoster:false});
const ids = ["melody", "rin", "chloe"];
const boost = {x:1, held:{boost:true}};

function duel(id, range=25, seat=0) {
  const w = new Match(data, seat ? ["melody",id] : [id,"melody"],
    {radius:150, P1Spawn:[0,0,0], EnemySpawn:[0,0,range]});
  for (let i=0; i<15; i++) w.tick();
  return w;
}
function near(actual, expected, tolerance, label) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} (expected ${expected} ± ${tolerance})`);
}

test("ground Step plants within its character's stride, with the full opening push and a short tail", () => {
  for (const [id, stop] of [["melody",3.57], ["rin",3.73], ["chloe",3.41]]) {
    const w=duel(id), [a]=w.f;
    const distance=[];
    for (let f=1; f<=90; f++) {
      w.tick([f===1 ? {x:1,press:["step"]} : {}]);
      distance[f]=a.pos.x;
    }
    near(distance[5], a.def.move_speed_ground*4.15*5/60, .001, id+" push");
    near(distance[90], stop, .04, id+" stop");
    assert.ok(distance[90]-distance[10] <= .45, id+" brake");
    near(distance[90], distance[20], .001, id+" rest");
  }
});

test("12-frame BD stops on neutral while a held dash keeps its cruise and fuel curve", () => {
  for (const [id, tapStop, heldStop, f24, f36, cruise, fuel] of [
    ["melody",4.68,4.98,6.51,9.97,17.18,188],
    ["rin",4.76,5.07,6.80,10.41,17.92,182],
    ["chloe",4.47,4.76,6.22,9.53,16.44,179],
  ]) {
    for (const holdKey of [false,true]) {
      const w=duel(id), [a]=w.f;
      let powered, stopped, peak=0;
      for (let f=1; f<=90; f++) {
        const input=holdKey ? boost : {x:1,press:f===1 ? ["boost"] : []};
        w.tick([f<=12 ? input : {}]);
        if (f===12) powered=a.pos.x;
        if (f===24) stopped=a.pos.x;
        peak=Math.max(peak,a.pos.y);
      }
      near(a.pos.x, holdKey ? heldStop : tapStop, .05, id+" stop");
      assert.ok(a.pos.x-powered <= 2.10, id+" distance after release");
      near(a.pos.x, stopped, .001, id+" post-coast drift");
      near(peak, .42, .015, id+" ground clearance");
    }
    const w=duel(id), [a]=w.f;
    for (let f=1; f<=36; f++) {
      w.tick([boost]);
      if (f===24) near(a.pos.x, f24, .05, id+" F24");
    }
    assert.equal(a.mobility, "bd");
    near(a.pos.x, f36, .05, id+" F36");
    near(a.vel.x, cruise, .05, id+" cruise speed");
    assert.equal(a.boost, fuel);
  }
});

test("inertia jump inherits BD at release and late in the brake, with its ballistic rise and travel", () => {
  // Rows record neutral-stick takeoff speed, relative apex and distance to touchdown.
  for (const [id, apex, directSpeed, directRange, lateSpeed, lateRange] of [
    ["melody",3.15,17.41,12.74,13.78,10.03],
    ["rin",3.00,18.19,13.16,14.40,10.41],
    ["chloe",3.00,16.64,12.03,13.17,9.53],
  ]) for (const [at,speed,range] of [[13,directSpeed,directRange],[21,lateSpeed,lateRange]]) {
    const w=duel(id), [a]=w.f;
    for (let f=1; f<at; f++) w.tick([f<=12 ? boost : {}]);
    const origin=a.pos.clone(), fuel=a.boost;
    w.tick([{press:["jump"]}]);
    assert.equal(a.mobility, "inertiaJump");
    near(a.vel.x, speed, .05, id+" launch");
    let peak=a.pos.y;
    for (let i=0; i<100 && !a.ground; i++) {
      w.tick();
      peak=Math.max(peak,a.pos.y);
    }
    assert.ok(a.ground);
    assert.equal(a.boost, fuel-12);
    near(peak-origin.y, apex, .01, id+" rise");
    near(a.pos.x-origin.x, range, .06, id+" arc");
  }
});

test("coast cancels retain the wall tangent and cannot recover a blocked velocity", () => {
  const w=duel("melody"), [a]=w.f;
  w.terrain.slide=(_old, pos) => { pos.x=Math.min(2.5,pos.x); };
  const diagonal={x:Math.SQRT1_2,z:Math.SQRT1_2,held:{boost:true}};
  for (let f=1; f<=20; f++) w.tick([f<=12 ? diagonal : {}]);
  near(a.pos.x, 2.5, .001, "wall");
  near(a.vel.x, 0, .001, "blocked component");
  w.terrain.slide=undefined;
  w.tick([{press:["jump"]}]);
  assert.equal(a.mobility, "inertiaJump");
  near(a.vel.x, 0, .001, "wall normal on jump");
  assert.ok(a.vel.z>8, "wall tangent on jump");
});

for (const openingDash of [false,true]) {
  const opener=openingDash ? "BD into BR" : "ground BR";
  test(opener+" at 15 m fires three primaries through two paid cancels", () => {
    const axis={x:Math.sqrt(1-.45**2), z:.45};
    for (const id of ids) {
      const w=duel(id,15), [a]=w.f;
      const releases=[], dashes=[], speeds=[];
      for (let f=1; f<=100 && releases.length<3; f++) {
        const cancel=(openingDash && f===1) || (releases.length>0 && f===releases.at(-1)+1);
        const cmd=cancel ? {press:["boost"]} : {releaseShot:!openingDash || f>=7};
        w.tick([{...axis,...cmd}]);
        for (const e of w.events) {
          if (e.a===a && e.type==="dash") dashes.push(f);
          if (e.a===a && e.type==="moveRelease" && e.move.move_id==="main_shot") {
            releases.push(f);
            speeds.push(Math.hypot(a.vel.x,a.vel.z));
          }
        }
      }
      const expected = openingDash ? {
        melody:[[1,18,40],[14,36,58]], rin:[[1,19,42],[15,38,61]], chloe:[[1,20,44],[16,40,64]],
      } : {
        melody:[[12,34],[8,30,52]], rin:[[13,36],[9,32,55]], chloe:[[14,38],[10,34,58]],
      };
      assert.deepEqual([dashes,releases],expected[id],id);
      if (openingDash) {
        assert.ok(speeds[0]>10 && speeds[1]>10, id+" moving opener");
      } else {
        assert.ok(speeds[1]>10 && speeds[2]>10, id+" moving cancels");
      }
    }
  });
}

function meleeTrial(id, seat, side, dodge, at) {
  const w=duel(id,5,seat), a=w.f[seat], b=w.f[1-seat];
  let stepped=false;
  for (let f=1; f<=100; f++) {
    const attack=f===1 ? {x:side,press:["melee"]} : {};
    const defense=f===at ? {x:dodge,press:["step"]} : {};
    w.tick(seat ? [defense,attack] : [attack,defense]);
    if (f===1) {
      const bearing=seat ? -side : side;
      const branch=["right","neutral","left"][bearing+1];
      assert.equal(a.move, a.meleeFor(branch));
    }
    if (w.events.some(e => e.a===b && e.type==="step")) stepped=true;
  }
  assert.equal(stepped, !!at);
  return b.def.hp_max-b.hp;
}

for (const [id, neutralEnd, sideEnd] of [["melody",12,14], ["dual_k",7,10], ["rin",12,11]]) {
  test(id+": single lateral Step clears 5 m melee from both seats and both flanks", () => {
    for (const seat of [0,1]) for (const side of [-1,0,1]) {
      assert.ok(meleeTrial(id,seat,side,0,0)>0, "the stationary target must take damage");
      for (const dodge of [-1,1]) for (let f=2; f<=(side ? sideEnd : neutralEnd); f++) {
        assert.equal(meleeTrial(id,seat,side,dodge,f), 0, `seat ${seat} strike ${side} dodge ${dodge} F${f}`);
      }
    }
  });
}
