// Headless smoke test for the training ground. Boots the dev server, opens the
// real page in Chromium, walks the menu into training, and asserts the debug
// panel and lock target actually work. No gameplay shortcuts: it clicks the
// same buttons a player would.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const PORT = process.env.TR_PORT ?? "4199";
const base = "http://127.0.0.1:" + PORT;
const root = fileURLToPath(new URL("..", import.meta.url));

const server = spawn(process.execPath, ["scripts/serve.mjs"], {
  cwd: root,
  env: { ...process.env, PORT, HOST: "127.0.0.1" },
  stdio: ["ignore", "pipe", "pipe"],
});
const wait = ms => new Promise(r => setTimeout(r, ms));

// Poll the port instead of assuming a fixed startup time: the dev server hashes
// the asset tree on boot, which takes longer on a cold cache.
let up = false;
for (let i = 0; i < 60; i++) {
  try {
    const res = await fetch(base + "/", { signal: AbortSignal.timeout(1000) });
    if (res.ok) { up = true; break; }
  } catch { /* not listening yet */ }
  await wait(400);
}
if (!up) console.log("warning: dev server did not answer before the test started");

const errors = [];
const log = [];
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
    process.env.TR_CHROME ? { executablePath: process.env.TR_CHROME } : { channel: "chrome" },
  );
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });

  await page.goto(base, { waitUntil: "networkidle", timeout: 60000 });
  await wait(1200);

  await step("home menu rendered", async () => {
    const n = await page.locator(".menu-list .row").count();
    if (n < 6) throw Error("only " + n + " rows");
    return n + " rows";
  });

  await step("training entry present", async () => {
    const text = await page.locator("#page").innerText();
    if (!/训练场|Training ground/.test(text)) throw Error("no training row");
    return "found";
  });

  await step("open training setup", async () => {
    await page.getByRole("button", { name: /训练场/ }).first().click();
    await wait(600);
    const n = await page.locator(".training-setup .row").count();
    if (n === 0) throw Error("setup list empty");
    return n + " switches";
  });

  await step("enter training", async () => {
    await page.locator(".training-start").click();
    await wait(9000);
    const screen = await page.evaluate(() => document.body.dataset.screen);
    if (screen !== "fight") throw Error("screen=" + screen);
    return "screen=fight";
  });

  await step("debug panel mounted", async () => {
    const n = await page.locator(".training-hud").count();
    if (n !== 1) throw Error("panel count " + n);
    if (!(await page.locator(".training-hud").isVisible())) throw Error("panel hidden");
    return "visible";
  });

  await step("lock target engaged", async () => {
    const state = await page.locator(".tr-lock").getAttribute("data-state");
    if (!state) throw Error("no lock state");
    return "state=" + state;
  });

  await step("frame bar draws on attack", async () => {
    await page.keyboard.down("j");
    await wait(140);
    await page.keyboard.up("j");
    await wait(60);
    const move = await page.locator('[data-tr="move"]').innerText();
    if (move === "—") throw Error("move never registered");
    return "move=" + move;
  });

  await step("hit counter increments", async () => {
    for (let i = 0; i < 5; i++) {
      await page.keyboard.down("j");
      await wait(220);
      await page.keyboard.up("j");
      await wait(160);
    }
    await wait(600);
    const hits = Number(await page.locator('[data-tr="hits"]').innerText());
    const dmg = Number(await page.locator('[data-tr="damage"]').innerText());
    if (hits === 0) throw Error("no hits registered");
    return hits + " hits / " + dmg + " dmg";
  });

  await step("pause opens debug menu", async () => {
    await page.keyboard.press("Escape");
    await wait(500);
    if (!(await page.locator("#modal [role=dialog]").count())) throw Error("no dialog");
    const text = await page.locator("#modal").innerText();
    if (!/木桩|Dummy/.test(text)) throw Error("not the training dialog");
    return "ok";
  });

  await step("frame table opens", async () => {
    await page.getByRole("button", { name: /帧数据表|FRAME DATA|Frame data/ }).first().click();
    await wait(600);
    const rows = await page.locator(".training-frames tbody tr").count();
    if (rows < 5) throw Error("rows=" + rows);
    return rows + " moves";
  });

  await step("frame table back button", async () => {
    const html = await page.locator("#page").innerHTML();
    const buttons = await page.locator("#page button").allInnerTexts();
    if (!buttons.length) throw Error("no buttons, html=" + html.slice(0, 160));
    return buttons.join(" | ").slice(0, 120);
  });

  await step("return to debug menu", async () => {
    await page.locator("#page button").last().click();
    await wait(500);
    if (!(await page.locator("#modal").isVisible())) throw Error("menu did not reopen");
    return "ok";
  });

  await step("resume training", async () => {
    await page.getByRole("button", { name: /继续训练|Resume training|トレーニング再開/ }).first().click();
    await wait(600);
    const screen = await page.evaluate(() => document.body.dataset.screen);
    if (screen !== "fight") throw Error("screen=" + screen);
    return "screen=fight";
  });
} catch (e) {
  log.push("FAIL harness · " + e.message.split("\n")[0]);
} finally {
  await browser?.close();
  server.kill();
  await rm(new URL("../.match-data", import.meta.url), { recursive: true, force: true }).catch(() => {});
}

console.log(log.join("\n"));
if (errors.length) {
  console.log("\n--- page errors (" + errors.length + ") ---");
  console.log([...new Set(errors)].slice(0, 10).join("\n"));
}
const failures = log.filter(l => l.startsWith("FAIL"));
console.log("\nsmoke: " + (log.length - failures.length) + "/" + log.length + " passed, " +
  errors.length + " page errors");
process.exitCode = failures.length || errors.length ? 1 : 0;
