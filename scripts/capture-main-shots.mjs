// Controlled inputs in the shipping game. Only the local test page's clock
// and spawn positions are driven here; every contact goes through stepWorld.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {chromium} from "playwright";
import openGameHome from "./ui/open-game-home.cjs";

const pilots=process.argv.slice(2);
assert.ok(pilots.length,"Pass the pilot IDs for one batch");
const output=process.env.SHOT_OUTPUT || "media/gameplay/main-shots";
const url=process.env.COMBAT_URL || "http://127.0.0.1:4174/";
const driver=`
window.shotTake={
  async load(pilot){
    solo=true;ids=[pilot,"melody"];stage="tidal_lock";
    await launch();
    if(screen!=="fight") throw Error("Fight failed to load: "+screen);
    if(!this.renderTap){
      const renderer=view.renderer,draw=renderer.render.bind(renderer);
      renderer.render=(scene,camera)=>{if(scene===view.scene)this.lens=camera;return draw(scene,camera);};
      this.renderTap=true;
    }
  },
  background(){
    const objects=[...view.visual.values()].filter(obj=>obj.visible);
    for(const obj of objects)obj.visible=false;
    try{view.renderer.render(view.scene,this.lens);}finally{for(const obj of objects)obj.visible=true;}
  },
  reset(range,form,sky=false){
    const [a,b]=world.f;
    a.pos.set(-8,0,-39);b.pos.copy(a.pos);b.pos.x+=range;
    a.face.set(1,0,0);b.face.set(-1,0,0);
    for(let t=0;t<115;t++){stepWorld([{},{}]);if(t%4===0)render(4/60);}
    if(form){
      const key=form==="sail"?"special_melee":"sub_shot";
      for(let t=0;t<45;t++){stepWorld([t===0?{press:[key]}:{},{}]);render(1/60);}
      if(!(form==="sail"?a.phantomTicks:form==="armor"?a.form:a.arts?.chantUntil>a.time))
        throw Error("Failed to activate "+form);
    }
    if(sky){
      const rise=range*.67;
      b.pos.set(a.pos.x+Math.sqrt(range*range-rise*rise),a.pos.y+rise,a.pos.z);
      b.vel.y=5;b.ground=false;
      for(let t=0;t<30;t++)render(1/60);
    }
    this.start=world.frame;this.release=null;this.records=[];this.distance=range;this.form=form;
    this.fired=0;this.stepped=false;
    this.initialHP=b.hp;this.origin=a.pos.clone();this.axis=b.pos.clone().sub(a.pos).normalize();
    return {range:a.pos.distanceTo(b.pos),hp:b.hp};
  },
  tick(mode){
    const [a,b]=world.f,age=world.frame-this.start;
    const ready=this.release!==null && (mode==="earlyStep" || this.form!=="armor" || this.fired>=a.kit.main_shot.burst_count);
    const defense=mode==="guard" ? {press:age===0?["shield"]:[],held:{up:true}} :
      (mode==="step" || mode==="earlyStep") && ready && !this.stepped ? {z:-1,press:["step"]} : {};
    stepWorld([age===0?{press:["main_shot"],releaseShot:true}:{},defense]);
    acc=1/60;render(1/60);
    for(const e of world.events){
      if(e.type==="moveRelease" && e.a===a)this.release=world.frame;
      if(e.type==="fire" && e.a===a)this.fired++;
      if(e.type==="step" && e.a===b)this.stepped=true;
      if(["hit","shieldBlock","step","moveRelease","wall"].includes(e.type) || (this.form==="armor" && e.type==="fire"))
        this.records.push({type:e.type,t:world.frame-this.start,slot:e.a?.slot,
          damage:e.hpLost,point:e.contactPoint?.toArray()});
    }
    const payload=world.weapons.find(s=>s.a===a && ["limb","bolt","beam"].includes(s.type) && s.phase!=="return");
    const head=payload && (payload.type==="beam"?payload.pos.clone().addScaledVector(payload.dir,payload.length):payload.pos);
    const plane=head ? head.clone().sub(this.origin).dot(this.axis) : null;
    const ret=document.getElementById("reticle"),fx=view.models[1].impact;
    let pixel=null;
    if(head){
      const camera=view.cameraFor(0);
      const p=head.clone().applyMatrix4(view.listenerFor(0).matrixWorld.clone().invert()).applyMatrix4(camera.projectionMatrix);
      pixel=[Math.round((1+p.x)*innerWidth/2),Math.round((1-p.y)*innerHeight/2)];
    }
    return {t:world.frame-this.start,hp:b.hp,initialHP:this.initialHP,records:this.records,
      plane,pixel,diameter:payload?.radius*2||null,release:this.release===null?null:this.release-this.start,
      confirm:Number(ret.style.getPropertyValue("--confirm")),lockSize:ret.style.backgroundSize,
      guard:ret.dataset.hit==="guard",flash:fx.root.visible && fx.contact.visible,
      reticleVisible:!ret.hidden,range:a.pos.distanceTo(b.pos),gl:view.renderer.getContext().getError()};
  },
  until(mode,phase){
    for(let i=0;i<180;i++){
      const s=this.tick(mode);
      if(phase==="flight" && s.plane>=this.distance*.42)return s;
      if(phase==="farFlight" && s.plane>=this.distance*.78)return s;
      if(phase==="contact" && ((mode==="step" && s.plane>=this.distance-.8) ||
        (mode!=="step" && s.records.some(e=>e.type===(mode==="guard"?"shieldBlock":"hit"))))) return s;
      if(phase==="end" && s.t>=155)return s;
      if(s.t>=155)throw Error("No "+phase+" for "+mode+" "+JSON.stringify(s));
    }
  }
};
`;
await fs.mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:"chrome",args:["--use-angle=metal","--enable-gpu","--mute-audio"]});
try{
  for(const take of pilots){
    const [pilot,form]=take.split("+");
    const range=Number(process.env.SHOT_RANGE || (pilot==="rin"?17:25));
    assert.ok(range>0 && Number.isFinite(range),"Invalid capture range");
    const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1,locale:"zh-CN"});
    const errors=[],gpuMessages=[];
    const sourceRoot=process.env.SHOT_CODE_SOURCE;
    if(sourceRoot)await page.route("**/web/*.js*",async r=>{
      const key=new URL(r.request().url()).pathname.slice(1);
      await r.fulfill({contentType:"application/javascript",body:await fs.readFile(path.join(sourceRoot,key),"utf8")});
    });
    if(process.env.SHOT_ART_REFERENCE){
      const art=["shot-particles","projectile-models","projectile-surface","originium-art","ice-crystal"];
      for(const name of art)await page.route("**/web/"+name+".js*",async r=>{
        await r.fulfill({contentType:"application/javascript",body:await fs.readFile(path.join(process.env.SHOT_ART_REFERENCE,"web",name+".js"),"utf8")});
      });
    }
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{
      const message=m.text();
      if(/WebGL|GL_INVALID|shader error/i.test(message))gpuMessages.push(message);
      if(m.type()==="error" && /WebGLProgram|Shader Error/.test(message))errors.push(message);
    });
    await page.route("**/api/game-analytics*",route=>route.fulfill({status:204}));
    await page.route("**/web/main.js*",async route=>{
      const response=await route.fetch(),source=sourceRoot?await fs.readFile(path.join(sourceRoot,"web/main.js"),"utf8"):await response.text();
      const ending=/requestAnimationFrame\(loop\);\s*$/;
      assert.match(source,ending);
      await route.fulfill({response,body:source.replace(ending,"")+driver});
    });
    try{
      await openGameHome(page,url);
      const result={pilot,form:form||"base",stage:"tidal_lock",viewport:[1280,720],cases:{}};
      if(process.env.SHOT_BACKGROUND){
        const sky=process.env.SHOT_BACKGROUND==="sky";
        await page.evaluate(id=>shotTake.load(id),pilot);
        const start=await page.evaluate(args=>shotTake.reset(...args),[range,form,sky]);
        const samples={start};
        for(const phase of ["flight","farFlight"]){
          samples[phase]=await page.evaluate(phase=>shotTake.until("hit",phase),phase);
          assert.equal(samples[phase].gl,0);assert.deepEqual(errors,[]);
          await page.screenshot({path:path.join(output,take+"-"+phase+".png")});
          await page.evaluate(()=>shotTake.background());
          await page.screenshot({path:path.join(output,take+"-"+phase+"-background.png")});
        }
        await fs.writeFile(path.join(output,take+".json"),JSON.stringify(samples,null,2)+"\n");
        continue;
      }
      for(const mode of ["hit","guard","step"]){
        await page.evaluate(id=>shotTake.load(id),pilot);
        const start=await page.evaluate(([range,form])=>shotTake.reset(range,form),[range,form]);
        assert.ok(Math.abs(start.range-range)<.1,JSON.stringify(start));
        const run=(phase)=>page.evaluate(([mode,phase])=>shotTake.until(mode,phase),[mode,phase]);
        const flight=await run("flight");
        if(mode==="hit")await page.screenshot({path:path.join(output,take+"-flight.jpg"),quality:94});
        const contact=await run("contact");
        await page.screenshot({path:path.join(output,take+"-"+mode+".jpg"),quality:94});
        const end=await run("end");
        for(const [phase,sample] of Object.entries({flight,contact,end})){
          assert.equal(sample.gl,0,[take,mode,phase,"WebGL",sample.gl,...errors,...gpuMessages.slice(0,5)].join("\n"));
        }
        assert.equal(contact.reticleVisible,true);
        assert.equal(end.hp<start.hp,mode==="hit",JSON.stringify(end));
        assert.equal(end.records.some(e=>e.type==="hit"),mode==="hit");
        assert.equal(contact.guard,mode==="guard");
        if(mode==="hit")assert.ok(contact.flash && contact.confirm>0 && parseFloat(contact.lockSize)<100,JSON.stringify(contact));
        else {
          assert.equal(contact.flash,false);
          assert.equal(parseFloat(contact.lockSize),100);
          assert.equal(contact.confirm>0,mode==="guard");
          assert.equal(end.records.some(e=>e.type==="shieldBlock"),mode==="guard");
          assert.equal(end.records.some(e=>e.type==="step"),mode==="step");
        }
        result.cases[mode]={start,flight,contact,end};
        console.log(take,mode,contact.t,start.hp-end.hp);
      }
      if(form==="armor"){
        await page.evaluate(id=>shotTake.load(id),pilot);
        const start=await page.evaluate(([range,form])=>shotTake.reset(range,form),[range,form]);
        const contact=await page.evaluate(()=>shotTake.until("earlyStep","contact"));
        await page.screenshot({path:path.join(output,take+"-early-step.jpg"),quality:94});
        const end=await page.evaluate(()=>shotTake.until("earlyStep","end"));
        assert.equal(contact.gl,0);assert.equal(end.gl,0);
        assert.ok(end.hp<start.hp && end.hp>result.cases.hit.end.hp);
        const shots=end.records.filter(e=>e.type==="fire");
        const step=end.records.find(e=>e.type==="step");
        assert.equal(shots.length,6);
        assert.ok(shots[0].t<step.t && step.t<shots.at(-1).t);
        result.earlyStep={start,contact,end};
      }
      assert.deepEqual(errors,[]);
      await fs.writeFile(path.join(output,take+".json"),JSON.stringify(result,null,2)+"\n");
      if(process.env.SHOT_FILM_DIR){
        for(const mode of ["hit","guard","step"]){
          await page.evaluate(id=>shotTake.load(id),pilot);
          await page.evaluate(([range,form])=>shotTake.reset(range,form),[range,form]);
          const dir=path.join(process.env.SHOT_FILM_DIR,take,mode);
          await fs.mkdir(dir,{recursive:true});
          for(let tick=1;tick<=85;tick++){
            await page.evaluate(mode=>shotTake.tick(mode),mode);
            await page.screenshot({path:path.join(dir,String(tick).padStart(3,"0")+".jpg"),quality:94});
          }
        }
      }
    }finally{await page.close();}
  }
}finally{await browser.close();}
