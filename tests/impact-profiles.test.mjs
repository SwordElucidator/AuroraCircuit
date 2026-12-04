import test from "node:test";
import assert from "node:assert/strict";
import {Object3D,PerspectiveCamera,Vector3} from "three";
import {impactCasts,traceCast} from "../scripts/measure-impact-profiles.mjs";
import {projectileDuel} from "../scripts/measure-projectiles.mjs";
import {impactProfiles,impactProfileFor,hitResponse} from "../web/impact-profiles.js";
import {sampleImpactCamera} from "../web/impact-camera-motion.js";
import {buildImpact,triggerImpact,placeImpact,applyContactLens,applyImpactKick,contactTravel} from "../web/hit-impact.js";

const casts=impactCasts();
const event=(m,delivery,slot=0)=>({type:"hit",kind:"heavy",attacker:{slot,def:{character_id:"melody"}},
  pos:new Vector3(0,0,-7),direction:new Vector3(1,0,0),move:m,delivery});

test("the distant shot accent is short, world-anchored and belongs to the shooter's view",()=>{
  const cam=new PerspectiveCamera(55,1,.1,200),fx=buildImpact();
  const hit={...event({move_id:"main_shot"},"shot"),impactProfile:"shot"};
  let frame=0;
  for(const [depth,age,receiver,attacker,visible] of [[14,1,false,true,false],[44,2,false,true,true],
    [44,2,false,false,false],[44,2,true,false,false],[44,6,false,true,false]]){
    frame+=20;hit.pos.z=-depth;triggerImpact(fx,hit,frame);
    placeImpact(fx,frame+age,cam,650,receiver,null,attacker);
    assert.equal(fx.farSpark.visible,visible);
  }
  triggerImpact(fx,{...hit,kind:"armor"},frame+20);
  placeImpact(fx,frame+21,cam,650,false,null,true);
  assert.equal(fx.farSpark.visible,false);
});

test("damaging ripostes confirm the weapon contact on both seats, including in sail form",()=>{
  for(const [id,form,path] of [["polearm_z","base","sub_shot"],["sylvie","base","melee.back"],["sylvie","sail","melee.back"]]){
    const w=projectileDuel(id,2),[guard,foe]=w.f;
    if(form==="sail") guard.phantomTicks=360;
    const move=casts.find(c=>c.id===id && c.form===form && c.path===path).move;
    guard.startMove(move,guard.axis,foe);
    for(let f=0;f<move.counter_window_start;f++) w.tick();
    const fx=buildImpact(),camera=new PerspectiveCamera(),offset=new Vector3();
    assert.equal(contactTravel(fx,w.frame),0);
    w.hit(foe,guard,foe.kit.melee,"contact",guard.pos.clone().sub(foe.pos).normalize());
    const hit=w.events.find(e=>e.type==="counter");
    assert.ok(hit?.hpLost>0,id);
    assert.equal(hit.impactProfile,"heavy");
    triggerImpact(fx,hit,w.frame);
    assert.equal(fx.delivery,"contact");
    assert.ok(contactTravel(fx,w.frame+1)>0);
    for(const seat of ["attack","receive"]) assert.ok(sampleImpactCamera(fx,w.frame+1,seat,camera,offset));
    triggerImpact(fx,{...hit,hpLost:0},w.frame+10);
    assert.equal(contactTravel(fx,w.frame+11),0);
  }
});

test("the victim takes a directional load at contact, then releases smoothly without a second kick",()=>{
  const fx=buildImpact();
  for(const [id,{frames,travel}] of Object.entries(impactProfiles)){
    triggerImpact(fx,{...event({},"contact"),impactProfile:id},100);
    assert.equal(contactTravel(fx,99),0);
    assert.ok(contactTravel(fx,100)>0);
    assert.equal(contactTravel(fx,101),travel);
    let previous=travel;
    for(let age=1;age<=frames;age+=.25){
      const amount=contactTravel(fx,100+age);
      assert.ok(amount>=0 && amount<=previous,id);
      previous=amount;
    }
    assert.equal(previous,0);
    triggerImpact(fx,{...event({},"contact"),kind:"armor",impactProfile:id},110);
    assert.equal(contactTravel(fx,111),0);
  }
  const beam={...event({variant:"fullSpectrum",beam_tick_interval:6},"beam"),impactProfile:"beam"};
  for(const frame of [120,126,132])triggerImpact(fx,beam,frame);
  assert.equal(contactTravel(fx,133),0);
});

test("all eleven weapons have different attack and receive rhythms even after normalizing their amplitude",()=>{
  const lens=new PerspectiveCamera(),out=new Vector3();
  for(const role of ["attack","receive"]){
    const rhythms=new Set();
    for(const [profile,{frames}] of Object.entries(impactProfiles)){
      const fx={profile,confirmed:true,frame:10,direction:new Vector3(0,0,1)};
      const samples=[];
      for(let age=0;age<8;age+=.5){
        const active=sampleImpactCamera(fx,10+age,role,lens,out);
        if(active) samples.push(...out.toArray());
        else samples.push(0,0,0);
      }
      const peak=Math.max(...samples.map(Math.abs));
      assert.ok(peak>0 && Number.isFinite(peak));
      rhythms.add(samples.map(v=>(v/peak).toFixed(4)).join(","));
      assert.equal(sampleImpactCamera(fx,10+frames,role,lens,out),false,profile);
      for(const override of [{confirmed:false},{kickMuted:true},{kind:"armor"},{fireCut:true}]){
        assert.equal(sampleImpactCamera({...fx,...override},11,role,lens,out),false);
      }
    }
    assert.equal(rhythms.size,11,role);
  }
});

test("opposing seats follow the blade in opposite screen directions while a slam travels down and rebounds",()=>{
  const front=new PerspectiveCamera(),back=new PerspectiveCamera(),out=new Vector3();
  back.rotation.y=Math.PI;back.updateMatrixWorld();
  const fx={profile:"heavy",confirmed:true,frame:10,bladeSweep:new Vector3(1,0,0)};
  for(const role of ["attack","receive"]){
    sampleImpactCamera(fx,13,role,front,out);
    const x=out.x;
    sampleImpactCamera(fx,13,role,back,out);
    assert.ok(x>0 && Math.abs(out.x+x)<1e-9);
    sampleImpactCamera({...fx,profile:"slam"},12,role,back,out);
    assert.ok(out.y<0 && out.x===0);
    sampleImpactCamera({...fx,profile:"slam"},14,role,back,out);
    assert.ok(out.y>0 && out.x===0);
    sampleImpactCamera({...fx,profile:"thrust"},12,role,back,out);
    assert.ok(out.z>0 && out.x===0 && out.y===0);
  }
});
test("actual weapons resolve separately from target reactions, buffs and conditional returns",()=>{
  assert.equal(new Set(casts.map(c=>c.id)).size,17);
  const trial=(id,form,path,d)=>traceCast(casts.find(c=>c.id===id && c.form===form && c.path===path),d);
  for(const [id,form,path,d,profile] of [
    ["sylvie","base","charge_shot",7,"drive"],["melody","base","special_shot",16,"beam"],
    ["mecha_s","base","special_shot",16,"blast"],["mecha_s","armor","melee",2,"jab"],
    ["eleanor","base","sub_shot",7,"drive"],["dual_k","base","special_melee.rush",7,"thrust"],
  ]) assert.ok(trial(id,form,path,d).hits.some(h=>h.profile===profile),[id,form,path].join("/"));
  assert.ok(trial("sylvie","sail","melee",2).hits.some(h=>h.heat));
  assert.deepEqual(trial("ak_amiya","base","sub_shot",2).hits,[]);
  assert.equal(hitResponse({launch_speed:3},"knockdown",{vel:new Vector3(12,4,0)}),"blowaway");
  assert.equal(hitResponse({launch_speed:3},"heavy",{vel:new Vector3(0,3,0)}),"launch");
  assert.equal(hitResponse({launch_speed:3},"armor",{vel:new Vector3(0,3,0)}),"armor");
  assert.equal(impactProfileFor({move_id:"melee",damage:50},"contact","custom"),"cut");
});
test("sustained beam damage keeps its first lens pulse; a new shooter gets a fresh pulse",()=>{
  const fx=buildImpact(),m={variant:"fullSpectrum",beam_tick_interval:4};
  for(const f of [10,14,18,22,26,30,34]) triggerImpact(fx,event({...m},"beam"),f);
  assert.equal(fx.lensFrame,10);
  const base=new PerspectiveCamera(),lens=base.clone();
  applyContactLens(lens,fx,34);applyImpactKick(lens,fx,34,.36);
  assert.deepEqual(lens.projectionMatrix.elements,base.projectionMatrix.elements);
  assert.deepEqual(lens.position,base.position);
  triggerImpact(fx,event(m,"beam",1),35);
  assert.equal(fx.lensFrame,35);
  applyContactLens(lens,fx,35);
  assert.ok(lens.projectionMatrix.elements[5]>base.projectionMatrix.elements[5]);
});
test("the local kick is weighted by weapon, armour stays stable, and a red-lock zoom holds the reticle",()=>{
  const cam=new PerspectiveCamera(54,16/9,.1,200);
  cam.setViewOffset(1000,600,50,18,920,580);
  const mark=new Vector3(.3,.4,-9);
  const amount={};
  for(const id of Object.keys(impactProfiles)){
    const fx=buildImpact();triggerImpact(fx,{...event({},"shot"),impactProfile:id},20);
    const lens=cam.clone();applyContactLens(lens,fx,20,mark);
    assert.ok(mark.clone().project(lens).distanceTo(mark.clone().project(cam))<1e-9);
    const viewer=cam.clone();applyImpactKick(viewer,fx,20,.36);amount[id]=viewer.position.length();
    triggerImpact(fx,{...event({},"shot"),kind:"armor",impactProfile:id},40);
    const stable=cam.clone();applyContactLens(stable,fx,40);
    assert.deepEqual(stable.projectionMatrix.elements,cam.projectionMatrix.elements);
  }
  assert.ok(amount.blast>amount.drive && amount.drive>amount.shot && amount.shot>amount.beam);
});
test("hot effects follow the posed victim after detonation while the impact stays behind",()=>{
  const cam=new PerspectiveCamera(55,1,.1,120),torso=new Object3D(),fx=buildImpact();
  const hit=event({projectile_visual_style:"rose_rocket"},"shot");
  triggerImpact(fx,hit,10);
  torso.position.set(.7,.8,-7);
  placeImpact(fx,16,cam,600,true,torso);
  assert.equal(fx.heat.visible,true);
  const p=fx.heat.getWorldPosition(new Vector3()),center=fx.at.clone();
  torso.position.x+=1.8;placeImpact(fx,16,cam,600,true,torso);
  assert.ok(Math.abs(fx.heat.getWorldPosition(new Vector3()).x-p.x-1.8)<1e-8);
  assert.deepEqual(fx.at,center);
  for(const e of [{...hit,kind:"armor"},event({applies_freeze:true},"shot")]){
    triggerImpact(fx,e,40);placeImpact(fx,44,cam,600,true,torso);
    assert.equal(fx.heat.visible,false);
  }
});

test("a rocket distinguishes an airborne victim from the lift caused by its own ground hit",()=>{
  for(const jump of [false,true]){
    const w=projectileDuel("mecha_s",9),[a,b]=w.f;
    let hit;
    for(let n=1;n<=90 && !hit;n++){
      if(n===6) a.startMove(a.kit.special_shot,a.axis,b);
      w.tick([{},jump && n>=22 ? {held:{jump:true},press:n===22?["jump"]:[]} : {}]);
      hit=w.events.find(e=>e.type==="hit" && e.attacker===a);
    }
    assert.equal(hit?.impactProfile,"blast");
    assert.equal(!!hit.airborneImpact,jump);
    assert.ok(!b.ground && b.vel.y>0);
    if(jump) assert.ok(b.pos.y>3);
    const fx=buildImpact();triggerImpact(fx,hit,w.frame);
    assert.equal(fx.airburst,jump);
  }
});
