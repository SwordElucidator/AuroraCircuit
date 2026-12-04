import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Match, prepare, v, lockRange, CHARGE_TICKS, WAKE_GUARD_FRAMES } from "../web/combat.js";
import { dispatch, advanceWeapons } from "../web/weapons.js";
import { Cpu } from "../web/ai.js";
import { ArenaTerrain } from "../web/arena-terrain.js";
const data = prepare(
  JSON.parse(
    readFileSync(new URL("../assets/game-data.json", import.meta.url)),
  ),
);
const match = (id = "caster_a", enemy = "dual_k") =>
  new Match(data, [id, enemy], {
    radius: 42,
    P1Spawn: [0, 0, 0],
    EnemySpawn: [12, 0, 0],
  });
const run = (w, n, cmd = {}) => {
  for (let i = 0; i < n; i++) w.tick([cmd, {}]);
};
test("complete roster, 128 separate resources, 6 imported clip sets and 8 stages", () => {
  assert.equal(Object.keys(data.roster).length, 15);
  assert.equal(Object.keys(data.stages).length, 8);
  assert.equal(
    Object.values(data.roster).reduce(
      (n, d) => n + Object.keys(d.moves).length + Object.keys(d.mecha).length,
      0,
    ),
    128,
  );
  for (const name of [
    "caster_a",
    "dual_k",
    "polearm_z",
    "knight_x",
    "pyro_f",
    "mecha_s_human",
  ]) {
    const buf = readFileSync(
        new URL("../assets/fighters/" + name + ".glb", import.meta.url),
      ),
      g = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)));
    assert.equal(g.animations.length, 12);
    assert.ok(g.skins.length);
  }
});
test("mean full HP per fighter follows the 520:600:680 COST baselines", () => {
  const roster = Object.values(data.roster);
  for (const [cost, meanHp] of [[2000, 1560], [2500, 1800], [3000, 2040]]) {
    const tier = roster.filter(def => def.cost === cost);
    assert.ok(tier.length > 0);
    assert.equal(tier.reduce((sum, def) => sum + def.hp_max, 0), tier.length * meanHp, String(cost));
  }
});
for (const [cid, respawns] of [
  ["caster_a", [1680,1680]],
  ["polearm_z", [1880,752]],
  ["mecha_s", [1930]],
  ["yura", [1720,688]],
])
  test(
    cid + " cost exhaustion, 180-frame respawn, 120-frame protection",
    () => {
      const w = match(cid),
        a = w.f[0];
      for (const [index, hp] of [...respawns,0].entries()) {
        a.takeDamage(w.f[1],a.hp);
        run(w, 1);
        const reserve = Math.max(0,6000 - (index+1) * a.def.cost);
        assert.equal(a.cost, reserve);
        assert.equal(a.stats.deaths,index+1);
        if (hp) {
          assert.equal(w.result, null);
          assert.equal(a.dead, 180);
          run(w, 179);
          assert.equal(a.hp,0);
          run(w, 1);
          assert.equal(a.hp, hp);
          assert.equal(a.cost, reserve);
          assert.equal(a.spawnGuard, 120);
          assert.equal(w.hit(w.f[1], a, w.f[1].kit.melee), false);
          run(w, 120);
        }
      }
      assert.equal(w.result, 1);
      const [loser] = w.scorecard();
      assert.equal(loser.cost,0);
      assert.equal(loser.deaths,respawns.length+1);
    },
  );
test("timeout compares cost then HP then draw; mirror matches track player slots", () => {
  for (const [c, h, result] of [
    [4000, data.roster.caster_a.hp_max, 1],
    [6000, 1000, 1],
    [6000, data.roster.caster_a.hp_max, -1],
  ]) {
    const w = match("caster_a", "caster_a");
    w.f[0].cost = c;
    w.f[0].hp = h;
    w.frame = 240 * 60 - 1;
    run(w, 1);
    assert.equal(w.result, result);
  }
});
test("damage correction, knockdown, getup and seventy-two protected wake frames", () => {
  const w = match(),
    [a, b] = w.f;
  const m = {
    ...a.kit.melee,
    damage: 100,
    down_value: 35,
    damage_correction_per_hit_pct: 10,
  };
  assert.ok(w.hit(a, b, m));
  assert.equal(b.def.hp_max - b.hp, 100);
  w.hit(a, b, m);
  assert.equal(b.def.hp_max - b.hp, 190);
  w.hit(a, b, m);
  assert.equal(b.down, 102);
  assert.equal(b.combo, 0);
  assert.equal(w.events.at(-1).comboHits,3);
  assert.equal(w.hit(a, b, m), false);
  run(w, b.stop + 102);
  assert.equal(b.wake, WAKE_GUARD_FRAMES);
  assert.equal(w.hit(a, b, m), false);
  run(w, WAKE_GUARD_FRAMES-1);
  assert.equal(b.wake, 1);
  assert.equal(w.hit(a, b, m), false);
  run(w, 1);
  assert.equal(b.wake, 0);
  assert.equal(b.begin("main_shot"), true);
});
test("assault, blast and extend awakening durations and damage", () => {
  for (const [id, mul, dur] of [
    ["mecha_s", 1.3, 600],
    ["dual_k", 1, 600],
    ["knight_x", 1.1, 900],
  ]) {
    const w = match(id),
      [a, b] = w.f;
    a.aw = 100;
    w.tick([{ press: ["awaken"] }, {}]);
    assert.equal(a.awake, dur);
    assert.equal(a.aw, 0);
    w.hit(a, b, { ...a.kit.melee, damage: 100 });
    assert.equal(b.hp, b.def.hp_max - Math.floor(100 * mul));
  }
});
test("Lily early revert, sixteen-second expiry and full re-entry cooldown", () => {
  const w = match("mecha_s"),
    [a] = w.f;
  dispatch(w, a, w.f[1], a.kit.sub_shot);
  assert.equal(a.form, 960);
  assert.ok(a.kit.special_shot.is_beam);
  dispatch(w, a, w.f[1], a.kit.sub_shot);
  assert.equal(a.form, 0);
  assert.ok(a.available("special_melee"));
  assert.equal(a.available("sub_shot"), false);
  run(w, 720);
  assert.ok(a.available("sub_shot"));
  a.transform(true);
  run(w, 959);
  assert.equal(a.form, 1);
  run(w, 1);
  assert.equal(a.form, 0);
  assert.equal(a.formCD, 720);
});
function lilyDuel(range, mecha = false, cover = []) {
  const stage = {radius:100, P1Spawn:[0,0,0], EnemySpawn:[range,0,0], cover, crossings:[]};
  const w = new Match(data, ["mecha_s","dual_k"], stage, new ArenaTerrain().setStage(stage));
  if (mecha) w.f[0].transform(true);
  return w;
}
test("Lily's single straight sniper round reaches 60 metres and pays only when fired", () => {
  for (const scenario of ["clear","interrupted","cover","sidestep"]) {
    const w = lilyDuel(60,false,scenario==="cover" ? [[24,0,2,10,6]] : []), [a,b] = w.f;
    w.tick([{press:["special_melee"]},{}]);
    assert.equal(a.move.variant,"roseSnipe");
    assert.equal(a.ammo.special_melee.n,2);
    if (scenario==="interrupted") w.hit(b,a,b.kit.main_shot,"shot");
    let shots = 0;
    for (let i=0; i<85; i++) {
      const dodge = scenario==="sidestep" && i>=10;
      w.tick([{}, dodge ? {z:1,press:i===10 ? ["step"] : []} : {}]);
      if (w.events.some(e=>e.type==="fire" && e.move.variant==="roseSnipe")) {
        shots++;
        if (scenario==="clear") assert.equal(b.hp,b.def.hp_max-120,"hit on release");
      }
    }
    assert.equal(shots,scenario==="interrupted" ? 0 : 1,scenario);
    assert.equal(a.ammo.special_melee.n,scenario==="interrupted" ? 2 : 1,scenario);
    assert.equal(b.def.hp_max-b.hp,scenario==="clear" ? 120 : 0,scenario);
    assert.equal(b.down>0,scenario==="clear",scenario);
  }
});
test("Lily's rifle leaves a continuous tracer on a near hit and terminates its trail at solid cover", () => {
  for (const cover of [[],[[8,0,2,8,6]]]) {
    const w=lilyDuel(cover.length ? 30 : 3,false,cover), [a,b]=w.f;
    w.tick([{press:["special_melee"]},{}]);
    const origin=a.pos.clone(), segments=[];
    let muzzle;
    for (let i=0;i<48;i++) {
      w.tick();
      for (const e of w.events) {
        if (e.type==="fire") muzzle=e.pos;
        if (e.type==="tracer") segments.push(e);
      }
    }
    assert.ok(muzzle && segments.length);
    assert.ok(segments[0].pos.equals(muzzle));
    for (let i=1;i<segments.length;i++) assert.ok(segments[i].pos.equals(segments[i-1].end));
    if (cover.length) {
      assert.ok(Math.abs(segments.at(-1).end.x-7)<.001);
      assert.equal(b.hp,b.def.hp_max);
    } else assert.equal(b.def.hp_max-b.hp,120);
    assert.ok(origin.equals(a.pos));
    assert.equal(a.form,0);
  }
});
test("Lily's instantaneous rifle spends its range across a mirror and cannot hit beyond 78 metres",()=>{
  for (const mirror of [false,true]) {
    const range=mirror?20:84;
    const w=new Match(data,["mecha_s","eleanor"],{radius:100,P1Spawn:[0,0,0],EnemySpawn:[range,0,0]});
    const [a,b]=w.f;
    if (mirror) b.begin("sub_shot");
    a.begin("special_melee");
    run(w,a.move.startup_ticks);
    const rays=w.events.filter(e=>e.type==="tracer");
    assert.equal(rays.length,mirror?2:1);
    assert.equal(b.hp,b.def.hp_max);
    if (mirror) {
      assert.equal(rays[1].a,b);
      assert.equal(a.hp,a.def.hp_max-120);
    } else assert.ok(Math.abs(rays[0].end.distanceTo(rays[0].pos)-78)<1e-6);
  }
});
test("Lily's meteor kick commits to 72 metres on a miss and launches a confirmed target along the lane", () => {
  for (const scenario of ["hit","farHit","range","cover","lowCover","dodge","wallBehind"]) {
    const range = scenario==="range" ? 88 : scenario==="farHit" ? 65 : 25;
    const cover = scenario==="cover" || scenario==="lowCover" ? [[10,0,2,8,scenario==="cover"?6:2]]
      : scenario==="wallBehind" ? [[30,0,2,8,6]] : [];
    const w = lilyDuel(range,true,cover);
    const [a,b] = w.f;
    w.tick([{press:["special_melee"]},{}]);
    assert.equal(a.move.variant,"meteorKick");
    const kick = a.move;
    let height=0, apexX=0, hitAt=null, totalHits=0;
    for (let i=0; i<170; i++) {
      const evade = scenario==="dodge" && a.move===kick && a.frame>=kick.startup_ticks;
      w.tick([{},evade ? {z:1,press:a.frame===kick.startup_ticks ? ["step"] : []} : {}]);
      if(a.pos.y>height) {height=a.pos.y;apexX=a.pos.x;}
      if (w.events.some(e=>e.type==="hit" && e.move===kick)) {
        totalHits++;
        hitAt=a.pos.x;
        assert.ok(b.down);
        assert.equal(a.stop,15);
        assert.ok(b.stop>=14 && b.vel.x>35);
      }
    }
    const arcSpan=Math.min(range-1,72), peak=Math.min(9,.225*arcSpan);
    assert.ok(Math.abs(height-peak)<.04,scenario);
    if(scenario!=="cover") assert.ok(Math.abs(apexX-arcSpan/2)<.65,scenario);
    assert.equal(a.ammo.special_melee.n,0);
    assert.equal(totalHits,["hit","farHit","lowCover","wallBehind"].includes(scenario) ? 1 : 0,scenario);
    if (hitAt!==null) {
      assert.ok(hitAt>range-3 && hitAt<range);
      assert.ok(a.pos.x-hitAt>2.5 && a.pos.x-hitAt<3.1);
      assert.equal(b.def.hp_max-b.hp,155);
      if (scenario==="wallBehind") assert.ok(b.pos.x>range && b.pos.x<29 && a.pos.x<29);
      else assert.ok(b.pos.x-range>12 && b.pos.x-range<13);
    }
    if (scenario==="range" || scenario==="dodge") assert.ok(Math.abs(a.pos.x-72)<.001);
    if (scenario==="cover") assert.ok(a.pos.x<9);
    if (scenario==="dodge") assert.ok(Math.abs(a.pos.z)<.01);
  }
});
test("Lily's kick has interruptible startup, timed armour and vulnerable recovery", () => {
  for (const [frame,forceDown] of [[5,false],[13,false],[22,false],[22,true],[55,false],[56,false]]) {
    const w = lilyDuel(88,true), [a,b] = w.f;
    w.tick([{press:["special_melee"]},{}]);
    const kick = a.move;
    while (a.frame<frame) w.tick();
    const shot = {...b.kit.main_shot,damage:25,down_value:forceDown ? 100 : 8};
    assert.ok(w.hit(b,a,shot,"shot"));
    assert.equal(a.def.hp_max-a.hp,25);
    const armoured = frame>=kick.super_armor_start_tick && frame<=kick.super_armor_end_tick && !forceDown;
    assert.equal(a.move===kick,armoured);
    assert.equal(a.ammo.special_melee.n,frame<kick.startup_ticks ? 1 : 0);
    assert.equal(Boolean(a.down),forceDown);
    if (armoured) assert.equal(a.stun,0);
  }
});
test("neutral sub toggles either form even with the special melee magazine empty", () => {
  const w=lilyDuel(24), [a]=w.f;
  for (const equipped of [true,false]) {
    Object.assign(a.ammo.special_melee,{n:0,cd:44,reload:60});
    w.tick([{press:["sub_shot"]},{}]);
    assert.equal(a.move.variant,"roseForm");
    run(w,40);
    assert.equal(Boolean(a.form),equipped);
  }
  assert.ok(a.formCD>0);
  w.tick([{press:["sub_shot"]},{}]);
  assert.equal(a.move,null);
  w.tick([{press:["special_melee"]},{}]);
  assert.equal(a.move.variant,"roseSnipe");
});
test("shield counter only catches melee inside its frame window", () => {
  const w = match("dual_k", "polearm_z"),
    [a, b] = w.f;
  b.begin("sub_shot");
  b.frame = 14;
  assert.equal(w.hit(a, b, a.kit.melee), false);
  assert.equal(a.stun, 74);
  assert.equal(a.hp, a.def.hp_max - b.move.counter_riposte_damage);
  const counter = w.events.at(-1);
  assert.equal(counter.victim, a);
  assert.equal(counter.kind, "heavy");
  assert.ok(counter.direction.equals(a.pos.clone().sub(b.pos).normalize()));
  assert.equal(w.hit(a, b, a.kit.main_shot), true);
});
test("every kit pays on first activation, including a miss, and never per pellet or active frame", () => {
  for (const id of Object.keys(data.roster)) {
    for (const alternate of (id === "mecha_s" ? [false,true] : [false])) {
      const kit = alternate ? {...data.roster[id].moves,...data.roster[id].mecha} : data.roster[id].moves;
      for (const [key,m] of Object.entries(kit)) {
        const w = match(id), [a,b] = w.f;
        if (alternate) a.transform(true);
        b.pos.x = 38;
        assert.ok(a.begin(key),id+"/"+key);
        const resource = a.ammo[key];
        const commit = m.blinkTravelTicks ? m.startup_ticks-m.blinkTravelTicks+1 : m.startup_ticks;
        for (let t=1;t<commit;t++) {
          w.tick();
          assert.equal(resource.n,m.ammo_max);
          assert.equal(resource.cd,0);
        }
        w.tick();
        assert.equal(a.moveSpent,true);
        assert.equal(resource.n,m.ammo_max && !m.triggers_mecha_form_toggle ? m.ammo_max-1 : m.ammo_max);
        assert.equal(resource.cd,m.cooldown_ticks);
        const remaining = resource.n;
        run(w,m.startup_ticks-commit);
        assert.equal(resource.cd,m.cooldown_ticks);
        run(w,Math.min(14,m.active_ticks));
        assert.equal(resource.n,remaining);
      }
    }
  }
});
test("deployed traps, funnels and the staff field start reloading after the last unit leaves", () => {
  for (const [id,slot,type,branch] of [
    ["knight_x","sub_shot","trap"], ["caster_a","sub_shot","funnel"],
    ["caster_a","sub_shot","funnel","frostOrbit"], ["suzune","special_shot","cafeStage"],
  ]) {
    const w=match(id,id), [a,b]=w.f;
    b.pos.x=38;
    const move=branch ? a.kit[slot].extraBranches.find(m=>m.variant===branch) : a.kit[slot];
    const deployed=()=>w.weapons.some(s=>s.a===a && s.type===type);
    assert.ok(a.begin(slot,move));
    run(w,move.startup_ticks);
    assert.ok(deployed());
    const stock=a.ammo[slot];
    let ticks=0;
    while (deployed() && ticks++<900) {
      w.tick();
      assert.equal(stock.reload,0);
      if (type==="trap" && ticks===90) {
        assert.ok(a.available(slot)); // The remaining round has its own firing interval.
        b.pos.copy(w.weapons.find(s=>s.a===a && s.type===type).pos);
      }
    }
    assert.ok(!deployed());
    run(w,move.ammo_recover_ticks-1);
    assert.equal(stock.n,move.ammo_max-1);
    w.tick();
    assert.equal(stock.n,move.ammo_max);
  }
});

test("a forward rush reloads while another pilot's trap remains on the field", () => {
  const w=match("knight_x","knight_x"), [a,b]=w.f;
  b.pos.x=38;
  assert.ok(b.begin("sub_shot"));
  assert.ok(a.begin("sub_shot",a.kit.sub_shot.branch));
  run(w,320);
  assert.ok(w.weapons.some(s=>s.type==="trap" && s.a===b));
  assert.equal(a.ammo.sub_shot.n,2);
  assert.equal(b.ammo.sub_shot.n,1);
});

test("last startup frame interruption keeps ammo, partial reload and cooldown in both player slots", () => {
  for (const slot of [0,1]) for (const committed of [false,true]) {
    const w=match("caster_a","caster_a"), a=w.f[slot], b=w.enemy(a);
    a.ammo.main_shot.n--;
    a.ammo.main_shot.reload=45;
    a.begin("main_shot");
    run(w,a.move.startup_ticks-(committed?0:1));
    const r=a.ammo.main_shot;
    assert.ok(w.hit(b,a,b.kit.main_shot));
    assert.equal(a.move,null);
    assert.equal(r.n,a.kit.main_shot.ammo_max-(committed?2:1));
    assert.equal(r.cd,committed?a.kit.main_shot.cooldown_ticks:0);
    assert.equal(r.reload,45+a.kit.main_shot.startup_ticks-(committed?0:1));
    assert.equal(w.weapons.filter(s=>s.type==="bolt" && s.a===a).length,committed?1:0);
  }
});
test("an early successful counter pays once across riposte and normal active entry", () => {
  const early=match("polearm_z"),[guard,foe]=early.f;
  guard.begin("sub_shot");
  run(early,5);
  assert.ok(early.hit(foe,guard,foe.kit.melee,"contact"));
  assert.equal(foe.hp,foe.def.hp_max);
  const w=match("polearm_z"),[a,b]=w.f;
  a.begin("sub_shot");
  run(w,6);
  w.hit(b,a,b.kit.melee,"contact");
  assert.equal(a.ammo.sub_shot.n,0);
  assert.equal(a.ammo.sub_shot.cd,a.kit.sub_shot.cooldown_ticks);
  run(w,a.kit.sub_shot.startup_ticks);
  assert.equal(a.ammo.sub_shot.n,0);
  assert.equal(a.ammo.sub_shot.cd,a.kit.sub_shot.cooldown_ticks-a.kit.sub_shot.startup_ticks);
});
test("Kaiden's special melee retains its 25 m blink; only a connected opener confirms the sixteen cuts", () => {
  for (const distance of [8,20.5,24,25,34,48]) {
    const w = match("dual_k"), [a,b] = w.f;
    w.stage.radius = 75;
    b.pos.x = distance;
    const origin = a.pos.clone(), hp = b.hp;
    w.tick([{press:["special_melee"]},{}]);
    run(w,a.move.startup_ticks-2);
    assert.ok(a.pos.distanceTo(origin)>2);
    const penultimate=a.pos.clone();
    w.tick();
    assert.ok(a.pos.distanceTo(penultimate)<1.5);
    const warp = w.events.find(e => e.type === "warp");
    assert.ok(warp?.pos.equals(origin) && warp.end.equals(a.pos));
    if (distance<=25) {
      assert.ok(Math.abs(a.pos.distanceTo(b.pos)-2.5)<.001);
      assert.ok(Math.abs(a.pos.z)>1);
    } else assert.ok(Math.abs(a.pos.x-25)<.001 && Math.abs(a.pos.z-origin.z)<.001);
    run(w,164);
    assert.equal(a.hitCount,distance<=25 ? 16 : 0);
    if(distance<=25) assert.ok(hp-b.hp>=300 && hp-b.hp<=320);
    else assert.equal(hp-b.hp,0);
  }
});
test("Volta commits on the input tick and either sidestep evades the original flank", () => {
  for (const gap of [2.5,12,25]) for (const side of [-1,0,1]) {
    const w=match("dual_k"),[a,b]=w.f;
    b.pos.x=gap;
    const origin=a.pos.clone(), mark=b.pos.clone(), m=a.kit.special_melee;
    w.tick([{press:["special_melee"]},{}]);
    assert.ok(a.pos.distanceTo(origin)>.05 && a.moveSpent);
    assert.equal(a.ammo.special_melee.cd,m.cooldown_ticks);
    const end=a.blinkPath.end.clone();
    for (let tick=2;tick<=17;tick++) {
      assert.equal(a.hitCount,0);
      w.tick([{},side && tick===2 ? {z:side,press:["step"]} : {}]);
    }
    assert.ok(a.pos.distanceTo(end)<.001);
    assert.ok(a.face.dot(mark.sub(end).normalize())>.999);
    assert.equal(a.hitCount,side ? 0 : 1);
    if (side) {run(w,m.active_ticks);assert.equal(b.hp,b.def.hp_max);}
  }
});
test("a shot interrupts Volta's committed dash before the opening cut", () => {
  const w=match("dual_k"),[a,b]=w.f;
  b.pos.x=16;
  w.tick([{press:["special_melee"]},{}]);
  assert.ok(w.hit(b,a,b.kit.main_shot,"shot"));
  assert.ok(a.stun && !a.move && a.ammo.special_melee.cd);
  run(w,60);
  assert.equal(a.hitCount,0);
  assert.equal(b.hp,b.def.hp_max);
});
test("Volta's green-lock dash launches along the input bearing even when facing away", () => {
  const w=match("dual_k"),[a,b]=w.f;
  b.pos.x=38;
  a.face.set(-1,0,0);
  w.tick([{press:["special_melee"]},{}]);
  assert.ok(!a.castRed && a.pos.x>1 && Math.abs(a.pos.z)<.001);
  run(w,16);
  assert.ok(w.events.some(e=>e.type==="warp"));
  assert.ok(Math.abs(a.pos.x-25)<.001 && a.face.x>.999);
});
test("Kaiden carries a stunned airborne opponent through all sixteen contacts in either player slot",()=>{
  for(const slot of [0,1]) {
    const w=new Match(data,["dual_k","dual_k"],{radius:60,P1Spawn:[0,11,0],EnemySpawn:[18,11,0]});
    const a=w.f[slot], b=w.enemy(a), origin=b.pos.clone();
    a.begin("special_melee");
    const hits=[];
    for(let t=0;t<200 && hits.length<16;t++) {
      const input=[{},{}];
      if(hits.length) input[b.slot]={press:["step","melee"],z:1};
      w.tick(input);
      for(const e of w.events) if(e.type==="hit") {
        assert.equal(e.attacker,a);
        hits.push(t);
      }
      if(hits.length && hits.length<16) {
        assert.ok(b.stun>0 && !b.move && !b.down);
        assert.equal(b.mobility,"free");
      }
    }
    assert.equal(hits.length,16);
    assert.ok(hits[15]-hits[0]>=120);
    assert.ok(b.pos.y>3 && b.down>0 && Math.hypot(b.pos.x-origin.x,b.pos.z-origin.z)>5);
  }
});
test("a Step, BD, or interruption of Kaiden releases the opponent after the current hitstun",()=>{
  for(const cancel of ["step","boost","interrupted"]) {
    const w=match("dual_k"),[a,b]=w.f;
    a.begin("special_melee");
    for(let t=0;t<100 && (a.hitCount<6 || a.stop);t++) w.tick();
    const hits=a.hitCount, hp=b.hp, where=b.pos.clone();
    assert.equal(hits,6);
    if(cancel==="interrupted") w.hit(b,a,b.kit.main_shot,"shot");
    else w.tick([{press:[cancel],z:1},{}]);
    assert.equal(a.move,null);
    run(w,24);
    assert.equal(b.stun,0); assert.equal(b.hp,hp);
    assert.ok(b.pos.equals(where)); assert.equal(a.hitCount,hits);
    assert.ok(b.begin("melee"));
  }
});
test("the advancing cuts respect the arena edge, cover, counter and knockdown protection",()=>{
  const w=match("dual_k"), [a,b]=w.f;
  w.stage.radius=13;
  a.begin("special_melee");
  for(let t=0;t<175;t++){
    w.tick(); assert.ok(Math.max(Math.abs(b.pos.x),Math.abs(b.pos.z))<=13.00001);
  }
  assert.equal(a.hitCount,16);
  const wall=match("dual_k"),[kaiden,enemy]=wall.f;
  wall.terrain.slide=(_old,p)=>{p.x=Math.min(p.x,13);};
  kaiden.begin("special_melee"); run(wall,kaiden.move.startup_ticks+29);
  assert.ok(enemy.pos.x<=13 && kaiden.hitCount>1);
  wall.terrain.clip=()=>0;
  const hp=enemy.hp,pos=enemy.pos.clone();
  run(wall,120); assert.equal(enemy.hp,hp); assert.ok(pos.equals(enemy.pos));
  const guard=match("dual_k","polearm_z"),[attacker,defender]=guard.f;
  attacker.begin("special_melee"); run(guard,attacker.move.startup_ticks-16);
  defender.begin("sub_shot"); run(guard,20);
  assert.ok(attacker.stun && !attacker.move); assert.equal(attacker.hitCount,0);
  const threshold=match("dual_k"),[striker,target]=threshold.f;
  target.dv=96; target.combo=2; striker.begin("special_melee"); run(threshold,50);
  assert.equal(striker.hitCount,1); assert.ok(target.down);
});
test("a fresh guard press can snipe before or after the guard commits, using one magazine and cooldown", () => {
  for (const secondPress of [2,18,37]) {
    const w=match("polearm_z"), [a,b]=w.f;
    b.pos.x=30;
    w.tick([{held:{sub_shot:true}},{}]);
    run(w,secondPress-1);
    const r=a.ammo.sub_shot;
    w.tick([{held:{sub_shot:true}},{}]);
    while(a.move===a.kit.sub_shot && a.frame<16)w.tick();
    const cd=r.cd, shot=a.move;
    assert.equal(shot.variant,"guardSnipe");
    assert.equal(a.canFollowUp("sub_shot"),false);
    run(w,shot.startup_ticks-2);
    assert.equal(w.weapons.length,0);
    w.tick();
    assert.equal(w.weapons.length,1);
    assert.equal(r.n,0);
    assert.equal(r.cd,cd-shot.startup_ticks+1);
    const bolt=w.weapons[0], dir=bolt.dir.clone();
    assert.equal(bolt.speed,100);
    run(w,4);
    assert.ok(dir.distanceTo(bolt.dir)<1e-8);
    run(w,50,{held:{sub_shot:true}});
    assert.equal(b.hp,b.def.hp_max-110);
    assert.equal(a.hitCount,1);
    assert.ok(b.down);
  }
});
test("holding guard, pressing after recovery begins or pressing after a riposte cannot fire the snipe", () => {
  for (const action of ["hold","late","counter"]) {
    const w=match("polearm_z"), [a,b]=w.f;
    w.tick([{held:{sub_shot:true}},{}]);
    if (action==="counter") {
      run(w,a.move.counter_window_start-a.frame);
      w.hit(b,a,b.kit.melee,"contact");
    }
    run(w,action==="late"?38:12, action==="hold"?{held:{sub_shot:true}}:{});
    if(action!=="hold") w.tick([{press:["sub_shot"]},{}]);
    run(w,65,action==="hold"?{held:{sub_shot:true}}:{});
    assert.equal(b.hp,b.def.hp_max-(action==="counter"?a.kit.sub_shot.counter_riposte_damage:0));
    assert.equal(a.ammo.sub_shot.n,0);
  }
});
test("committing to the snipe drops the guard; interruption, sidestep and cover resolve normally", () => {
  for(const mode of ["interrupted","step","wall"]){
    const w=match("polearm_z"),[a,b]=w.f;
    b.pos.x=30;
    w.tick([{press:["sub_shot"]},{}]);
    w.tick([{press:["sub_shot"]},{}]);
    while(a.move===a.kit.sub_shot && a.frame<16)w.tick();
    if(mode==="interrupted"){
      assert.ok(w.hit(b,a,b.kit.melee,"contact"));
      assert.equal(a.ammo.sub_shot.n,0);
      assert.ok(a.ammo.sub_shot.cd>0);
    } else if(mode==="step") w.tick([{}, {z:1,press:["step"]}]);
    else w.terrain.clip=(p,dir,limit)=>dir.x>0?Math.min(limit,Math.max(0,(10-p.x)/dir.x)):limit;
    run(w,60);
    assert.equal(b.hp,b.def.hp_max);
  }
});
test("automatic form expiry interrupts a manual revert in startup without re-equipping the mecha", () => {
  const w=match("mecha_s"),[a]=w.f;
  a.transform(true);
  a.form=3;
  w.tick([{x:-1,press:["sub_shot"]},{}]);
  assert.ok(a.move.triggers_mecha_form_toggle);
  run(w,25);
  assert.equal(a.form,0);
  assert.equal(a.move,null);
  assert.ok(a.formCD>0);
  assert.equal(a.ammo.sub_shot.n,a.kit.sub_shot.ammo_max);
});
test("KO replenishes every magazine in the defeated fighter's current kit and clears partial reloads", () => {
  for (const id of Object.keys(data.roster)) for (const alt of (id==="mecha_s"?[false,true]:[false])) {
    for (const slot of [0,1]) {
      const w=match(id,id), a=w.f[slot], b=w.enemy(a);
      if(alt) a.transform(true);
      for(const r of Object.values(a.ammo)) Object.assign(r,{n:0,reload:18,cd:25});
      b.ammo.main_shot.n=1;
      a.hp=0;
      w.tick();
      assert.ok(a.dead);
      for (const [k,r] of Object.entries(a.ammo)) {
        assert.equal(r.n,["mepe","phantomLight"].includes(a.kit[k].variant) ? 0 : a.kit[k].ammo_max);
        assert.equal(r.reload,0);
        assert.ok(r.cd>0);
      }
      assert.equal(b.ammo.main_shot.n,1);
      run(w,180);
      assert.ok(!a.dead && a.spawnGuard);
      assert.equal(a.ammo.main_shot.n,a.kit.main_shot.ammo_max);
    }
  }
});
test("armor preserves action, iframes reject all effects, freeze bonus and lifesteal", () => {
  const w = match("pyro_f", "polearm_z"),
    [a, b] = w.f;
  b.begin("special_shot");
  b.frame = 8;
  w.hit(a, b, a.kit.main_shot);
  assert.equal(b.move.move_id, "special_shot");
  assert.equal(w.events.at(-1).kind, "armor");
  assert.equal(b.stun, 0);
  w.hit(a, b, a.kit.charge_shot);
  assert.equal(b.move, null);
  assert.ok(b.frozen);
  const old = b.hp;
  a.hp = 500;
  const m = {
    ...a.kit.special_shot,
    damage: 100,
    damage_mult_vs_frozen: 1.5,
    lifesteal_pct: 0.25,
    down_value: 0,
  };
  const expected = Math.round(b.rate * 1.5);
  w.hit(a, b, m);
  assert.equal(old - b.hp, expected);
  assert.equal(a.hp, 500 + Math.round(expected * 0.25));
  const w2 = match("dual_k", "pyro_f");
  w2.f[1].begin("sub_shot");
  w2.f[1].frame = 4;
  assert.equal(w2.hit(...w2.f, w2.f[0].kit.main_shot), false);
  assert.ok(!w2.events.some((e) => e.type === "hit"));
});
test("released primary charges once; ammunition, cooldown and red/green lock follow the weapon", () => {
  const w = match(),
    [a, b] = w.f;
  run(w, 60, { held: { main_shot: true } });
  assert.equal(a.move, null);
  run(w, 1);
  assert.equal(a.move.move_id, "charge_shot");
  assert.equal(a.ammo.charge_shot.cd, 0);
  assert.ok(a.available("charge_shot"));
  const w2 = match();
  w2.f[1].pos.x = 40;
  dispatch(w2, ...w2.f, w2.f[0].kit.main_shot);
  assert.equal(w2.weapons[0].locked, false);
  assert.equal(lockRange(a.kit.melee, a), 18);
});
test("BD cancels startup and a fresh shot can lock after dash entry; overheat forces landing recovery", () => {
  const w = match(),
    [a, b] = w.f;
  a.begin("charge_shot");
  w.tick([{ held: { boost: true }, x: 1 }, {}]);
  assert.equal(a.move, null);
  assert.equal(a.mobility, "bd");
  assert.ok(a.pos.y > 0);
  dispatch(w, b, a, b.kit.main_shot);
  advanceWeapons(w);
  assert.equal(w.weapons[0].locked, true);
  run(w, 220, { held: { boost: true }, x: 1 });
  run(w, 220);
  assert.equal(a.boost, a.def.boost_max);
  assert.equal(a.hot, false);
});
test("command accepted during melee cancel window selects next move, out-of-window input expires", () => {
  const w = match("dual_k"),
    [a] = w.f;
  w.f[1].pos.x = 40;
  a.begin("melee");
  run(w, 2, { press: ["melee"] });
  run(w, 11);
  assert.equal(a.move.move_id, "melee");
  run(w, a.move.cancel_window_start-a.frame);
  w.tick([{ press: ["melee"] }, {}]);
  assert.equal(a.move.move_id, "melee_2");
});
test("Sigil mage deploys eight ports and fires the first pair on its opening beat", () => {
  const w = match(),
    [a, b] = w.f;
  dispatch(w, a, b, a.kit.sub_shot);
  assert.equal(w.weapons.length, 8);
  for (let i = 0; i < a.kit.sub_shot.wingArray.deploy; i++) advanceWeapons(w);
  assert.ok(!w.weapons.some(s=>s.type==="bolt"));
  advanceWeapons(w);
  assert.equal(w.weapons.filter(s=>s.type==="bolt").length, 2);
});
test("trap remains at cast origin during dash, arms once, hits once", () => {
  const w = match("knight_x"),
    [a, b] = w.f;
  const m = a.kit.sub_shot;
  dispatch(w, a, b, m);
  b.pos.copy(a.pos);
  a.pos.x = -6;
  for (let i = 0; i < m.trap_arm_ticks; i++) advanceWeapons(w);
  assert.equal(b.hp, b.def.hp_max);
  advanceWeapons(w);
  assert.equal(w.weapons.length, 0);
  assert.equal(b.hp, b.def.hp_max - m.trap_damage);
});
test("cross beams converge; cover clips each beam before damage", () => {
  const w = match("mecha_s"),
    [a, b] = w.f;
  a.transform(true);
  a.begin("special_shot");
  a.frame = a.move.startup_ticks;
  dispatch(w, a, b, a.move);
  assert.equal(w.weapons.length, 2);
  w.terrain.clip = () => 1;
  assert.equal(a.move.startup_ticks,31);
  assert.equal(a.move.active_ticks,22);
  for (let i = 0; i <= Math.floor(a.move.active_ticks/2); i++) advanceWeapons(w);
  assert.ok(w.weapons.every((x) => x.length === 1));
  assert.equal(b.hp, b.def.hp_max);
  assert.ok(w.weapons[0].dir.angleTo(w.weapons[1].dir) < 0.1);
});
test("returning blade can hit once on each leg", () => {
  const w = match("dual_k"),
    [a, b] = w.f;
  b.pos.set(7, 0, 0);
  const m = { ...a.kit.sub_shot, burst_count: 1 };
  dispatch(w, a, b, m);
  for (let i = 0; i < 96; i++) advanceWeapons(w);
  assert.equal(a.hitCount, 2);
});
test("back CS creates one close-range pressure pulse; range and cover protect the opponent", () => {
  for (const [distance,covered] of [[3,false],[3,true],[9,false]]) {
    const w=match("polearm_z"), [a,b]=w.f;
    b.pos.x=distance;
    if (covered) w.terrain.clip=(_p,_d,len)=>Math.min(.4,len);
    run(w,60,{held:{main_shot:true}});
    w.tick([{x:-1},{}]);
    assert.equal(a.move.variant,"pressure");
    run(w,a.move.startup_ticks-1);
    assert.equal(w.events.filter(e=>e.type==="wave").length,1);
    assert.equal(w.weapons.length,0);
    assert.equal(b.hp<b.def.hp_max,distance===3&&!covered);
  }
});
test("side sub opens two fixed off-body firing lines that share one activation and stop on cancel", () => {
  const w=match(),[a]=w.f;
  w.terrain.clip=(_p,_d,length)=>Math.min(8,length);
  w.tick([{z:1,press:["sub_shot"]},{}]);
  assert.equal(a.move.variant,"flankBeams");
  run(w,a.move.startup_ticks-1);
  const [left,right]=w.weapons.filter(s=>s.type==="beam");
  assert.ok(left.pos.distanceTo(right.pos)>7);
  assert.ok(left.dir.dot(right.dir)<.98);
  const origin=left.pos.clone(), dir=left.dir.clone();
  w.tick([{}, {z:1,press:["step"]}]);
  assert.ok(left.pos.equals(origin) && left.dir.equals(dir));
  assert.equal(left.locked,false);
  assert.equal(a.ammo.sub_shot.n,0);
  w.tick([{x:1,press:["boost"]},{}]);
  assert.ok(!w.weapons.some(s=>s.type==="beam"));
});
test("the wing evade follows its tapped lateral direction, cuts tracking twice, and exposes its recovery", () => {
  const w=match("mecha_s"), [a,b]=w.f;
  a.transform(true);
  const start=a.pos.clone(), bends=[], heights=[];
  w.tick([{z:1,press:["special_melee"]},{}]);
  const m=a.move; assert.equal(m.variant,"wingWeave");
  while(a.frame<m.startup_ticks) w.tick();
  assert.equal(a.trackEpoch,1);
  w.tick();
  assert.equal(w.hit(b,a,b.kit.main_shot),false);
  while(a.frame<m.startup_ticks+m.active_ticks) {
    bends.push(a.pos.x-start.x);
    heights.push(a.pos.y-start.y);
    w.tick();
  }
  assert.equal(a.trackEpoch,2);
  assert.ok(Math.min(...bends)<-1 && Math.max(...bends)>1);
  assert.ok(Math.max(...heights)>1 && Math.abs(a.pos.y-start.y)<.01);
  assert.ok(Math.abs(a.pos.z-start.z-8)<.001);
  assert.equal(b.hp,b.def.hp_max);
  assert.ok(w.hit(b,a,b.kit.main_shot));
  assert.equal(a.move,null);
});
test("Lily's rose rocket accelerates into its blast; her vulcan fires two three-round packets", () => {
  const w=match("mecha_s"),[a,b]=w.f;
  a.begin("special_shot");
  run(w,a.move.startup_ticks);
  const rocket=w.weapons.find(s=>s.type==="bolt");
  assert.equal(rocket.m.projectile_visual_style,"rose_rocket");
  assert.equal(rocket.speed,19);
  run(w,12);
  assert.ok(rocket.speed>32);
  for(let i=0;i<30 && w.weapons.includes(rocket);i++)w.tick();
  assert.ok(w.events.some(e=>e.type==="wave"));
  const other=match("mecha_s"), gun=other.f[0], fired=[];
  gun.transform(true);gun.begin("main_shot");
  for(let i=0;i<gun.kit.main_shot.startup_ticks+14;i++) {
    other.tick();
    if(other.events.some(e=>e.type==="fire" && e.a===gun))fired.push(i);
  }
  assert.deepEqual(fired.map(t=>t-fired[0]),[0,2,4,9,11,13]);
  assert.equal(gun.ammo.main_shot.n,gun.kit.main_shot.ammo_max-1);
});
test("Lily braces from the first nuclear startup frame through recoil but can still be knocked down", () => {
  for (const timing of ["start","recoil","recovery","knockdown"]) {
    const w=match("mecha_s"), [a,b]=w.f;
    a.begin("special_shot");
    const cast=a.move;
    run(w,timing==="recoil" ? cast.super_armor_end_tick : timing==="recovery" ? cast.super_armor_end_tick+1 : 0);
    const hp=a.hp;
    assert.ok(w.hit(b,a,{...b.kit.main_shot,down_value:timing==="knockdown" ? 100 : 10},"shot"));
    assert.ok(a.hp<hp);
    assert.equal(a.move===cast,timing==="start" || timing==="recoil");
    assert.equal(a.down>0,timing==="knockdown");
  }
});
test("Lily's warhead blooms on impact or at its fuse, clips against cover, and hits once per target", () => {
  for (const mode of ["direct","airburst","shielded","exposed","outside"]) {
    const w=match("mecha_s"), [a,b]=w.f;
    b.pos.x=28;
    a.begin("special_shot");
    run(w,a.move.startup_ticks);
    const shell=w.weapons[0], hp=b.hp;
    assert.equal(shell.type,"bolt");
    if (mode!=="direct") {
      b.trackEpoch++;
      b.pos.z = mode==="outside" ? 19 : mode==="airburst" ? 15 : 9;
    }
    if (mode==="shielded" || mode==="exposed") {
      w.terrain.clip=(p,dir,limit)=>{
        if (p.x>10 && p.x<11) return 0;
        if (dir.x>0 && p.x<=10) return Math.min(limit,(10-p.x)/dir.x);
        if (dir.x<0 && p.x>=11) return Math.min(limit,(11-p.x)/dir.x);
        return limit;
      };
      b.pos.x=mode==="exposed"?8:13;
    }
    while(w.weapons.includes(shell)) w.tick();
    const blast=w.weapons.find(s=>s.type==="blast");
    assert.ok(blast);
    const expectedX=mode==="shielded"||mode==="exposed"?10:28;
    assert.ok(Math.abs(blast.pos.x-expectedX)<3);
    if(mode!=="direct") assert.equal(b.hp,hp);
    run(w,21);
    assert.equal(blast.radius,17);
    assert.equal(hp-b.hp,mode==="direct"?250:["airburst","exposed"].includes(mode)?150:0);
    run(w,33);
    assert.ok(!w.weapons.includes(blast));
    assert.equal(a.hitCount,["outside","shielded"].includes(mode)?0:1);
  }
});
test("all configured moves execute through normal dispatch without non-finite positions", () => {
  for (const [cid, d] of Object.entries(data.roster))
    for (const alt of [false, true]) {
      if (alt && !Object.keys(d.mecha).length) continue;
      for (const k of Object.keys(alt ? d.mecha : d.moves)) {
        const w = match(cid),
          [a, b] = w.f;
        if (alt) a.transform(true);
        b.pos.x = 4;
        a.begin(k);
        run(w, 150);
        assert.ok(
          Number.isFinite(a.pos.x + b.pos.y) && b.hp >= 0,
          cid + " " + k,
        );
      }
    }
});
test("five difficulties and seven profiles can deliver damage on the shared input path", () => {
  for (const cid of Object.keys(data.roster))
    for (let level = 0; level < 5; level++) {
      const w = match("caster_a", cid),
        ai = new Cpu(level, () => 0.88);
      for (let i = 0; i < 1200; i++) w.tick([{}, ai.sample(w)]);
      assert.ok(w.f[1].hitCount > 0, cid + " " + level);
    }
});

test("flinch interrupts actions but a held trigger keeps charging and fires CS after recovery in either slot", () => {
  for (const slot of [0, 1]) {
    const w = match("caster_a", "caster_a"),
      defender = w.f[slot],
      attacker = w.enemy(defender);
    defender.begin("main_shot");
    run(w, 2); // Three-shot burst, only the first round has left the caster.
    const holding = [{}, {}];
    holding[slot] = { held: { main_shot: true } };
    w.tick(holding);
    const before = defender.charge;
    defender.queue.set("special_shot", w.frame);
    w.hit(attacker, defender, attacker.kit.main_shot, "shot", v(1, 0, 0));
    const partialMeter = defender.aw;
    assert.ok(partialMeter > 0 && partialMeter < defender.def.awaken_max);
    assert.equal(defender.move, null);
    assert.equal(defender.begin("melee"), false);
    const origin = defender.pos.clone(),
      facing = defender.face.clone(),
      boost = defender.boost;
    const inputs = [{}, {}],
      spam = {
        x: 1,
        press: ["step", "boost", "jump", "melee", "awaken", "lock"],
        held: { main_shot: true, jump: true },
      };
    inputs[slot] = spam;
    let ticks = 0;
    while (defender.stop || defender.stun) {
      w.tick(inputs);
      ticks++;
      assert.equal(defender.move, null);
      assert.equal(defender.charge, Math.min(CHARGE_TICKS, before + ticks));
      assert.equal(defender.aw, partialMeter);
      assert.equal(defender.mobility, "free");
      assert.ok(defender.face.equals(facing));
      assert.ok(defender.pos.x>=origin.x && defender.pos.x<origin.x+.35);
      assert.equal(defender.pos.y,origin.y);assert.equal(defender.pos.z,origin.z);
      assert.ok(
        !w.events.some(
          (e) =>
            e.a === defender &&
            ["active", "fire", "step", "dash"].includes(e.type),
        ),
      );
    }
    assert.equal(defender.boost, boost);
    inputs[slot] = { held: { main_shot: true, jump: true } };
    while (defender.charge < CHARGE_TICKS) w.tick(inputs);
    inputs[slot] = { releaseShot: true };
    w.tick(inputs);
    assert.equal(defender.move.move_id, "charge_shot");
    assert.equal(defender.pos.y, 0);
    assert.equal(defender.charge, 0);
  }
});
test("a fresh charge can start on the floor, survive wake protection, and pay only charge time in every kit", () => {
  for (const id of Object.keys(data.roster)) for (const alt of id === "mecha_s" ? [false, true] : [false]) {
    const w = match(id), [a, b] = w.f;
    if (alt) a.transform(true);
    const hold = {held:{main_shot:true}};
    b.pos.x = 35;
    a.down = 81;
    run(w, CHARGE_TICKS, hold);
    assert.equal(a.charge, CHARGE_TICKS);
    run(w, 1); // Releasing on the floor discards the shot without buffering it.
    assert.equal(a.queue.size, 0);
    while (a.down) { run(w, 1, hold); assert.equal(a.move, null); }
    assert.ok(a.charge > 0 && a.wake === WAKE_GUARD_FRAMES);
    run(w, CHARGE_TICKS - a.charge, hold);
    run(w, 1);
    assert.equal(a.move.move_id, "charge_shot");
    assert.equal(a.wake,0);
    assert.equal(a.ammo.charge_shot.cd, 0);
    assert.equal(a.kit.charge_shot.ammo_max, 0);
    do { run(w, 1, hold); } while (a.move || a.charge < CHARGE_TICKS);
    run(w, 1);
    assert.equal(a.move.move_id, "charge_shot", id);
  }
});
test("yellow lock blocks fresh guidance, lunges and damage on every protected frame in either slot", () => {
  for (const slot of [0, 1]) {
    const w = match("dual_k", "dual_k"),
      b = w.f[slot],
      a = w.enemy(b);
    b.pos.copy(a.pos).add(v(3, 0, 0));
    b.down = 1;
    w.tick();
    assert.equal(b.wake, WAKE_GUARD_FRAMES);
    a.begin("special_melee");
    a.frame = a.move.startup_ticks - 1;
    w.tick();
    assert.equal(b.wake, WAKE_GUARD_FRAMES-1);
    assert.ok(!w.events.some((e) => e.type === "warp"));
    a.move = null;
    for (let i = b.wake; i > 0; i--) {
      dispatch(w, a, b, a.kit.main_shot);
      assert.equal(w.weapons.at(-1).locked, false);
      w.weapons = [];
      assert.equal(w.hit(a, b, a.kit.main_shot), false);
      w.tick();
    }
    dispatch(w, a, b, a.kit.main_shot);
    assert.equal(w.weapons.at(-1).locked, true);
    assert.equal(w.hit(a, b, a.kit.main_shot), true);
  }
});

test("pressure and offensive charges leave time to confirm into melee on either side", () => {
  for (const [id, pressure, distance, stunTicks] of [
    ["polearm_z", true, 4.3, 90],
    ["polearm_z", false, 3, 80],
    ["polearm_z", false, 8, 80],
  ]) for (const slot of [0, 1]) {
    const ids = ["dual_k", "dual_k"];
    ids[slot] = id;
    const w = new Match(data, ids, {radius:45, P1Spawn:[0,0,0], EnemySpawn:[distance,0,0]});
    const a = w.f[slot], b = w.enemy(a);
    const tick = (attack = {}, defend = {}) => w.tick(slot ? [defend, attack] : [attack, defend]);
    if (pressure) {
      for (let i = 0; i < CHARGE_TICKS; i++) tick({held:{main_shot:true}});
      tick({x:slot ? 1 : -1});
    } else tick({press:["special_melee"]});
    for (let i = 0; i < 90 && b.hp === b.def.hp_max && a.move; i++) tick();
    assert.equal(b.stun, stunTicks);

    // Even a six-frame delay after full recovery should beat a defender mashing the fastest shot.
    const mash = {releaseShot:true, press:["melee"]};
    for (let i = 0; i < 120 && a.move; i++) {
      tick({}, mash);
      assert.equal(b.move, null);
    }
    assert.equal(a.move, null);
    for (let i = 0; i < 6; i++) tick({}, mash);
    tick({press:["melee"]}, mash);
    assert.equal(a.move?.move_id, "melee");
    const hp = b.hp;
    for (let i = 0; i < 24 && b.hp === hp; i++) {
      assert.equal(b.move, null);
      tick({}, mash);
    }
    assert.ok(b.hp < hp);
    assert.equal(a.hp, a.def.hp_max);
  }
});

test("a missed charge leaves the defender free and a combo-ending charge still knocks down", () => {
  const w = match("polearm_z"), [a,b] = w.f;
  w.tick([{press:["special_melee"]}, {}]);
  run(w, 90);
  assert.equal(a.move, null);
  assert.equal(b.hp, b.def.hp_max);
  assert.equal(b.stun, 0);
  b.dv = 40;
  assert.ok(w.hit(a,b,a.kit.special_melee,"contact"));
  assert.ok(b.down);
  assert.equal(b.stun, 0);
});

test("a melee knockdown adds a two-frame contact stop, while a projectile never freezes its shooter", () => {
  for (const [delivery, downValue, expected] of [["contact",30,8], ["contact",100,10], ["shot",100,8]]) {
    const w = match("dual_k"), [attacker, victim] = w.f;
    const move = {...attacker.kit.melee, down_value:downValue, hitstop_ticks_override:8};
    assert.ok(w.hit(attacker,victim,move,delivery));
    assert.equal(victim.stop,expected);
    assert.equal(attacker.stop,delivery === "contact" ? expected : 0);
  }
});
