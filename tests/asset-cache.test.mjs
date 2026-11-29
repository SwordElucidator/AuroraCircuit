import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

test("locked seats share the running transfer with the briefing and recover after a failure", async t => {
  const requests = [], frames = [];
  let finish;
  const wait = new Promise(resolve => { finish = resolve; });
  t.mock.method(globalThis, "fetch", async url => {
    const path = new URL(url).pathname;
    requests.push(path);
    if (path === "/failed.glb" && requests.filter(value => value === path).length === 1)
      return new Response(null, {status:503});
    if (path === "/model.glb") await wait;
    return new Response(new Uint8Array([1, 2, 3]), {headers:{"content-length":"3"}});
  });
  const original = globalThis.document;
  globalThis.document = {baseURI:"https://example.test/"};
  t.after(() => { if (original) globalThis.document = original; else delete globalThis.document; });
  const {preloadAssets, readAsset} = await import("../web/assets.js?locked-seats");
  preloadAssets(["model.glb", "abandoned.glb"]);
  preloadAssets(["model.glb", "model.glb"]);
  assert.deepEqual(requests, ["/model.glb"]);
  const consumed = readAsset("model.glb", {transfer:(...args) => frames.push(args)});
  finish();
  assert.deepEqual(new Uint8Array(await consumed), new Uint8Array([1, 2, 3]));
  assert.deepEqual(frames.at(-1), ["model.glb", 3, 3, true]);
  await new Promise(resolve => setImmediate(resolve));
  preloadAssets(["failed.glb"]);
  assert.equal((await readAsset("failed.glb")).byteLength, 3);
  assert.deepEqual(requests, ["/model.glb", "/failed.glb", "/failed.glb"]);
});

test("browser reuses durable assets across pages, replaces only changed content and retries integrity failures", async t => {
  const worker = await readFile(new URL("../asset-worker.js", import.meta.url));
  const files = new Map([["a.glb","first model"], ["b.webp","unchanged image"]]);
  const gets = [];
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, "http://localhost").pathname;
    response.setHeader("Cache-Control", "no-store"); // Exclude the HTTP cache from the proof.
    if (path === "/game/asset-worker.js") {
      response.setHeader("Content-Type", "application/javascript");
      response.end(worker);
    } else if (path.startsWith("/game/assets/")) {
      const name = path.split("/").pop();
      gets.push(name);
      await new Promise(resolve => setTimeout(resolve, 30));
      response.end(files.get(name));
    } else {
      response.setHeader("Content-Type", "text/html");
      response.end("<title>asset fixture</title>");
    }
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = await chromium.launch(existsSync(chromium.executablePath()) ? {} : {channel:"chrome"});
  t.after(() => browser.close());
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("http://127.0.0.1:" + server.address().port + "/game/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("asset-worker.js");
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise(resolve => navigator.serviceWorker.addEventListener("controllerchange", resolve, {once:true}));
  });
  const read = (name, contents = files.get(name)) => {
    const version = createHash("sha256").update(contents).digest("base64url");
    return page.evaluate(async path => (await fetch(path)).text(), "assets/" + name + "?v=" + version);
  };
  assert.deepEqual(await Promise.all([read("a.glb"), read("a.glb"), read("b.webp")]),
    ["first model", "first model", "unchanged image"]);
  assert.deepEqual(gets.toSorted(), ["a.glb", "b.webp"]);
  await page.reload();
  assert.equal(await read("a.glb"), "first model");
  assert.equal(await read("b.webp"), "unchanged image");
  assert.equal(gets.length, 2);
  // Stale origin bytes must never be recorded under a new release's digest.
  await assert.rejects(read("a.glb", "new model"));
  files.set("a.glb", "new model");
  assert.equal(await read("a.glb"), "new model");
  assert.equal(await read("b.webp"), "unchanged image");
  assert.equal(await read("a.glb"), "new model");
  assert.deepEqual(gets.slice(2), ["a.glb", "a.glb"]);
  await page.evaluate(async () => {
    const [name] = await caches.keys();
    const cache = await caches.open(name);
    await cache.delete(new URL("assets/b.webp", location.href));
  });
  assert.equal(await read("a.glb"), "new model");
  assert.equal(await read("b.webp"), "unchanged image");
  assert.deepEqual(gets.slice(4), ["b.webp"]);
});
