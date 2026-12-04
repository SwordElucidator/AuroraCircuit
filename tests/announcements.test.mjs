import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {existsSync} from "node:fs";
import {mkdir, mkdtemp, readFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createInterface} from "node:readline";
import {chromium} from "playwright";
import {
  ANNOUNCEMENTS, LATEST_ANNOUNCEMENT, LATEST_ANNOUNCEMENT_ID, SEEN_ANNOUNCEMENT_KEY,
  formatAnnouncementMarkdown, readSeenAnnouncement, hasUnreadAnnouncement,
  shouldAutoOpenAnnouncement, markAnnouncementSeen,
} from "../web/announcements.js";

test("the complete Chinese changelog mirrors every dated in-game release", async () => {
  assert.equal(await readFile(new URL("../CHANGELOG.md", import.meta.url), "utf8"), formatAnnouncementMarkdown());
  assert.deepEqual(ANNOUNCEMENTS.map(v => v.date), ANNOUNCEMENTS.map(v => v.date).sort().reverse());
  assert.equal(new Set(ANNOUNCEMENTS.map(v => v.id)).size, ANNOUNCEMENTS.length);
  assert.equal(LATEST_ANNOUNCEMENT, ANNOUNCEMENTS[0]);
  assert.equal(LATEST_ANNOUNCEMENT_ID, LATEST_ANNOUNCEMENT.id);
  for (const id of ["2026-12-01-bilibili-mechanics", "2026-11-30-amiya-mobility", "2026-11-29-initial-release"]) {
    assert.ok(ANNOUNCEMENTS.some(v => v.id === id && v.sections.length));
  }
});

test("release notes use player-facing language in every version and in the published changelog", () => {
  const technicalTerms = [
    /CC\s*BY|AuroraCircuit|开源|许可|授权|仓库|署名/iu,
    /npm|scripts[/\\]|web[/\\]|\.m?js\b|formatAnnouncementMarkdown|脚本|代码|工程|构建|工具链|流水线|烘焙|自动化回归|白盒/iu,
    /WebGL|Blender|DuelFrameBudget|draw[\s_-]*calls?|着[色丝]器|渲染|引擎|各向异性|缓冲|1024\s*(?:²|[×x]\s*1024)/iu,
    /s\.radius|胶囊|扫掠|rad\s*\/\s*s/iu,
  ];
  for (const term of technicalTerms) {
    for (const release of ANNOUNCEMENTS) {
      assert.doesNotMatch(JSON.stringify(release), term, release.version + " contains " + term);
    }
    assert.doesNotMatch(formatAnnouncementMarkdown(), term);
  }
});

test("acknowledgement is versioned, invite-aware and isolated from game settings", () => {
  const values = new Map([["anime-fighters-web.1", "old settings"]]);
  const storage = {getItem:key => values.get(key) ?? null, setItem:(key, value) => values.set(key, value)};
  assert.equal(readSeenAnnouncement(storage), null);
  assert.ok(shouldAutoOpenAnnouncement({storage}));
  assert.equal(shouldAutoOpenAnnouncement({storage, inviteRoom:true}), false);
  markAnnouncementSeen(storage);
  assert.equal(readSeenAnnouncement(storage), LATEST_ANNOUNCEMENT_ID);
  assert.equal(hasUnreadAnnouncement(storage), false);
  assert.ok(shouldAutoOpenAnnouncement({storage, latestId:"next-release"}));
  markAnnouncementSeen(storage, "next-release");
  assert.equal(shouldAutoOpenAnnouncement({storage, latestId:"next-release"}), false);
  assert.deepEqual([...values], [["anime-fighters-web.1", "old settings"], [SEEN_ANNOUNCEMENT_KEY, "next-release"]]);
  const blocked = () => { throw new Error("storage denied"); };
  const disabled = {getItem:blocked, setItem:blocked};
  assert.equal(readSeenAnnouncement(disabled), null);
  assert.ok(shouldAutoOpenAnnouncement({storage:disabled}));
  assert.doesNotThrow(() => markAnnouncementSeen(disabled));
});

async function serve(t) {
  const dir = await mkdtemp(join(tmpdir(), "aurora-notice-test-"));
  const proc = spawn(process.execPath, ["scripts/serve.mjs"], {
    cwd:new URL("../", import.meta.url), env:{...process.env, HOST:"127.0.0.1", PORT:"0", MATCH_DATA_DIR:dir},
    stdio:["ignore", "pipe", "inherit"],
  });
  const closed = once(proc, "close");
  t.after(async () => { proc.kill(); await closed; await rm(dir, {recursive:true, force:true}); });
  for await (const line of createInterface({input:proc.stdout})) {
    const url = line.match(/Aurora Circuit ready on (http:\/\/\S+)/)?.[1];
    if (url) return url;
  }
  throw new Error("Game server exited before startup");
}

test("the real home screen opens unread notes once and keeps all versions accessible", {timeout:120000}, async t => {
  const url = await serve(t);
  const browser = await chromium.launch(existsSync(chromium.executablePath()) ? {executablePath:chromium.executablePath()} : {channel:"chrome"});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:1440,height:900}, locale:"zh-CN"});
  // Feed real polling and edge detection without requiring a physical controller on CI.
  await page.addInitScript(() => {
    window.noticePad = Array.from({length:16}, () => ({pressed:false}));
    Object.defineProperty(navigator, "getGamepads", {value:() => [{buttons:window.noticePad, axes:[0,0]}]});
  });
  async function pad(button) {
    await page.evaluate(async index => {
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      window.noticePad[index].pressed = true;
      await frame(); await frame();
      window.noticePad[index].pressed = false;
      await frame(); await frame();
    }, button);
  }
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(url);
  const modal = page.locator(".dialog.announcements");
  const content = modal.locator(".notice-content");
  const menu = page.locator("#homeAnnouncements"), shortcut = page.locator("#noticeShortcut");
  const saved = () => page.evaluate(key => localStorage.getItem(key), SEEN_ANNOUNCEMENT_KEY);
  const latest = LATEST_ANNOUNCEMENT;
  await modal.waitFor();
  assert.equal(await saved(), null);
  assert.equal(await content.locator("h3").textContent(), latest.title);
  assert.ok(await shortcut.locator(".notice-dot").isVisible());
  const screenshots = process.env.ANNOUNCEMENT_SCREENSHOTS;
  if (screenshots) await mkdir(screenshots, {recursive:true});
  for (const [name,width,height] of [["desktop",1440,900],["mobile",390,844],["small",320,568]]) {
    await page.setViewportSize({width,height});
    const header = await page.locator("#poster-picker, #home-language, #noticeShortcut, #settingsShortcut").evaluateAll(nodes =>
      nodes.map(node => { const {left,right,top,bottom} = node.getBoundingClientRect(); return {left,right,top,bottom}; }));
    assert.ok(header.every((r,i) => r.left>=0 && r.right<=width && (!i || (r.left>=header[i-1].right && r.top<header[i-1].bottom))), name);
    const bounds = await modal.boundingBox();
    assert.ok(bounds.x>=0 && bounds.y>=0 && bounds.x+bounds.width<=width && bounds.y+bounds.height<=height);
    assert.equal(await shortcut.locator("span").isVisible(), width>650);
    if (screenshots && name!=="small") {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({path:join(screenshots, name+"-modal.png"), animations:"disabled"});
    }
  }
  await page.setViewportSize({width:1440,height:900});
  for (const version of ANNOUNCEMENTS.slice(1)) {
    await content.evaluate(el => { el.scrollTop = 400; });
    await modal.getByRole("button", {name:version.version}).click();
    assert.equal(await content.locator("h3").textContent(), version.title);
    assert.equal(await content.locator("dd").first().textContent(), version.sections[0].items[0][1]);
    assert.equal(await content.evaluate(el => el.scrollTop), 0);
  }
  await modal.getByRole("button",{name:"我知道了"}).click();
  assert.equal(await saved(), LATEST_ANNOUNCEMENT_ID);
  assert.equal(await shortcut.locator(".notice-dot").isVisible(), false);
  assert.equal(await menu.locator(".notice-badge").isVisible(), false);
  await page.reload();
  await menu.waitFor();
  assert.equal(await modal.isVisible(), false);
  await shortcut.click();
  await page.keyboard.press("Escape");
  assert.ok(await shortcut.evaluate(el => document.activeElement === el));
  await menu.focus();
  await page.keyboard.press("Enter");
  await modal.waitFor();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  assert.equal(await content.locator("h3").textContent(), ANNOUNCEMENTS[1].title);
  await page.locator("#modal").click({position:{x:3,y:3}});
  assert.ok(await menu.evaluate(el => document.activeElement === el));
  await page.evaluate(([k,v]) => localStorage.setItem(k,v), [SEEN_ANNOUNCEMENT_KEY,ANNOUNCEMENTS[1].id]);
  await page.reload();
  await modal.waitFor();
  assert.equal(await content.locator("h3").textContent(), latest.title);
  await page.keyboard.press("Escape");
  assert.equal(await saved(), latest.id);
  await page.locator("#settingsShortcut").click();
  await page.keyboard.press("Escape");
  await menu.waitFor();
  assert.equal(await modal.isVisible(), false);
  for (const [locale, heading] of [["en","Patch notes"],["ja","アップデート情報"],["ko","업데이트 소식"]]) {
    await page.locator("#home-language").selectOption(locale);
    await shortcut.click();
    assert.ok(await page.getByRole("dialog",{name:heading}).isVisible());
    assert.ok(await content.locator("small").isVisible());
    await pad(15);  // D-pad right selects the next history button; A activates it.
    await pad(0);
    assert.equal(await content.locator("h3").textContent(), ANNOUNCEMENTS[1].title);
    await pad(1);
    assert.equal(await modal.isVisible(), false);
    assert.ok(await shortcut.evaluate(el => document.activeElement === el));
  }

  const blocked = await browser.newPage({locale:"zh-CN"});
  await blocked.addInitScript(() => Object.defineProperty(window, "localStorage", {get(){ throw new Error("storage disabled"); }}));
  await blocked.goto(url);
  await blocked.locator(".notice-done").click();
  await blocked.locator("#settingsShortcut").click();
  await blocked.keyboard.press("Escape");
  await blocked.locator("#homeAnnouncements").waitFor();
  assert.equal(await blocked.locator(".announcements:visible,.notice-dot:visible").count(), 0);

  const guest = await browser.newPage();
  await guest.route("**/api/official-packages", route => route.abort());
  await guest.goto(url+"?room=123456");
  await guest.waitForSelector('body[data-screen="connecting"]');
  assert.equal(await guest.locator(".announcements").count(), 0);
  assert.equal(await guest.evaluate(key => localStorage.getItem(key), SEEN_ANNOUNCEMENT_KEY), null);
  assert.deepEqual(errors, []);
});

test("cold startup covers the shell until styles and the first decoded poster are ready, with a working retry", {timeout:90000}, async t => {
  const url = await serve(t);
  const browser = await chromium.launch(existsSync(chromium.executablePath()) ? {} : {channel:"chrome"});
  t.after(() => browser.close());
  const page = await browser.newPage({locale:"fr-FR", serviceWorkers:"block", viewport:{width:390,height:844}});
  const css = "**/web/ui.css", poster = "**/poster-breakwater-portrait.webp*";
  let releaseCss, rejectPoster;
  const cssGate = new Promise(resolve => { releaseCss = resolve; });
  const posterGate = new Promise(resolve => { rejectPoster = resolve; });
  await page.route(css, async route => { await cssGate; await route.continue(); });
  await page.route(poster, async route => { await posterGate; await route.abort(); });
  const cssRequested = page.waitForRequest(css);
  const posterRequested = page.waitForRequest(poster);
  await page.goto(url, {waitUntil:"commit"});
  await cssRequested;
  const panel = page.locator("#startup");
  await panel.waitFor({state:"visible"});
  assert.equal(await panel.getByRole("status").innerText(), "正在加载游戏…");
  assert.equal(await page.locator("header").isVisible(), false);
  releaseCss();
  await posterRequested;
  assert.equal(await panel.isVisible(), true);
  assert.equal(await page.locator("#menu").isVisible(), false);
  rejectPoster();
  const retry = panel.getByRole("button", {name:"重新加载"});
  await retry.waitFor({state:"visible"});
  assert.match(await panel.getByRole("status").innerText(), /失败/);
  await page.unroute(css);
  await page.unroute(poster);
  await retry.click();
  await page.locator(".dialog.announcements").waitFor();
  assert.equal(await panel.count(), 0);
  for (const selector of ["#brand-logo", "#page h1 img", ".home-poster.current img"]) {
    assert.ok(await page.locator(selector).evaluate(image => image.complete && image.naturalWidth > 0), selector);
  }
  assert.match(await page.locator(".home-poster.current img").getAttribute("src"), /-portrait\.webp/);
});
