// One real match per trial, with fixed opening positions and ordinary controller inputs.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {chromium} from "playwright";
import {projectileCasts} from "./measure-projectiles.mjs";
import openGameHome from "./ui/open-game-home.cjs";
const ids=process.argv.slice(2),out=process.env.SHOT_OUTPUT||"media/gameplay/shot-calibration/skills";
assert.ok(ids.length && ids.length<=3,"Pass 1–3 fighters per batch");
const selectedKeys=process.env.SHOT_CASES?.split(",");
const stepFrames=process.env.SHOT_STEP_FRAMES?.split(",").map(Number);
if(stepFrames)assert.ok(stepFrames.length && stepFrames.every((t,i)=>Number.isInteger(t) && t>(stepFrames[i-1]||0)));
const utilities=new Set(["phantomBash","sailWhip","mirageBird","tacticalChant","roseForm",
  "pressure","crimsonStep","frostSlideCut","veil","veilSidestep","courtWard","flameRush","crescentGuard","moonVault","saberSpin"]);
const cases=projectileCasts().filter(c=>ids.includes(c.id) && /^(charge_shot|special_shot|sub_shot)(\.|$)/.test(c.path));
const extra=cases.find(c=>c.id==="sylvie" && c.path==="charge_shot");
if(extra)cases.push({...extra,form:"sail"});
for(const c of cases.filter(c=>c.id==="ak_amiya" && !c.path.startsWith("sub_shot")))cases.push({...c,form:"chant"});
const driver=`
window.arsenal={
 async load(c,mode){
   solo=true;ids=[c.id,"melody"];stage="tidal_lock";await launch();
   if(screen!=="fight")throw Error(document.body.innerText.slice(-900));
   const [a,b]=world.f;
   a.pos.set(-8,0,-39);b.pos.set(-8+c.range,0,-39);a.face.set(1,0,0);b.face.set(-1,0,0);
   const tick=(p={})=>{stepWorld([p,{}]);acc=1/60;render(1/60);};
   for(let i=0;i<112;i++){stepWorld([{},{}]);if(i%4===0)render(4/60);}
   if(["sail","armor","chant"].includes(c.form)){
     tick({press:[c.form==="sail"?"special_melee":"sub_shot"]});
     for(let i=0;i<50;i++)tick();
     if(!(c.form==="sail"?a.phantomTicks:c.form==="armor"?a.form:a.arts?.chantUntil>a.time))throw Error("Form entry failed");
   }
   if(c.slot==="charge_shot"){
     for(let i=0;i<62;i++)tick({held:{main_shot:true}});
     if(a.charge<60)throw Error("CS did not charge");
   }
   this.c=c;this.mode=mode;this.start=world.frame;this.hp=b.hp;this.release=null;this.stepped=false;
   this.events=[];this.types={};this.firstFlight=null;this.firstContact=null;this.flags={};
   this.seenMoves=new Set();this.follow=false;
 },
 advance(){
  const c=this.c,mode=this.mode,[a,b]=world.f;
  for(let i=0;i<c.end;i++){
   const t=world.frame-this.start+1, side=c.input==="side"?-1:0,front=c.input==="front"?1:c.input==="back"?-1:0;
   let p={},d={};
   if(t===1)p=c.slot==="charge_shot"?{releaseShot:true,x:front,z:side}:{press:[c.slot],x:front,z:side};
   if(c.follow && !this.follow && a.move?.move_id==="sub_shot" && a.frame>=a.move.startup_ticks){
      p={press:["sub_shot"]};this.follow=true;
   }
   if(c.form==="counter" && t===2)d={press:["main_shot"],releaseShot:true};
   else if(mode==="shield" && (c.form!=="counter" || this.release!==null))
     d={press:(c.form==="counter"?t===this.release+1:t===1)?["shield"]:[],held:{up:true}};
   else if(mode==="step" && c.stepFrames){
     const beat=c.stepFrames.indexOf(t);
     if(beat>=0)d={z:beat%2 ? -1 : 1,press:["step"]};
   }else if(mode==="step" && this.release!==null && !this.stepped)d={z:-1,press:["step"]};
   stepWorld([p,d]);acc=1/60;render(1/60);
   const gl=view.renderer.getContext().getError();if(gl)throw Error(c.id+"/"+c.path+" WebGL "+gl+" F"+t);
   if(a.move)this.seenMoves.add(a.move.variant||a.move.projectile_visual_style||a.move.move_id);
   let impact=false,blocked=false,instant=false;
   for(const e of world.events){
    if(c.form==="counter"?e.type==="wardImpact" && e.a===a:
       e.type==="moveRelease" && e.a===a && (!c.follow || a.move?.variant===c.expected))this.release??=t;
    if(e.type==="step" && e.a===b)this.stepped=true;
    if(e.type==="hit" && e.attacker===a && (e.victim||e.a)===b)impact=true;
    if(e.type==="shieldBlock" && e.a===b)blocked=true;
    if(e.type==="tracer" && e.a===a)instant=true;
    if(impact && e.type==="hit" || ["moveRelease","shieldBlock","step","tracer","wardImpact","fire","gravityCollapse"].includes(e.type))
      this.events.push({t,type:e.type,slot:e.a?.slot,move:e.move?.variant||e.move?.move_id,damage:e.hpLost});
   }
   let farthest=-Infinity,near=false;
   for(const s of world.weapons){
     if(s.a!==a || s.type==="pending")continue;
     const type=s.type+"/"+(s.m?.variant||s.m?.projectile_visual_style||"");
     this.types[type]??={first:t,radius:s.radius??null};
     const x=s.pos?.x??a.pos.x;
     const advance=x+((s.type==="beam" || s.type==="beamTail")?s.length*(s.dir?.x||0):0)-(-8);
     farthest=Math.max(farthest,advance);if(advance>=c.range*.88)near=true;
   }
   const labels=[];
   if(!this.flags.flight && (instant || impact || blocked || farthest>=c.range*.36 || (this.release!==null && t>=this.release+(c.utility?3:75)))){
     this.flags.flight=true;labels.push("flight");this.firstFlight=t;
   }
   const contact=mode==="shield"?blocked:impact;
   if(!this.flags.verdict && (contact || (mode==="step" && this.stepped && near) || (c.utility && this.flags.flight))){
     this.flags.verdict=true;labels.push("verdict");this.firstContact=t;
   }
   if(t>=c.end){
     if(!this.flags.flight)labels.push("flight");
     if(!this.flags.verdict)labels.push("verdict");
     return {labels,done:true,t,release:this.release,moves:[...this.seenMoves],types:this.types,
       damage:this.hp-b.hp,remaining:world.weapons.filter(s=>s.a===a).length,stepped:this.stepped,events:this.events,flight:this.firstFlight,verdict:this.firstContact};
   }
   if(labels.length)return {labels,t};
  }throw Error("Missing capture end");
 }
};`;
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:"chrome",args:["--use-angle=metal","--enable-gpu","--mute-audio"]});
try{
 for(const id of ids){
  const page=await browser.newPage({viewport:{width:1280,height:720},locale:"zh-CN"});
  await page.route("**/api/game-analytics*",r=>r.fulfill({status:204}));
  await page.route("**/web/*.js*",async r=>{
    const name=new URL(r.request().url()).pathname.slice(1),main=name==="web/main.js";
    if(!main && !process.env.SHOT_CODE_SOURCE)return r.continue();
    const s=process.env.SHOT_CODE_SOURCE?await fs.readFile(path.join(process.env.SHOT_CODE_SOURCE,name),"utf8"):await (await r.fetch()).text();
    await r.fulfill({contentType:"application/javascript",body:main?s.replace(/requestAnimationFrame\(loop\);\s*$/,driver):s});
  });
  try{
   await openGameHome(page,process.env.COMBAT_URL||"http://127.0.0.1:4174/");
   for(const spec of cases.filter(c=>c.id===id)){
    const {form,path:slotPath,move:m}=spec,key=[id,form,slotPath].join("--"),slot=slotPath.split(".")[0];
    if(selectedKeys && !selectedKeys.includes(key))continue;
    if(process.env.SHOT_FILTER && !key.includes(process.env.SHOT_FILTER))continue;
    if(process.env.SHOT_RESUME && await fs.stat(path.join(out,key+".json")).catch(()=>false))continue;
    const expected=m.variant||m.projectile_visual_style||m.move_id;
    const utility=form!=="counter" && (utilities.has(m.variant) || !m.variant && !m.projectile_visual_style && !m.is_beam &&
      (slot==="sub_shot" && ["polearm_z","knight_x","pyro_f"].includes(id) || id==="rin" && slot==="special_shot"));
    const c={id,form,path:slotPath,slot,input:m.input,follow:slotPath.endsWith(".followup"),expected,utility,
      range:Number(process.env.SHOT_RANGE||25),
      stepFrames,end:Number(process.env.SHOT_END)||Math.max(185,Math.min(355,m.active_ticks+m.startup_ticks+150))};
    const results={};
    for(const mode of stepFrames?["step"]:utility?["still"]:["still","shield","step"]){
      await page.evaluate(([c,mode])=>arsenal.load(c,mode),[c,mode]);
      for(;;){
       const s=await page.evaluate(()=>arsenal.advance());
       for(const label of s.labels){
        if(mode==="still" && label==="flight" || label==="verdict" && !utility)
         await page.screenshot({path:path.join(out,key+"-"+(label==="flight"?"flight":mode)+".jpg"),quality:89});
       }
       if(s.done){
         if(stepFrames){
           assert.deepEqual(s.events.filter(e=>e.type==="step" && e.slot===1).map(e=>e.t),stepFrames);
           assert.equal(s.damage,0);assert.equal(s.remaining,0);
           await page.screenshot({path:path.join(out,key+"-end.jpg"),quality:89});
         }
         results[mode]=s;break;
       }
      }
      assert.ok(results[mode].moves.includes(expected),key+" expected "+expected+" got "+results[mode].moves.join(","));
      if(form==="counter")assert.ok(results[mode].events.some(e=>e.type==="wardImpact"),"Mirror did not trigger in "+mode);
    }
    await fs.writeFile(path.join(out,key+".json"),JSON.stringify({c,results},null,2)+"\n");
    console.log(key,...Object.values(results).map(r=>r.damage));
   }
  }finally{await page.close();}
 }
}finally{await browser.close();}
