// Reproducible fixed-tick photographs through the lobby, combat renderer and results screen.
const openGameHome = require("./ui/open-game-home.cjs");
const fs=require("node:fs");
const path=require("node:path");
const {chromium}=require("playwright");
const [url,out="media/rsi-noel/scenes"]=process.argv.slice(2);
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
      else {stepWorld([i?{}:input,this.braced?{held:{up:true}}:{}]);if(screen==="fight")render(1/60);}
    }
  },
  arm(){world.f[0].aw=100},
  async opponentBolt(keep=false){
    const [a,b]=world.f;
    const {dispatch}=await import("/web/weapons.js");
    world.weapons=world.weapons.filter(shot=>shot!==this.probe);
    dispatch(world,b,a,b.kit.main_shot);
    this.probe=keep?world.weapons.at(-1):world.weapons.pop();return this.probe.locked;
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
  status(){const a=world.f[0];return {screen,frame:world.frame,age:a.frame,variant:a.move?.variant??a.move?.move_id,burst:world.burstCutIn?.remaining??0,
    echoes:(view.models[0].rushArt?.group.visible ? view.models[0].rushArt.clones.length : 0)+view.fx.filter(f=>f.mesh.name==="MEPE").length,hp:world.f[1].hp,gl:view.renderer.getContext().getError()}}
};`});
    });
    await openGameHome(page, url);
    const button=re=>page.getByRole("button",{name:re}).first();
    const snap=async(name,game=true)=>{
      if(game)frames[name]=await page.evaluate(()=>take.status());
      await page.screenshot({path:path.join(out,name+".jpg"),quality:94});
    };
    for(const re of [/单人对战/,/单人 1v1/])await button(re).click();
    const noel=button(/Noel/);
    for(const [name,width,height] of [["desktop",1920,1080],["portrait",390,844],["landscape",844,390]]){
      await page.setViewportSize({width,height});await noel.focus();await noel.hover();await page.waitForTimeout(350);
      await snap("select-"+name,false);
    }
    await page.setViewportSize({width:1920,height:1080});
    for(const re of [/Noel/,/Noel/,/普通/,/极夜船坞/])await button(re).click();
    await page.waitForSelector("body[data-screen=fight]",{timeout:120000});
    const reset=range=>page.evaluate(r=>take.restart(r),range);
    const step=(n,input)=>page.evaluate(([n,input])=>take.step(n,input),[n,input]);
    await reset(12);await step(19);await snap("sortie");await step(17);await snap("chase-36");
    for(const [key,n,name,range] of [["sub_shot",13,"vsbr-windup",19],["sub_shot",17,"vsbr-fire",19],
      ["special_shot",13,"spin",12],["special_melee",16,"mepe",14],["main_shot",8,"rifle",12],
      ["melee",11,"saber",4],["melee",10,"stride",5]]){
      await reset(range);await step(102);
      await step(n,{press:[key],releaseShot:key==="main_shot",...(name==="stride"?{x:1}: {})});
      await snap(name);
    }
    await reset(12);await step(102);await step(13,{press:["special_shot"]});
    const impact=await page.evaluate(()=>take.frontalHit());
    if(!impact.blocked || !impact.retained)throw Error("Spin did not defend the incoming shot");
    await snap("spin-block");frames["spin-block"].contact=impact;
    await reset(21);await step(102);await page.evaluate(()=>take.brace());
    const before=await page.evaluate(()=>take.status().hp);
    await step(22,{press:["sub_shot"]});
    for(let i=0;i<20 && (await page.evaluate(()=>take.status())).hp===before;i++)await step(1);
    await snap("vsbr-penetration");if(frames["vsbr-penetration"].hp>=before)throw Error("Piercing hit missing");
    await reset(24);await step(102);
    const tracked=await page.evaluate(()=>take.opponentBolt(true));
    await step(6,{press:["special_melee"],specialMeleeAxis:{x:1,z:0}});
    const old=await page.evaluate(()=>take.probe.locked),fresh=await page.evaluate(()=>take.opponentBolt());
    if(!tracked || old || fresh)throw Error("Noel must stay green-locked during the rush");
    await step(1);await snap("mepe-tracking");
    await step(90);
    const after=await page.evaluate(()=>take.opponentBolt());
    if(!after)throw Error("Opponent could not reacquire Noel after recovery");
    frames["mepe-tracking"].locks={before:tracked,old,fresh,after};
    await reset(5);await step(108);await page.evaluate(()=>take.arm());
    await step(1,{press:["awaken"]});
    await step(14);await snap("awaken-14");await step(1);await snap("awaken-15");
    await step(35);await step(3,{press:["awaken"]});await snap("ultimate-close");await step(9);
    if(!await page.locator(".burst-card:visible").count())throw Error("Missing finisher illustration");
    await snap("ultimate-card");
    let discharge=false;
    for(let i=0;i<100;i++){
      await step(1);const s=await page.evaluate(()=>take.status());
      if(s.variant==="vsbrPair" && s.age>=10){discharge=true;break}
    }
    if(!discharge)throw Error("Finisher did not reach the double cannon release");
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
