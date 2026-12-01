// Run from the checkout with node scripts/audit-bilibili-feedback.mjs.
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
import {PerspectiveCamera} from "three";
import {Controls,preferences} from "../web/input.js";
import {packInput,unpackInput} from "../web/room-wire.js";
import {projectileDuel} from "./measure-projectiles.mjs";
import {boltHead,mobility,needles,sniping,spectrum,wakeGuard} from "./audit-feedback-combat.mjs";
import {firstCast,landingExchange} from "./measure-neutral.mjs";

export const fighters=Object.freeze(["melody","rin","chloe","ak_amiya"]);
export const stages=Object.freeze(["tidal_lock","lunar_velodrome","ak_chernobog"]);

async function windup() {
  const {castTrace,reactions}=await import("./measure-combat-readability.mjs");
  const vertical=await castTrace("chloe","special_melee");
  const horizontal=await castTrace("chloe","special_melee.branch");
  for(const [r,latest] of [[vertical,2],[horizontal,3]]) {
    assert.ok(r.first>=1 && r.first<=latest && r.first<r.release && r.release<r.hit,"25m blade cue/release/contact");
    assert.ok(r.release>=22 && r.release<=24,"blade windup");
  }
  for(const f of [4,10,16]) {
    const vert=vertical.samples[f], side=horizontal.samples[f];
    assert.ok(vert.shape[1]>95 && vert.shape[1]>4*vert.shape[0],"vertical outline F"+f);
    assert.ok(side.shape[0]>95 && side.shape[0]>2.25*side.shape[1],"horizontal outline F"+f);
    assert.ok(vert.hands.every((p,i)=>p[1]-side.hands[i][1]>.36),"wrist separation F"+f);
  }
  const {miss,light,heavy,down}=await reactions();
  assert.deepEqual([miss.kind,light.kind,heavy.kind,down.kind],[null,"light","heavy","knockdown"]);
  assert.equal(miss.tilt,0);
  assert.ok(light.tilt>35 && heavy.tilt>light.tilt+16 && down.tilt>heavy.tilt+7,"torso angle separation");
  const frames=r=>[r.first,r.release,r.hit].join("/");
  return `辨识/出刀/命中 F：纵 ${frames(vertical)}、横 ${frames(horizontal)}；未中/轻/重/倒地躯干 ${[miss,light,heavy,down].map(r=>r.tilt.toFixed(1)).join("/")}°`;
}

function triangle(id) {
  const guided=id==="melody" || id==="chloe";
  const secondSlot=["melody","rin"].includes(id) ? "sub_shot" : "main_shot";
  const walk=firstCast(id,25,1), windows=[];
  for(const side of [-1,1]) {
    const baseline=firstCast(id,25,side);
    assert.equal(baseline.damage>0,guided,id+" walk");
    for(const evade of ["step","boost"]) {
      assert.equal(firstCast(id,25,side,{evade,delay:20}).damage,0,id+" "+evade);
    }
  }
  for(const hot of [false,true]) {
    // First replay without a second shot to find the real landing tick. Sweep
    // the second trigger around it, intersecting both directions of escape.
    const common=new Set();
    let recovery;
    for(const side of [-1,1]) {
      const control=landingExchange(id,25,side,hot,secondSlot);
      const {frame:land,fuel}=control.landing;
      recovery=control.landing.recovery;
      assert.equal(control.dash,control.firstRelease+20);assert.equal(control.firstHit,undefined);
      assert.equal(control.releases.length,1);assert.equal(control.recovered,land+recovery);
      assert.equal(recovery,hot ? 43 : 31);assert.equal(fuel,hot ? 0 : 7);
      assert.equal(!!control.overheated,hot);
      for(let offset=-35;offset<recovery;offset++) {
        const r=landingExchange(id,25,side,hot,secondSlot,land+offset);
        const hit=r.firstHit;
        const caught=r.accepted && r.releases.length===2 && r.landing?.frame===land &&
          hit?.move===r.releases[1].move && hit.hp>0 && hit.frame>=r.releases[1].frame && hit.remaining>0 && hit.frame>=land && hit.frame<land+recovery;
        if(side===-1 && caught) common.add(offset);
        if(side===1 && !caught) common.delete(offset);
      }
    }
    const points=[...common];
    assert.ok(points.length>=2,id+" missing two-sided landing window");
    const ranges=[];
    for(const p of points) {
      if(ranges.at(-1)?.[1]===p-1) ranges.at(-1)[1]=p;
      else ranges.push([p,p]);
    }
    windows.push(recovery+"F："+ranges.map(([lo,hi])=>lo+"…"+hi).join(","));
  }
  return `25m 横走 ${walk.damage} 伤；出弹后 +20F 横 Step/BD 均 0 伤；二次起手相对着地 F0（低槽/过热）${windows.join(" / ")}`;
}

function chordInputs() {
  const actions={A:"main_shot",B:"melee",C:"jump"};
  const cfg=preferences(), c=new Controls(cfg), camera=new PerspectiveCamera();
  const w=projectileDuel("melody",15);
  const key=(name,down)=>c[down ? "down" : "up"](cfg.binds[0][actions[name]]);
  const tick=()=>{
    const s=unpackInput(packInput(c.get(0,1,camera)));
    c.endFrame();w.tick([s]);return s;
  };
  return {key,tick,a:w.f[0]};
}

function chords() {
  let count=0;
  for(const [keys,move] of [["AB","sub_shot"],["AC","special_shot"],["BC","special_melee"],["ABC","awaken"]]) {
    for(const gap of [0,1,2]) {
      const {key,tick,a}=chordInputs(),tank=a.boost;
      a.aw=a.def.awaken_max;
      for(const k of keys.slice(0,-1)) key(k,true);
      for(let i=0;i<gap;i++) tick();
      key(keys.at(-1),true);const s=tick();
      assert.deepEqual(s.press,[move],keys+" +"+gap);
      if(move==="awaken") assert.ok(a.awake);else assert.equal(a.move?.move_id,move);
      assert.equal(a.pos.y,0);assert.equal(a.boost,tank);assert.ok(!s.held?.main_shot);
      for(const k of keys) key(k,false);
      assert.ok(!tick().releaseShot && !a.queue.has("main_shot"));count++;
    }
  }
  const {key,tick,a}=chordInputs();
  key("A",true);
  for(let i=0;i<60;i++) tick();
  key("B",true);tick();tick();key("C",true);
  const pair=tick(),charge=a.charge;
  assert.deepEqual(pair.press,["special_melee"]);assert.ok(pair.held.main_shot);
  assert.equal(a.move?.move_id,"special_melee");assert.equal(charge,60);
  key("B",false);key("C",false);tick();key("A",false);
  assert.ok(tick().releaseShot && (a.move?.move_id==="charge_shot" || a.queue.has("charge_shot")));
  assert.equal(a.charge,0);
  const outside=chordInputs();
  outside.key("A",true);outside.tick();outside.tick();outside.tick();outside.key("B",true);
  assert.deepEqual(outside.tick().press,["melee"],"3F exceeded the chord window");
  return `AB/AC/BC/ABC × 0/1/2F：${count} 次成立，3F 分离；A 蓄 ${charge}F 独立 BC 成立，松 A 触发 CS`;
}

async function renderBudget() {
  const {measureDuelBudget,verifyDuelBudget}=await import("./measure-duel-budget.mjs");
  const r=await measureDuelBudget(stages[0]);
  verifyDuelBudget(r);
  return `档位 ${r.tiers.slice(0,3).join("/")}，非法→${r.tiers[3]}；${r.low[0]*r.low[1]}px、阴影 ${r.low[2]}²（${r.cadence.join("")}）；自适应宽 ${r.native}→${r.reduced}→${r.recovered}px；同姿态 draw calls ${r.defaultCalls}→${r.lowCalls}；首用新增 ${r.extraPrograms} 程序，预热材质/几何释放 ${r.freedMaterials}/${r.freedGeometry}`;
}

const coreMaps=stages.slice(0,2);
const entry=(id,label,subject,measure)=>({id,label,subject,measure});
export const checks=[
  entry("P0-1 #5","照射前端与防守","melody",spectrum),
  entry("P0-2 #8/9","Step、BD、惯性跳","melody",mobility),
  entry("P0-3 #3","弹头与胶囊","melody",boltHead),
  entry("P0-3 #4/6","锁角狙击","melody / ak_amiya",sniping),
  entry("P0-3 #11","术针倒地","ak_amiya",needles),
  entry("P0-4 #1/2","起手与受击剪影","chloe / melody",windup),
  entry("P0-5 #10","起身黄锁","melody",wakeGuard),
  ...fighters.map(id=>entry("P1-1 #7","立回三角",id,()=>triangle(id))),
  entry("P1-2 #12/14","外框、擦角与肩镜",coreMaps.join(" / "),
    async()=>(await import("./audit-feedback-arena.mjs")).architecture(coreMaps)),
  entry("P1-3 #13","破墙与帧同步",stages.join(" / "),
    async()=>(await import("./audit-feedback-arena.mjs")).breakable(stages)),
  entry("P1-4 #15","组合键与蓄力","melody",chords),
  entry("P2-1 #16","画质与 WebGL 预热","tidal_lock · melody / chloe",renderBudget),
];

export async function runAudit(plan=checks) {
  const rows=[];
  for(const {id,label,subject,measure} of plan) {
    try {
      const metrics=await measure();
      assert.ok(typeof metrics==="string" && metrics.trim(),"missing measurement");
      rows.push({id,label,subject,metrics,pass:true});
    } catch(error) {
      rows.push({id,label,subject,metrics:String(error?.message ?? error).replace(/\s+/g," ").trim(),pass:false});
    }
  }
  return rows;
}

export const auditExitCode=rows=>rows.length && rows.every(r=>r.pass===true) ? 0 : 1;

export function formatAudit(rows) {
  return ["编号 | 检测项 | 样板对象 | 实测关键指标 | 结果",
    ...rows.map(r=>[r.id,r.label,r.subject,r.metrics,r.pass ? "PASS" : "FAIL"].join(" | ")),
    `合计 ${rows.filter(r=>r.pass).length}/${rows.length} PASS`].join("\n");
}

export async function main(plan=checks,write=console.log) {
  const rows=await runAudit(plan);
  write(formatAudit(rows));
  return auditExitCode(rows);
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  process.exitCode=await main();
