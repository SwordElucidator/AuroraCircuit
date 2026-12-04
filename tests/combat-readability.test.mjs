import test from "node:test";
import assert from "node:assert/strict";
import {Vector3} from "three";
import {projectileCasts,projectileDuel} from "../scripts/measure-projectiles.mjs";
import {poseFighter} from "../web/choreography.js";
import {FighterMotion} from "../web/fighter-motion.js";
import {fireCutAge} from "../web/rin.js";
import {moonArray,poseMoonArray} from "../web/moon-blades.js";
import {placeGear} from "../web/held-gear.js";
import {dispatch} from "../web/weapons.js";
import {FIGHTER_RADIUS} from "../web/arena-collision.js";
import {buildImpact,triggerImpact} from "../web/hit-impact.js";
import {buildEventBurst} from "../web/event-burst.js";
import {fighterTint} from "../web/fighter-material.js";
import {castTrace,reactions,model,defendingLens,skeleton,difference} from "../scripts/measure-combat-readability.mjs";

const casts=projectileCasts(), v=()=>new Vector3();

test("Yura's corridor has a different silhouette from the ordinary ward before their shared release",async()=>{
  const w=projectileDuel("yura",25),[a,b]=w.f,cur=await model("yura");
  a.face.set(0,0,1);b.face.set(0,0,-1);
  const cam=defendingLens(b,a);
  cur.moons=moonArray(cur.root);
  const poses=[a.kit.sub_shot,a.def.ultimate].map(m=>{
    a.startMove(m,a.axis,b);a.frame=4;poseFighter(cur,a);poseMoonArray(cur,a);
    const skeletonAtF4=skeleton(cur,cam),upper=cur.moons.blades[0];
    assert.equal(cur.moons.veil.visible,false);
    const bladeAtF4=upper.position.clone();
    a.frame=m.startup_ticks;poseMoonArray(cur,a);
    assert.equal(cur.moons.veil.visible,true);
    return {skeletonAtF4,bladeAtF4,active:upper.position.clone()};
  });
  const [ward,corridor]=poses;
  assert.equal(a.kit.sub_shot.startup_ticks,a.def.ultimate.startup_ticks);
  assert.ok(difference(ward.skeletonAtF4,corridor.skeletonAtF4).px>5);
  assert.ok(corridor.bladeAtF4.x>ward.bladeAtF4.x+.7);
  assert.ok(corridor.bladeAtF4.y>ward.bladeAtF4.y+.4);
  assert.ok(corridor.active.distanceTo(ward.active)<1e-6);
});

test("a BD-to-Step turn carries the torso through the cut while the fighter stays level",async()=>{
  const cur=await model("noel");
  for (const side of [-1,0,1]) {
    const w=projectileDuel("noel",25),[a]=w.f;
    a.pos.y=1.5;a.ground=false;
    for(let f=0;f<18;f++) w.tick([{z:1,held:{boost:true}}]);
    w.tick([{x:side,z:side?0:1,press:["step"]}]);
    assert.equal(a.mobility,"step");assert.equal(a.pos.y,1.5);
    const torsoDelta=()=>{
      poseFighter(cur,a);const withCarry=cur.rig.chest.quaternion.clone();
      poseFighter(cur,{...a,stepCarryX:0,stepCarryZ:0});
      return withCarry.angleTo(cur.rig.chest.quaternion);
    };
    if (side) {
      assert.equal(Math.sign(a.stepCarryX),-side);assert.ok(a.stepCarryZ>.8);
      assert.ok(torsoDelta()>.10);
    } else assert.ok(torsoDelta()<1e-5);
    for(let f=0;f<6;f++) w.tick();
    assert.ok(torsoDelta()<1e-5);assert.equal(a.pos.y,1.5);
  }
});

test("the receiving skeleton distinguishes a light cut from a heavy strike at equal damage",async()=>{
  const cur=await model("noel");
  const reacts=["melee","special_melee"].map(key=>{
    const w=projectileDuel("rin",25,{},"noel"),[a,b]=w.f,cam=defendingLens(a,b);
    cur.root.position.copy(b.pos);poseFighter(cur,b);const rest=skeleton(cur,cam);
    w.hit(a,b,{...a.kit[key],move_id:key,damage:65,down_value:0},"contact",new Vector3(.45,0,.89));
    poseFighter(cur,b);
    return {type:b.hitStroke,px:difference(rest,skeleton(cur,cam)).px};
  });
  assert.deepEqual(reacts.map(r=>r.type),["light","heavy"]);
  assert.ok(reacts[1].px>reacts[0].px+2);
});

test("Rin raises exposed steel before Thunderfire while the ordinary thunder draw stays at the hip",async()=>{
  const cur=await model("rin"), poses=[];
  for(const key of ["sub_shot","awaken"]) {
    const w=projectileDuel("rin",25,{},"noel"),[a,b]=w.f,cam=defendingLens(b,a);
    a.awaken();
    let release;
    for(let f=1;f<=18;f++) {
      w.tick([f===1 ? {press:[key]} : {}]);
      if(w.events.some(e=>e.type==="moveRelease" && e.a===a)) release=f;
      const cue=w.events.find(e=>e.type==="ultimate");
      if(cue) assert.deepEqual(buildEventBurst(cue).mesh.children.map(m=>m.name),["ring","rays"]);
      if(f!==4 && f!==8) continue;
      poseFighter(cur,a);placeGear(cur,a);
      const gear=cur.gear[0],drawn=f===8 || key==="awaken";
      assert.equal(gear.group.visible,drawn);
      assert.equal(gear.sheathed.visible,!drawn);
      if(drawn) {
        const tip=gear.blade.localToWorld(new Vector3(.08,.98,0)),head=cur.rig.head.getWorldPosition(v());
        if(key==="awaken") assert.ok(tip.y-head.y>.40);
        else assert.ok(tip.y-head.y<-.2);
      }
      if(f===4) poses.push(skeleton(cur,cam));
    }
    assert.equal(release,key==="awaken" ? 18 : 16);
  }
  assert.ok(difference(...poses).px>10);
});

test("Rin plants on a confirmed fire cut, holds the contact pose, and carries the blade through after hitstop",async()=>{
  const cur=await model("rin"),control=await model("rin");
  for(const range of [7,58]) {
    const w=projectileDuel("rin",range,{},"noel"),[a]=w.f;
    a.awaken();
    const motion=new FighterMotion(a);
    let firstPose,held=0,through=false,samples=0;
    for(let f=1;f<=83;f++) {
      const cancel=range===7 && f===66;
      motion.capture(a);
      w.tick([f===1 ? {press:["awaken"]} : cancel ? {z:1,press:["boost"]} : {}]);
      motion.sample(a,1);
      if(cancel) {
        assert.equal(a.mobility,"bd");
        assert.equal(fireCutAge(motion.transition.from),6);
      }
      if(a.move?.variant!=="flameRush") continue;
      samples++;
      cur.root.position.copy(a.pos);control.root.position.copy(a.pos);
      poseFighter(cur,a);placeGear(cur,a);
      const miss={...a,struckAt:new Map()};
      poseFighter(control,miss);placeGear(control,miss);
      const chest=cur.rig.chest.quaternion,angle=chest.angleTo(control.rig.chest.quaternion);
      const wrist=cur.rig.limbs[1].tip.getWorldPosition(v());
      const edge=cur.gear[0].group.quaternion;
      if(!a.struckAt.size) {assert.ok(angle<1e-5);continue;}
      if(a.stop) {
        firstPose??={chest:chest.clone(),wrist:wrist.clone(),edge:edge.clone()};
        assert.ok(angle>.2 && firstPose.chest.angleTo(chest)<1e-6);
        assert.ok(firstPose.wrist.distanceTo(wrist)<1e-6 && firstPose.edge.angleTo(edge)<1e-6);
        held++;
      } else if(a.frame-a.struckAt.values().next().value===6) {
        assert.ok(wrist.distanceTo(control.rig.limbs[1].tip.getWorldPosition(v()))>.2);
        const tip=rig=>rig.gear[0].blade.localToWorld(new Vector3(.08,.98,0));
        assert.ok(tip(cur).distanceTo(tip(control))>.5);
        const direction=new Vector3(0,1,0).applyQuaternion(edge);
        assert.ok(direction.x>.75 && direction.y<-.15);
        through=true;
      }
    }
    assert.ok(samples>20);
    assert.equal(through,range===7);
    assert.equal(held,range===7 ? 15 : 0);
  }
});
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
test("all base melee openings move the hand or head silhouette before F7",async()=>{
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
