import test from "node:test";
import assert from "node:assert/strict";
import {Vector3} from "three";
import {arenas} from "../web/arena-layouts.js";
import chernobog from "../assets/packages/arknights/stages/ak_chernobog/stage.json" with {type:"json"};
import {checkStage} from "../web/stage-packages.js";
import {ArenaTerrain} from "../web/arena-terrain.js";
import {CHARGE_TICKS,Match} from "../web/combat.js";
import {damageCover} from "../web/cover-damage.js";
import {advanceWeapons,dispatch,pulse,visibleFrom} from "../web/weapons.js";
import {projectileClearance} from "../web/projectile-contact.js";
import {clipCameraEye} from "../web/action-camera.js";
import {projectileDuel} from "../scripts/measure-projectiles.mjs";
import capture from "../scripts/capture-character-rsi.cjs";

const coast=arenas.tidal_lock, v=(x,y,z)=>new Vector3(x,y,z);
const forward=v(0,0,1), lane=v(-14,1,-4), end=v(-14,1,16);
function duel(id="melody",terrain=new ArenaTerrain().setStage(coast)) {
  const w=projectileDuel(id,20,terrain);
  w.f[0].pos.copy(lane).y=0;
  w.f[1].pos.copy(end).y=0;
  return w;
}
function trace(w,input,frames) {
  const events=[];
  for(let f=1;f<=frames;f++) {
    w.tick([input(f),{}]);
    for(const e of w.events) events.push({...e,t:f});
  }
  return events;
}
const coverTrace=events=>events.filter(e=>e.type==="coverHit" || e.type==="coverBreak").map(e=>[e.t,e.hp]);
const rifle=f=>(f-1)%50===0 ? {releaseShot:true} : {};

test("two authored secondary screens per official stage, optional and validated for custom stages",()=>{
  for(const stage of [...Object.values(arenas),chernobog]) {
    checkStage(stage,stage.id);
    const t=new ArenaTerrain().setStage(stage);
    assert.equal(t.breakableCover.size,2);
    const pair=[...t.breakableCover.values()];
    for(const {box,hp,maxHp} of pair) {
      assert.equal(stage.cover[box.coverIndex][5],"screen");
      assert.equal(hp,210);assert.equal(maxHp,hp);
    }
    const mid=pair[1].box.getCenter(v()).add(pair[0].box.getCenter(v()));
    assert.equal(Math.hypot(mid.x,mid.z),0);
    const original=t.solids.slice();
    const w={terrain:t,emit:()=>{}};
    for(const box of original) damageCover(w,{},box,10000);
    assert.deepEqual(t.solids,original.filter(box=>box.coverIndex===undefined));
    assert.ok(t.solids.includes(original[stage.cover.findIndex(row=>row[5]==="station")]));
    for(const deckOrPost of original.slice(stage.cover.length)) assert.ok(t.solids.includes(deckOrPost));
  }
  const {breakableCover,...legacy}=coast;
  checkStage(legacy,legacy.id);assert.equal(new ArenaTerrain().setStage(legacy).breakableCover.size,0);
  for(const invalid of [null,[[0,0]],[[0,10.5]],[[4,210]],[[999,210]],[[0,20],[0,50]]])
    assert.throws(()=>checkStage({...coast,breakableCover:invalid},coast.id));
  checkStage({...coast,breakableCover:[[1,360]]},coast.id);
});

test("rifle breaks on the third impact; identical input tapes match, shared layout and a new round start intact",()=>{
  const t=new ArenaTerrain().setStage(coast), a=duel("melody",t), b=duel("melody",t);
  const one=trace(a,rifle,205);
  const sample=events=>events.filter(e=>e.type.startsWith("cover")).map(e=>[e.type,e.t,e.coverIndex,e.hp,e.pos.toArray(),e.size.toArray()]);
  assert.deepEqual(coverTrace(one),[[29,140],[79,70],[129,0]]);
  assert.deepEqual(one.filter(e=>e.type==="hit").map(e=>e.t),[197]);
  const broken=one.find(e=>e.type==="coverBreak");
  assert.deepEqual([broken.coverIndex,broken.pos.toArray(),broken.size.toArray()],[0,[-14,1.4,8],[7,2.8,4]]);
  assert.equal(b.terrain.breakableCover.get(0).hp,210);
  assert.deepEqual(sample(trace(b,rifle,205)),sample(one));
  const roomStage={...coast,P1Spawn:[-14,0,-4],EnemySpawn:[-14,0,16]};
  const room=new Match({roster:{melody:a.f[0].def}},["melody","melody"],roomStage);
  for(let f=0;f<15;f++) room.tick();
  assert.deepEqual(sample(trace(room,rifle,205)),sample(one));
  assert.equal(t.breakableCover.get(0).hp,210);
  assert.equal(duel("melody",a.terrain).terrain.breakableCover.get(0).hp,210);
  a.terrain.setStage(coast);
  assert.equal(a.terrain.breakableCover.get(0).hp,210);
  assert.equal(a.terrain.clip(lane,forward,20),10);
});

test("the same face releases the camera, projectile head, sight, support and movement on the breaking frame",()=>{
  const w=duel(), t=w.terrain;
  for (const open of [false,true]) {
    if(open) trace(w,rifle,130);
    assert.equal(visibleFrom(w,lane,end),open);
    assert.equal(t.clip(lane,forward,20),open ? 20 : 10);
    assert.ok(Math.abs(projectileClearance(t,lane,forward,20,.29)-(open ? 20 : 9.71))<1e-8);
    const eye=end.clone();
    assert.equal(clipCameraEye(eye,lane,t.clip.bind(t)),!open);
    assert.equal(eye.distanceTo(lane),open ? 20 : 9.8);
    assert.equal(t.height(v(-14,2.8,8),v(-14,2.8,8)),open ? 0 : 2.8);
    const actor=end.clone().setY(0);
    t.slide(lane.clone().setY(0),actor);
    assert.equal(actor.z,open ? 16 : 5.68);
  }
});

test("a straight BD and ordinary melee use the opened Tidal lane with normal controls",()=>{
  for (const open of [false,true]) for (const move of ["bd","melee"]) {
    const w=duel(),[a,b]=w.f;
    if(open) trace(w,rifle,130);
    a.pos.set(-14,0,4.6);b.pos.set(-14,0,11.5);
    // Finish the preceding rifle recovery before issuing the comparison input.
    for(let i=0;i<20;i++) w.tick();
    const events=trace(w,f=>move==="bd" ? {z:1,held:{boost:true},press:f===1?["boost"]:[]} :
      f===1 ? {press:["melee"]} : {},24);
    if(!open) assert.equal(a.pos.z,5.68);
    if(move==="bd" && open) assert.ok(Math.abs(a.pos.z-11.20742)<.0001);
    if(move==="melee") assert.deepEqual(events.filter(e=>e.type==="hit").map(e=>e.t),open ? [17] : []);
  }
});

test("spectrum ports share five heat ticks; both Horizon swings only break when the blade reaches the wall",()=>{
  for(const [id,input,expected,firstHit] of [
    ["melody",{press:["special_shot"]},[[38,168],[43,126],[48,84],[53,42],[58,0]],62],
    ["chloe",{press:["special_melee"]},[[37,0]],38],
    ["chloe",{x:1,press:["special_melee"]},[[34,0]],36],
  ]) {
    const w=duel(id);
    const events=trace(w,f=>f===1 ? input : {},85);
    assert.deepEqual(coverTrace(events),expected);
    assert.equal(events.find(e=>e.type==="hit")?.t,firstHit);
    assert.equal(w.terrain.breakableCover.get(1).hp,210);
  }
});

test("binding emitters share heat and released light can finish a distant screen",()=>{
  const w=duel("chloe");
  const charge=()=>{for(let f=0;f<CHARGE_TICKS;f++) w.tick([{held:{main_shot:true}}]);};
  const cast=()=>trace(w,f=>f===1 ? {releaseShot:true} : {},90);
  charge();assert.deepEqual(coverTrace(cast()),[[34,168],[39,126],[44,84],[49,42]]);
  charge();assert.deepEqual(coverTrace(cast()),[[34,0]]);
  const far=new ArenaTerrain().setStage({cover:[[0,105,20,1,6,"screen"]],crossings:[],breakableCover:[[0,42]]});
  const long=projectileDuel("chloe",135,far);
  for(let f=0;f<CHARGE_TICKS;f++) long.tick([{held:{main_shot:true}}]);
  let detached=false,broken=false;
  for(let f=1;f<=145;f++) {
    long.tick([f===1 ? {releaseShot:true} : {}]);
    detached ||= long.weapons.some(s=>s.type==="beamTail");
    if(long.events.some(e=>e.type==="coverBreak")) {assert.ok(detached);broken=true;}
  }
  assert.ok(broken);
});

test("a permanent wall shields secondary screens, a pulse resolves visibility before removal, blast hits once per screen",()=>{
  function field(rows,hp) {
    return projectileDuel("melody",32,new ArenaTerrain().setStage({cover:rows,crossings:[],breakableCover:hp}));
  }
  const screen=z=>[0,z,6,1,4,"screen"];
  const blast={shockwave_radius_m:20,shockwave_damage:70,blast_growth_ticks:8,blast_ticks:12};
  const origin=v(0,1,0);
  const w=field([screen(6),screen(9)],[[0,70],[1,210]]);
  pulse(w,w.f[0],blast,origin);
  assert.deepEqual([...w.terrain.breakableCover.values()].map(c=>c.hp),[0,210]);
  const [a,b]=w.f;
  w.weapons.push({type:"blast",a,b,m:blast,pos:origin,age:0,victims:new Set()});
  for(let i=0;i<12;i++) advanceWeapons(w);
  assert.equal(w.terrain.breakableCover.get(1).hp,140);
  const sealed=field([[0,4,8,1,5,"station"],screen(6)],[[1,210]]);
  pulse(sealed,sealed.f[0],blast,origin);
  dispatch(sealed,...sealed.f,sealed.f[0].kit.main_shot);
  for(let i=0;i<50;i++) advanceWeapons(sealed);
  assert.equal(sealed.terrain.breakableCover.get(1).hp,210);
});

test("WebGL2 and WebGL1 hide only the broken screen, draw and release its shards, and restore on reload",async()=>{
  await capture.withBrowser(async(browser,url)=>{
    for(const legacy of [false,true]) {
      const page=await browser.newPage({viewport:{width:512,height:320}});
      const errors=[];
      page.on("pageerror",err=>errors.push(err.message));
      page.on("console",msg=>{if(msg.type()==="error") errors.push(msg.text());});
      try {
        await page.goto(url);
        const result=await page.evaluate(async legacy=>{
          const [{View},{Match,prepare},T]=await Promise.all([
            import("/web/view.js"),import("/web/combat.js"),import("three"),
          ]);
          const data=prepare(await (await fetch("/assets/game-data.json")).json());
          const canvas=document.body.appendChild(document.createElement("canvas"));
          canvas.style.cssText="width:512px;height:320px";
          if(legacy) {
            const get=canvas.getContext.bind(canvas);
            canvas.getContext=(type,...args)=>type==="webgl2" ? null : get(type,...args);
          }
          const view=new View(canvas), ids=["melody","melody"];
          try {
            await view.load(data,ids,"tidal_lock");
            const w=new Match(data,ids,data.stages.tidal_lock,view);
            const [a,b]=w.f; a.pos.set(-14,0,-4);b.pos.set(-14,0,16);
            a.face.set(0,0,1);b.face.set(0,0,-1);
            for(let t=0;t<15;t++) w.tick();
            const slots=view.coverSlots.get(0), peer=view.coverSlots.get(1);
            function matrix({batch,slot}) { const m=new T.Matrix4();batch.getMatrixAt(slot,m);return m; }
            const mesh=slots.find(part=>part.color), color=()=>{const c=new T.Color();mesh.batch.getColorAt(mesh.slot,c);return c;};
            const original=color();
            let tinted=false, shattered, clones=0, hidden=false, activePeer=false, colliders, freed=0;
            for(let f=1;f<=130;f++) {
              w.tick([(f-1)%50===0 ? {releaseShot:true} : {},{}]);
              const changes=w.events.filter(e=>e.type==="coverBreak" || e.type==="coverHit");
              view.events(changes);
              if(changes.length) {
                view.draw(w,1/60,[0]);
                if(changes.some(e=>e.type==="coverHit")) tinted=!color().equals(original);
                if(changes.some(e=>e.type==="coverBreak")) {
                  shattered=view.fx.find(fx=>fx.mesh.children.some(c=>c.name==="mist"));
                  clones=shattered.mesh.children.length;
                  for(const part of shattered.mesh.children) part.material.addEventListener("dispose",()=>freed++);
                  hidden=slots.every(slot=>matrix(slot).determinant()===0);
                  activePeer=peer.every(slot=>matrix(slot).equals(slot.matrix));
                  colliders=view.clip(new T.Vector3(-14,1,-4),new T.Vector3(0,0,1),20);
                  view.events(changes); // duplicate delivery must not spawn a second burst
                }
              }
            }
            const copies=view.fx.length;
            view.updateEffects(w.frame,1,1);
            const detached=!shattered.mesh.parent && !view.fx.includes(shattered);
            const rematch=new Match(data,ids,data.stages.tidal_lock,view);
            view.draw(rematch,1/60,[0]);
            const restored=slots.every(slot=>matrix(slot).equals(slot.matrix)) && color().equals(original) &&
              view.breakableCover.get(0).hp===210;
            const renderer=view.renderer, gl=renderer.getContext();
            gl.finish();
            const backend=renderer.capabilities.isWebGL2, glError=gl.getError();
            const linked=renderer.info.programs.every(p=>gl.getProgramParameter(p.program,gl.LINK_STATUS));
            view.dispose(); // frees any warmed FX material still retained by this view
            return {backend,glError,linked,tinted,hidden,activePeer,colliders,clones,copies,detached,restored,freed};
          } finally {canvas.remove();}
        },legacy);
        assert.deepEqual(result,{backend:!legacy,glError:0,linked:true,tinted:true,hidden:true,activePeer:true,
          colliders:20,clones:3,copies:1,detached:true,restored:true,freed:3});
        assert.deepEqual(errors,[]);
      } finally {await page.close();}
    }
  });
});

test("shield interception protects the screen from five ports; pressure front, rocket and delayed blast damage real terrain",()=>{
  const w=duel(),b=w.f[1];
  b.pos.set(-14,0,2);
  let guarded=false;
  for(let f=1;f<=90;f++) {
    w.tick([f===1 ? {press:["special_shot"]} : {}, f<32 ? {} : {held:{up:true},press:f===32 ? ["shield"] : []}]);
    guarded ||= w.events.some(e=>e.type==="shieldBlock");
  }
  assert.ok(guarded);
  assert.equal(w.terrain.breakableCover.get(0).hp,210);
  for(const [id,hp,hits] of [
    ["meridian",210,[[23,82]]], ["mecha_s",210,[[47,0]]], ["mecha_s",360,[[47,110],[48,0]]],
  ]) {
    const terrain=new ArenaTerrain().setStage({...coast,breakableCover:[[0,hp],[1,hp]]});
    const events=trace(duel(id,terrain),f=>f===1 ? {press:["special_shot"]} : {},65);
    assert.deepEqual(coverTrace(events),hits);
  }
});
