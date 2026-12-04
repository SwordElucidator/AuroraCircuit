import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Group, PerspectiveCamera, Quaternion } from "three";
import { Match, prepare, redReticle, v } from "../web/combat.js";
import capture from "../scripts/capture-character-rsi.cjs";
import { createActionCamera, sampleActionCamera } from "../web/action-camera.js";
import { Cpu } from "../web/ai.js";
import { advanceWeapons } from "../web/weapons.js";
import { selectSkill } from "../web/skill-travel.js";
import { skillCombatInfo } from "../web/armament-hud.js";
import { weaponArt, placeWeapon } from "../web/weapon-art.js";
import { metal, holoTech, crystalGlow } from "../web/projectile-surface.js";
import { buildImpact, triggerImpact } from "../web/hit-impact.js";
import { View, disposeTransient } from "../web/view.js";
import { ArenaTerrain } from "../web/arena-terrain.js";
import { frostSprintDepth } from "../web/yukino-fx.js";
import { loadRig } from "../scripts/character-rsi-rig.mjs";
import { placeGear } from "../web/held-gear.js";
import { poseFighter } from "../web/choreography.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const kit=data.roster.pyro_f.moves, twin=kit.special_shot.branch;
function duel(range=18,terrain={},ids=["pyro_f","dual_k"]) {
  return new Match(data,ids,{radius:90,P1Spawn:[0,0,0],EnemySpawn:[0,0,range]},terrain);
}
function until(w,predicate) {
  for(let i=0;i<240 && !predicate();i++) w.tick();
  assert.ok(predicate(),"condition missing on tick "+w.frame);
}
function roll(w,side=1) {
  w.tick([{x:side,press:["sub_shot"]}]);
  until(w,()=>w.weapons.some(s=>s.type==="frostDecoy"));
  return w.weapons.find(s=>s.type==="frostDecoy");
}
function burst(e) {
  const view={scene:new Group(),fx:[],models:[]};
  View.prototype.events.call(view,[e]);
  assert.equal(view.fx.length,1);
  return view.fx[0].mesh;
}
function shot(m) {
  return {type:"bolt",m,pos:v(0,1,0),dir:v(0,0,1),age:8,radius:1,index:0};
}

test("ground Boost submerges, spends boost and leaves a moving wake; attack, hit and ledges bring it back out",()=>{
  const held={boost:true}, dash={x:1,press:["boost"],held};
  for(const exit of ["release","attack","hit","ledge"]) {
    const w=duel(23,exit==="ledge" ? {height:p=>p.x<3 ? 4 : 0} : {}), [a,b]=w.f;
    if(exit==="ledge") a.pos.y=4;
    const boost=a.boost,epoch=a.trackEpoch,wakes=[];
    w.tick([dash]);
    for(let t=0;t<5;t++) {
      w.tick([{x:1,held}]);
      wakes.push(...w.events.filter(e=>e.type==="frostSprintWake"));
    }
    assert.equal(frostSprintDepth(a),1);
    assert.ok(a.ground && a.pos.x>1 && a.boost<boost && a.trackEpoch===epoch+1 && wakes.length);
    if(exit==="hit") {
      assert.ok(w.hit(b,a,b.kit.main_shot));
      assert.equal(frostSprintDepth(a),0);
    } else if(exit==="release") {
      until(w,()=>a.mobility!=="bd" && frostSprintDepth(a)===0);
    } else if(exit==="attack") {
      for(let t=0;t<25 && !a.move;t++) w.tick([{releaseShot:true,x:1,held}]);
      assert.equal(a.move,kit.main_shot);
      assert.equal(frostSprintDepth(a),0);
    } else {
      for(let t=0;t<24 && a.ground;t++) w.tick([{x:1,held}]);
      assert.ok(!a.ground && a.mobility==="coast" && frostSprintDepth(a)===0);
    }
  }
  const air=duel(),[a]=air.f;a.ground=false;a.pos.y=5;
  air.tick([dash]);
  assert.equal(a.mobility,"bd");
  assert.equal(frostSprintDepth(a),0);
});

test("snow wheel parks on contact for five cuts and a knockdown bloom, with a shared magazine and solid cover",()=>{
  for(const covered of [false,true]) {
    const terrain=new ArenaTerrain().setStage({cover:covered?[[0,12.5,8,1,5]]:[],crossings:[]});
    const w=duel(15,terrain),[a,b]=w.f;
    w.tick([{press:["special_shot"]}]);
    until(w,()=>w.weapons.some(s=>s.type==="frostTempest"));
    const storm=w.weapons[0], start=storm.pos.clone(), cuts=[], blooms=[];
    assert.equal(a.ammo.special_shot.n,0);assert.equal(a.available("special_shot",twin),false);
    for(let i=0;i<160 && w.weapons.includes(storm);i++) {
      w.tick();
      for(const e of w.events) {
        if(e.type==="hit" && e.move===storm.cut) cuts.push([w.frame,storm.pos.z]);
        if(e.type==="frostBloom") blooms.push(e);
      }
    }
    assert.equal(blooms.length,1);
    assert.ok(storm.pos.z>start.z+5);
    assert.equal(cuts.length,covered?0:5);
    if(covered) {
      assert.equal(b.hp,b.def.hp_max);
      assert.ok(Math.abs(storm.pos.z-12)<.001);
    } else {
      for(const [i,[frame,z]] of cuts.entries()) {
        assert.equal(frame,cuts[0][0]+i*8);
        assert.equal(z,cuts[0][1]);
      }
      assert.ok(b.down && b.hp<b.def.hp_max);
      assert.equal(blooms[0].pos.z,cuts[0][1]);
    }
  }
});

test("Snow Mist Step leaves a stationary decoy at release, uses one round and keeps its evasion",()=>{
  const w=duel(), [a,b]=w.f, origin=a.pos.clone(), epoch=a.trackEpoch;
  const decoy=roll(w);
  assert.deepEqual([a.frame,a.ammo.sub_shot.n,a.broken,a.trackEpoch-epoch],[4,1,60,1]);
  assert.deepEqual([decoy.armTicks,decoy.radius,decoy.lifetime],[14,2.2,120]);
  assert.deepEqual(kit.sub_shot.cancel_routes,["main_shot","special_melee","charge_shot"]);
  assert.match(skillCombatInfo(kit.sub_shot),/冰影替身伤害 45.*倒地值 20/);
  assert.ok(decoy.pos.equals(origin));
  until(w,()=>a.frame===18);
  assert.ok(decoy.pos.equals(origin) && Math.abs(a.pos.distanceTo(origin)-7)<1e-6);
  assert.equal(w.hit(b,a,b.kit.main_shot),false);
  w.tick();
  assert.equal(w.hit(b,a,b.kit.main_shot),true);
});

test("both sub inputs break lock for 60 ticks from release while their decoy can last 120",()=>{
  for (const [axis,move] of [[{},kit.sub_shot],[{z:1},kit.sub_shot.branch]]) {
    const w=duel(17), [a,b]=w.f;
    w.tick([{...axis,press:["sub_shot"]}]);
    assert.equal(a.move,move);
    until(w,()=>a.frame===move.startup_ticks-1);
    assert.equal(redReticle(b,a),true);
    assert.ok(!w.weapons.some(s=>s.type==="frostDecoy"));
    w.tick();
    const decoy=w.weapons.find(s=>s.type==="frostDecoy");
    assert.ok(decoy);
    for (let elapsed=0;elapsed<=60;elapsed++) {
      assert.ok(w.weapons.includes(decoy));
      assert.equal(redReticle(b,a),elapsed>=60);
      w.tick();
    }
    until(w,()=>!w.weapons.includes(decoy));
    assert.equal(decoy.age,120);
    assert.equal(redReticle(b,a),true);
  }
});

test("the slide and roll share two stocks, a 150-tick cooldown and a 300-tick reload per round",()=>{
  const w=duel(20), [a]=w.f;
  assert.equal(a.ammo.sub_shot.n,2);
  w.tick([{z:1,press:["sub_shot"]}]);
  assert.equal(a.move,kit.sub_shot.branch);
  until(w,()=>a.moveSpent);
  const released=w.frame;
  until(w,()=>w.frame===released+149);
  assert.equal(a.ammo.sub_shot.n,1);
  assert.equal(a.available("sub_shot"),false);
  w.tick([{press:["sub_shot"]}]);
  assert.equal(a.move,kit.sub_shot);
  until(w,()=>a.moveSpent);
  assert.equal(a.ammo.sub_shot.n,0);
  for (const stock of [1,2]) {
    while (w.frame<released+stock*300-1) w.tick();
    assert.equal(a.ammo.sub_shot.n,stock-1);
    w.tick();
    assert.equal(a.ammo.sub_shot.n,stock);
  }
});

test("the decoy gives fourteen ticks of warning, catches an approach at 2.2 metres, freezes and retires once",()=>{
  const w=duel(), [,b]=w.f, d=roll(w);
  b.pos.copy(d.pos);
  until(w,()=>d.age===d.armTicks);
  assert.equal(b.hp,b.def.hp_max);
  b.pos.z+=2.201;
  w.tick(); assert.ok(w.weapons.includes(d));
  b.pos.z=d.pos.z+2.2;
  w.tick();
  assert.deepEqual([b.def.hp_max-b.hp,b.dv,b.frozen,b.slow,b.stun],[45,20,140,.7,27]);
  assert.equal(w.events.filter(e=>e.delivery==="frostDecoy").length,1);
  assert.ok(w.events.some(e=>e.type==="frostDecoyBreak" && e.triggered));
  assert.ok(!w.weapons.includes(d));
  for(let i=0;i<130;i++) {
    w.tick(); assert.ok(!w.events.some(e=>e.type==="frostDecoyBreak" || e.delivery==="frostDecoy"));
  }
});

test("cover, protected frames and dead opponents leave an armed decoy available",()=>{
  // A vertical wall at z=1 clips the ray from the origin to the enemy's chest.
  const terrain={clip:(p,dir,length)=>dir.z>0 && p.z<1 ? Math.min(length,(1-p.z)/dir.z) : length};
  const w=duel(20,terrain,["pyro_f","pyro_f"]), [,b]=w.f, d=roll(w);
  until(w,()=>d.age===d.armTicks);
  b.pos.copy(d.pos); b.pos.z+=1.8;
  advanceWeapons(w); assert.ok(w.weapons.includes(d));
  b.pos.z=.8;
  for(const protection of ["dead","wake","spawnGuard","down","cloak"]) {
    b[protection]=1; advanceWeapons(w); b[protection]=0;
    assert.ok(w.weapons.includes(d),protection);
    assert.equal(b.hp,b.def.hp_max);
  }
  b.begin("sub_shot");
  for(const frame of [0,4,18]) {
    b.frame=frame; advanceWeapons(w);
    assert.ok(w.weapons.includes(d)); assert.equal(b.frozen,0);
  }
  b.frame=19; advanceWeapons(w);
  assert.ok(!w.weapons.includes(d)); assert.equal(b.frozen,140);
});

test("a mist burst hits each visible opponent once in doubles and leaves the ally untouched",()=>{
  const w=duel(18,{},["pyro_f","dual_k","caster_a","polearm_z"]);
  const [a,b,ally,c]=w.f, d=roll(w);
  for(const actor of [b,ally,c]) actor.pos.copy(d.pos);
  until(w,()=>!w.weapons.includes(d));
  assert.deepEqual(w.events.filter(e=>e.type==="hit").map(e=>e.a),[b,c]);
  assert.equal(ally.frozen,0); assert.equal(a.frozen,0);
  assert.equal(w.events.filter(e=>e.type==="frostDecoyBreak").length,1);
});

test("an untouched decoy shatters visually on tick 120 and releases only its owned resources",()=>{
  const w=duel(), [,b]=w.f, d=roll(w);
  const a=weaponArt(d), copy=weaponArt(d);
  for(const [i,n] of a.children.entries()) {
    assert.equal(n.geometry,copy.children[i].geometry); assert.ok(n.geometry.userData.reusable);
    assert.equal(n.material,copy.children[i].material); assert.ok(n.material.userData.reusable);
  }
  assert.ok(a.children[0].material.isShaderMaterial && a.children[0].material.transparent);
  placeWeapon(a,d); const turn=a.userData.aura.rotation.y;
  until(w,()=>d.age===119); placeWeapon(a,d);
  assert.notEqual(a.userData.aura.rotation.y,turn);
  w.tick(); assert.ok(!w.weapons.includes(d));
  assert.equal(b.frozen,0);
  const e=w.events.find(e=>e.type==="frostDecoyBreak");
  assert.equal(e.triggered,false);
  const nova=burst(e);
  assert.ok(nova.getObjectByName("diamonds") && nova.getObjectByName("mist"));
  let released=0;
  for(const n of nova.children) n.material.addEventListener("dispose",()=>released++);
  disposeTransient(nova); disposeTransient(a); disposeTransient(copy);
  assert.equal(released,nova.children.length);
});

test("only lock-relative side input selects Twin Frost Kunai and uses the neutral magazine",()=>{
  const w=duel(), [a]=w.f;
  a.face.set(1,0,0);
  for(const x of [-1,1]) assert.equal(selectSkill(kit.special_shot,a,v(x,0,0)),twin);
  for(const axis of [v(),v(0,0,1),v(0,0,-1),v(.45,0,0),v(.6,0,.6)])
    assert.equal(selectSkill(kit.special_shot,a,axis),kit.special_shot);
  assert.equal(twin.name,"双霜穿刺");
  assert.deepEqual([twin.startup_ticks,twin.active_ticks,twin.recovery_ticks],[17,6,32]);
  assert.deepEqual(twin.cancel_routes,["sub_shot","special_melee"]);
  w.tick([{x:1,press:["special_shot"]}]);
  assert.equal(a.move,twin); assert.equal(a.ammo.special_shot.n,1);
  until(w,()=>a.moveSpent); assert.equal(a.ammo.special_shot.n,0);
  assert.equal(a.available("special_shot",kit.special_shot),false);
  assert.equal(a.available("special_shot",twin),false);
});

test("two kunai spread eleven degrees, converge under guidance and shatter on the second contact",()=>{
  const w=duel(20), [a,b]=w.f, fires=[], hits=[], launches=[];
  w.tick([{x:-1,press:["special_shot"]}]);
  const seen=new Set();
  for(let i=0;i<100;i++) {
    w.tick();
    for(const e of w.events) {
      if(e.type==="fire") fires.push(e);
      if(e.type==="hit") hits.push(e);
    }
    for(const s of w.weapons) if(s.type==="bolt" && !seen.has(s)) {
      seen.add(s); launches.push({s,direction:s.dir.clone()});
    }
  }
  assert.equal(fires.length,2); assert.equal(fires[1].frame-fires[0].frame,4);
  assert.equal(twin.burst_spread_angle_deg,11);
  for(const {s,direction} of launches) {
    assert.deepEqual([s.speed,s.turnRate,s.locked],[44,1.15,true]);
    assert.ok((s.index ? 1 : -1)*direction.x>0);
    assert.ok(Math.abs(s.dir.x)<Math.abs(direction.x));
  }
  assert.equal(launches.length,2);
  assert.deepEqual(hits.map(e=>[e.damage,!!e.shatter]),[[78,false],
    [Math.ceil(78*(100-twin.damage_correction_per_hit_pct)/100*1.55),true]]);
  assert.ok(hits.every(e=>e.move===twin && e.attacker===a && e.a===b));
  assert.deepEqual([twin.down_value,twin.freeze_speed_mult,twin.freeze_duration_ticks],[40,.7,200]);
});

test("blink connects from main and buffers either shatter or escape through contact hitstop",()=>{
  const main=duel(12), [pilot]=main.f;
  main.tick([{releaseShot:true}]);
  until(main,()=>pilot.frame===kit.main_shot.cancel_window_start);
  main.tick([{press:["special_melee"]}]);
  assert.equal(pilot.canceledMove,kit.main_shot); assert.equal(pilot.move,kit.special_melee);
  assert.deepEqual(kit.main_shot.cancel_routes,["sub_shot","special_shot","special_melee"]);
  assert.deepEqual(kit.special_melee.cancel_routes,["special_shot","sub_shot"]);
  for(const [route,move] of [["special_shot",twin],["sub_shot",kit.sub_shot]]) {
    const w=duel(12), [a,b]=w.f;
    w.tick([{press:["special_melee"]}]);
    until(w,()=>a.confirmedMelee() && a.stop>0);
    assert.ok(b.frozen);
    w.tick([{x:1,press:[route]}]);
    until(w,()=>a.move!==kit.special_melee);
    assert.equal(a.move,move); assert.equal(a.canceledFrame,kit.special_melee.cancel_window_start);
    if(move===twin) until(w,()=>w.events.some(e=>e.shatter && e.move===twin));
    else until(w,()=>w.weapons.some(s=>s.type==="frostDecoy"));
  }
  const end=kit.special_melee.cancel_window_end;
  for(const frame of [end-1,end]) {
    const w=duel(60), [a]=w.f;
    w.tick([{press:["special_melee"]}]); until(w,()=>a.frame===frame);
    w.tick([{press:["sub_shot"]}]); assert.equal(a.move,frame<end ? kit.sub_shot : kit.special_melee);
  }
});

test("Expert Yukino catches lateral movement, feints a melee entry and converts a frozen blink",()=>{
  const scenarios=[
    [18,(a,b)=>{b.vel.x=5;},twin],
    [4,(a,b)=>{b.begin("melee");},kit.sub_shot],
    [14,(a,b)=>{a.begin("special_melee");},twin],
    [14,(a,b)=>{a.ammo.special_shot.n=0;a.begin("special_melee");},kit.sub_shot],
  ];
  for(const [range,setup,expected] of scenarios) {
    const w=duel(range), [a,b]=w.f, cpu=new Cpu(3,()=>.99);
    setup(a,b);
    for(let t=0;t<90 && a.move!==expected;t++) w.tick([cpu.sample(w,a)]);
    assert.equal(a.move,expected);
    if(expected===kit.sub_shot) until(w,()=>w.weapons.some(s=>s.type==="frostDecoy"));
  }
});

test("the exit mirror follows the resolved warp in all eight directions",()=>{
  const bearings=new Set();
  for(const x of [-1,0,1]) for(const z of [-1,0,1]) {
    if(!x && !z) continue;
    const w=duel(12), [a,b]=w.f;
    // Back now selects the vault. Exercise that bearing on the blink itself.
    if (!x && z===-1) a.begin("special_melee",kit.special_melee,v(x,0,z));
    else w.tick([{x,z,press:["special_melee"]}]);
    until(w,()=>w.events.some(e=>e.type==="warp"));
    const warp=w.events.find(e=>e.type==="warp"), fx=burst(warp);
    assert.ok(warp.end.equals(a.pos));
    const offset=warp.end.clone().sub(b.pos).normalize();
    assert.ok(offset.dot(v(x,0,z).normalize())>.999);
    bearings.add(offset.toArray().join(","));
    assert.ok(fx.position.equals(warp.end.clone().add(v(0,1,0))));
    assert.equal(fx.children.filter(n=>n.name==="prism").length,2);
    disposeTransient(fx);
  }
  assert.equal(bearings.size,8);
});

test("the snow wheel sweeps sideways, the awakening lance rises overhead and twin kunai open both wrists wide",async()=>{
  const w=duel(), [a,b]=w.f, cur=await loadRig("pyro_f");
  function release(m,t) {
    a.startMove(m,a.axis,b); a.frame=m.startup_ticks+t; poseFighter(cur,a);
    const [right,left]=[1,5].map(i=>cur.rig.limbs[i].tip.getWorldPosition(v()));
    return {height:right.y-cur.rig.head.getWorldPosition(v()).y,width:Math.abs(right.x-left.x),rightX:right.x};
  }
  const wheel=release(kit.special_shot,0), high=release(a.ultimate.nextStage,0);
  const first=release(twin,0), second=release(twin,twin.burst_interval_ticks);
  assert.ok(Math.abs(wheel.height)<.15 && wheel.rightX<-.55);
  assert.ok(high.height>.24 && first.height<0);
  assert.ok(first.width>high.width+.35 && second.width>first.width+.05);
});

test("Yukino's three cached projectile bodies have distinct geometry, finishes and independent wakes",()=>{
  const meshes=[kit.main_shot,twin,kit.charge_shot].map(m=>weaponArt(shot(m)));
  assert.equal(new Set(meshes.map(o=>o.children[0].geometry)).size,3);
  for(const [i,m] of [kit.main_shot,twin,kit.special_shot].entries()) {
    const o=meshes[i], copy=weaponArt(shot(m)), blade=o.children[0], dust=o.userData.particles;
    assert.equal(copy.children[0].geometry,blade.geometry); assert.ok(blade.geometry.userData.reusable);
    assert.ok(blade.material.userData.reusable);
    const finishes=new Set(blade.geometry.attributes.finish.array);
    assert.ok(finishes.has(crystalGlow) && finishes.has(i===1 ? holoTech : metal));
    const u=dust.material.uniforms;
    assert.deepEqual([u.family.value,u.secondaryFamily.value],[0,i ? 3 : -1]);
    assert.equal(u.spiral.value>0,i===2); assert.ok(u.coreColor.value.g>u.dye.value.g);
    if(i===2) assert.ok(o.children[1].material.fragmentShader.includes("refract("));
    assert.notEqual(copy.userData.particles.material,dust.material);
    let released=0; dust.material.addEventListener("dispose",()=>released++);
    disposeTransient(copy); disposeTransient(o); assert.equal(released,1);
  }
});

test("only a successful Yukino frozen bonus produces the prism nova and bypasses ordinary shot throttling",()=>{
  const w=duel(), [a,b]=w.f;
  w.hit(a,b,twin); const plain=w.events.at(-1);
  w.hit(a,b,twin); const shatter=w.events.at(-1);
  assert.equal(plain.shatter,undefined); assert.equal(shatter.shatter,true);
  const fx=buildImpact(); triggerImpact(fx,plain,0); triggerImpact(fx,shatter,3);
  assert.equal(fx.frame,3); assert.equal(fx.element,"frost"); assert.equal(fx.sparks.count,14);
  assert.ok(burst(shatter).getObjectByName("diamonds"));
  const other=duel(18,{},["dual_k","pyro_f"]), [attacker,victim]=other.f;
  victim.frozen=50; other.hit(attacker,victim,twin); assert.equal(other.events.at(-1).shatter,undefined);
  victim.wake=12; other.events=[]; assert.equal(other.hit(attacker,victim,twin),false);
  assert.deepEqual(other.events,[]);
});

test("Snow Burial releases both mirror bursts from a double press and shatters with the ending lance",()=>{
  const w=duel(15), [a]=w.f, button={held:{awaken:true}};
  a.aw=a.def.awaken_max; w.tick([button]);
  while(w.burstCutIn?.remaining) w.tick([button]);
  w.tick(); w.tick([button]);
  assert.equal(a.move.ultimateName,"雪葬破晶");
  const releases=[], hits=[];
  for(let i=0;i<180;i++) {
    w.tick();
    for(const e of w.events) {
      if(e.type==="moveRelease") {
        const fx=burst(e); assert.ok(fx.getObjectByName("prism"));
        releases.push([e.move.move_id,fx.children.length]);
        disposeTransient(fx);
      }
      if(e.shatter) hits.push(e);
    }
  }
  assert.deepEqual(releases,[["charge_shot",3],["special_shot",5]]);
  assert.equal(hits.length,1); assert.equal(hits[0].move,a.ultimate.nextStage);
  assert.equal(a.move,null); assert.ok(a.ultimateUsed);
});

test("raising either arm moves its sleeve without pulling the hanging locks apart",async()=>{
  const {root,model}=await loadRig("pyro_f");
  const mesh=model.getObjectByProperty("isSkinnedMesh",true);
  const pos=mesh.geometry.attributes.position;
  const locks=[], sleeves={Left:[],Right:[]};
  root.updateMatrixWorld(true);
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    // On the V2 bind mesh the long locks fall behind the jacket, and the
    // sleeves cross the elbow with both arms angled down from the shoulders.
    if(y>1.05 && y<1.20 && z<-.155) locks.push([i,mesh.getVertexPosition(i,v())]);
    if(y>.99 && y<1.07 && Math.abs(x)>.19 && Math.abs(x)<.27 && Math.abs(z)<.04)
      sleeves[x>0?"Left":"Right"].push([i,mesh.getVertexPosition(i,v())]);
  }
  assert.ok(locks.length>1000);
  for(const side of ["Left","Right"]) {
    const shoulder=model.getObjectByName(side+"Shoulder"), rest=shoulder.quaternion.clone();
    shoulder.rotateZ(.8);
    root.updateMatrixWorld(true);
    const current=v();
    const delta=([index,old])=>mesh.getVertexPosition(index,current).distanceTo(old);
    assert.ok(sleeves[side].length>100 && sleeves[side].every(sample=>delta(sample)>.04));
    assert.ok(locks.every(sample=>delta(sample)<.001));
    shoulder.quaternion.copy(rest);
  }
});

test("Frostblade plants level ankles and keeps the upper-body mesh together through a strafe",async()=>{
  const cur=await loadRig("pyro_f"),mesh=cur.model.getObjectByProperty("isSkinnedMesh",true);
  const [left,right]=cur.rig.ankleBind;
  assert.ok(Math.abs(left.y-right.y)<.001);
  for(let i=0;i<2;i++) assert.ok(Math.abs(cur.rig.legLengths[0][i]-cur.rig.legLengths[1][i])<.001);

  const {index,attributes:{position}}=mesh.geometry, edges=[],a=v(),b=v();
  cur.root.updateMatrixWorld(true);
  const scale=mesh.getWorldScale(v()).x;
  const length=(i,j)=>mesh.getVertexPosition(i,a).distanceTo(mesh.getVertexPosition(j,b))*scale;
  // Sample actual triangle edges across both sleeves, collar, and hanging hair.
  for(let at=0;at<index.count;at+=3*17){
    const i=index.getX(at),j=index.getX(at+1);
    if([i,j].every(k=>position.getY(k)>.80 && position.getY(k)<1.38)) edges.push([i,j,length(i,j)]);
  }
  assert.ok(edges.length>1000);
  const w=duel(8),pilot=w.f[0];
  for(const [ticks,input] of [[15,{}],[19,{x:1}]]){
    for(let i=0;i<ticks;i++) w.tick([input,{}]);
    cur.root.position.copy(pilot.pos);
    poseFighter(cur,pilot);
    cur.root.updateMatrixWorld(true);
    const stretch=edges.map(([i,j,rest])=>length(i,j)-rest).sort((x,y)=>x-y);
    assert.ok(stretch[Math.floor(.999*stretch.length)]<.015,"upper-body edges stretch out of the silhouette");
  }
});

test("the airborne idle neck stops at the collar when the lock passes underneath",async()=>{
  const cur=await loadRig("pyro_f"),w=duel(1),[pilot,enemy]=w.f;
  pilot.ground=false;pilot.pos.y=8;pilot.lock=true;
  cur.root.position.copy(pilot.pos);poseFighter(cur,pilot);
  const rig=cur.rig,head=rig.head.getWorldPosition(v());
  const toChest=rig.neck.parent.getWorldQuaternion(new Quaternion()).multiply(rig.collarRestInverse).invert();
  const target=enemy.pos.clone().add(v(0,1,0)).sub(head).normalize().applyQuaternion(toChest);
  const gaze=rig.headfront.getWorldPosition(v()).sub(head).normalize().applyQuaternion(toChest);
  assert.ok(target.y<-.85);
  assert.ok(gaze.z>0 && gaze.y>-.57 && gaze.y<-.45);
});

test("a lock circling behind Yukishiro turns the shoulders without reversing the head",async()=>{
  const cur=await loadRig("pyro_f"),w=duel(),[pilot,enemy]=w.f,rig=cur.rig;
  const previous=v(),collar=new Quaternion();
  for(let degrees=0;degrees<=360;degrees+=3){
    const angle=degrees*Math.PI/180;
    enemy.pos.set(5*Math.sin(angle),0,5*Math.cos(angle));
    poseFighter(cur,pilot);
    const head=rig.head.getWorldPosition(v());
    const forward=rig.headfront.getWorldPosition(v()).sub(head).normalize();
    rig.neck.parent.getWorldQuaternion(collar).multiply(rig.collarRestInverse);
    const local=forward.clone().applyQuaternion(collar.clone().invert());
    assert.ok(local.z>0 && Math.abs(Math.atan2(local.x,local.z))<1.23);
    if(degrees) assert.ok(forward.angleTo(previous)<.18,"neck snapped at "+degrees+" degrees");
    if(degrees===60) assert.ok(v(0,0,1).applyQuaternion(collar).x>.15,"shoulders share the glance");
    previous.copy(forward);
  }
});

test("both lateral rolls invert through the shoulder and recover upright facing the original lock",async()=>{
  const cur=await loadRig("pyro_f");
  for(const side of [-1,1]) {
    const w=duel(), [a]=w.f, face=a.face.clone();
    const sample=()=>{
      cur.root.position.copy(a.pos); poseFighter(cur,a);
      return cur.rig.head.getWorldPosition(v()).sub(cur.rig.hips.getWorldPosition(v())).normalize();
    };
    const start=sample();
    w.tick([{x:side,press:["sub_shot"]}]);
    let lowest=1;
    while(a.frame<kit.sub_shot.startup_ticks+kit.sub_shot.active_ticks+4) {
      w.tick([{x:side}]); lowest=Math.min(lowest,sample().y);
    }
    assert.ok(lowest<-.8 && start.dot(sample())>.9); assert.ok(face.dot(a.face)>.99);
  }
});

test("the live rig audit reaches every authored accent with submillimetre bones and exact hitstop holds",()=>{
  const dir=mkdtempSync(join(tmpdir(),"yukino-rsi-"));
  try {
    const out=join(dir,"audit.json");
    execFileSync(process.execPath,[fileURLToPath(new URL("../scripts/audit-character-rsi.mjs",import.meta.url)),
      "--fighter","pyro_f","--out",out]);
    const audit=JSON.parse(readFileSync(out));
    const {kit:report,motion}=audit.forms.pyro_f;
    assert.equal(report.baseMoves,8);
    assert.equal(Object.values(data.roster).reduce((sum,d)=>sum+Object.keys(d.moves).length+Object.keys(d.mecha).length,0),128);
    assert.deepEqual([data.roster.pyro_f.cost,data.roster.pyro_f.hp_max],[2000,1580]);
    assert.deepEqual(audit.vfx.particleOnly,[]);
    assert.ok(motion.frontalGazeErrorDeg.samples>100 && motion.frontalGazeErrorDeg.p95<1);
    assert.ok(report.accents.reachableCount>=12);
    assert.deepEqual(new Set(report.accents.reachable),new Set([...Object.keys(kit),"twinKunai","frostFanVault","frostSlideCut","front","left","right","finish"]));
    assert.ok(motion.maxBoneError<=.001 && motion.holdComparisons>0);
    assert.equal(motion.maxHoldDrift,0);
    assert.ok(motion.activeNonRollGazeDeg.median<14 && motion.activeNonRollGazeDeg.p95<138);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

const fan=kit.special_melee.branch, slide=kit.sub_shot.branch;

test("back vault severs a live track at lift-off, inverts, and throws a fixed five-kunai downward fan",async()=>{
  const w=duel(19), [a,b]=w.f, cur=await loadRig("pyro_f");
  b.begin("main_shot");
  until(w,()=>w.weapons.some(s=>s.type==="bolt" && s.locked));
  const incoming=w.weapons.find(s=>s.locked), epoch=a.trackEpoch, origin=a.pos.clone();
  w.tick([{z:-1,press:["special_melee"]}]);
  assert.equal(a.move,fan);
  assert.deepEqual([fan.startup_ticks,fan.active_ticks,fan.recovery_ticks,fan.cancel_window_start,fan.cancel_window_end],[5,24,24,23,53]);
  assert.deepEqual(fan.travel,{start:.65,end:.18,height:3.3,roll:true});
  until(w,()=>a.frame===fan.startup_ticks-1);
  assert.equal(a.trackEpoch,epoch); assert.ok(incoming.locked);
  w.tick();
  assert.equal(a.trackEpoch,epoch+1); assert.equal(a.broken,0); assert.equal(incoming.locked,false);
  assert.ok(a.pos.y>origin.y && a.pos.z<origin.z);
  assert.equal(a.ammo.special_melee.cd,kit.special_melee.cooldown_ticks);
  assert.ok(!a.available("special_melee",fan) && !a.available("special_melee",kit.special_melee));
  let peak=0, tilt=1;
  const launches=[];
  while(a.move===fan && a.frame<fan.startup_ticks+fan.active_ticks-1) {
    w.tick(); cur.root.position.copy(a.pos); poseFighter(cur,a);
    peak=Math.max(peak,a.pos.y);
    tilt=Math.min(tilt,cur.rig.head.getWorldPosition(v()).sub(cur.rig.hips.getWorldPosition(v())).normalize().y);
    if (!w.events.some(e=>e.type==="fire" && e.move===fan)) continue;
    assert.equal(a.frame,17); assert.ok(a.pos.y>3);
    const bolts=w.weapons.filter(s=>s.type==="bolt" && s.m===fan);
    assert.equal(bolts.length,5);
    for (const bolt of bolts) {
      const art=weaponArt(bolt);
      assert.equal(art.userData.shape,"forkedKunai");
      assert.ok(art.children[0].isMesh && art.children[0].geometry.userData.reusable);
      disposeTransient(art);
      assert.ok(bolt.dir.y<0);
      launches.push(Math.atan2(bolt.dir.x,bolt.dir.z)*180/Math.PI);
    }
  }
  assert.deepEqual(launches.map(Math.round),[-20,-10,0,10,20]);
  assert.ok(Math.abs(peak-3.3)<.01 && tilt<-.8);
  assert.ok(Math.abs(a.pos.z-origin.z+6.4)<1e-6 && a.ground);
});

test("vault links on descent and in recovery into special shot or a charged trigger release",()=>{
  for (const [route,frame] of [["charge_shot",23],["special_shot",23],["special_shot",29]]) {
    const w=duel(40), [a]=w.f, held={main_shot:route==="charge_shot"};
    if (held.main_shot) for (let i=0;i<60;i++) w.tick([{held}]);
    w.tick([{z:-1,press:["special_melee"],held}]);
    for(let t=0;t<80 && a.move===fan && a.frame<frame;t++) w.tick([{held}]);
    assert.equal(a.frame,frame);
    w.tick([route==="charge_shot" ? {releaseShot:true} : {press:[route]}]);
    assert.equal(a.move,kit[route]); assert.equal(a.canceledMove,fan);
    assert.equal(a.canceledFrame,frame);
    assert.equal(a.available("special_melee"),false);
  }
  const w=duel(), [a]=w.f;
  a.begin("special_melee"); until(w,()=>a.moveSpent);
  assert.equal(a.available("special_melee",fan),false);
});

test("only front sub slides 8.2 metres, breaks guidance and strikes upward at the end of its ice wake",()=>{
  for (const axis of [{},{x:1},{x:-1},{z:-1},{x:1,z:1}]) {
    const w=duel(), [a]=w.f;
    w.tick([{...axis,press:["sub_shot"]}]);
    assert.equal(a.move,kit.sub_shot);
    until(w,()=>w.weapons.some(s=>s.type==="frostDecoy"));
  }
  const w=duel(9,{},["pyro_f","dual_k","pyro_f","dual_k"]), [a,b,ally,crossfire]=w.f;
  const origin=a.pos.clone(), wakes=[];
  ally.pos.x=40;
  crossfire.pos.copy(origin).add(v(18,0,0)); crossfire.opponent=a;
  crossfire.begin("main_shot"); until(w,()=>w.weapons.some(s=>s.type==="bolt" && s.locked));
  const inbound=w.weapons.find(s=>s.locked), epoch=a.trackEpoch;
  w.tick([{z:1,press:["sub_shot"]}]); assert.equal(a.move,slide);
  assert.deepEqual([slide.startup_ticks,slide.active_ticks,slide.recovery_ticks,slide.cancel_window_start,slide.cancel_window_end],[6,16,26,20,47]);
  until(w,()=>a.frame===slide.startup_ticks-1);
  assert.ok(inbound.locked); assert.equal(a.ammo.sub_shot.n,2);
  w.tick(); assert.equal(a.ammo.sub_shot.n,1); assert.equal(inbound.locked,false);
  assert.equal(a.trackEpoch,epoch+1); assert.equal(a.broken,60);
  const decoys=w.weapons.filter(s=>s.type==="frostDecoy");
  assert.equal(decoys.length,1);
  assert.ok(decoys[0].pos.equals(origin));
  while(a.move===slide && a.frame<slide.startup_ticks+slide.active_ticks-1) {
    wakes.push(...w.events.filter(e=>e.type==="frostWake"));
    assert.ok(decoys[0].pos.equals(origin));
    if (a.frame<slide.startup_ticks+slide.impactTick) assert.equal(b.hp,b.def.hp_max);
    if (w.events.some(e=>e.type==="hit" && e.move===slide)) {
      assert.equal(a.frame,18); assert.ok(b.frozen && b.vel.y>0 && !b.ground);
    }
    w.tick();
  }
  assert.equal(a.hitCount,1); assert.ok(b.frozen && !b.ground);
  assert.ok(Math.abs(a.pos.z-origin.z-8.2)<1e-6 && a.pos.y===0);
  assert.ok(wakes.length>=5 && wakes.every((e,i)=>!i || e.pos.z>wakes[i-1].pos.z));
  crossfire.pos.copy(origin);
  w.tick();
  assert.equal(crossfire.def.hp_max-crossfire.hp,45);
  assert.ok(crossfire.frozen && crossfire.ground);
  assert.ok(!w.weapons.includes(decoys[0]));
  a.ammo.sub_shot.n=0;
  assert.ok(!a.available("sub_shot",slide) && !a.available("sub_shot",kit.sub_shot));
});

test("slide buffers both links in hitstop and also links from late active on a miss",()=>{
  for (const range of [9,30]) for (const route of ["melee","special_melee"]) {
    const w=duel(range), [a]=w.f;
    w.tick([{z:1,press:["sub_shot"]}]);
    until(w,()=>range===9 ? a.confirmedMelee() && a.stop : a.frame===slide.cancel_window_start);
    const frame=a.frame;
    w.tick([{press:[route]}]);
    until(w,()=>a.move!==slide);
    assert.equal(a.canceledMove,slide); assert.equal(a.canceledFrame,frame);
    assert.equal(a.move,kit[route]);
  }
});

test("both mirror sites, the three timed cuts, vault ring, sliding shards and frozen finisher retire independently",()=>{
  const w=duel(12), [a,b]=w.f;
  a.begin("special_melee");
  until(w,()=>w.events.some(e=>e.type==="warp"));
  const warp=w.events.find(e=>e.type==="warp"), hit=w.events.find(e=>e.type==="hit");
  const render=()=>Object.assign(Object.create(View.prototype),{scene:new Group(),fx:[],models:[]});
  const view=render(), mirrorView=render();
  const finish=kit.melee.branches.finish;
  const fanFire={type:"fire",a,move:fan,pos:a.pos,frame:w.frame,index:0};
  const events=[warp,hit,fanFire,{...fanFire,index:1},
    {type:"frostWake",a,move:slide,pos:a.pos,frame:w.frame},
    {...hit,move:finish,shatter:true}];
  for(const seat of [view,mirrorView]) seat.events(events);
  assert.deepEqual(view.fx.map(f=>f.mesh.name),
    ["FrostMirrorPortals","IaidoTripleCut","VaultMirror","SlideIceWake","FrozenDiveShatter"]);
  const [portal,flash]=view.fx;
  for (const [i,plate] of portal.mesh.children.entries()) {
    const at=plate.getWorldPosition(v());
    assert.ok(at.distanceTo((i ? warp.end : warp.pos).clone().add(v(0,1,0)))<1e-6);
    assert.ok(plate.getObjectByName("snowflake"));
  }
  const cuts=flash.mesh.getObjectByName("iaido");
  assert.equal(new Set(cuts.geometry.attributes.delay.array).size,3);
  const negative=render();
  negative.events([{...hit,move:finish,shatter:false},{...hit,attacker:b}]);
  assert.equal(negative.fx.length,0);
  const owned=new Set(), disposed=new Set();
  for(const [i,f] of view.fx.entries()) {
    const counterpart=mirrorView.fx[i].mesh;
    f.mesh.traverse(n=>{
      if (!n.isMesh) return;
      const other=counterpart.getObjectByName(n.name);
      assert.ok(n.geometry.userData.reusable && other.geometry===n.geometry);
      assert.notEqual(other.material,n.material); owned.add(n.material);
      n.material.addEventListener("dispose",()=>{assert.ok(!disposed.has(n.material));disposed.add(n.material);});
      n.geometry.addEventListener("dispose",()=>assert.fail("shared geometry retired"));
    });
  }
  view.updateEffects(w.frame+5,1/60,0);
  assert.ok(cuts.material.uniforms.progress.value>0);
  view.updateEffects(w.frame+40,1/60,0);
  assert.deepEqual(owned,disposed); assert.equal(view.scene.children.length,0);
  assert.equal(mirrorView.scene.children.length,5);
  mirrorView.updateEffects(w.frame+40,1/60,0);
});

test("Yukino's action shots require a current local hit and frame only the attacking seat in doubles",()=>{
  for (const action of ["blink","slide","fan","finish"]) {
    const w=duel(action==="finish" ? 4 : 9,{},["pyro_f","pyro_f","pyro_f","pyro_f"]), [a,b,ally,other]=w.f;
    ally.pos.x=35; other.pos.x=38;
    const m=({blink:kit.special_melee,slide,fan,finish:kit.melee.branches.finish})[action];
    const view={actionCameraEnabled:true,reducedMotion:{matches:false},models:w.f.map(()=>({})),clip:(_p,_dir,len)=>len};
    const seats=w.f.map(p=>({slot:p.slot,actionCam:createActionCamera(),look:v(),camera:new PerspectiveCamera(46,1.5,.1,650)}));
    const draw=(seat,p)=>sampleActionCamera(seat,p,p.opponent,1/60,w.frame,false,w.f,view);
    for(const seat of seats) seat.camera.position.set(2,3,-6);
    a.startMove(m,a.axis,b);
    assert.equal(draw(seats[0],a),false);
    until(w,()=>a.struckAt.has(b.slot));
    assert.ok(draw(seats[0],a));
    assert.equal(seats[0].actionCam.mode,"clashCloseup");
    for(let i=0;i<12;i++) {
      draw(seats[0],a);
      assert.ok(Math.abs(seats[0].actionCam.roll)*180/Math.PI<=3.5);
    }
    for (const p of [b,ally,other]) {
      assert.equal(draw(seats[p.slot],p),false);
      assert.equal(draw(seats[p.slot],a),false);
    }
    // A shooting cancel hands the camera back on its very first startup frame.
    a.startMove(kit.special_shot,a.axis,b);
    assert.equal(draw(seats[0],a),false);
    // A prior impact for this exact definition cannot confirm a second cast.
    view.models[b.slot].impact={attackerSlot:a.slot,frame:w.frame,delivery:"contact",move:m};
    b.pos.z=55; a.startMove(m,a.axis,b);
    assert.equal(draw(seats[0],a),false);
    until(w,()=>a.frame===m.startup_ticks);
    assert.equal(draw(seats[0],a),false);
  }
});

test("Expert Yukino slides into a pinned recovery and fan-vaults an incoming boost approach",()=>{
  for (const [variant,setup] of [[slide,b=>b.land=15],[fan,b=>b.mobility="bd"]]) {
    const w=duel(9), [a,b]=w.f;
    setup(b); w.tick([new Cpu(3,()=>.99).sample(w,a)]);
    assert.equal(a.move,variant);
  }
});

test("three retired Yukino mirror pairs keep GPU counts flat on WebGL2 and forced WebGL1",async()=>{
  const runs=await capture.checkYukinoMirrors();
  for (const [i,row] of runs.entries()) {
    assert.match(row.version,i ? /WebGL 1/ : /WebGL 2/);
    assert.deepEqual([row.webglErrors,row.shaderErrors,row.failedPrograms,row.consoleErrors,row.pageErrors],[0,0,0,0,0]);
    assert.equal(row.frostResources.length,3);
    for (const reading of row.frostResources) assert.deepEqual(reading,row.frostResources[0]);
  }
});

test("the four dagger routes keep their lengths, cross both ribbons, and dive onto the frozen lock",async()=>{
  const branches=kit.melee.branches, cur=await loadRig("pyro_f");
  assert.deepEqual(["front","left","right","back"].map(dir=>branches[dir].chainLength),[3,4,4,3]);
  assert.equal(branches.front.nextMelee.name,"雪华旋斩");
  assert.ok(branches.right.startupStrafe);
  const w=duel(4), [a,b]=w.f;
  w.tick([{x:1,held:{melee:true}}]);
  let peak=0, depth=0, blossomTurn=0, lastYaw, shatter;
  for(let t=0;t<220 && !shatter;t++) {
    w.tick([{held:{melee:true}}]);
    cur.root.position.copy(a.pos);
    poseFighter(cur,a); placeGear(cur,a);
    if (a.move?.name==="雪华旋斩") {
      const yaw=cur.body.rotation.y;
      if (lastYaw!==undefined) blossomTurn+=Math.atan2(Math.sin(yaw-lastYaw),Math.cos(yaw-lastYaw));
      lastYaw=yaw;
    }
    if (a.move?.diveHeight) {
      peak=Math.max(peak,a.pos.y);
      if (a.struckAt.has(b.slot)) depth=peak-a.pos.y;
    }
    shatter=w.events.find(e=>e.shatter && e.move.meleeBranch==="finish");
  }
  assert.ok(Math.abs(blossomTurn)>6,"one full revolution across the planted foot");
  assert.ok(shatter && peak>2.2 && depth>.65 && b.down);

  const cross=duel(7), [skater]=cross.f;
  cross.tick([{x:-1,press:["melee"]}]);
  until(cross,()=>skater.frame===skater.move.startup_ticks-2);
  for(let i=0;i<5;i++) {
    cross.tick(); cur.root.position.copy(skater.pos);
    poseFighter(cur,skater); placeGear(cur,skater);
  }
  const ribbons=cur.gear.map(g=>g.ribbon);
  assert.equal(ribbons.length,2);
  assert.ok(ribbons.every(r=>r.mesh.visible && r.mesh.geometry.drawRange.count>0));
  assert.notEqual(ribbons[0].tint.getHex(),ribbons[1].tint.getHex());

  const lane=duel(9), [slider]=lane.f;
  lane.tick([{z:1,press:["sub_shot"]}]);
  until(lane,()=>slider.frame===slide.startup_ticks+4);
  cur.root.position.copy(slider.pos); poseFighter(cur,slider);
  const low=cur.gear[0].hand.getWorldPosition(v()).y;
  assert.ok(cur.rig.hips.getWorldPosition(v()).y<.5);
  until(lane,()=>slider.frame===slide.startup_ticks+slide.impactTick);
  cur.root.position.copy(slider.pos); poseFighter(cur,slider);
  assert.ok(cur.gear[0].hand.getWorldPosition(v()).y>low+.4);
});

test("a slide-to-side-melee cancel remembers the crossing cut pressed in hitstop",()=>{
  const w=duel(9), [a]=w.f;
  w.tick([{z:1,press:["sub_shot"]}]);
  until(w,()=>a.stop && a.confirmedMelee());
  w.tick([{x:-1,press:["melee"]}]);
  until(w,()=>a.move!==slide);
  assert.equal(a.move,kit.melee.branches.right);
});
