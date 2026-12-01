// Measure the real HUD and simulation together, in addition to the renderer's GPU-timer gate.
const openGameHome = require("./open-game-home.cjs");
const {chromium} = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const fs = require('node:fs');
const [url,output] = process.argv.slice(2);
(async()=>{
  const context=await chromium.launchPersistentContext('',{channel:'chrome',viewport:{width:1280,height:720},
    args:['--use-angle=metal','--mute-audio','--disable-background-timer-throttling'],
    ...(process.env.UI_CHROME?{executablePath:process.env.UI_CHROME}:{})});
  try{
    const p=context.pages()[0], report={chrome:context.browser().version(),scenarios:[],errors:[]};
    p.on('pageerror',e=>report.errors.push(e.message));
    await p.goto('chrome://settings/performance');
    await p.evaluate(()=>new Promise(resolve=>chrome.settingsPrivate.setPref('performance_tuning.battery_saver_mode.state',0,'',resolve)));
    for(const [mode,choices] of [
      ['1v1',[/单人对战/,/单人 1v1/,/Volta/,/Rin/,/普通/,/白帆海洋实习场/]],
      ['2v2',[/单人对战/,/单人 2v2/,/Melody/,/Volta/,/Rin/,/Lily/,/普通/,/极夜船坞/]],
      ['4P',[/本地对战/,/本地四人/,/Melody/,/Volta/,/Rin/,/Lily/,/白帆海洋实习场/]],
    ]){
      await openGameHome(p, url);
      for(const re of choices)await p.getByRole('button',{name:re}).first().click();
      await p.locator('body[data-screen=fight]').waitFor({timeout:120000});
      await p.locator('#sortie-banner').waitFor({state:'hidden'});
      const measurement=await p.evaluate(async()=>{
        const frame=()=>new Promise(requestAnimationFrame),intervals=[];
        let previous=await frame();
        for(let i=0;i<300;i++){
          if(i%40===0){
            for(const code of ['KeyJ','Numpad1']){
              dispatchEvent(new KeyboardEvent('keydown',{code}));dispatchEvent(new KeyboardEvent('keyup',{code}));
            }
          }
          const t=await frame();if(i>=60)intervals.push(t-previous);previous=t;
        }
        const sorted=[...intervals].sort((a,b)=>a-b);
        return {panes:document.querySelectorAll('.battle-pane').length,frames:intervals.length,
          fps:1000*intervals.length/intervals.reduce((a,b)=>a+b),
          p95:sorted[Math.ceil(.95*sorted.length)-1],worst:sorted.at(-1),intervals};
      });
      report.scenarios.push({mode,...measurement});console.log(mode,measurement.fps,measurement.p95);
    }
    fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
    if(report.errors.length)throw Error(report.errors.join('\n'));
  }finally{await context.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
