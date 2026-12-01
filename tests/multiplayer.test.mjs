import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PerspectiveCamera } from "three";
import { Cpu } from "../web/ai.js";
import { Match, prepare, v } from "../web/combat.js";
import { Controls, defaults, padFor } from "../web/input.js";
import { ArenaTerrain } from "../web/arena-terrain.js";
import { dispatch, advanceWeapons, pulse } from "../web/weapons.js";

const data = prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const ids = ["caster_a","dual_k","mecha_s","polearm_z"];
const match = () => new Match(data,ids,data.stages.tidal_lock);

test("solo 2v2 CPUs follow each fighter's own lock, including after a target change", () => {
  // Isolate lock direction from navigation around mid-field screens.
  const w = new Match(data, Array(4).fill("dual_k"), data.stages.tidal_lock, {});
  const positions = [[-12,0,-6],[12,0,-6],[-12,0,6],[12,0,6]];
  for (const a of w.f) a.pos.fromArray(positions[a.slot]);
  for (const a of w.f.slice(1)) {
    const cpu = new Cpu(2, () => 0.99);
    const firstTarget = a.opponent;
    for (let i = 0; i < 2; i++) {
      const direction = a.opponent.pos.clone().sub(a.pos).normalize();
      const {x,z} = cpu.sample(w, a);
      assert.notEqual(a.team, a.opponent.team);
      assert.ok(Math.abs(x - direction.x) < 1e-6 && Math.abs(z - direction.z) < 1e-6);
      w.cycleTarget(a);
      if (i === 0) assert.notEqual(a.opponent, firstTarget);
    }
  }
});

test("solo 2v2 plays to a team result with three CPUs and an idle human", () => {
  const w = match();
  const cpus = w.f.map(a => a.slot ? new Cpu(2, () => 0.88) : null);
  while (w.result === null && w.frame < 10800) {
    w.tick(w.f.map(a => cpus[a.slot]?.sample(w, a) ?? {}));
  }
  assert.notEqual(w.result, null);
  assert.equal(w.f[0].hitCount, 0);
  for (const a of w.f.slice(1)) assert.ok(a.hitCount > 0, "CPU in seat " + a.slot);
  assert.equal(w.f[0].cost, w.f[2].cost);
  assert.equal(w.f[1].cost, w.f[3].cost);
});

test("all four seats spawn in open space on each map and face separate enemies", () => {
  for (const [id, stage] of Object.entries(data.stages)) {
    const terrain = new ArenaTerrain().setStage(stage,id);
    const w = new Match(data,ids,stage,terrain);
    for (const a of w.f) {
      assert.equal(a.opponent.slot,a.slot^1);
      assert.ok(a.face.dot(a.opponent.pos.clone().sub(a.pos).normalize())>.999);
      assert.ok(w.f.every(b => b === a || b.pos.distanceTo(a.pos)>2));
      assert.ok(!terrain.solids.some(box=>box.containsPoint(a.pos)),id);
    }
  }
});

test("2v2 lock switches immediately, launched attacks keep their victim and dead enemies lose lock", () => {
  const w = match(), [a,b,,d] = w.f;
  assert.ok(a.begin("main_shot"));
  w.tick([{press:["lock"]}]);
  assert.equal(a.opponent,d);
  for(let i=1;i<a.kit.main_shot.startup_ticks;i++) w.tick();
  assert.equal(w.weapons.find(s=>s.type==="bolt").b,b);
  d.hp = 0; w.tick();
  assert.equal(a.opponent,b);
  assert.deepEqual(w.enemies(a),[b,d]);
});

test("each team shares one COST reserve, teammate hits do no damage and double KOs can draw", () => {
  const w = match(), [a,b,c,d] = w.f;
  assert.equal(w.hit(a,c,a.kit.main_shot),false);
  assert.equal(c.hp,c.def.hp_max);
  c.hp = 0; w.tick();
  assert.equal(a.cost,6000-c.def.cost); assert.equal(c.cost,a.cost);
  assert.equal(w.result,null); assert.equal(c.dead,180); assert.equal(b.cost,6000);
  a.cost = a.def.cost; d.cost = d.def.cost;
  a.hp = d.hp = 0; w.tick();
  assert.equal(w.result,-1);
});

test("a later teammate KO changes only that teammate's respawn HP", () => {
  const w=match(), [selene,enemy,lily]=w.f;
  selene.takeDamage(enemy,selene.hp);
  w.tick();
  assert.equal(selene.cost,4000);
  lily.takeDamage(enemy,lily.hp);
  w.tick();
  for (let i=0;i<179;i++) w.tick();
  assert.equal(selene.hp,1680);
  assert.equal(lily.hp,0);
  w.tick();
  assert.equal(lily.hp,644);
  assert.equal(lily.spawnGuard,120);
  assert.equal(lily.cost,1000);
  assert.equal(w.result,null);
});

test("simultaneous teammate KOs use the same reserve independently of seating", () => {
  for (const allies of [["mecha_s","caster_a"],["caster_a","mecha_s"]]) {
    const w=new Match(data,[allies[0],"dual_k",allies[1],"polearm_z"],data.stages.tidal_lock);
    for (const ally of w.teams[0]) ally.takeDamage(w.f[1],ally.hp);
    for (let i=0;i<=180;i++) w.tick();
    for (const ally of w.teams[0]) {
      assert.equal(ally.hp,ally.def.character_id==="mecha_s" ? 644 : 840);
      assert.equal(ally.cost,1000);
    }
    assert.equal(w.result,null);
  }
});

test("team timeout uses both players' HP when COST is tied", () => {
  const w = match(), [a,b,c,d] = w.f;
  a.hp=100; b.hp=500; c.hp=600; d.hp=100;
  w.frame=10799; w.tick(); assert.equal(w.result,0);
});

test("an unlocked enemy can intercept a bolt and both opponents can be hit by a shockwave", () => {
  const w=match(),[a,b,c,d]=w.f;
  a.pos.set(0,0,0); a.face.set(1,0,0); b.pos.set(14,0,0);
  c.pos.set(2,0,0); d.pos.set(5,0,0);
  dispatch(w,a,b,a.kit.main_shot);
  for(let i=0;i<35;i++) advanceWeapons(w);
  assert.equal(c.hp,c.def.hp_max); assert.ok(d.hp<d.def.hp_max);
  assert.equal(b.hp,b.def.hp_max);
  const health=d.hp;
  pulse(w,a,{...a.kit.main_shot,shockwave_radius_m:10,shockwave_damage:25,shockwave_down_value:2},v(9,0,0));
  assert.ok(d.hp<health); assert.ok(b.hp<b.def.hp_max); assert.equal(c.hp,c.def.hp_max);
});

test("local movement uses each player's camera and four-player gamepads fill the free seats", () => {
  const controls = new Controls({binds:defaults});
  const cameraA = new PerspectiveCamera(), cameraB = new PerspectiveCamera();
  cameraA.lookAt(1,0,0); cameraB.lookAt(-1,0,0);
  controls.down("KeyW"); controls.down("ArrowUp");
  assert.ok(controls.get(0,2,cameraA).x>.99); assert.ok(controls.get(1,2,cameraB).x<-.99);
  for(const [pads,expected] of [
    [["A","B"],[undefined,undefined,"A","B"]],
    [["A","B","C"],[undefined,"A","B","C"]],
    [["A","B","C","D"],["A","B","C","D"]],
  ]) assert.deepEqual([0,1,2,3].map(i=>padFor(i,4,pads)),expected);
});

test("unplugging a controller leaves the remaining local players in their original seats", () => {
  const input = new Controls({binds:defaults});
  const pads = [0,1,2,3].map(index => ({index}));
  for(let i=0;i<4;i++) assert.equal(input.gamepadFor(i,4,pads),pads[i]);
  const three = [pads[0],pads[2],pads[3]];
  assert.equal(input.gamepadFor(1,4,three),undefined);
  for(const i of [0,2,3]) assert.equal(input.gamepadFor(i,4,three),pads[i]);
  assert.equal(input.gamepadFor(1,4,pads),pads[1]);
});
