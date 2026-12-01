// Reproducible fixed-tick photographs through the lobby, combat renderer and results screen.
const openGameHome = require("./ui/open-game-home.cjs");
const fs=require("node:fs");
const path=require("node:path");
const {chromium}=require("playwright");
const [url,out="media/rsi-sylvie/scenes"]=process.argv.slice(2);
async function shoot() {
  const browser=await chromium.launch({channel:"chrome",args:["--use-angle=metal","--mute-audio"]});
  const page=await browser.newPage({viewport:{width:1920,height:1080}});
  const errors=[],frames={};
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text()+" "+m.location().url)});
  fs.mkdirSync(out,{recursive:true});
  try {
    await page.route("**/web/main.js",async route=>{
      const response=await route.fetch(),source=await response.text();
      await route.fulfill({response,body:source.replace("function loop(now) {","function loop(now) { if(window.manualTake) return;")+ `
window.take={
  restart(range=10) {
    window.manualTake=true;this.braced=false;
    world=new Match(data,ids,data.stages[stage],view);
    const [a,b]=world.f;
    b.pos.copy(a.pos).addScaledVector(a.face,range);
    view.motion=[];view.cameras=[];view.sortieAt=0;
    finishShot=finishResult=victoryScene=null;
    setupHud();resume();playSortie();render(0);
  },
  step(n=1,input={}) {
    for(let i=0;i<n;i++){
      if(screen==="end")drawVictory(1/60);
      else if(screen==="finish")drawFinish(1/60);
      else {stepWorld([i?(input.held?{held:input.held}:{}):input,this.braced?{held:{up:true}}:{}]);if(screen==="fight")render(1/60);}
    }
  },
  arm(){world.f[0].aw=100},
  async opponentBolt(){
    const [a,b]=world.f;
    const {dispatch}=await import("/web/weapons.js");
    dispatch(world,b,a,b.kit.main_shot);
    const bolt=world.weapons.at(-1);this.probe=bolt;return bolt.locked;
  },
  async brace(){
    const {startShield}=await import("/web/shield.js");startShield(world.f[1]);this.braced=true;
  },
  frontalHit(){
    const [a,b]=world.f,hp=a.hp;
    world.events=[];
    const hit=world.hit(b,a,b.kit.main_shot,"shot",a.pos.clone().sub(b.pos).normalize());
    view.events(world.events);render(0);
    return {blocked:!hit,retained:a.hp===hp,events:world.events.map(e=>e.type)};
  },
  hit(){const [a,b]=world.f;b.hp=1;b.cost=b.def.cost;b.down=b.guard=b.escapeGuard=b.wake=0;world.hit(a,b,a.kit.melee,"contact");this.step()},
  endBlink(t){victoryScene.ticks=t;drawVictory(0)},
  status(){const a=world.f[0],cur=view.models[0];let gripErrorM;
    if(a.move?.meleeBranch==="finish"){
      const local=cur.gear[0].group.worldToLocal(cur.phantom.wrist.getWorldPosition(a.pos.clone()));
      gripErrorM=local.distanceTo(a.pos.clone().set(0,-.09,0));
    }
    return {gripErrorM,screen,frame:world.frame,age:a.frame,variant:a.move?.variant??a.move?.move_id,burst:world.burstCutIn?.remaining??0,
    light:a.phantomTicks,branch:a.move?.meleeBranch,hp:world.f[1].hp,gl:view.renderer.getContext().getError()}}
};`});
    });
    await openGameHome(page, url);
    const button=re=>page.getByRole("button",{name:re}).first();
    const snap=async(name,game=true)=>{
      if(game)frames[name]=await page.evaluate(()=>take.status());
      await page.screenshot({path:path.join(out,name+".jpg"),quality:94});
    };
    for(const re of [/单人对战/,/单人 1v1/])await button(re).click();
    const sylvie=button(/Sylvie/);
    for(const [name,width,height] of [["desktop",1920,1080],["portrait",390,844],["landscape",844,390]]){
      await page.setViewportSize({width,height});await sylvie.focus();await sylvie.hover();await page.waitForTimeout(350);
      await snap("select-"+name,false);
    }
    await page.setViewportSize({width:1920,height:1080});
    for(const re of [/Sylvie/,/Sylvie/,/普通/,/极夜船坞/])await button(re).click();
    await page.waitForSelector("body[data-screen=fight]",{timeout:120000});
    const reset=range=>page.evaluate(r=>take.restart(r),range);
    const step=(n,input)=>page.evaluate(([n,input])=>take.step(n,input),[n,input]);
    await reset(12);await step(19);await snap("sortie");await step(17);await snap("chase-36");
    for(const [key,n,name,range] of [["sub_shot",13,"shield-charge",13],["special_shot",16,"bird",16],
      ["special_melee",12,"light",14],["main_shot",11,"buster",12],["charge_shot",20,"flame-wave",17],["melee",13,"sword",4]]){
      await reset(range);await step(102);
      if(key==="charge_shot"){await step(60,{held:{main_shot:true}});await step(n,{releaseShot:true});}
      else await step(n,{press:[key],releaseShot:key==="main_shot"});
      await snap(name);if(key==="charge_shot" && frames[name].variant!=="charge_shot")throw Error("Missing charged wave");
    }
    await reset(12);await step(102);await step(13,{press:["sub_shot"]});
    const impact=await page.evaluate(()=>take.frontalHit());
    if(!impact.blocked || !impact.retained)throw Error("Aegis failed to block");
    await snap("shield-block");frames["shield-block"].contact=impact;
    await reset(5);await step(108);await page.evaluate(()=>take.arm());
    await step(1,{press:["awaken"]});
    await step(14);await snap("awaken-14");await step(1);await snap("awaken-15");
    await step(35);await step(3,{press:["awaken"]});await snap("ultimate-close");await step(9);
    if(!await page.locator(".burst-card:visible").count())throw Error("Missing finisher illustration");
    await snap("ultimate-card");
    let discharge=false;
    for(let i=0;i<160;i++){
      await step(1);const s=await page.evaluate(()=>take.status());
      if(s.branch==="finish" && s.age>=17){discharge=true;break}
    }
    if(!discharge)throw Error("Finisher did not reach the sacred sword finisher");
    await snap("ultimate-fire");await step(60);
    await page.evaluate(()=>take.hit());await snap("ko-impact");await step(21);await snap("ko-slash");await step(49);await snap("ko-breakup");
    await step(176);
    for(const [name,t] of [["smile",24],["blink",215]]){
      await page.evaluate(t=>take.endBlink(t),t);await snap("victory-"+name);
    }
    for(const [label,width,height] of [["wide",1920,1080],["narrow",390,844]]){
      await page.setViewportSize({width,height});await page.evaluate(()=>take.endBlink(24));
      if(label==="narrow")await snap("victory-narrow");
      frames["mvp-"+label]=await page.locator(".mvp-focus strong").first().evaluate(el=>{
        const range=document.createRange();range.selectNodeContents(el);
        return {text:el.textContent,lines:range.getClientRects().length,width:el.clientWidth,scroll:el.scrollWidth};
      });
    }
    if(errors.length)throw Error(errors.join("\n"));
  }finally{
    fs.writeFileSync(path.join(out,"takes.json"),JSON.stringify({frames,errors},null,2));
    await browser.close();
  }
}
shoot().catch(e=>{console.error(e);process.exitCode=1});
