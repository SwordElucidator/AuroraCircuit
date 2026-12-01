// The dev-only fixture drives the shipped renderers. No capture API enters the release.
const openGameHome = require("./open-game-home.cjs");
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const [url, output, ...requested] = process.argv.slice(2);
const variants = requested.length ? requested : ['team', 'solo', 'duel', 'four', 'touch-portrait', 'touch-landscape'];
fs.mkdirSync(output, {recursive: true});
const flags = ['--use-angle=metal', '--mute-audio'];
const desktop = {width:1280,height:720};
const fixture = `
window.gallery = {
  hold(){window.galleryGate=new Promise(resolve=>window.releaseGallery=resolve)},
  arrange(kind){
    const [a,b]=world.f;
    world.frame=kind==="team" ? 9300 : 4200;
    for(const f of world.f){
      Object.assign(f,{stop:0,down:0,dead:0,wake:0,stun:0,land:0,awake:0,hot:false,spawnGuard:0,
        escapeGuard:0,guard:0,flash:0,charge:0,dv:0,combo:0,broken:0,lock:true,mobility:"free",move:null});
      f.hp=f.def.hp_max;f.vel.set(0,0,0);f.aw=f.def.awaken_max*.56;f.boost=Math.round(f.def.boost_max*.72);
    }
    a.pos.set(-12,0,0);b.pos.set(-5.6,0,0);
    for(const f of world.f)f.face.copy(f.opponent.pos).sub(f.pos).normalize();
    view.captureMotion(world);
    for(let i=0;i<34;i++)render(1/60);
    a.hp-=281;b.hp-=427;b.combo=3;a.cost=4000;b.cost=3500;
    telemetry=battleTelemetry();
    telemetry.observe({type:"hit",a:b,attacker:a,damage:216,hpLost:216,comboHits:3,correction:68},world.frame);
    if(kind==="team"){
      a.aw=a.def.awaken_max;a.boost=0;a.hot=true;a.cost=1500;
      a.ammo.main_shot.n=0;a.ammo.main_shot.cd=35;a.ammo.main_shot.reload=53;a.ammo.special_shot.cd=25;
      const branch=a.kit.special_melee.extraBranches?.find(move=>move.variant==="wingCrossBlitz");
      if(branch?.variant==="wingCrossBlitz"){
        a.move=branch;a.castOpponent=b;a.moveSpent=true;a.frame=branch.startup_ticks+4;
        b.stun=15;a.struckAt.set(b.slot,world.frame);
      }
      world.f[2].hp-=187;world.f[3].hp-=305;
      for(const type of ["costOver","ultimate"])telemetry.observe({type,a},world.frame);
    }
    render(1/60);
  },
  intro(){world.frame=42;render(1/60)},
  burst(){
    const a=world.f[0];a.aw=a.def.awaken_max;
    stepWorld([{press:["awaken"]},{}]);
    for(let i=0;i<15;i++)stepWorld([{},{}]);
    burstHud.draw(world.burstCutIn,0);render(1/60);
  },
  ko(){
    for(let i=0;i<60 && world.burstCutIn;i++)stepWorld([{},{}]);
    const [a,b]=world.f;b.hp=1;b.cost=b.def.cost;b.wake=b.escapeGuard=b.guard=b.down=b.spawnGuard=0;b.mobility="idle";
    world.hit(a,b,a.kit.melee,"contact");stepWorld([{},{}]);drawFinish(.55);
  },
  score(){
    [1017,395,639,214].slice(0,world.f.length).forEach((damage,i)=>Object.assign(world.f[i].stats,{damage,kills:i===0?2:i===1?1:0,assists:1,deaths:i%2}));
    world.result=0;results();
  },
  draw(){render(1/60)}
};`;
async function run(browser, mode) {
  const touch = mode.startsWith('touch-');
  const size = !touch ? desktop : mode==='touch-portrait' ? {width:390,height:844} : {width:844,height:390};
  const page = await browser.newPage({viewport:size,deviceScaleFactor:touch?2:1.5,hasTouch:touch});
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console', m=>{if(m.type()==='error')errors.push(m.text())});
  const click = name=>page.getByRole('button',{name}).first().click();
  async function snap(name) {
    await page.evaluate(async ()=>{
      await document.fonts.ready;
      if (["fighter","opponent"].includes(document.body.dataset.screen)) document.getElementById("page").scrollTop=0;
      await Promise.all([...document.images].filter(img=>img.offsetWidth && img.src).map(img=>img.decode()));
      const root=document.querySelector('#modal:not([hidden])') || document.querySelector('#menu:not([hidden])') || document.querySelector('#battle');
      for(const a of root.getAnimations({subtree:true})){
        if(Number.isFinite(a.effect.getComputedTiming().endTime) && a.playState!=='paused')a.finish();
      }
    });
    await page.screenshot({path:path.join(output,name+'.jpg'),quality:91,timeout:60000});
    console.log(name);
  }
  try {
    await page.route('**/web/main.js',async route=>{
      const response=await route.fetch();
      const source=(await response.text()).replace('    view ??= new View','    if(window.galleryGate)await window.galleryGate;\n    view ??= new View');
      await route.fulfill({response,body:source+fixture});
    });
    await page.clock.install();
    await openGameHome(page, url);
    await page.locator('.home .row').first().waitFor();
    if(mode==='team'){
      await page.locator('.current .poster-painting').waitFor();await snap('home');
      await page.locator('#settingsShortcut').click();await snap('settings');await page.locator('.back').click();
      await click(/BGM 库/);await snap('music');await page.locator('.back').click();
      await click(/线上对战/);await snap('online');await click(/好友房间/);await snap('private-room');
      await click(/创建 2v2 房间/);await page.locator('body[data-screen=lobby]').waitFor();await snap('lobby');
      await page.locator('.back').click();
    }
    const local=['four','duel'].includes(mode), team=touch||['four','team'].includes(mode);
    await click(local?/本地对战/:/单人对战/);
    if(mode==='team')await snap('format');
    await click(local?(team?/本地四人/:/本地双人/):(team?/单人 2v2/:/单人 1v1/));
    if(mode==='team'){
      for(const [label,id] of [['Selene','caster_a'],['Lily','mecha_s']]){
        await page.getByRole('button',{name:new RegExp(label)}).first().focus();
        await page.locator('#fighter-art img[data-fighter="'+id+'"]').waitFor();
        await snap('fighter-'+label.toLowerCase());
      }
      await click(/查看招式表/);await snap('move-sheet');await page.keyboard.press('Escape');
    }
    await click(team?/Melody/:/Volta/);
    if(team){
      await click(/Selene/);await click(/Rin/);
      if(mode==='team')await snap('opponent-2v2');
      await click(/Lily/);
    } else await click(/Rin/);
    if(!local){
      if(mode==='team')await snap('difficulty');
      await click(/普通/);
    }
    if(mode==='team')await snap('stage');
    await page.evaluate(()=>gallery.hold());
    await click(mode==='team'?/极夜船坞/:/白帆海洋实习场/);
    if(mode==='team')await snap('versus-2v2');
    await page.evaluate(()=>releaseGallery());
    await page.locator('body[data-screen=fight]').waitFor({timeout:120000});
    await page.clock.pauseAt(await page.evaluate(()=>new Date(Date.now()+1600).toISOString()));
    if(mode==='team'){await page.evaluate(()=>gallery.intro());await snap('sortie');}
    await page.evaluate(mode=>gallery.arrange(mode),team?'team':'solo');
    if(mode==='team'){
      assert.equal(await page.locator('.tactical-call:visible').count(),3);
      assert.ok(await page.locator('.weapon-tile.can-cancel').count()>0,'fixture exposes confirmed cancel');
      await snap('hud-2v2-tactics');
      await page.evaluate(()=>gallery.score());await snap('result-victory');
    } else if(mode==='solo'){
      assert.equal(await page.locator('#reticle:visible').getAttribute('data-lock'),'engaged');
      const labelFits=await page.locator('.side .awakening').evaluate(el=>{
        const label=getComputedStyle(el,'::after');
        if(label.content!=='"EX"')return true; // The original HUD has no text label.
        const grid=getComputedStyle(el);
        const labelColumn=Number.parseFloat(grid.gridTemplateColumns.split(' ')[1]);
        const context=document.createElement('canvas').getContext('2d');
        context.font=[label.fontStyle,label.fontWeight,label.fontSize,label.fontFamily].join(' ');
        return labelColumn+Number.parseFloat(grid.columnGap)>=context.measureText('EX').width;
      });
      assert.ok(labelFits,'opponent EX label fits beside the charge readout');
      await snap('hud-1v1');await page.keyboard.press('Escape');await snap('pause');await page.keyboard.press('Escape');
      await page.evaluate(()=>gallery.burst());await page.locator('.burst-card:visible').waitFor();await snap('burst-cutin');
      await page.evaluate(()=>gallery.ko());await page.locator('body[data-screen=finish]').waitFor();await snap('finish-overlay');
    } else if(local)await snap(mode==='four'?'split-4p':'split-2p');
    else await snap(mode);
    assert.deepEqual(errors,[]);
  } finally {await page.context().close();}
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:flags,...(process.env.UI_CHROME?{executablePath:process.env.UI_CHROME}:{})});
  try {console.log(browser.version());for(const mode of variants)await run(browser,mode);}
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
