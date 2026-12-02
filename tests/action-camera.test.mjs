import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Box3, BoxGeometry, Euler, InstancedMesh, MeshBasicMaterial, PerspectiveCamera, Vector2, Vector3} from "three";
import {frameCameraWalls, registerWallBatch} from "../web/camera-walls.js";
import {cameraProfiles} from "../web/action-camera.js";
import {Match, prepare, redReticle, v} from "../web/combat.js";
import {Cpu} from "../web/ai.js";
import {FighterMotion} from "../web/fighter-motion.js";
import {torsoDrop} from "../web/impact-timing.js";
import {buildImpact, triggerImpact, applyImpactKick} from "../web/hit-impact.js";
import {View} from "../web/view.js";
import {preferences, save} from "../web/input.js";

const data = prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));
const stage = {radius:48, P1Spawn:[0,0,0], EnemySpawn:[0,0,2.4]};
const chest = a => a.pos.clone().add(v(0,1,0));
function viewport(ids,arena=stage) {
  const world = new Match(data,ids,arena);
  const seats = ids.map((_,slot) => ({slot,camera:new PerspectiveCamera(46,1,.12,650),
    heading:v(),look:v(),mobilityLens:new Vector2()}));
  let lens;
  const view = Object.assign(Object.create(View.prototype), {
    reducedMotion:{matches:false}, cameras:seats, solids:[], renderCamera:seats[0].camera.clone(),
    models:ids.map(() => ({impact:buildImpact()})), renderer:{render:(_,camera) => {lens=camera;}},
  });
  function draw(slot=0, snap=false, width=640, actors=world.f, dt=1/60) {
    const a = actors[slot];
    const reticle = view.drawPerspective(seats[slot],a,actors[a.opponent.slot],dt,world.frame,width,360,snap,actors);
    return {lens, c:seats[slot].actionCam, reticle};
  }
  return {world, a:world.f[0], b:world.f[1], seats, view, draw};
}
function assertChase(f, slot=0, snap=true, actors=f.world.f) {
  const {c,lens} = f.draw(slot,snap,320,actors);
  assert.equal(c.mode,null);
  assert.equal(c.weight,0);
  assert.equal(lens,f.view.cameraFor(slot));
}
function recordComboContact(a, b) {
  b.combo=2;
  a.frame=a.move.startup_ticks;
  a.struckAt.set(b.slot,a.frame);
}
function inside(ndc) {
  for (const n of ndc.toArray()) assert.ok(Math.abs(n)<1, "Outside the frustum: "+ndc.toArray());
}
function onLockAxis(reticle) {
  inLockWindow(reticle);
  close(reticle.x, 0);
}
function inLockWindow(reticle, maxX=.30) {
  inside(reticle);
  assert.ok(Math.abs(reticle.x) <= maxX && reticle.y >= -.65 && reticle.y <= .8,
    "Lock drift: "+reticle.toArray());
}
function close(a,b,eps=1e-8) { assert.ok(Math.abs(a-b)<eps, a+" vs "+b); }

test("a respawning pilot or locked target gets a fresh chase camera for exactly the first frame", () => {
  const ids=["dual_k","rin","melody","caster_a"];
  for (const [seat,width,locked,drawCountdown,fallenSlot] of [
    [0,640,true,true,0], [0,640,false,true,0], [2,280,true,false,0], [0,640,true,true,1], [2,280,true,false,1],
  ]) {
    const live=viewport(ids), fresh=viewport(ids);
    const {world,a,b}=live;
    a.opponent=b; a.lock=locked;
    a.pos.set(27,0,-24); b.pos.set(18,0,5);
    function render(f,snap=false,dt=1/60) {
      const state=f.seats[seat];
      const reticle=f.view.drawPerspective(state,a,b,dt,world.frame,width,360,snap,world.f);
      return {pose:f.view.listenerFor(seat).matrixWorld.toArray(),fov:state.camera.fov,reticle};
    }
    function compare(actual,expected) {
      actual.pose.forEach((x,i)=>close(x,expected.pose[i]));
      close(actual.fov,expected.fov);
      close(actual.reticle.distanceTo(expected.reticle),0);
    }
    render(live,true);
    const fallen=world.f[fallenSlot];
    fallen.hp=0; world.tick();
    assert.ok(fallen.dead && world.events.some(e=>e.type==="ko"));
    while (fallen.dead) {
      if (drawCountdown) render(live);
      world.tick();
    }
    assert.ok(world.events.some(e=>e.type==="respawn") && fallen.pos.equals(fallen.spawn));
    // A teammate can watch this pilot, and a slow display can miss the full countdown.
    compare(render(live,false,0),render(fresh,true,0));
    b.pos.set(-14,8,-9); a.pos.x+=1;
    compare(render(live),render(fresh));
  }
});

test("an opponent respawning leaves an unlocked seat's existing follow motion intact", () => {
  const live=viewport(["dual_k","rin"]), control=viewport(["dual_k","rin"]);
  live.b.dead=1;
  for (const f of [live,control]) {
    f.a.lock=false;
    f.draw(0,true);
    f.a.pos.x+=4;
  }
  live.world.tick(); control.world.tick();
  assert.ok(live.world.events.some(e=>e.type==="respawn"));
  const actual=live.draw().lens, expected=control.draw().lens;
  close(actual.position.distanceTo(expected.position),0);
  close(Math.abs(actual.quaternion.dot(expected.quaternion)),1);
});

test("the solo render pass supplies the HUD radar during windup and recovery", () => {
  const { b, seats, draw } = viewport(["caster_a", "yura"]);
  draw(0, true);
  assert.deepEqual(seats[0].attackAlerts, [1, 0, 0, 0]);
  assert.ok(b.begin("main_shot"));
  draw();
  assert.deepEqual(seats[0].attackAlerts, [2, 0, 0, 0]);
  b.frame = b.move.startup_ticks + b.move.active_ticks;
  draw();
  assert.deepEqual(seats[0].attackAlerts, [1, 0, 0, 0]);
});

test("Mareel's locked summon clears the wing above the near opponent in both seat widths", () => {
  for (const width of [640,240]) {
    const {a,b,draw,view}=viewport(["knight_x","rin"]);
    b.pos.copy(a.pos).z+=4;
    a.lock=true;
    draw(0,true,width);
    a.awaken();
    assert.ok(a.begin("ultimate"));
    const settled=()=>{
      let shot;
      for (let i=0;i<60;i++) shot=draw(0,false,width);
      return shot.lens.position.clone();
    };
    view.actionCameraEnabled=false;
    const base=settled();
    view.actionCameraEnabled=true;
    const eye=settled();
    assert.ok(eye.y>base.y+1.7 && Math.abs(eye.x-base.x)>2.2);
    const subject=chest(b).project(draw(0,false,width).lens);
    assert.ok(Math.abs(subject.x)<.3 && Math.abs(subject.y)<.3);
    view.reducedMotion.matches=true;
    assert.ok(settled().distanceTo(base)<.01);
  }
});

test("Awakening skills retain their two authored beats when the camera is free", () => {
  const forms = Object.keys(data.roster).filter(id => id !== "mecha_s").concat("mecha_s_human","mecha_s_mecha");
  assert.deepEqual(Object.keys(cameraProfiles).sort(),forms.sort());
  assert.equal(new Set(Object.values(cameraProfiles).map(p=>JSON.stringify(p))).size,16);
  for (const form of forms) {
    const {a,b,draw,world} = viewport([form.startsWith("mecha_s_") ? "mecha_s" : form,"chloe"]);
    if (form === "mecha_s_mecha") a.transform(true);
    const targetCast = form==="eleanor" || form==="suzune";
    a.lock=targetCast;
    a.awaken();
    assert.ok(a.begin("ultimate"));
    a.frame = Math.min(15,a.move.startup_ticks-1);
    const {lens,c} = draw(0,true);
    if (targetCast) {
      assert.equal(c.mode,null,form+" waits for its own confirmed cast");
      const beats=new Set();
      for (let i=0;i<110;i++) {
        world.tick();
        const shot=draw(0,true);
        const cast = a.eclipseCast ?? a.encoreCast;
        if (a.move?.ultimateName && a.lock) {
          onLockAxis(shot.reticle);
          assert.equal(shot.c.mode,null);
          if (cast.beat) beats.add(cast.beat);
          continue;
        }
        if (shot.c.mode!=="finisherCutin") continue;
        beats.add(shot.c.beat);
        inside(chest(a).project(shot.lens));
        if (shot.c.beat===2) inside(chest(b).project(shot.lens));
        assert.equal(shot.c.beat===1,shot.lens.fov<=36);
      }
      assert.deepEqual([...beats],[1,2]);
      continue;
    }
    assert.equal(c.mode,"finisherCutin",form);
    assert.equal(c.beat,1); assert.ok(lens.fov >= 34 && lens.fov <= 36);
    inside(chest(a).project(lens));
    const hero = lens.position.clone(), first = a.move;
    a.frame = first.startup_ticks;
    for (let i=0;i<25;i++) draw();
    assert.equal(c.beat,2);
    assert.ok(lens.position.distanceTo(hero)>1 && lens.fov>40 && lens.fov<=44);
    inside(chest(a).project(lens)); inside(chest(b).project(lens));
    if (first.nextStage) {
      a.startMove(first.nextStage,a.axis,b,true);
      draw();
      assert.equal(c.beat,2,form+" stage transition");
    }
  }
});

test("Volta's locked rush orbits on confirmed hits and dips on the last strike", () => {
  const {a,b,draw} = viewport(["dual_k","rin"]);
  const rush = a.kit.special_melee.onHitRush;
  a.startMove(a.kit.special_melee,a.axis,b);
  assert.equal(draw(0,true).c.weight,0);
  a.startMove(rush,a.axis,b,true);
  assert.equal(draw(0,true).c.mode,"rushOrbit","confirmed opener grants the entry shot");
  a.frame=rush.startup_ticks+1;
  assert.equal(draw(0,true).c.weight,0,"active rush needs a current contact");
  recordComboContact(a,b);
  const {c} = draw(0,true);
  const startYaw=c.yaw, startRadius=c.radius, startY=c.eye.y;
  a.struckAt.set(b.slot,a.frame); b.combo=8;
  draw(0,true);
  assert.ok(c.radius<startRadius-.4,"confirmed hits tighten the shot on the same animation frame");
  a.frame += rush.active_ticks-1; a.stop=8;
  const {lens}=draw(0,true);
  assert.equal(c.mode,"rushOrbit"); assert.ok(Math.abs(c.yaw-startYaw)>1);
  assert.ok(c.radius < startRadius-1 && c.eye.y < startY-.45);
  const aim=c.center.clone().project(lens);
  close(aim.x,0); close(aim.y,0);
  const held = c.eye.clone();
  for (let i=0;i<6;i++) { a.stop--; draw(); assert.ok(held.distanceTo(c.eye)<1e-8); }
  for (const move of [a.kit.melee,a.kit.melee_2]) {
    a.startMove(move,a.axis,b); a.frame=move.startup_ticks;
    assert.equal(draw(0,true).c.weight,0);
    recordComboContact(a,b); assert.equal(draw(0,true).c.mode,"rushOrbit");
  }
  const yura=viewport(["yura","dual_k"]);
  for (let m=yura.a.kit.special_melee; m; m=m.nextStage) {
    yura.a.startMove(m,yura.a.axis,yura.b);
    assertChase(yura); yura.a.frame=m.startup_ticks; assertChase(yura);
    recordComboContact(yura.a,yura.b); assert.equal(yura.draw(0,true).c.mode,"rushOrbit");
  }
});

test("a full whiff never leaves chase, including the active rush path and the Horizon sweep", () => {
  for (const [id,keys] of [
    ["dual_k",["special_melee","melee","melee_2"]], ["chloe",["special_melee"]],
    ["yura",["special_melee"]], ["knight_x",["melee_3"]],
  ]) for (const key of keys) {
    const f=viewport([id,"rin"]), {world,a,b}=f;
    a.pos.set(-40,0,0); b.pos.set(40,0,0); a.face.set(1,0,0);
    assert.ok(a.begin(key));
    for (let tick=0;a.move && tick<180;tick++) {
      world.tick();
      assertChase(f,0,false);
      assertChase(f,1,false);
    }
    assert.equal(a.move,null);
    assert.equal(a.hitCount,0);
  }
});

test("the actual twin-rush transition transfers its opener confirmation to the attacking seat", () => {
  const f=viewport(["dual_k","rin"]), {world,a,b}=f;
  const opener=a.kit.special_melee;
  a.begin("special_melee");
  for (let tick=0;a.move===opener && tick<80;tick++) {
    assertChase(f);
    world.tick();
  }
  assert.equal(a.move,opener.onHitRush);
  assert.equal(a.canceledMove,opener);
  assert.ok(a.struckAt.has(b.slot));
  assert.equal(f.draw(0,false).c.mode,"rushOrbit");
  const defender=f.draw(1,false,320);
  assert.equal(defender.c.mode,null);
  assert.equal(defender.c.weight,0);
  assert.deepEqual(defender.lens.matrixWorld.elements,f.seats[1].camera.matrixWorld.elements);
});

test("close-ups ease in at twelve per second and cap their fully blended bank", () => {
  const f=viewport(["mecha_s","dual_k"]), {a,b,draw}=f;
  a.transform(true);
  a.begin("melee_3"); recordComboContact(a,b);
  close(draw().c.weight,1-Math.exp(-12/60));
  close(Math.abs(draw(0,true).c.roll),3.5*Math.PI/180);
});

test("contact evidence expires on its own clock and a different attacker, move or delivery cannot confirm", () => {
  const f=viewport(["yura","rin"]), {world,a,b,draw,view}=f;
  a.begin("special_melee"); a.frame=a.move.startup_ticks+15;
  const fx=view.models[b.slot].impact;
  const hit={attacker:a,move:a.move,kind:"heavy",direction:v(0,0,1),pos:b.pos,delivery:"contact"};
  triggerImpact(fx,hit,0);
  world.frame=13;
  assert.equal(draw(0,true).c.mode,"rushOrbit");
  for (const [key,value] of [["delivery","shot"],["attackerSlot",b.slot],["move",a.kit.melee],["frame",14]]) {
    const original=fx[key]; fx[key]=value; assertChase(f); fx[key]=original;
  }
  world.frame=14; assertChase(f);
  a.struckAt.set(b.slot,a.frame-12);
  assert.equal(draw(0,true).c.mode,"rushOrbit");
  a.frame++; assertChase(f);
  a.stop=1; assert.equal(draw(0,true).c.mode,"rushOrbit");
});

test("heavy slashes, final directional beats and confirmed contact knockdowns use clash framing", () => {
  for (const [id,key] of [["polearm_z","special_melee"],["knight_x","special_melee"],["pyro_f","special_melee"],
    ["chloe","special_melee"],["rin","charge_shot"],["rin","special_melee"],["mecha_s","special_melee"]]) {
    const f=viewport([id,"dual_k"]), {a,b,draw}=f;
    if (id === "mecha_s") a.transform(true);
    a.lock=false;
    a.begin(key); assertChase(f);
    a.frame=a.move.startup_ticks; assertChase(f);
    recordComboContact(a,b);
    assert.equal(draw(0,true).c.mode,"clashCloseup",id+" "+key);
  }
  const {a,b,draw,view,world} = viewport(["pyro_f","dual_k"]);
  for (const move of [a.kit.melee_3,a.kit.melee.branches.finish]) {
    a.startMove(move,a.axis,b); recordComboContact(a,b); const {c,lens}=draw(0,true);
    assert.equal(c.mode,"clashCloseup"); assert.ok(lens.fov>=36 && lens.fov<=39);
  }
  a.startMove(a.kit.melee,a.axis,b); a.frame=a.move.startup_ticks; a.stop=5;
  const fx=view.models[b.slot].impact;
  const hit={attacker:a,move:a.move,delivery:"contact",kind:"knockdown",direction:v(0,0,1),pos:b.pos};
  triggerImpact(fx,hit,world.frame);
  assert.equal(draw(0,true).c.mode,"clashCloseup");
  fx.attackerSlot=3;
  assert.equal(draw(0,true).c.weight,0);
});

test("Long Yan's counter, Eleanor's ward and Yura's shield snap only upon confirmation, then follow the riposte", () => {
  for (const id of ["polearm_z","eleanor","yura"]) {
    const {a,b,draw} = viewport([id,"dual_k"]); a.lock=false; a.begin("sub_shot");
    a.time=120; a.frame=a.move.startup_ticks+1;
    assert.equal(draw(0,true).c.weight,0);
    if (id === "polearm_z") a.riposteAt=a.time;
    else a.wardLocalAt=a.time;
    const {c,lens}=draw(0,true);
    assert.equal(c.mode,"parrySnap"); assert.ok(lens.fov>=34 && lens.fov<=36);
    const start = c.center.clone(), yaw = c.yaw;
    a.time+=10; a.frame+=10;
    draw(0,true);
    assert.ok(c.center.distanceTo(start)>.6 && Math.abs(c.yaw-yaw)>.7);
    a.time+=9;
    assert.equal(draw(0,true).c.mode,null);
    if (id === "yura") {
      a.struckAt.set(b.slot,a.frame); assert.equal(draw(0,true).c.mode,"parrySnap");
    }
  }
});

test("Lily's equip and revert have a bounded hero shot that releases on interrupt", () => {
  const {a,draw}=viewport(["mecha_s","dual_k"]);
  a.lock=false;
  for (const armored of [false,true]) {
    if (armored) a.transform(true);
    a.stun=0; assert.ok(a.begin("sub_shot"));
    const {lens,c}=draw(0,true); assert.equal(c.mode,"transformHero"); close(lens.fov,36);
    assert.ok(c.radius>=2.6 && c.radius<=3.2);
    a.stun=4; draw(); assert.equal(c.mode,null); assert.ok(c.weight<1);
    a.move=null;
  }
});

test("ordinary and directional melee keep the first hit centered and pull in on a confirmed combo", () => {
  const {a,b,draw,seats}=viewport(["knight_x","dual_k"]);
  for (const m of [a.kit.melee,a.kit.melee_2,...["front","back","left","right"].map(key=>a.kit.melee.branches[key])]) {
    if (m.chainStep && m.chainStep===m.chainLength) continue;
    a.startMove(m,a.axis,b); a.stop=0; a.frame=m.startup_ticks;
    assert.equal(draw(0,true).lens,seats[0].camera);
    a.struckAt.set(b.slot,a.frame); a.stop=6; b.combo=1;
    const first=draw(0,true);
    onLockAxis(first.reticle); assert.equal(first.c.mode,null);
    b.combo=2;
    const {lens,c}=draw(0,true); assert.equal(c.mode,"heavyStrikeFollow"); close(lens.fov,43);
    const ratio=lens.position.distanceTo(c.center)/seats[0].camera.position.distanceTo(c.center);
    assert.ok(ratio>.78 && ratio<.86);
  }
  a.startMove(a.kit.main_shot,a.axis,b); assert.equal(draw(0,true).c.weight,0);
});

test("each control camera follows its original axes while its lens renders the action and projects the reticle", () => {
  const on=viewport(["knight_x","dual_k"]), off=viewport(["knight_x","dual_k"]);
  off.view.setActionCamera(false);
  for (const f of [on,off]) { f.a.begin("melee_3"); recordComboContact(f.a,f.b); f.a.stop=8; }
  for (let i=0;i<18;i++) {
    for (const f of [on,off]) { f.a.pos.x+=.02; f.b.pos.z-=.012; }
    const shot=on.draw(0,i===0,320); off.draw(0,i===0,320);
    const control=on.view.cameraFor(0), reference=off.view.cameraFor(0);
    assert.deepEqual(control.matrixWorld.elements,reference.matrixWorld.elements);
    assert.deepEqual(control.projectionMatrix.elements,reference.projectionMatrix.elements);
    assert.notEqual(shot.lens,control);
    assert.ok(control.position.distanceTo(shot.lens.position)>2);
    inside(shot.reticle);
    assert.ok(chest(on.b).project(shot.lens).distanceTo(shot.reticle)<1e-9);
  }
});

test("impact kick uses the cinematic view matrix and layers on top of the shot", () => {
  const {a,b,draw,view,world}=viewport(["knight_x","dual_k"]);
  a.begin("melee_3"); recordComboContact(a,b);
  const before=draw(0,true).lens.clone(), fx=view.models[b.slot].impact;
  triggerImpact(fx,{attacker:a,move:a.move,kind:"heavy",direction:v(.5,0,.8),pos:b.pos,delivery:"contact"},world.frame);
  applyImpactKick(before,fx,world.frame); before.updateMatrixWorld();
  const {lens,reticle}=draw();
  assert.ok(lens.position.distanceTo(before.position)<1e-8);
  close(1-Math.abs(lens.quaternion.dot(before.quaternion)),0);
  assert.ok(chest(b).project(before).distanceTo(reticle)<1e-8);
});

test("reduced motion, the persisted switch and a perspective snap immediately discard the previous seat blend", () => {
  const {a,b,draw,view,seats}=viewport(["dual_k","pyro_f"]);
  a.begin("melee_3"); recordComboContact(a,b);
  const {c}=draw(0,true);
  assert.equal(c.weight,1);
  view.reducedMotion.matches=true;
  assert.equal(draw().lens,view.cameraFor(0)); assert.equal(c.weight,0);
  view.reducedMotion.matches=false;
  assert.ok(draw().c.weight>0);
  view.setActionCamera(false);
  assert.equal(c.weight,0); assert.equal(c.mode,null);
  assert.equal(draw().lens,view.cameraFor(0));
  view.setActionCamera(true); draw();
  a.move=null;
  const ret=view.drawPerspective(seats[0],b,a,1/60,0,640,360,true);
  assert.equal(c.weight,0);
  assert.ok(ret.distanceTo(chest(a).project(seats[0].camera))<1e-8);
});

test("camera preference defaults on, round-trips false and ignores malformed stored values", () => {
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  let stored="{}";
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{
    getItem:()=>stored, setItem:(_,value)=>{stored=value;},
  }});
  try {
    const cfg=preferences(); assert.equal(cfg.actionCamera,true);
    cfg.actionCamera=false; save(cfg); assert.equal(preferences().actionCamera,false);
    stored='{"actionCamera":"false"}'; assert.equal(preferences().actionCamera,true);
  } finally {
    if (descriptor) Object.defineProperty(globalThis,"localStorage",descriptor);
    else delete globalThis.localStorage;
  }
});

test("a free action shot mirrors or clips at a wall while a locked strike keeps its authored shot", () => {
  const {a,draw,view,b}=viewport(["knight_x","dual_k"]); a.begin("melee_3"); recordComboContact(a,b);
  const locked=draw(0,true).lens.position.clone();
  a.lock=false;
  const initial=draw(0,true).lens.position.clone();
  const wall=sign=>sign>0 ? new Box3(v(.82,-10,-20),v(1.02,10,20))
    : new Box3(v(-1.02,-10,-20),v(-.82,10,20));
  view.solids.push(wall(Math.sign(initial.x)));
  const mirrored=draw(0,true).lens.position.clone();
  close(mirrored.x,-initial.x); close(mirrored.z,initial.z);
  view.solids.push(wall(-Math.sign(initial.x)));
  const clipped=draw(0,true).lens.position;
  assert.ok(Math.abs(clipped.x)<.82 && Math.abs(clipped.x)>.4);
  a.lock=true;
  close(draw(0,true).lens.position.distanceTo(locked),0);
  view.solids.length=0; view.floorBase=1; a.pos.y=.1; b.pos.y=.2;
  assert.ok(draw(0,true).lens.position.y>=1.55);
  a.pos.y=b.pos.y=8; assert.ok(draw(0,true).lens.position.y>=8.55);
});

test("a red lock tracks the same path in the open and across cover, including on the first camera frame", () => {
  for (const [style, reduced] of [["steady",false],["light",false],["arcade",false],["steady",true]]) {
    const open = viewport(["dual_k","rin"]), cover = viewport(["dual_k","rin"]);
    const wall = new Box3(v(-30,-1,3), v(30,16,4));
    for (const f of [open, cover]) {
      f.view.motionStyle = style;
      f.view.reducedMotion.matches = reduced;
      f.a.face.set(1,0,0);
    }
    cover.view.solids.push(wall);
    for (let i = 0; i < 70; i++) {
      if (i === 25) cover.view.solids.pop();
      if (i === 40) cover.view.solids.push(wall);
      for (const {a,b} of [open,cover]) {
        a.pos.set(.03*i, 2*Math.sin(i/20), 0);
        b.pos.set(8*Math.sin(i/21), 4+2*Math.cos(i/14), 15);
      }
      assert.ok(redReticle(cover.a,cover.b));
      const ref = open.draw(0,i===0,320), shot = cover.draw(0,i===0,320);
      assert.ok(shot.lens.position.z < 3);
      close(shot.lens.position.distanceTo(ref.lens.position),0);
      close(Math.abs(shot.lens.quaternion.dot(ref.lens.quaternion)),1);
      close(shot.lens.fov,ref.lens.fov);
      close(shot.reticle.distanceTo(ref.reticle),0);
      if (i===0) onLockAxis(shot.reticle); else inLockWindow(shot.reticle);
    }
  }
});

test("a melee stagger holds the victim's view through crossups", () => {
  for (const [style,reduced] of [["steady",false],["light",false],["arcade",false],["steady",true]]) {
    const {a,b,world,view,draw} = viewport(["caster_a","dual_k","rin","knight_x"]);
    view.motionStyle = style;
    view.reducedMotion.matches = reduced;
    a.opponent = b;
    b.pos.set(0,0,2);
    const first = draw(0,true,320).lens;
    const rotation = first.quaternion.clone(), eye = first.position.clone().sub(a.pos);
    assert.ok(world.hit(b,a,b.kit.melee,"contact") && a.stun && a.stop);
    for (let i=0; i<18; i++) {
      a.pos.set(i*.04,i*.06,0);
      b.pos.copy(a.pos).add(v(0,i%2 ? 8 : -6,i%2 ? -3 : 3));
      const {lens,reticle} = draw(0,false,320);
      close(lens.position.clone().sub(a.pos).distanceTo(eye),0);
      close(Math.abs(lens.quaternion.dot(rotation)),1);
      close(reticle.distanceTo(chest(a.opponent).project(lens)),0);
      inside(chest(a).project(lens));
      draw(1,i===0,320); // Rendering another seat cannot replace the victim's history.
      world.tick();
    }
  }
});

test("Noel's K stays level on a hit or whiff, and only a confirmed melee follow-up cuts away", () => {
  for (const outcome of ["hit","evaded","follow-up"]) {
    const {a,b,view,world,draw}=viewport(["noel","dual_k"]);
    view.motionStyle="arcade";
    b.pos.set(.5,0,7.1);
    let spinHits=0, meleeHits=0, cinematic=false, started=false;
    for (let i=0; i<110; i++) {
      const input=i===16 ? {press:["special_shot"]} : {held:{melee:outcome==="follow-up" && spinHits>0 && !meleeHits}};
      const dodge=outcome==="evaded" && i>=18 && i<45 ? {x:1,press:i===20 ? ["step"] : []} : {};
      world.tick([input,dodge]);
      for (const e of world.events.filter(e=>e.type==="hit")) {
        triggerImpact(view.models[e.a.slot].impact,e,e.frame);
        if (e.attacker===a && e.move.variant==="saberSpin") spinHits++;
        if (e.attacker===a && e.move.move_id==="melee") meleeHits++;
      }
      started ||= a.move?.variant==="saberSpin";
      const {lens,c,reticle}=draw(0,i===0);
      if (c.mode) {
        assert.ok(outcome==="follow-up" && meleeHits>0 && a.move?.move_id==="melee");
        cinematic=true;
      } else if (redReticle(a,b)) {
        inLockWindow(reticle);
        close(new Euler().setFromQuaternion(lens.quaternion,"YXZ").z,0);
      }
    }
    assert.ok(started);
    assert.equal(spinHits,outcome==="evaded" ? 0 : 1);
    assert.equal(cinematic,outcome==="follow-up");
  }
});

test("a red target crossing the chase eye or changing altitude stays in the central window that frame", () => {
  const {a,b,view,draw}=viewport(["caster_a","dual_k"]);
  view.motionStyle="steady";
  const {lens}=draw(0,true);
  const eye=lens.position.clone();
  for (const point of [eye.sub(v(0,1,0)), v(-1,12,2), v(2,0,2)]) {
    b.pos.copy(point);
    assert.ok(redReticle(a,b));
    const shot=draw();
    inLockWindow(shot.reticle);
    const pitch=new Euler().setFromQuaternion(shot.lens.quaternion,"YXZ").x*180/Math.PI;
    assert.ok(pitch>=-38.00001 && pitch<=32.00001);
  }
});

test("Noel's chase stays continuous as a sidestep breaks and restores the same lock", () => {
  const {a,b,draw,view,world}=viewport(["noel","dual_k"]);
  view.motionStyle="steady";
  b.pos.set(.5,0,7.1);
  let previous, wasRed=true, reacquired=false;
  for (let i=0;i<110;i++) {
    world.tick([i===16 ? {press:["special_shot"]} : {},
      i>=18 && i<45 ? {x:1,press:i===20 ? ["step"] : []} : {}]);
    const {lens,reticle}=draw(0,i===0);
    const red=redReticle(a,b);
    if (red && !wasRed) {
      inLockWindow(reticle);
      assert.ok(previous.angleTo(lens.quaternion)<3*Math.PI/180);
      reacquired=true;
    }
    previous=lens.quaternion.clone(); wasRed=red;
  }
  assert.ok(reacquired);
});

test("a close attacker crossing the victim during stagger cannot flip the boom on knockdown", () => {
  const {a,b,draw,view,world}=viewport(["caster_a","yura"]);
  view.motionStyle="steady";
  b.pos.set(0,0,2);
  draw(0,true);
  assert.ok(world.hit(b,a,b.kit.melee,"contact"));
  const held=draw().lens.clone();
  b.pos.set(0,0,-1.5);
  draw();
  assert.ok(world.hit(b,a,{...b.kit.melee,down_value:100},"contact") && a.down);
  const {lens,reticle}=draw();
  inLockWindow(reticle);
  assert.ok(lens.position.distanceTo(held.position)<.7);
  assert.ok(lens.quaternion.angleTo(held.quaternion)<25*Math.PI/180);
});

test("a diagonal crossup during stagger leaves the eye near the pilot on the first recovered frame",()=>{
  const {world,a,b,draw}=viewport(["noel","mecha_s"]);
  draw(0,true,320);
  assert.ok(world.hit(b,a,b.kit.melee,"contact") && a.stun);
  draw(0,false,320);
  b.pos.set(4,0,-2.6);
  let previous=draw(0,false,320).lens.position.clone();
  while (a.stun) {
    world.tick();
    const {lens,reticle}=draw(0,false,320);
    if (!a.stun) {
      assert.ok(previous.distanceTo(lens.position)<1,"the eye was pushed back in one frame");
      inside(reticle);
    }
    previous.copy(lens.position);
  }
});

test("a continuous close pass keeps the selected opponent framed without whipping the horizon", () => {
  const {a,b,view,draw}=viewport(["noel","dual_k"]);
  view.motionStyle="steady";
  let previous;
  for (let i=0;i<48;i++) {
    b.pos.set(.1,0,4-i*.36);
    assert.ok(redReticle(a,b));
    const {lens,reticle}=draw(0,i===0);
    inLockWindow(reticle,.50);
    const pilot = chest(a).project(lens);
    inside(pilot);
    assert.ok(Math.abs(pilot.x) < .45);
    if (previous) assert.ok(previous.angleTo(lens.quaternion)<4.5*Math.PI/180);
    previous=lens.quaternion.clone();
  }
});

test("level fire and aerial pursuit frame the pilot below a higher lock marker in each viewport", () => {
  for (const width of [320,640]) for (const [distance,height] of [[2.4,0],[8,0],[22,0],[8,5],[8,-5],[2,7]]) {
    const {a,b,draw} = viewport(["noel","rin"]);
    a.pos.set(0,Math.max(0,-height),0);
    b.pos.set(0,a.pos.y+height,distance);
    assert.ok(redReticle(a,b));
    const {lens,reticle} = draw(0,true,width);
    const pilot = chest(a).project(lens);
    close(pilot.x,0);
    close(reticle.x,0);
    assert.ok(pilot.y < -.10 && pilot.y > -.68);
    assert.ok(reticle.y > .15 && reticle.y < .66);

    // Shared movement must not drag the framing towards yesterday's lock.
    for (let frame=0; frame<20; frame++) {
      a.pos.x += .3; b.pos.x += .3;
      a.pos.z += .1; b.pos.z += .1;
      const next = draw(0,false,width);
      close(pilot.distanceTo(chest(a).project(next.lens)),0);
      close(reticle.distanceTo(next.reticle),0);
    }
  }
});

test("a melee stagger preserves a steep downward chase angle", () => {
  const {a,b,world,draw} = viewport(["noel","rin"]);
  a.pos.set(0,7,0); b.pos.set(0,0,2);
  const before = draw(0,true).lens.quaternion.clone();
  assert.ok(new Euler().setFromQuaternion(before,"YXZ").x < -38*Math.PI/180);
  assert.ok(world.hit(b,a,b.kit.melee,"contact"));
  close(Math.abs(before.dot(draw().lens.quaternion)),1);
});

test("Lily's armored U keeps the defending pilot in the foreground on a hit, a sidestep and a flyby", () => {
  for (const fps of [30,60,120]) for (const width of [320,640]) for (const dodge of ["none","side","jump"]) {
    const {world,a,b,view,draw}=viewport(["mecha_s","noel"]);
    view.motionStyle="steady";
    for (let i=0;i<90;i++) world.tick();
    a.transform(true);
    a.pos.set(0,0,0); b.pos.set(0,0,35);
    a.face.set(0,0,1); b.face.set(0,0,-1);
    const previous=draw(1,true,width).lens.quaternion.clone();
    let contacts=0, passed=false;
    for (let tick=0;tick<180;tick++) {
      const defending=dodge==="jump" && tick>=3 && tick<33 ? {held:{jump:true}} :
        dodge==="side" && tick>=12 && tick<35 ? {x:1,held:{boost:true}} : {};
      world.tick([tick===2 ? {press:["special_melee"]} : {},defending]);
      for (const e of world.events) if (e.type==="hit") {
        assert.equal(e.move.variant,"meteorKick");
        assert.equal(e.kind,"knockdown"); contacts++;
        triggerImpact(view.models[e.a.slot].impact,e,e.frame);
      }
      passed ||= a.pos.z>b.pos.z+3;
      const renders=Math.floor((tick+1)*fps/60)-Math.floor(tick*fps/60);
      for (let n=0;n<renders;n++) {
        const {c,lens,reticle}=draw(1,false,width,world.f,1/fps);
        assert.equal(c.mode,null);
        inside(reticle);
        const pilot=chest(b);
        assert.ok(lens.position.distanceTo(pilot)<11,"eye followed the rusher downrange");
        inside(pilot.project(lens));
        assert.ok(Math.abs(pilot.x)<.8 && Math.abs(pilot.y)<.85,"defender left the foreground");
        assert.ok(previous.angleTo(lens.quaternion)<.52,"single-frame reversal during flight");
        previous.copy(lens.quaternion);
      }
    }
    assert.equal(contacts,dodge==="none" ? 1 : 0);
    if (dodge!=="none") assert.ok(passed);
  }
});

// Replay the same two pilots' inputs and interpolate their poses as the battle renderer does.
function replayNoelLily(seed, ticks, inspect, {arena="tidal_lock",width=320,fps=60,controls}={}) {
  let randomState=seed;
  const random=()=>((randomState=(Math.imul(randomState,1664525)+1013904223)>>>0)/2**32);
  const cpus=[new Cpu(seed%3===0 ? 4 : 3,random), new Cpu(seed%4===0 ? 4 : 3,random)];
  const {world,view,draw}=viewport(["noel","mecha_s"],data.stages[arena]);
  const motion=world.f.map(actor=>new FighterMotion(actor));
  view.motionStyle="steady";
  let previous;
  for (let tick=0;tick<ticks;tick++) {
    world.f.forEach((actor,i)=>motion[i].capture(actor));
    world.tick(controls ? controls(world,tick) : world.f.map((actor,i)=>cpus[i].sample(world,actor)));
    if (world.burstCutIn || world.f.some(actor=>actor.dead)) { previous=null; continue; }
    for (const e of world.events) if (e.type==="hit" || e.type==="counter")
      triggerImpact(view.models[(e.victim || e.a).slot].impact,e,e.frame);
    if ((tick+1)%(60/fps)) continue;
    const actors=world.f.map((actor,i)=>motion[i].sample(actor,.5,world.events.some(e=>e.type==="warp" && e.a===actor)));
    const {lens,reticle}=draw(0,!previous,width,actors,1/fps);
    const frame={a:actors[0],b:actors[1],eye:lens.position.clone().sub(actors[0].pos),q:lens.quaternion.clone(),
      pilot:chest(actors[0]).project(lens),reticle,down:!!actors[0].down,move:actors[0].move};
    if (previous) inspect(frame,previous);
    previous=frame;
  }
}

test("Lily flying over a downed Noel cannot reverse the camera on wake-up",()=>{
  let wakeups=0;
  replayNoelLily(6,145,(f,last)=>{
    if (f.b.move?.variant!=="meteorKick" || !(last.down || f.down)) return;
    inside(f.pilot); inside(f.reticle);
    assert.ok(f.eye.distanceTo(last.eye)<3,"boom jumped during the flyby");
    assert.ok(f.q.angleTo(last.q)<Math.PI/9,"camera reversed during the flyby");
    if (last.down && !f.down) wakeups++;
  });
  assert.equal(wakeups,1);
});

test("Noel can cancel her confirmed MEPE into paired cannons without jumping to a different eye",()=>{
  let cancels=0;
  replayNoelLily(2,100,(f,last)=>{
    if (last.move?.variant!=="mepe" || f.move?.variant!=="vsbrPair" || !f.b.down) return;
    assert.ok(f.eye.distanceTo(last.eye)<1,"the close-up fell behind the turning chase camera");
    assert.ok(f.q.angleTo(last.q)<8*Math.PI/180);
    inside(f.pilot); inside(f.reticle); cancels++;
  },{controls:(world,tick)=>{
    const [a,b]=world.f;
    if (!tick) {
      a.pos.set(-8,0,-39); b.pos.set(-8,0,-24);
      a.face.set(0,0,1); b.face.set(0,0,-1);
      return [{press:["special_melee"]}];
    }
    return a.move?.variant==="mepe" && a.frame===a.move.cancel_window_start ? [{press:["sub_shot"]}] : [];
  }});
  assert.equal(cancels,1);
});

test("Noel stays in frame when Lily backflips away from her melee approach",()=>{
  const {world,a,b,view,draw}=viewport(["noel","mecha_s"]);
  b.transform(true);
  b.pos.z=7;
  const motion=world.f.map(actor=>new FighterMotion(actor));
  view.motionStyle="steady";
  draw(0,true,320);
  let frames=0, retreat=0;
  for (let tick=0;tick<42;tick++) {
    world.f.forEach((actor,i)=>motion[i].capture(actor));
    world.tick(tick===0 ? [{press:["melee"]},{z:1,press:["special_melee"]}] : []);
    const actors=world.f.map((actor,i)=>motion[i].sample(actor,.5,false));
    const {lens,reticle}=draw(0,false,320,actors);
    if (actors[1].move?.variant!=="wingPulseBackflip" || actors[0].move?.move_id!=="melee") continue;
    inside(chest(actors[0]).project(lens)); inside(reticle);
    retreat=Math.max(retreat,actors[1].pos.z-7);
    frames++;
  }
  assert.ok(frames>8);
  assert.ok(retreat>1);
});

test("a close lateral pursuit keeps Noel visible alongside her lock in a narrow viewport",()=>{
  let checked=0;
  replayNoelLily(0,570,f=>{
    if (f.a.move || f.b.move || f.a.stun || f.a.down || !f.a.lock) return;
    inside(f.pilot); inside(f.reticle); checked++;
  });
  assert.ok(checked>10);
});

test("a 30 Hz camera takes the short side when Noel starts dodging a head-on kick",()=>{
  let frames=0;
  replayNoelLily(4,300,(f,last)=>{
    if (f.b.move?.variant!=="meteorKick" || f.a.pos.distanceTo(f.b.pos)>8) return;
    assert.ok(f.q.angleTo(last.q)<Math.PI/5,"camera cut across the flight path");
    inside(f.pilot); inside(f.reticle); frames++;
  },{arena:"cloud_harvest",width:640,fps:30});
  assert.ok(frames>5);
});

test("Queyue's melee recovery restores the downed defender's ordinary chase through landing and wake-up", () => {
  const {world,a,b,view,draw}=viewport(["polearm_z","noel"]);
  const normal=viewport(["polearm_z","noel"]);
  view.motionStyle=normal.view.motionStyle="steady";
  for (let i=0;i<90;i++) world.tick();
  a.pos.set(0,0,0); b.pos.set(0,0,4.8); a.face.set(0,0,1); b.face.set(0,0,-1);
  draw(1,true,320);
  let finisher, resumed=false, landed=false, woke=false;
  for (let tick=0;tick<250;tick++) {
    const input=tick>=2 && tick<145 ? {x:1,held:{melee:true},press:tick===2 ? ["melee"] : []} : {};
    world.tick([input,{}]);
    for (const e of world.events) if (e.type==="hit") {
      triggerImpact(view.models[e.a.slot].impact,e,e.frame);
      if (e.kind==="knockdown") finisher=a.move;
    }
    const {lens,c,reticle}=draw(1,false,320);
    if (!finisher || (!resumed && (b.stop || a.frame<finisher.startup_ticks+finisher.active_ticks))) continue;
    if (!resumed) assert.ok(b.down && !b.ground,"the attack should end before the defender lands");
    // Same world positions and lock, with the reference pilot in ordinary chase.
    const pilot=Object.assign(Object.create(b),{down:0,stun:0});
    const expected=normal.draw(1,!resumed,320,[a,pilot]).lens;
    close(lens.position.distanceTo(expected.position),0);
    assert.equal(c.mode,null);
    inside(chest(b).project(lens)); inside(reticle);
    resumed=true; landed ||= !!(b.down && b.ground); woke ||= !b.down;
  }
  assert.ok(resumed && landed && woke);
});

test("Chloe's confirmed melee chain gives the attacker her chase camera by the end of the move", () => {
  const {world,a,b,seats,view,draw}=viewport(["chloe","noel"]);
  view.motionStyle="steady";
  for (let i=0;i<90;i++) world.tick();
  draw(0,true);
  const chained=new Set();
  let contacts=0, closeup=false, released=false;
  for (let tick=0;tick<185;tick++) {
    const next=a.move && a.confirmedMelee() && !chained.has(a.move);
    if (next) chained.add(a.move);
    world.tick([tick===2 || next ? {press:["melee"]} : {},{}]);
    for (const e of world.events) if (e.type==="hit") {
      contacts++; triggerImpact(view.models[e.a.slot].impact,e,e.frame);
    }
    const {lens,c}=draw();
    if (c.mode && b.down) closeup=true;
    if (closeup && !a.move && b.down) {
      assert.equal(seats[0].returningFromShot,false);
      close(lens.position.distanceTo(view.cameraFor(0).position),0);
      released=true;
    }
  }
  assert.equal(contacts,3); assert.ok(closeup && released);
});

test("a crossed-up victim recovers their rear chase camera during flight", () => {
  for (const knockdown of [false,true]) for (const fps of [30,60,120]) {
    const {world,a,b,draw,view}=viewport(["melody","sylvie"]);
    view.motionStyle="steady";
    a.pos.set(0,4,0); b.pos.set(0,4,2); a.ground=b.ground=false;
    draw(0,true,320);
    assert.ok(world.hit(b,a,b.kit.melee,"contact"));
    b.pos.set(1.4,4,-1.6);
    const held=draw(0,false,320).lens.clone();
    if (knockdown) a.dv=99;
    assert.ok(world.hit(b,a,b.kit.melee.branches.front,"contact"));
    assert.equal(!!a.down,knockdown);
    const rear=()=>a.pos.clone().sub(b.pos).setY(0);
    const bearing=lens=>lens.position.clone().sub(a.pos).setY(0).angleTo(rear())*180/Math.PI;
    const first=draw(0,false,320,world.f,1/fps).lens;
    assert.ok(bearing(first)<bearing(held),"the boom starts returning on the impact frame");
    let last=first.quaternion.clone(), lens=first;
    for (let frame=1;frame<=fps/2;frame++) {
      const ticks=Math.floor(frame*60/fps)-Math.floor((frame-1)*60/fps);
      for (let i=0;i<ticks;i++) world.tick();
      const shot=draw(0,false,320,world.f,1/fps);
      lens=shot.lens;
      assert.ok(last.angleTo(lens.quaternion)<8/fps,"no single-frame reversal");
      inside(chest(a).project(lens)); inside(shot.reticle);
      last.copy(lens.quaternion);
    }
    assert.ok(!a.ground && (a.down || a.stun));
    assert.ok(bearing(lens)<15 && lens.position.distanceTo(chest(a))<9,"back in pilot view before landing");
  }
});

test("a red-locked victim stays central through a crossup, airborne launch and landing", () => {
  for (const [attacker,victim,key,gap,height,width,fullSail] of [
    ["sylvie","melody","melee",7,12,320,false],
    ["yura","sylvie","special_melee",14,0,320,false],
    ["sylvie","melody","special_melee",7,12,640,true],
  ]) {
    const {world,a,b,view,seats,draw} = viewport([attacker,victim]);
    view.motionStyle="steady";
    for (let i=0;i<90;i++) world.tick();
    a.pos.set(0,height,gap); b.pos.set(0,height,0);
    a.face.set(0,0,-1); b.face.set(0,0,1); a.ground=b.ground=!height;
    if (fullSail) a.phantomTicks=200;
    draw(1,true,width);
    let stunned=false, downed=false, recovered=false;
    for (let t=0;t<240;t++) {
      const input=t===2 ? {press:[key],x:1} : {};
      if (key==="melee" && t>=2 && t<130) { input.held={melee:true}; input.x=1; }
      world.tick([input,fullSail ? {} : {x:1}]);
      for (const e of world.events) if (e.type==="hit") triggerImpact(view.models[e.a.slot].impact,e,e.frame);
      const {lens,reticle}=draw(1,false,width);
      if (!b.stun && !b.down) { if (downed) recovered=true; continue; }
      stunned ||= !!b.stun; downed ||= !!b.down;
      const body=chest(b); body.y-=torsoDrop(b);
      body.project(lens);
      assert.ok(Math.abs(body.x)<.26 && Math.abs(body.y)<.42 && Math.abs(body.z)<1,
        `${attacker} vs ${victim}, tick ${t}: ${body.toArray()}`);
      if (!seats[1].hitView.held) inside(reticle);
    }
    assert.ok(stunned && downed && recovered,`${attacker}: expected a full hit reaction`);
  }
});

test("a high red lock keeps the pilot in the foreground through a rising crossup", () => {
  for (const fps of [30,60,120]) {
    const {a,b,draw,world}=viewport(["noel","rin"]);
    let previous;
    for (let i=0;i<=fps;i++) {
      const rise=(1-Math.cos(Math.PI*i/fps))*.5;
      b.pos.set(.7,6.5*rise,4-5.5*rise);
      const {lens,reticle}=draw(0,i===0,640,world.f,1/fps);
      const pilot=chest(a).project(lens);
      inside(pilot);
      inside(reticle);
      assert.ok(reticle.y>pilot.y && Math.abs(reticle.x)<.65);
      if (previous) assert.ok(lens.quaternion.angleTo(previous)<5.5/fps);
      previous=lens.quaternion.clone();
      if (rise>.7) {
        const head=a.pos.clone().add(v(0,1.95,0)).project(lens);
        const foot=a.pos.clone().project(lens);
        const visibleHeight=(Math.min(1,head.y)-Math.max(-1,foot.y))*.5;
        assert.ok(visibleHeight>.26 && lens.position.distanceTo(chest(a))<7);
      }
    }
  }
});

test("downward pursuit draws the pilot close and reveals the target as it passes underneath", () => {
  for (const width of [320,640]) {
    const {a,b,draw,world}=viewport(["noel","rin"]);
    a.pos.set(0,7,0); b.pos.set(0,0,10);
    const {lens}=draw(0,true,width);
    assert.ok(lens.position.distanceTo(chest(a))<4.8);
    for (let frame=0;frame<120;frame++) {
      b.pos.z=Math.max(.1,10-frame*.1);
      const {lens,reticle}=draw(0,false,width,world.f);
      const head=a.pos.clone().add(v(0,1.95,0)).project(lens);
      const foot=a.pos.clone().project(lens);
      inside(head); inside(foot); inside(reticle);
      // Allow for the torso width even when the two chest bearings line up.
      const spine=new Vector2((foot.x-head.x)*lens.aspect,foot.y-head.y);
      const toTarget=new Vector2((reticle.x-head.x)*lens.aspect,reticle.y-head.y);
      const along=Math.min(1,Math.max(0,toTarget.dot(spine)/spine.lengthSq()));
      assert.ok(toTarget.distanceTo(spine.multiplyScalar(along))>.15);
    }
  }
});

test("losing and regaining red lock on an overhead opponent keeps the same camera", () => {
  const {a,b,draw} = viewport(["noel","rin"]);
  b.pos.set(0,8,1);
  const before = draw(0,true).lens.clone();
  for (let frame=0; frame<35; frame++) {
    b.wake = frame<20 ? 1 : 0;
    assert.equal(redReticle(a,b),!b.wake);
    const {lens} = draw();
    close(lens.position.distanceTo(before.position),0);
    close(Math.abs(lens.quaternion.dot(before.quaternion)),1);
  }
});

test("rapid red-lock reversals move the reticle with the opponent while the horizon and eye stay steady", () => {
  for (const fps of [30,60,120]) for (const width of [320,640]) {
    const {a,b,world,view,draw}=viewport(["noel","yura"]);
    view.motionStyle="steady";
    const dt=1/fps;
    let last, turn=0, travel=0, displacement=0;
    for (let i=0;i<2*fps;i++) {
      const phase=8*Math.PI*i*dt;
      b.pos.set(1.1*Math.sin(phase),.34*(1-Math.cos(phase)),5.6);
      const {lens,reticle}=draw(0,i===0,width,world.f,dt);
      assert.ok(redReticle(a,b));
      inLockWindow(reticle);
      close(chest(b).project(lens).distanceTo(reticle),0);
      displacement=Math.max(displacement,Math.abs(reticle.x));
      if (last) {
        turn+=lens.quaternion.angleTo(last.quaternion);
        travel+=lens.position.distanceTo(last.position);
      }
      last=lens.clone();
    }
    assert.ok(displacement>.05);
    assert.ok(turn<Math.PI/3 && travel<11, `turn=${turn} travel=${travel}`);
    for (let i=0;i<fps;i++) draw(0,false,width,world.f,dt);
    const rest=draw(0,false,width,world.f,dt).reticle;
    assert.ok(Math.abs(rest.x)<.001 && rest.y>.2 && rest.y<.55);
  }
});

test("ending a rush shot recenters the lock without jumping back to the chase eye", () => {
  const {a,b,view,draw}=viewport(["dual_k","yura"]);
  view.motionStyle="steady";
  a.startMove(a.kit.special_melee.onHitRush,a.axis,b,true);
  recordComboContact(a,b);
  let last;
  for (let i=0;i<40;i++) last=draw(0,i===0);
  assert.equal(last.c.mode,"rushOrbit");
  const eye=last.lens.position.clone();
  a.move=null;
  const next=draw();
  inLockWindow(next.reticle);
  assert.equal(next.c.weight,0);
  assert.ok(next.lens.position.distanceTo(eye)<.6);
});

test("a portrait cue cannot replace the red-lock lens", () => {
  const {a,b,view,world,seats}=viewport(["noel","dual_k"]);
  assert.ok(redReticle(a,b));
  for (const kind of ["sortie","burst","ultimate"]) {
    const reticle=view.drawPerspective(seats[0],a,b,1/60,world.frame,640,360,true,world.f,
      {slot:a.slot,beat:{kind}});
    onLockAxis(reticle);
  }
});

test("the first recovered or downed frame immediately reacquires a rear red lock", () => {
  for (const [style,reduced] of [["arcade",false],["steady",false],["light",false],["steady",true]]) {
    for (const end of ["recovery","combo knockdown","direct knockdown"]) {
      const {a,b,world,view,seats,draw} = viewport(["caster_a","dual_k"]);
      view.motionStyle = style;
      view.reducedMotion.matches = reduced;
      const before = draw(0,true,320).lens.quaternion.clone();
      b.pos.set(-.1,4,-18);
      if (end !== "direct knockdown") {
        assert.ok(world.hit(b,a,b.kit.melee,"contact") && a.stun);
        close(Math.abs(draw(0,false,320).lens.quaternion.dot(before)),1);
      }
      if (end === "recovery") {
        for (let i=0; i<120 && a.stun; i++) world.tick();
        assert.equal(a.stun,0);
      } else {
        assert.ok(world.hit(b,a,{...b.kit.melee,down_value:100},"contact") && a.down);
      }
      for (let i=0; i<8; i++) {
        b.pos.x += .15;
        assert.ok(redReticle(a,b));
        const {lens,reticle} = draw(0,false,320,world.f,i===0 ? 0 : 1/60);
        if (i===0) onLockAxis(reticle); else inLockWindow(reticle);
        inside(chest(a).project(lens));
        assert.ok(before.angleTo(lens.quaternion)>2);
        assert.equal(seats[0].hitView.held,false);
        world.tick();
      }
    }
  }
});

test("switching targets during hitstop or switching to a staggered teammate tracks the new lock at once", () => {
  const {a,b,world,view,seats,draw} = viewport(["caster_a","dual_k","rin","knight_x"]);
  const [,,ally,other] = world.f;
  view.motionStyle = "steady";
  b.pos.set(0,0,3);
  other.pos.set(1,3,-18);
  draw(0,true,320);
  assert.ok(world.hit(b,a,b.kit.melee,"contact") && a.stop);
  draw(0,false,320);
  assert.ok(seats[0].hitView.held);
  for (let i=0; i<5; i++) {
    world.tick([{held:{lock:true}}]);
    other.pos.x += .6;
    assert.equal(a.opponent,other);
    assert.ok(a.stun);
    const {reticle}=draw(0,false,320);
    if (i===0) onLockAxis(reticle); else inLockWindow(reticle);
    assert.equal(seats[0].hitView.held,false);
  }
  ally.pos.set(-8,1,0);
  ally.opponent=b;
  ally.face.set(-1,0,0);
  b.pos.set(3,1,0);
  assert.ok(world.hit(b,ally,b.kit.melee,"contact") && ally.stun);
  assert.ok(redReticle(ally,b));
  for (let i=0; i<3; i++) {
    const reticle = view.drawPerspective(seats[0],ally,b,1/60,world.frame,320,360,i===0,world.f);
    if (i===0) onLockAxis(reticle); else inLockWindow(reticle);
    assert.equal(seats[0].hitView.held,false);
    world.tick();
  }
});

test("battle pitch stays within 32 degrees up and 70 down on a vertical pursuit", () => {
  for (const [style,reduced] of [["steady",false],["light",false],["arcade",false],["steady",true]]) {
    for (const direction of [-1,1]) {
      const {a,b,view,draw} = viewport(["caster_a","dual_k"]);
      view.motionStyle = style;
      view.reducedMotion.matches = reduced;
      a.pos.set(0,direction>0 ? 0 : 85,0);
      b.pos.set(0,direction>0 ? 85 : 0,.1);
      const {lens} = draw(0,true,320);
      const pitch = new Euler().setFromQuaternion(lens.quaternion,"YXZ").x * 180 / Math.PI;
      close(pitch,direction>0 ? 32 : -70);
    }
  }
});

test("a steep red lock and the downed pilot both fit on the first knockdown frame", () => {
  for (const dy of [-32,32]) {
    const {a,b,world,view,draw} = viewport(["caster_a","dual_k"]);
    view.motionStyle = "steady";
    a.pos.y = b.pos.y = Math.max(0,-dy);
    draw(0,true,320);
    assert.ok(world.hit(b,a,b.kit.melee,"contact"));
    draw(0,false,320);
    b.pos.set(0,a.pos.y+dy,-1);
    assert.ok(world.hit(b,a,{...b.kit.melee,down_value:100},"contact") && a.down);
    assert.ok(redReticle(a,b));
    const {lens,reticle} = draw(0,false,320);
    inside(reticle);
    inside(chest(a).project(lens));
  }
});

test("a locked dash past a thin wall keeps the open-space camera through impact and recovery", () => {
  for (const style of ["steady","arcade"]) {
    const open=viewport(["dual_k","rin"]), blocked=viewport(["dual_k","rin"]);
    blocked.view.solids.push(new Box3(v(-8,-1,-.48),v(8,9,-.34)));
    for (const f of [open,blocked]) {
      f.view.motionStyle=style;
      f.a.pos.set(9,0,-2); f.b.pos.set(10,0,15); f.draw(0,true);
      f.a.mobility="bd"; f.a.pos.set(7.8,0,0); f.b.pos.x=f.a.pos.x;
    }
    for (let frame=0;frame<50;frame++) {
      for (const {a,b,world,view} of [open,blocked]) {
        if (frame===5) {
          assert.ok(world.hit(b,a,b.kit.melee,"contact"));
          triggerImpact(view.models[a.slot].impact,world.events.find(e=>e.type==="hit"),world.frame);
        }
        world.tick();
      }
      const ref=open.draw(), shot=blocked.draw();
      close(shot.lens.position.distanceTo(ref.lens.position),0);
      close(Math.abs(shot.lens.quaternion.dot(ref.lens.quaternion)),1);
      close(chest(blocked.a).project(shot.lens).distanceTo(chest(open.a).project(ref.lens)),0);
      close(shot.reticle.distanceTo(ref.reticle),0);
    }
  }
});

test("a 2v2 contact frames the struck fighter while the reticle still projects the selected enemy", () => {
  for (const cinematics of [true, false]) {
    const {a,world,view,draw} = viewport(["knight_x","chloe","dual_k","pyro_f"]);
    const [,victim,,lock] = world.f;
    a.pos.set(0,0,0); victim.pos.set(0,0,2.4); lock.pos.set(12,0,-8);
    a.opponent = lock;
    view.motionStyle = "steady";
    view.actionCameraEnabled = cinematics;
    view.solids.push(new Box3(v(5,-1,-12),v(6,9,0)));
    draw(0,true,300);
    a.begin("melee_3"); recordComboContact(a,victim);
    for (let i=0; i<16; i++) {
      const {lens,c,reticle} = draw(0,false,300);
      assert.equal(c.mode,cinematics ? "clashCloseup" : null);
      if (cinematics) inside(chest(victim).project(lens));
      else onLockAxis(reticle);
      assert.ok(reticle.distanceTo(chest(lock).project(lens)) < 1e-8);
    }
  }
});

test("switching locks during an offensive close-up gives the new target the viewport immediately", () => {
  const {a,b,world,view,draw} = viewport(["knight_x","chloe","dual_k","pyro_f"]);
  view.motionStyle = "steady";
  world.f[3].pos.set(5,2,-18);
  assert.ok(a.begin("melee_3"));
  recordComboContact(a,b);
  assert.ok(world.hit(a,b,a.move,"contact") && a.stop);
  triggerImpact(view.models[b.slot].impact,world.events.find(e=>e.type==="hit"),world.frame);
  assert.equal(draw(0,true,320).c.mode,"clashCloseup");
  world.tick([{press:["lock"]}]);
  assert.equal(a.opponent,world.f[3]);
  for (let i=0; i<4; i++) {
    const {c,reticle}=draw(0,false,320);
    assert.equal(c.weight,0);
    onLockAxis(reticle);
  }
});

test("Step, BD, recovery, stun, down and death release the close-up on the first frame", () => {
  for (const why of ["step","bd","recovery","stun","down","dead"]) {
    const {a,b,draw}=viewport(["knight_x","pyro_f"]); a.begin("melee_3"); recordComboContact(a,b);
    const {c}=draw(0,true);
    if (why === "recovery") a.frame = a.move.startup_ticks+a.move.active_ticks;
    else if (why === "bd" || why === "step") a.mobility=why;
    else a[why]=8;
    const {reticle}=draw();
    assert.equal(c.mode,null,why); assert.equal(c.weight,0,why);
    if (!a.dead) inLockWindow(reticle,.50);
  }
});

test("only the casting seat frames a confirmed 2v2 hit or its own Awakening", () => {
  for (const source of ["struckAt","impact","ultimate"]) {
    const f=viewport(["knight_x","chloe","dual_k","pyro_f"]);
    const [a,victim,ally,other]=f.world.f;
    victim.pos.z=3; other.pos.z=12;
    victim.opponent=ally; a.opponent=other;
    if (source==="ultimate") { a.lock=false; a.awaken(); a.begin("ultimate"); }
    else {
      a.begin(source==="struckAt" ? "melee_2" : "melee_3"); a.frame=a.move.startup_ticks;
      victim.combo=1;
      assert.ok(f.world.hit(a,victim,a.move,"contact"));
      const hit=f.world.events.find(e=>e.type==="hit");
      if (source==="struckAt") a.struckAt.set(victim.slot,a.frame);
      else triggerImpact(f.view.models[victim.slot].impact,hit,f.world.frame);
    }
    const actors=f.world.f.map(a=>Object.assign(Object.create(a),{pos:a.pos.clone()}));
    const {c}=f.draw(0,true,320,actors);
    assert.equal(c.mode,{struckAt:"heavyStrikeFollow",impact:"clashCloseup",ultimate:"finisherCutin"}[source]);
    assert.equal(c.actorSlot,0);
    if (source==="impact") close(c.center.z,(a.pos.z+victim.pos.z)/2);
    for (const slot of [1,2,3]) assertChase(f,slot,true,actors);
    assert.notEqual(c,f.seats[1].actionCam);
    // Seat two can spectate its teammate while retaining its own viewport.
    const spectator=f.seats[ally.slot];
    const reticle=f.view.drawPerspective(spectator,actors[0],actors[other.slot],1/60,f.world.frame,320,360,true,actors);
    assert.equal(spectator.actionCam.weight,0);
    assert.equal(spectator.actionCam.mode,null);
    assert.ok(reticle.distanceTo(chest(other).project(f.view.cameraFor(ally.slot)))<1e-8);
  }
});

test("an incoming hit returns an active seat to chase on the hit frame", () => {
  for (const armored of [false,true]) {
    const f=viewport([armored ? "mecha_s" : "caster_a","chloe"]), {a,b}=f;
    if (armored) a.transform(true);
    a.lock=false;
    a.awaken(); a.begin("ultimate");
    if (armored) a.frame=a.move.super_armor_start_tick;
    assert.equal(f.draw(0,true).c.weight,1);
    assert.ok(f.world.hit(b,a,b.kit.melee,"contact"));
    assert.equal(!!a.move,armored);
    triggerImpact(f.view.models[a.slot].impact,f.world.events.find(e=>e.type==="hit"),f.world.frame);
    assertChase(f,0,false);
  }
});

test("blocked midpoints use chase and long-range releases keep both torsos visible in a narrow split", () => {
  const {a,b,draw,view}=viewport(["caster_a","dual_k"]);
  b.pos.set(1,4,24); a.lock=false; a.awaken(); a.begin("ultimate"); a.frame=a.move.startup_ticks;
  const {c,lens,reticle}=draw(0,true,300);
  assert.equal(c.mode,"finisherCutin");
  inside(chest(a).project(lens)); inside(reticle);
  const center=c.center.clone();
  view.solids.push(new Box3(center.clone().add(v(-1,-1,-1)),center.clone().add(v(1,1,1))));
  const blocked=draw(0,true,300);
  assert.equal(blocked.lens,view.cameraFor(0)); assert.equal(blocked.c.weight,0);
});

test("Mirage projectile hits keep the active red lock centered through recovery",()=>{
  for (const gap of [7,65]) {
    const f=viewport(["dual_k","caster_a","dual_k","caster_a"]), {world,a,b}=f;
    a.pos.set(0,0,0); b.pos.set(0,0,gap); a.face.set(0,0,1);
    world.f[2].pos.set(-40,0,20); world.f[3].pos.set(40,0,20);
    let confirmed=false, framed=false;
    for(let t=0;t<70;t++) {
      world.tick([t===0 ? {z:-1,press:["special_melee"]} : {}]);
      for(const e of world.events.filter(e=>e.type==="hit")) {
        triggerImpact(f.view.models[e.a.slot].impact,e,e.frame);
        confirmed ||= e.attacker===a && e.move.variant==="mirageBackflip";
      }
      const {c, reticle}=f.draw(0,true);
      if(redReticle(a,b)) { onLockAxis(reticle); assert.equal(c.mode,null); }
      if(c.mode) {
        assert.ok(confirmed);
        assert.equal(c.mode,"clashCloseup"); assert.equal(c.actorSlot,0);
        assert.ok(Math.abs(c.roll)<.065);
        framed=true;
      }
      assertChase(f,1); assertChase(f,2); assertChase(f,3);
    }
    assert.equal(confirmed,gap===7);
    if (gap===7 && !b.down) assert.equal(framed,false);
  }
});

test("Yura's U keeps both locked seats steady through the banks, all three hits and their camera handoffs",()=>{
  const setups=[[24,0,0,640,"steady"],[12,12,12,640,"steady"],[6,12,12,320,"arcade"],
    [6,9,0,640,"steady"],[6,0,9,640,"steady"]];
  for (const [gap,pilotHeight,targetHeight,width,style] of setups) {
    const {world,a,b,view,seats,draw}=viewport(["yura","melody"]);
    view.motionStyle=style;
    for (let tick=0;tick<90;tick++) world.tick();
    a.pos.set(0,pilotHeight,0); b.pos.set(0,targetHeight,gap);
    a.face.set(0,0,1); b.face.set(0,0,-1);
    assert.ok(redReticle(a,b) && redReticle(b,a));
    const previous=seats.map(({slot})=>draw(slot,true,width).lens.quaternion.clone());
    const approachTurn=[0,0], hits=[];
    for (let tick=0;tick<120;tick++) {
      world.tick([tick===3 ? {press:["special_melee"]} : {}]);
      for (const e of world.events) if (e.type==="hit") {
        hits.push(e.move.variant);
        triggerImpact(view.models[e.a.slot].impact,e,e.frame);
      }
      for (const {slot,hitView} of seats) {
        const {lens,reticle}=draw(slot,false,width);
        const turn=previous[slot].angleTo(lens.quaternion)*180/Math.PI;
        previous[slot].copy(lens.quaternion);
        if (tick<3) continue;
        assert.ok(turn<4,`seat ${slot} at ${gap}m turned ${turn.toFixed(1)} degrees on tick ${tick}`);
        if (!hits.length) approachTurn[slot]+=turn;
        if (!hitView.held) inside(reticle);
      }
    }
    assert.deepEqual(hits,["moonPass","moonReturn","moonFinish"]);
    if (gap===24) {
      assert.ok(approachTurn[0]<24,"the attacking camera follows forward through the banks");
      assert.ok(approachTurn[1]<18,"the defender can track the approach with a steady horizon");
    }
  }
});

test("locked melee passes, launchers and confirmed chains hand both lenses back smoothly",()=>{
  // Attacker, input, lateral axis, separation, starting heights, confirmed hits.
  for (const [id,key,x,gap,py,by,hits] of [
    ["dual_k","special_melee",0,12,0,0,16], ["rin","special_melee",0,3,0,0,1],
    ["pyro_f","melee",1,7,0,0,4], ["sylvie","special_shot",0,6,0,6,1],
    ["dual_k","melee",-1,6,0,6,0],
  ]) {
    const {world,a,b,view,seats,draw}=viewport([id,"melody"]);
    view.motionStyle="steady";
    for (let tick=0;tick<90;tick++) world.tick();
    a.pos.set(0,py,0); b.pos.set(0,by,gap);
    a.face.set(0,0,1); b.face.set(0,0,-1);
    const previous=seats.map(({slot})=>draw(slot,true).lens.quaternion.clone());
    let contacts=0;
    for (let tick=0;tick<205;tick++) {
      const input=tick===3 ? {x,press:[key]} : {};
      if (key==="melee" && tick>=3 && tick<145) input.held={melee:true};
      world.tick([input,{}]);
      for (const e of world.events) if (e.type==="hit") {
        contacts++;
        triggerImpact(view.models[e.a.slot].impact,e,e.frame);
      }
      for (const {slot,hitView} of seats) {
        const {lens,reticle}=draw(slot);
        const turn=previous[slot].angleTo(lens.quaternion)*180/Math.PI;
        assert.ok(turn<8,`${id} seat ${slot} turned ${turn.toFixed(1)} degrees on tick ${tick}`);
        if (!hitView.held) inside(reticle);
        previous[slot].copy(lens.quaternion);
      }
    }
    assert.equal(contacts,hits,id);
  }
});

test("Kaiden's route finisher frames the confirmed cross during hitstop only for its attacking seat",()=>{
  const f=viewport(["dual_k","rin","dual_k","rin"]), {world,a,b}=f;
  a.pos.set(0,0,0); b.pos.set(0,0,4); a.face.set(0,0,1);
  world.f[2].pos.set(-30,0,20); world.f[3].pos.set(30,0,20);
  for(let t=0;t<160;t++) {
    world.tick([{z:t===0 ? 1 : 0,held:{melee:true}}]);
    if(a.move?.meleeBranch!=="finish") continue;
    for (const e of world.events) if (e.type==="hit" && e.move===a.move) triggerImpact(f.view.models[e.a.slot].impact,e,e.frame);
    if(!a.struckAt.has(b.slot)) { assertChase(f); continue; }
    assert.ok(a.stop>0);
    assert.equal(f.draw(0,true).c.mode,"clashCloseup");
    assertChase(f,1); assertChase(f,2); assertChase(f,3);
    return;
  }
  assert.fail("route did not confirm its fourth contact");
});

test("skill cameras keep the locked opponent inside the frustum across gaps, forms and motion styles", () => {
  const forms = Object.keys(data.roster).filter(id => id !== "mecha_s").concat("mecha_s_human", "mecha_s_mecha");
  const checkFraming = (lens, a, b) => {
    const chestB = chest(b);
    const viewB = chestB.clone().applyMatrix4(lens.matrixWorldInverse);
    assert.ok(viewB.z < -0.05, "opponent behind camera");
    const reticle = chestB.project(lens);
    if (redReticle(a,b)) inLockWindow(reticle); else inside(reticle);
  };
  for (const motionStyle of ["steady", "light", "arcade"]) {
    for (const width of [640, 320]) {
      for (const gap of width === 320 ? [8] : [2.4, 8, 24]) {
        for (const form of forms) {
          const cid = form.startsWith("mecha_s_") ? "mecha_s" : form;
          const f = viewport([cid, "chloe"]);
          f.view.motionStyle = motionStyle;
          const {a, b} = f;
          if (form === "mecha_s_mecha") a.transform(true);
          a.pos.set(0, 0, 0); b.pos.set(0, 0, gap);
          a.face.set(0, 0, 1); b.face.set(0, 0, -1);
          for (let t = 0; t < 20; t++) f.draw(0, t === 0, width);
          a.awaken(); a.begin("ultimate");
          if (form === "eleanor") a.eclipseCast = {beat: 1, at: a.time, targetSlot: b.slot};
          if (form === "suzune") a.encoreCast = {beat: 1, at: a.time, targetSlot: b.slot};
          for (let t = 0; t < 28; t++) {
            if (a.move) a.frame++;
            if (t === 18 && a.move) a.frame = a.move.startup_ticks;
            checkFraming(f.draw(0, false, width).lens, a, b);
          }
        }
      }
    }
    const tx = viewport(["mecha_s", "chloe"]);
    tx.view.motionStyle = motionStyle;
    tx.b.pos.set(0, 0, 10);
    for (let t = 0; t < 20; t++) tx.draw(0, t === 0, 640);
    tx.a.begin("sub_shot");
    for (let t = 0; t < 22; t++) { tx.a.frame++; checkFraming(tx.draw(0, false, 640).lens, tx.a, tx.b); }
    for (const id of ["polearm_z", "eleanor", "yura"]) {
      for (const gap of [2.5, 10]) {
        const p = viewport([id, "dual_k"]);
        p.view.motionStyle = motionStyle;
        p.b.pos.set(0, 0, gap);
        for (let t = 0; t < 20; t++) p.draw(0, t === 0, 640);
        p.a.begin("sub_shot"); p.a.time = 100; p.a.frame = p.a.move.startup_ticks;
        if (id === "polearm_z") p.a.riposteAt = p.a.time; else p.a.wardLocalAt = p.a.time;
        for (let t = 0; t < 14; t++) { p.a.time++; p.a.frame++; checkFraming(p.draw(0, false, 640).lens, p.a, p.b); }
      }
    }
  }
});

test("rush orbit stays in the forward tactical hemisphere and keeps the opponent visible", () => {
  for (const id of ["dual_k", "yura"]) {
    const f = viewport([id, "rin"]);
    f.view.motionStyle = "arcade";
    const {a, b} = f;
    a.pos.set(0, 0, 0); b.pos.set(0, 0, 4);
    for (let t = 0; t < 15; t++) f.draw(0, t === 0, 640);
    const rush = id === "dual_k" ? a.kit.special_melee.onHitRush : a.kit.special_melee;
    a.startMove(rush, a.axis, b, true);
    for (let t = 0; t <= rush.active_ticks; t++) {
      a.frame = rush.startup_ticks + t;
      a.struckAt.set(b.slot, a.frame);
      if (t === Math.floor(rush.active_ticks / 2)) b.pos.z = -1; // Simulate pass-through.
      const {lens} = f.draw(0, false, 640);
      const chestB = chest(b);
      const fwd = new Vector3(0, 0, -1).applyQuaternion(lens.quaternion);
      const toB = chestB.clone().sub(lens.position).normalize();
      const deg = Math.acos(Math.max(-1, Math.min(1, fwd.dot(toB)))) * 180 / Math.PI;
      assert.ok(deg < 50, `${id} rush angle ${deg.toFixed(1)} deg`);
      inside(chestB.project(lens));
    }
  }
});

test("chase and steady lens keep red-locked targets visible through close crossups, verticality and AI combat", () => {
  for (const motionStyle of ["steady", "light", "arcade"]) {
    for (const dy of [-8, 8]) {
      const f = viewport(["dual_k", "melody"]);
      f.view.motionStyle = motionStyle;
      const {a, b} = f;
      a.pos.set(0, 0, 0); b.pos.set(0, dy, 1.5);
      for (let t = 0; t < 30; t++) {
        if (t === 10) b.pos.set(0, dy, -1.5); // Instant pass-through crossup.
        const {lens} = f.draw(0, t === 0, 640);
        const chestB = chest(b);
        assert.ok(chestB.clone().applyMatrix4(lens.matrixWorldInverse).z < -0.05);
        inside(chestB.project(lens));
        if (motionStyle === "steady") {
          assert.ok(Math.abs(new Euler().setFromQuaternion(lens.quaternion, "YXZ").z) < 1e-10);
        }
      }
    }
    const aiMatch = viewport(["caster_a", "dual_k"]);
    aiMatch.view.motionStyle = motionStyle;
    const cpus = [new Cpu(3), new Cpu(3)];
    for (let t = 0; t < 480 && aiMatch.world.result === null; t++) {
      aiMatch.world.tick(aiMatch.world.f.map((actor, i) => cpus[i].sample(aiMatch.world, actor)));
      for (const e of aiMatch.world.events) {
        if (e.type === "hit" || e.type === "counter") triggerImpact(aiMatch.view.models[(e.victim || e.a).slot].impact, e, e.frame);
      }
      const {lens} = aiMatch.draw(0, t === 0, 640);
      if (!aiMatch.seats[0].hitView.held && aiMatch.a.lock && redReticle(aiMatch.a, aiMatch.b) && !aiMatch.a.dead && !aiMatch.b.dead) {
        const chestB = chest(aiMatch.b);
        assert.ok(chestB.clone().applyMatrix4(lens.matrixWorldInverse).z < -0.05);
        if (aiMatch.seats[0].actionCam.weight) inside(chestB.project(lens));
        else inLockWindow(chestB.project(lens));
      }
    }
  }
});

test("walking and boosting around a rear building corner match the unobstructed camera on every frame",()=>{
  for (const speed of [.04,.30]) {
    const open=viewport(["melody","rin"]), covered=viewport(["melody","rin"]);
    const wall=new Box3(v(-6,-1,-6.55),v(0,7,-.55));
    covered.view.solids.push(wall);
    let insideWall=false;
    for(let frame=0;frame<=180;frame++) {
      for(const {a,b} of [open,covered]){
        a.pos.set(3-Math.min(frame*speed,(180-frame)*speed,3.6),0,0);
        b.pos.set(a.pos.x,0,25);
      }
      const ref=open.draw(0,frame===0), shot=covered.draw(0,frame===0);
      insideWall ||= wall.containsPoint(shot.lens.position);
      close(shot.lens.position.distanceTo(ref.lens.position),0);
      close(Math.abs(shot.lens.quaternion.dot(ref.lens.quaternion)),1);
      close(shot.reticle.distanceTo(ref.reticle),0);
      inLockWindow(shot.reticle);
    }
    assert.ok(insideWall);
  }
});

test("only walls on this seat's sightlines fade, including the wall containing the eye",()=>{
  const walls=[-5,-2,4,10].map(z=>({box:new Box3(v(-1,-1,z-.2),v(1,4,z+.2)),slots:[],level:0}));
  const batch=new InstancedMesh(new BoxGeometry(),new MeshBasicMaterial(),5);
  registerWallBatch(batch,[...walls,undefined]);
  const attr=batch.geometry.getAttribute("cameraWallFade");
  const values=()=>Array.from(attr.array);
  const a={pos:v()}, b={pos:v(0,0,8)}, lens={position:v(0,1,-5)}, seat={}, other={};
  frameCameraWalls(walls,seat,lens,a,b,15);
  const faded=values();
  assert.deepEqual(faded,[.5,.5,.5,0,0]);
  const otherLens={position:v(9,1,-5)}, ally={pos:v(9,0,0)}, enemy={pos:v(9,0,8)};
  frameCameraWalls(walls,other,otherLens,ally,enemy,15);
  assert.deepEqual(values(),[0,0,0,0,0]);
  frameCameraWalls(walls,seat,lens,a,b,15);
  assert.deepEqual(values(),faded);
  frameCameraWalls(walls,seat,otherLens,ally,enemy,16);
  assert.ok(values()[0]>0 && values()[0]<faded[0]);
  frameCameraWalls(walls,seat,otherLens,ally,enemy,45);
  assert.deepEqual(values(),[0,0,0,0,0]);
  frameCameraWalls(walls,seat,lens,a,b,46);
  frameCameraWalls(walls,seat,lens,null,null,46);
  assert.deepEqual(values(),[0,0,0,0,0]);
  otherLens.position.x=ally.pos.x=enemy.pos.x=1.7;
  frameCameraWalls(walls,other,otherLens,ally,enemy,47);
  assert.deepEqual(values(),[.25,.25,.25,0,0]);
  batch.geometry.dispose();batch.material.dispose();batch.dispose();
});
