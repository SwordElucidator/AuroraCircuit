// Run against a local release server or pass --offline for the standalone game.
import openGameHome from "./ui/open-game-home.cjs";
import assert from "node:assert/strict";
import {readFile,mkdtemp} from "node:fs/promises";
import {existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";

const offline = process.argv.includes("--offline");
const game = offline ? new URL("../Aurora Circuit.html",import.meta.url).href : process.argv[2] || "http://127.0.0.1:4174/";
const fixture=fileURLToPath(new URL("../media/stage-packages/strait-ex.zip",import.meta.url));
const browser=await chromium.launch(existsSync(chromium.executablePath())?{}:{channel:"chrome"});
try {
  const ctx=await browser.newContext({offline,locale:"zh-CN",viewport:{width:1200,height:780}}), errors=[],network=[];
  async function open() {
    const p=await ctx.newPage();
    p.on("pageerror",e=>errors.push(e.message));
    p.on("request",r=>{if (offline && /^https?:/.test(r.url())) network.push(r.url());});
    p.on("response",r=>{if (r.status()>=400 && r.url().includes("/assets/")) errors.push(r.status()+" "+r.url());});
    await openGameHome(p, game,{waitUntil:"domcontentloaded",timeout:180000});
    await p.waitForSelector("body[data-screen=home]",{timeout:120000});
    return p;
  }
  const page=await open(), rows=page.locator(".menu-list .row");
  const manager=()=>rows.filter({hasText:"内容包"}).click();
  const home=async()=>{ if (await page.getAttribute("body","data-screen")!=="home") await page.locator(".wordmark").click(); };
  const installed=page.locator(".package-list article").filter({hasText:"海峡测绘社"});
  await manager();
  assert.match(await page.locator(".package-list").innerText(),/15 名角色 · 8 张地图/);
  await page.locator("input[type=file]").setInputFiles(fixture); await installed.waitFor();
  assert.match(await installed.innerText(),/0 名角色 · 2 张地图/);
  const exported=join(await mkdtemp(join(tmpdir(),"map-share-")),"shared.zip"), download=page.waitForEvent("download");
  await installed.getByText("导出 ZIP").click(); await (await download).saveAs(exported);
  assert.ok((await readFile(exported)).equals(await readFile(fixture)));
  page.once("dialog",d=>d.accept()); await installed.getByText("卸载").click();
  await installed.waitFor({state:"detached"});
  await page.locator("input[type=file]").setInputFiles(exported); await installed.waitFor();
  await page.reload({waitUntil:"domcontentloaded",timeout:180000}); await manager(); await installed.waitFor();
  if (!offline) {
    await home(); await rows.filter({hasText:"线上对战"}).click();
    await rows.filter({hasText:"好友房间"}).click(); await rows.filter({hasText:"创建 1v1 房间"}).click();
    const maps=page.locator(".room-panel select").filter({has:page.locator('option[value="tidal_lock"]')});
    await maps.waitFor(); assert.equal(await maps.locator("option").count(),10);
    assert.equal(await maps.locator('option[value="strait_shipyard"]').count(),0);
    await maps.selectOption("polar_dock"); await page.waitForFunction(()=>[...document.querySelectorAll(".room-panel select")].some(s=>s.value==="polar_dock"));
    await page.locator(".room-panel .row").filter({hasText:"离开房间"}).click();
  }
  await home(); await rows.filter({hasText:"单人对战"}).click();await rows.first().click();
  assert.equal(await page.locator('[data-package-id=strait]').count(),0);
  const fighters=page.locator(".fighter-grid .row");
  await fighters.filter({hasText:"Lily"}).click(); await fighters.filter({hasText:"DeepSeek"}).click();
  await rows.last().click();
  const tag=page.locator('[data-package-id=strait]');
  if (!offline) {
    const other=await open(); await other.locator(".menu-list .row").filter({hasText:"内容包"}).click();
    const row=other.locator(".package-list article").filter({hasText:"海峡测绘社"});
    await tag.click(); await row.getByText("停用").click(); await tag.waitFor({state:"detached"});
    assert.equal(await page.locator("[data-stage]").count(),10);
    await row.getByText("启用").click(); await tag.waitFor(); await other.close();
  }
  await page.setViewportSize({width:390,height:844});
  await page.locator(".package-filter-toggle").click(); await tag.click();
  assert.equal(await page.locator("[data-stage]").count(),2);
  assert.match(await page.locator('[data-stage="strait_shipyard"]').innerText(),/EX · 海峡测绘社/);
  await page.waitForFunction(()=>[...document.querySelectorAll("[data-stage] img")].every(i=>i.naturalWidth>0));
  await page.setViewportSize({width:1200,height:780});
  await page.locator('[data-stage="strait_shipyard"]').click();
  await page.waitForFunction(()=>document.body.dataset.screen==="fight" || !document.querySelector("#modal").hidden,null,{timeout:180000});
  assert.equal(await page.getAttribute("body","data-screen"),"fight",await page.locator("#modal").textContent());
  assert.equal(await page.locator("#location").textContent(),"双岬修船坞");
  console.log("EX map loaded in "+(offline?"standalone offline":"HTTP release")+" match");
  if (offline) {
    await page.keyboard.press("j");
    await page.waitForSelector('body[data-screen=end]',{timeout:480000});
    assert.match(await page.locator(".result-board").innerText(),/莉莉/);
    console.log("Offline match reached the result board");
  }
  assert.deepEqual(errors,[]); assert.deepEqual(network,[]);
  console.log("PASS · protected base, map ZIP round trip, map-only filters, persisted maps, custom match"+(offline?", offline results and zero HTTP(S) requests":", cross-tab enable/disable and official room list"));
} finally { await browser.close(); }
