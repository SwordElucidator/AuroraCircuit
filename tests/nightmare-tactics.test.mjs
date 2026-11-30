import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ArenaTerrain } from "../web/arena-terrain.js";
import { Match, prepare } from "../web/combat.js";
import { Cpu } from "../web/ai.js";
import { visibleFrom } from "../web/weapons.js";

const data=prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
function match(ids,cover=[]) {
  const stage={radius:60,P1Spawn:[-8,0,0],EnemySpawn:[8,0,0],cover,crossings:[]};
  return new Match(data,ids,stage,new ArenaTerrain().setStage(stage,"test"));
}
function line(w,a,b) {
  return visibleFrom(w,a.pos.clone().setY(a.pos.y+1),b.pos.clone().setY(b.pos.y+1));
}
for (const [name,width,height] of [["roof",24,2.1],["side",8,18]]) {
  test("Nightmare leaves "+name+" cover before firing into the opponent's lane",()=>{
    const w=match(["melody","rin"],[[0,0,3,width,height]]), [a,b]=w.f, cpu=new Cpu(4,()=>.8);
    let opened=false, fired=false, high=0,side=0;
    const clearCasts=new Set();
    for (let t=0;t<360;t++) {
      const before=a.move, clear=line(w,a,b), input=cpu.sample(w,a);
      if (!clear) {
        assert.ok(!input.releaseShot);
        assert.ok(!input.press?.some(k=>k.endsWith("shot")||k.includes("melee")));
      }
      w.tick([input]);
      if (!opened) {high=Math.max(high,a.pos.y);side=Math.max(side,Math.abs(a.pos.z));}
      if (clear) opened=true;
      // A longer wind-up can finish below the roofline. Check the decision
      // at cast entry and the actual flight to the victim at contact.
      if (a.move && !before && clear) clearCasts.add(a.move);
      if (w.events.some(e=>e.type==="hit" && e.attacker===a && e.a===b && clearCasts.has(e.move))) {fired=true;break;}
    }
    assert.ok(opened && fired,"did not recover a firing lane");
    assert.ok(name==="roof" ? high>1.1 : side>4);
  });
}
test("the front seat transfers pressure immediately after the enemy front goes down",()=>{
  const w=match(["rin","dual_k","caster_a","melody"]),[front,enemyFront,,enemyBack]=w.f;
  w.frame=60;enemyFront.down=80;const cpu=new Cpu(4,()=>.8);
  const input=cpu.sample(w,front);w.tick([input]);assert.equal(front.opponent,enemyBack);
});
test("a back gun cuts a confirmed combo short for flanking fire, and leaves it intact without the threat",()=>{
  const simulate=danger=>{
    const w=match(["caster_a","dual_k","rin","melody"]),[gun,primary,,flank]=w.f;
    w.frame=80;gun.pos.set(0,0,0);primary.pos.set(2,0,0);flank.pos.set(0,0,-9);
    gun.begin("melee");gun.moveSpent=true;gun.frame=gun.move.cancel_window_start;primary.stun=18;gun.struckAt.set(primary.slot,w.frame);assert.ok(gun.confirmedMelee());
    if(danger) {
      flank.opponent=gun;flank.begin("main_shot");flank.castOpponent=gun;
    }
    const input=new Cpu(4,()=>.9).sample(w,gun);
    return [...(input.press||[]), ...Object.keys(input.held||{}).filter(k=>input.held[k])];
  };
  assert.ok(simulate(false).some(key=>["melee","special_melee","sub_shot"].includes(key)));
  assert.ok(simulate(true).includes("step"));
});
test("only Nightmare has the tactical controller",()=>{
  for(let level=0;level<4;level++)assert.equal(new Cpu(level).tactics,null);
});
test("Nightmare holds the airborne gun on a rising target, releases into descent, and can BD again after an inertia jump",()=>{
  const read=(vertical,frame,boost,gap=20)=>{
    const w=match(["melody","rin"]),[a,b]=w.f;
    w.frame=frame;a.mobility="inertiaJump";a.ground=false;a.pos.y=1.5;a.motionFrame=10;a.boost=boost;
    b.pos.x=a.pos.x+gap;b.pos.y=4;b.ground=false;b.vel.y=vertical;
    const input=new Cpu(4,()=>.8).sample(w,a);
    w.tick([input]);return {input,events:w.events.map(e=>e.type)};
  };
  assert.ok(!read(6,4,90,18).input.releaseShot);
  assert.ok(read(-6,4,90,18).input.releaseShot);
  assert.ok(read(-6,4,90,20).input.releaseShot);
  assert.ok(!read(-6,4,90,32).input.releaseShot);
  assert.ok(read(6,80,90).events.includes("dash"));
  assert.ok(!read(6,80,32).events.includes("dash"));
});

test("a back gun can dodge repeated flank shots without turning its lock away from its duel",()=>{
  const w=match(["caster_a","dual_k","rin","melody"]),[a,b,,other]=w.f;
  a.pos.set(0,0,0); b.pos.set(0,0,19); other.pos.set(-17,0,0);other.opponent=a;
  const cpu=new Cpu(4,()=>.8);
  let dodges=0;
  for(let t=20;t<530;t+=10){
    w.frame=t;
    if(t%100===20) {other.begin("main_shot");other.frame=0;}
    else other.move=null;
    const input=cpu.sample(w,a);
    if(other.move && input.press?.includes("step")) dodges++;
    assert.ok(!input.press?.includes("lock"));
  }
  assert.ok(dodges>=4);
});

test("after transferring off a knockdown the front holds the new target through wakeup and short-lived reversals",()=>{
  const w=match(["rin","dual_k","caster_a","melody"]),[a,front,,back]=w.f, cpu=new Cpu(4,()=>.8);
  front.down=45; w.frame=60;
  w.tick([cpu.sample(w,a)]);
  assert.equal(a.opponent,back);
  front.down=0;
  for(let f=62;f<911;f++){
    w.frame=f;
    back.down=f%20<10 ? 8 : 0;
    assert.ok(!cpu.sample(w,a).press?.includes("lock"));
  }
  back.down=0;
  assert.ok([912,922,932,942,952].some(f=>{w.frame=f;return cpu.sample(w,a).press?.includes("lock");}));
});
