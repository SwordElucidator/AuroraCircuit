// Run with Playwright on NODE_PATH and an installed Chrome. An optional second
// argument supplies a filename prefix for the windup and recovery screenshots.
const openGameHome = require("./ui/open-game-home.cjs");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function verify(browser, url, screenshotPrefix) {
  const page = await browser.newPage({
    viewport: { width: 1511, height: 813 }, offline: url.protocol === "file:", reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.clock.install();
  await openGameHome(page, url.href);
  for (const name of [/单人对战/, /单人 1v1/, /Selene/, /Yura/, /普通/, /赤砂野外观测站/])
    await page.getByRole("button", { name }).first().click();
  await page.locator('body[data-screen="fight"]').waitFor({timeout:90000});
  const radar = page.getByRole("group", { name:"来袭方向" });
  assert.equal(await radar.count(), 1, "The single-player HUD must mount its radar");

  // Hold the browser clock between rendered frames so the short windup can
  // be inspected and photographed before the CPU releases its attack.
  await page.clock.pauseAt(await page.evaluate(() => new Date(Date.now() + 250).toISOString()));
  const phases = {};
  for (let i = 0; i < 400 && !phases.recovery; i++) {
    await page.clock.runFor(48);
    const state = await radar.evaluate(group => {
      const marker = group.querySelector(".radar-edge:not([hidden])");
      if (!marker) return null;
      const rect = marker.getBoundingClientRect(), ink = getComputedStyle(marker, "::before");
      const clock = document.querySelector("#hud .clock").getBoundingClientRect();
      return {
        enemy: document.getElementById("state1").textContent,
        label: marker.getAttribute("aria-label"),
        visible: rect.width > 0 && rect.height > 0 && rect.x >= 0 && rect.right <= innerWidth &&
          rect.y >= 0 && rect.bottom <= innerHeight && ink.content !== "none" && ink.display !== "none" &&
          (!marker.classList.contains("front") || rect.top >= clock.bottom + 4),
      };
    });
    if (!state?.visible) continue;
    let phase;
    if (!phases.windup && /前摇|回身/.test(state.enemy) && state.label.endsWith("来袭")) phase = "windup";
    if (phases.windup && state.enemy.includes("收招") && state.label.endsWith("被锁定")) phase = "recovery";
    if (phase) {
      phases[phase] = state;
      if (screenshotPrefix) await page.screenshot({path:screenshotPrefix + "-" + phase + ".png"});
    }
  }
  assert.ok(phases.windup, "Yura's windup must visibly warn Selene");
  assert.ok(phases.recovery, "Yura's recovery must restore the lock marker");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify(phases));
}

async function main() {
  const url = new URL(process.argv[2]);
  const server = await chromium.launchServer({channel:"chrome", headless:true, args:["--use-angle=metal","--mute-audio"]});
  const chrome = server.process();
  chrome.once("exit", () => chrome.stderr?.destroy());
  try {
    await verify(await chromium.connect(server.wsEndpoint()), url, process.argv[3]);
  } finally { await server.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
