// Run with Playwright on NODE_PATH and an installed Chrome. Pass the HTTP dist URL or standalone file URL.
const openGameHome = require("./ui/open-game-home.cjs");
const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {readFileSync, readdirSync, existsSync} = require("node:fs");
const path = require("node:path");
const {chromium} = require("playwright");

const audioDir = path.resolve(__dirname, "../assets/audio");
const chloeAssets = {
  "assets/selection/full/chloe.webp":[1024,1536],
  "assets/selection/chloe.webp":[1536,1024],
  "assets/selection/cards/chloe.webp":[448,448],
  "assets/skin/chloe-home.webp":[1024,1536],
};
const manifest = {};
for (const file of readdirSync(audioDir, {recursive:true}).filter(f => /\.(mp3|wav)$/.test(f))) {
  if (file === "awaken_burst.mp3") continue; // Archived recording outside the playable catalog.
  const name = file.replace(/\.(mp3|wav)$/, "");
  const sha = createHash("sha256").update(readFileSync(path.join(audioDir, file))).digest("hex");
  const index = path.join(audioDir, name+".json");
  manifest[sha] = {name, index:existsSync(index) ? JSON.parse(readFileSync(index)) : null};
}

// See the live release objects through the debugger, without changing the bundle or publishing a test API.
async function exposeGameObject(client, keys, alias) {
  const props = (objectId, generatePreview=false) => client.send("Runtime.getProperties", {objectId, ownProperties:true, generatePreview});
  const handler = await client.send("Runtime.evaluate", {expression:"document.querySelector('#settingsShortcut').onclick"});
  const scopes = (await props(handler.result.objectId)).internalProperties.find(p => p.name === "[[Scopes]]");
  const module = (await props(scopes.value.objectId)).result.find(p => p.value?.description === "Module");
  const entries = (await props(module.value.objectId, true)).result;
  // CDP truncates object previews. Inspect the full property list of plausible instances.
  const candidates = entries.filter(p => p.value?.preview?.properties?.some(v => keys.includes(v.name)));
  const matches = [];
  for (const entry of candidates) {
    const {result} = await props(entry.value.objectId);
    if (keys.every(key => result.some(p => p.name === key))) matches.push(entry);
  }
  assert.equal(matches.length, 1, alias+" in release module");
  await client.send("Runtime.callFunctionOn", {objectId:matches[0].value.objectId,
    functionDeclaration:"function(key){window[key]=this}", arguments:[{value:alias}]});
}

function traceWebAudio(manifest) {
  const ids = new WeakMap(), sources = new WeakMap();
  const log = window.trace = {decodes:{}, starts:[], cutoff:[]};
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = async function(bytes, ...args) {
    const digest = crypto.subtle.digest("SHA-256", bytes);
    const buffer = await decode.call(this, bytes, ...args);
    const sha = Array.from(new Uint8Array(await digest), b => b.toString(16).padStart(2,"0")).join("");
    const asset = manifest[sha];
    if (!asset) throw Error("Unexpected audio digest "+sha);
    ids.set(buffer,asset);
    log.decodes[asset.name] = {sha256:sha, channels:buffer.numberOfChannels, frames:buffer.length, sampleRate:buffer.sampleRate};
    return buffer;
  };
  const start = AudioBufferSourceNode.prototype.start, stop = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.start = function(when=0, offset=0, ...args) {
    const result = start.call(this, when, offset, ...args);
    const asset = ids.get(this.buffer);
    if (asset) {
      const cue = asset.index && Object.keys(asset.index).find(k => Math.abs(asset.index[k][0]-offset)<.00001);
      const row = {name:asset.index ? asset.name+"/"+cue : "bgm/"+asset.name, when, offset, loop:this.loop,
        loopStart:this.loopStart, loopEnd:this.loopEnd, duration:this.buffer.duration, rate:this.playbackRate.value};
      sources.set(this,row);
      log.starts.push(row);
    }
    return result;
  };
  AudioBufferSourceNode.prototype.stop = function(when=0) {
    const result = stop.call(this, when);
    if (sources.has(this)) sources.get(this).stop = when;
    return result;
  };
  const target = AudioParam.prototype.setTargetAtTime;
  AudioParam.prototype.setTargetAtTime = function(value, when, smoothing) {
    const result = target.call(this,value,when,smoothing);
    if (this === window.probeBus?.dsp?.musicLowpass?.frequency) log.cutoff.push({value,when});
    return result;
  };
}

async function verify(browser, url) {
  const offline = new URL(url).protocol === "file:";
  const context = await browser.newContext({locale:"zh-CN", viewport:{width:960,height:640}, reducedMotion:"reduce", offline});
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const client = await context.newCDPSession(page);
  const errors = {console:[], page:[], requests:[], http:[]};
  const counts = {http:0, externalHttp:0, extraFiles:0};
  page.on("console", m => {if (m.type()==="error") errors.console.push(m.text());});
  page.on("pageerror", e => errors.page.push(e.message));
  page.on("requestfailed", r => errors.requests.push([r.url(),r.failure().errorText]));
  page.on("response", r => {if (r.status()>=400) errors.http.push([r.url(),r.status()]);});
  page.on("request", r => {
    const request = new URL(r.url());
    if (["http:","https:"].includes(request.protocol)) {
      counts.http++;
      if (request.origin !== new URL(url).origin) counts.externalHttp++;
    }
    if (request.protocol==="file:" && request.href!==url) counts.extraFiles++;
  });
  const button = name => page.getByRole("button",{name}).first();
  const click = name => button(name).click();
  const wait = (fn,arg) => page.waitForFunction(fn,arg,{timeout:60000});
  const mark = () => page.evaluate(()=>trace.starts.length);
  async function heard(name, since=0) {
    const h=await wait(({name,since})=>trace.starts.slice(since).find(r=>r.name===name), {name,since})
      .catch(err=>{throw Error("Waiting for "+name+" since source "+since,{cause:err});});
    const row=await h.jsonValue(); await h.dispose();
    return row;
  }
  const pref = page.getByLabel("对战 BGM 偏好");
  const values = {"总音量":"0.85","音乐":"0.55","音效":"0.65","角色台词":"0.75","系统播报":"0.7"};
  const screen = id => page.locator('body[data-screen="'+id+'"]').waitFor();
  const out = {url, chrome:browser.version(), offline, settings:{}, filters:{}, covers:{}, chloeAssets:{}, matches:[]};
  async function checkChloe(asset, locator) {
    const result = await locator.evaluate(async element => {
      let img = element;
      if (!(img instanceof HTMLImageElement)) {
        const background = element.style.getPropertyValue("--art");
        img = new Image();
        img.src = background.match(/^url\("(.*)"\)$/)[1];
      }
      await img.decode();
      const bytes = await (await fetch(img.currentSrc)).arrayBuffer();
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      return {complete:img.complete, width:img.naturalWidth, height:img.naturalHeight,
        sha256:Array.from(new Uint8Array(digest), b=>b.toString(16).padStart(2,"0")).join("")};
    });
    assert.ok(result.complete, asset);
    assert.deepEqual([result.width,result.height], chloeAssets[asset], asset);
    const source = readFileSync(path.resolve(__dirname, "..", asset));
    assert.equal(result.sha256, createHash("sha256").update(source).digest("hex"), asset);
    out.chloeAssets[asset] = result;
  }
  try {
    await page.addInitScript(() => {
      const key = "anime-fighters-web.1";
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({burstMusic:true}));
    });
    await page.addInitScript(traceWebAudio, manifest);
    await openGameHome(page, url); await screen("home");
    await page.keyboard.press("Shift"); await heard("bgm/menu");
    await page.locator("#settingsShortcut").click();
    for (const [label,value] of Object.entries(values)) await page.getByRole("slider",{name:label, exact:true}).fill(value);
    assert.equal(await page.locator("#burstMusic").count(),0);
    await pref.selectOption("solar_kiln");
    await page.reload(); await screen("home");
    await page.keyboard.press("Shift"); await heard("bgm/menu");
    await page.locator("#settingsShortcut").click();
    for (const label of Object.keys(values)) out.settings[label]=await page.getByRole("slider",{name:label,exact:true}).inputValue();
    assert.deepEqual(out.settings, values);
    assert.equal(await page.evaluate(()=>"burstMusic" in JSON.parse(localStorage.getItem("anime-fighters-web.1"))),false);
    assert.equal(await pref.inputValue(),"solar_kiln");
    out.settings.preferenceAfterReload = await pref.inputValue();
    await page.keyboard.press("Escape");
    await click(/BGM 库/);
    assert.equal(await pref.inputValue(),"solar_kiln");
    for (const [label,n] of [["对战演唱曲",8],["系统音乐",4],["全部 BGM",12]]) {
      const filter=button(new RegExp(label));
      assert.equal(await filter.locator("small").innerText(),String(n));
      await filter.click();
      out.filters[label]=await page.locator(".music-track:visible").count();
      assert.equal(out.filters[label],n);
    }
    const tracks = await page.locator(".music-track").evaluateAll(rows=>rows.map(row=>row.dataset.track));
    for (const id of tracks) {
      if (id !== "menu") {
        const since=await mark();
        await page.locator('.music-track[data-track="'+id+'"]').click();
        const row=await heard("bgm/"+id,since);
        assert.equal(row.offset,0); assert.equal(row.rate,1);
      }
      out.covers[id]=await page.locator(".music-cover").evaluate(async img=>{
        await img.decode(); return img.complete ? img.naturalWidth : 0;
      });
      assert.ok(out.covers[id]>0,id+" cover");
      if (id==="defeat") await checkChloe("assets/skin/chloe-home.webp", page.locator(".music-cover"));
    }
    assert.equal(await pref.locator('option[value="awaken_burst"]').count(),0);
    await pref.selectOption("lunar_velodrome"); await page.locator("#settingsShortcut").click();
    assert.equal(await pref.inputValue(),"lunar_velodrome"); await pref.selectOption("auto");
    await page.keyboard.press("Escape"); assert.equal(await pref.inputValue(),"auto");
    out.settings.libraryToSettings="lunar_velodrome"; out.settings.settingsToLibrary="auto";
    await page.keyboard.press("Escape"); await screen("home");

    await exposeGameObject(client,["settings","track","offset","paused"],"probeBus");
    const cast = Object.values(manifest).map(a=>a.name).filter(n=>n.startsWith("cast/")).map(n=>n.slice(5));
    // Exercise the same atlas loader for the cast members who do not enter these matches.
    await page.evaluate(async ids=>{await probeBus.prepareFighters(ids);},cast);
    const stage="bgm/tidal_lock_vocal";
    async function fight(size, outcome) {
      const begin=await mark(), row={size,outcome};
      await click(/本地对战/); await click(size===2?/本地双人/:/本地四人/);
      await heard("bgm/select",begin); await heard("operator/select_fighter",begin);
      const voice = size===2 ? "cast/chloe" : "yura";
      if (size===2) {
        const chloe = button(/DeepSeek/);
        await chloe.focus();
        await checkChloe("assets/selection/full/chloe.webp", page.locator('#fighter-art img[data-fighter="chloe"]'));
        await checkChloe("assets/selection/cards/chloe.webp", chloe.locator("img"));
        await chloe.click();
      } else await click(/Yura|由良/);
      await heard(voice+"/vo_select",begin);
      for (const fighter of (size===2?[/Rin/]:[/Rin/,/Selene/,/Volta/])) await click(fighter);
      await screen("stage"); await heard("operator/select_stage",begin);
      const launch=await mark(); await click(/白帆海洋实习场/);
      await screen("fight");
      await exposeGameObject(client,["stage","frame","result","weapons"],"probeMatch");
      const base=await heard(stage,launch);
      assert.equal(base.offset,0);
      for (const name of ["tactical/sortie","operator/ready_go",voice+"/vo_sortie"]) await heard(name,launch);
      if (size===2) await checkChloe("assets/selection/chloe.webp", page.locator("#art"));
      row.render=await page.evaluate(()=>({fighters:probeMatch.f.length,drawCalls:probeMatch.terrain.renderer.info.render.calls,
        viewports:document.querySelectorAll(".reticle").length, canvas:[document.getElementById("viewport").width,document.getElementById("viewport").height]}));
      assert.ok(row.render.canvas.every(n=>n>0)); assert.equal(row.render.viewports,size); assert.equal(row.render.fighters,size); assert.ok(row.render.drawCalls>0);
      await page.keyboard.press("l"); await heard("tactical/lock_switch",launch);
      await page.keyboard.down("Comma"); await heard("tactical/boost_loop",launch); await page.keyboard.up("Comma");
      await page.keyboard.down("j"); await heard("tactical/charge_loop",launch); await heard("tactical/charge_ready",launch); await page.keyboard.up("j");
      await wait(()=>!probeMatch.f[0].move && !probeMatch.f[0].land && probeMatch.f[0].mobility!=="bd" &&
        !probeBus.voices.has(probeBus.spoken?.voice));
      await page.evaluate(fraction=>{probeMatch.f[0].aw=probeMatch.f[0].def.awaken_max*fraction;},size===2 ? .5 : 1);
      const aw=await mark(); await page.keyboard.press("p");
      const awakened=await heard("tactical/awaken_start",aw);
      for (const name of ["tactical/awaken_aura_loop","tactical/awaken_start","operator/ex_burst",voice+"/vo_awaken"]) await heard(name,aw);
      await wait(()=>!probeMatch.f[0].move && !probeMatch.f[0].land);
      await page.keyboard.press("p"); await heard("tactical/ult_cutin",aw); await heard(voice+"/vo_ultimate",aw);
      await wait(t=>probeBus.ctx.currentTime>=t+1,awakened.when);
      await page.evaluate(()=>{probeMatch.f[0].awake=1;});
      await heard("tactical/awaken_end",aw);
      const music=await page.evaluate(start=>trace.starts.slice(start).filter(r=>r.name.startsWith("bgm/")),launch);
      assert.deepEqual(music,[base]);
      assert.equal(music[0].stop,undefined);
      row.music={track:base.name,continuous:true};
      const end=await mark(), victim=outcome==="victory"?1:0;
      await page.evaluate(slot=>{const a=probeMatch.f[slot]; a.cost=a.def.cost; a.hp=0;},victim);
      await screen("end"); await heard("tactical/ko_sub_drop",end); await heard("tactical/match_end",end);
      row.cutoff=await page.evaluate(()=>trace.cutoff.slice(-2));
      assert.deepEqual(row.cutoff.map(r=>r.value),[650,20000]);
      assert.ok(Math.abs(row.cutoff[1].when-row.cutoff[0].when-.18)<.001);
      await heard("bgm/"+outcome,end); await heard("operator/game_set",end); await heard("operator/"+outcome,end);
      const featuredName=await page.locator(".victory-pilot strong").innerText();
      const actor=await page.evaluate(name=>probeMatch.f.find(fighter=>
        fighter.team===probeMatch.result && fighter.def.display_name===name)?.def.character_id,featuredName);
      assert.ok(actor,"featured pilot belongs to the winning team: "+featuredName);
      row.featuredQuote=(actor==="yura"?actor:"cast/"+actor)+"/vo_victory";
      await heard(row.featuredQuote,end);
      row.result=await page.evaluate(()=>probeMatch.result);
      row.resultRows=await page.locator(".result-line").count();
      assert.equal(row.result,outcome==="victory"?0:1); assert.equal(row.resultRows,size);
      row.heard=await page.evaluate(begin=>[...new Set(trace.starts.slice(begin).map(r=>r.name))],begin);
      assert.ok(!row.heard.includes("tactical/result_fanfare"));
      row.sustains=await page.evaluate(begin=>trace.starts.slice(begin).filter(r=>r.name.endsWith("_loop")).map(({name,loop,loopStart,loopEnd})=>({name,loop,loopStart,loopEnd})),launch);
      for (const loop of row.sustains) assert.ok(loop.loop && loop.loopEnd>loop.loopStart);
      out.matches.push(row);
    }
    await fight(2,"victory"); await click(/主菜单/); await screen("home");
    await fight(4,"defeat");
    await click(/再战一场/); await screen("fight");
    await exposeGameObject(client,["stage","frame","result","weapons"],"probeMatch");
    const finish=await mark();
    await page.evaluate(()=>{for(const a of probeMatch.f) a.hp=1000; probeMatch.frame=probeMatch.timeLimitFrames-1;});
    await screen("end"); await heard("operator/draw",finish); await heard("bgm/menu",finish); await heard("tactical/result_fanfare",finish);
    out.draw=await page.evaluate(from=>({winner:probeMatch.result,sources:trace.starts.slice(from).map(r=>r.name)}),finish);
    assert.equal(out.draw.winner,-1);
    assert.equal(out.draw.sources.filter(n=>n==="tactical/result_fanfare").length,1);
    assert.ok(!out.draw.sources.some(n=>/\/(vo_victory|vo_defeat)$/.test(n)));
    await click(/主菜单/); await screen("home"); await page.waitForLoadState("networkidle");
    out.decodes=await page.evaluate(()=>trace.decodes);
    assert.equal(Object.keys(out.chloeAssets).length,4);
    const expectedBanks = [
      "combat", "operator", "tactical", "yura", "skill-calls",
      "cast/caster_a", "cast/chloe", "cast/dual_k", "cast/eleanor", "cast/knight_x", "cast/mecha_s",
      "cast/melody", "cast/meridian", "cast/noel", "cast/polearm_z", "cast/pyro_f", "cast/rin", "cast/suzune", "cast/sylvie",
      "cast/mecha_s_mecha", "cast/yura", // Dedicated foley banks.
    ];
    assert.deepEqual(Object.values(manifest).filter(a=>a.index).map(a=>a.name).sort(),
      expectedBanks.sort(),"audio bank manifest");
    assert.equal(Object.values(manifest).filter(a=>!a.index).length,12,"BGM tracks");
    for (const [sha,asset] of Object.entries(manifest)) {
      assert.equal(out.decodes[asset.name]?.sha256,sha,asset.name);
      assert.ok(out.decodes[asset.name].frames>0);
    }
    out.network=counts; out.errors=errors;
    for (const list of Object.values(errors)) assert.deepEqual(list,[]);
    assert.equal(counts.externalHttp,0); assert.equal(counts.extraFiles,0);
    if (offline) assert.equal(counts.http,0);
    return out;
  } catch (err) {
    console.error(await page.evaluate(()=>({screen:document.body.dataset.screen, tail:window.trace?.starts.slice(-12).map(r=>r.name)})),errors);
    throw err;
  } finally {await context.close();}
}

async function main() {
  const url = new URL(process.argv[2]).href;
  const server = await chromium.launchServer({channel:"chrome", headless:true, args:["--use-angle=metal","--mute-audio"]});
  const chrome = server.process();
  // Chrome's updater and crash reporter on macOS can inherit stderr beyond the browser's exit.
  chrome.once("exit", () => chrome.stderr?.destroy());
  try {
    const browser = await chromium.connect(server.wsEndpoint());
    return await verify(browser,url);
  } finally {await server.close();}
}

main().then(report => console.log(JSON.stringify(report,null,2)))
  .catch(err => {console.error(err); process.exitCode=1;});
