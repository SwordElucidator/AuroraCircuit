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
const coverTrace=(events,index=0)=>events.filter(e=>e.coverIndex===index && (e.type==="coverHit" || e.type==="coverBreak")).map(e=>[e.t,e.hp]);
const rifle=f=>(f-1)%50===0 ? {releaseShot:true} : {};

test("official stages reserve just their two outer stations, with symmetric durability and permanent crossings",()=>{
  for(const stage of [...Object.values(arenas),chernobog]) {
    checkStage(stage,stage.id);
    const t=new ArenaTerrain().setStage(stage);
    assert.equal(t.breakableCover.size,stage.cover.length-2);
    const landmarks=stage.cover.filter((_,i)=>!t.breakableCover.has(i));
    assert.equal(landmarks.length,2);
    assert.ok(landmarks.every(row=>row[5]==="station"));
    assert.equal(landmarks[0][0],-landmarks[1][0]);
    assert.ok([...t.breakableCover.values()].some(c=>c.maxHp>=280));
    assert.ok([...t.breakableCover.values()].some(c=>c.maxHp===210 && stage.cover[c.box.coverIndex][5]==="screen"));
    for(const [index,{hp,maxHp}] of t.breakableCover) {
      const [x,z,,,,kind]=stage.cover[index];
      assert.ok(hp===210 || (hp>=280 && hp<=350));
      if(kind==="screen") assert.equal(hp,210);
      assert.equal(maxHp,hp);
      const opposite=stage.cover.findIndex(row=>row[0]===-x && row[1]===-z);
      assert.equal(t.breakableCover.get(opposite)?.hp,hp);
    }
    const original=t.solids.slice();
    const w={terrain:t,emit:()=>{}};
    for(const box of original) damageCover(w,{},box,10000);
    assert.deepEqual(t.solids,original.filter(box=>box.coverIndex===undefined));
    for(const row of landmarks) assert.ok(t.solids.includes(original[stage.cover.indexOf(row)]));
    for(const deckOrPost of original.slice(stage.cover.length)) assert.ok(t.solids.includes(deckOrPost));
  }
  const {breakableCover,...legacy}=coast;
  checkStage(legacy,legacy.id);assert.equal(new ArenaTerrain().setStage(legacy).breakableCover.size,0);
  for(const invalid of [null,[[0,0]],[[0,10.5]],[[-1,210]],[[999,210]],[[0,20],[0,50]]])
    assert.throws(()=>checkStage({...coast,breakableCover:invalid},coast.id));
  checkStage({...coast,breakableCover:[[1,360]]},coast.id);
});

test("rifle breaks on the third impact; identical input tapes match, shared layout and a new round start intact",()=>{
  const t=new ArenaTerrain().setStage(coast), a=duel("melody",t), b=duel("melody",t);
  const one=trace(a,rifle,205);
  const sample=events=>events.filter(e=>e.type.startsWith("cover")).map(e=>[e.type,e.t,e.coverIndex,e.hp,e.pos.toArray(),e.size.toArray()]);
  assert.deepEqual(coverTrace(one),[[23,140],[73,70],[123,0]]);
  assert.deepEqual(one.filter(e=>e.type==="hit").map(e=>e.t),[190]);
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
    if(id==="melody") assert.deepEqual(coverTrace(events,6),[[66,168],[71,126]]);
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

test("a wall seen from inside contributes half the colour, even with overlapping facade panels",async()=>{
  await capture.withBrowser(async(browser,url)=>{
    const page=await browser.newPage();
    try {
      await page.goto(url);
      const samples=await page.evaluate(async()=>{
        const [T,{registerWallBatch,frameCameraWalls}]=await Promise.all([import("three"),import("/web/camera-walls.js")]);
        return [true,false].map(antialias=>{
          const renderer=new T.WebGLRenderer({antialias,alpha:false});
          renderer.setSize(32,32);renderer.setClearColor(0x0000ff);
          const gl=renderer.getContext(), scene=new T.Scene(), lens=new T.PerspectiveCamera(46,1,.1,100);
          const wall={box:new T.Box3(new T.Vector3(-2,-2,-2),new T.Vector3(2,2,2)),slots:[],level:0};
          const panels=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({color:0xff0000}),2);
          panels.setMatrixAt(0,new T.Matrix4().makeScale(4,4,4));
          panels.setMatrixAt(1,new T.Matrix4().makeScale(3.8,3.8,3.8));
          registerWallBatch(panels,[wall,wall],gl.getContextAttributes().antialias);
          scene.add(panels);
          function colour() {
            renderer.render(scene,lens);
            const pixels=new Uint8Array(16*16*4);
            gl.readPixels(8,8,16,16,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
            let red=0,blue=0;
            for(let i=0;i<pixels.length;i+=4){red+=pixels[i];blue+=pixels[i+2];}
            return [red/256,blue/256];
          }
          const seat={}, pilot={pos:new T.Vector3(0,-1,-5)}, enemy={pos:new T.Vector3(0,-1,-10)};
          frameCameraWalls([wall],seat,lens,pilot,enemy,1);
          const inside=colour();
          lens.position.z=5;
          frameCameraWalls([wall],seat,lens,null,null,2);
          const outside=colour();
          panels.dispose();panels.geometry.dispose();panels.material.dispose();renderer.dispose();
          return {inside,outside};
        });
      });
      for (const {inside,outside} of samples) {
        assert.ok(inside.every(channel=>channel>=110 && channel<=145),JSON.stringify(inside));
        assert.deepEqual(outside,[255,0]);
      }
    } finally {await page.close();}
  });
});

test("both WebGL backends remove building fittings, lights and occluders, batch simultaneous collapses and restore",async()=>{
  await capture.withBrowser(async(browser,url)=>{
    for(const legacy of [false,true]) {
      const page=await browser.newPage({viewport:{width:640,height:360}});
      const errors=[];
      page.on("pageerror",err=>errors.push(err.message));
      page.on("console",msg=>{if(msg.type()==="error") errors.push(msg.text());});
      try {
        await page.goto(url);
        const results=await page.evaluate(async legacy=>{
          const [{View},{Match,prepare},T,{damageCover},{packInput,unpackInput}]=await Promise.all([
            import("/web/view.js"),import("/web/combat.js"),import("three"),import("/web/cover-damage.js"),
            import("/web/room-wire.js"),
          ]);
          const {loadOfficialPackages,mountPackages}=await import("/web/fighter-packages.js");
          const {stagesIn}=await import("/web/stage-packages.js");
          const read=async path=>(await fetch(path)).json();
          const packages=await loadOfficialPackages(read);
          mountPackages(packages);
          const data=prepare({...await read("/assets/game-data.json"),stages:stagesIn(packages)});
          const canvas=document.body.appendChild(document.createElement("canvas"));
          canvas.style.cssText="width:640px;height:360px";
          if(legacy) {
            const get=canvas.getContext.bind(canvas);
            canvas.getContext=(type,...args)=>type==="webgl2" ? null : get(type,...args);
          }
          const view=new View(canvas), ids=["melody","melody"], results=[];
          const matrix=({batch,slot})=>{const m=new T.Matrix4();batch.getMatrixAt(slot,m);return m;};
          try {
            for(const id of [...Object.keys(data.stages),"tidal_lock"]) {
              await view.load(data,ids,id);
              const w=new Match(data,ids,data.stages[id],view), [a,b]=w.f;
              if(!w.terrain.breakableCover.size) {
                const solids=w.terrain.solids.slice();
                for(const box of solids) damageCover(w,a,box,1000);
                view.events(w.events);view.draw(w,1/60,[0]);
                if(!solids.length || solids.some(box=>!w.terrain.solids.includes(box)) || view.renderer.getContext().getError()!==0)
                  throw Error("Permanent stage cover failed: "+id);
                continue;
              }
              const [index,station]=[...w.terrain.breakableCover].find(([i])=>w.stage.cover[i][5]==="station");
              const {box,maxHp}=station, center=box.getCenter(new T.Vector3()),length=box.max.z-box.min.z+8;
              a.pos.set(center.x,0,box.min.z-4);b.pos.set(center.x,0,box.max.z+4);
              const remote=new Match(data,ids,data.stages[id]);
              remote.f.forEach((pilot,i)=>pilot.pos.copy(w.f[i].pos));
              const origin=a.pos.clone().setY(1),dir=new T.Vector3(0,0,1);
              const draw=()=>view.draw(w,1/60,[0]);
              draw();
              const slots=view.coverSlots.get(index),peer=view.coverSlots.get(index+1);
              const owned=new Set();
              view.environment.traverse(batch=>{
                for (const wall of batch.userData.cameraWalls ?? []) if(wall) owned.add(wall);
              });
              const wall=view.cameraWalls[index];
              const fadedFittings=wall.level===.5 && slots.every(({batch,slot})=>
                batch.geometry.getAttribute("cameraWallFade")?.getX(slot)===wall.level);
              const allWallsDrawn=view.cameraWalls.every(wall=>owned.has(wall));
              const seamsOnBothFaces=[...w.terrain.breakableCover].every(([i,{box}])=>{
                const axis=box.max.x-box.min.x>=box.max.z-box.min.z ? "z" : "x";
                const seams=view.coverSlots.get(i).filter(s=>s.color?.getHex()===0xffad41)
                  .map(s=>new T.Vector3().setFromMatrixPosition(s.matrix)[axis]);
                return [box.min[axis],box.max[axis]].every(face=>seams.filter(p=>Math.abs(p-face)<.001).length>=3);
              });
              const original=slots.find(s=>s.color);
              const tint=()=>{const c=new T.Color();original.batch.getColorAt(original.slot,c);return c;};
              const rubble=view.coverDebris, depthSlots=slots.filter(s=>s.batch.material.colorWrite===false);
              let tinted=false,breaks=0,shadowDirty=false,liveShots=0;
              // Test the actual input, gun, hit positions, event delivery and scene renderer.
              let synced=true;
              const coverEvents=world=>world.events.filter(e=>e.coverIndex===index)
                .map(e=>[world.frame,e.type,e.hp,e.pos.toArray(),e.size.toArray()]);
              for(let f=0;f<300 && station.hp;f++){
                const input=f%50===0?{releaseShot:true}:{};
                w.tick([input,{}]);remote.tick([unpackInput(packInput(input)),{}]);
                synced &&= remote.terrain.breakableCover.get(index).hp===station.hp &&
                  JSON.stringify(coverEvents(w))===JSON.stringify(coverEvents(remote));
                const changes=w.events.filter(e=>e.type==="coverBreak" || e.type==="coverHit");
                view.events(changes);
                if(changes.length){
                  liveShots++;
                  if(station.hp) tinted ||= !tint().equals(original.color);
                  else {
                    breaks++;shadowDirty=view.sun.shadow.needsUpdate;
                    view.events(changes); // a replayed break must not duplicate debris
                  }
                  draw();
                }
              }
              const hidden=slots.every(s=>matrix(s).determinant()===0);
              const otherIntact=peer.every(s=>matrix(s).equals(s.matrix));
              // Scan the real scene independently of the registration map for orphan fittings.
              const visibleFittings=[];
              function inspect(environment,boxes) {
                environment.traverse(node=>{
                  if(node.isPointLight && boxes.some(box=>box.distanceToPoint(node.position)<1.1))
                    visibleFittings.push("pointLight");
                  if(!node.isInstancedMesh) return;
                  for(let i=0;i<node.count;i++){
                    const m=matrix({batch:node,slot:i}),p=new T.Vector3().setFromMatrixPosition(m);
                    if(m.determinant()!==0 && boxes.some(box=>box.containsPoint(p)))
                      visibleFittings.push([node.userData.shape,...p.toArray()]);
                  }
                });
              }
              inspect(view.environment,[box]);
              const single=rubble.rubble.count, released=view.clip(origin,dir,length)===length;
              w.events.length=0;
              for(const c of w.terrain.breakableCover.values()) damageCover(w,a,c.box,c.maxHp);
              view.events(w.events);draw();
              inspect(view.environment,[...w.terrain.breakableCover.values()].map(c=>c.box));
              const full=rubble.rubble.count,clouds=rubble.dust.count;
              const sameBatches=view.coverDebris===rubble && rubble.children.length===2;
              const counters=[0,0];
              rubble.children.forEach((m,i)=>{m.onBeforeRender=()=>counters[i]++;});
              draw();
              view.updateEffects(w.frame,1,1);
              const expired=!rubble.visible && rubble.dust.count===0 && rubble.rubble.count===0;
              const rematch=new Match(data,ids,data.stages[id],view);
              view.draw(rematch,1/60,[0]);
              const restored=slots.every(s=>matrix(s).equals(s.matrix)) && tint().equals(original.color) &&
                [...view.breakableCover.values()].every(c=>c.hp===c.maxHp) && view.clip(origin,dir,length)<length;
              const gl=view.renderer.getContext();gl.finish();
              const freed={geometry:0,material:0,batch:0};
              rubble.children.forEach(m=>{
                m.addEventListener("dispose",()=>freed.batch++);
                m.geometry.addEventListener("dispose",()=>freed.geometry++);
                m.material.addEventListener("dispose",()=>freed.material++);
              });
              results.push({id,backend:view.renderer.capabilities.isWebGL2,glError:gl.getError(),
                shots:liveShots,expectedShots:Math.ceil(maxHp/70),breaks,tinted,hidden,otherIntact,depth:depthSlots.length,
                shadowDirty,visibleFittings,single,full,clouds,counters,capacity:view.breakableCover.size,
                released,sameBatches,expired,restored,synced,seamsOnBothFaces,fadedFittings,allWallsDrawn,freed});
            }
            return results;
          } finally {view.dispose();canvas.remove();}
        },legacy);
        for(const r of results){
          assert.equal(r.backend,!legacy);assert.equal(r.glError,0);assert.deepEqual(r.visibleFittings,[],r.id);
          assert.equal(r.breaks,1);assert.equal(r.shots,r.expectedShots);assert.ok(r.single>0);
          assert.equal(r.full,r.single*r.capacity);assert.equal(r.clouds,r.capacity);
          assert.deepEqual(r.counters,[1,1]);assert.equal(r.depth,legacy?0:2);
          assert.ok(r.tinted && r.hidden && r.otherIntact && r.shadowDirty && r.released && r.restored &&
            r.sameBatches && r.expired && r.synced && r.seamsOnBothFaces && r.fadedFittings && r.allWallsDrawn,JSON.stringify(r));
          assert.deepEqual(r.freed,{geometry:2,material:2,batch:2});
        }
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
