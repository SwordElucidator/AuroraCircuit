import test from "node:test";
import assert from "node:assert/strict";
import {measureChains} from "../scripts/measure-flight-chains.mjs";
import {flightBatches,flightStates,placeFlight} from "../scripts/flight-chain-cases.mjs";
import {ArenaTerrain} from "../web/arena-terrain.js";
import {arenas} from "../web/arena-layouts.js";
import {Controls,defaults} from "../web/input.js";
import {PerspectiveCamera} from "three";
import {projectileDuel} from "../scripts/measure-projectiles.mjs";
import {boostDashCost} from "../web/locomotion.js";

for (const [index,ids] of flightBatches.entries()) {
  test("Tidal Lock movement, guidance and gas thresholds, batch " + (index+1), () => {
    for (const row of measureChains(ids)) {
      const tag=[row.id,row.form,row.awake].join("/"), c=row.chain;
      assert.deepEqual([c.bd,c.melee,c.step,c.reBD,c.jump],[1,"melee",12,13,20],tag);
      assert.ok(c.cutLive && c.epochCut===1 && c.hpLost===0,tag);
      assert.ok(c.lands===1 && c.roof===2.3 && c.fuel>0,tag);
      assert.equal(c.refill,c.touch+c.lag,tag);
      assert.equal(c.next,c.refill+1,tag);
      assert.deepEqual(row.dodge.volleys,[8,55,102],tag);
      assert.ok(row.dodge.turns.every(f=>f>=30 && f<=43) && !row.dodge.hpLost,tag);
      assert.ok(row.wall.cleared && row.wall.contact>20 && row.wall.slide>8,tag);
      assert.deepEqual([row.wall.penetrations,row.wall.stalls,row.wall.reversals],[0,0,0],tag);
      const e=row.edge, r=row.rise, l=row.release;
      assert.ok(e.lands===1 && e.roof===0 && e.outside>0 && e.refill===e.touch+e.lag && e.step===e.refill+1,tag);
      assert.ok(r.hot>60 && r.peak>r.height60 && r.roof===2.3 && !r.riseReversals && r.refill===r.touch+r.lag,tag);
      assert.ok(l.peak>l.height60 && !l.reaccelerations && l.roof===2.3 && l.refill===l.touch+l.lag,tag);
      for (const t of row.thresholds) {
        if (t.gas>=t.price) {
          assert.equal(t.action,1,tag);
          assert.equal(t.afterPress,t.gas-t.price,tag);
          assert.equal(t.red,t.gas===t.price,tag);
        } else {
          assert.equal(t.action,null,tag);
          assert.equal(t.afterHold,t.afterFirstTap,tag);
          assert.equal(t.hotAfterHold,false,tag);
        }
      }
    }
  });
}

test("airborne tap prepayment belongs only to that double-tap ignition", () => {
  function start() {
    const w=projectileDuel("melody",25),[a]=w.f;
    a.pos.y=6;a.ground=false;a.boost=80;
    w.tick([{held:{jump:true}}]);
    assert.equal(a.boost,78);
    w.tick();
    return w;
  }
  // A separate BD key, a retreating BD and a later tap pay their own prices.
  for (const [key,wait,direction,prepaid] of [["boost",0,{x:1},0],["jump",0,{z:-1},2],["jump",22,{x:1},0]]) {
    const w=start(),[a]=w.f;
    for(let i=0;i<wait;i++)w.tick();
    const price=boostDashCost(a,direction),initial=a.boost;
    w.tick([{...direction,press:[key]}]);
    if (wait) {
      assert.equal(a.mobility,"free");
      w.tick();w.tick([{...direction,press:["jump"]}]);
    }
    assert.equal(a.mobility,"bd");
    assert.equal(a.boost,initial-price+prepaid);
  }
});

test("default keyboard retaps link melee, Step, BD and a buffered landing action across the roster", () => {
  // The two-key diagonal is stronger than the analog correction. Fast forms
  // can clear the opposite lip and must still serve their full lower landing.
  const camera = new PerspectiveCamera();
  const keys = {
    1:["+KeyD","+Comma"], 2:["-Comma"], 8:["-KeyD","+KeyI"], 9:["-KeyI"],
    10:["+KeyA"], 11:["-KeyA"], 12:["+KeyA"], 13:["+Comma"], 14:["-Comma"],
    20:["-KeyA","+Space"], 21:["-Space","+KeyD","+KeyS"], 53:["-KeyD","-KeyS"],
  };
  const surfaces = new Set();
  for (const state of flightStates(flightBatches.flat())) {
    const w=projectileDuel(state.id,25,new ArenaTerrain().setStage(arenas.tidal_lock,"tidal_lock"));
    placeFlight(w,state,"chain");
    const [a]=w.f, input=new Controls({binds:defaults}), sequence=[];
    let bolt,landing,lag,refill;
    for (let f=1;f<=145;f++) {
      for (const change of keys[f] ?? []) {
        const key=change.slice(1);
        if(change[0]==="+") input.down(key);
        else input.up(key);
      }
      if (a.land===4 || a.land===2) input.down("KeyD");
      if (a.land===3) input.up("KeyD");
      w.tick([input.get(0,true,camera), f===1 ? {releaseShot:true} : {}]);
      input.endFrame();
      if (f===11) {
        assert.equal(a.move?.move_id,"melee");
        bolt=w.weapons.find(p=>p.type==="bolt" && p.locked);
        assert.ok(bolt);
      }
      if (f===12) assert.equal(bolt.locked,false);
      for (const e of w.events.filter(e=>e.a===a)) {
        if (["dash","step","inertiaJump"].includes(e.type)) sequence.push([f,e.type]);
        if (e.type==="land") {
          assert.equal(landing,undefined);
          assert.ok(!a.hot && a.boost>0);
          landing=f;lag=a.land;surfaces.add(a.pos.y);
        }
        if (e.type==="boostRecover") refill=f;
      }
    }
    assert.equal(refill,landing+lag);
    assert.deepEqual(sequence,[[1,"dash"],[12,"step"],[13,"dash"],[20,"inertiaJump"],[refill+1,"step"]]);
  }
  assert.deepEqual(surfaces,new Set([0,2.3]));
});
