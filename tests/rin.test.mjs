import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { Cpu } from "../web/ai.js";
import { createActionCamera, sampleActionCamera } from "../web/action-camera.js";
import { poseFighter } from "../web/choreography.js";
import { placeGear } from "../web/held-gear.js";
import { weaponArt, placeWeapon } from "../web/weapon-art.js";
import { disposeTransient } from "../web/view.js";
import { buildBladeFire } from "../web/rin-vfx.js";
import { loadRig } from "../scripts/character-rsi-rig.mjs";
import { CHARGE_TICKS, Match, prepare } from "../web/combat.js";
import { drawAmount } from "../web/rin.js";

const data = prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const duel = (range, terrain={}) => new Match(data,["rin","dual_k"],
  {P1Spawn:[0,0,0], EnemySpawn:[range,0,0], radius:80},terrain);
const press = key => ({press:[key]});

test("Rin's shared round reloads in 60 ticks after a vault cut and 180 after a reverse cut",()=>{
  const published=JSON.parse(readFileSync(new URL("../assets/packages/base/fighters/rin/moves.json",import.meta.url)));
  const packaged=prepare({...data,roster:{...data.roster,rin:published}});
  const key="special_melee", forward=press(key), back={...press(key),specialMeleeAxis:{x:-1,z:0}};
  const cuts=[[forward,"vaultCut",60],[back,"reverseIai",180]];
  for(const rules of [data,packaged]) {
    for(const [input,variant,ticks] of cuts) {
      for(const [next,nextVariant] of cuts) {
        const w=new Match(rules,["rin","dual_k"],{P1Spawn:[0,0,0],EnemySpawn:[50,0,0],radius:80},{}),[a]=w.f;
        w.tick([input,{}]);
        assert.equal(a.move?.variant,variant);
        const startup=a.move.startup_ticks;
        for(let t=0;t<startup && a.ammo[key].n;t++)w.tick();
        assert.equal(a.ammo[key].n,0);
        for(let t=1;t<ticks;t++)w.tick();
        assert.equal(a.available(key,a.kit[key]),false);
        assert.equal(a.available(key,a.kit[key].branch),false);
        w.tick([next,{}]);
        assert.equal(a.move?.variant,nextVariant);
        assert.equal(a.frame,1);
      }
    }
  }
});

test("Rin vaults above the target, strikes on descent and confirms the three cuts through player inputs", () => {
  const w=duel(9),[a,b]=w.f;
  w.tick([press("special_melee"),{}]);
  let peak=0;
  while (a.move && !a.struckAt.size) {
    w.tick();
    peak=Math.max(peak,a.pos.y);
    if (a.vel.y>=0) assert.equal(b.hp,b.def.hp_max);
  }
  assert.equal(a.struckAt.size,1);
  assert.ok(Math.abs(peak-5.8)<.01 && a.vel.y<0);
  assert.equal(b.hp,b.def.hp_max-128);
  assert.ok(a.stop && a.frame>=a.move.startup_ticks+a.move.travel.riseTicks);
  for (const id of ["melee","melee_2","melee_3"]) {
    w.tick([press("melee"),{}]);
    for(let t=0;t<80 && !(a.move?.move_id===id && a.struckAt.has(b.slot));t++) w.tick();
    assert.equal(a.move?.move_id,id);
    assert.ok(a.struckAt.has(b.slot),id);
  }
  assert.ok(b.down);
});

test("a missed vault covers twelve metres from ground or air and cannot pass through a high wall", () => {
  for (const [height,wall] of [[0,false],[4,false],[0,true]]) {
    const w=duel(wall?5:25,wall ? {
      slide:(old,pos)=>{if(old.x<5) pos.x=Math.min(2.4,pos.x);},
      clip:(pos,dir,dist)=>dir.x>0 ? Math.min(dist,Math.max(0,(2.6-pos.x)/dir.x)):dist,
    } : {}),[a,b]=w.f;
    a.pos.y=height; a.ground=!height;
    w.tick([press("special_melee"),{}]);
    const m=a.move;
    let peak=height;
    while (a.frame<m.startup_ticks+m.active_ticks) {
      w.tick(); peak=Math.max(peak,a.pos.y);
    }
    w.tick([press("melee"),{}]);
    assert.equal(a.move,m);
    while(a.move) w.tick();
    assert.ok(peak>height+5.7 && a.ground);
    assert.equal(a.ammo.special_melee.n,0);
    assert.equal(b.hp,b.def.hp_max);
    assert.ok(Math.abs(a.pos.x-(wall?2.4:12))<.01);
  }
});

test("Rin commits the vault at takeoff and a step can cancel the jump before the blade descends", () => {
  for (const cancel of [false,true]) {
    const w=duel(9),[a,b]=w.f;
    w.tick([press("special_melee"),{}]);
    while(a.frame<12) w.tick();
    b.pos.z=6;
    if(cancel) {
      w.tick([{z:-1,...press("step")},{}]);
      assert.equal(a.move,null);
      assert.equal(a.mobility,"step");
    }
    for(let t=0;t<60;t++) w.tick();
    assert.equal(b.hp,b.def.hp_max);
    if(!cancel) assert.ok(Math.abs(a.pos.z)<.001 && Math.abs(a.pos.x-8.05)<.01);
  }
});

test("Rin can link melee from a completed directional step", () => {
  const w=duel(12),[a]=w.f, epoch=a.trackEpoch;
  w.tick([{z:1,...press("special_shot")},{}]);
  while(a.frame<a.move.cancel_window_start) w.tick([{z:1},{}]);
  assert.ok(a.pos.z>6 && Math.abs(a.pos.x)<.01);
  assert.equal(a.trackEpoch,epoch+1);
  w.tick([press("melee"),{}]);
  assert.equal(a.move.move_id,"melee");
});

const charging = {held:{main_shot:true}};
function charge(w) {
  for(let i=0;i<CHARGE_TICKS;i++) w.tick([charging,{}]);
  assert.equal(w.f[0].charge,CHARGE_TICKS);
}

test("the horizontal thunder wave covers both wings, can be jumped and stops at cover", () => {
  for (const [side,height,wall,hits] of [[2.5,0,false,true],[-2.5,0,false,true],
    [4,0,false,false],[0,2.5,false,false],[0,0,true,false],[2.5,0,true,false]]) {
    const terrain={height:p=>p.x>10 ? height : 0};
    if (wall) terrain.clip=(p,d,len)=>{
      const crossing=(6-p.x)/d.x;
      return crossing>=0 && crossing<len && Math.abs(p.z+d.z*crossing-side)<.8 ? crossing : len;
    };
    const w=duel(15,terrain),[a,b]=w.f;
    a.lock=false;
    b.pos.set(15,height,side);
    w.tick([press("sub_shot"),{}]);
    for(let i=0;i<70 && !b.stun;i++) w.tick();
    assert.equal(a.ammo.sub_shot.n,0);
    assert.equal(b.hp,b.def.hp_max-(hits?68:0));
    if (hits) {
      assert.equal(b.stun,70);
      for(let i=0;i<40;i++) w.tick([{},press("melee")]);
      assert.ok(b.stun>20 && !b.move);
    }
  }
});

test("the mirror can reflect the outside wing of the wave back into Rin", () => {
  const w=new Match(data,["rin","eleanor"],{P1Spawn:[0,0,0],EnemySpawn:[12,0,2.5],radius:45});
  const [a,b]=w.f;
  a.lock=b.lock=false;
  b.begin("sub_shot");
  while(b.frame<12) w.tick();
  w.tick([press("sub_shot"),{}]);
  let wave;
  for(let i=0;i<85;i++) {
    w.tick();
    wave ??= w.weapons.find(s=>s.type==="bolt");
  }
  assert.equal(wave.a,b);
  assert.equal(b.hp,b.def.hp_max);
  assert.equal(a.hp,a.def.hp_max-68);
});

test("a moving thunder wave cancels into a stocked physical CS and converts paralysis into knockdown", () => {
  const w=duel(16),[a,b]=w.f, hits=[];let contactGap;
  charge(w);
  w.tick([{...charging,...press("sub_shot"),z:.7},{}]);
  while(!a.moveSpent) w.tick([{...charging,z:.7},{}]);
  assert.ok(a.pos.z>.15);
  assert.ok(w.weapons.some(s=>s.m===a.kit.sub_shot));
  w.tick(); // release the charge while the thunder slash is still following through
  for(let i=0;i<70;i++) {
    w.tick();
    assert.ok(!w.weapons.some(s=>s.m===a.kit.charge_shot));
    for(const event of w.events) if(event.type==="hit") {hits.push([event.move.move_id,event.delivery]);if(event.delivery==="contact")contactGap=a.pos.distanceTo(b.pos);}
  }
  assert.deepEqual(hits,[["sub_shot","shot"],["charge_shot","contact"]]);
  assert.ok(b.down && contactGap<2.4 && a.pos.distanceTo(b.pos)>contactGap);
});

test("flame rush travels on a committed line and cannot carry Rin or her sword through a wall", () => {
  for (const wall of [false,true]) {
    const terrain=wall ? {
      slide:(from,to)=>{if(from.x<7)to.x=Math.min(to.x,6.55);},
      clip:(p,d,len)=>d.x>0 ? Math.min(len,Math.max(0,(7-p.x)/d.x)) : len,
    } : {};
    const w=duel(wall?8:30,terrain),[a,b]=w.f;
    charge(w); w.tick();
    assert.equal(a.move.variant,"flameRush");
    while(a.frame<a.move.startup_ticks) w.tick();
    if(!wall) b.pos.z=8;
    while(a.move) {w.tick();assert.equal(w.weapons.length,0);}
    assert.ok(Math.abs(a.pos.x-(wall?6.55:17.25))<.01 && Math.abs(a.pos.z)<.01);
    assert.equal(b.hp,b.def.hp_max);
  }
});

test("flame rush armor takes damage and holds its action only in the armored window, until knockdown", () => {
  for(const [frame,forceDown,holds] of [[8,false,false],[9,false,true],[50,false,true],[51,false,false],[22,true,false]]) {
    const w=duel(35),[a,b]=w.f;
    charge(w); w.tick();
    while(a.frame<frame) w.tick();
    const shot={...b.kit.main_shot, damage:42,down_value:forceDown?100:15};
    w.hit(b,a,shot,"shot");
    assert.equal(a.hp,a.def.hp_max-42);
    assert.equal(a.move?.variant==="flameRush",holds);
    assert.equal(!!a.down,forceDown);
    if(holds) {
      while(a.move) w.tick();
      assert.ok(Math.abs(a.pos.x-17.25)<.01);
    }
  }
});

test("Rin keeps one drawn sword through a melee link and sheathes it in recovery", () => {
  const [a]=duel(2).f;
  assert.equal(drawAmount(a),0);
  a.begin("melee");
  a.frame=a.move.startup_ticks;
  assert.equal(drawAmount(a),1);
  a.begin("melee_2");
  assert.equal(drawAmount(a),1);
  a.frame=a.move.startup_ticks+a.move.active_ticks+a.move.recovery_ticks-10;
  assert.equal(drawAmount(a),.5);
  a.frame+=4;
  assert.equal(drawAmount(a),0);
});

test("Rin's neutral inputs cross, return and finish beyond the opponent on the ground and in the air", () => {
  for (const height of [0,18]) {
    const w=duel(5.5),[a,b]=w.f;
    a.pos.y=b.pos.y=height;
    a.ground=b.ground=height===0;
    const hits=[], exits=[];let lastContactX;
    let queued=false;
    for (let i=0;i<140;i++) {
      const link=a.stop && !queued && a.move?.move_id!=="melee_3";
      const before=a.move;
      w.tick([!i || link ? press("melee") : {},{}]);
      if(link) queued=true;
      if(before!==a.move) queued=false;
      for(const e of w.events) if(e.type==="hit") {hits.push(e.move.move_id);lastContactX=b.pos.x;}
      if(a.move && a.frame===a.move.startup_ticks+a.move.active_ticks-1 && !a.stop)
        exits.push([a.pos.x-(b.down ? lastContactX : b.pos.x),a.face.x]);
    }
    assert.deepEqual(hits,["melee","melee_2","melee_3"]);
    assert.equal(exits.length,3);
    assert.ok(exits[0][0]>2 && exits[0][1]<-.5);
    assert.ok(exits[1][0]<-2 && exits[1][1]>.5);
    assert.ok(exits[2][0]>2 && exits[2][1]>.9);
    assert.ok(b.down);
    assert.equal(drawAmount(a),0);
  }
});

test("a single slash cannot hit through a wall or turn back automatically after a dodge", () => {
  for(const wall of [false,true]){
    const w=duel(5,wall ? {
      slide:(old,p)=>{if(old.x<3)p.x=Math.min(p.x,2.65);},
      clip:(p,d,n)=>d.x>0 ? Math.min(n,Math.max(0,(3-p.x)/d.x)) : n,
    } : {}), [a,b]=w.f;
    w.tick([press("melee"),{}]);
    while(a.frame<a.move.startup_ticks) w.tick();
    if(!wall)b.pos.z+=5;
    while(a.move)w.tick();
    assert.equal(a.hitCount,0);
    assert.equal(b.hp,b.def.hp_max);
    assert.ok(wall ? a.pos.x<=2.65 : a.pos.x>7 && Math.abs(a.pos.z)<.2);
  }
});

const kit=data.roster.rin.moves;
function until(w,predicate,input) {
  for(let i=0;i<200 && !predicate();i++) w.tick([input,{}]);
  assert.ok(predicate(),"condition missing on tick "+w.frame);
}

test("Rin's reverse draw is paced, uses the vault magazine, and retreats only a sword's reach",()=>{
  assert.equal(Object.keys(kit).length,8);
  assert.equal(Object.values(data.roster).reduce((n,d)=>n+Object.keys(d.moves).length+Object.keys(d.mecha).length,0),128);
  const back=kit.special_melee.branch;
  assert.deepEqual([back.input,back.variant,back.startup_ticks,back.active_ticks,back.recovery_ticks],
    ["back","reverseIai",9,11,23]);
  for(const [gap,wall,hit] of [[1.7,false,true],[5,false,false],[1.7,true,false]]) {
    const w=duel(gap,wall?{clip:(_p,_d,n)=>Math.min(.1,n)}:{}), [a,b]=w.f;
    w.tick([{...press("special_melee"),specialMeleeAxis:{x:-1,z:0}},{}]);
    assert.equal(a.move,back);
    until(w,()=>!a.move);
    assert.ok(Math.abs(a.pos.x+3.2)<.001 && a.ground);
    assert.equal(b.hp,b.def.hp_max-(hit?back.damage:0));
    assert.equal(a.ammo.special_melee.n,0);
    assert.equal(a.available("special_melee",kit.special_melee),false);
  }
});

test("Rin's butterfly thrust puts the point forward at torso height, while the retreat holds a reversed short blade",async()=>{
  const cur=await loadRig("rin"), gear=cur.gear[0];
  for (const thrust of [true,false]) {
    const w=duel(thrust?6.8:1.7), [a,b]=w.f;
    w.tick([{x:thrust?1:-1,press:[thrust?"melee":"special_melee"]}]);
    until(w,()=>a.struckAt.has(b.slot));
    cur.root.position.copy(a.pos);
    poseFighter(cur,a); placeGear(cur,a);
    assert.ok(gear.group.visible);
    const hand=gear.group.getWorldPosition(new Vector3());
    const direction=gear.group.localToWorld(new Vector3(0,1,0)).sub(hand).normalize().dot(a.launchDir);
    if (thrust) {
      assert.ok(a.move.butterflyThrust && hand.y>.72);
      assert.ok(direction>.98 && gear.blade.scale.y>.95);
      for(const knee of [cur.rig.limbs[3].bone,cur.rig.limbs[7].bone])
        assert.ok(knee.getWorldPosition(new Vector3()).y>.15);
    } else {
      assert.ok(direction<-.25 && gear.blade.scale.y<=.52);
    }
  }
});

test("the slip recovery accepts four offensive inputs and thunder routes into both mobility arts",()=>{
  for(const [from,targets] of [["special_shot",["melee","sub_shot","main_shot","charge_shot","special_melee"]],
      ["sub_shot",["special_shot","special_melee","charge_shot"]]]) {
    for(const next of targets) {
      const w=duel(22), [a]=w.f, hold=next==="charge_shot"?charging:{};
      if(next==="charge_shot") charge(w);
      w.tick([{...hold,...press(from)},{}]);
      until(w,()=>a.frame===kit[from].cancel_window_start,hold);
      w.tick([next==="main_shot"?{releaseShot:true}:next==="charge_shot"?{}:press(next),{}]);
      assert.equal(a.move,kit[next],from+" to "+next);
      assert.equal(a.canceledMove,kit[from]);
    }
  }
});

test("vault buffers both ranged exits on real contact and keeps recovery on whiff",()=>{
  for(const next of ["special_shot","sub_shot"]) {
    for(const hit of [false,true]) {
      const w=duel(hit?8:26),[a,b]=w.f;
      w.tick([press("special_melee"),{}]);
      until(w,()=>hit?a.struckAt.has(b.slot):a.frame===a.move.cancel_window_start);
      w.tick([press(next),{}]);
      if(hit) {
        until(w,()=>a.move===kit[next]);
        assert.equal(a.canceledMove,kit.special_melee);
      } else {
        until(w,()=>!a.move);
        assert.equal(a.ammo[next].n,kit[next].ammo_max);
      }
    }
  }
});

test("Expert Rin selects slip exits by distance and converts her own thunder hit using held CS",()=>{
  for(const [gap,next] of [[8,"melee"],[18,"sub_shot"]]) {
    const w=duel(gap),[a]=w.f,cpu=new Cpu(3,()=>.8);
    w.tick([press("special_shot"),{}]);
    until(w,()=>a.frame===a.move.cancel_window_start);
    w.tick([cpu.sample(w,a),{}]);
    assert.equal(a.move,kit[next]);
  }
  const approach=duel(20),[pilot]=approach.f, expert=new Cpu(3,()=>.8);
  for(let t=0;t<45 && pilot.move!==kit.sub_shot;t++) approach.tick([expert.sample(approach,pilot),{}]);
  assert.equal(pilot.canceledMove,kit.special_shot);
  assert.equal(pilot.move,kit.sub_shot);
  for(const miss of [false,true]) {
    const w=duel(14),[a,b]=w.f,cpu=new Cpu(3,()=>.8);
    const hits=[],conversions=[];
    for(let i=0;i<145;i++) {
      const prev=a.move;
      if(miss && prev===kit.sub_shot && a.moveSpent) b.pos.z=10;
      w.tick([cpu.sample(w,a),{}]);
      if(prev===kit.sub_shot && a.move===kit.charge_shot) conversions.push(b.stun);
      for(const e of w.events) if(e.type==="hit") hits.push(e.move.move_id);
      if(miss && prev===kit.sub_shot && !a.move) break;
    }
    if(miss) assert.deepEqual(conversions,[]);
    else {
      assert.deepEqual(hits,["sub_shot","charge_shot"]);
      assert.ok(conversions.length===1 && conversions[0]>0);
    }
  }
});

test("Noto seats once on the drawn blade's recovery clock and a canceled vault stays silent",()=>{
  for(const slot of ["special_melee","melee_3"]) for(const interrupt of [false,true]) {
    const w=duel(8),[a]=w.f, clicks=[];
    assert.ok(a.begin(slot));
    for(let t=0;t<115;t++) {
      w.tick([interrupt && t===12 ? press("step") : {},{}]);
      for(const e of w.events) if(e.type==="sayaSeat") clicks.push([e.move.move_id,drawAmount(a)]);
    }
    assert.deepEqual(clicks,interrupt?[]:[[slot,0]]);
  }
});

test("the live Rin rig drives all joints, holds hitstop, and tracks the lock across the full replay",()=>{
  const root=fileURLToPath(new URL("../",import.meta.url));
  const dir=mkdtempSync(join(root,".rin-audit-"));
  try {
    const out=join(dir,"audit.json");
    execFileSync(process.execPath,[join(root,"scripts/audit-character-rsi.mjs"),"--fighter","rin","--out",out]);
    const {kit,skeleton,motion}=JSON.parse(readFileSync(out)).forms.rin;
    assert.equal(skeleton.jointCount,16); assert.deepEqual(skeleton.undrivenJoints,[]);
    assert.ok(kit.accents.reachableCount>=10);
    assert.ok(motion.headGazeErrorDeg.samples>0 && motion.headGazeErrorDeg.p95<=8);
    assert.ok(motion.maxBoneError<=.001 && motion.holdComparisons>0 && motion.maxHoldDrift<=.0001);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test("Rin spots an offset lock in stance and on every frame of each non-crossing windup",async()=>{
  const cur=await loadRig("rin"), head=cur.rig.head;
  const errors=[];
  for(const m of [null,kit.main_shot,kit.sub_shot,kit.special_shot,kit.charge_shot,kit.special_melee,kit.special_melee.branch]) {
    const w=duel(9),[a,b]=w.f;
    b.pos.set(3,2,8);
    if(m) assert.ok(a.begin(m.move_id,m));
    for(let i=0;i<(m?.startup_ticks ?? 1);i++) {
      poseFighter(cur,a);
      const gaze=cur.rig.gazeAxis.clone().applyQuaternion(head.getWorldQuaternion(new Quaternion()));
      const target=b.pos.clone().add(new Vector3(0,1,0)).sub(head.getWorldPosition(new Vector3()));
      errors.push(gaze.angleTo(target)*180/Math.PI);
      w.tick();
    }
  }
  errors.sort((a,b)=>a-b);
  assert.ok(errors[Math.ceil(errors.length*.95)-1]<=8);
});

test("the saya crest and blade envelopes own independent shader clocks and release their transient materials",()=>{
  const w=duel(12);
  w.tick([{releaseShot:true},{}]); until(w,()=>w.weapons.length>0);
  const bolt=w.weapons[0], p=weaponArt(bolt), mirror=weaponArt(bolt), fire=buildBladeFire();
  for(const material of [p.userData.sayaInk.material,fire.material]) {
    assert.ok(material.isShaderMaterial && material.transparent && !material.depthWrite);
    assert.match(material.vertexShader,/uniform float tick/);
    assert.match(material.fragmentShader,/uniform float tick/);
  }
  assert.ok(p.children.some(c=>c.material?.uniforms?.speed && c.material.uniforms.tint));
  const left=p.userData.sayaInk,right=mirror.userData.sayaInk;
  assert.equal(left.geometry,right.geometry);
  assert.notEqual(left.material.uniforms.tick,right.material.uniforms.tick);
  placeWeapon(p,{...bolt,age:8}); placeWeapon(mirror,{...bolt,age:3});
  assert.deepEqual([left.material.uniforms.tick.value,right.material.uniforms.tick.value],[8,3]);
  let freed=0;
  for(const material of [left.material,right.material,fire.material])
    material.addEventListener("dispose",()=>freed++);
  disposeTransient(p); disposeTransient(mirror); disposeTransient(fire);
  assert.equal(freed,3);
});

test("Rin's close-ups require her own real contact, and both Awakening beats belong to her seat",()=>{
  for(const id of ["charge_shot","special_melee","melee_3"]) for(const whiff of [true,false]) {
    const w=duel(whiff?35:id==="special_melee"?9:5),[a,b]=w.f;
    const view={actionCameraEnabled:true,reducedMotion:{matches:false},models:[{},{}],clip:(_p,_d,n)=>n};
    const seat={slot:a.slot,actionCam:createActionCamera(),camera:new PerspectiveCamera(46,1.6,.12,650),look:new Vector3()};
    seat.camera.position.set(0,2,-6);
    const mode=(actor=a,partner=b)=>{
      sampleActionCamera(seat,actor,partner,1/60,w.frame,true,w.f,view);
      return seat.actionCam.mode;
    };
    assert.ok(a.begin(id));
    let sawHit=false;
    while(a.move) {
      w.tick();
      if(a.struckAt.has(b.slot) && a.move && !sawHit) {
        assert.equal(mode(),"clashCloseup");
        assert.equal(mode(b,a),null);
        sawHit=true;
      } else if(!sawHit) {
        view.models[b.slot].impact={move:a.move,attackerSlot:b.slot,delivery:"contact",frame:w.frame};
        assert.equal(mode(),null);
      }
    }
    assert.equal(sawHit,!whiff);
    if(!whiff) continue;
    a.awaken(); assert.ok(a.begin("ultimate"));
    for(const beat of [1,2]) {
      if(beat===2) until(w,()=>a.move===a.ultimate.nextStage);
      assert.equal(mode(),"finisherCutin");
      assert.equal(seat.actionCam.beat,beat);
      assert.ok(Number.isFinite(seat.actionCam.yaw));
      assert.equal(mode(b,a),null);
    }
  }
});

test("in a Rin mirror the victim keeps the chase camera through the opposing slam and Awakening",()=>{
  const w=new Match(data,["rin","rin"],{P1Spawn:[0,0,0],EnemySpawn:[8,0,0],radius:60});
  const [victim,attacker]=w.f;
  const view={actionCameraEnabled:true,reducedMotion:{matches:false},models:[{},{}],clip:(_p,_d,n)=>n};
  const seats=w.f.map(a=>({slot:a.slot,actionCam:createActionCamera(),
    camera:new PerspectiveCamera(46,1.6,.12,650),look:new Vector3(0,1,0)}));
  const modes=()=>w.f.map((a,i)=>{
    sampleActionCamera(seats[i],a,a.opponent,1/60,w.frame,true,w.f,view);
    return seats[i].actionCam.mode;
  });
  assert.ok(attacker.begin("special_melee"));
  assert.deepEqual(modes(),[null,null]);
  until(w,()=>w.events.some(e=>e.type==="hit" && e.a===victim && e.attacker===attacker));
  const hit=w.events.find(e=>e.type==="hit");
  view.models[0].impact={...hit,attackerSlot:attacker.slot};
  assert.deepEqual(modes(),[null,"clashCloseup"]);
  until(w,()=>!attacker.move && !victim.stun);
  attacker.awaken(); assert.ok(attacker.begin("ultimate"));
  assert.deepEqual(modes(),[null,"finisherCutin"]);
});

test("both WebGL captures compile Rin's shaders and retire three mirrored passes with constant GPU counts",()=>{
  const report=JSON.parse(readFileSync(new URL("../media/character-rsi-w12-gpu.json",import.meta.url)));
  for(const [i,runs] of [report.showcases,report.webgl1Showcases].entries()) {
    const row=runs.find(r=>r.form==="rin");
    assert.equal(row.form,"rin");
    assert.match(row.version,i?/^WebGL 1/:/^WebGL 2/);
    for(const key of ["webglErrors","shaderErrors","failedPrograms","consoleErrors","pageErrors"]) assert.equal(row[key],0,key);
    assert.equal(row.rinResources.length,3);
    for(const reading of row.rinResources) {
      assert.ok(reading.geometries>0 && reading.textures>0 && reading.programs>0);
      assert.deepEqual(reading,row.rinResources[0]);
    }
    const clashes=row.tiles.filter(t=>t.mode==="clashCloseup");
    assert.deepEqual(clashes.map(t=>t.move),["flameRush","vaultCut","melee_3"]);
    assert.ok(clashes.every(t=>t.confirmed && t.cameraOwner===0 && !t.frustum.outside));
    assert.deepEqual(row.tiles.filter(t=>t.mode==="finisherCutin").map(t=>t.beat),[1,2]);
    assert.deepEqual(row.tiles.filter(t=>t.projectile).map(t=>t.projectile),["saya_wave","thunder_wave"]);
    assert.equal(row.tiles.find(t=>t.label.startsWith("Noto")).draw,0);
  }
});
