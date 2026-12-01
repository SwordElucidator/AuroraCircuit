import {solidVertices} from "./measure-projectile-shapes.mjs";
// White-box scenarios use the packaged fighters and an unobstructed, metric test lane.
import assert from "node:assert/strict";
import {Vector3} from "three";
import {projectileDuel} from "./measure-projectiles.mjs";
import {advanceWeapons, dispatch} from "../web/weapons.js";
import {placeWeapon, weaponArt} from "../web/weapon-art.js";
import {FIGHTER_RADIUS} from "../web/arena-collision.js";
import {redReticle, yellowLock} from "../web/combat.js";

const v=(x=0,y=0,z=0)=>new Vector3(x,y,z);
const heldBD={x:1,held:{boost:true}};
const near=(actual,goal,tolerance,label)=>assert.ok(Math.abs(actual-goal)<=tolerance,
  `${label}: ${actual} (expected ${goal} ± ${tolerance})`);

function spectrumTrial(distance,defense,at) {
  const w=projectileDuel("melody",distance), [a,b]=w.f, art=new Map();
  let fire, hit, entered=false, blocked=false, error=0;
  for(let f=1; f<=150; f++) {
    const target=b.pos.clone().add(v(0,1,0));
    const input=f<at || !defense ? {} : {x:defense==="shield" ? 0 : -1,
      press:f===at ? [defense] : [],held:{up:defense==="shield",boost:defense==="boost"}};
    w.tick([f===1 ? {press:["special_shot"]} : {},input]);
    const rays=w.weapons.filter(s=>s.a===a && s.type==="beam" && s.m.variant==="fullSpectrum");
    if(rays.length && !fire) {
      fire=f;
      assert.equal(rays.length,5,"opening ports");
      assert.ok(rays.every(s=>s.length===0),"nonzero beam on ignition");
    }
    const damaged=w.events.some(e=>e.a===b && e.delivery==="beam" && e.type==="hit");
    if(!defense && !hit && rays.length) {
      let crossed=false;
      for(const s of rays) {
        if(!art.has(s)) art.set(s,{mesh:weaponArt(s),last:0});
        const state=art.get(s);
        assert.ok(s.length>=state.last && s.length<=state.last+s.m.beam_extend_mps/60+1e-7,"beam growth");
        state.last=s.length;
        placeWeapon(state.mesh,s);state.mesh.updateMatrixWorld(true);
        const tip=state.mesh.userData.beam.localToWorld(v(0,.5,0));
        error=Math.max(error,tip.distanceTo(s.pos.clone().addScaledVector(s.dir,s.length)));
        const along=target.clone().sub(s.pos).dot(s.dir);
        const axis=s.pos.clone().addScaledVector(s.dir,along);
        crossed ||= along>0 && target.distanceTo(axis)<=s.radius+.48 && tip.clone().sub(axis).dot(s.dir)>=0;
      }
      assert.equal(damaged,crossed,`${distance}m F${f} visual front vs damage`);
    }
    if(damaged) hit??=f;
    if(f===at) entered=b.mobility===({step:"step",boost:"bd",shield:"shield"})[defense];
    blocked ||= w.events.some(e=>e.a===b && e.type==="shieldBlock");
  }
  return {fire,hit,error,escaped:entered && !hit && b.hp===b.def.hp_max && (defense!=="shield" || blocked)};
}

export function spectrum() {
  const distances=[5,15,25,35], idle=distances.map(d=>spectrumTrial(d));
  const fire=idle[0].fire, hits=idle.map(r=>r.hit), error=Math.max(...idle.map(r=>r.error));
  assert.ok(fire>0 && idle.every(r=>r.fire===fire),"missing or inconsistent ignition");
  assert.ok(hits.every((hit,i)=>hit>(i ? hits[i-1] : fire)),"first hit must increase with range: "+hits);
  assert.ok(error<1e-6,"rendered tip error: "+error);
  const windows=[];
  for(const i of [2,3]) {
    const last=["step","shield","boost"].map(action=>{
      let end=fire-1;
      for(let f=fire; f<=hits[i] && spectrumTrial(distances[i],action,f).escaped; f++) end=f;
      assert.ok(end>=fire+1,`${distances[i]}m ${action} closes at F${end}`);
      return end;
    });
    windows.push(`${distances[i]}m ${last.join("/")}`);
  }
  return `出光 F${fire}；5/15/25/35m 首中 F${hits.join("/")}；前端误差 ${error.toExponential(1)}m；从出光连续零伤至 F（Step/盾/BD）${windows.join("，")}`;
}

export function mobility() {
  function run(input,frames) {
    const w=projectileDuel("melody",25), a=w.f[0], trace=[];
    for(let f=1;f<=frames;f++){
      w.tick([input(f)]);
      trace[f]={x:a.pos.x,y:a.pos.y,vx:a.vel.x,ground:a.ground,state:a.mobility};
    }
    return trace;
  }
  const step=run(f=>f===1 ? {x:1,press:["step"]} : {},90);
  const tap=run(f=>f<=12 ? {x:1,press:f===1 ? ["boost"] : []} : {},90);
  const short=run(f=>f<=12 ? heldBD : {},90), cruise=run(()=>heldBD,36);
  const arc=run(f=>f<=12 ? heldBD : f===13 ? {press:["jump"]} : {},120);
  const apex=seq=>Math.max(...seq.map(p=>p.y));
  const tail=step[90].x-step[10].x;
  const air=apex(short.slice(1)), end=arc.slice(13).find(p=>p.ground);
  near(step[90].x,3.55,.25,"Step stop");assert.ok(tail>=0 && tail<=.45);
  for(const trace of [tap,short]) {
    const drift=trace[90].x-trace[12].x;
    near(trace[90].x,4.8,.4,"BD stop");assert.ok(drift>0 && drift<=2.10);
    near(trace[90].x,trace[36].x,.001,"BD drift");near(apex(trace.slice(1)),.42,.02,"BD clearance");
  }
  near(step[90].x,step[24].x,.001,"Step drift");
  assert.equal(cruise[36].state,"bd");
  near(cruise[36].x,9.97,.05,"cruise");near(cruise[36].vx,17.18,.05,"cruise speed");
  assert.ok(end && arc[13].state==="inertiaJump","BD jump did not take off and land");
  const rise=apex(arc.slice(13))-arc[12].y, travel=end.x-arc[12].x;
  near(rise,3.15,.03,"arc height");near(travel,12.74,.08,"arc range");
  return `Step 停/尾 ${step[90].x.toFixed(2)}/${tail.toFixed(2)}m；12F 点按/按住 BD 停 ${tap[90].x.toFixed(2)}/${short[90].x.toFixed(2)}m，高 ${air.toFixed(2)}m；36F ${cruise[36].x.toFixed(2)}m、${cruise[36].vx.toFixed(2)}m/s；惯性跳升/距 ${rise.toFixed(2)}/${travel.toFixed(2)}m`;
}

export function boltHead() {
  const outcomes=[];
  let error=0, radius;
  for(const margin of [null, -.15, .15]) {
    const w=projectileDuel("melody",15),[a,b]=w.f;
    a.lock=false;a.face.set(0,0,1);dispatch(w,a,b,a.kit.main_shot);
    const s=w.weapons[0], art=weaponArt(s), head=art.getObjectByName("ProjectileContactHead");
    assert.equal(head,undefined,"artificial projectile shell");radius=s.radius;
    const offset=margin===null ? 0 : s.radius+FIGHTER_RADIUS+margin;
    b.pos.set(s.pos.x+offset,s.pos.y-1,15);
    const start=s.pos.z, limit=FIGHTER_RADIUS+s.radius;
    const expected=offset>limit ? null : Math.ceil((15-Math.sqrt(limit**2-offset**2)-s.front-start)*60/s.speed);
    let hit=null;
    for(let f=1;f<=45;f++){
      w.events=[];advanceWeapons(w);placeWeapon(art,s);art.updateMatrixWorld(true);
      const vertices=solidVertices(art);
      const r=Math.max(...vertices.map(p=>Math.hypot(p.x-s.pos.x,p.y-s.pos.y)));
      const tip=Math.max(...vertices.map(p=>p.z-s.pos.z)),tail=Math.max(...vertices.map(p=>s.pos.z-p.z));
      error=Math.max(error,Math.abs(r-radius),Math.abs(tip-s.front-radius),Math.abs(tail-s.back-radius));
      if(w.events.some(e=>e.type==="hit" && e.a===b)) {hit=f;break;}
    }
    assert.equal(hit,expected,`torso clearance ${margin}m`);
    if(expected===null) assert.ok(s.pos.z>b.pos.z && b.hp===b.def.hp_max,"miss did not clear target");
    outcomes.push(hit);
  }
  assert.ok(error<1e-5,"visible bolt radius error: "+error);
  return `弹头 r=${radius.toFixed(2)}m；网格误差 ${error.toExponential(1)}m；靶心 F${outcomes[0]}、内擦 0.15m F${outcomes[1]}、外擦 0.15m 未中`;
}

function sniperTrial(id,key,chant,side) {
  const w=projectileDuel(id,25),[a,b]=w.f;
  if(chant) {
    w.tick([{press:["sub_shot"]}]);for(let i=0;i<15;i++) w.tick();
    assert.ok(a.arts.chantUntil>a.time,"chant inactive");
  }
  const start=b.hp, headings=new Map(), marks=[];
  let release,commit,speed,turn,down,downOnHit=false;
  for(let f=1;f<=100;f++) {
    w.tick([f!==1 ? {} : key==="main_shot" ? {releaseShot:true} : {press:[key]}, {x:side}]);
    if(w.events.some(e=>e.type==="hit" && e.a===b)) downOnHit ||= b.down>0;
    if(a.move?.move_id===key && !release) {
      marks[f]=a.aimPoint.clone();
      commit=a.move.aim_commit_tick;
    }
    for(const s of w.weapons.filter(s=>s.type==="bolt" && s.a===a && s.m.move_id===key)){
      if(!release) {release=f;speed=s.speed;turn=s.turnRate;down=s.m.down_value;}
      assert.equal(s.turnRate,0,"homing at release");
      if(!headings.has(s)) headings.set(s,s.dir.clone());
      assert.ok(s.dir.distanceTo(headings.get(s))<1e-7,"round steered after release");
    }
  }
  assert.ok(release && commit>0 && commit<release,"missing pre-fire commit");
  if(side) {
    assert.ok(marks[commit].distanceTo(marks[commit-1])>0,"aim never tracked before commit");
    for(let f=commit;f<=release;f++) assert.ok(marks[f].equals(marks[commit]),"muzzle followed after commit F"+f);
    assert.equal(b.hp,start,"lateral walk hit");
  } else {
    assert.ok(b.hp<start,"stationary control missed");
    if(chant) assert.ok(downOnHit,"empowered needle did not knock down");
  }
  return {release,commit,speed,turn,down};
}

export function sniping() {
  const trials=[];
  for(const [id,key,chant] of [["melody","sub_shot",false],["ak_amiya","main_shot",true]]) {
    const r=sniperTrial(id,key,chant,0);
    for(const side of [-1,1]) assert.deepEqual(sniperTrial(id,key,chant,side),r);
    if(chant) assert.deepEqual([r.release,r.commit,r.speed,r.down],[6,3,145,100]);
    else assert.ok(r.release>=16 && r.release-r.commit>=7,"short sniper escape window");
    trials.push(`F${r.commit}→F${r.release}、${r.speed}m/s`);
  }
  return `锁点→出弹：双轨 ${trials[0]}；咏唱 ${trials[1]}；两枪零诱导、左右横走均零伤`;
}

export function needles() {
  const w=projectileDuel("ak_amiya",15), [a,b]=w.f, hits=[];
  let speed;
  for(let f=1; f<=100; f++) {
    w.tick([f===1 || f===41 ? {releaseShot:true} : {}]);
    const shot=w.weapons.find(s=>s.a===a && s.m.variant==="artsNeedle");
    if(shot) {speed=shot.speed;assert.equal(shot.turnRate,0);}
    if(w.events.some(e=>e.type==="hit" && e.a===b)) hits.push({f,dv:b.dv,down:!!b.down,stun:b.stun});
  }
  assert.equal(speed,52);
  assert.equal(hits.length,2);assert.ok(!hits[0].down && hits[0].stun>0 && hits[0].dv===50 && hits[1].down);
  return `常态 ${speed}m/s；第一针 F${hits[0].f} 积累 ${hits[0].dv}、硬直 ${hits[0].stun}F；第二针 F${hits[1].f} 倒地`;
}

export function wakeGuard() {
  const firstHits=[];
  for(const attackAt of [null,15]) {
    const w=projectileDuel("melody",12),[a,b]=w.f;
    assert.ok(w.hit(a,b,{...a.kit.main_shot,down_value:100},"shot"));
    for(let i=0;i<150 && (b.stop || b.down>1);i++) w.tick();
    assert.equal(b.down,1);
    for(let f=1;f<=73;f++) {
      w.tick([{},f===attackAt ? {releaseShot:true} : {}]);
      const protectedFrame=f<(attackAt ?? 73);
      assert.equal(yellowLock(b),protectedFrame,"yellow reticle F"+f);
      assert.equal(redReticle(a,b),!protectedFrame,"red reticle F"+f);
      assert.equal(b.wake,protectedFrame ? 73-f : 0);
      if(f===attackAt) assert.equal(b.move?.move_id,"main_shot");
      const hp=b.hp, hit=w.hit(a,b,a.kit.main_shot,"shot");
      assert.equal(hit,!protectedFrame,"damage eligibility F"+f);assert.equal(b.hp<hp,hit);
      if(hit) {firstHits.push(f);break;}
    }
  }
  assert.deepEqual(firstHits,[73,15]);
  return `自然起身前 ${firstHits[0]-1}F 黄锁免伤、F${firstHits[0]} 可中；主动主射 F${firstHits[1]} 当帧可中`;
}
