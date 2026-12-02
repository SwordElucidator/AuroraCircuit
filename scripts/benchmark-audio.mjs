// Headless audio dispatch benchmark. Simulation and Web Audio clocks both advance at 60 Hz.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { PerspectiveCamera } from "three";
import { Match, prepare, CHARGE_TICKS, canAimAt } from "../web/combat.js";
import { Cpu } from "../web/ai.js";
import { AudioBus } from "../web/audio.js";
import { ClockContext } from "../tests/support/audio-context.mjs";
import { battleSong } from "../web/battle-music.js";
import { arenas } from "../web/arena-layouts.js";
import { ArenaTerrain } from "../web/arena-terrain.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const audio = resolve(root, "assets/audio");
const json = path => JSON.parse(readFileSync(path, "utf8"));
const data = prepare(json(resolve(root, "assets/game-data.json")));
const cues = ("lock_switch red_lock cs_hum cs_ready overheat bd_sustain cancel_snap boost_recover heavy_land ammo_empty ammo_reload " +
  "awaken_ready awaken_start awaken_end ult_cutin cost_over low_cost hurry_up countdown match_end kill_confirm ally_down select_cue result_fanfare").split(" ");
const aliases = {chargeReady:"cs_ready", charge_ready:"cs_ready", charge_loop:"cs_hum", boost_loop:"bd_sustain",
  landHeavy:"heavy_land", countdownTick:"countdown", countdown_tick:"countdown", awaken:"awaken_start", ultimate:"ult_cutin", ui_select:"select_cue"};
const tacticalKey = name => aliases[name] ?? name.replace(/[A-Z]/g, m => "_"+m.toLowerCase());
const increment = (obj, key) => { obj[key] = (obj[key] ?? 0) + 1; };
const coverageRow = () => ({opportunities:0, worldEvents:0, audibleStarts:0, eventTypes:{}, sounds:{}, contextWorldEvents:{}, genericFallbacks:{}});
const coverageTable = () => Object.fromEntries(cues.map(k => [k, coverageRow()]));
const ids1 = ["yura","mecha_s"], ids2 = ["caster_a","suzune","knight_x","chloe"];

globalThis.document = {baseURI:new URL("../", import.meta.url).href};
globalThis.window = {AudioContext:ClockContext};
globalThis.fetch = async url => ({ok:existsSync(fileURLToPath(url)), json:async () => json(fileURLToPath(url))});
const cast = readdirSync(resolve(audio,"cast")).filter(p=>p.endsWith(".json")).map(p=>p.slice(0,-5));
const buffers = new Map();
function loadBuffer(name) {
  if (buffers.has(name)) return buffers.get(name);
  const bytes = readFileSync(resolve(audio,name));
  let duration;
  if (name.endsWith(".wav")) {
    assert.equal(bytes.toString("ascii",0,4),"RIFF");
    let bytesPerSec, dataBytes;
    for (let i=12; i+8<=bytes.length;) {
      const chunk=bytes.toString("ascii",i,i+4), n=bytes.readUInt32LE(i+4);
      if (chunk==="fmt ") bytesPerSec=bytes.readUInt32LE(i+16);
      if (chunk==="data") dataBytes=n;
      i += 8+n+(n%2);
    }
    duration=dataBytes/bytesPerSec;
  } else if (existsSync(resolve(audio,name.replace(/\.mp3$/, ".json")))) {
    const bounds = Object.values(json(resolve(audio,name.replace(/\.mp3$/, ".json"))));
    duration=Math.max(...bounds.map(([offset,len])=>offset+len));
  } else {
    // The game MP3s are CBR 192 kb/s. Only sprite scheduling is benchmarked.
    duration=bytes.length*8/192000;
  }
  assert.ok(bytes.length>0 && Number.isFinite(duration) && duration>0,name);
  const buffer = {name,duration};
  buffers.set(name, buffer);
  return buffer;
}
const optionalMusic = Object.fromEntries(["select","awaken_burst","victory","defeat"].map(key =>
  [key,existsSync(resolve(audio,key+".mp3"))]));
const optionalBanks = {};
for (const name of ["tactical","operator"]) {
  const mp3 = existsSync(resolve(audio,name+".mp3")), index = existsSync(resolve(audio,name+".json"));
  optionalBanks[name] = {audioPresent:mp3,indexPresent:index};
  if (mp3 && index) optionalBanks[name].duration = loadBuffer(name+".mp3").duration;
}

async function audioBus(ids, stage) {
  const bus = new AudioBus({master:.8, music:.4, sfx:.75, dialogue:.9});
  bus.decode = async name => loadBuffer(name);
  bus.activate();
  await Promise.all([bus.optionalReady,bus.loadingBank,bus.prepareFighters([...cast,...ids])]);
  assert.ok(bus.bank && [...cast,"moon"].every(k=>bus.fighterBanks.has(k)));
  bus.setBattleContext(stage, [0]);
  await bus.setBattleMusic(stage, {restart:true});
  return bus;
}

function observer(bus, ids) {
  const cover = coverageTable();
  const pool = {playCalls:0, started:0, evictions:0, importantPlayDrops:0, peakVoices:0,
    maxStartsPerTick:0};
  const operatorStarts = {};
  const actors = Object.fromEntries(ids.map(k=>[k,{requests:0,plays:0,repeats:0,repeatCues:{},heard:{},last:null}]));
  let speaker, withinPlay=false, starts=[], frameStarts=0;
  function sound(key, name) {
    cover[key].audibleStarts++;
    increment(cover[key].sounds,name);
  }
  const basePlay=bus.play.bind(bus), baseRelease=bus.release.bind(bus), baseSpeak=bus.speak.bind(bus);
  bus.play = (name,pan,volume,rate,opts={}) => {
    pool.playCalls++;
    withinPlay = true;
    let voice;
    try { voice=basePlay(name,pan,volume,rate,opts); } finally { withinPlay=false; }
    if (!voice) {
      if (opts.important) pool.importantPlayDrops++;
      return;
    }
    pool.started++;
    if (opts.category==="announcer") increment(operatorStarts,name);
    frameStarts++;
    pool.peakVoices=Math.max(pool.peakVoices,bus.voices.size);
    starts.push(name);
    const dedicated=tacticalKey(name.replace(/^vo_/, ""));
    if (cover[dedicated]) sound(dedicated,name);
    if (opts.speech && speaker) {
      const cue=name.slice(3);
      speaker.plays++;
      if (speaker.last === cue) {
        speaker.repeats++;
        increment(speaker.repeatCues,cue);
      }
      speaker.last=cue;
      increment(speaker.heard,cue);
    }
    return voice;
  };
  bus.release = voice => {
    if (withinPlay && bus.voices.has(voice)) pool.evictions++;
    return baseRelease(voice);
  };
  bus.speak = (actor,cue,opts) => {
    if (!cue) return baseSpeak(actor,cue,opts);
    speaker=actors[actor.def.character_id];
    speaker.requests++;
    const voice=baseSpeak(actor,cue,opts);
    speaker=null;
    return voice;
  };
  function opportunity(key) { cover[key].opportunities++; }
  function observe(key, e, fromWorld, sounds) {
    const row=cover[key];
    if (!row) return;
    opportunity(key);
    if (fromWorld) { row.worldEvents++; increment(row.eventTypes,e.type); }
    for (const name of sounds) {
      if (tacticalKey(name.replace(/^vo_/, ""))!==key) sound(key,name);
    }
  }
  function dispatch(e, fromWorld=true) {
    starts=[];
    bus.event(e);
    observe(tacticalKey(e.type),e,fromWorld,starts);
    let related=[];
    if (e.type==="land" && e.heavy) related=["heavy_land"];
    if (e.type==="respawn" && e.a.hp<e.a.def.hp_max) related=["cost_over"];
    if (e.type==="ko") {
      if (e.a.team===1) related=["kill_confirm"];
      else if (ids.length===4 && e.a.slot!==0) related=["ally_down"];
    }
    for (const k of related) {
      opportunity(k);
      if (fromWorld) increment(cover[k].contextWorldEvents,e.type);
      for (const name of starts) increment(cover[k].genericFallbacks,name);
    }
  }
  function ui(name) {
    starts=[];
    bus.interfaceCue(name);
    observe(tacticalKey(name),{type:name},false,starts);
  }
  function finishFrame() {
    pool.maxStartsPerTick=Math.max(pool.maxStartsPerTick,frameStarts);
    frameStarts=0;
  }
  return {cover,pool,actors,operatorStarts,dispatch,ui,opportunity,sound,finishFrame};
}

function rng(seed) {
  let state=seed;
  return () => { state=(Math.imul(1664525,state)+1013904223)>>>0; return state/4294967296; };
}
const tap = (key,axis={})=>({...axis,press:[key]});
const idle=()=>[];
function placePair(w,range) {
  w.f[0].pos.set(-range/2,0,0);
  w.f[1].pos.set(range/2,0,0);
}
function mobility(w,t) {
  if (t===0) return [tap("boost",{x:-1})];
  if (t===9) return [tap("jump",{x:-1})];
  if (t<90) return [{x:-1,held:{jump:true}}];
  if (t>=260 && t<420) return [{x:1,held:{boost:true}}];
  if (t===440 || t===444) return [{directionTaps:[{id:"left",x:0,z:-1}]}];
  if (t===500) return [{releaseShot:true}];
  if (t===510) return [tap("boost",{x:1})];
  return [];
}
function duelInputs(w,t) {
  if (t<76) return [{held:{main_shot:true}}];
  if (t===76) return [{}, {releaseShot:true}];
  if (t>140 && t<260) return [{releaseShot:t%24===0},{releaseShot:t%35===0}];
  return null;
}
function chaosInputs(w,t) {
  if (t===0) return [tap("special_shot"),tap("special_shot"),tap("special_shot"),tap("special_shot")];
  if (t<85) return [];
  if (t===85) return [tap("sub_shot"),tap("sub_shot"),{releaseShot:true},tap("lock")];
  if (t<360) return w.f.map((a,i)=>({releaseShot:t%15===0,press:t%71===i?["lock"]:[]}));
  if (t<600) return w.f.map(a => {
    const dir=a.opponent.pos.clone().sub(a.pos).setY(0).normalize();
    return {...(t%14===0 ? tap("melee") : {}),x:dir.x,z:dir.z,held:{melee:t%13<10}};
  });
  return null;
}
// Separate state-seeded segments make uncommon situations repeatable. Only
// runtime-generated events enter combat dispatch; setup is never scored as one.
const scenarios = [
  {name:"full_duel", ids:ids1, stage:"tidal_lock", inputs:duelInputs},
  {name:"chaos_2v2", ids:ids2, stage:"polar_dock", inputs:chaosInputs},
];
const probes = [
  {name:"boost_and_cancel", ticks:690, inputs:mobility},
  {name:"empty_magazine", ticks:30, setup:w=>{w.f[0].ammo.main_shot.n=0;},
    inputs:(_w,t)=>t === 0 || t === 18 ? [tap("main_shot")] : []},
  {name:"guard", ticks:90, setup:w=>placePair(w,8),
    inputs:(_w,t)=>[t===0?tap("sub_shot"):{}, {releaseShot:t===2}]},
  {name:"directional_chain", ticks:240, setup:w=>placePair(w,5),
    inputs:(_w,t)=>[t===0?tap("melee",{x:1}):{held:{melee:true}}]},
  {name:"finisher_cost_over", ticks:960, setup:w=>{
    placePair(w,12);
    const [a,b]=w.f;
    a.aw=a.def.awaken_max-1;
    b.cost=4000; b.hp=200;
  },inputs:(w,t)=>[t===0?{releaseShot:true}:t>60&&t%12===0 ? tap("awaken"):{}]},
  {name:"clock_expiry", ticks:1802, setup:w=>{w.frame=w.timeLimitFrames-30*60-2;}, inputs:idle},
  {name:"draw_expiry", ticks:1, setup:w=>{w.frame=w.timeLimitFrames-1; w.f[0].hp=w.f[1].hp=1000;}, inputs:idle},
].map(s=>({...s,ids:ids1,stage:"tidal_lock"}));

function snapshot(w) {
  return w.f.map(a=>({opponent:a.opponent, charge:a.charge, hot:a.hot, boost:a.boost, cost:a.cost,
    red:canAimAt(a,a.opponent,a.kit.main_shot), awake:a.awake, aw:a.aw, move:a.move, mobility:a.mobility,
    ammo:Object.fromEntries(Object.entries(a.ammo).map(([k,r])=>[k,r.n]))}));
}
function transitions(w, before, obs) {
  for (const a of w.f) {
    const b=before[a.slot];
    const hit=obs.opportunity;
    if (a.opponent!==b.opponent) hit("lock_switch");
    if (canAimAt(a,a.opponent,a.kit.main_shot) && !b.red) hit("red_lock");
    if (b.charge<12 && a.charge>=12 && a.slot===0) hit("cs_hum");
    if (b.charge<CHARGE_TICKS && a.charge===CHARGE_TICKS) hit("cs_ready");
    if (!b.hot && a.hot) hit("overheat");
    if (a.mobility==="bd" && b.mobility!=="bd") hit("bd_sustain");
    if (b.move && w.events.some(e=>e.a===a && ["dash","step"].includes(e.type))) hit("cancel_snap");
    if (b.hot && !a.hot && a.boost===a.def.boost_max) hit("boost_recover");
    for (const [key,r] of Object.entries(a.ammo)) {
      if (b.ammo[key]===0 && r.n===1 && !a.dead && !w.events.some(e=>e.type==="awaken"&&e.a===a)) hit("ammo_reload");
    }
    if (a.aw===a.def.awaken_max && b.aw<a.aw) hit("awaken_ready");
    if (b.awake && !a.awake) hit("awaken_end");
    if (b.cost>2000 && a.cost<=2000 && a.cost>0) hit("low_cost");
  }
  if (w.remainingFrames===30*60) obs.opportunity("hurry_up");
  if (w.remainingFrames<=10*60 && w.remainingFrames>0 && w.remainingFrames%60===0) obs.opportunity("countdown");
  if (w.result!==null) {obs.opportunity("match_end"); obs.opportunity("result_fanfare");}
}
function timing(values) {
  const sorted=[...values].sort((a,b)=>a-b);
  const pct=p=>sorted[Math.ceil(p*sorted.length)-1]??null;
  return {ticks:values.length,p50_ms:pct(.5),p95_ms:pct(.95),max_ms:pct(1)};
}
function actorStats(actors) {
  for (const a of Object.values(actors)) {
    a.transitions=Math.max(0,a.plays-1);
    a.repeatRate=a.transitions?a.repeats/a.transitions:null;
    a.distinctCues=Object.keys(a.heard).length;
    delete a.last;
  }
  return actors;
}
async function run(spec, measured=false, muteOperator=false) {
  const {name,ids,stage}=spec;
  const layout=arenas[stage], w=new Match(data,ids,layout,new ArenaTerrain().setStage(layout,stage));
  const ticks=spec.ticks ?? w.timeLimitFrames;
  spec.setup?.(w);
  const bus=await audioBus(ids,stage);
  if (muteOperator) bus.settings.announcer=0;
  const obs=measured?null:observer(bus,ids);
  bus.operatorCue("ready_go");
  const cameras=[new PerspectiveCamera()];
  const random=rng(0x5eed);
  const cpus=ids.map(()=>new Cpu(3,random));
  const at=[],busy=[], events={}, actions={}, evidence={};
  let eventCount=0;
  let slowestTick;
  bus.listeners=cameras;
  const sortie={type:"sortie",a:w.f[0],pos:w.f[0].pos,frame:w.frame};
  if (obs) {obs.ui("ui_select"); obs.ui("sortie"); obs.dispatch(sortie,false); obs.finishFrame();}
  else {bus.interfaceCue("ui_select"); bus.interfaceCue("sortie"); bus.event(sortie);}
  let t=0;
  for (; t<ticks && w.result===null; t++) {
    bus.ctx.advance((t+1)/60);
    const input=spec.inputs(w,t) ?? w.f.map((a,i)=>cpus[i].sample(w,a));
    const before=obs?snapshot(w):null;
    w.tick(input);
    cameras[0].position.copy(w.f[0].pos);
    cameras[0].position.y+=3;
    cameras[0].position.z+=6;
    cameras[0].updateMatrixWorld();
    eventCount+=w.events.length;
    if (obs) transitions(w,before,obs);
    const start = measured ? performance.now() : 0;
    bus.observeLocks(w.f, w.frame);
    const transport = bus.animateEffects(cameras,w.f);
    if (measured) {
      for (const e of w.events) bus.event(e);
      const ms=performance.now()-start;
      at.push(ms);
      if (w.events.length) busy.push(ms);
      if (!slowestTick || ms > slowestTick.ms)
        slowestTick = {frame:w.frame, ms, events:w.events.map(e=>e.type), musicTransition:!!transport};
    } else {
      for (const e of w.events) {
        increment(events,e.type);
        if (e.type==="moveRelease") increment(actions,e.a.def.character_id+"/"+(e.move.meleeBranch??e.move.move_id));
        if (e.type==="hit" && e.comboHits>=2) increment(evidence,"multiHit");
        if (e.type==="hit" && e.move.ultimateName && !e.a.hp) increment(evidence,"ultimateKO");
        if (e.type==="wave" && (e.move.shockwave_at==="impact" || e.move.blast_ticks)) increment(evidence,"explosions");
        if (e.type==="moveRelease" && e.move.chainStep>1) increment(evidence,"directionalFollowups");
        obs.dispatch(e);
      }
      const beams=w.weapons.filter(s=>s.type==="beam");
      if (beams.length>=2) increment(evidence,"overlappingBeamTicks");
      if (new Set(beams.map(s=>s.a.slot)).size>=2) increment(evidence,"differentFightersBeamingTogetherTicks");
      if (w.weapons.some(s=>s.type==="funnel")) increment(evidence,"funnelTicks");
      obs.finishFrame();
    }
    if (transport) await transport;
  }
  if (w.result!==null) {
    bus.endBattle({keepTail:true});
    const outcome = w.result === -1 ? "draw" : w.result === 0 ? "victory" : "defeat";
    bus.operatorCue(outcome);
    const previous = bus.playing?.source;
    await bus.setResultMusic(outcome);
    const active = bus.playing;
    if (outcome !== "draw" && active?.track === outcome && active.source !== previous && bus.ctx.sources.has(active.source))
      obs?.sound("result_fanfare", "bgm/"+outcome);
  }
  const fingerprint={ticks:t,frame:w.frame,result:w.result,eventCount,scorecard:w.scorecard()};
  if (measured) return {fingerprint,at,busy,slowestTick};
  return {name,ids,stage,...fingerprint,events,actions,evidence,coverage:obs.cover,attempts:bus.attempts,operatorStarts:obs.operatorStarts,pool:obs.pool,voices:actorStats(obs.actors)};
}

const {values:{out}}=parseArgs({options:{out:{type:"string",default:"media/audio-rsi-w2.json"}}});
const matches=[], segments=[], allTimes=[], busyTimes=[];
for (const spec of [...scenarios,...probes]) {
  const result=await run(spec);
  if (scenarios.includes(spec)) {
    const {fingerprint,at,busy,slowestTick}=await run(spec,true);
    for (const [key,value] of Object.entries(fingerprint)) assert.deepEqual(result[key],value,spec.name+" deterministic replay");
    result.audioCpu={allTicks:timing(at),eventfulTicks:timing(busy),slowestTick};
    allTimes.push(...at); busyTimes.push(...busy);
    matches.push(result);
  } else segments.push(result);
}
const coverage=coverageTable();
for (const s of [...matches,...segments]) for (const key of cues) {
  const dst=coverage[key], src=s.coverage[key];
  for (const field of ["opportunities","worldEvents","audibleStarts"]) dst[field]+=src[field];
  for (const field of ["eventTypes","sounds","contextWorldEvents","genericFallbacks"])
    for (const [k,v] of Object.entries(src[field])) dst[field][k]=(dst[field][k]??0)+v;
}
for (const row of Object.values(coverage)) {
  row.emitted=row.worldEvents>0; row.audible=row.audibleStarts>0;
}
const rows=Object.values(coverage), actors=matches.flatMap(s=>Object.values(s.voices));
const sum=(items,f)=>items.reduce((acc,x)=>acc+x[f],0);
const totalTransitions=sum(actors,"transitions");
const summary={totalCues:cues.length,opportunities:rows.filter(r=>r.opportunities).length,
  emitted:rows.filter(r=>r.emitted).length,audible:rows.filter(r=>r.audible).length,both:rows.filter(r=>r.emitted&&r.audible).length,
  speakPlays:sum(actors,"plays"),distinctVoiceCues:new Set(actors.flatMap(a=>Object.keys(a.heard))).size,
  repeats:sum(actors,"repeats"),transitions:totalTransitions,consecutiveRepeatRate:sum(actors,"repeats")/totalTransitions,
  playCalls:sum(matches.map(s=>s.pool),"playCalls"),poolEvictions:sum(matches.map(s=>s.pool),"evictions"),
  importantPlayDrops:sum(matches.map(s=>s.pool),"importantPlayDrops"),audioCpu:timing(allTimes),eventfulAudioCpu:timing(busyTimes)};
const worldTypes = ("lockSwitch chargeReady overheat boostRecover ammoEmpty ammoReload cancelSnap awakenReady awakenEnd lowCost hurryUp countdownTick matchEnd costOver killConfirm allyDown landHeavy").split(" ");
const allRuns = [...matches,...segments];
const worldEventCounts = Object.fromEntries(worldTypes.map(k => [k, allRuns.reduce((n,s)=>n+(s.events[k] || 0),0)]));
summary.worldEventCoverage = {observed:Object.values(worldEventCounts).filter(Boolean).length, total:worldTypes.length, counts:worldEventCounts};
const chaos = matches.find(s => s.name === "chaos_2v2");
// Mareel's ultimate is recorded in the skill-call atlas.
const ultimateStarts = Object.values(chaos.voices).reduce((n,v)=>n+(v.heard.ultimate || 0)+(v.heard.mareelTide || 0),0);
summary.ultimate2v2 = {requested:chaos.events.ultimate, started:ultimateStarts, drops:chaos.events.ultimate-ultimateStarts};
const baseline = json(resolve(root,"media/audio-rsi-baseline.json"));
const historicalMatches = [];
for (const [i,match] of matches.entries()) {
  // Combat tuning can change old replays. Isolate the Navi on the same simulation and seed.
  const control = await run(scenarios[i],false,true);
  assert.deepEqual(control.operatorStarts,{},match.name+" muted operator");
  for (const key of ["ticks","result","events","scorecard","actions"])
    assert.deepEqual(match[key],control[key],match.name+" operator-muted control "+key);
  const prior = baseline.matches.find(s => s.name === match.name);
  if (["ticks","result","scorecard","actions"].every(k=>isDeepStrictEqual(match[k],prior[k]))
      && Object.entries(prior.events).every(([k,n])=>match.events[k]===n))
    historicalMatches.push(match.name);
}
summary.baselineMatchesVerified = historicalMatches.length;
summary.operatorMutedControlMatchesVerified = matches.length;
assert.equal(summary.ultimate2v2.drops,0,"2v2 Ultimate scheduling");
assert.equal(summary.worldEventCoverage.observed,worldTypes.length,"Wave 2 event probes");
const tacticalAttempts = {};
for (const s of allRuns) for (const [key,count] of Object.entries(s.attempts.tactical))
  tacticalAttempts[key] = (tacticalAttempts[key] || 0) + count;
summary.tacticalAttempts = tacticalAttempts;

// Screen transitions and rare simultaneous KOs are absent in some seeded matches.
async function operatorCoverage() {
  const stage="tidal_lock", bus=await audioBus(ids2,stage);
  const a=new Match(data,ids2,arenas[stage]).f[0];
  const expected=Object.keys(json(resolve(root,"scripts/audio/operator-lines.json")).lines);
  const started=[];
  const check=(name,dispatch)=>{
    bus.ctx.advance(bus.ctx.currentTime+5);
    dispatch();
    assert.equal(bus.announcing?.source.offset,bus.operatorBank.index[name][0],name);
    started.push(name);
  };
  for (const cue of ["select_fighter","select_stage","ready_go","victory","defeat","draw"]) check(cue,()=>bus.operatorCue(cue));
  const events={awakenReady:"awaken_ready",awaken:"ex_burst",costOver:"cost_over",lowCost:"low_cost",
    hurryUp:"hurry_up",allyDown:"ally_down",doubleKO:"double_ko",matchEnd:"game_set"};
  for (const [type,name] of Object.entries(events)) check(name,()=>bus.event({type,a,team:0,frame:100}));
  for (let n=10;n>=1;n--) check("count_"+n,()=>bus.event({type:"countdownTick",remainingSeconds:n,a}));
  assert.deepEqual(started.toSorted(),expected.toSorted());
  const liveStarts={};
  for (const run of allRuns) for (const [name,n] of Object.entries(run.operatorStarts)) liveStarts[name]=(liveStarts[name]||0)+n;
  return {available:expected.length,controlledStarts:started.length,controlledCues:started,
    scenarioDistinct:Object.keys(liveStarts).length,scenarioStarts:liveStarts};
}
summary.operatorCoverage=await operatorCoverage();
assert.equal(summary.operatorCoverage.controlledStarts,24,"Japanese Navi cue coverage");
assert.equal(summary.audible,cues.length,"audible tactical categories");

async function optionalCapability() {
  const bus = new AudioBus({master:1, music:1, sfx:1, dialogue:1});
  const stage = "tidal_lock", w = new Match(data,ids2,arenas[stage]), a = w.f[0];
  // Isolate sprite routing with short fixture ranges. All BGM comes from disk.
  const indices = {tactical:["red_lock","charge_loop","boost_loop","awaken_aura_loop"], operator:["ready_go"]};
  const diskAtlas = bus.loadAtlas.bind(bus);
  bus.loadAtlas = async (key,ext) => indices[key] ? {
    index:Object.fromEntries(indices[key].map((name,i)=>[name,[i,.5]])),
    buffer:{duration:6,name:key},
  } : diskAtlas(key,ext);
  bus.decode = async name => loadBuffer(name);
  bus.activate();
  await Promise.all([bus.loadingBank,bus.optionalReady]);
  const irMs = {};
  for (const id of Object.keys(arenas)) {
    const start = performance.now();
    bus.dsp.setStage(id);
    irMs[id] = performance.now()-start;
  }
  bus.setBattleContext(stage,[0]);
  await bus.setBattleMusic(stage);
  const battleSource = bus.playing.source;
  const hud = bus.tacticalCue("red_lock"); bus.operatorCue("ready_go");
  assert.ok(hud.panner.outputs.has(bus.dsp.sfxTactical));
  assert.ok(bus.announcing.panner.outputs.has(bus.dsp.announcerInput));
  a.charge=24; a.mobility="bd"; a.awake=60;
  await bus.animateEffects([], w.f);
  const loops = [...bus.sustains.values()].map(v=>indices.tactical[v.source.loopStart]);
  assert.equal(loops.length,3); assert.equal(bus.playing.source,battleSource);
  bus.ctx.advance(3); a.awake=0; a.charge=0; a.mobility="free";
  await bus.animateEffects([], w.f);
  assert.equal(bus.playing.source,battleSource);
  assert.equal(bus.playing.track,battleSong(stage).track);
  bus.fighterBanks.set(a.def.character_id, {
    index:{vo_main_shot:[0,.4], vo_main_shot_2:[.6,.4]}, buffer:{duration:1.2},
  });
  const offsets=[];
  for (let i=0;i<8;i++) {
    bus.ctx.advance(5+i*5);
    offsets.push(bus.speak(a,"main_shot").source.offset);
  }
  const repeats = offsets.slice(1).filter((v,i)=>v===offsets[i]).length;
  assert.equal(repeats,0);
  return {tacticalStart:true, operatorStart:true, loops, continuousBattleMusic:true,
    variantTransitions:offsets.length-1, variantRepeats:repeats, coldIrSetupMs:irMs};
}
const mockOptional = await optionalCapability();
const result={summary,coverage,matches,controlledSegments:segments,optionalBanks,optionalMusic,mockOptional,
  method:{clock:"60 Hz. Timings use a second seeded replay with unwrapped AudioBus methods, after an untimed instrumentation pass. Includes mock graph allocation, excludes game, tracking, decoding, native mixer and real-time audio driver.",
    operatorControl:"Replay each full match with the operator muted on the current combat build. Compare tick count, outcome, scorecard, actions and every event count. Report matches with the archived Wave 1 baseline separately.",
    coverage:"Strict tactical identification. World equivalents: awaken = awaken_start and ultimate = ult_cutin. ui_select is sourced by UI. result_fanfare counts a newly scheduled victory/defeat music source or the result_fanfare sprite. Generic land/respawn/KO sounds are fallback evidence only. Opportunities include state crossings and dedicated events. P1 is the listener.",
    thresholds:"Heavy land >=30 recovery frames or overheat; low cost <=2000; hurry-up at 30 s; countdown each last 10 s.",
    workloads:"Only the two matches enter CPU, repetition and pool totals. Short separately reported state-seeded probes also contribute tactical coverage. Important play drops are failed important play() requests; 2v2 Ultimate drops compare simulation releases with actual recorded voice starts, including queued starts.",
    audio:"Real sprite indices and WAV chunk lengths, MP3 sprite extent from final JSON cue. Audible means a scheduled source on a nonmuted bus. Native audio output is not rendered."}};
mkdirSync(dirname(resolve(out)),{recursive:true});
writeFileSync(out,JSON.stringify(result,null,2)+"\n");
console.log(JSON.stringify(summary,null,2));
