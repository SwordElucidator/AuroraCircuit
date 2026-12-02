// Exercise the player-facing ZIP workflow in two clean browser profiles.
import openGameHome from "./ui/open-game-home.cjs";
import assert from "node:assert/strict";
import {mkdtemp,readFile,writeFile} from "node:fs/promises";
import {existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {chromium} from "playwright";
import {zipSync,strToU8} from "three/addons/libs/fflate.module.js";

const game=process.argv[2] || "http://127.0.0.1:4174/";
const temp=await mkdtemp(join(tmpdir(),"aurora-package-check-"));
const bytes={};
const fighters=["harbor_tide","harbor_beacon"];
const json=(file,obj)=>{bytes[file]=strToU8(JSON.stringify(obj));};
json("港湾社/package.json",{format:1,id:"harbor",name:"港湾社",version:"1.0",fighters});
for (const [i,id] of fighters.entries()) {
  const dir="港湾社/fighters/"+id+"/", pilot=i?"pyro_f":"mecha_s";
  json(dir+"fighter.json",{id,name:i?"Beacon":"Tide",combat:"moves.json",assets:{standard:"model.glb",card:"card.webp",...(!i && {altModel:"forms/armor.glb",altArt:"art/armor.webp"})}});
  json(dir+"moves.json",{style:i ? "rifle" : "transform",stats:{cost:3000,hp_max:900},moves:{main_shot:{damage:110}}});
  const path=new URL("../dist/assets/packages/base/fighters/"+pilot+"/",import.meta.url);
  bytes[dir+"model.glb"]=await readFile(new URL("models/standard/"+(i?pilot:"mecha_s_human")+".glb",path));
  if (!i) {
    bytes[dir+"forms/armor.glb"]=await readFile(new URL("models/iron_angel.glb",path));
    bytes[dir+"art/armor.webp"]=await readFile(new URL("art/iron-angel.webp",path));
  }
  bytes[dir+"card.webp"]=await readFile(new URL("art/card.webp",path));
}
const archive=zipSync(bytes,{level:3});
const file=join(temp,"harbor.zip");
await writeFile(file,archive);
if (process.env.EXAMPLE_ZIP) await writeFile(process.env.EXAMPLE_ZIP,archive);
console.log("Fixture ZIP",file);
const browser=await chromium.launch(existsSync(chromium.executablePath())?{}:{channel:"chrome"});
const errors=[];
const context=async()=>browser.newContext({viewport:{width:1200,height:780},locale:"zh-CN",acceptDownloads:true});
async function page(ctx) {
  const p=await ctx.newPage();
  p.on("console",m=>{if (m.type()==="error") console.error("Console",m.text().slice(0,600));});
  p.on("requestfailed",r=>{if (r.failure()?.errorText!=="net::ERR_ABORTED") console.error("Request",r.url().slice(0,150),r.failure());});
  p.on("pageerror",e=>{errors.push(e.message); console.error("Browser error",e.message);});
  await openGameHome(p, game,{waitUntil:"domcontentloaded",timeout:120000});
  await p.waitForSelector("body[data-screen=home]",{timeout:120000});
  return p;
}
const click=(p,name)=>p.getByRole("button",{name,exact:true}).click();
async function home(p) {
  if (await p.getAttribute("body","data-screen")!=="home") await p.locator("a.wordmark").click();
}
const manager=p=>p.locator(".menu-list .row").filter({hasText:"内容包"}).click();
const installed=p=>p.locator(".package-list article").filter({hasText:"港湾社"});
async function install(p,path) {
  await p.locator('.package-panel input[type=file]').setInputFiles(path);
  await installed(p).waitFor({timeout:90000});
}
async function selectScreen(p) {
  await p.locator(".menu-list .row").filter({hasText:"单人对战"}).click();
  await p.locator(".menu-list .row").first().click();
}
try {
  const profileA=await context(),a=await page(profileA);
  await manager(a);
  assert.match(await a.locator(".package-list").innerText(),/15 名角色/);
  assert.equal(await a.locator(".package-list button").count(),0);
  await install(a,file);
  const downloading=a.waitForEvent("download");
  await click(a,"导出 ZIP");
  const exported=join(temp,"shared.zip");
  await (await downloading).saveAs(exported);
  assert.ok(Buffer.from(archive).equals(await readFile(exported)));
  await profileA.close();
  const profileB=await context(), b=await page(profileB);
  await manager(b);await install(b,exported);
  await b.reload({waitUntil:"domcontentloaded",timeout:120000});await manager(b);await installed(b).waitFor();
  const other=await page(profileB);await selectScreen(other);
  await click(b,"停用");
  await other.locator('[data-package-id=harbor]').waitFor({state:"detached"});
  await click(b,"启用");
  await other.locator('[data-package-id=harbor]').waitFor();
  await other.close();
  await home(b);
  await b.locator(".menu-list .row").filter({hasText:"线上对战"}).click();
  if (!game.startsWith("file:")) {
    await b.locator("button.match-picker").click();
    const allowed=b.locator(".match-roster button[data-choice]");
    assert.equal(await allowed.evaluateAll(rows=>rows.filter(r=>!r.dataset.choice.startsWith("random")).length),16);
    assert.ok(await allowed.evaluateAll(rows=>rows.some(r=>r.dataset.choice==="ak_amiya")));
    assert.equal(await b.locator('.match-roster [data-choice="harbor_tide"]').count(),0);
    await b.keyboard.press("Escape");
    await b.locator(".menu-list .row").filter({hasText:"好友房间"}).click();
    await b.locator(".menu-list .row").filter({hasText:"创建 1v1 房间"}).click();
    await b.locator(".room-code strong").waitFor();
    const invite=new URL(game); invite.searchParams.set("room",await b.locator(".room-code strong").textContent());
    const guest=await profileB.newPage(); await guest.goto(invite.href);
    await guest.locator(".room-seats").waitFor();
    await guest.locator("button.match-picker").click();
    assert.equal(await guest.locator('.match-roster [data-choice="harbor_tide"]').count(),0);
    await guest.locator('.match-roster [data-choice="mecha_s"]').click();
    await b.waitForFunction(()=>document.querySelector(".room-seats")?.textContent.includes("莉莉"));
    await guest.close();
    await b.locator(".room-panel .row").filter({hasText:"离开房间"}).click();

  }
  await home(b);await selectScreen(b);
  await b.setViewportSize({width:390,height:844});
  await b.locator(".package-filter-toggle").click();
  await b.locator('[data-package-id=harbor]').click();
  assert.equal(await b.locator(".fighter-grid .row:not(.random-choice)").count(),2);
  await b.setViewportSize({width:1200,height:780});
  const choices=b.locator(".fighter-grid .row:not(.random-choice)");
  assert.equal(await choices.count(),2);
  await b.locator(".moves-button").click();
  await b.locator(".movesheet").waitFor();
  await b.keyboard.press("Escape");
  await choices.filter({hasText:"Tide"}).click();
  await choices.filter({hasText:"Beacon"}).click();
  await b.locator(".menu-list .row").first().click();
  await b.locator(".arena-menu .grid-menu .row").first().click();
  console.log("Loading EX battle");
  await b.waitForFunction(()=>document.body.dataset.screen==="fight" || !document.querySelector("#modal").hidden,null,{timeout:150000});
  assert.equal(await b.getAttribute("body","data-screen"),"fight",await b.locator("#modal").textContent());
  // Open the alternate form through the normal input and verify the HUD switches kits.
  await b.waitForFunction(()=>document.querySelector(".weapon-tile")?.textContent.includes("玫瑰刺"));
  await b.waitForFunction(()=>!document.querySelector("#sortie-banner")?.textContent?.includes("READY") ||
    document.querySelector("#sortie-banner").hidden);
  for (let attempt=0;attempt<16;attempt++) {
    await b.keyboard.down("o"); await b.waitForTimeout(100); await b.keyboard.up("o");
    await b.waitForTimeout(270);
    if (await b.locator(".weapon-tile").filter({hasText:"机炮连射"}).count()) break;
  }
  await b.locator(".weapon-tile").filter({hasText:"机炮连射"}).first().waitFor({timeout:10000});
  await b.keyboard.press("j");
  await b.waitForSelector('.hudname[data-fighter="harbor_tide"]');
  await b.keyboard.press("Escape");await b.locator("#modal .row").filter({hasText:"返回首页"}).click();
  await manager(b);
  b.once("dialog",dialog=>dialog.accept());
  await click(b,"卸载");await installed(b).waitFor({state:"detached"});
  assert.deepEqual(errors,[]);
  console.log("PASS · immutable base, ZIP round trip, persistence, cross-tab enable/disable, official PvP, EX picks, guide, CPU battle, EX transformation, HUD and removal");
} finally { await browser.close(); }
