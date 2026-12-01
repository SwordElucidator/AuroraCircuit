// With npm start running, exercise both release formats via the normal menus.
const openGameHome = require("../../scripts/ui/open-game-home.cjs");
const {chromium}=require("playwright");
const {pathToFileURL}=require("node:url");
const path=require("node:path");
(async()=>{
  const browser=await chromium.launch({channel:"chrome",args:["--enable-gpu","--use-angle=metal","--mute-audio"]});
  try{
    const targets=[process.argv[2]||"http://127.0.0.1:4174/dist/index.html",pathToFileURL(path.resolve(__dirname,"../../Aurora Circuit.html")).href];
    for(const url of targets)for(const team of [false,true]){
      const page=await browser.newPage({viewport:{width:960,height:540}}),errors=[];
      try{
        page.on("pageerror",e=>errors.push(e.message));
        await openGameHome(page, url,{timeout:120000});
        const chosen=team?["单人 2v2","Melody","Poppet","Rin","Vela"]:["单人 1v1","Melody","Rin"];
        for(const label of ["单人对战",...chosen,"噩梦","白帆海洋实习场"]){
          await page.locator("#page button.row").filter({has:page.locator("strong",{hasText:new RegExp("^"+label+"$")})}).first().click({timeout:30000});
        }
        await page.waitForFunction(()=>document.querySelector("#reticle") && document.querySelector("#menu").hidden,null,{timeout:90000});
        await page.keyboard.press("j");
        await page.waitForFunction(()=>/^2:5[0-7]$/.test(document.querySelector("#clock").textContent),null,{timeout:90000});
        console.log(JSON.stringify({release:url.startsWith("file:")?"offline":"dist",mode:team?"2v2":"1v1",clock:await page.locator("#clock").textContent(),stage:await page.locator("#location").textContent(),errors}));
        if(errors.length)throw Error(errors.join(", "));
      }finally{await page.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
