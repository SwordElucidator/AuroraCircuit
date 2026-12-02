import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {chromium} from "playwright";
import {reviewPage} from "./ui/shot-review-match.mjs";

// key, character, slot, form, direction, delivery to observe
const cases=[
 ["overheadPulse","chloe","special_shot","","","overheadPulse"],
 ["prismFunnel","caster_a","sub_shot","","","crystal_lance"],
 ["roseRocket","mecha_s","special_shot"],
 ["fullSpectrum","melody","special_shot","","","beam"],["prismChord","melody","charge_shot"],
 ["orbitBlades","dual_k","sub_shot","","back"],["wardReturn","eleanor","sub_shot","","counter"],
 ["zoomLauncher","noel","charge_shot"],["spiritBurst","ak_amiya","special_shot"],["emotionFlare","ak_amiya","charge_shot"],
 ["harmonica","sylvie","special_shot","sail"],
 ["relay","chloe","main_shot","","","limb"],
 ["bindArray","chloe","charge_shot","","","bind"],
 ["satellites","chloe","special_shot","","","satellitePulse"],
 ["satelliteBinder","chloe","special_shot","","","bind"],
 ["frostOrbit","caster_a","sub_shot","","back","orbiter"],
 ["crystalLances","caster_a","charge_shot","","side"],
 ["microMissileArc","mecha_s","charge_shot","armor","back"],
 ["finger","melody","main_shot"],["twinRail","melody","sub_shot"],
 ["saya","rin","main_shot"],["moonClaw","yura","main_shot"],["lunarPair","yura","charge_shot"],
 ["frost","pyro_f","main_shot"],["twinKunai","pyro_f","special_shot","","side"],
 ["storm","dual_k","main_shot"],["katana","dual_k","sub_shot"],
 ["dragon","polearm_z","main_shot"],["guardSnipe","polearm_z","sub_shot","","follow"],
 ["votive","knight_x","main_shot"],["judgment","knight_x","charge_shot"],
 ["quaver","suzune","main_shot"],["minorChord","suzune","charge_shot"],
 ["meridianPoint","meridian","main_shot"],["giltRay","eleanor","main_shot","","","beam"],
 ["starBall","eleanor","charge_shot"],["vsbrPair","noel","sub_shot"],["artsCrossfire","ak_amiya","special_shot","","side"]
];

function driver(){
 const tick=(p={},d={})=>{stepWorld([p,d]);acc=1/60;render(1/60);};
 let camera;
 window.probeShot=async function([key,id,slot,form,input,wanted="bolt"],sky){
   solo=true;ids=[id,"melody"];stage="tidal_lock";await launch();
   if(screen!=="fight")throw Error(document.body.innerText.slice(-600));
   const [a,b]=world.f,range=25;
   // Across the water the sky panorama has an open horizon between the two islands.
   const yaw=sky ? .78 : 0, cos=Math.cos(yaw),sin=Math.sin(yaw);
   const {BIND_RADIUS}=await import("/web/beam-flight.js");
   if(!view.renderer.userDataReviewTap){
     const orig=view.renderer.render.bind(view.renderer);
     view.renderer.render=(scene,cam)=>{if(scene===view.scene)camera=cam;return orig(scene,cam);};
     view.renderer.userDataReviewTap=true;
   }
   a.pos.set(-8,0,-39);b.pos.set(17,0,-39);a.face.set(1,0,0);b.face.set(-1,0,0);
   for(let i=0;i<115;i++)tick();
   if(form){tick({press:[form==="sail"?"special_melee":"sub_shot"]});for(let i=0;i<50;i++)tick();}
   if(slot==="charge_shot"){for(let i=0;i<62;i++)tick({held:{main_shot:true}});if(a.charge<60)throw Error("CS not charged");}
   if(sky){
     const rise=(key==="vsbrPair"||key==="zoomLauncher")?10:key==="wardReturn"?1:21;b.pos.set(-8+Math.sqrt(range*range-rise*rise),rise,-39);b.ground=false;b.vel.y=7;
     if(key==="wardReturn"){a.pos.y=18;a.ground=false;a.vel.y=11;b.pos.y+=18;b.vel.y=12;}
     if(key==="vsbrPair"||key==="zoomLauncher"){a.pos.y=6;a.ground=false;a.vel.y=5;b.pos.y+=6;}
     const horizontal=b.pos.x-a.pos.x;
     b.pos.x=a.pos.x+horizontal*cos;b.pos.z=a.pos.z+horizontal*sin;
     a.face.set(cos,0,sin);b.face.set(-cos,0,-sin);
     for(let j=0;j<35;j++)render(1/60);
   }else if(key==="overheadPulse"){
     a.pos.y=14;a.ground=false;a.vel.y=12;b.pos.x=a.pos.x+Math.sqrt(range*range-14*14);
     for(let j=0;j<35;j++)render(1/60);
   }
   const startRange=a.pos.distanceTo(b.pos),origin=a.pos.clone(),axis=b.pos.clone().sub(a.pos).normalize();
   const backward=input==="back" ? -1 : 0, sideways=input==="side" ? -1 : 0;
   const dir={x:backward*cos-sideways*sin,z:backward*sin+sideways*cos};
   let follow=false;const kinds=new Set(),opening=[];
   for(let frame=1;frame<=210;frame++){
     let cmd=frame===(sky && key==="wardReturn"?21:1)?(slot==="charge_shot"?{...dir,releaseShot:true}:{...dir,press:[slot],releaseShot:slot==="main_shot"}):{};
     if(input==="follow" && !follow && a.move?.move_id===slot && a.frame>=a.move.startup_ticks){cmd={press:[slot]};follow=true;}
     tick(cmd,input==="counter" && frame===2?{press:["main_shot"],releaseShot:true}:sky && frame>22?{held:{jump:true}}:{});
     if(frame<=35 && (frame<3 || world.events.length || frame%5===0)) opening.push([frame,a.move?.variant,a.frame,a.pos.toArray(),a.ammo[slot]?.n,b.pos.toArray(),world.events.map(e=>e.type)]);
     const options=[];
     for(const s of world.weapons){
       if(s.a!==a||!s.pos)continue;
       kinds.add(s.type+"/"+s.m?.variant+"/"+s.m?.projectile_visual_style);
       const bind=wanted==="bind",ray=wanted==="beam"||bind;
       if(bind ? !(s.type==="limb" && s.phase==="bind" && s.beamLength>=10) :
         wanted==="orbiter"?s.type!=="bolt"||s.m.variant!=="frostOrbit":
         wanted==="satellitePulse" || wanted==="overheadPulse"?s.type!=="bolt"||s.m.variant!==wanted:
         wanted==="crystal_lance"?s.type!=="bolt" || s.m.projectile_visual_style!==wanted:
         s.type!==wanted || s.phase==="return")continue;
       if(s.type==="bolt" && s.age<3)continue;
       const length=bind?s.beamLength:s.length;
       const sample=s.pos.clone();if(ray)sample.addScaledVector(s.dir,length*.68);
       const depth=sample.clone().sub(origin).dot(axis);
       if((wanted==="orbiter" || wanted==="crystal_lance") && depth<16)continue;
       if(!bind && !["satellitePulse","overheadPulse","orbiter","crystal_lance"].includes(wanted) &&
         depth<(key==="wardReturn"?(sky?20:4):["katana","orbitBlades"].includes(key)?(sky?10:7):(sky?15:12)))continue;
       const p=sample.clone().project(camera);
       const pixel=[Math.round((1+p.x)*innerWidth/2),Math.round((1-p.y)*innerHeight/2)];
       if(p.z>=1 || pixel[0]<85 || pixel[0]>innerWidth-85 || pixel[1]<80 || pixel[1]>innerHeight-85)continue;
       options.push({s,pixel,sample,depth});
     }
     if(!options.length)continue;
     const {s,pixel,sample,depth}=options[0];
     window.shotBackdrop=()=>{
       const visible=[...view.visual.values()].filter(o=>o.visible);
       for(const o of visible)o.visible=false;
       try{view.renderer.render(view.scene,camera);}finally{for(const o of visible)o.visible=true;}
     };
     return {key,id,slot,form:form||"base",frame,startRange,pixel,world:sample.toArray(),depth,
       type:s.type,variant:s.m.variant,style:s.m.projectile_visual_style,radius:s.radius??null,diameter:wanted==="bind"?2*BIND_RADIUS:s.radius*2||null,
       seen:[...kinds],gl:view.renderer.getContext().getError()};
   }
   throw Error("No sample "+key+" "+sky+" "+JSON.stringify({kinds:[...kinds],opening}));
 };
}
const [root,output,...ids]=process.argv.slice(2);
assert.ok(root && output && ids.length>=1 && ids.length<=4);
const browser=await chromium.launch({channel:"chrome",args:["--use-angle=metal","--enable-gpu","--mute-audio"]});
try{
 const {page,errors}=await reviewPage(browser,root,driver,undefined,process.env.SHOT_SEED?Number(process.env.SHOT_SEED):undefined);
 for(const c of cases.filter(c=>ids.includes(c[1]) && (!process.env.SHOT_KEY || process.env.SHOT_KEY.split(",").includes(c[0])))){
  for(const scene of process.env.SHOT_SCENE?[process.env.SHOT_SCENE]:["sand","sky"]){
   const dir=path.join(output,scene);await fs.mkdir(dir,{recursive:true});
   const prefix=path.join(dir,c[0]);
   if(await fs.stat(prefix+".json").catch(()=>false))continue;
   const data=await page.evaluate(([c,sky])=>probeShot(c,sky),[c,scene==="sky"]);
   assert.equal(data.gl,0);assert.deepEqual(errors,[]);
   await page.screenshot({path:prefix+".png"});
   await page.evaluate(()=>shotBackdrop());
   await page.screenshot({path:prefix+"-background.png"});
   await fs.writeFile(prefix+".json",JSON.stringify(data,null,2)+"\n");
   console.log(c[0],scene,data.frame,data.pixel,data.style);
  }
 }
}finally{await browser.close();}
