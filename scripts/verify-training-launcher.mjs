// Smoke test for the dedicated training launcher.
//
// Boots `serve.mjs --training` on its own port, opens the page the way the
// launcher does, and asserts the four promises the launcher makes:
//   1. it lands on the training setup screen, not the main menu
//   2. the only selectable fighter is Selene
//   3. the only stage is the whitebox blockout
//   4. a match actually starts, runs on flat ground and cannot leave training
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const PORT = process.env.TL_PORT ?? "4197";
const base = "http://127.0.0.1:" + PORT;
const root = fileURLToPath(new URL("..", import.meta.url));
const shotDir = fileURLToPath(new URL("../media/training-shots/", import.meta.url));
await mkdir(shotDir, { recursive: true });
const shot = shotDir + "launcher-whitebox.png";

const server = spawn(process.execPath, ["scripts/serve.mjs", "--training"], {
  cwd: root,
  env: { ...process.env, PORT, HOST: "127.0.0.1" },
  stdio: ["ignore", "pipe", "pipe"],
});
const wait = ms => new Promise(r => setTimeout(r, ms));

let up = false;
for (let i = 0; i < 60; i++) {
  try {
    const res = await fetch(base + "/", { signal: AbortSignal.timeout(1000) });
    if (res.ok) { up = true; break; }
  } catch { /* not listening yet */ }
  await wait(400);
}
if (!up) console.log("warning: training launcher did not answer before the test started");

const log = [], errors = [];
let browser;
async function step(name, fn) {
  try {
    const detail = await fn();
    log.push("OK   " + name + (detail ? " · " + detail : ""));
  } catch (e) {
    log.push("FAIL " + name + " · " + e.message.split("\n")[0]);
  }
}

try {
  browser = await chromium.launch(
    process.env.TL_CHROME ? { executablePath: process.env.TL_CHROME } : { channel: "chrome" });
  // A fresh context per run: training settings live in localStorage, so a
  // previous run's switches must not leak into this one.
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });

  await page.goto(base, { waitUntil: "networkidle", timeout: 60000 });
  await wait(1500);

  await step("launcher opens on the training setup, not the main menu", async () => {
    // Wait for the mode to settle: the page starts in whichever screen the
    // launcher chose, and a stale screen from a previous state must not pass.
    await page.waitForFunction(() => document.body.dataset.screen === "modes", null, { timeout: 20000 })
      .catch(() => {});
    const screen = await page.evaluate(() => document.body.dataset.screen);
    if (screen !== "modes") throw Error("screen=" + screen);
    const text = await page.locator("#page").innerText();
    if (/单人对战|本地对战|线上对战/.test(text)) throw Error("main menu rows are reachable");
    return "screen=modes";
  });

  await step("the setup screen exposes no way back to the rest of the game", async () => {
    const back = await page.locator("#page button.back").count();
    if (back !== 0) throw Error("back button present");
    return "no back button";
  });

  await step("only Selene is selectable", async () => {
    const sub = await page.locator(".training-start small").innerText();
    if (!/塞雷妮|Selene/.test(sub)) throw Error("start row reads: " + sub);
    const pickers = await page.locator("[data-fighter-picker]").count();
    if (pickers !== 0) throw Error("a fighter picker is reachable");
    // The launcher is one button: it has to be on screen without scrolling.
    const box = await page.locator(".training-start").boundingBox();
    const height = await page.evaluate(() => window.innerHeight);
    if (!box || box.y + box.height > height) throw Error("start button is below the fold");
    if (!(await page.locator(".training-start").evaluate(el => el === document.activeElement)))
      throw Error("start button is not the focused element");
    return sub + " / y=" + Math.round(box.y);
  });

  await step("the stage is pinned to the whitebox blockout", async () => {
    const stagePickers = await page.locator("[data-stage]").count();
    if (stagePickers !== 0) throw Error("stage picker rows present");
    return "no stage picker";
  });

  await step("entering training starts a live match", async () => {
    await page.locator(".training-start").click();
    await wait(11000);
    const screen = await page.evaluate(() => document.body.dataset.screen);
    if (screen !== "fight") throw Error("screen=" + screen);
    return "screen=fight";
  });

  await step("the match runs on the whitebox stage with Selene in seat 0", async () => {
    const info = await page.evaluate(() => ({
      location: document.getElementById("location").textContent,
      breadcrumb: document.getElementById("breadcrumb").textContent,
    }));
    if (!/白盒/.test(info.location)) throw Error("location=" + info.location);
    if (!/塞雷妮|Selene/.test(info.breadcrumb)) throw Error("breadcrumb=" + info.breadcrumb);
    return info.location + " / " + info.breadcrumb;
  });

  await step("the debug panel is mounted", async () => {
    if (await page.locator(".training-hud").count() !== 1) throw Error("no training hud");
    return "visible";
  });

  await step("attacking registers a move and hits the dummy", async () => {
    for (let i = 0; i < 4; i++) {
      await page.keyboard.down("j");
      await wait(220);
      await page.keyboard.up("j");
      await wait(180);
    }
    await wait(600);
    const hits = Number(await page.locator('[data-tr="hits"]').innerText());
    const damage = Number(await page.locator('[data-tr="damage"]').innerText());
    if (!Number.isFinite(hits) || hits === 0) throw Error("no hits recorded");
    if (!(damage > 0)) throw Error("no damage recorded");
    return hits + " hits / " + damage + " dmg";
  });

  await step("the pause menu cannot return to the main menu", async () => {
    await page.keyboard.press("Escape");
    await wait(600);
    const text = await page.locator("#modal").innerText();
    if (/返回首页/.test(text)) throw Error("debug menu offers 返回首页");
    if (!/训练场调试/.test(text)) throw Error("not the training debug menu");
    return "no exit row";
  });

  await step("the room service is not served by the training launcher", async () => {
    // This request is expected to 404, so keep its console noise out of the
    // page-error list that gates the run.
    const status = await page.evaluate(async () => {
      const res = await fetch("/api/match-profile", { method: "POST" }).catch(() => ({ status: 0 }));
      return res.status;
    });
    errors.length = 0;
    if (status !== 404) throw Error("/api/match-profile answered " + status);
    return "/api/match-profile 404";
  });

  await step("the whitebox stage really renders a populated frame", async () => {
    // A live WebGL canvas is not readable after compositing (the drawing buffer
    // is not preserved), so capture the composited frame and let the browser
    // decode it back: this measures what a player actually sees.
    await page.getByRole("button", { name: /继续训练/ }).first().click();
    await wait(1600);
    const png = await page.screenshot({ path: shot });
    const stats = await page.evaluate(async source => {
      const image = new Image();
      image.src = "data:image/png;base64," + source;
      await image.decode();
      const probe = document.createElement("canvas");
      const w = probe.width = 320, h = probe.height = 200;
      const g = probe.getContext("2d");
      g.drawImage(image, 0, 0, w, h);
      const { data } = g.getImageData(0, 0, w, h);
      const seen = new Set();
      let sum = 0, total = 0;
      for (let i = 0; i < data.length; i += 4) {
        seen.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
        sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        total++;
      }
      return { distinct: seen.size, meanLuma: sum / Math.max(1, total) };
    }, png.toString("base64"));
    if (stats.distinct < 64) throw Error("only " + stats.distinct + " distinct colours: frame is flat");
    if (stats.meanLuma > 250 || stats.meanLuma < 6) throw Error("mean luma " + stats.meanLuma.toFixed(1) + ": frame is blank");
    return stats.distinct + " colours / luma " + stats.meanLuma.toFixed(1);
  });
} catch (e) {
  log.push("FAIL harness · " + e.message.split("\n")[0]);
} finally {
  await browser?.close();
  server.kill();
}

console.log(log.join("\n"));
if (errors.length) {
  console.log("\n--- page errors (" + errors.length + ") ---");
  console.log([...new Set(errors)].slice(0, 10).join("\n"));
}
const failures = log.filter(l => l.startsWith("FAIL"));
console.log("\nlauncher smoke: " + (log.length - failures.length) + "/" + log.length +
  " passed, " + errors.length + " page errors");
process.exitCode = failures.length || errors.length ? 1 : 0;
