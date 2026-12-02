import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { Group, PerspectiveCamera, Vector3 } from "three";
import capture from "../scripts/capture-character-rsi.cjs";
import { createActionCamera, sampleActionCamera } from "../web/action-camera.js";
import { buildSeleneCast, placeSeleneCast, seleneBurst } from "../web/selene-fx.js";
import { Match, prepare, v } from "../web/combat.js";
import { Cpu } from "../web/ai.js";
import { advanceWeapons, dispatch } from "../web/weapons.js";
import { weaponArt, placeWeapon } from "../web/weapon-art.js";
import { disposeTransient, View } from "../web/view.js";
import { buildSkillFx, placeSkillFx } from "../web/skill-fx.js";
import { fighterPalette } from "../web/fighter-material.js";
import { loadRig } from "../scripts/character-rsi-rig.mjs";
import { poseFighter } from "../web/choreography.js";
import { placeGear } from "../web/held-gear.js";
import { scoreFor, sequenceAt } from "../web/skill-choreography.js";
import { actionPhase } from "../web/move-style.js";

const data = prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json", import.meta.url))));
const duel = (height, distance) => new Match(data, ["caster_a", "dual_k"], {
  P1Spawn: [0,height,0], EnemySpawn: [distance,0,0], radius: 80,
});

test("Selene turns to red lock on input while the stick still selects the weapon in either seat", () => {
  for (const slot of [0,1]) for (const [key,forward,side,variant,windup] of [
    ["main_shot",-1,0,undefined,10], ["charge_shot",-1,0,undefined,17],
    ["charge_shot",0,1,"crystalLances",17], ["sub_shot",-1,0,"frostOrbit",7],
    ["sub_shot",0,1,"flankBeams",20], ["special_shot",-1,0,undefined,26],
    ["special_melee",-1,0,undefined,6], ["special_melee",1,0,"auroraLance",7],
  ]) {
    const w=new Match(data,["caster_a","caster_a"],{P1Spawn:[0,0,0],EnemySpawn:[14,0,0],radius:80});
    const a=w.f[slot], b=a.opponent, sign=slot ? -1 : 1;
    const tick=c=>w.tick(slot ? [{},c] : [c,{}]);
    if(key==="charge_shot") for(let i=0;i<60;i++) tick({held:{main_shot:true}});
    a.face.set(-sign,0,0);
    const stick={x:forward*sign,z:side};
    tick({...stick,...(key==="main_shot" || key==="charge_shot" ? {releaseShot:true} : {press:[key]})});
    assert.equal(a.move.move_id,key);
    assert.equal(a.move.variant,variant);
    assert.ok(a.castRed && sign*a.face.x>.999,key+" input");
    for(let i=1;i<windup;i++) {
      assert.equal(a.moveSpent,false,key);
      tick(stick);
    }
    assert.ok(a.moveSpent && a.face.dot(b.pos.clone().sub(a.pos).setY(0).normalize())>.998,key+" release");
    if(key==="special_melee" && !variant) assert.ok(sign*a.vel.x<0);
  }
  for (const mode of ["unlocked","green","yellow"]) {
    const w=duel(0,mode==="green" ? 60 : 14),[a,b]=w.f;
    a.face.set(-1,0,0);
    a.lock=mode!=="unlocked";
    if(mode==="yellow") b.spawnGuard=80;
    w.tick([{x:-1,releaseShot:true}]);
    assert.ok(!a.castRed && a.face.x<0,mode);
  }
});

test("the released staff and its central crystal point at a high red lock during a retreat", async()=>{
  const w=duel(0,6), [a,b]=w.f, cur=await loadRig("caster_a");
  b.pos.y=11;
  a.face.set(-1,0,0);
  w.tick([{x:-1,releaseShot:true}]);
  until(w,()=>w.events.some(e=>e.type==="fire" && e.index===1),{x:-1});
  cur.root.position.copy(a.pos);
  cur.root.rotation.y=Math.atan2(a.face.x,a.face.z);
  poseFighter(cur,a); placeGear(cur,a);
  const staff=cur.gear[0].group, grip=staff.getWorldPosition(v());
  const staffDir=staff.localToWorld(v(0,1,0)).sub(grip).normalize();
  assert.ok(staffDir.dot(a.aimPoint.clone().add(v(0,1,0)).sub(grip).normalize())>.995);
  const round=w.weapons.find(s=>s.type==="bolt" && s.index===1);
  assert.ok(round.locked && round.dir.y>.65);
  assert.ok(round.dir.dot(b.pos.clone().add(v(0,1,0)).sub(round.pos).normalize())>.995);
});

test("Selene's descending gerobi holds its firing altitude, hits repeatedly, then falls again", () => {
  for (const distance of [27, 10]) {
    const w=duel(22,distance), [a]=w.f;
    a.vel.y=-5;
    const beamHeights=[], hits=[];
    for (let frame=0;frame<110;frame++) {
      w.tick([frame===0 ? {press:["special_shot"]} : {},{}]);
      if(w.weapons.some(s=>s.type==="beam")) beamHeights.push(a.pos.y);
      hits.push(...w.events.filter(e=>e.type==="hit"));
    }
    assert.equal(beamHeights.length,60);
    assert.ok(beamHeights[0]<22 && beamHeights[0]>12, "startup still falls");
    assert.ok(beamHeights.every(y=>Math.abs(y-beamHeights[0])<1e-6), "level from ignition to extinction");
    assert.ok(hits.length>=5 && hits.every(e=>e.delivery==="beam"), "sustained hits even on a steep dive");
    assert.ok(a.pos.y<beamHeights[0] && a.vel.y<0, "gravity resumes during recovery");
  }
});

test("cancel or interruption ends Selene's aerial channel and an evasive target breaks beam guidance", () => {
  for (const end of ["boost","hit"]) {
    const w=duel(18,27), [a,b]=w.f;
    w.tick([{press:["special_shot"]},{}]);
    for(let i=1;i<a.kit.special_shot.startup_ticks-1;i++) w.tick();
    w.tick([{}, {press:["step"],z:1}]);
    const beam=w.weapons.find(s=>s.type==="beam");
    assert.ok(beam && !beam.locked);
    const heading=beam.dir.clone();
    for(let i=0;i<10;i++) w.tick([{}, {z:1}]);
    assert.ok(heading.distanceTo(beam.dir)<1e-7);
    if(end==="hit") w.hit(b,a,b.kit.main_shot,"shot");
    w.tick([end==="boost"?{press:["boost"],x:1}:{},{}]);
    assert.ok(!w.weapons.some(s=>s.type==="beam"));
    assert.notEqual(a.move,a.kit.special_shot);
    const cutY=a.pos.y;
    for(let i=0;i<65;i++)w.tick();
    assert.ok(a.pos.y<cutY);
  }
});

test("the three spiral lanes hit beside the beam, clear cover individually and stop spawning on cancel",()=>{
  for (const scenario of ["flank","outside","wall","cancel"]) {
    const w=duel(0,18),[a,b]=w.f, fired=new Set(), hits=[];
    a.lock=false;
    a.face.set(1,0,0);
    b.pos.z=scenario==="outside" ? 4 : 2.45;
    if (scenario==="wall") w.terrain.clip=(p,d,n)=>d.x>0 && p.x<7 ? Math.min(n,(7-p.x)/d.x) : n;
    for(let t=0;t<160;t++) {
      const press=t===0 ? ["special_shot"] : t===36 && scenario==="cancel" ? ["boost"] : [];
      w.tick([{press}]);
      for(const s of w.weapons.filter(s=>s.helix)) {
        fired.add(s);
        assert.ok(scenario!=="wall" || s.pos.x<=7);
      }
      hits.push(...w.events.filter(e=>e.type==="hit"));
    }
    assert.equal(fired.size,scenario==="cancel" ? 9 : 36);
    assert.deepEqual(new Set([...fired].map(s=>s.index)),new Set([0,1,2]));
    assert.equal(hits.length>0,scenario==="flank" || scenario==="cancel");
    assert.ok(hits.every(e=>e.delivery==="shot" && e.move.damage===14));
    assert.equal(w.weapons.length,0);
  }
});

test("neutral O fans eight crystals behind the caster and ripples four symmetric pairs twice, even on yellow lock", () => {
  const w=duel(0,20), [a,b]=w.f;
  b.spawnGuard=200;
  const shots=[], volleys=[];
  for(let i=0;i<120;i++) {
    w.tick([i===0?{press:["sub_shot"]}:{},{}]);
    const fired=w.weapons.filter(s=>s.type==="bolt" && !s.age);
    if(!fired.length)continue;
    assert.equal(fired.length,2);
    assert.ok(fired.every(s=>s.pos.x<a.pos.x));
    assert.ok(fired[0].pos.z*fired[1].pos.z<0);
    assert.ok(Math.abs(fired[0].pos.y-fired[1].pos.y)<1e-6);
    assert.ok(fired.every(s=>!s.locked && s.dir.x>.8));
    shots.push(...fired); volleys.push(w.frame);
  }
  assert.deepEqual(volleys,[17,21,25,29,41,45,49,53]);
  assert.equal(shots.length,16);
  assert.equal(new Set(shots.map(s=>s.index)).size,8);
  assert.equal(a.ammo.sub_shot.n,0);
  assert.equal(b.hp,b.def.hp_max);
});

test("orbiters share the caster's lock at its range edge and keep only the last aim after a Step", () => {
  for(const evade of [false,true]) {
    const w=duel(0,45.5), [a,b]=w.f;
    w.tick([{press:["sub_shot"]},{}]);
    for(let i=1;i<a.kit.sub_shot.startup_ticks;i++)w.tick();
    assert.equal(w.weapons.filter(s=>s.type==="funnel").length,8);
    const mark=b.pos.clone().add(v(0,1,0));
    let rounds=0;
    for(let i=0;i<83;i++) {
      w.tick([{},evade?{z:1,press:i===0?["step"]:[]} : {}]);
      for(const shot of w.weapons.filter(s=>s.type==="bolt" && !s.age)) {
        assert.equal(shot.locked,!evade);
        assert.ok(shot.dir.dot(mark.clone().sub(shot.pos).normalize())>.999);
        rounds++;
      }
    }
    assert.equal(rounds,16);
    assert.equal(b.hp===b.def.hp_max,evade);
    assert.equal(a.ammo.sub_shot.n,0);
  }
});

test("green-lock orbiters fire through the marked position without following a sidestep", () => {
  const w=duel(0,50), [,b]=w.f;
  const mark=b.pos.clone().add(v(0,1,0));
  w.tick([{press:["sub_shot"]},{}]);
  let rounds=0;
  for(let i=0;i<82;i++) {
    w.tick([{}, {z:1}]);
    for(const shot of w.weapons.filter(s=>s.type==="bolt" && !s.age)) {
      assert.equal(shot.locked,false);
      assert.ok(shot.dir.dot(mark.clone().sub(shot.pos).normalize())>.99999);
      rounds++;
    }
  }
  assert.equal(rounds,16);
  assert.equal(b.hp,b.def.hp_max);
});

test("wing pairs track running and BD at 42 metres while cover and Step defeat the salvo", () => {
  for (const scenario of ["run","cover","step","boost"]) {
    const w=duel(0,42), [a,b]=w.f;
    if (scenario==="cover") w.terrain.clip=(p,dir,n)=>dir.x>0 && p.x<10 ? Math.min(n,(10-p.x)/dir.x) : n;
    let shots=0, sawLead=false, knockedDown=false;
    for (let i=0;i<155;i++) {
      const press=i===19 && (scenario==="step" || scenario==="boost") ? [scenario] : [];
      w.tick([i===0 ? {press:["sub_shot"]} : {},{z:1,press}]);
      const bit=w.weapons.find(s=>s.type==="funnel");
      if (bit?.locked && bit.lastAim.z>b.pos.z+.2) sawLead=true;
      shots+=w.events.filter(e=>e.type==="fire").length;
      knockedDown ||= w.events.some(e=>e.type==="hit" && e.kind==="knockdown");
    }
    assert.ok(sawLead,scenario);
    assert.equal(shots,16);
    assert.equal(b.def.hp_max-b.hp,scenario==="run" || scenario==="boost" ? 194 : 0,scenario);
    assert.equal(knockedDown,scenario==="run" || scenario==="boost");
    assert.ok(!w.weapons.length);
    assert.equal(a.ammo.sub_shot.n,0);
  }
});

test("sub spends on release, survives its owner's BD, and side input still fires the twin beam", () => {
  const w=duel(0,20), [a,b]=w.f;
  w.tick([{press:["sub_shot"]},{}]);
  w.hit(b,a,b.kit.main_shot,"shot");
  for(let i=0;i<60;i++)w.tick();
  assert.equal(a.ammo.sub_shot.n,1);
  assert.equal(w.weapons.length,0);
  w.tick([{press:["sub_shot"]},{}]);
  for(let i=1;i<a.kit.sub_shot.startup_ticks;i++)w.tick();
  assert.equal(w.weapons.filter(s=>s.type==="funnel").length,8);
  w.tick([{press:["boost"],z:1},{}]);
  assert.equal(a.move,null);
  let shots=0;
  for(let i=0;i<85;i++) {
    w.tick();
    shots+=w.events.filter(e=>e.type==="fire").length;
  }
  assert.equal(shots,16);
  const other=duel(0,20);
  other.tick([{press:["sub_shot"],z:1},{}]);
  for(let i=1;i<other.f[0].kit.sub_shot.branch.startup_ticks;i++)other.tick();
  assert.equal(other.weapons.length,2);
  assert.ok(other.weapons.every(s=>s.type==="beam" && s.m.variant==="flankBeams"));
});

function ticks(w,n,input={}) {
  for (let i=0;i<n;i++) w.tick([input,{}]);
}

test("a charged side release fans three lances, homes inward, and can cancel to either gun", () => {
  for (const [side,route] of [[1,"sub_shot"],[-1,"special_shot"]]) {
    const w=duel(0,32), [a,b]=w.f;
    ticks(w,60,{held:{main_shot:true}});
    w.tick([{z:side}]);
    const m=a.move;
    assert.equal(m.variant,"crystalLances");
    assert.deepEqual([m.startup_ticks,m.active_ticks,m.recovery_ticks],[16,7,37]);
    assert.deepEqual(m.cancel_routes,["sub_shot","special_shot"]);
    assert.deepEqual([m.burst_spread_angle_deg,m.damage,m.down_value,m.projectile_speed_mps,m.homing_turn_rate_rad_per_sec],[9,46,20,48,2.3]);
    const fire=[], bearings=[];
    while(a.frame<m.cancel_window_start) {
      w.tick();
      if (w.events.some(e=>e.type==="fire")) {
        fire.push(a.frame);
        const shot=w.weapons.find(s=>s.type==="bolt" && s.index===fire.length-1);
        bearings.push(shot.dir.z);
      }
    }
    assert.deepEqual(fire,[16,19,22]);
    assert.ok(bearings[0]>.09 && Math.abs(bearings[1])<.04 && bearings[2]<-.09);
    for(const s of w.weapons.filter(s=>s.type==="bolt")) {
      assert.ok(s.locked);
      const mark=b.pos.clone().add(v(0,1,0));
      const error=()=>s.dir.angleTo(mark.clone().sub(s.pos));
      const initial=error();
      if (s.index!==1) { w.tick(); assert.ok(error() < initial+1e-6); }
    }
    w.tick([{press:[route]}]);
    assert.equal(a.canceledMove,m);
    assert.equal(a.move,a.kit[route]);
    assert.equal(a.kit.charge_shot.burst_count,5);
  }
});

test("Frost Orbit follows the caster for 220 ticks and intercepts a target entering its guard range", () => {
  const w=duel(0,40), [a,b]=w.f;
  w.tick([{press:["sub_shot"],x:-1}]);
  const m=a.move;
  assert.equal(m.variant,"frostOrbit");
  assert.deepEqual([m.startup_ticks,m.active_ticks,m.recovery_ticks],[7,6,27]);
  assert.deepEqual(m.cancel_routes,["special_shot","special_melee","charge_shot"]);
  assert.equal(a.kit.sub_shot.branch.variant,"flankBeams");
  ticks(w,a.move.startup_ticks-1);
  assert.equal(a.ammo.sub_shot.n,0);
  const bits=w.weapons.filter(s=>s.type==="funnel");
  assert.equal(bits.length,4);
  const shots=[];
  for(let i=1;i<=220;i++) {
    if (i===43) { a.pos.x=3; b.pos.x=30; }
    if (i===101) b.pos.x=41;
    w.tick();
    if (i>=16 && i<219) {
      assert.ok(bits.every(s=>Math.abs(Math.hypot(s.pos.x-a.pos.x,s.pos.z-a.pos.z)-1.6)<1e-5));
      assert.ok(bits[0].pos.distanceTo(bits[2].pos)>3.19);
    }
    for(const s of w.weapons.filter(s=>s.type==="bolt" && !s.age)) {
      assert.ok(i>=43 && i<101);
      assert.ok(s.locked && s.targetEpoch===b.trackEpoch);
      assert.deepEqual([s.m.damage,s.m.down_value,s.speed],[22,8,48]);
      shots.push(i);
    }
    if (i===218) assert.ok(bits.every(s=>w.weapons.includes(s)));
  }
  assert.ok(shots.length>=4 && b.hp<b.def.hp_max);
  assert.ok(!w.weapons.some(s=>s.type==="funnel"));
});

test("the guard holds behind cover, on yellow lock, while unlocked and after a lock switch", () => {
  for(const obstacle of ["cover","yellow","unlock","switch"]) {
    const w=duel(0,14), [a,b]=w.f;
    if(obstacle==="yellow") b.spawnGuard=180;
    w.tick([{x:-1,press:["sub_shot"]}]);
    ticks(w,a.move.startup_ticks-1);
    if(obstacle==="cover") w.terrain.clip=(_p,_d,n)=>Math.min(n,3);
    if(obstacle==="unlock") a.lock=false;
    if(obstacle==="switch") {
      const team=new Match(data,["caster_a","dual_k","dual_k","dual_k"],data.stages.tidal_lock);
      const [owner]=team.f, target=owner.opponent;
      target.pos.copy(owner.pos).add(v(10,0,0));
      const ring=owner.kit.sub_shot.extraBranches[0];
      dispatch(team,owner,target,ring);
      team.cycleTarget(owner);
      for(let i=0;i<70;i++) advanceWeapons(team);
      const bits=team.weapons.filter(s=>s.type==="funnel");
      assert.ok(bits.length===4 && bits.every(s=>s.fired===0));
      continue;
    }
    for(let i=0;i<90;i++) {
      w.tick();
      assert.ok(!w.events.some(e=>e.type==="fire"),obstacle);
    }
    assert.equal(b.hp,b.def.hp_max);
    delete w.terrain.clip;
    b.spawnGuard=0;
    a.lock=true;
    ticks(w,65);
    assert.ok(b.hp<b.def.hp_max,"the next clear guard beat fires after "+obstacle);
  }
});

test("the back sub can cancel on the first recovery frame, with an independently deployed ring", () => {
  for (const route of ["special_shot","special_melee","charge_shot"]) {
    const w=duel(0,16), [a]=w.f, held={main_shot:true};
    ticks(w,60,{held});
    w.tick([{x:-1,press:["sub_shot"],held}]);
    const ring=a.move;
    ticks(w,ring.cancel_window_start-a.frame,{held});
    w.tick([route==="charge_shot" ? {z:1} : {press:[route],held}]);
    assert.equal(a.canceledMove,ring);
    assert.equal(a.move.move_id,route);
    assert.equal(w.weapons.filter(s=>s.m===ring && s.type==="funnel").length,4);
    assert.equal(a.ammo.sub_shot.n,0);
  }
});

test("a guard skips the volley cut by Step, tracks ordinary BD and aims each new volley afresh", () => {
  for(const evade of ["step","boost"]) {
    const w=duel(0,27),[a,b]=w.f;
    w.tick([{x:-1,press:["sub_shot"]}]);
    until(w,()=>w.weapons.some(s=>s.type==="funnel"));
    const ring=a.move;
    w.tick([{}, {press:[evade],z:1}]);
    assert.equal(a.ammo.sub_shot.n,0);
    const firstNewVolley=ring.funnel_deploy_ticks+ring.funnel_volley_interval_ticks;
    const bit=w.weapons.find(s=>s.type==="funnel");
    let firedEarly=false;
    while(bit.age<=firstNewVolley) {
      firedEarly ||= w.events.some(e=>e.type==="fire");
      w.tick();
    }
    assert.equal(firedEarly,evade==="boost");
    const bolt=w.weapons.find(s=>s.type==="bolt" && !s.age);
    assert.ok(bolt?.locked && bolt.targetEpoch===b.trackEpoch);
    assert.ok(bolt.dir.dot(b.pos.clone().add(v(0,1,0)).sub(bolt.pos).normalize())>.99999);
    until(w,()=>b.hp<b.def.hp_max);
  }
});

test("flank beams still converge at the marked enemy and retreat bits still deliver ranged hits", () => {
  const w=duel(0,19), [a,b]=w.f;
  const flank=a.kit.sub_shot.branch;
  a.begin("sub_shot",undefined,v(0,0,1));
  assert.equal(a.move,flank);
  dispatch(w,a,b,flank);
  const mark=b.pos.clone().add(v(0,1,0));
  assert.equal(w.weapons.length,2);
  for(const ray of w.weapons) assert.ok(mark.clone().sub(ray.pos).normalize().dot(ray.dir)>.99999);
  w.terrain.clip=(_p,_d,n)=>Math.min(n,2);
  advanceWeapons(w);
  assert.ok(w.weapons.every(s=>s.length===0));
  advanceWeapons(w);
  assert.ok(w.weapons.every(s=>s.length===2) && b.hp===b.def.hp_max);
  const retreat=a.kit.special_melee;
  assert.deepEqual(retreat.cancel_routes,["main_shot","charge_shot"]);
  w.weapons=[];
  dispatch(w,a,b,retreat);
  const bots=w.weapons.slice();
  for(let i=0;i<=15+retreat.funnel_volley_interval_ticks;i++) advanceWeapons(w);
  assert.deepEqual(bots.map(s=>s.slot),[0,1,2,3]);
  assert.ok(bots.every(s=>s.m.funnel_free_roam && s.prismFired && s.fired===1));
  assert.equal(w.weapons.filter(s=>s.type==="bolt").length,4);
});

test("CPU Selene invokes the guard up close and releases the lance fan against lateral movement", () => {
  const close=duel(0,7), [a]=close.f, cpu=new Cpu(4,()=>1);
  close.tick([cpu.sample(close,a)]);
  assert.equal(a.move.variant,"frostOrbit");
  const far=duel(0,29), [mage,b]=far.f, ranged=new Cpu(4,()=>1);
  b.vel.z=4.5;
  for(let i=0;i<100 && !mage.move;i++) far.tick([ranged.sample(far,mage),{z:1}]);
  assert.equal(mage.move?.variant,"crystalLances");
});

test("the four crystal silhouettes, shared refracting glass and owned two-colour wakes survive mirror disposal", () => {
  const [a]=duel(0,20).f, kit=a.kit, bounds=new Set(), bodies=new Set();
  for(const [type,m] of [["bolt",kit.main_shot],["bolt",kit.charge_shot],["bolt",kit.charge_shot.branch],["funnel",kit.sub_shot]]) {
    const shot={type,m,a,pos:v(),dir:v(1,0,0),radius:.36,index:0,age:36};
    const mesh=weaponArt(shot), mirror=weaponArt(shot), [body]=mesh.children;
    assert.equal(body.geometry,mirror.children[0].geometry);
    assert.equal(body.material,mirror.children[0].material);
    assert.ok(body.material.transparent && body.material.userData.reusable && body.geometry.userData.reusable);
    body.geometry.computeBoundingBox();
    bounds.add(body.geometry.boundingBox.getSize(v()).toArray().map(n=>n.toFixed(2)).join("/"));
    bodies.add(body.geometry);
    if(type==="funnel") {
      assert.equal(mesh.children.length,1);
      assert.deepEqual(new Set(body.geometry.attributes.coreLight.array),new Set([0,1]));
    }
    placeWeapon(mesh,shot);
    body.material.onBeforeRender(null,{userData:{}},null,body.geometry,body);
    assert.equal(body.material.uniforms.time.value,.6);
    let shared=0, owned=0;
    const onDispose=()=>shared++;
    body.geometry.addEventListener("dispose",onDispose);
    if(type==="bolt") {
      const dust=mesh.userData.particles, other=mirror.userData.particles;
      const u=dust.material.uniforms;
      assert.equal(dust.geometry,other.geometry);
      assert.notEqual(dust.material,other.material);
      assert.deepEqual([u.family.value,u.secondaryFamily.value],[0,3]);
      assert.ok(u.spiral.value>0 && !u.coreColor.value.equals(u.dye.value));
      dust.material.addEventListener("dispose",()=>owned++);
    }
    disposeTransient(mesh);
    assert.equal(shared,0);
    assert.equal(owned,type==="bolt" ? 1 : 0);
    body.geometry.removeEventListener("dispose",onDispose);
    disposeTransient(mirror);
  }
  assert.deepEqual([bounds.size,bodies.size],[4,4]);
});

test("six awakening sightlines meet on the clipped firing line and retire at beam ignition",async()=>{
  const w=duel(0,20), [a]=w.f, cur=await loadRig("caster_a");
  cur.skillFx=buildSkillFx(); cur.palette=fighterPalette();
  cur.root.add(cur.skillFx.root);
  const m=a.ultimate.nextStage;
  a.startMove(m,a.axis,a.opponent);
  a.frame=m.startup_ticks-1;
  cur.root.rotation.y=Math.atan2(a.face.x,a.face.z);
  poseFighter(cur,a); placeGear(cur,a);
  placeSkillFx(cur,a,cur,w);
  const {sights,castRunes}=cur.skillFx;
  const pos=sights.geometry.attributes.position;
  const points=Array.from({length:pos.count},(_,i)=>cur.root.localToWorld(new Vector3().fromBufferAttribute(pos,i)));
  assert.equal(pos.count,12);
  assert.equal(new Set(points.filter((_,i)=>i%2===0).map(p=>p.toArray().join("/"))).size,6);
  assert.ok(points.filter((_,i)=>i%2).every(p=>p.distanceTo(a.opponent.pos.clone().add(v(0,1,0)))<1e-4));
  assert.ok(castRunes[0].material.isShaderMaterial && castRunes[0].geometry.userData.reusable);
  w.terrain.clip=(_p,_d,n)=>Math.min(n,3);
  placeSkillFx(cur,a,cur,w);
  for(let i=0;i<12;i+=2) assert.ok(new Vector3().fromBufferAttribute(pos,i).distanceTo(new Vector3().fromBufferAttribute(pos,i+1))<3.001);
  a.frame++;
  placeSkillFx(cur,a,cur,w);
  assert.ok(!sights.visible && !castRunes.some(r=>r.visible));
  disposeTransient(cur.skillFx.root);
});

test("all twelve Selene accents drive distinct grounded and airborne poses with exact hitstop",()=>{
  const {moves}=data.roster.caster_a;
  const all=[...Object.values(moves),moves.charge_shot.branch,moves.sub_shot.branch,...moves.sub_shot.extraBranches,moves.special_melee.branch];
  for(const m of all) {
    const frame=m.startup_ticks*.42, phase=actionPhase(m,frame), score=scoreFor("caster_a",m);
    const stroke=rig=>sequenceAt(score,m,frame,phase,0,rig);
    assert.notEqual(stroke("caster_a").ribPitch,stroke("unaccented").ribPitch);
  }
  const temp=mkdtempSync(join(tmpdir(),"selene-rig-"));
  try {
    const out=join(temp,"audit.json");
    execFileSync(process.execPath,[fileURLToPath(new URL("../scripts/audit-character-rsi.mjs",import.meta.url)),
      "--fighter","caster_a","--out",out]);
    const {kit,motion}=JSON.parse(readFileSync(out)).forms.caster_a;
    assert.equal(kit.accents.reachableCount,12);
    assert.ok(motion.maxBoneError<=.001);
    assert.ok(motion.holdComparisons>0 && motion.maxHoldDrift===0);
    assert.ok(motion.headGazeErrorDeg.median<=5 && motion.headGazeErrorDeg.p95<1);
    // Same twelve-pose, 66-pair protocol as the pre-Wave 4 capture.
    for(const [env,min,median] of [["ground",18.075,34.480],["air",15.413,30.828]]) {
      const d=motion.poseDistinctness[env];
      assert.ok(d.pairs===66 && d.min>min && d.median>median);
      assert.ok(d.branchComparisons===54 && d.closestBranchPair.distance>10);
    }
  } finally { rmSync(temp,{recursive:true,force:true}); }
});

function until(w,predicate,input={}) {
  for (let i=0;i<180 && !predicate();i++) w.tick([input,{}]);
  assert.ok(predicate(),"timed out on match tick "+w.frame);
}
function cameraAt(w,a,owner=a,models=w.f.map(()=>({}))) {
  const seat={slot:owner.slot,actionCam:createActionCamera(),camera:new PerspectiveCamera(46,1.6,.1,160),look:v()};
  seat.camera.position.copy(a.pos).add(v(-4,2,0));
  const view={actionCameraEnabled:true,reducedMotion:{matches:false},models,clip:(_p,_d,n)=>n};
  sampleActionCamera(seat,a,a.opponent,1/60,w.frame,true,w.f,view);
  assert.ok(Math.abs(seat.actionCam.roll)<=3.5*Math.PI/180);
  return seat.actionCam.mode;
}

test("release leaves a world-space nova and four prism ports on a single mark as Selene glides six metres",()=>{
  const w=duel(0,19), [a,b]=w.f, m=a.kit.special_melee;
  assert.deepEqual([a.def.hp_max,a.def.cost,Object.keys(a.kit).length],[1680,2000,8]);
  assert.equal(Object.values(data.roster).reduce((n,d)=>n+Object.keys(d.moves).length+Object.keys(d.mecha).length,0),128);
  w.tick([{press:["special_melee"]}]);
  until(w,()=>w.events.some(e=>e.type==="moveRelease"));
  const event=w.events.find(e=>e.type==="moveRelease");
  const releaseFrame=w.frame;
  const nova=seleneBurst(event), origin=nova.mesh.position.clone();
  assert.equal(nova.mesh.name,"PrismDeparture");
  const ports=w.weapons.filter(s=>s.type==="funnel");
  assert.equal(ports.length,4);
  const art=ports.map(s=>weaponArt(s));
  ticks(w,3);
  for (const [i,p] of ports.entries()) {
    placeWeapon(art[i],p);
    const sight=art[i].userData.sight;
    assert.ok(sight.visible && sight.geometry.userData.reusable);
    const tip=sight.localToWorld(v(0,0,1));
    assert.ok(tip.distanceTo(b.pos.clone().add(v(0,1,0)))<1e-6);
  }
  until(w,()=>a.frame===m.startup_ticks+m.active_ticks-1);
  assert.ok(Math.abs(a.pos.x+6)<.0001 && nova.mesh.position.equals(origin));
  assert.equal(w.weapons.some(s=>s.type==="bolt"),false);
  w.tick();
  assert.equal(w.frame-releaseFrame,12);
  const shots=w.weapons.filter(s=>s.type==="bolt");
  assert.equal(shots.length,4);
  assert.equal(new Set(shots.map(s=>s.pos.toArray().join("/"))).size,4);
  assert.ok(shots.every(s=>s.locked && s.speed===48 && s.dir.dot(b.pos.clone().add(v(0,1,0)).sub(s.pos).normalize())>.99999));
  for (const [i,p] of ports.entries()) {
    placeWeapon(art[i],p); assert.equal(art[i].userData.sight.visible,false);
    disposeTransient(art[i]);
  }
  until(w,()=>a.hitCount===4);
  assert.ok(b.hp<b.def.hp_max);
  until(w,()=>!w.weapons.length);
  disposeTransient(nova.mesh);
});

test("prism crossfire remembers broken and green marks, clips every sight and bolt at cover, and respects yellow lock",()=>{
  for (const obstacle of ["step","green","cover","yellow","unlock","switch"]) {
    const w=obstacle==="switch" ? new Match(data,["caster_a","dual_k","dual_k","dual_k"],
      {radius:80,P1Spawn:[0,0,0],EnemySpawn:[19,0,0]}) : duel(0,obstacle==="green" ? 36 : 19);
    const [a]=w.f,b=a.opponent;
    if (obstacle==="yellow") b.spawnGuard=180;
    if (obstacle==="cover") w.terrain.clip=(p,d,n)=>d.x>0 ? Math.min(n,Math.max(0,(8-p.x)/d.x)) : n;
    w.tick([{press:["special_melee"]}]);
    until(w,()=>w.weapons.some(s=>s.type==="funnel"));
    const ports=w.weapons.filter(s=>s.type==="funnel"), mark=ports[0].lastAim.clone();
    if (obstacle==="step") w.tick([{}, {z:1,press:["step"]}]);
    if (obstacle==="switch") w.cycleTarget(a);
    if (obstacle==="unlock") a.lock=false;
    if (!["cover","yellow"].includes(obstacle)) b.pos.z+=7;
    until(w,()=>w.weapons.some(s=>s.type==="bolt"));
    const shots=w.weapons.filter(s=>s.type==="bolt");
    assert.equal(shots.length,4);
    for (const s of shots) {
      assert.equal(s.locked,obstacle==="cover",obstacle);
      assert.ok(s.dir.dot(mark.clone().sub(s.pos).normalize())>.9999,obstacle);
    }
    if (obstacle==="cover") assert.ok(ports.every(s=>Math.abs(s.pos.x+s.dir.x*s.sightLength-8)<.0001));
    ticks(w,52);
    assert.equal(b.hp,b.def.hp_max,obstacle);
  }
});

test("aurora lance travels fourteen metres, cuts incoming guidance on release and keeps chase on a whiff",()=>{
  const w=duel(0,34),[a,b]=w.f, base=a.kit.special_melee, m=base.branch;
  dispatch(w,b,a,b.kit.main_shot);
  const shot=w.weapons.find(s=>s.type==="bolt");
  assert.ok(shot.locked);
  // The severed projectile still traverses its last firing lane.
  shot.pos.z+=4;
  w.tick([{x:1,press:["special_melee"]}]);
  assert.equal(a.move,m);
  assert.equal(m.variant,"auroraLance");
  const epoch=a.trackEpoch, course=[];
  for (let i=0;i<60 && a.frame<m.startup_ticks+m.active_ticks-1;i++) {
    assert.equal(a.move,m);
    assert.equal(cameraAt(w,a),null);
    w.tick();
    if (a.frame===m.startup_ticks) {
      assert.equal(a.trackEpoch,epoch+1);
      assert.equal(shot.locked,false);
      assert.equal(a.ammo.special_melee.n,0);
      assert.equal(a.available("special_melee",base),false);
      assert.equal(a.available("special_melee",m),false);
    }
    course.push(a.pos.clone());
  }
  assert.equal(a.struckAt.size,0);
  assert.ok(Math.abs(a.pos.x-14)<.0001 && Math.abs(a.pos.z)<.0001);
  assert.ok(Math.max(...course.map(p=>p.y))>.75);
  assert.ok(Math.min(...course.map(p=>p.z))<-.4 && Math.max(...course.map(p=>p.z))>.4);
  assert.equal(cameraAt(w,a),null);
  w.tick([{releaseShot:true}]);
  assert.equal(a.move,a.kit.main_shot,"late whiff cancel");
});

test("a real lance hit launches and accepts each shooting cancel through hitstop, with self-only clash framing",()=>{
  for (const route of ["sub_shot","special_shot","main_shot"]) {
    const w=duel(0,10),[a,b]=w.f;
    w.tick([{x:1,press:["special_melee"]}]);
    const lance=a.move;
    until(w,()=>a.struckAt.has(b.slot));
    assert.ok(b.stun && !b.ground && b.vel.y>0 && a.stop>0);
    assert.equal(cameraAt(w,a),"clashCloseup");
    assert.equal(cameraAt(w,b),null);
    const impact=seleneBurst(w.events.find(e=>e.type==="hit"));
    assert.equal(impact.shards.children.length,12);
    disposeTransient(impact.mesh);
    w.tick([route==="main_shot" ? {releaseShot:true} : {press:[route]}]);
    until(w,()=>a.move!==lance);
    assert.equal(a.canceledMove,lance);
    assert.equal(a.move,a.kit[route]);
    assert.equal(a.ammo.special_melee.n,0);
  }
});

test("a mirrored pilot's impact or a spectator seat cannot confirm either Selene clash",()=>{
  const w=new Match(data,Array(4).fill("caster_a"),{radius:80,P1Spawn:[0,0,0],EnemySpawn:[10,0,0]});
  const [a,b,ally]=w.f;
  for (const m of [a.kit.special_melee.branch,a.kit.melee.branches.front.nextMelee.nextMelee]) {
    a.startMove(m,a.axis,b); a.frame=m.startup_ticks;
    const models=w.f.map(()=>({}));
    models[b.slot].impact={attackerSlot:ally.slot,move:m,delivery:"contact",frame:w.frame};
    assert.equal(cameraAt(w,a,a,models),null);
    models[b.slot].impact.attackerSlot=a.slot;
    assert.equal(cameraAt(w,a,a,models),null,"stale impact from earlier use of the same move");
    a.struckAt.set(b.slot,a.frame);
    assert.equal(cameraAt(w,a,ally,models),null);
    assert.equal(cameraAt(w,a,a,models),"clashCloseup");
    models[a.slot].impact={attackerSlot:b.slot,move:m,delivery:"contact",frame:w.frame}; a.stop=3;
    assert.equal(cameraAt(w,a,a,models),null,"incoming contact");
    a.stop=0;
  }
});

test("Selene's staff routes reach each named beat and retire the meteor shards after the confirmed slam",()=>{
  for (const [axis,names] of [
    [{x:1},["点星杖","星盘升挑","天顶坠星"]],[{z:-1},["月轮绕杖","冰晶交旋","天顶坠星"]],
    [{z:1},["挑星引路","天顶坠星"]],[{x:-1},["落杖辞月"]],
  ]) {
    const w=duel(0,names.length===1 ? 2 : 4),[a,b]=w.f;
    w.tick([{...axis,press:["melee"]}]);
    for (const [index,name] of names.entries()) {
      const m=a.move;
      assert.equal(m.name,name);
      assert.equal(m.chainStep,index+1);
      assert.equal(cameraAt(w,a),null);
      until(w,()=>a.struckAt.has(b.slot));
      const hit=w.events.find(e=>e.type==="hit");
      if (m.staffBeat==="meteor") {
        assert.equal(cameraAt(w,a),"clashCloseup");
        const burst=seleneBurst(hit), state={fx:[burst]}, mat=burst.material;
        let disposed=0;
        mat.addEventListener("dispose",()=>disposed++);
        View.prototype.updateEffects.call(state,w.frame+4,1/60,0);
        assert.ok(state.fx.length && burst.ring.scale.x>.5);
        View.prototype.updateEffects.call(state,w.frame+burst.duration,1/60,0);
        assert.deepEqual([state.fx.length,disposed],[0,1]);
      } else if (m.staffBeat==="vault") {
        assert.ok(b.down && m.travel.distance===-3 && m.travel.roll);
      }
      if (index+1<names.length) {
        w.tick([{press:["melee"]}]); until(w,()=>a.move!==m);
      }
    }
    assert.ok(b.down && a.hitCount===names.length);
  }
});

test("Selene's CPU closes with four wings and follows the three-beat staff route at point blank",()=>{
  for (const distance of [12,2]) {
    const w=duel(0,distance),[a]=w.f,cpu=new Cpu(4,()=>1);
    w.tick([cpu.sample(w,a)]);
    if (distance===12) assert.equal(a.move?.variant,"auroraLance");
    else {
      assert.equal(a.move?.meleeBranch,"front");
      for (let i=0;i<145 && a.hitCount<3;i++) w.tick([cpu.sample(w,a)]);
      assert.equal(a.move?.staffBeat,"meteor");
      assert.equal(a.hitCount,3);
    }
  }
});

test("each crystal cast shares geometry and owns its shader clock, including the four-bit lance halo",()=>{
  const w=duel(0,12),[a]=w.f,root=new Group(),staff=new Group(),fx={root:new Group()};
  root.add(staff,fx.root);
  a.startMove(a.kit.special_melee.branch,a.axis,a.opponent); a.frame=a.move.startup_ticks;
  placeSeleneCast({root,gear:[{group:staff}],skillFx:fx},a);
  assert.equal(fx.auroraLance.userData.wing.children.length,4);
  for (const kind of ["auroraLance","prismWake","astrolabe","crossSpin"]) {
    const one=buildSeleneCast(kind),two=buildSeleneCast(kind);
    let disposed=0;
    one.traverse(n=>{if(n.geometry) assert.ok(n.geometry.userData.reusable);});
    assert.equal(one.children[0].geometry,two.children[0].geometry);
    assert.notEqual(one.children[0].material,two.children[0].material);
    one.children[0].material.addEventListener("dispose",()=>disposed++);
    disposeTransient(one); disposeTransient(two);
    assert.equal(disposed,1);
  }
  disposeTransient(root);
});

test("WebGL2 and forced WebGL1 compile the crystal kit and retire three mirror pairs at constant GPU counts",async()=>{
  const runs=await capture.checkSeleneMirrors();
  for (const [index,r] of runs.entries()) {
    assert.match(r.version,index ? /^WebGL 1/ : /^WebGL 2/);
    for (const key of ["webglErrors","shaderErrors","failedPrograms","pageErrors","consoleErrors"]) assert.equal(r[key],0);
    assert.equal(r.crystalResources.length,3);
    for (const row of r.crystalResources) {
      assert.deepEqual(row,r.crystalResources[0]);
      assert.ok(row.geometries>0 && row.materialsCreated>0);
      assert.equal(row.materialsRemaining,0);
    }
  }
});
