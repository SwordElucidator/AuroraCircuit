import test from "node:test";
import assert from "node:assert/strict";
import {Box3, Vector3} from "three";
import chernobog from "../assets/packages/arknights/stages/ak_chernobog/stage.json" with {type:"json"};
import {arenas} from "../web/arena-layouts.js";
import {ArenaTerrain} from "../web/arena-terrain.js";
import {FIGHTER_RADIUS,keepInsideArena} from "../web/arena-collision.js";
import {projectileDuel} from "../scripts/measure-projectiles.mjs";
import {advanceWeapons,dispatch,splashVisible,visibleFrom} from "../web/weapons.js";
import {hoverStep} from "../web/hover-flight.js";
import {renderedSolids} from "../scripts/measure-arena-solids.mjs";
import capture from "../scripts/capture-character-rsi.cjs";

const v = (x,y,z) => new Vector3(x,y,z);

const corner = {cover:[[3.5,2,7,4,2.8]],crossings:[]}; // same footprint as a Tidal screen

test("the cloud deck has a single visible surface within overhead-camera depth precision",async()=>{
  await capture.withBrowser(async(browser,url)=>{
    const page=await browser.newPage();
    try {
      await page.goto(url);
      const samples=await page.evaluate(async stage=>{
        const {View}=await import("/web/view.js"), {buildArena}=await import("/web/arena-art.js");
        const {Raycaster,Vector3}=await import("three");
        const view=new View(document.createElement("canvas"));
        try {
          view.setStage(stage,stage.theme);
          await buildArena(view,stage.theme,stage,1);
          view.environment.updateMatrixWorld(true);
          return [[.37,.21],[-.62,.45],[.74,-.53]].map(([x,z])=>{
            const ray=new Raycaster(new Vector3(x*stage.radius,1,z*stage.radius),new Vector3(0,-1,0),0,1.4);
            return ray.intersectObjects(view.environment.children).filter(hit=>hit.object.isMesh).map(hit=>hit.point.y);
          });
        } finally {view.dispose();}
      },arenas.cloud_harvest);
      for(const heights of samples) {
        assert.equal(heights.length,1,`surfaces under overhead camera at heights ${heights}`);
        assert.ok(Math.abs(heights[0])<1e-6);
      }
    } finally {await page.close();}
  });
});

test("a lateral BD and a tracking melee pass the same corner without entering the wall",()=>{
  for (const melee of [false,true]) for (const side of [-1,1]) {
    const terrain = new ArenaTerrain().setStage({cover:[[3.5,side*2,7,4,2.8]],crossings:[]});
    const w = projectileDuel("melody",15,terrain), [a,b] = w.f;
    a.pos.set(-1.1,0,side*(melee ? -.27 : -.18));
    if (melee) b.pos.set(3.5,0,side*-.33);
    else b.pos.copy(a.pos).z-=side*25; // lock is perpendicular to the requested +X dash
    a.face.subVectors(b.pos,a.pos).normalize();
    b.face.copy(a.face).negate();
    let firstHit, started = false;
    for (let f=1;f<=(melee ? 50 : 24);f++) {
      const cmd = melee ? (f===1 ? {press:["melee"]} : {}) :
        {x:1,held:{boost:true},press:f===1 ? ["boost"] : []};
      w.tick([cmd,{}]);
      if (f===1) started=melee ? a.move?.move_id==="melee" : a.mobility==="bd" && a.impulse.x>.99;
      assert.ok(terrain.solids[0].distanceToPoint(a.pos)>=FIGHTER_RADIUS-1e-7);
      if (w.events.some(e=>e.type==="hit" && e.a===b)) firstHit??=f;
    }
    assert.ok(started);
    if (melee) assert.ok(firstHit<=18);
    else assert.ok(a.pos.x>4.8);
  }
});

test("front-on pressure stops and a closed inside corner blocks either solid ordering",()=>{
  const t=new ArenaTerrain().setStage(corner);
  const end=v(17,0,2);
  t.slide(v(-2,0,2),end);
  assert.ok(Math.abs(end.x+FIGHTER_RADIUS)<1e-8 && end.z===2);
  t.solids[0].min.z = -6;
  t.solids.push(new Box3(v(-6,0,.1),v(2,4,.9)));
  for (let order=0;order<2;order++) {
    const p=v(-1,0,-1);
    for(let i=0;i<45;i++){
      const next=p.clone().add(v(.35,0,.3));
      t.slide(p,next); p.copy(next);
      assert.ok(t.solids.every(b=>b.distanceToPoint(p)>=FIGHTER_RADIUS-1e-8));
    }
    assert.ok(p.x<0 && p.z<0);
    t.solids.reverse();
  }
});

test("all nine symmetric layouts preserve spawn clearance and align every hard shell, deck, post and trunk",()=>{
  for (const [id,s] of Object.entries({...arenas,ak_chernobog:chernobog})) {
    const t=new ArenaTerrain().setStage(s,id), remaining=t.solids.slice();
    const tenCover=["tidal_lock","polar_dock","dune_array","cloud_harvest"].includes(id);
    assert.equal(s.cover.length,tenCover ? 10 : 8,id);
    for (const x of [-1,1]) for (const z of [-1,1]) {
      const corner=v(x*s.radius,3,z*s.radius);
      const point=corner.clone().multiplyScalar(1.1).setY(3);
      keepInsideArena(point,s.radius);
      assert.deepEqual(point,corner,id);
      point.z*=.8;
      const along=point.clone();
      point.x+=x;
      keepInsideArena(point,s.radius);
      assert.deepEqual(point,along,id+" slide along edge");
    }
    if(["polar_dock","cloud_harvest"].includes(id)) assert.ok(s.cover.every(row=>row[5]!=="terrace"),id);
    const anchors=t.solids.filter(box=>box.coverIndex===undefined);
    for(const {box} of t.breakableCover.values())
      assert.ok(anchors.every(anchor=>!box.intersectsBox(anchor)),id+" fixed structure inside destructible footprint");
    for (const [x,z,...dimensions] of s.cover)
      assert.ok(s.cover.some(([X,Z,...peer])=>X===-x && Z===-z && JSON.stringify(peer)===JSON.stringify(dimensions)),id);
    for(const box of renderedSolids(s.theme,s)) {
      const index=remaining.findIndex(b=>b.min.distanceTo(box.min)<1e-5 && b.max.distanceTo(box.max)<1e-5);
      assert.notEqual(index,-1,id+" "+[box.min.toArray(),box.max.toArray()]);
      remaining.splice(index,1);
    }
    assert.equal(remaining.length,0,id);
    for(const spawn of [s.P1Spawn,s.EnemySpawn])
      assert.ok(t.solids.every(b=>b.distanceToPoint(v(...spawn))>FIGHTER_RADIUS),id);
  }
});

test("a live rifle round clears the bridge edge and the removed railing; solid walls still stop shots and flyers",()=>{
  const stage=arenas.verdant_vault,t=new ArenaTerrain().setStage(stage);
  const [x,z,width,depth,under,thick]=stage.crossings[0], top=under+thick;
  function fire(X,Y) {
    const w=projectileDuel("melody",15,t), [a,b]=w.f;
    b.pos.set(50,0,45);a.face.set(0,0,1);a.lock=false;
    dispatch(w,a,b,a.kit.main_shot);
    const s=w.weapons[0];
    s.pos.set(X,Y,z-depth/2-2);s.dir.set(0,0,1);
    for(let f=1;f<=38;f++){
      w.events=[];advanceWeapons(w);
      const wall=w.events.find(e=>e.type==="wall");
      if(wall) return {wall,frame:f,s};
    }
    return {s};
  }
  const rail=fire(x+width/2-.09,top+.5);
  assert.ok(!rail.wall && rail.s.pos.z>z+depth/2);
  const clear=fire(x+width/2+rail.s.radius+.10,under+thick/2);
  assert.ok(!clear.wall && clear.s.pos.z>z+depth/2);
  const blocked=fire(x,under+thick/2);
  assert.ok(blocked.wall && Math.abs(blocked.wall.pos.z-(z-depth/2))<1e-7);
  const from=v(x,under+thick/2,z-depth/2-1), beyond=v(x,from.y,z+depth/2+1);
  assert.equal(visibleFrom({terrain:t},from,beyond),false);
  assert.equal(splashVisible({terrain:t},from,{pos:beyond.clone().add(v(0,-1,0))}),false);
  assert.ok(hoverStep(t,from,beyond,.75) && from.z<z-depth/2);
});

test("both core maps keep a 24 m lateral lane and a symmetric pair of secondary screens",()=>{
  for(const [id,z,screenZ] of [["tidal_lock",11.1,-8],["lunar_velodrome",12,7]]) {
    const stage=arenas[id], terrain=new ArenaTerrain().setStage(stage,id);
    for(const sign of [-1,1]) {
      const start=v(-12,.5,sign*z);
      assert.equal(terrain.clip(start,v(1,0,0),24),24);
      const exit=v(12,0,sign*z);
      terrain.slide(start.clone().setY(0),exit);
      assert.equal(exit.x,12);
      assert.ok(stage.cover.some(([x,Z,w,d,h,kind])=>
        x===sign*14 && Z===sign*screenZ && w===7 && d===4 && h>=2.5 && kind==="screen"));
    }
  }
});

test("an armed placed trap only detonates after its target clears the end of a wall",()=>{
  const terrain=new ArenaTerrain().setStage({cover:[[0,0,1.2,.4,2.8]],crossings:[]});
  const w=projectileDuel("knight_x",15,terrain), [a,b]=w.f;
  a.pos.set(0,0,-.8); b.pos.set(0,0,.8);
  const trap=Object.values(a.kit).find(m=>m.places_trap);
  dispatch(w,a,b,trap);
  const hp=b.hp;
  for(let f=0;f<trap.trap_arm_ticks+8;f++) advanceWeapons(w);
  assert.equal(b.hp,hp);
  assert.ok(w.weapons.some(s=>s.type==="trap"));
  b.pos.set(2.3,0,-.5);
  advanceWeapons(w);
  assert.ok(b.hp<hp && !w.weapons.some(s=>s.type==="trap"));
});
