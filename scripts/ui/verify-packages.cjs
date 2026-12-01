// Inspect the actual release bundles over HTTP and from disk. To reproduce two
// short-lived combat states, stage only the charge and the last KO through CDP.
const openGameHome = require("./open-game-home.cjs");
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const [output, ...urls] = process.argv.slice(2);
const directory = path.resolve(__dirname,'../../assets/skin/ui');
const expected = Object.fromEntries(fs.readdirSync(directory).filter(s=>s.endsWith('.webp')).sort()
  .map(name=>[name,createHash('sha256').update(fs.readFileSync(path.join(directory,name))).digest('hex')]));
fs.mkdirSync(output,{recursive:true});

async function getMatch(client){
  // The shipping module names are minified. Look up the live instance through its own fields.
  const props = (objectId,preview=false)=>client.send('Runtime.getProperties',{objectId,ownProperties:true,generatePreview:preview});
  const handler = await client.send('Runtime.evaluate',{expression:"document.getElementById('settingsShortcut').onclick"});
  const scopes=(await props(handler.result.objectId)).internalProperties.find(p=>p.name==='[[Scopes]]');
  const moduleScope=(await props(scopes.value.objectId)).result.find(p=>p.value?.description==='Module');
  const required=['stage','frame','result','weapons','f'];
  for(const {value} of (await props(moduleScope.value.objectId,true)).result){
    if(!value?.preview?.properties.some(p=>required.includes(p.name)))continue;
    const fields=(await props(value.objectId)).result.map(p=>p.name);
    if(required.every(key=>fields.includes(key)))return value.objectId;
  }
  throw Error('Could not find the loaded match');
}

async function verify(browser,href) {
  const url=new URL(href), offline=url.protocol==='file:', key=offline?'offline':'dist';
  const context=await browser.newContext({offline,viewport:{width:1280,height:720}});
  const p=await context.newPage(), client=await context.newCDPSession(p);
  const failures={console:[],page:[],requests:[],http:[],external:[],extraFiles:[]};
  const counts={http:0,document:0,blob:0};
  const report={chrome:browser.version(),url:href,offline,counts,failures,screens:[]};
  p.on('console',m=>{if(m.type()==='error')failures.console.push(m.text())});
  p.on('pageerror',e=>failures.page.push({screen:report.screens.at(-1),stack:e.stack}));
  p.on('requestfailed',r=>failures.requests.push([r.url(),r.failure()]));
  p.on('response',r=>{if(r.status()>=400)failures.http.push([r.url(),r.status()])});
  p.on('request',r=>{
    const request=new URL(r.url());
    if(request.protocol==='blob:')counts.blob++;
    if(request.protocol==='file:'){
      if(request.href===href)counts.document++;else failures.extraFiles.push(r.url());
    }
    if(['http:','https:'].includes(request.protocol)){
      counts.http++;
      if(request.origin!==url.origin || offline)failures.external.push(r.url());
    }
  });
  const click=re=>p.getByRole('button',{name:re}).first().click();
  const screen=s=>p.locator('body[data-screen="'+s+'"]').waitFor({timeout:120000});
  const snap=async name=>{
    await p.screenshot({path:path.join(output,key+'-'+name+'.jpg'),quality:87});
    report.screens.push(name);
  };
  try{
    await openGameHome(p, href,{timeout:120000});
    await screen('home');
    report.textures=await p.evaluate(async manifest=>{
      const css=getComputedStyle(document.documentElement), results={};
      for(const [file,expectedDigest] of Object.entries(manifest)){
        const property=css.getPropertyValue('--ui-'+file.slice(0,-5)).trim();
        const match=property.match(/^url\("(.+)"\)$/);
        if(!match)throw Error('Missing CSS URL '+file);
        const resource=match[1],image=new Image();image.src=resource;await image.decode();
        const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await (await fetch(resource)).arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
        if(actual!==expectedDigest || !image.naturalWidth)throw Error('Invalid texture '+file);
        results[file]={width:image.naturalWidth,height:image.naturalHeight,protocol:new URL(resource).protocol,sha256:actual};
      }
      return results;
    },expected);
    assert.ok(Object.values(report.textures).every(i=>i.protocol===(offline?'blob:':url.protocol)));
    await p.locator('.current .poster-painting').waitFor();await snap('home');
    await p.locator('#settingsShortcut').click();await screen('settings');
    const slider=p.getByRole('slider').first();
    await slider.focus();await slider.press('ArrowLeft');
    assert.equal(await slider.evaluate(el=>el.style.getPropertyValue('--level')),await slider.evaluate(el=>Math.round(100*el.valueAsNumber)+'%'));
    await snap('settings');await p.locator('.back').click();
    await click(/BGM 库/);await screen('music');await snap('music');await p.locator('.back').click();
    await click(/单人对战/);await click(/单人 1v1/);await screen('fighter');await snap('fighter');
    await click(/Volta/);await click(/Rin/);await click(/普通/);await screen('stage');await snap('stage');
    await click(/白帆海洋实习场/);await screen('fight');
    await p.locator('#sortie-banner').waitFor({state:'hidden'});
    await p.locator('.battle-pane .energy-rail').first().waitFor();
    await snap('battle');
    const objectId=await getMatch(client);
    const act=functionDeclaration=>client.send('Runtime.callFunctionOn',{objectId,functionDeclaration});
    await act('function(){ const a=this.f[0];a.aw=a.def.awaken_max; }');
    await p.keyboard.press('p');
    await p.locator('.burst-card[data-tier=full]:visible').waitFor();await snap('burst');
    await p.locator('#burst-cutin').waitFor({state:'hidden'});
    // Fire through the regular control path. Trigger the final hit while a visible
    // projectile is in flight, exercising the slow-motion finish trail sampler.
    await p.keyboard.press('j');
    const ko = await client.send('Runtime.callFunctionOn',{objectId,awaitPromise:true,returnByValue:true,
      functionDeclaration:`async function(){
        const [a,b]=this.f;
        for(let frames=0;frames<360;frames++){
          if(this.weapons.some(w=>w.type==="bolt")){
            const count=this.weapons.filter(w=>w.type==="bolt").length;
            b.cost=b.def.cost;b.hp=1;b.spawnGuard=b.guard=b.wake=b.down=b.escapeGuard=0;
            b.takeDamage(a,1);
            return count;
          }
          await new Promise(requestAnimationFrame);
        }
        return 0;
      }`});
    report.finishBolts=ko.result.value;
    assert.ok(report.finishBolts>0,'live projectile at final impact');
    await screen('finish');await snap('finish');await screen('end');
    assert.equal(await p.locator('#page').getAttribute('data-outcome'),'victory');
    await p.locator('.result-tally').evaluateAll(elements=>{
      for(const a of document.getAnimations())if(Number.isFinite(a.effect.getComputedTiming().endTime))a.finish();
      for(const el of elements)if(Number(getComputedStyle(el,'::after').getPropertyValue('--stat-now'))!==Number(el.textContent))throw Error('Stale result tally');
    });
    await snap('result');
    await click(/再战一场/);await screen('fight');
    await p.locator('.battle-pane .energy-rail').first().waitFor();
    report.rematch = await p.locator('body').getAttribute('data-screen');
    assert.ok(Object.values(failures).every(v=>v.length===0),JSON.stringify(failures));
    if(offline){assert.equal(counts.http,0);assert.equal(counts.document,1);}
    console.log(key,report.chrome,Object.keys(report.textures).length,'textures',report.screens.join(', '),counts);
  }finally{
    fs.writeFileSync(path.join(output,key+'.json'),JSON.stringify(report,null,2)+'\n');
    await context.close();
  }
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:['--use-angle=metal','--mute-audio'],...(process.env.UI_CHROME?{executablePath:process.env.UI_CHROME}:{})});
  try{for(const url of urls)await verify(browser,url)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
