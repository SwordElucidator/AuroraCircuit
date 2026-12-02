import test from "node:test";
import assert from "node:assert/strict";
import {Box3,Group,Vector3,Vector4} from "three";
import {ArenaTerrain} from "../web/arena-terrain.js";
import {buildSkillFx,placeSkillFx} from "../web/skill-fx.js";
import {advanceWeapons,dispatch,sniperLanes} from "../web/weapons.js";
import {weaponArt,placeWeapon} from "../web/weapon-art.js";
import {bodyEntry,wardEntry,projectileClearance} from "../web/projectile-contact.js";
import {projectileCasts,projectileDuel} from "../scripts/measure-projectiles.mjs";

import {solidVertices,measureProfiles} from "../scripts/measure-projectile-shapes.mjs";
import {profiles} from "../web/projectile-profiles.js";
import {projectileShape} from "../web/bolt-shape.js";
import {BIND_RADIUS,beamTouchesBody} from "../web/beam-flight.js";
import {loadRig} from "../scripts/character-rsi-rig.mjs";
import {chloeArmament,chloeParts} from "../web/chloe-art.js";
const EPS=1e-5, forward=new Vector3(0,0,1);
function roundAtTorso() {
  const w=projectileDuel("melody",15,new ArenaTerrain()),[a,b]=w.f;
  a.lock=false; a.face.copy(forward);
  dispatch(w,a,b,a.kit.main_shot);
  const s=w.weapons[0], obj=weaponArt(s);
  // Move the stationary target to the height of the straight, unlocked shot.
  b.pos.set(s.pos.x,s.pos.y-1,15);
  assert.equal(obj.getObjectByName("ProjectileContactHead"),undefined);
  return {w,s,b,obj};
}
function draw({s,obj}){
  placeWeapon(obj,s);
  let front=-Infinity,back=-Infinity,r=0;
  for(const p of solidVertices(obj)){
    p.sub(s.pos);const z=p.dot(s.dir);
    front=Math.max(front,z);back=Math.max(back,-z);
    r=Math.max(r,p.addScaledVector(s.dir,-z).length());
  }
  assert.ok(Math.abs(front-s.front-s.radius)<EPS && Math.abs(back-s.back-s.radius)<EPS && Math.abs(r-s.radius)<EPS);
}
test("every baked collision profile matches the authored solid mesh at native scale",()=>{
  assert.deepEqual(measureProfiles(),profiles);
});
test("Sylvie's normal Buster draws its 24 cm capsule up to the true grazing boundary",()=>{
  const w=projectileDuel("sylvie",25),[a,b]=w.f;
  a.lock=false;a.face.copy(forward);
  dispatch(w,a,b,a.kit.main_shot);
  const s=w.weapons[0],obj=weaponArt(s);
  placeWeapon(obj,s);
  assert.ok(Math.abs(2*s.radius-.24)<EPS);
  for(const vertex of solidVertices(obj)){
    const relative=vertex.sub(s.pos),along=relative.dot(s.dir);
    const cap=Math.max(-s.back,Math.min(s.front,along));
    assert.ok(Math.abs(relative.addScaledVector(s.dir,-cap).length()-s.radius)<EPS);
  }
  for(const [offset,hit] of [[.439,true],[.441,false],[-.439,true],[-.441,false]]){
    const origin=new Vector3(offset,1,0);
    b.pos.set(0,0,25);
    assert.equal(bodyEntry(origin,forward,b,s)<=25,hit);
  }
  const paired=projectileShape({...a.kit.main_shot,pairedBuster:true},s.modelScale);
  assert.ok(Math.abs(2*paired.radius-.1102)<EPS);
});
test("thin channels, flat caps and tapered shafts meet the fighter capsule at their drawn width",()=>{
  const actor={pos:new Vector3()}, s={pos:new Vector3(0,1,0),radius:.6,a:{def:{}}};
  for(const [character,radius,side] of [["melody",.6,.6],["chloe",BIND_RADIUS,BIND_RADIUS],
    ["mecha_s",.6,.6*.66],["meridian",.6,.6]]){
    s.a.def.character_id=character;s.radius=radius;
    for(const sign of [-1,1])for(const gap of [-.002,.002]){
      actor.pos.set(sign*(side+.32+gap),0,12);
      assert.equal(beamTouchesBody(s,forward,25,actor),gap<0);
    }
    actor.pos.set(0,0,25.319);assert.ok(beamTouchesBody(s,forward,25,actor));
    actor.pos.z=25.321;assert.equal(beamTouchesBody(s,forward,25,actor),false);
  }
  s.a.def.character_id="mecha_s";actor.pos.set(.65,0,.1);
  assert.equal(beamTouchesBody(s,forward,25,actor),false);
  actor.pos.z=8;assert.equal(beamTouchesBody(s,forward,25,actor),true);
  assert.equal(beamTouchesBody(s,forward,0,actor),false);
});
test("both detached arms and joined legs use the native rigid GLB extents in flight",async()=>{
  const cur=await loadRig("chloe");cur.parts=chloeParts(cur.model);
  const w=projectileDuel("chloe",15),[a,b]=w.f;
  for(let pair=0;pair<2;pair++){
    dispatch(w,a,b,a.kit.main_shot);
    for(const s of w.weapons){
      const obj=chloeArmament(s,cur);
      assert.equal(obj.getObjectByName("ProjectileContactHead"),undefined);
      const parts=[];obj.traverse(p=>{if(p.userData.borrowedGeometry)parts.push(p)});
      obj.userData.solidParts=parts;
      const vs=solidVertices(obj);
      assert.ok(Math.abs(vs.reduce((v,p)=>Math.max(p.z,v),0)-s.front-s.radius)<EPS);
      assert.ok(Math.abs(vs.reduce((v,p)=>Math.max(-p.z,v),0)-s.back-s.radius)<EPS);
      assert.ok(Math.abs(vs.reduce((v,p)=>Math.max(Math.hypot(p.x,p.y),v),0)-s.radius)<EPS);
    }
    a.partsAway=0;w.weapons.length=0;
  }
});
test("the native needle reaches the torso on the exact damage tick; both sides distinguish 15 cm inside from outside",()=>{
  for(const margin of [null,-.15,.15]) for(const side of [-1,1]){
    const sample=roundAtTorso(),{w,s,b}=sample;
    const start=s.pos.clone(),max=b.hp,reach=s.radius+.32;
    const offset=margin===null?0:side*(reach+margin);b.pos.x+=offset;
    const contactZ=Math.abs(offset)>reach ? Infinity : b.pos.z-Math.sqrt(reach**2-offset**2)-s.front;
    const expected=Math.ceil((contactZ-start.z)*60/s.speed);
    for(let f=1;f<=40;f++){
      w.events=[];advanceWeapons(w);draw(sample);
      const hit=w.events.find(e=>e.type==="hit");
      assert.equal(!!hit,f===expected,"offset "+offset+" at F"+f);
      if(hit) {
        assert.ok(Math.abs(s.pos.z-contactZ)<EPS);
        assert.ok(Math.abs(s.pos.clone().addScaledVector(s.dir,s.front).distanceTo(hit.contactPoint)-s.radius)<EPS);
        assert.ok(w.events.find(e=>e.type==="projectileImpact").pos.equals(hit.contactPoint));
        break;
      }
      assert.equal(b.hp,max);
    }
  }
});
test("the native tip and its side stop on the wall or pass a 15 cm clear gap",()=>{
  for(const margin of [-1,-.15,.15]){
    const sample=roundAtTorso(),{w,s,b}=sample;
    const edge=s.pos.x+s.radius+margin;
    const wall=new Box3(new Vector3(edge,0,7),new Vector3(edge+2,3,8));
    w.terrain.solids.push(wall);
    const offset=Math.max(0,s.radius+margin);
    const expectedZ=7-s.front-Math.sqrt(s.radius**2-offset**2);
    const blockFrame=margin<0 ? Math.ceil((expectedZ-s.pos.z)*60/s.speed) : Infinity;
    let hit=false,blocked=false;
    for(let f=1;f<=40;f++){
      w.events=[];advanceWeapons(w);draw(sample);
      const event=w.events.find(e=>e.type==="wall");
      assert.equal(!!event,f===blockFrame);
      if(event) {
        assert.ok(Math.abs(s.pos.clone().addScaledVector(s.dir,s.front).distanceTo(event.pos)-s.radius)<EPS && wall.containsPoint(event.pos));
        assert.ok(Math.abs(s.pos.z-expectedZ)<EPS);
        blocked=true;break;
      }
      if(w.events.some(e=>e.type==="hit")) {hit=true;break;}
    }
    assert.deepEqual([blocked,hit],[margin<0,margin>0]);assert.equal(b.hp<b.def.hp_max,hit);
  }
  const world=new ArenaTerrain(),p=new Vector3(0,1,0);
  world.solids.push(new Box3(new Vector3(.24,1.24,7),new Vector3(1,2,8)));
  assert.equal(projectileClearance(world,p,forward,12,.29),12);
  world.solids[0].min.x=.10;
  assert.ok(projectileClearance(world,p,forward,12,.29)<7);
});
test("tilted capsules include their rear on release and stop nose-first at a finite shield",()=>{
  const dir=new Vector3(0,.6,.8),origin=new Vector3(0,2,1),s={front:.8,back:.6,radius:.11};
  const target={pos:origin.clone().addScaledVector(dir,-.64).add(new Vector3(0,-.5,0))};
  assert.equal(bodyEntry(origin,dir,target,s),0);
  const c=origin.clone().addScaledVector(dir,4),n=dir.clone().negate(),touch=new Vector3();
  assert.ok(Math.abs(wardEntry(origin,dir,s,c,n,1,4,touch)-(4-.91))<EPS && touch.distanceTo(c)<EPS);
  origin.x+=1.2;assert.equal(wardEntry(origin,dir,s,c,n,1,5,touch),Infinity);
});
test("moon blade wing strikes in its own plane, leaving clear space overhead",()=>{
  const m={arc_visual:true},s={...projectileShape(m,1),m},p=new Vector3(0,2,0);
  const victim={pos:new Vector3(1.4,1.4,5)};
  assert.ok(bodyEntry(p,forward,victim,s,10)<6);
  victim.pos.y=2.6; assert.equal(bodyEntry(p,forward,victim,s,10),Infinity);
  const t=new ArenaTerrain(),box=new Box3(new Vector3(1.4,1.99,5),new Vector3(2.3,2.09,6));
  t.solids.push(box);assert.ok(projectileClearance(t,p,forward,10,s)<6);
  box.min.y+=.65;box.max.y+=.65;assert.equal(projectileClearance(t,p,forward,10,s),10);
});
test("a muzzle cannot spawn its needle tip beyond the wall beside the gun",()=>{
  const terrain=new ArenaTerrain(),w=projectileDuel("melody",15,terrain),[a,b]=w.f;
  terrain.solids.push(new Box3(new Vector3(-2,0,.43),new Vector3(2,3,.5)));
  a.lock=false; a.face.copy(forward);
  dispatch(w,a,b,a.kit.main_shot);
  const s=w.weapons[0];
  assert.ok(s.pos.z+s.front+s.radius<=.43+EPS);
  advanceWeapons(w);
  assert.ok(w.events.some(e=>e.type==="wall") && !w.weapons.includes(s));
  assert.equal(b.hp,b.def.hp_max);
});
test("a visible shoulder can be grazed when the wall hides the torso centre",()=>{
  const sample=roundAtTorso(),{w,s,b}=sample;
  b.pos.x+=s.radius+.32-.15;
  const edge=b.pos.x-.02;
  const wall=new Box3(new Vector3(edge,0,7),new Vector3(edge+2,3,16));
  w.terrain.solids.push(wall);assert.ok(wall.containsPoint(b.pos.clone().setY(s.pos.y)));
  for(let f=0;f<40;f++){
    w.events=[];advanceWeapons(w);draw(sample);
    const hit=w.events.find(e=>e.type==="hit");
    if(hit) {assert.ok(hit.contactPoint.x<edge && wall.distanceToPoint(s.pos)>s.radius);return;}
  }
  assert.fail("the exposed capsule surface was missed");
});
const snipers=projectileCasts().filter(c=>c.move.sniperSight || c.form==="chant");
test("all sniper ports show a world-space sight, commit before release and fire straight along the telegraph",()=>{
  assert.ok(snipers.length>=8);
  for(const c of snipers){
    const w=projectileDuel(c.id,25),[a,b]=w.f;
    if(c.form==="chant") a.arts.chantUntil=a.time+240;
    a.startMove(c.move,a.axis,b);
    const m=a.move, limbs=Array.from({length:6},()=>({tip:new Group()}));
    const cur={root:new Group(),skillFx:buildSkillFx(c.id),gear:[],muzzles:[],
      palette:{skillRim:{value:new Vector4()}},rig:{id:c.id,limbs}};
    cur.root.add(cur.skillFx.root);
    cur.root.position.set(1,0,-3);cur.root.rotation.y=.41;
    const count=["vsbrPair","twinRail"].includes(m.variant)?2:1;
    let snapshot,preview,headings;
    for(let f=1;f<=m.startup_ticks+3;f++){
      w.tick([{}, {x:1}]);
      placeSkillFx(cur,a,{},w);
      if(f===m.aim_commit_tick) snapshot=a.aimPoint.clone();
      if(f>=m.aim_commit_tick) assert.ok(a.aimPoint.equals(snapshot),m.variant+" lock F"+f);
      if(f<m.startup_ticks){
        assert.ok(!w.events.some(e=>e.type==="fire"),m.variant+" early release");
        const sight=cur.skillFx.sniperSight;
        assert.ok(cur.skillFx.root.visible && sight.visible);
        assert.equal(sight.geometry.drawRange.count,count*2);
        assert.equal(sight.material.color.getHex(),c.form==="chant"?0x55fffc:0xff9cba);
        preview=sniperLanes(w,a,m);
        const pos=sight.geometry.attributes.position;
        for(const [i,lane] of preview.entries()){
          assert.ok(cur.root.localToWorld(new Vector3().fromBufferAttribute(pos,2*i)).distanceTo(lane.pos)<EPS);
          assert.ok(cur.root.localToWorld(new Vector3().fromBufferAttribute(pos,2*i+1)).distanceTo(lane.end)<.0001);
        }
      } else if(f===m.startup_ticks) {
        assert.equal(cur.skillFx.sniperSight.visible,false);
        const bolts=w.weapons.filter(s=>s.type==="bolt");
        const rays=w.events.filter(e=>e.type==="tracer" && e.move?.variant==="roseSnipe");
        assert.equal(bolts.length+rays.length,count,m.variant);
        headings=bolts.map(s=>[s,s.dir.clone()]);
        const dirs=bolts.length ? bolts.map(s=>s.dir) : rays.map(e=>e.end.clone().sub(e.pos).normalize());
        assert.ok(dirs.every((d,i)=>preview[i].dir.dot(d)>.999999),m.variant+" preview");
      } else for(const [s,dir] of headings) assert.ok(s.dir.distanceTo(dir)<EPS,m.variant+" steered after release");
    }
    assert.equal(b.hp,b.def.hp_max);
  }
});
test("Noel's two escort salvos commit on their own visible windup and leave the crossed sightline",()=>{
  const w=projectileDuel("noel",25),[a,b]=w.f;
  a.startMove(a.kit.special_melee,a.axis,b);
  let age=0,salvos=0,mark;
  for(let f=1;f<=350;f++){
    w.tick([{}, {x:1}]);
    const gun=a.rushClones?.find(c=>c.role==="gun");
    if(gun?.snipeMark) {
      age++;
      if(age===4) mark=gun.snipeMark.clone();
      if(age>=4) assert.ok(gun.snipeMark.equals(mark));
    }
    if(w.events.some(e=>e.type==="fire" && e.move?.variant==="vsbrPair")){
      assert.equal(age+1,32);age=0;salvos++;
      const rounds=w.weapons.filter(s=>s.age===1 && s.m.variant==="vsbrPair");
      assert.equal(rounds.length,2);
      assert.ok(rounds.every(s=>s.turnRate===0 && s.dir.dot(mark.clone().sub(s.pos).normalize())>.99999));
    }
    assert.ok(!w.events.some(e=>e.type==="hit" && e.move?.variant==="vsbrPair"));
  }
  assert.equal(salvos,2);
});
test("Eleanor's mirror marks the incoming source once and previews its clipped return for 15 ticks",()=>{
  const terrain=new ArenaTerrain(),w=projectileDuel("eleanor",25,terrain),[guard,source]=w.f;
  guard.begin("sub_shot");
  while(!guard.moveSpent) w.tick();
  assert.equal(w.hit(source,guard,source.kit.special_shot,"beam"),false);
  const ray=w.weapons.find(s=>s.type==="mirrorReturn"), sight=weaponArt(ray);
  const direction=ray.dir.clone();
  source.pos.x+=4;
  terrain.solids.push(new Box3(new Vector3(-3,0,10),new Vector3(3,3,11)));
  for(let f=1;f<=16;f++){
    w.tick();
    const tracer=w.events.find(e=>e.type==="tracer" && e.move?.variant==="mirrorReturn");
    if(f===16) {
      assert.ok(tracer && Math.abs(tracer.end.z-10)<EPS);
      assert.equal(source.hp,source.def.hp_max);
    } else {
      assert.equal(tracer,undefined);
      placeWeapon(sight,ray);sight.updateMatrixWorld(true);
      const tip=sight.children[0].localToWorld(new Vector3(0,0,1));
      assert.ok(Math.abs(tip.z+ray.radius-10)<EPS && direction.equals(ray.dir));
    }
  }
});

test("an oblique capsule first strikes the floor with the lower cap and the rear counts at spawn",()=>{
  const terrain=new ArenaTerrain(),p=new Vector3(2,2,0),s={radius:.12,front:.42,back:.30};
  const down=new Vector3(0,-.6,.8),up=new Vector3(0,.6,.8);
  assert.ok(Math.abs(projectileClearance(terrain,p,down,10,s)-((2-.12)/.6-.42))<EPS);
  p.y=.25;
  assert.equal(projectileClearance(terrain,p,up,1,s),0);
});

test("native opal and star cores remain spherical, excluding the orbiting rings",()=>{
  for(const style of ["astral_pearl","star_bead"]){
    const m={projectile_visual_style:style,visual_color:[1,1,1,1]};
    const shape=projectileShape(m,.35);
    const s={...shape,type:"bolt",m,index:0,dir:forward,pos:new Vector3(),age:6};
    const obj=weaponArt(s);placeWeapon(obj,s);
    assert.equal(obj.getObjectByName("ProjectileContactHead"),undefined);
    assert.equal(s.front,0);assert.equal(s.back,0);
    for(const v of solidVertices(obj)) assert.ok(Math.abs(v.length()-s.radius)<EPS,style);
  }
});

test("the physical tips of curved swords and sheared needles sit on the flight axis after banking",()=>{
  const dir=new Vector3(.43,.29,-.74).normalize();
  for(const style of ["pulse_needle","originium_shard","originium_volley","originium_lance","twin_blade_katana","rose_needle","frost_shard_bolt","crystal_lance"]){
    const m={projectile_visual_style:style,visual_color:[1,1,1,1]};
    const s={...projectileShape(m,.35),type:"bolt",m,index:0,pos:new Vector3(2.5,1.6,-.93),dir,age:7};
    const model=weaponArt(s);placeWeapon(model,s);
    const tip=s.pos.clone().addScaledVector(dir,s.front+s.radius);
    assert.ok(solidVertices(model).some(p=>p.distanceTo(tip)<EPS),style);
  }
});
