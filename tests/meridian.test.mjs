import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Match,prepare} from "../web/combat.js";
import {dispatch} from "../web/weapons.js";
import {INTERVAL_RECOVERY,SYNC_TICKS} from "../web/meridian.js";
import {contactMove} from "../web/move-style.js";
const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const arena={P1Spawn:[0,0,0],EnemySpawn:[12,0,0],radius:85};
const step=(w,n)=>{for(let i=0;i<n;i++)w.tick();};

test("Meridian's idle interval catches one whole swing without granting a combo and recharges on the action clock",()=>{
  const w=new Match(data,["meridian","rin"],arena),[b,a]=w.f;
  assert.equal(b.def.cost,3000);
  a.pos.set(2,0,0);a.face.set(-1,0,0);
  assert.ok(a.begin("melee"));step(w,44);
  assert.equal(b.hp,b.def.hp_max);
  assert.equal(a.struckAt.size,0);
  assert.ok(b.intervalCooldown>0);
  assert.ok(w.hit(a,b,a.kit.main_shot,"shot"));
  step(w,INTERVAL_RECOVERY+25);
  assert.equal(b.intervalCooldown,0);
  assert.equal(w.hit(a,b,a.kit.main_shot,"shot"),false);
  b.intervalCooldown=0;
  assert.ok(w.hit(a,b,a.kit.main_shot,"field"));
  b.stun=b.stop=0;b.begin("sub_shot");
  assert.ok(w.hit(a,b,a.kit.main_shot,"shot"));
});
test("The blue field draws enemies to its fixed centre, respects cover, and leaves its owner's team in place",()=>{
  const w=new Match(data,["meridian","rin","rin","rin"],arena),[a,b,ally,c]=w.f;
  b.pos.set(12,0,0);c.pos.set(12,0,5);ally.pos.set(12,0,-4);
  const cast=a.kit.sub_shot;dispatch(w,a,b,cast);
  const s=w.weapons.find(s=>s.type==="gravityWell"), initial=c.pos.distanceTo(s.pos);
  step(w,40);
  assert.ok(c.pos.distanceTo(s.pos)<initial-1);assert.equal(ally.pos.z,-4);
  assert.equal(ally.hp,ally.def.hp_max);
  c.pos.set(12,0,4);w.terrain.clip=(_p,_d,length)=>Math.min(.03,length);
  step(w,8);assert.equal(c.pos.z,4);
});
test("The red front hits wide, repels away from the caster and stops at the first wall",()=>{
  for(const wall of [false,true]){
    const w=new Match(data,["meridian","rin"],arena),[a,b]=w.f;
    a.face.set(1,0,0); b.pos.set(13,0,2.2); a.lock=false;
    if(wall)w.terrain.clip=(_p,_d,length)=>Math.min(4,length);
    dispatch(w,a,b,a.kit.special_shot);step(w,13);
    assert.equal(b.hp<b.def.hp_max,!wall);
    if(!wall){assert.ok(b.down);assert.ok(b.vel.x>18);}
  }
});
test("Six-second sync boosts confirmed fists only, freezes its magazine and expires",()=>{
  const w=new Match(data,["meridian","rin"],arena),[a,b]=w.f;
  assert.equal(contactMove(a.kit.special_melee),false);
  a.begin("special_melee");while(!a.syncTicks)w.tick();
  assert.equal(a.syncTicks,SYNC_TICKS);assert.equal(a.hitCount,0);
  assert.equal(a.ammo.special_melee.n,0);
  const hp=b.hp,m=a.kit.melee;
  assert.ok(w.hit(a,b,m,"contact"));
  assert.equal(hp-b.hp,Math.ceil(m.damage*1.45));assert.ok(w.events.some(e=>e.syncHit));
  const shot=a.kit.main_shot, before=b.hp, rate=b.rate;
  assert.ok(w.hit(a,b,shot,"shot"));assert.equal(before-b.hp,Math.ceil(shot.damage*rate/100));
  while(a.syncTicks>1)w.tick();
  assert.equal(a.ammo.special_melee.reload,0);w.tick();assert.equal(a.syncTicks,0);
  w.tick();assert.equal(a.ammo.special_melee.reload,1);
});
test("The combined wave has a regular charge version and a broader awakening release, both blocked by cover",()=>{
  for(const ultimate of [false,true])for(const wall of [false,true]){
    const w=new Match(data,["meridian","rin"],arena),[a,b]=w.f;
    const m=ultimate?a.def.ultimate:a.kit.charge_shot;
    assert.equal(m.beam_tracks_target,false);assert.equal(m.beam_radius_m,ultimate?3:1.15);
    if(wall)w.terrain.clip=(_p,_d,length)=>Math.min(4,length);
    a.startMove(m,a.axis,b);step(w,m.startup_ticks+m.active_ticks+4);
    assert.equal(b.hp<b.def.hp_max,!wall);
  }
});
