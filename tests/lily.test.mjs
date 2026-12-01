import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Color, PerspectiveCamera } from "three";
import { Match, prepare, CHARGE_TICKS, v } from "../web/combat.js";
import { Cpu } from "../web/ai.js";
import { alignCannons, placeIronLights } from "../web/rose-mecha.js";
import { disposeTransient } from "../web/view.js";
import { weaponArt, placeWeapon } from "../web/weapon-art.js";
import { crystalGlow, plasma } from "../web/projectile-surface.js";
import { whipAngle, whipTouches } from "../web/lily.js";
import { placeLilyPose, retireLilyPose, lilyBurst, advanceLilyBurst } from "../web/lily-wings-fx.js";
import { placeGear } from "../web/held-gear.js";
import { hudGlyph, skillCombatInfo } from "../web/armament-hud.js";
import { poseFighter } from "../web/choreography.js";
import { loadRig } from "../scripts/character-rsi-rig.mjs";
import { auditForm } from "../scripts/audit-motion.js";
import { createActionCamera, sampleActionCamera, applyActionCamera } from "../web/action-camera.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const {moves:human,mecha}=data.roster.mecha_s, arc=mecha.charge_shot.branch;
function duel(armored=false,range=26,terrain={}) {
  const w=new Match(data,["mecha_s","dual_k"],{radius:110,P1Spawn:[0,0,0],EnemySpawn:[0,0,range]},terrain);
  if(armored) w.f[0].transform(true);
  return w;
}
function until(w,condition,input={}) {
  for(let i=0;i<320 && !condition();i++) w.tick([input]);
  assert.ok(condition(),"condition missing at tick "+w.frame);
}
function charge(w,axis={}) {
  for(let i=0;i<CHARGE_TICKS;i++) w.tick([{held:{main_shot:true}}]);
  w.tick([axis]);
}
function shot(a,m,type="bolt",index=0) {
  return {a,m,type,index,pos:v(0,1,0),dir:v(0,0,1),age:6,radius:type==="beam" ? 1.2 : .32,length:12};
}

test("Iron Angel's visor, core and thrusters burn green only during the meteor kick",()=>{
  const lamp=()=>({material:{color:new Color()}});
  const head=lamp(),chest=lamp(),plume=lamp(),emission={value:new Color()};
  const cur={palette:{ironEmission:emission},rig:{head:{userData:{lens:head}},chest:{userData:{lens:chest}}},plumes:[{plume}]};
  const w=duel(true),a=w.f[0];
  const check=(amount,color)=>{
    assert.equal(placeIronLights(cur,a),amount);
    for(const dye of [emission.value,head.material.color,chest.material.color,plume.material.color]) assert.equal(dye.getHex(),color);
  };
  check(0,0xff334c);
  w.tick([{press:["special_melee"]}]);
  until(w,()=>a.frame===a.move.super_armor_start_tick);
  check(1,0x68ffad);
  a.stun=3;
  check(0,0xff334c);
  a.stun=0;a.frame=a.move.startup_ticks+a.move.active_ticks+7;
  check(0,0xff334c);
});

test("Lily retains eight slots per form and the roster retains 128 base moves",()=>{
  assert.deepEqual(Object.keys(human).sort(),Object.keys(mecha).sort());
  assert.equal(Object.keys(human).length,8);
  assert.equal(Object.values(data.roster).reduce((n,d)=>n+Object.keys(d.moves).length+Object.keys(d.mecha).length,0),128);
  assert.equal(arc.name,"全翼齐射");
  assert.equal(mecha.charge_shot.burst_count,9);
  for(const [armored,axis,expected] of [[true,{z:-1},arc],[true,{x:1},mecha.charge_shot],
    [true,{},mecha.charge_shot],[false,{z:-1},human.charge_shot]]) {
    const w=duel(armored);
    charge(w,axis);
    assert.equal(w.f[0].move,expected);
  }
});

test("back charge fires six climbing darts on alternating wing bearings and downs on the fifth hit",()=>{
  const w=duel(true), [a,b]=w.f, launches=new Map(), hits=[];
  charge(w,{z:-1});
  for(let t=0;t<130;t++) {
    w.tick();
    for(const s of w.weapons) if(s.type==="bolt" && !launches.has(s.index)) {
      launches.set(s.index,{x:s.pos.x,y:s.pos.y,dir:s.dir.clone(),tick:t});
      assert.equal(s.m,arc); assert.ok(s.locked && s.turnRate>0);
    }
    for(const e of w.events) if(e.type==="hit" && e.attacker===a) hits.push([b.dv,!!b.down]);
  }
  assert.equal(launches.size,6);
  for(const [i,s] of launches) {
    assert.equal(Math.sign(s.x),i%2 ? 1 : -1);
    assert.equal(Math.sign(s.dir.x),Math.sign(s.x));
    assert.ok(s.y>1.5 && s.dir.y>.30);
    if(i>1) assert.ok(s.dir.y>launches.get(i-2).dir.y+.04);
    assert.equal(s.tick-launches.get(0).tick,i*3);
  }
  assert.deepEqual(hits,[[22,false],[44,false],[66,false],[88,false],[0,true]]);
});

test("Step cuts the entire arc including pending launches and a solid wall intercepts all six",()=>{
  const w=duel(true), [,b]=w.f;
  charge(w,{z:-1});
  until(w,()=>w.weapons.some(s=>s.type==="bolt"));
  w.tick([{}, {x:1,press:["step"]}]);
  const bearings=new Map();
  for(let i=0;i<115;i++) {
    for(const s of w.weapons.filter(s=>s.type==="bolt")) {
      assert.equal(s.locked,false);
      if(bearings.has(s.index)) assert.ok(s.dir.distanceTo(bearings.get(s.index))<1e-9);
      else bearings.set(s.index,s.dir.clone());
    }
    w.tick();
  }
  assert.equal(bearings.size,6); assert.equal(b.hp,b.def.hp_max);
  const cover=duel(true,26,{clip:(p,d,n)=>d.z>0 && p.z<=6 ? Math.min(n,(6-p.z)/d.z) : n});
  charge(cover,{z:-1}); let walls=0;
  for(let i=0;i<120;i++) { cover.tick(); walls+=cover.events.filter(e=>e.type==="wall").length; }
  assert.equal(walls,6); assert.equal(cover.f[1].hp,cover.f[1].def.hp_max);
});

test("human cancels equip and continue into the new magazine on the same action clock",()=>{
  for(const [source,dest] of [[human.main_shot,"sub_shot"],[human.special_melee,"sub_shot"],
    [human.special_melee,"main_shot"],[human.special_melee,"special_shot"]]) {
    const w=duel(), [a]=w.f;
    w.tick([source===human.main_shot ? {releaseShot:true} : {press:["special_melee"]}]);
    until(w,()=>a.frame===source.cancel_window_start);
    w.tick([dest==="main_shot" ? {releaseShot:true} : {press:[dest]}]);
    assert.equal(a.canceledMove,source); assert.equal(a.move,human[dest]);
    if(dest==="sub_shot") {
      until(w,()=>!!a.form && a.frame===a.move.cancel_window_start);
      w.tick([{releaseShot:true}]);
      assert.equal(a.move,mecha.main_shot); assert.equal(a.canceledMove,human.sub_shot);
    }
  }
});

test("suppression cancels to Meteor Kick and Wing Weave spends one shared round for the linked kick",()=>{
  for(const source of [mecha.charge_shot,arc,mecha.special_shot]) {
    const w=duel(true,31), [a]=w.f;
    if(source.is_beam) w.tick([{press:["special_shot"]}]); else charge(w,source===arc ? {z:-1} : {});
    until(w,()=>a.frame===source.cancel_window_start);
    w.tick([{press:["special_melee"]}]);
    assert.equal(a.move,mecha.special_melee); assert.equal(a.canceledMove,source);
  }
  for(const dest of ["main_shot","charge_shot","special_melee"]) {
    const w=duel(true), [a]=w.f, held=dest==="charge_shot" ? {main_shot:true} : {};
    for(let i=0;i<60;i++) w.tick([{held}]);
    w.tick([{held,x:1,press:["special_melee"]}]);
    const weave=a.move;
    assert.equal(weave.variant,"wingWeave");
    until(w,()=>a.frame===weave.cancel_window_start,{held});
    assert.equal(a.ammo.special_melee.n,0);
    w.tick([dest==="special_melee" ? {press:[dest]} : {releaseShot:true}]);
    assert.equal(a.move,mecha[dest]); assert.equal(a.canceledMove,weave);
    if(dest==="special_melee") {
      until(w,()=>a.frame===a.move.startup_ticks);
      assert.equal(a.ammo.special_melee.n,0);
      assert.equal(a.available("special_melee"),false);
    }
  }
});

test("Expert Lily commits to snipe into armor, a mid-range back release, and the suppression kick",()=>{
  for(const [armored,range,opener] of [[false,30,"roseSnipe"],[true,26,"microMissileArc"],[true,30,"special_shot"]]) {
    const w=duel(armored,range),[a,b]=w.f,cpu=new Cpu(3,()=>.99);
    if(opener==="special_shot") b.stun=9;
    let linked=false,released=false;
    for(let i=0;i<165;i++) {
      // Keep retreating through the beam so the CPU has a standing target for the kick.
      const retreat=opener==="special_shot" ? {z:1,held:{boost:i>=10 && i<28}} : {};
      w.tick([cpu.sample(w,a),retreat]);
      if((a.canceledMove?.variant ?? a.canceledMove?.move_id)===opener &&
        a.move?.variant===(armored ? "meteorKick" : "roseForm")) {
        linked=true;
        if(a.moveSpent) released=true;
      }
    }
    assert.ok(linked && released,opener);
  }
});

test("both live rigs preserve upright hover, exact holds, ten reachable accents and tracking",async()=>{
  const base=await loadRig("mecha_s_human");
  base.alt=await loadRig("mecha_s_mecha");
  for(const alt of [false,true]) {
    const rows=Object.values(auditForm(data,base,"mecha_s",alt));
    assert.ok(rows.some(r=>r.states.includes("ascent")));
    assert.ok(rows.some(r=>r.states.includes("hitstop")));
    assert.ok(rows.every(r=>r.maxBoneError<=.001 && r.maxHoldDrift<=.0001));
  }
  const dir=mkdtempSync(join(tmpdir(),"lily-rsi-")),out=join(dir,"audit.json");
  try {
    execFileSync(process.execPath,[fileURLToPath(new URL("../scripts/audit-character-rsi.mjs",import.meta.url)),
      "--fighter","mecha_s","--out",out]);
    const report=JSON.parse(readFileSync(out));
    for(const form of Object.values(report.forms)) {
      assert.ok(form.kit.accents.reachableCount>=9);
      assert.deepEqual(form.skeleton.undrivenJoints,[]);
      assert.ok(form.motion.headGazeErrorDeg.p95<1 && form.motion.holdComparisons>0);
    }
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test("rose bud, corona and thorn rapier each have a cached solid, a luminous edge and a petal wake",()=>{
  const [a]=duel().f, cache=new Set();
  for(const m of [human.main_shot,human.charge_shot,human.special_melee]) {
    const s=shot(a,m), art=weaponArt(s), mirror=weaponArt(s);
    const [body,edge,dust]=art.children;
    assert.equal(body.geometry,mirror.children[0].geometry); cache.add(body.geometry);
    assert.ok(body.geometry.userData.reusable && edge.material.userData.reusable);
    assert.ok(body.geometry.attributes.position.count>100);
    const finishes=new Set(body.geometry.attributes.finish.array);
    assert.ok(finishes.has(crystalGlow) && finishes.has(plasma));
    assert.ok(edge.material.transparent && edge.material.uniforms.speed);
    assert.equal(dust.material.uniforms.family.value,2);
    assert.notEqual(dust.material,mirror.userData.particles.material);
    let freed=0,sharedFreed=0;
    dust.material.addEventListener("dispose",()=>freed++);
    body.geometry.addEventListener("dispose",()=>sharedFreed++);
    disposeTransient(art); disposeTransient(mirror);
    assert.equal(freed,1); assert.equal(sharedFreed,0);
  }
  const rail=weaponArt(shot(a,{...human.special_melee,projectile_visual_style:"rail_flechette"}));
  cache.add(rail.children[0].geometry); assert.equal(cache.size,4);
  disposeTransient(rail);
});

test("the two 1.2 m beams start at the live emitters with compact apertures even against close cover",async()=>{
  const w=duel(true,21),[a]=w.f,cur=await loadRig("mecha_s_mecha");
  w.tick([{press:["special_shot"]}]);
  until(w,()=>w.weapons.some(s=>s.type==="beam"));
  const beams=w.weapons.filter(s=>s.type==="beam");
  assert.equal(beams.length,2);
  poseFighter(cur,a,beams); alignCannons(cur.muzzles,beams,a);
  for(const [i,beam] of beams.entries()) {
    const obj=weaponArt(beam);
    for(const length of [.2,beam.length]) {
      placeWeapon(obj,{...beam,length});
      obj.updateMatrixWorld(true);
      const ring=obj.userData.muzzleRings, vertices=ring.geometry.attributes.position;
      let radius=0;
      const p=v();
      for(let j=0;j<vertices.count;j++) {
        p.fromBufferAttribute(vertices,j).applyMatrix4(ring.matrixWorld).sub(beam.pos);
        radius=Math.max(radius,p.addScaledVector(beam.dir,-p.dot(beam.dir)).length());
      }
      assert.equal(beam.radius,1.2); assert.ok(radius>.08 && radius<.16);
      assert.ok(ring.getWorldPosition(v()).distanceTo(cur.muzzles[i].getWorldPosition(v()))<1e-6);
      assert.ok(obj.userData.beam.material.defines.ANGEL_BEAM);
    }
    disposeTransient(obj);
  }
});

test("Iron Angel folds the binders into the kick and opens both outlets for the arcing release",async()=>{
  const w=duel(true), [a,b]=w.f, cur=await loadRig("mecha_s_mecha");
  const sample=m=>{
    a.startMove(m,a.axis,b); a.frame=m.startup_ticks+3; poseFighter(cur,a);
    return cur.rig.binders.map(b=>b.quaternion.clone());
  };
  const fan=sample(arc),kick=sample(mecha.special_melee);
  assert.ok(fan.every((q,i)=>q.angleTo(kick[i])>.7));
  assert.ok(cur.rig.binders.every(b=>b.userData.outlet));
});

test("equip, revert, the dive kick and both ultimate beats select the live action lens",()=>{
  for(const armored of [false,true]) {
    const w=duel(armored,6),[a,b]=w.f;
    const seat={actionCam:createActionCamera(),camera:new PerspectiveCamera(46,1.6,.12,650),look:v(0,1,0)};
    seat.camera.position.set(0,2,-6);
    const view={models:[{},{}],actionCameraEnabled:true,reducedMotion:{matches:false},clip:(_p,_d,n)=>n};
    function assertShot(mode,beat,pair=false) {
      assert.ok(sampleActionCamera(seat,a,b,1/60,w.frame,true,w.f,view));
      assert.equal(seat.actionCam.mode,mode);
      assert.equal(seat.actionCam.beat,beat);
      const lens=seat.camera.clone();
      applyActionCamera(lens,seat.actionCam);
      for(const actor of pair ? [a,b] : [a]) {
        const ndc=actor.pos.clone().add(v(0,1,0)).project(lens);
        assert.ok(ndc.toArray().every(n=>Math.abs(n)<1));
      }
    }
    a.begin("sub_shot"); a.frame=12; assertShot("transformHero",0);
    if(armored) {
      a.begin("special_melee");
      assert.equal(sampleActionCamera(seat,a,b,1/60,w.frame,true,w.f,view),false);
      until(w,()=>a.struckAt.has(b.slot));
      assertShot("clashCloseup",0,true);
    }
    until(w,()=>!a.stop); a.awaken(); a.begin("ultimate"); a.frame=14;
    assertShot("finisherCutin",1);
    a.frame=a.move.startup_ticks+5; assertShot("finisherCutin",2,true);
  }
});

// The CLI produces the hardware evidence. Reading it keeps the normal Node
// suite usable on machines without Metal or Chromium. LILY_LIVE_GPU=1 repeats
// both real rendering passes into a temporary directory before checking them.
test("both renderer captures retire mirrored Lily weapons and keep all close-up body vertices inside the frustum",()=>{
  const dir=mkdtempSync(join(tmpdir(),"lily-gpu-"));
  try {
    let out=new URL("../media/exvs2-k4-gpu.json",import.meta.url);
    if(process.env.LILY_LIVE_GPU==="1") {
      out=join(dir,"capture.json");
      execFileSync(process.execPath,[fileURLToPath(new URL("../scripts/capture-character-rsi.cjs",import.meta.url)),
        "--lily","--mode","showcase","--sheet",join(dir,"sheet.webp"),"--out",out,"--check-webgl1"]);
    }
    const report=JSON.parse(readFileSync(out));
    for(const [index,rows] of [report.showcases,report.webgl1Showcases].entries()) {
      assert.deepEqual(rows.map(r=>r.form),["mecha_s_human","mecha_s_mecha"]);
      for(const row of rows) {
        assert.match(row.version,index===0 ? /^WebGL 2/ : /^WebGL 1/);
        for(const k of ["webglErrors","failedPrograms","shaderErrors","consoleErrors","pageErrors"]) assert.equal(row[k],0,k);
        assert.equal(row.lilyResources.length,3);
        for(const pass of row.lilyResources) {
          assert.ok(pass.geometries>0 && pass.textures>0 && pass.programs>0);
          assert.deepEqual(pass,row.lilyResources[0]);
        }
        const live=row.tiles.filter(t=>t.lens==="action");
        const armored=row.form==="mecha_s_mecha";
        for (const label of armored ? ["圣翼脉冲·全弹脱离","合臂震落"] : ["荆棘螺旋鞭舞","蔷薇落鞭"])
          assert.ok(live.some(t=>t.label===label && t.mode==="clashCloseup" && t.frusta.length===2),label);
        for (const label of armored ? ["光翼折返 · Wings of Light","圣翼脉冲 · Four-bolt release","炽翼回旋踢"] :
          ["荆棘螺旋 · 220°","蔷薇旋鞭"]) assert.ok(row.tiles.some(t=>t.label===label),label);
        for(const tile of live) for(const f of tile.frusta) assert.ok(f.vertices>0 && f.outside===0);
        assert.deepEqual(live.filter(t=>t.mode==="finisherCutin").map(t=>t.beat),[1,2]);
        assert.ok(live.some(t=>t.mode==="transformHero"));
        if(row.form==="mecha_s_mecha") assert.ok(live.some(t=>t.mode==="clashCloseup" && t.frusta.length===2));
      }
    }
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test("the nine-link whip catches once along a mirrored 220-degree sweep and bows through a 5.5 m sidestep",async()=>{
  const cur=await loadRig("mecha_s_human");
  const gear=cur.gear[0];
  assert.equal(gear.links.length,9);
  for (const side of [-1,1]) {
    const w=duel(false,2.3), [a,b]=w.f;
    w.tick([{x:side,press:["special_melee"]}]);
    const m=a.move;
    assert.equal(m.variant,"roseWhipVortex");
    assert.equal(m.whipSweepDeg,220);
    const angle=f=>whipAngle(m,f,side);
    assert.ok(Math.abs(angle(m.startup_ticks+m.active_ticks-1)-angle(m.startup_ticks)-side*220*Math.PI/180)<1e-9);
    let hits=0, bow=0, startTip, endTip;
    for (let i=0;i<90 && a.move;i++) {
      w.tick();
      bow=Math.max(bow,a.pos.z);
      assert.ok(!w.weapons.some(s=>s.m===m));
      for (const e of w.events.filter(e=>e.type==="hit")) {
        hits++; assert.equal(e.delivery,"contact"); assert.equal(e.attacker,a);
        assert.ok(b.stun>=m.applies_stun_ticks && !b.down);
      }
      if (a.frame===m.startup_ticks || a.frame===m.startup_ticks+m.active_ticks-1) {
        poseFighter(cur,a); placeGear(cur,a);
        const tip=cur.root.worldToLocal(gear.links.at(-1).localToWorld(v(0,.31,0)));
        if (a.frame===m.startup_ticks) startTip=tip; else endTip=tip;
      }
    }
    assert.equal(hits,1); assert.ok(bow>1);
    assert.ok(Math.abs(a.pos.x-side*5.5)<1e-6 && Math.abs(a.pos.z)<1e-6);
    assert.ok(endTip.distanceTo(startTip)>2);
    assert.equal(a.ammo.special_melee.n,1);
    // Sample the same collision predicate behind the fan across every active tick.
    const rear={pos:a.pos.clone().addScaledVector(a.face,-2)};
    for (a.frame=m.startup_ticks;a.frame<m.startup_ticks+m.active_ticks;a.frame++)
      assert.equal(whipTouches(a,rear,m),false);
  }
  const covered=duel(false,2.3,{clip:()=>0});
  covered.tick([{x:1,press:["special_melee"]}]);
  until(covered,()=>!covered.f[0].move);
  assert.equal(covered.f[0].hitCount,0);
});

test("vortex equips or fires from its prepared window and shares the neutral rifle's last round",()=>{
  for (const dest of ["sub_shot","special_shot","main_shot"]) {
    const w=duel(false,2.3),[a]=w.f;
    a.ammo.special_melee.n=1;
    w.tick([{x:-1,press:["special_melee"]}]);
    const m=a.move;
    until(w,()=>a.frame===m.cancel_window_start-1);
    assert.equal(a.weaponCancelRoutes(),undefined);
    w.tick();
    assert.deepEqual(a.weaponCancelRoutes(),["sub_shot","special_shot","main_shot"]);
    assert.equal(a.ammo.special_melee.n,0);
    assert.equal(a.available("special_melee",human.special_melee),false);
    w.tick([dest==="main_shot" ? {releaseShot:true} : {press:[dest]}]);
    assert.equal(a.canceledMove,m); assert.equal(a.move,human[dest]);
    if (dest==="sub_shot") until(w,()=>!!a.form);
  }
});

test("back vault cuts existing guidance on input, peaks at 3 m, and fires four downward lanes from both binders",()=>{
  const w=duel(true,16),[a,b]=w.f;
  b.begin("main_shot");
  until(w,()=>w.weapons.some(s=>s.type==="bolt"));
  const inbound=w.weapons.find(s=>s.type==="bolt");
  assert.ok(inbound.locked);
  const epoch=a.trackEpoch, start=a.pos.clone();
  w.tick([{z:-1,press:["special_melee"]}]);
  const m=a.move;
  assert.equal(m.variant,"wingPulseBackflip"); assert.ok(m.applies_lock_break);
  assert.equal(a.trackEpoch,epoch+1); assert.equal(m.lock_break_duration_ticks,0);
  assert.equal(a.broken,0); assert.equal(inbound.locked,false);
  assert.equal(a.ammo.special_melee.n,1);
  let peak=0, launches=0;
  until(w,()=>{
    peak=Math.max(peak,a.pos.y-start.y);
    const volley=w.events.filter(e=>e.type==="fire" && e.move===m);
    if (volley.length) {
      launches+=volley.length;
      assert.equal(volley.length,4);
      assert.equal(a.frame,m.startup_ticks+Math.floor((m.active_ticks-1)/2));
      assert.ok(a.pos.y>start.y+2.98);
      const bolts=w.weapons.filter(s=>s.m===m && s.type==="bolt").sort((x,y)=>x.index-y.index);
      assert.equal(bolts.length,4);
      assert.ok(bolts.every(s=>s.dir.y<-.04 && s.dir.z>.8));
      assert.equal(new Set(bolts.map(s=>s.dir.x.toFixed(3))).size,4);
      assert.ok(volley[0].pos.x<start.x && volley[3].pos.x>start.x);
    }
    return !a.move;
  });
  assert.equal(launches,4); assert.ok(Math.abs(peak-3)<1e-6);
  assert.ok(Math.abs(a.pos.z-start.z+6.8)<1e-6 && Math.abs(a.pos.y-start.y)<1e-6);
  // The old shot can still travel straight into the landing. Released bolts survive interruption.
  until(w,()=>b.hp<b.def.hp_max);
  assert.equal(a.trackEpoch,epoch+1); assert.equal(a.ammo.special_melee.n,0);
  for (const option of [mecha.special_melee,mecha.special_melee.branch,m])
    assert.equal(a.available("special_melee",option),false);
});

test("a vault can cancel at late active and in recovery, and interrupting before its apex drops the volley",()=>{
  for (const dest of ["special_shot","charge_shot"]) for (const late of [false,true]) {
    const w=duel(true,12),[a]=w.f;
    const held=dest==="charge_shot" ? {main_shot:true} : {};
    for (let i=0;i<CHARGE_TICKS;i++) w.tick([{held}]);
    w.tick([{held,z:-1,press:["special_melee"]}]);
    const m=a.move;
    until(w,()=>a.frame===m.cancel_window_start-1,{held});
    assert.deepEqual(a.weaponCancelRoutes(),dest==="charge_shot" ? ["charge_shot"] : undefined);
    until(w,()=>a.frame>=(late ? m.startup_ticks+m.active_ticks : m.cancel_window_start) && !a.land,{held});
    assert.ok(a.frame<m.cancel_window_end);
    if (!late) assert.ok(a.frame<m.startup_ticks+m.active_ticks);
    assert.deepEqual(a.weaponCancelRoutes(),["special_shot","charge_shot"]);
    w.tick([dest==="charge_shot" ? {releaseShot:true} : {press:[dest]}]);
    assert.equal(a.move,mecha[dest]); assert.equal(a.canceledMove,m);
  }
  const w=duel(true),[a,b]=w.f;
  w.tick([{z:-1,press:["special_melee"]}]);
  until(w,()=>w.weapons.some(s=>s.type==="pending"));
  w.hit(b,a,b.kit.main_shot,"shot");
  for (let i=0;i<45;i++) { w.tick(); assert.ok(!w.events.some(e=>e.type==="fire" && e.a===a)); }
});

test("directional Lily routes end on the whip crack or armored hammer and back downs in one hit",()=>{
  for (const [armor,lengths] of [[false,[3,4,3,1]],[true,[4,3,3,1]]]) {
    const {melee}=armor ? mecha : human;
    for (const [i,dir] of ["front","left","right","back"].entries()) {
      const beats=[];
      for (let m=melee.branches[dir];m;m=m.nextMelee) beats.push(m);
      assert.equal(beats.length,lengths[i]);
      assert.ok(beats.every((m,j)=>m.chainStep===j+1 && m.chainLength===lengths[i]));
      assert.equal(beats.at(-1).down_value,100);
      if (dir!=="back") {
        assert.equal(beats.at(-1).lilyBeat,armor ? "hammer" : "crack");
        assert.equal(beats.at(-2).lilyBeat,armor ? ["heel","gauntlet","edge"][i] : "lasso");
      } else {
        const w=duel(armor,2),[a,b]=w.f;
        w.tick([{z:-1,press:["melee"]}]); until(w,()=>!!b.down);
        assert.equal(a.move,beats[0]); assert.equal(a.hitCount,1);
      }
    }
  }
});

test("Lily's clash lens requires the local cast to hit, including delayed bolts and both melee finishers",()=>{
  for (const [armor,pick,range] of [
    [false,kit=>kit.special_melee.branch,2.3],[true,kit=>kit.special_melee.extraBranches[0],10],
    [false,kit=>kit.melee.branches.finish,2],[true,kit=>kit.melee.branches.finish,2],
  ]) {
    const w=new Match(data,["mecha_s","dual_k","mecha_s","dual_k"],{radius:100,P1Spawn:[0,0,0],EnemySpawn:[0,0,range]});
    const [a,b,ally,enemy]=w.f;
    a.pos.set(0,0,0); b.pos.set(0,0,range); ally.pos.set(-40,0,0); enemy.pos.set(40,0,0);
    if (armor) a.transform(true);
    const m=pick(a.kit), axis=m.whipSweepDeg ? v(1,0,0) : v(0,0,-1);
    a.startMove(m,axis,b);
    const seat={slot:a.slot,actionCam:createActionCamera(),camera:new PerspectiveCamera(46,1.6,.12,650),look:v(0,1,0)};
    seat.camera.position.set(0,2,-6);
    const view={models:w.f.map(()=>({})),actionCameraEnabled:true,reducedMotion:{matches:false},clip:(_p,_d,n)=>n};
    const sample=()=>sampleActionCamera(seat,a,b,1/60,w.frame,false,w.f,view);
    // Even a fading previous lens and an enemy using the same definition cannot confirm this cast.
    seat.actionCam.weight=.8;
    view.models[b.slot].impact={attackerSlot:enemy.slot,frame:w.frame,move:m,delivery:"contact"};
    assert.equal(sample(),false); assert.equal(seat.actionCam.weight,0);
    let released=false;
    for (let i=0;i<100 && !a.struckAt.has(b.slot);i++) {
      assert.equal(sample(),false);
      w.tick();
      released ||= w.events.some(e=>e.type==="fire" && e.a===a);
    }
    assert.ok(a.struckAt.has(b.slot)); assert.equal(released,m.variant==="wingPulseBackflip");
    assert.ok(sample()); assert.equal(seat.actionCam.mode,"clashCloseup");
    assert.ok(Math.abs(seat.actionCam.roll)<=3.5*Math.PI/180);
    seat.slot=ally.slot; assert.equal(sample(),false);
    seat.slot=a.slot; a.startMove(m,axis,b);
    view.models[b.slot].impact={attackerSlot:a.slot,frame:w.frame,move:m,delivery:"contact"};
    b.pos.z=70;
    for (let i=0;i<m.startup_ticks+m.active_ticks+3;i++) { w.tick(); assert.equal(sample(),false); }
  }
});

test("pose and event effects share immutable geometry and retire every instance material exactly once",async()=>{
  for (const armored of [false,true]) {
    const cur=await loadRig(armored ? "mecha_s_mecha" : "mecha_s_human"), w=duel(armored),[a,b]=w.f;
    const kit=a.kit, special=kit.special_melee;
    const moves=armored ? [special,special.branch,...special.extraBranches,kit.melee.branches.left.nextMelee,
      kit.melee.branches.right.nextMelee,kit.melee.branches.front.nextMelee.nextMelee] : [special.branch];
    for (const m of moves) {
      let previous;
      for (let pass=0;pass<3;pass++) {
        a.startMove(m,a.axis,b); a.frame=m.startup_ticks+6;
        poseFighter(cur,a); placeLilyPose(cur,a,disposeTransient);
        const fx=cur.lilyFx, meshes=fx.root.children;
        assert.ok(meshes.length);
        if (armored && m.move_id==="special_melee") {
          assert.equal(fx.wings.length,2);
          for (const [i,wing] of fx.wings.entries())
            assert.ok(wing.getWorldPosition(v()).distanceTo(cur.rig.binders[i].userData.outlet.getWorldPosition(v()))<1e-6);
        }
        if (m.variant==="meteorKick") {
          assert.ok(fx.cone);
          assert.ok(fx.wings.every(wing=>wing.material.defines.FIREFLY && Math.abs(wing.scale.y)>.8));
          assert.equal(fx.wings[0].geometry,fx.wings[1].geometry);
          a.frame=m.super_armor_start_tick-4;placeLilyPose(cur,a,disposeTransient);
          assert.equal(fx.wings[0].scale.y,0);
        }
        if (m.whipSweepDeg) assert.ok(fx.vine.visible);
        const geometries=meshes.map(mesh=>mesh.geometry);
        assert.ok(geometries.every(g=>g.userData.reusable));
        if (previous) geometries.forEach((g,i)=>assert.equal(g,previous[i]));
        previous=geometries;
        const materials=new Set(meshes.map(mesh=>mesh.material));
        let freed=0;
        for (const mat of materials) mat.addEventListener("dispose",()=>freed++);
        retireLilyPose(cur,disposeTransient); retireLilyPose(cur,disposeTransient);
        assert.equal(freed,materials.size); assert.equal(fx.root.parent,null);
      }
    }
  }
  const [a]=duel().f;
  for (const [type,m] of [["hit",human.melee.branches.finish],["tracer",human.special_melee],["fire",human.special_melee]]) {
    const e={type,a,move:m,delivery:"contact",frame:11,pos:v(),end:v(0,0,3)};
    const first=lilyBurst(e), second=lilyBurst(e);
    assert.equal(first.mesh.geometry,second.mesh.geometry);
    assert.ok(first.mesh.geometry.userData.reusable);
    assert.notEqual(first.mesh.material,second.mesh.material);
    let freed=0;
    for (const fx of [first,second]) {
      fx.mesh.material.addEventListener("dispose",()=>freed++);
      assert.ok(advanceLilyBurst(fx,14)); assert.equal(advanceLilyBurst(fx,40),false);
      disposeTransient(fx.mesh);
    }
    assert.equal(freed,2);
  }
});

test("Expert Lily selects the close whip catch or the defensive pulse through ordinary inputs",()=>{
  for (const armor of [false,true]) {
    const w=duel(armor,armor ? 8 : 2.3),[a,b]=w.f,cpu=new Cpu(3,()=>.99);
    if (armor) b.begin("melee");
    w.tick([cpu.sample(w,a)]);
    assert.equal(a.move?.variant,armor ? "wingPulseBackflip" : "roseWhipVortex");
    assert.notEqual(hudGlyph("special_melee",a.move),hudGlyph("special_melee",a.kit.special_melee));
    assert.match(skillCombatInfo(a.move),armor ? /特射.*全程可取消 → CS/ : /副射／特射／主射/);
  }
});
