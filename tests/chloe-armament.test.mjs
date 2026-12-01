import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CHARGE_TICKS, Match, prepare } from "../web/combat.js";
import { Box3, Vector3 } from "three";
import { View } from "../web/view.js";
import { jetNames, wholeLeg } from "../web/chloe.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
function arena(terrain={}) {
  return new Match(data,["chloe","dual_k"],{P1Spawn:[0,0,0],EnemySpawn:[19,0,0],radius:100},terrain);
}
function charge(w) {
  for(let i=0;i<CHARGE_TICKS;i++) w.tick([{held:{main_shot:true}},{}]);
  w.tick([{},{}]);
  assert.equal(w.f[0].move.variant,"bindArray");
}
test("six separate modules bind once, slash once, and fire from overhead and both flanks",()=>{
  const w=arena(), [a,b]=w.f;
  const limbs=new Set(), timings=[[],[],[],[],[],[]], beamOrigins=new Set(), cuts=[], binds=[];
  w.tick([{press:["special_shot"]},{}]);
  for(let i=0;i<190;i++) {
    w.tick();
    for(const s of w.weapons) if(s.type==="limb") limbs.add(s);
    for(const e of w.events) {
      if(e.type==="hit" && e.move.variant==="satelliteCut") cuts.push(e);
      if(e.type==="hit" && e.move.variant==="bindRay") {
        assert.equal(b.stun,76);
        assert.equal(e.delivery,"beam");
        binds.push(e);
      }
      if(e.type==="active" && e.move.variant==="bindRay") {
        const emitter=[...limbs].find(s=>s.pos.distanceToSquared(e.pos)<1e-8);
        assert.equal(emitter.beamLength,0); beamOrigins.add(emitter.index);
        timings[emitter.index].push(i);
      }
      if(e.type==="fire" && ["overheadPulse","satellitePulse"].includes(e.move.variant)) {
        const shooter=[...limbs].find(s=>s.pos.distanceToSquared(e.pos)<1e-8);
        assert.ok(shooter);
        if(e.move.variant==="overheadPulse") {
          assert.equal(shooter.index,1);
          assert.ok(e.pos.y>b.pos.y+4 && shooter.dir.y<-.9);
        } else {
          assert.ok(Math.abs(e.pos.z-b.pos.z)>3 && [2,3].includes(shooter.index));
        }
        timings[shooter.index].push(i);
      }
    }
  }
  assert.equal(limbs.size,6);
  assert.ok([...limbs].every(s=>s.mask===(1<<s.index)));
  assert.deepEqual([...beamOrigins].sort(),[4,5]);
  assert.equal(binds.length,1);
  assert.equal([...limbs].filter(s=>s.swordDir).length,1);
  assert.deepEqual(timings.slice(1).map(times=>times.length),[2,3,2,1,1]);
  assert.deepEqual(timings.slice(1,4).map(times=>times.slice(1).map((t,i)=>t-times[i])),[[27],[8,8],[18]]);
  assert.ok(timings[5][0]-timings[4][0]>=10);
  assert.equal(cuts.length,1);
  assert.equal(cuts[0].delivery,"contact");
  assert.equal(a.partsAway,0);
  assert.equal(a.available("melee"),true);
});
test("CS opens two whole arms and two whole legs beside the caster and holds four forward rays",()=>{
  for(const range of [19,55]) {
    const w=arena(),[a,b]=w.f;
    b.pos.x=range;
    charge(w);
    const lit=new Set(), channels=[], hits=[];
    for(let i=0;i<130;i++) {
      w.tick();
      assert.ok(!w.weapons.some(s=>s.type==="bolt"));
      const parts=w.weapons.filter(s=>s.type==="limb");
      for(const s of parts) {
        assert.ok(s.pos.distanceTo(a.pos)<2.3);
        if(s.phase!=="bind") continue;
        assert.ok(s.dir.x>.98);
        assert.ok(Math.abs(s.beamLength-(s.age-s.fireAt)*s.m.beam_extend_mps/60)<1e-8);
        lit.add(s.index);
      }
      if(parts.some(s=>s.phase==="bind")) {
        assert.deepEqual(parts.map(s=>s.mask),[1,2,wholeLeg(2),wholeLeg(3)]);
        assert.ok(parts.every(s=>s.phase==="bind"));
        assert.equal(a.partsAway,63);
        assert.ok(parts[0].pos.z*parts[1].pos.z<0 && parts[2].pos.z*parts[3].pos.z<0);
        channels.push(i);
      }
      for(const e of w.events) if(e.type==="hit") {
        assert.equal(e.move.variant,"arrayRay");
        assert.equal(e.delivery,"beam");
        assert.equal(b.stun,76);
        hits.push(e);
      }
    }
    assert.equal(channels.length,24);
    assert.equal(lit.size,4);
    assert.equal(hits.length,1);
    assert.equal(a.partsAway,0);
    assert.equal(a.ammo.charge_shot.cd,0);
  }
});
test("all six segments must dock for CS, charge still builds, and interruption during startup detaches nothing",()=>{
  const w=arena(),[a,b]=w.f;
  for(let i=0;i<6;i++) {
    a.partsAway=1<<i;
    assert.equal(a.available("charge_shot"),false);
  }
  for(let i=0;i<CHARGE_TICKS;i++) w.tick([{held:{main_shot:true}},{}]);
  assert.equal(a.charge,CHARGE_TICKS);
  a.partsAway=0;
  w.tick();
  assert.equal(a.move.variant,"bindArray");
  w.hit(b,a,b.kit.main_shot,"shot");
  for(let i=0;i<45;i++) w.tick();
  assert.equal(a.partsAway,0);
  assert.ok(!w.weapons.length);
});
test("canceling a deployed formation recalls every limb before the four CS emitters launch",()=>{
  const w=arena(),[a,b]=w.f,held={main_shot:true};
  b.pos.x=36;
  for(let i=0;i<CHARGE_TICKS;i++) w.tick([{held}]);
  w.tick([{held,press:["special_shot"]}]);
  const sortie=a.move;
  while(!a.partsAway) w.tick([{held}]);
  for(let i=0;i<21;i++) w.tick([{held}]);
  assert.equal(a.move,sortie);
  assert.equal(a.partsAway,63);
  w.tick();
  assert.equal(a.move,a.kit.charge_shot);
  assert.equal(a.canceledMove,sortie);
  assert.ok(w.weapons.filter(s=>s.type==="limb" && s.m===sortie).every(s=>s.phase==="return"));
  let launches=0;
  for(let i=0;i<220;i++) {
    w.tick();
    const parts=w.weapons.filter(s=>s.type==="limb");
    const mask=parts.reduce((occupied,s)=>{
      assert.equal(occupied & s.mask,0);
      return occupied | s.mask;
    },0);
    assert.equal(mask,a.partsAway);
    launches+=w.events.filter(e=>e.type==="fire" && e.move===a.kit.charge_shot).length;
  }
  assert.equal(launches,4);
  assert.equal(a.partsAway,0);
});
test("CS drops its beams and recalls after the channel is interrupted",()=>{
  const w=arena(),[a,b]=w.f;
  charge(w);
  while(!w.weapons.some(s=>s.phase==="bind")) w.tick();
  w.hit(b,a,b.kit.main_shot,"shot");
  w.tick();
  assert.ok(!w.weapons.some(s=>s.phase==="bind"));
  for(let i=0;i<10;i++) w.tick();
  assert.equal(a.partsAway,0);
});
test("the ordinary relay launches an entire leg with the opposite arm, alternating diagonals",()=>{
  const w=arena(),[a]=w.f;
  for(const [arm,shin] of [[0,3],[1,2]]) {
    w.tick([{held:{main_shot:true}},{}]); w.tick();
    while(!w.weapons.length) { w.tick(); assert.ok(a.move); }
    const payloads=w.weapons.filter(s=>s.type==="limb");
    assert.deepEqual(payloads.map(s=>s.mask),[1<<arm,wholeLeg(shin)]);
    assert.equal(a.partsAway,(1<<arm)|wholeLeg(shin));
    const hits=[];
    for(let i=0;i<125;i++){
      w.tick();
      hits.push(...w.events.filter(e=>e.type==="hit" && e.move.variant==="relay"));
    }
    if(arm===0){
      assert.deepEqual(hits.map(e=>e.hpLost),[76,64]);
      assert.equal(hits.at(-1).comboDamage,140);
    }
    assert.equal(a.partsAway,0);
  }
});
test("stepping during deployment leaves the bind rays and downward fire at the last tracked position",()=>{
  const w=arena(),[a,b]=w.f;
  w.tick([{press:["special_shot"]},{}]);
  while(!w.weapons.length) w.tick();
  const oldAim=b.pos.clone().setY(1), before=b.hp;
  w.tick([{}, {press:["step"],z:1}]);
  let beamsFired=false;
  for(let i=0;i<140;i++) {
    w.tick([{}, {z:1}]);
    for(const s of w.weapons.filter(s=>s.type==="limb")) {
      assert.equal(s.locked,false);
      assert.ok(s.lastAim.distanceTo(oldAim)<.001);
    }
    if(w.events.some(e=>e.type==="active" && e.move.variant==="bindRay")) beamsFired=true;
  }
  assert.ok(beamsFired); assert.equal(b.hp,before); assert.equal(a.partsAway,0);
});
test("cover between the deployed thighs and the target clips the visible rays and prevents paralysis",()=>{
  const w=arena();
  w.tick([{press:["special_shot"]},{}]);
  while(!w.weapons.some(s=>s.bindMove && s.phase==="sight")) w.tick();
  const thighs=w.weapons.filter(s=>s.bindMove);
  w.terrain.clip=(p,dir,length)=>{
    const emitter=thighs.find(s=>s.pos.distanceToSquared(p)<1e-8 && ["sight","bind"].includes(s.phase));
    return emitter && dir.dot(emitter.dir)>.99 ? Math.min(1.2,length) : length;
  };
  const clipped=new Set();
  for(let i=0;i<100;i++) {
    w.tick();
    for(const s of thighs) if(s.phase==="bind") {
      assert.equal(s.beamLength,s.age===s.fireAt ? 0 : 1.2);
      clipped.add(s);
    }
    assert.ok(!w.events.some(e=>e.type==="hit" && e.move.variant==="bindRay"));
  }
  assert.equal(clipped.size,2);
});
test("the overhead arm regains its firing height when a tracked target climbs",()=>{
  const w=arena(),[,b]=w.f;
  w.tick([{press:["special_shot"]},{}]);
  while(!w.weapons.some(s=>s.index===1 && s.phase==="sight")) w.tick();
  b.ground=false; b.pos.y+=5; b.vel.y=4;
  let shots=0;
  for(let i=0;i<110;i++) {
    w.tick();
    for(const e of w.events) if(e.type==="fire" && e.move.variant==="overheadPulse") {
      assert.ok(e.pos.y>b.pos.y+4);
      const bullet=w.weapons.find(s=>s.type==="bolt" && s.m===e.move);
      assert.ok(bullet.dir.y<-.9);
      shots++;
    }
  }
  assert.equal(shots,2);
});
test("Chloe's asset contains full shoulder-to-hand arms and independently skinned thighs and shins",()=>{
  const bytes=readFileSync(new URL("../assets/fighters/chloe.glb",import.meta.url));
  const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  const bounds=jetNames.map(name=>{
    const node=gltf.nodes.find(n=>n.name===name);
    assert.ok(node && Number.isInteger(node.skin));
    const attrs=gltf.meshes[node.mesh].primitives[0].attributes;
    assert.ok(Number.isInteger(attrs.JOINTS_0) && Number.isInteger(attrs.WEIGHTS_0));
    return gltf.accessors[attrs.POSITION];
  });
  for(const i of [0,1]) {
    const arm=bounds[i],shin=bounds[2+i],thigh=bounds[4+i];
    assert.ok(arm.max[1]-arm.min[1]>.58);
    assert.ok(thigh.max[1]-thigh.min[1]>.45 && shin.max[1]-shin.min[1]>.5);
    assert.ok(Math.abs(thigh.min[1]-shin.max[1])<.13);
  }
});
test("an impassable wall stops the sword and both kinds of ray, without suppressing the firing schedule",()=>{
  const wall={clip(p,d,limit){return d.x>0 && p.x<=8 ? Math.min(limit,(8-p.x)/d.x) : limit;}};
  for(const key of ["special_shot","charge_shot"]) {
    const w=arena(wall),[a,b]=w.f;
    if(key==="charge_shot") charge(w);
    else w.tick([{press:[key]},{}]);
    let deployed=false, bolts=0, beams=0;
    for(let i=0;i<185;i++){
      w.tick(); deployed ||= !!a.partsAway;
      bolts+=w.events.filter(e=>e.type==="fire" && ["satellitePulse","overheadPulse"].includes(e.move?.variant)).length;
      beams+=w.events.filter(e=>e.type==="active" && ["bindRay","arrayRay"].includes(e.move?.variant)).length;
      for(const s of w.weapons.filter(s=>s.type==="limb")) assert.ok(s.pos.x<=8.001);
    }
    assert.ok(deployed);
    assert.equal(bolts,key==="charge_shot"?0:7);
    assert.equal(beams,key==="charge_shot"?1:2);
    assert.equal(b.hp,b.def.hp_max);
    assert.equal(a.partsAway,0);
  }
});

function solidTerrain(boxes) {
  return Object.assign(Object.create(View.prototype),{floorBase:0,
    solids:boxes.map(([min,max])=>new Box3(new Vector3(...min),new Vector3(...max)))});
}

function swing(w, opponentInput = () => ({})) {
  const hits=[];
  for(let frame=0;frame<110;frame++) {
    w.tick([frame===0 ? {specialMeleeAxis:{x:0,z:1},press:["special_melee"]} : {},opponentInput(frame)]);
    hits.push(...w.events.filter(e=>e.type==="hit" && e.move.variant==="horizon"));
  }
  return hits;
}
test("Horizon Cleaver cuts across both flanks once, including bearings between active ticks",()=>{
  for(const angle of [-89,-74,0,76,89,120]) {
    const w=arena(), [a,b]=w.f, radians=angle*Math.PI/180;
    a.lock=false; a.face.set(1,0,0);
    b.pos.set(39*Math.cos(radians),0,39*Math.sin(radians));
    assert.equal(swing(w).length, Math.abs(angle)<=90 ? 1 : 0, "bearing "+angle);
  }
});
test("Horizon Cleaver sets the cut plane at release for small height differences and respects cover",()=>{
  const roof=[[18,0,-2],[23,2.8,2]];
  for(const [casterY,targetY,boxes,expected] of [
    [0,2.8,[roof],1], [2.8,0,[[[-2,0,-2],[2,2.8,2]]],1],
    [0,2.8,[roof,[[7,0,-2],[9,6,2]]],0], [0,12,[[[18,0,-2],[23,12,2]]],0],
  ]) {
    const w=arena(solidTerrain(boxes)), [a,b]=w.f;
    a.pos.y=casterY; b.pos.y=targetY;
    assert.equal(swing(w).length,expected,"heights "+[casterY,targetY]+" boxes "+boxes.length);
  }
  const w=arena();
  assert.equal(swing(w,()=>w.f[0].moveSpent ? {held:{jump:true}} : {}).length,0,
    "a target that climbs clear after the blade commits can evade");
});
test("Horizon Cleaver crosses both enemies in a team match but cannot strike its ally or reach past its tip",()=>{
  const stage={P1Spawn:[0,0,0],EnemySpawn:[20,0,0],radius:100};
  const w=new Match(data,["chloe","dual_k","rin","chloe"],stage),[a,b,ally,other]=w.f;
  a.pos.set(0,0,0); a.face.set(1,0,0);
  b.pos.set(20,0,0); ally.pos.set(18,0,6); other.pos.set(3,0,-30);
  const hits=swing(w);
  assert.deepEqual(hits.map(e=>e.a.slot).sort(),[1,3]);
  assert.ok(hits.every(e=>e.damage===180));
  assert.equal(ally.hp,ally.def.hp_max);
  const far=arena();far.f[1].pos.x=42;
  assert.equal(swing(far).length,0);
});
test("K gun pods lead a strafing target and launch rounds with limited inherited steering",()=>{
  const w=arena(),[,b]=w.f;
  let round,shooter;
  for(let i=0;i<140&&!round;i++) {
    w.tick([i===0 ? {press:["special_shot"]} : {},{z:1}]);
    // Observe one shin without a thigh paralysing the moving target first.
    w.weapons=w.weapons.filter(s=>s.type!=="limb" || s.index===2);
    round=w.weapons.find(s=>s.m.variant==="satellitePulse" && s.age===0);
    if(round) shooter=w.weapons.find(s=>s.type==="limb" && s.pos.distanceToSquared(round.pos)<1e-6);
  }
  assert.ok(round?.locked && shooter);
  const direct=b.pos.clone().add(new Vector3(0,1,0)).sub(round.pos).normalize();
  assert.ok(round.dir.z>direct.z+.005,"gun leads laterally at release");
  const before=round.dir.clone();
  w.tick([{}, {z:1}]);
  assert.ok(before.angleTo(round.dir)>1e-5 && before.angleTo(round.dir)<.04);
  const committed=round.dir.clone();
  w.tick([{}, {press:["step"],z:-1}]);
  assert.equal(round.locked,false);
  assert.ok(round.dir.distanceTo(committed)<1e-8);
});
test("K coasts after Step and tracks a target reversing through ordinary BD",()=>{
  for(const evade of ["step","boost"]) {
    const w=arena(),[,b]=w.f;
    w.tick([{press:["special_shot"]},{z:1}]);
    while(!w.weapons.some(s=>s.type==="limb" && s.age===8)) w.tick([{}, {z:1}]);
    const pod=w.weapons.find(s=>s.index===2), seen=pod.lastAim.clone();
    w.tick([{}, {press:[evade],z:-1}]);
    for(let i=0;i<21;i++) w.tick([{}, {z:-1}]);
    assert.equal(pod.locked,evade==="boost");
    if(evade==="boost") assert.ok(pod.lastAim.z<seen.z);
    else assert.ok(pod.lastAim.z>seen.z+.15 && pod.lastAim.z<seen.z+1.6, "bounded coast "+evade);
    assert.ok(b.pos.z<seen.z, "target reversed independently");
    let count=0;
    for(let i=0;i<95;i++) {
      w.tick();
      for(const shot of w.weapons.filter(s=>s.type==="bolt" && s.age===0)) {
        assert.equal(shot.locked,evade==="boost");count++;
      }
    }
    assert.ok(count>0);
  }
});
test("K clears a low wall and fires all three guns and two rays on the far side",()=>{
  const terrain=solidTerrain([[[4,0,-10],[8,3,10]]]);
  const w=arena(terrain), shots=[];
  w.tick([{press:["special_shot"]},{}]);
  for(let i=0;i<185;i++) {
    w.tick();
    for(const s of w.weapons.filter(s=>s.type==="limb" && s.phase!=="return")) {
      assert.ok(!terrain.solids[0].containsPoint(s.pos));
    }
    for(const e of w.events) if((e.type==="active" && e.move.variant==="bindRay") ||
      (e.type==="fire" && ["overheadPulse","satellitePulse"].includes(e.move.variant))) shots.push(e.pos.x);
  }
  assert.equal(shots.length,9);
  assert.ok(shots.every(x=>x>8));
  assert.equal(w.f[0].partsAway,0);
});
test("diving satellite modules and relay limbs skim a roof before dropping to the lower target",()=>{
  const roof=solidTerrain([[[-3,0,-3],[2,9,3]], [[3,0,-9],[17,5,9]]]);
  for(const skill of ["special_shot","main_shot"]) {
    const w=new Match(data,["chloe","dual_k"],{P1Spawn:[0,9,0],EnemySpawn:[21,0,0],radius:80},roof);
    let nearRoof=[], shots=0;
    w.tick([skill==="main_shot"?{held:{main_shot:true}}:{press:[skill]},{}]);
    for(let i=0;i<170;i++) {
      w.tick();
      for(const s of w.weapons.filter(s=>s.type==="limb" && s.phase!=="return")) {
        if(s.pos.x>4 && s.pos.x<16) {
          assert.ok(s.pos.y>=5.75,skill);
          if(s.pos.y<6.15) nearRoof.push(s.pos.x);
        }
      }
      shots+=w.events.filter(e=>e.type==="fire" && /Pulse/.test(e.move?.variant)).length;
    }
    assert.ok(Math.max(...nearRoof)-Math.min(...nearRoof)>1,skill+" must actually travel along the roof");
    assert.equal(shots,skill==="main_shot"?0:7);
    assert.equal(w.f[0].partsAway,0);
  }
});

test("K can bind a target entering the far extension after the aim was cut",()=>{
  const w=arena(),[,b]=w.f;
  w.tick([{press:["special_shot"]},{}]);
  let thigh;
  for(let i=0;i<130 && !thigh;i++){
    w.tick();
    thigh=w.weapons.find(s=>s.index===4 && s.phase==="sight" && s.age+1===s.fireAt);
  }
  assert.ok(thigh);
  const direction=thigh.lastAim.clone().sub(thigh.pos).normalize();
  b.trackEpoch++;
  b.pos.copy(thigh.pos).addScaledVector(direction,36);
  b.pos.y-=1;
  w.tick();
  assert.equal(thigh.locked,false);
  assert.equal(thigh.phase,"bind");
  assert.equal(thigh.beamLength,0);
  for(let tick=1;tick<Math.ceil(36/(thigh.m.beam_extend_mps/60));tick++) {
    assert.equal(b.stun,0);
    w.tick();
  }
  assert.equal(b.stun,0);
  w.tick();
  assert.equal(b.stun,76);
  assert.ok(w.events.some(e=>e.type==="hit" && e.move.variant==="bindRay"));
});
