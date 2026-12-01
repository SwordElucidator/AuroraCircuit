import test from "node:test";
import assert from "node:assert/strict";
import {Vector3} from "three";
import {projectileCasts,projectileDuel} from "../scripts/measure-projectiles.mjs";
import {poseFighter} from "../web/choreography.js";
import {placeGear} from "../web/held-gear.js";
import {dispatch} from "../web/weapons.js";
import {FIGHTER_RADIUS} from "../web/arena-collision.js";
import {buildImpact,triggerImpact} from "../web/hit-impact.js";
import {fighterTint} from "../web/fighter-material.js";
import {castTrace,reactions,model,defendingLens,skeleton,difference} from "../scripts/measure-combat-readability.mjs";

const casts=projectileCasts(), v=()=>new Vector3();
const profiles=[
  ["chloe","special_melee"],["chloe","special_melee.branch"],
  ["melody","special_shot"],["polearm_z","special_shot.branch"],["polearm_z","special_shot"],
  ["caster_a","special_shot"],["eleanor","main_shot"],["knight_x","special_shot"],
  ["mecha_s","special_melee"],["mecha_s","special_shot"],["mecha_s","special_shot","armor"],
  ["meridian","charge_shot"],["caster_a","sub_shot.branch"],["ak_amiya","special_melee"],["ak_amiya","main_shot","chant"],["ak_amiya","sub_shot"],
];

// Assertions use screen pixels at 1080p and physical rig measurements in metres.
test("Chloe shows which cutting plane will hit at 25 m, before either armored swing",async()=>{
  const [vertical,horizontal]=await Promise.all(profiles.slice(0,2).map(p=>castTrace(...p)));
  assert.deepEqual([vertical.release,vertical.hit,horizontal.release,horizontal.hit],[22,38,24,36]);
  assert.ok(vertical.first<=2 && horizontal.first<=3);
  for(const f of [4,10,16]) {
    const v=vertical.samples[f], h=horizontal.samples[f];
    assert.ok(v.shape[1]>95 && v.shape[1]>4*v.shape[0]);
    assert.ok(h.shape[0]>95 && h.shape[0]>2.25*h.shape[1]);
    for(let i=0;i<2;i++) {
      assert.ok(v.hands[i][1]>v.headY+.10,"hand must be overhead at F"+f);
      assert.ok(h.hands[i][1]<h.shoulderY-.09,"hand must be below the shoulder at F"+f);
      assert.ok(v.hands[i][1]-h.hands[i][1]>.36,"hand-height separation at F"+f);
    }
  }
});
test("the charged outline follows the held steel for both sides and disappears on release or interruption",async()=>{
  const cur=await model("chloe"),w=projectileDuel("chloe",25),[a,b]=w.f;
  for(const side of [-1,1]) {
    a.startMove(a.kit.special_melee.branch,new Vector3(side,0,0),b);
    a.frame=10;poseFighter(cur,a);placeGear(cur,a);
    const gear=cur.gear[0], sign=Math.sign(v().set(0,1,0).applyQuaternion(gear.group.quaternion).x);
    assert.equal(gear.windupBlade.parent,gear.group);assert.ok(gear.windupBlade.visible);
    // Both directional inputs select the same base sweep plane.
    assert.equal(sign,-1);
    a.partsAway=2;poseFighter(cur,a);placeGear(cur,a);assert.ok(gear.windupBlade.visible);a.partsAway=0;
    for(const condition of ["stun","cloak","dead","down","partsAway"]) {
      a[condition]=1;placeGear(cur,a);assert.equal(gear.windupBlade.visible,false,condition);a[condition]=0;
    }
    a.frame=a.move.startup_ticks;placeGear(cur,a);assert.equal(gear.windupBlade.visible,false);
    a.frame=10;placeGear(cur,a);a.move=null;placeGear(cur,a);assert.equal(gear.windupBlade.visible,false);
  }
});
test("beams, sniper sights, heavy spells and Chant read in the first six frames from the opponent's chase camera",async()=>{
  for(const p of profiles.slice(2)) {
    const r=await castTrace(...p), name=p.join("/");
    assert.ok(r.first>=1 && r.first<=6,name);
    if(r.startup) assert.ok(r.hit>=r.release && r.first<r.release,name);
    if(r.samples[4]?.sight) {
      assert.ok(r.samples[1].bead[0]>16 && r.samples[1].bead[0]>r.samples[4].bead[0],name);
    } else if(r.startup) {
      assert.ok(Math.max(...r.samples[1].charge)>23,name);
      assert.ok(r.samples[4].pose.px>4,name+" needs a body tell too");
    } else {
      assert.ok(r.samples[1].shape[0]>65 && r.hit===undefined,name);
    }
  }
});
test("all sixteen base melee openings move the hand or head silhouette before F7",async()=>{
  for(const id of new Set(casts.map(c=>c.id))) {
    const w=projectileDuel(id,25),[a,b]=w.f,cur=await model(id),camera=defendingLens(b,a);
    poseFighter(cur,a);const base=skeleton(cur,camera);
    a.startMove(a.kit.melee,a.axis,b);
    let signal=0;
    for(let f=1;f<=6;f++) {
      w.tick();cur.root.position.copy(a.pos);poseFighter(cur,a);
      signal=Math.max(signal,difference(base,skeleton(cur,camera)).px);
    }
    assert.ok(signal>=8,id+" opening displacement "+signal);
  }
});
test("confirmed shot, contact, binding and knockdown have distinct directional rig responses at 25 m",async()=>{
  const {miss,light,heavy,contact,stun,down,fall}=await reactions();
  assert.equal(miss.px,0);assert.equal(miss.kind,null);
  assert.equal(light.kind,"light");assert.equal(heavy.kind,"heavy");assert.equal(contact.kind,"heavy");
  assert.ok(light.tilt>35 && light.head>45 && light.px>15 && light.arms>miss.arms+40);
  for(const r of [heavy,contact]) {
    assert.ok(r.tilt>light.tilt+16 && r.twist>light.twist+5 && r.head>light.head+18);
    assert.ok(r.arms>light.arms+10 && r.span>light.span+.06 && r.px>light.px+12);
  }
  assert.ok(stun.stun>0 && stun.arms>120 && stun.head>35);
  assert.ok(down.tilt>heavy.tilt+7 && down.px>heavy.px+7);
  assert.ok(fall.kind==="knockdown" && fall.tilt>65 && fall.px>down.px+15 && fall.arms<100);
});
test("a shot passing 15 cm clear gives a walking target the same pose and timeline on every frame",async()=>{
  const w=projectileDuel("melody",25),control=projectileDuel("melody",25),[a,b]=w.f;
  a.lock=false;dispatch(w,a,b,a.kit.main_shot);
  const shot=w.weapons[0];shot.locked=false;shot.dir.set(0,0,1);
  shot.pos.x=b.pos.x+shot.radius+FIGHTER_RADIUS+.15;
  const cur=await model("melody"),ref=await model("melody"),camera=defendingLens(a,b);
  let passed=false;
  for(let f=0;f<72;f++) {
    const input=[{},{z:1}]; w.tick(input);control.tick(input);
    passed ||= shot.pos.z>b.pos.z;
    assert.ok(!w.events.some(e=>e.type==="hit" && e.a===b));
    assert.equal(b.stun,0);assert.equal(b.stop,0);assert.equal(b.flash,0);
    const normal=control.f[1];
    assert.ok(b.pos.distanceTo(normal.pos)<1e-8);
    cur.root.position.copy(b.pos);ref.root.position.copy(normal.pos);
    poseFighter(cur,b);poseFighter(ref,normal);
    assert.ok(difference(skeleton(cur,camera),skeleton(ref,camera)).px<1e-5);
  }
  assert.ok(passed && Math.abs(b.pos.z-25)>1);
});
test("the recoil follows incoming force and heavier hits throw a larger spark than light shots",async()=>{
  const cur=await model("melody");
  for(const [damage,kind,sparks] of [[55,"light",7],[115,"heavy",9]]) {
    const banks=[],yaws=[],fore=[];
    for(const [x,z] of [[-.7,.7],[.7,.7],[0,-1],[0,1]]) {
      const w=projectileDuel("melody",25),[a,b]=w.f;
      w.hit(a,b,{...a.kit.main_shot,damage,down_value:0},"shot",new Vector3(x,0,z).normalize());
      cur.root.position.copy(b.pos);poseFighter(cur,b);
      if(x) {banks.push(cur.body.rotation.z);yaws.push(cur.body.rotation.y);}
      else fore.push(cur.body.rotation.x);
      const event=w.events.find(e=>e.type==="hit"),fx=buildImpact();
      triggerImpact(fx,event,w.frame);
      assert.equal(fx.kind,kind);assert.equal(fx.sparks.count,sparks);
      assert.ok(kind==="light" ? fx.size>.9 && fx.size<1.1 : fx.size>1.3);
      fighterTint(cur.palette,b,fx,1);
      const tint=cur.palette.stateTint.value;
      assert.ok(Math.min(tint.x,tint.y,tint.z)>=.85 && Math.max(tint.x,tint.y,tint.z)-Math.min(tint.x,tint.y,tint.z)<.07 && tint.w>=.9);
      fighterTint(cur.palette,b,fx,0);assert.equal(tint.w,0);
    }
    assert.ok(banks[0]*banks[1]<0 && yaws[0]*yaws[1]<0 && fore[0]*fore[1]<0);
  }
});
