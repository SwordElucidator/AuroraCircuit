import assert from "node:assert/strict";
import {FIGHTER_RADIUS} from "../web/arena-collision.js";
import {dispatch} from "../web/weapons.js";
import {PerspectiveCamera,Quaternion,Vector3} from "three";
import {projectileCasts,projectileDuel} from "./measure-projectiles.mjs";
import {loadRig} from "./character-rsi-rig.mjs";
import {poseFighter} from "../web/choreography.js";
import {placeGear} from "../web/held-gear.js";
import {View} from "../web/view.js";
import {attackCue,showCue} from "../web/weapon-art.js";
import {buildSkillFx,placeSkillFx} from "../web/skill-fx.js";
import {buildSpectrumWings,placeSpectrumWings} from "../web/melody-art.js";
import {chloeArmament,placeChloeArmament} from "../web/chloe-art.js";
import {motionFor,contactMove} from "../web/move-style.js";
import {fighterPalette} from "../web/fighter-material.js";

const casts=projectileCasts(), v=()=>new Vector3(), deg=180/Math.PI;
const width=1920,height=1080;

function defendingLens(defender,attacker) {
  const camera=new PerspectiveCamera(46,width/height,.12,650);
  const state={camera,heading:v(),look:v(),hitView:{}};
  const chest=attacker.pos.clone(); chest.y+=1;
  const focus=defender.pos.clone(); focus.y+=1;
  View.prototype.placeChaseCamera.call({},state,defender,chest,chest,1/60,0,width/height,true,true,focus,(_from,_dir,distance)=>distance,true);
  camera.updateMatrixWorld();
  return camera;
}

async function model(id) {
  const cur=await loadRig(id==="mecha_s" ? "mecha_s_human" : id,id==="ak_amiya" ?
    "assets/packages/arknights/fighters/ak_amiya/models/standard/ak_amiya.glb" : id==="gi_lumine" ?
    "assets/packages/arknights/fighters/gi_lumine/models/lumine.glb" : undefined);
  cur.skillFx=buildSkillFx(id);cur.cue=attackCue();cur.palette=fighterPalette();
  cur.root.add(cur.skillFx.root,cur.cue);
  if(id==="melody") cur.spectrum=buildSpectrumWings(cur.root);
  return cur;
}

// Project the actual submitted mesh vertices, in pixels of the default locked camera.
function size(obj,camera) {
  if (!obj?.visible) return [0,0];
  let left=width,right=0,top=height,bottom=0;
  obj.updateWorldMatrix(true,true);
  const point=v();
  obj.traverseVisible(mesh=>{
    const pos=mesh.geometry?.attributes.position;
    if(!pos || mesh.material?.opacity<.33) return;
    for(let i=0;i<pos.count;i++) {
      point.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld).project(camera);
      if (point.z< -1 || point.z>1) continue;
      const x=Math.max(0,Math.min(width,(point.x+1)*width/2));
      const y=Math.max(0,Math.min(height,(1-point.y)*height/2));
      left=Math.min(left,x); right=Math.max(right,x); top=Math.min(top,y); bottom=Math.max(bottom,y);
    }
  });
  return [Math.max(0,right-left),Math.max(0,bottom-top)];
}
function wrist(cur,index) {
  return cur.root.worldToLocal(cur.rig.limbs[index+1].tip.getWorldPosition(v()));
}
async function castTrace(id,path,form="base") {
  const c=casts.find(c=>c.id===id && c.path===path && c.form===form);
  const w=projectileDuel(id,25),[a,b]=w.f,cur=await model(form==="armor" ? "mecha_s_mecha" : id),camera=defendingLens(b,a);
  if(form==="armor") a.transform(true);
  if(a.arts) a.arts.emotion=3;
  if(form==="chant") a.arts.chantUntil=a.time+240;
  a.startMove(c.move,a.axis,b);
  const m=a.move, startup=m.startup_ticks,vertical=m.variant==="horizonVertical";
  const idle={...a,move:null,frame:0};cur.root.position.copy(a.pos);poseFighter(cur,idle);
  const rest=skeleton(cur,camera);
  const blade=vertical || m.variant==="horizon",samples={};
  let first,hit,release,edge;
  for(let f=1;f<=startup+90;f++) {
    w.tick();
    hit??=w.events.some(e=>e.type==="hit" && e.a===b && e.attacker===a) ? f : undefined;
    release??=w.events.some(e=>e.type==="moveRelease" && e.a===a) ? f : undefined;
    if(a.move!==m || f>startup+1) continue;
    cur.root.position.copy(a.pos);
    const prone=poseFighter(cur,a);
    if(cur.spectrum) placeSpectrumWings(cur,a,[],w);
    placeGear(cur,a,prone);
    showCue(cur.cue,a,motionFor(cur.rig.id,m),contactMove(m));
    placeSkillFx(cur,a,cur,w);
    const fx=cur.skillFx;
    let primary,seen=false;
    if(blade) {
      let mesh=cur.gear[0].windupBlade;
      const s=w.weapons.find(s=>s.type==="horizon");
      if(s) {edge??=chloeArmament(s,cur);placeChloeArmament(edge,s,cur);mesh=edge;}
      primary=size(mesh,camera);
      const [x,y]=primary;
      seen=vertical ? y>=36 && y>=2.25*x : x>=36 && x>=2.25*y;
    } else {
      const candidates=[...(fx.chargePorts??[]),cur.cue.children[2],...(fx.castRunes??[]),fx.courtSigil];
      if(m.variant==="meridianNull") candidates.push(fx.spatialHands);
      if(m.projectile_visual_style==="rose_rocket" && cur.gear[0]?.armour?.visible) candidates.push(cur.gear[0].launcher);
      if(m.chimeraCast) candidates.push(fx.artsField?.crest?.root);
      if(m.variant==="tacticalChant") candidates.push(...(fx.artsField?.rings??[]));
      primary=candidates.map(mesh=>size(mesh,camera)).sort((a,b)=>Math.max(...b)-Math.max(...a))[0];
      const line=fx.sniperSight?.visible ? fx.sniperSight : cur.spectrum?.sights;
      seen=Math.max(...primary,...size(line,camera))>=24;
    }
    if(seen) first??=f;
    if([1,4,6,10,16].includes(f)) samples[f]={shape:primary,hands:[wrist(cur,0),wrist(cur,4)].map(p=>p.toArray()),
      pose:difference(rest,skeleton(cur,camera)),headY:cur.root.worldToLocal(cur.rig.head.getWorldPosition(v())).y,shoulderY:cur.root.worldToLocal(cur.rig.limbs[0].bone.getWorldPosition(v())).y,
      charge:size(fx.chargePorts?.[0],camera),bead:size(fx.sniperSight?.children[0],camera),sight:!!fx.sniperSight?.visible};
  }
  return {id,path,form,startup,first,release,hit,samples};
}

function skeleton(cur,camera) {
  const {rig}=cur, hips=rig.hips.getWorldPosition(v()), chest=rig.chest.getWorldPosition(v());
  const shoulders=[0,4].map(i=>rig.limbs[i].bone.getWorldPosition(v()));
  const elbows=[0,4].map(i=>rig.limbs[i+1].bone.getWorldPosition(v()));
  const wristSpan=wrist(cur,0).distanceTo(wrist(cur,4));
  return {torso:chest.sub(hips).normalize(), shoulder:shoulders[1].clone().sub(shoulders[0]),
    head:rig.head.getWorldQuaternion(new Quaternion()),wristSpan,
    arms:elbows[0].clone().sub(shoulders[0]).angleTo(elbows[1].clone().sub(shoulders[1]))*deg,
    pixels:[rig.head,...[1,5].map(i=>rig.limbs[i].tip)].map(j=>j.getWorldPosition(v()).project(camera))};
}
function difference(base,current) {
  const yaw=s=>Math.atan2(s.shoulder.z,s.shoulder.x);
  const d=yaw(current)-yaw(base);
  return {tilt:deg*current.torso.angleTo(base.torso),twist:deg*Math.abs(Math.atan2(Math.sin(d),Math.cos(d))),
    head:deg*current.head.angleTo(base.head),arms:current.arms,span:current.wristSpan,
    px:Math.max(...current.pixels.map((p,i)=>Math.hypot((p.x-base.pixels[i].x)*width/2,(p.y-base.pixels[i].y)*height/2)))};
}
async function reactions() {
  const cur=await model("melody"),result={};
  for(const [kind,damage,down,age,delivery] of [["miss",0,0,0],["light",55,0,0,"shot"],["heavy",115,0,0,"shot"],
    ["contact",115,0,0,"contact"],["stun",70,0,18,"shot"],["down",115,100,0,"shot"],["fall",115,100,12,"shot"]]) {
    const w=projectileDuel("melody",25), [a,b]=w.f;
    // Camera sees a teammate/opponent taking a hit at engagement distance.
    const camera=defendingLens(a,b);
    let reference=b;
    if(kind==="miss") {
      // Compare at the same simulation tick so passive breathing and locomotion
      // do not register as recoil from the round passing beside the shoulder.
      const control=projectileDuel("melody",25);
      a.lock=false;
      dispatch(w,a,b,a.kit.main_shot);
      const bolt=w.weapons[0];
      bolt.dir.set(0,0,1);
      bolt.pos.set(b.pos.x+FIGHTER_RADIUS+bolt.radius+.15,b.pos.y+1,b.pos.z-2);
      for(let i=0;i<12 && bolt.pos.z<=b.pos.z+bolt.radius;i++) {
        w.tick();control.tick();
      }
      assert.ok(bolt.pos.z>b.pos.z+bolt.radius && b.hp===b.def.hp_max,"grazing round failed to clear the target");
      reference=control.f[1];
    }
    cur.root.position.copy(reference.pos);poseFighter(cur,reference);
    const base=skeleton(cur,camera);
    if(damage) w.hit(a,b,{...a.kit.main_shot,damage,down_value:down,applies_stun_ticks:kind==="stun" ? 55 : 0},
      delivery,new Vector3(.57,0,.82).normalize());
    cur.paralyzedUntil=kind==="stun" ? b.reactionAt+55 : -Infinity;
    for(let i=0; damage && b.time-b.reactionAt<age && i<180; i++) w.tick();
    cur.root.position.copy(b.pos);poseFighter(cur,b);
    result[kind]={...difference(base,skeleton(cur,camera)),kind:b.hitKind,stun:b.stun};
  }
  return result;
}

export {castTrace, reactions, model, defendingLens, skeleton, difference};
