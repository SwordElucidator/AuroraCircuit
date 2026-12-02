import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {reviewPage} from "./ui/shot-review-match.mjs";
function driver(){
 let lens;
 window.airSetup=async()=>{solo=true;ids=["sylvie","melody"];stage="tidal_lock";await launch();if(screen!=="fight")throw Error(screen);
  if(!view.renderer.shotProbe){const draw=view.renderer.render.bind(view.renderer);
    view.renderer.render=(scene,camera)=>{if(scene===view.scene)lens=camera;return draw(scene,camera);};
    view.renderer.shotProbe=true;}
 };
 window.airRun=async(cfg,live=false,photo=0)=>{
  const {FIGHTER_RADIUS:R,FIGHTER_HEIGHT:H}=await import("/web/arena-collision.js");
  // The same control sequence is scouted on Match, then replayed via stepWorld and the retail HUD.
  const w=live?world:new Match(data,ids,data.stages[stage],view);
  const [a,b]=w.f;const tick=inputs=>{if(live){stepWorld(inputs);acc=1/60;render(1/60);}else w.tick(inputs);};
  a.pos.set(-8,0,-39);b.pos.set(17,0,-39);a.face.set(1,0,0);b.face.set(-1,0,0);
  for(let n=0;n<115;n++)tick([{},{}]);
  const dy=cfg.mode==="bd"?0:cfg.mode==="down"?-18.7:18.7;
  a.pos.y=dy<0?-dy:cfg.mode==="bd"?5:0;b.pos.y=dy>0?dy:cfg.mode==="bd"?5:0;
  b.pos.x=a.pos.x+Math.sqrt(cfg.range**2-dy**2);
  a.vel.y=a.pos.y>0?cfg.va:0;b.vel.y=b.pos.y>0?cfg.vb:0;
  a.ground=a.pos.y===0;b.ground=b.pos.y===0;
  if(live)for(let i=0;i<35;i++)render(1/60);
  const hp=b.hp;let min=Infinity,closest=0,contact,release,pitch,bdFrames=0,nearMotion,nearPose,nearBDTicks=0,nearLateralSpeed=0,heldTicks=0,minimumFlight=Infinity;
  // Simulate the shot's swept centre segment against the two rounded fighter caps.
  function clearance(s,last){
   const lo=last.clone().addScaledVector(s.dir,-s.back),hi=s.pos.clone().addScaledVector(s.dir,s.front);
   const v=hi.clone().sub(lo),len=v.lengthSq(),delta=b.pos.clone().sub(lo);
   function gap(y){
    const u=Math.max(0,Math.min(1,(delta.x*v.x+(delta.y+y)*v.y+delta.z*v.z)/(len||1)));
    return Math.hypot(delta.x-u*v.x,delta.y+y-u*v.y,delta.z-u*v.z);
   }
   let l=R,h=H-R;for(let i=0;i<22;i++){const t=(h-l)/3;if(gap(l+t)<gap(h-t))h-=t;else l+=t;}
   return Math.min(gap(R),gap(H-R),gap((h+l)/2))-s.radius-R;
  }
  for(let n=1;n<=100;n++){
   const shot=w.weapons.find(s=>s.a===a && s.type==="bolt"),last=shot?.pos.clone();
   const bd=n>=cfg.on && cfg.on>0;
   const movingTicks=heldTicks,previousSpeed=b.vel.z;
   const d=bd?{z:cfg.turn && n>=cfg.turn ? 1 : -1,held:{boost:true},press:n===cfg.on?["boost"]:[]}: {};
   tick([n===1?{press:["main_shot"],releaseShot:true}:{},d]);
   if(b.mobility==="bd"){bdFrames++;heldTicks++;}else heldTicks=0;
   const now=shot??w.weapons.find(s=>s.a===a && s.type==="bolt");
   if(now){
     if(!release){release=n;pitch=Math.asin(now.dir.y)*180/Math.PI;}
     const gap=clearance(now,last??now.pos);
     if(gap<min){min=gap;closest=n;nearMotion=b.mobility;nearPose=b.pos.toArray();nearBDTicks=movingTicks;nearLateralSpeed=previousSpeed;}
     if(!contact)minimumFlight=Math.min(minimumFlight,gap);
   }
   const e=w.events.find(e=>e.type==="hit" && e.attacker===a && e.a===b);
   if(e && !contact){
     const p=e.contactPoint;const y=Math.max(b.pos.y+R,Math.min(b.pos.y+H-R,p.y));
     contact={bdTicksBefore:movingTicks,lateralSpeedBefore:previousSpeed,tick:n,damage:e.hpLost,point:p.toArray(),surfaceError:Math.abs(Math.hypot(p.x-b.pos.x,p.y-y,p.z-b.pos.z)-R),mobility:bd?"held BD":b.mobility};
   }
   if(live && n===photo){
     const ret=document.getElementById("reticle"),fx=view.models[1].impact;
     const feedback={flash:fx.root.visible && fx.contact.visible,pulse:Number(ret.style.getPropertyValue("--confirm")),lock:parseFloat(ret.style.backgroundSize),visible:!ret.hidden,gl:view.renderer.getContext().getError()};
     if(feedback.flash && contact){
       const impact=b.pos.clone().fromArray(contact.point);
       feedback.anchorError=fx.at.distanceTo(impact);
       const p=impact.project(lens),q=fx.contact.getWorldPosition(b.pos.clone()).project(lens);
       feedback.screenErrorPx=Math.hypot((p.x-q.x)*innerWidth/2,(p.y-q.y)*innerHeight/2);
     }
     await window.airPhoto(feedback);
   }
  }
  return {cfg,release,pitch,hpLost:hp-b.hp,min,closest,nearMotion,nearPose,nearBDTicks,nearLateralSpeed,contact,bdFrames,minimumFlight};
 };
}
const root=process.argv[2]||".",dir="media/gameplay/shot-expansion/air";await fs.mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:"chrome",args:["--use-angle=metal","--enable-gpu","--mute-audio"]});
try{
 const {page,errors}=await reviewPage(browser,root,driver);
 await page.evaluate(()=>airSetup());
 const crossOnly=process.env.SHOT_AIR_CROSS_ONLY==="1";
 const selected=await page.evaluate(async crossOnly=>{
  const choices={};
  for(const mode of crossOnly?[]:["down","up","bd"]){
   const candidates=[];
   for(const speed of (mode==="up"?[10,14,18,22,26]:mode==="bd"?[0,4,10,14,18,22]:[7])){
    for(const range of [23,24,25,26,27])for(let on=0;on<=58;on++){
      if(mode==="bd" && on===0)continue;
      const r=await airRun({mode,range,va:7,vb:speed,on});
      if(!r.release || (mode!=="bd" && Math.abs(r.pitch)<38))continue;
      candidates.push(r);
    }
   }
   const hits=candidates.filter(r=>r.contact && (mode!=="bd" || r.bdFrames>0 && r.cfg.on<r.contact.tick));
   const misses=candidates.filter(r=>!r.contact && r.min>=-.0001 && (mode!=="bd" || r.nearMotion==="bd"));
   hits.sort((a,b)=>Math.abs(a.min)-Math.abs(b.min)||Math.abs(a.cfg.range-25)-Math.abs(b.cfg.range-25));
   misses.sort((a,b)=>a.min-b.min);
   const clean=candidates.filter(r=>mode==="bd" && !r.contact && r.nearMotion==="bd" && r.cfg.on<=r.release && r.bdFrames>=20).sort((a,b)=>Math.abs(a.cfg.range-25)-Math.abs(b.cfg.range-25));
   if(!hits.length || !misses.length)throw Error(mode+" hits "+hits.length+" misses "+misses.length+" pitches "+candidates.map(r=>r.pitch).slice(0,5));
   choices[mode+"-hit"]=hits[0];choices[mode+"-graze"]=misses[0];if(clean.length)choices["bd-clean"]=clean[0];
  }
  const turns=[];
  for(let range=23;range<=27;range+=.25)for(const vb of [0,7])for(let turn=24;turn<=58;turn++){
    const run=await airRun({mode:"bd",range,va:7,vb,on:1,turn});
    if(run.nearBDTicks>=18 && Math.abs(run.nearLateralSpeed)>1.2)turns.push(run);
  }
  const passed=turns.filter(r=>r.contact && r.contact.bdTicksBefore>=18).sort((a,b)=>Math.abs(b.contact.lateralSpeedBefore)-Math.abs(a.contact.lateralSpeedBefore));
  const missed=turns.filter(r=>!r.contact && r.min>=0).sort((a,b)=>a.min-b.min);
  if(!passed.length || !missed.length)throw Error("Continuous lateral BD did not cross the flight lane");
  choices["bd-cross-hit"]=passed[0];choices["bd-cross-graze"]=missed[0];
  return choices;
 },crossOnly);
 console.log("selected",Object.entries(selected).map(([k,v])=>[k,v.cfg,v.min,v.pitch]));
 let file,feedback;await page.exposeFunction("airPhoto",async state=>{feedback=state;await page.screenshot({path:file,quality:94});});
 const result=crossOnly?JSON.parse(await fs.readFile(path.join(dir,"results.json"),"utf8")):{};
 for(const [k,trial] of Object.entries(selected)){
   file=path.join(dir,k+".jpg");feedback=null;
   await page.evaluate(()=>airSetup());
   const f=trial.contact?.tick??trial.closest;
   const run=await page.evaluate(([cfg,f])=>airRun(cfg,true,f),[trial.cfg,f]);
   assert.equal(run.hpLost,trial.hpLost);assert.ok(feedback.visible);assert.equal(feedback.gl,0);
   assert.equal(feedback.flash,!!run.contact);assert.equal(feedback.lock<100,!!run.contact);
   assert.equal(feedback.pulse>0,!!run.contact);
   if(run.contact)assert.ok(run.contact.surfaceError<.015 && feedback.anchorError<1e-6 && feedback.screenErrorPx<1,JSON.stringify(run));
   else if(k.endsWith("graze"))assert.ok(run.min>=0 && run.min<.12,k+" "+run.min);
   result[k]={...run,feedback,photo:f};console.log(k,run.hpLost,run.min,run.pitch,feedback);
 }
 assert.deepEqual(errors,[]);await fs.writeFile(path.join(dir,"results.json"),JSON.stringify(result,null,2)+"\n");
}finally{await browser.close();}
