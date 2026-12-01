import assert from "node:assert/strict";
import {PerspectiveCamera,Vector3} from "three";
import {arenas} from "../web/arena-layouts.js";
import chernobog from "../assets/packages/arknights/stages/ak_chernobog/stage.json" with {type:"json"};
import {ArenaTerrain} from "../web/arena-terrain.js";
import {FIGHTER_RADIUS} from "../web/arena-collision.js";
import {Match} from "../web/combat.js";
import {View} from "../web/view.js";
import {visibleFrom} from "../web/weapons.js";
import {packInput,unpackInput} from "../web/room-wire.js";
import {renderedSolids} from "./measure-arena-solids.mjs";
import {projectileDuel} from "./measure-projectiles.mjs";

const stages={...arenas,ak_chernobog:chernobog};
const v=(x=0,y=0,z=0)=>new Vector3(x,y,z);

function cornerDash(stage,terrain) {
  const w=projectileDuel("melody",25,terrain,"rin"),[a,b]=w.f;
  const wall=w.terrain.breakableCover.values().next().value.box;
  a.pos.set(wall.min.x-1.1,0,wall.min.z-.18);
  b.pos.copy(a.pos).z-=25;
  a.face.set(0,0,-1);b.face.set(0,0,1);
  const start=a.pos.x;
  for(let f=1;f<=24;f++) {
    w.tick([{x:1,held:{boost:true},press:f===1 ? ["boost"] : []}]);
    if(f===1) assert.equal(a.mobility,"bd");
    assert.ok(wall.distanceToPoint(a.pos)>=FIGHTER_RADIUS-1e-7,stage.id+" corner penetration");
  }
  assert.ok(a.pos.x>wall.min.x+4.8,stage.id+" stuck on corner");
  return a.pos.x-start;
}

function shoulderTrace(stage,terrain) {
  // Walk past the outermost permanent station's right rear corner. Compare the
  // obstructed free-space camera to the actual clipped lens on the same path.
  const stations=stage.cover.filter((c,i)=>c[5]==="station" && !terrain.breakableCover.has(i));
  const [x,z,w,d]=stations.reduce((right,c)=>c[0]>right[0] ? c : right);
  const duel=projectileDuel("melody",25,terrain,"rin"),[a,b]=duel.f;
  const cameraState=()=>({camera:new PerspectiveCamera(46,16/9,.12,650),heading:v(),look:v(),hitView:{}});
  const assisted=cameraState(),free=cameraState(), clip=terrain.clip.bind(terrain);
  let visible=0,obstacles=0,maxStep=0,previous;
  for(let f=0;f<=180;f++) {
    a.pos.set(x+w/2+3-Math.min(f*.3,(180-f)*.3,3.6),0,z+d/2+.55);
    b.pos.copy(a.pos).z+=15;
    const focus=a.pos.clone().add(v(0,1,0)), target=b.pos.clone().add(v(0,1,0));
    for(const state of [free,assisted]) {
      View.prototype.placeChaseCamera.call({},state,a,target,target,1/60,f,16/9,f===0,true,focus,
        state===free ? (_p,_d,n)=>n : clip,true);
      state.camera.updateMatrixWorld();
    }
    const clear=(p,q)=>{const ray=q.clone().sub(p), n=ray.length();return clip(p,ray.normalize(),n)>=n-1e-6;};
    assert.ok(clear(focus,target),stage.id+" opponent behind cover at F"+f);
    if(!clear(focus,free.camera.position)) obstacles++;
    const eye=assisted.camera.position, ndc=target.clone().project(assisted.camera);
    assert.ok(eye.distanceTo(focus)>4,"camera collapsed into pilot on "+stage.id);
    if(clear(focus,eye) && clear(target,eye) && Math.abs(ndc.x)<=.261 &&
      Math.abs(ndc.y)<=.261 && Math.abs(ndc.z)<1) visible++;
    if(previous) maxStep=Math.max(maxStep,eye.distanceTo(previous));
    previous=eye.clone();
  }
  assert.ok(obstacles>0,"camera path never challenged cover on "+stage.id);
  assert.equal(visible,181,stage.id+" visible frames");
  assert.ok(maxStep<.55,stage.id+" camera jerk "+maxStep);
  return {visible,maxStep};
}

export function architecture(ids) {
  const rows=ids.map(id=>{
    const stage=stages[id], terrain=new ArenaTerrain().setStage(stage,id);
    const unmatched=[...terrain.solids], boxes=renderedSolids(id,stage);
    assert.ok(boxes.length>0,id+" no visible solids");
    for(const box of boxes) {
      const i=unmatched.findIndex(b=>b.min.distanceTo(box.min)<1e-5 && b.max.distanceTo(box.max)<1e-5);
      assert.notEqual(i,-1,id+" unmatched visible wall "+box.min.toArray());
      unmatched.splice(i,1);
    }
    assert.equal(unmatched.length,0,id+" invisible solids");
    return {count:boxes.length,dash:cornerDash(stage,terrain),...shoulderTrace(stage,terrain)};
  });
  return `硬外框 ${rows.map(r=>r.count).join("/")} 个全匹配；擦角 BD ${rows.map(r=>r.dash.toFixed(2)).join("/")}m；肩镜通视 ${rows.map(r=>r.visible).join("/")} 帧，最大单帧位移 ${Math.max(...rows.map(r=>r.maxStep)).toFixed(2)}m`;
}

function coverTape(w,index,wire) {
  const t=w.terrain, [a,b]=w.f, c=t.breakableCover.get(index),log=[];
  const from=a.pos.clone().add(v(0,1,0)), to=b.pos.clone().add(v(0,1,0));
  const durable=t.solids.filter(box=>box!==c.box);
  const shots=Math.ceil(c.maxHp/70);
  assert.equal(c.hp,c.maxHp);assert.equal(visibleFrom(w,from,to),false);
  for(let f=1;f<=(shots+1)*50;f++){
    const input=(f-1)%50===0 ? {releaseShot:true} : {};
    w.tick([wire ? unpackInput(packInput(input)) : input,{}]);
    for(const e of w.events.filter(e=>e.type==="coverBreak" || e.type==="coverHit")){
      assert.equal(e.coverIndex,index);
      assert.equal(e.hp,c.hp);
      log.push([f,e.hp,e.type,e.pos.toArray(),e.size.toArray()]);
      assert.equal(t.solids.includes(c.box),e.hp>0);
      assert.equal(visibleFrom(w,from,to),e.hp===0,"sight must change on the breaking tick");
    }
  }
  assert.deepEqual(log.map(e=>e[1]),Array.from({length:shots},(_,i)=>Math.max(0,c.maxHp-70*(i+1))));
  assert.deepEqual(log.map(e=>e[2]),Array(shots-1).fill("coverHit").concat("coverBreak"));
  assert.deepEqual(t.solids,durable);
  assert.ok(b.hp<b.def.hp_max,"next rifle round must pass");
  return log;
}

export function breakable(ids=Object.keys(stages)) {
  const defs=projectileDuel("melody",15,{},"rin").f.map(a=>a.def);
  const roster=Object.fromEntries(defs.map(def=>[def.character_id,def]));
  const durability=new Map();
  let count=0,total=0;
  for(const id of ids) {
    const layout=stages[id], template=new ArenaTerrain().setStage(layout,id);
    const n=layout.cover.length;
    assert.ok(n===8 || n===10,id);
    assert.equal(template.breakableCover.size,n-2,id);
    assert.ok(layout.breakableCover.some(([i,hp])=>layout.cover[i][5]==="screen" && hp===210),id);
    total+=n;
    for(const [index,{box,maxHp}] of template.breakableCover) {
      const x=box.getCenter(v()).x;
      const field={...layout,P1Spawn:[x,0,box.min.z-4],EnemySpawn:[x,0,box.max.z+4]};
      const start=terrain=>new Match({roster},["melody","rin"],field,terrain);
      const local=start(template), peer=start();
      const tape=coverTape(local,index,false);
      assert.deepEqual(coverTape(peer,index,true),tape,id+" lockstep");
      const fresh=start(local.terrain).terrain;
      for(const [i,original] of template.breakableCover) {
        const cover=fresh.breakableCover.get(i);
        assert.equal(cover.hp,original.maxHp);assert.equal(original.hp,cover.hp);
        assert.ok(fresh.solids.includes(cover.box));
      }
      durability.set(maxHp,tape.length);
      count++;
    }
  }
  const tiers=[...durability].sort(([a],[b])=>a-b).map(([hp,hits])=>hp+"HP "+hits+"枪");
  return `${ids.length} 图 ${count}/${total} 座可拆；${tiers.join("、")}；射界当帧开放，两路逐击一致，重开满血`;
}
