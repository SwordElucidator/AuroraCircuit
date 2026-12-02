import {boostDashCost, landingRecovery} from "../web/locomotion.js";
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { AudioBus } from "../web/audio.js";
import { arenas } from "../web/arena-layouts.js";

import { Match, prepare } from "../web/combat.js";
import { fighterLine, linePriority, shotTake } from "../web/fighter-audio.js";
import { battleSelectableTracks, battleSong, musicCatalog, songInfo } from "../web/battle-music.js";

const asset = name => readFileSync(new URL("../assets/audio/" + name, import.meta.url));

test("the 12 library tracks have playable loops, covers and matching categories", () => {
  const system = ["menu", "select", "victory", "defeat"];
  const stages = Object.keys(arenas).map(stage => battleSong(stage).track);
  const ids = [...system, ...stages], catalog = musicCatalog();
  assert.equal(catalog.length, 12);
  assert.deepEqual(catalog.map(s => s.track).sort(), [...ids].sort());
  assert.deepEqual(battleSelectableTracks().map(s => s.track).sort(), [...stages].sort());
  const files = readdirSync(new URL("../assets/audio/", import.meta.url)).filter(f => f.endsWith(".mp3"));
  assert.deepEqual(files.sort(), [...ids, "awaken_burst", "tactical", "operator", "skill-calls"].map(id => id+".mp3").sort());
  assert.equal(new Set(ids.map(id => createHash("sha256").update(asset(id+".mp3")).digest("hex"))).size, 12);
  for (const {track, title, cover, loop, category} of catalog) {
    const path = fileURLToPath(new URL("../assets/audio/"+track+".mp3", import.meta.url));
    const duration = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration",
      "-of", "default=nw=1:nk=1", path], {encoding:"utf8"}));
    assert.ok(loop >= 0 && loop < duration, track);
    if (category === "system") assert.ok(loop > 0, track);
    assert.ok(title && existsSync(new URL("../"+cover, import.meta.url)), track);
    assert.equal(category, stages.includes(track) ? "battle" : "system");
  }
  assert.ok(songInfo("victory").loop >= 2*4*60/152);
});

test("the combat cue atlas covers pressure and charges", () => {
  const bank = asset("combat.wav"), cues = JSON.parse(asset("combat.json"));
  assert.equal(bank.toString("ascii", 0, 4), "RIFF");
  const sampleRate = bank.readUInt32LE(24), sampleBytes = bank.readUInt16LE(32);
  const dataChunk = bank.indexOf("data", 36);
  const samples = bank.readUInt32LE(dataChunk + 4) / sampleBytes;
  for (const name of ["pressure", "thrust", "shot_hit", "heavy", "beam", "rocket", "blast", "boost"])
    assert.ok(cues[name], name);
  let previous = 0;
  for (const [offset, length] of Object.values(cues)) {
    assert.ok(length > 0 && offset >= previous);
    assert.ok(Math.round((offset + length) * sampleRate) <= samples);
    previous = offset + length;
  }
});

test("decoded tactical sprites have distinct bounds, tight attacks and seamless stereo sustain ranges", () => {
  const names = `lock_switch red_lock charge_ready overheat boost_recover cancel_snap land_heavy ammo_empty
    ammo_reload awaken_ready awaken_start awaken_end cost_over low_cost hurry_up countdown_tick match_end
    kill_confirm ally_down ui_confirm ui_back ui_ready ui_focus ui_select sortie hit_confirm_light
    hit_confirm_heavy hit_confirm_down hit_confirm_guard hit_confirm_counter ko_sub_drop ult_cutin
    stage_climax_sting result_fanfare boost_loop charge_loop awaken_aura_loop heavy_land select_cue
    cs_ready countdown bd_sustain cs_hum`.split(/\s+/);
  const index = JSON.parse(asset("tactical.json"));
  for (const name of names) assert.ok(Object.hasOwn(index, name), name);
  const path = fileURLToPath(new URL("../assets/audio/tactical.mp3", import.meta.url));
  const stream = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "a:0",
    "-show_entries", "stream=codec_name,sample_rate,channels,bit_rate", "-of", "json", path])).streams[0];
  assert.deepEqual([stream.codec_name, +stream.sample_rate, stream.channels, +stream.bit_rate],
    ["mp3", 44100, 2, 128000]);
  const frames = execFileSync("ffmpeg", ["-v", "error", "-xerror", "-i", path, "-f", "f32le", "-"],
    {maxBuffer:32*1024*1024});
  const rate = +stream.sample_rate, stride = 8;
  const loopRanges = {boost_loop:[1.2,1.6], charge_loop:[1,1.4], awaken_aura_loop:[1.4,1.8]};
  let previousEnd = 0;
  const onsets = [];
  for (const [name, [offset, duration]] of Object.entries(index)) {
    const start = Math.round(offset*rate), end = start + Math.round(duration*rate);
    assert.ok(start >= previousEnd && (previousEnd === 0 || start-previousEnd >= .04*rate), name);
    assert.ok(end > start && end*stride <= frames.length, name);
    let peak = 0, first;
    let headEnergy = 0, tailEnergy = 0;
    const window = Math.round(.060*rate);
    for (let i = start; i < end; i++) {
      const l = frames.readFloatLE(i*stride), r = frames.readFloatLE(i*stride + 4);
      const amplitude = Math.max(Math.abs(l), Math.abs(r));
      peak = Math.max(peak, amplitude);
      if (amplitude >= .015 && first === undefined) first = i;
      if (i < start + window) headEnergy += l*l + r*r;
      if (i >= end - window) tailEnergy += l*l + r*r;
    }
    assert.ok(peak >= .015 && peak < .999, name);
    onsets.push((first-start)*1000/rate);
    if (loopRanges[name]) {
      const [min,max] = loopRanges[name];
      assert.ok(duration >= min && duration <= max, name);
      assert.ok(Math.abs(10*Math.log10(headEnergy/tailEnergy)) <= 1.5, name);
    }
    previousEnd = end;
  }
  onsets.sort((a,b) => a-b);
  assert.ok(onsets[Math.floor(onsets.length/2)] <= 4, "decoded median onset");
});

test("Yura's seven foley slices retain mono PCM format and a 3–5 ms attack lead-in", () => {
  const wav = asset("yura.wav"), index = JSON.parse(asset("yura.json"));
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.deepEqual([wav.readUInt16LE(20), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt16LE(34)],
    [1, 1, 32000, 16]);
  const data = wav.subarray(wav.indexOf("data", 36) + 8);
  for (const name of ["shield_open","shield_hit","claw_throw","twin_throw","vault","pass","scissors"]) {
    const [offset,length] = index[name];
    const start = Math.round(offset*32000), count = Math.round(length*32000);
    assert.ok(count > 0 && (start + count)*2 <= data.length, name);
    let first, peak = 0;
    for (let i = 0; i < count; i++) {
      const amp = Math.abs(data.readInt16LE((start+i)*2)) / 32768;
      if (amp >= .015 && first === undefined) first = i;
      peak = Math.max(peak, amp);
    }
    assert.ok(first >= 96 && first <= 160 && peak < .999, name);
  }
});

test("decoding a previous map or pausing during load cannot resurrect an old track", async () => {
  const bus = new AudioBus({music:.4, sfx:.75, master:.8});
  const pending = new Map(), played = [];
  bus.decode = name => new Promise(resolve => pending.set(name, resolve));
  const level = { cancelScheduledValues(){}, setTargetAtTime(){}, setValueAtTime(){}, linearRampToValueAtTime(){} };
  const node = () => ({gain:level, connect(){return this}, disconnect(){}});
  bus.ctx = {
    currentTime:0, createGain:node,
    createBufferSource:() => ({
      ...node(), start(_now, offset){played.push([this.buffer.name,offset])}, stop(){},
    }),
  };
  bus.duck = node();
  bus.music = node();
  const wait = () => new Promise(resolve => setImmediate(resolve));
  bus.setMusic("solar_kiln");
  const polar = battleSong("polar_dock").track;
  bus.setMusic(polar, {paused:true, restart:true});
  pending.get("solar_kiln.mp3")({name:"solar",duration:48});
  pending.get(polar + ".mp3")({name:"polar",duration:52});
  await wait();
  assert.deepEqual(played, []);
  bus.setMusic(polar);
  await wait();
  bus.ctx.currentTime = 8;
  bus.setHidden(true);
  bus.ctx.currentTime = 100;
  bus.setHidden(false);
  await wait();
  assert.deepEqual(played, [["polar",0],["polar",8]]);
  bus.ctx.currentTime += 52;
  bus.setHidden(true);
  bus.setHidden(false);
  await wait();
  assert.equal(played.at(-1)[0], "polar");
  assert.ok(Math.abs(played.at(-1)[1] - (songInfo(polar).loop + 8)) < .001);
  bus.setMusic(polar, {paused:true,restart:true});
  bus.setMusic(polar);
  await wait();
  assert.deepEqual(played.at(-1), ["polar",0]);
});

const rosterData = prepare(JSON.parse(readFileSync(new URL("../assets/game-data.json",import.meta.url))));

test("all playable forms have recorded callouts for their kit and every directional stage", () => {
  for (const [id,def] of Object.entries(rosterData.roster)) {
    const bank = JSON.parse(asset(id==="yura" ? "yura.json" : "cast/"+id+".json"));
    for (const kit of [def.moves,def.mecha].filter(k=>k.melee)) {
      function covered(m) {
        const cue = fighterLine({a:{def},type:"moveRelease",move:m});
        assert.ok(bank["vo_"+cue],id+" "+m.move_id+" "+cue);
      }
      for(const m of Object.values(kit)) covered(m);
      for(const dir of ["front","left","right","back"])
        for(let m=kit.melee.branches[dir]; m; m=m.nextMelee) covered(m);
    }
    assert.ok(bank.vo_sortie && bank.vo_hurt && bank.vo_down && bank.vo_ko && bank.vo_respawn && bank.vo_awaken && bank.vo_ultimate);
    assert.ok(JSON.parse(asset("cast/"+id+".json")).fx_hit);
  }
});

test("a three-projectile cast speaks once, and form-specific shots retain the launcher's material", () => {
  const w = new Match(rosterData,["melody","mecha_s"],arenas.tidal_lock);
  const events=[];
  w.f[0].startMove(w.f[0].kit.charge_shot,w.f[0].axis,w.f[1]);
  for(let i=0;i<70;i++) { w.tick([{},{}]); events.push(...w.events); }
  assert.equal(events.filter(e=>fighterLine(e)==="charge_shot").length,1);
  assert.ok(events.filter(e=>e.type==="fire").length>=3);
  const lily=w.f[1];
  const human=lily.kit.main_shot; lily.transform(true);
  assert.equal(human.audioForm,"mecha_s");
  assert.equal(lily.kit.main_shot.audioForm,"mecha_s_mecha");
  assert.equal(fighterLine({type:"moveRelease",a:lily,move:lily.kit.main_shot}),"mecha_main");
  assert.equal(shotTake(rosterData.roster.rin.moves.sub_shot,{}),"fx_thunder");
  assert.ok(linePriority("ko")>linePriority("hurt"));
});

test("each playable arena has its assigned vocal theme and battle entry", () => {
  const expected = {
    tidal_lock: ["tidal_lock_vocal", "白い帆の向こうへ"],
    solar_kiln: ["solar_kiln", "ふたりの空へ"],
    cloud_harvest: ["cloud_harvest_vocal", "蒼天のレゾナンス"],
    verdant_vault: ["verdant_vault_vocal", "走れ、春の向こうへ"],
    dune_array: ["dune_array_vocal", "赤砂の彼方へ"],
    polar_dock: ["polar_dock_vocal", "極夜の朝"],
    prism_relay: ["prism_relay_vocal", "星稜の合図"],
    lunar_velodrome: ["lunar_velodrome", "月の向こうへ"],
  };
  for (const stage of Object.keys(arenas)) {
    const {track, entry} = battleSong(stage);
    const song = songInfo(track);
    assert.equal(song.stage, stage);
    assert.deepEqual([track, song.title], expected[stage]);
    assert.equal(entry, 0);
    assert.equal(song.loop, 0);
    assert.deepEqual(battleSong(stage, "auto"), {track, entry});
    for (const preferred of battleSelectableTracks()) {
      assert.deepEqual(battleSong(stage, preferred.track), {
        track:preferred.track, entry:0,
      });
    }
    for (const key of ["select", "menu", "victory", "defeat", "stale-preference"])
      assert.deepEqual(battleSong(stage, key), {track, entry});
  }
});

test("dialogue yields to KO, filters repeated fire and leaves separate actors' banks intact", () => {
  const bus = new AudioBus({master:1,music:.4,sfx:0,dialogue:.9});
  const heard=[];
  bus.ctx={currentTime:1}; bus.voiceDuck={gain:{cancelScheduledValues(){},setTargetAtTime(){}}};
  bus.play=(name,pan,volume,rate,{bank})=>{
    const voice={name,bank};heard.push(voice);bus.voices.add(voice);return voice;
  };
  bus.release=voice=>bus.voices.delete(voice);
  const actors=["rin","dual_k"].map(id=>({def:rosterData.roster[id],pos:{x:0,y:0,z:0}}));
  for (const a of actors) bus.fighterBanks.set(a.def.character_id,{index:JSON.parse(asset("cast/"+a.def.character_id+".json"))});
  bus.speak(actors[0],"main_shot");
  bus.ctx.currentTime+=.25;bus.speak(actors[0],"main_shot");bus.speak(actors[1],"ultimate");
  bus.speak(actors[0],"hurt");bus.speak(actors[0],"ko");bus.speak(actors[1],"block");
  assert.deepEqual(heard.map(v=>v.name),["vo_main_shot","vo_ultimate","vo_ko"]);
  assert.notEqual(heard[0].bank,heard[1].bank);
  assert.equal(bus.voices.size,1);
});

import { ClockContext } from "./support/audio-context.mjs";
import { createDspGraph, distanceCutoffHz } from "../web/audio-dsp.js";
import { fighterLineCandidates } from "../web/fighter-audio.js";

const duel = (four = false) => new Match(rosterData,
  four ? ["rin","dual_k","yura","caster_a"] : ["rin","dual_k"], arenas.tidal_lock);
const atlas = (...names) => ({
  buffer:{duration:names.length+2},
  index:Object.fromEntries(names.map((name,i) => [name,[i,.8]])),
});
function testBus(ctx = new ClockContext(true)) {
  const bus = new AudioBus({master:1, music:.6, sfx:1, dialogue:1, announcer:.85});
  bus.ctx = ctx;
  bus.master = ctx.createGain();
  const g = bus.dsp = createDspGraph(ctx, bus.master, bus.settings);
  Object.assign(bus, {music:g.musicGain, sfx:g.sfxDirect, duck:g.musicDuck,
    dialogue:g.dialogueInput, voiceDuck:g.musicVoiceDuck});
  bus.decode = async name => ({name,duration:60});
  return bus;
}
const targets = param => param.events.filter(e => e[0] === "target").map(e => e[1]);

test("battle effects play 7.5 dB lower across their envelopes, independently of speech and UI", async () => {
  const bus = testBus();
  bus.bank = atlas("cue");
  const gainPoints = options => bus.play("cue",0,.6,1,options).gain.gain.events
    .filter(([event]) => event === "set").map(([,level]) => level);
  const battleLevel = .6 * 10 ** (-7.5/20);
  assert.deepEqual(gainPoints({}),[.6,.6]);
  bus.setBattleContext("tidal_lock",[0]);
  await bus.setBattleMusic("tidal_lock");
  for (const category of ["weapon","impact","tactical"])
    assert.deepEqual(gainPoints({category}),[battleLevel,battleLevel]);
  assert.deepEqual(gainPoints({category:"sustain",loop:true}),[battleLevel]);
  for (const options of [{speech:true},{category:"announcer"},{category:"ui"}])
    assert.deepEqual(gainPoints(options),[.6,.6]);
  bus.endBattle();
  assert.deepEqual(gainPoints({}),[.6,.6]);
});

test("battle dialogue plays without changing the BGM gain or midrange", async () => {
  const bus = testBus(), actor = duel().f[0];
  bus.fighterBanks.set(actor.def.character_id, atlas("vo_main_shot"));
  bus.setBattleContext("tidal_lock", [actor.slot]);
  await bus.setBattleMusic("tidal_lock");
  assert.ok(bus.playing);
  const {musicVoiceDuck, musicVoiceScoop} = bus.dsp;
  const params = [musicVoiceDuck.gain, musicVoiceScoop.gain];
  const before = params.map(param => [...param.events]);
  bus.event({type:"moveRelease", a:actor, move:actor.kit.main_shot, frame:1});
  assert.ok(bus.ctx.sources.has(bus.spoken.voice.source));
  bus.ctx.advance(bus.spoken.endsAt);
  assert.deepEqual(params.map(param => param.events), before);
});

test("rich DSP graph routes separate dry, wet and speech paths and caches eight deterministic stereo IRs", () => {
  const bus = testBus(), g = bus.dsp;
  for (const path of [
    [g.musicGain,g.musicLowpass,g.musicVoiceScoop,g.musicClimaxShelf,g.musicDuck,g.musicVoiceDuck,bus.master],
    [g.sfxDirect,g.sfxBusGain,bus.master], [g.sfxReverbSend,g.arenaConvolver,g.sfxReverbReturn,bus.master],
    [g.sfxTactical,bus.master], [g.dialoguePresence,g.dialogueComp,g.dialogueGain,bus.master],
    [g.announcerBand,g.announcerPresence,g.announcerGain,bus.master], [g.ambienceGain,bus.master],
  ]) for (let i=1;i<path.length;i++) assert.ok(path[i-1].outputs.has(path[i]));
  assert.deepEqual([g.musicVoiceScoop.frequency.value,g.musicVoiceScoop.Q.value,g.dialoguePresence.gain.value,
    g.dialogueComp.threshold.value,g.dialogueComp.knee.value,g.dialogueComp.ratio.value,
    g.dialogueComp.attack.value,g.dialogueComp.release.value,g.announcerGain.gain.value],
    [2400,.9,2,-18,8,3,.004,.11,.85]);
  const other = testBus().dsp, cache = new Map();
  for (const stage of Object.keys(arenas)) {
    g.setStage(stage); other.setStage(stage);
    const ir = g.arenaConvolver.buffer;
    cache.set(stage,ir);
    assert.equal(ir.numberOfChannels,2);
    assert.ok(ir.duration >= .28 && ir.duration <= .72);
    assert.deepEqual(ir.getChannelData(0),other.arenaConvolver.buffer.getChannelData(0));
    assert.notDeepEqual(ir.getChannelData(0),ir.getChannelData(1));
    g.setAmbience(true);
    const bed = [...bus.ctx.sources].find(s => s.end === Infinity);
    assert.equal(bed.buffer.numberOfChannels,2);
    assert.ok(targets(g.ambienceGain.gain).at(-1) >= .04 && targets(g.ambienceGain.gain).at(-1) <= .063);
    g.setAmbience(false); bus.ctx.advance(bus.ctx.currentTime+.1);
    assert.equal(bus.ctx.sources.size,0);
  }
  g.setStage("tidal_lock"); assert.equal(g.arenaConvolver.buffer,cache.get("tidal_lock"));
  g.duckForVoice(1,2); g.duckForVoice(.5,1,"announcer");
  assert.ok(targets(g.musicVoiceScoop.gain).includes(-5.5));
  assert.ok(targets(g.musicVoiceDuck.gain).includes(.8200000000000001));
  assert.equal(targets(g.musicVoiceDuck.gain).at(-1),1);
  g.koVacuum(); assert.deepEqual(targets(g.musicLowpass.frequency).slice(-2),[650,20000]);
});

test("minimal context can mix, pause and stop without filters, compressor, convolver, panner, buffers or oscillator", async () => {
  const ctx = new ClockContext();
  for (const key of ["createBiquadFilter","createConvolver","createDynamicsCompressor","createStereoPanner","createBuffer","createOscillator"])
    ctx[key] = undefined;
  const bus = testBus(ctx);
  bus.bank = atlas("step");
  bus.setBattleContext("polar_dock",[0]);
  await bus.setBattleMusic("polar_dock");
  assert.ok(bus.play("step",0,1,1,{point:duel().f[0].pos}));
  bus.speak(duel().f[0],"hurt");
  bus.dsp.koVacuum(); bus.dsp.duckForVoice(1,1);
  bus.setHidden(true); await bus.setHidden(false);
  await bus.setBattleMusic("polar_dock",{paused:true}); bus.stopMusic();
  const noop = createDspGraph({},null);
  noop.setStage("tidal_lock"); noop.setAmbience(true); noop.duckForVoice(1,1); noop.koVacuum();
});

test("reserved category budgets keep HUD, speech and impacts alive during weapon floods", () => {
  const bus = testBus(), bank = bus.bank = atlas("cue");
  const voices = category => [...bus.voices].filter(v => v.category === category);
  function fill(category,n,priority=2) {
    for (let i=0;i<n;i++) bus.play("cue",0,1,1,{bank,category,priority,speech:category==="dialogue"});
  }
  for (const [category,n] of Object.entries({ui:2,tactical:4,announcer:1,dialogue:1,impact:5,sustain:6})) fill(category,n);
  const protectedVoices = [...bus.voices];
  fill("weapon",120);
  assert.equal(bus.voices.size,28);
  assert.ok(protectedVoices.every(v => bus.voices.has(v)));
  assert.equal(voices("weapon").length,9);
  fill("impact",5,5);
  const strong = voices("impact");
  fill("impact",20,1);
  assert.deepEqual(voices("impact"),strong);
  bus.clearEffects();
  fill("fieldDialogue",1);
  for (const [category,n] of Object.entries({ui:2,tactical:4,announcer:1,impact:5,sustain:6,weapon:9})) fill(category,n);
  assert.equal(bus.voices.size,28);
  fill("dialogue",1);
  assert.equal(voices("dialogue").length,1);
  assert.equal(voices("fieldDialogue").length,0);
  assert.equal(bus.voices.size,28);
});

test("world effects use distance air absorption and a variable wet send while HUD stays dry", () => {
  const bus = testBus(), a = duel().f[0];
  const camera = {position:{x:0,y:0,z:0},matrixWorld:{elements:[1,0,0]}};
  bus.bank = atlas("step"); bus.dsp.setStage("solar_kiln"); bus.listeners = [camera];
  a.pos.set(7,0,0);
  const v = bus.play("step",0,1,1,{point:a.pos});
  assert.equal(v.air.frequency.value,18000);
  assert.ok(v.send.outputs.has(bus.dsp.sfxReverbSend));
  const near = v.send.gain.value;
  a.pos.x = 70; bus.animateEffects([camera]);
  assert.equal(targets(v.air.frequency).at(-1),2800);
  assert.ok(targets(v.send.gain).at(-1)>near);
  assert.ok(distanceCutoffHz(20)>distanceCutoffHz(45));
  const hud = bus.tacticalCue("cancel_snap");
  assert.equal(hud.air,null); assert.equal(hud.send,null);
  assert.ok(hud.panner.outputs.has(bus.dsp.sfxTactical));
});

const listeningCamera = (x=0, right=1) => ({position:{x,y:0,z:5},matrixWorld:{elements:[right,0,0]}});

test("battle speech protects a local skill from nearby hit and KO lines in either playback order", async () => {
  const bus = testBus(), actors = duel(true).f, [enemy,player,,watched] = actors;
  const bank = atlas("vo_down","vo_ko","vo_hurt","vo_main_shot","vo_special_melee");
  for (const id of ["rin","dual_k","caster_a"]) bus.fighterBanks.set(id,bank);
  bus.setBattleContext("tidal_lock",[player.slot]);
  await bus.setBattleMusic("tidal_lock");
  bus.setLocalSlots([player.slot],[watched.slot]);
  player.pos.set(0,0,0); enemy.pos.set(4,0,0); watched.pos.set(-3,0,0);
  const cameras = [listeningCamera()];
  bus.animateEffects(cameras,actors);
  bus.event({type:"hit",kind:"knockdown",a:enemy,attacker:player,frame:1,move:player.kit.main_shot});
  const down = bus.fieldSpeech.voice;
  assert.ok(down.panner.pan.value > 0);
  bus.event({type:"moveRelease",a:player,move:player.kit.main_shot,frame:2});
  assert.equal(bus.spoken.voice.panner.pan.value,0);
  assert.equal(bus.spoken.voice.spatial.gain.value,1);
  assert.ok(bus.voices.has(down));
  assert.ok(targets(down.spatial.gain).at(-1) < down.spatial.gain.value * .5);
  bus.ctx.advance(.1);
  bus.event({type:"moveRelease",a:player,move:player.kit.special_melee,frame:3});
  const skill = bus.spoken.voice;
  assert.equal(skill.source.offset,bank.index.vo_special_melee[0]);
  bus.event({type:"ko",a:watched,frame:4});
  assert.equal(bus.fieldSpeech.actor,watched);
  assert.ok(bus.fieldSpeech.voice.panner.pan.value < 0);
  assert.ok(bus.voices.has(skill));
  assert.equal(bus.pendingSpeech,null);
  bus.ctx.advance(2);
  assert.equal(bus.speak(enemy,"hurt"),undefined);
  bus.ctx.advance(4.2);
  assert.ok(bus.speak(enemy,"hurt"));
  bus.endBattle({keepTail:true});
  assert.equal(bus.fieldSpeech,null);
  assert.equal(bus.spoken,null);
});

test("live speech distance follows the nearest player and stereo follows that seat's screen", async () => {
  const bus = testBus(), actors = duel(true).f, [second,remote,first] = actors;
  bus.setBattleContext("tidal_lock",[first.slot,second.slot]);
  await bus.setBattleMusic("tidal_lock");
  bus.fighterBanks.set("dual_k",atlas("vo_main_shot","vo_ko"));
  first.pos.set(60,0,0); second.pos.set(0,0,0); remote.pos.set(4,0,0);
  const cameras = [listeningCamera(60,-1),listeningCamera(0)];
  const update = () => bus.animateEffects(cameras,actors);
  update();
  const voice = bus.speak(remote,"main_shot"), near = voice.spatial.gain.value;
  assert.ok(voice.panner.pan.value > .6 && near < .56);
  cameras[1].position.z = 35;
  update();
  assert.equal(targets(voice.spatial.gain).at(-1),near);
  remote.pos.x = -4; update();
  assert.ok(targets(voice.panner.pan).at(-1) < 0);
  remote.pos.x = -40; update();
  assert.ok(targets(voice.spatial.gain).at(-1) < near / 10);
  assert.ok(targets(voice.air.frequency).at(-1) < 10000);
  remote.pos.x = 64; update();
  assert.equal(targets(voice.spatial.gain).at(-1),near);
  assert.ok(targets(voice.panner.pan).at(-1) < -.6);
  remote.pos.x = -80;
  assert.equal(bus.speak(remote,"ko"),undefined);
});

test("a local weapon release makes room even when its pilot has no recorded callout", async () => {
  const bus = testBus(), actors = duel().f, [player,enemy] = actors;
  bus.setBattleContext("tidal_lock",[player.slot]);
  await bus.setBattleMusic("tidal_lock");
  bus.fighterBanks.set("dual_k",atlas("vo_main_shot"));
  player.pos.set(0,0,0); enemy.pos.set(3,0,0);
  const cameras = [listeningCamera()];
  bus.animateEffects(cameras,actors);
  const remote = bus.speak(enemy,"main_shot"), near = remote.spatial.gain.value;
  bus.event({type:"moveRelease",a:player,move:player.kit.special_shot,frame:1});
  bus.animateEffects(cameras,actors);
  assert.ok(targets(remote.spatial.gain).at(-1) < near * .5);
  bus.ctx.advance(.51); bus.animateEffects(cameras,actors);
  assert.equal(targets(remote.spatial.gain).at(-1),near);
});

test("nearby enemy Ultimates share their own queue while the local skill keeps playing", async () => {
  const bus=testBus(), actors=duel(true).f, [self,enemy,,other]=actors;
  const bank=atlas("vo_special_shot","vo_ultimate");
  for (const id of ["rin","dual_k","caster_a"]) bus.fighterBanks.set(id,bank);
  bus.setBattleContext("tidal_lock",[self.slot]);
  await bus.setBattleMusic("tidal_lock");
  actors.forEach((a,i)=>a.pos.set(2*i,0,0));
  const cameras=[listeningCamera()];
  bus.animateEffects(cameras,actors);
  const own=bus.speak(self,"special_shot");
  bus.speak(enemy,"ultimate"); bus.speak(other,"ultimate");
  assert.equal(bus.pendingFieldSpeech.actor,other);
  assert.equal(bus.pendingSpeech,null);
  bus.ctx.advance(.5); bus.animateEffects(cameras,actors);
  assert.equal(bus.fieldSpeech.actor,other);
  assert.ok(bus.voices.has(own));
  assert.equal(bus.pendingFieldSpeech,null);
});

test("shared foreground speech queues equal-priority Ultimates and favors local seats on ties", () => {
  const bus = testBus(), [a,b,c,d] = duel(true).f;
  const bank = atlas("vo_ultimate","vo_ko","vo_sortie","vo_awaken");
  for (const key of ["rin","dual_k","moon","caster_a"]) bus.fighterBanks.set(key,bank);
  bus.speak(b,"ultimate"); bus.speak(c,"sortie"); bus.speak(d,"ultimate");
  assert.equal(bus.pendingSpeech.actor,d);
  bus.speak(a,"ultimate");
  assert.equal(bus.spoken.actor,a);
  bus.ctx.advance(.56); bus.animateEffects();
  assert.equal(bus.spoken.actor,d); assert.equal(bus.pendingSpeech,null);
  assert.equal(bus.voices.size,1);
  bus.clearEffects(); bus.ctx.advance(5);
  bank.index.vo_ultimate[1]=.18;
  bus.speak(a,"ultimate"); bus.speak(b,"ultimate");
  bus.ctx.advance(5.19);
  assert.equal(bus.spoken.actor,b);
  bus.ctx.advance(6); bus.speak(a,"ko"); bus.speak(b,"awaken");
  bus.ctx.advance(6.7); bus.animateEffects();
  assert.equal(bus.pendingSpeech,null); assert.equal(bus.spoken.actor,a);
});

test("bank-aware variants alternate and situational lines prefer the actual recorded take", () => {
  const bus = testBus(), a = duel().f[0], bank = atlas("vo_hurt","vo_hurt_2","vo_sortie");
  bus.fighterBanks.set("rin",bank);
  for (let i=0;i<6;i++) {
    bus.ctx.advance(i*4); const voice = bus.speak(a,"hurt");
    assert.equal(voice.source.offset,i%2);
  }
  assert.deepEqual(fighterLineCandidates({type:"moveRelease",a,move:{move_id:"melee",chainStep:1,meleeBranch:"front"}}),["front","melee_alt"]);
  assert.deepEqual(fighterLineCandidates({type:"moveRelease",a,move:a.kit.main_shot}),["main_shot","main_shot_2"]);
  for (const [type,line] of Object.entries({lowCost:"pinch",killConfirm:"kill",allyDown:"ally_down",awakenReady:"awaken_ready",victory:"victory",defeat:"defeat"}))
    assert.equal(fighterLineCandidates({type,a})[0],line);
  bus.ctx.advance(25); assert.equal(bus.speak(a,"select").source.offset,2);
  bank.index.vo_select=[.2,.4];
  for (const t of [30,35]) { bus.ctx.advance(t); assert.equal(bus.speak(a,"select").source.offset,.2); }
});

test("input, movement, reload, and landing cues fire only on their physical edges", () => {
  const w = duel(true), a = w.f[0], seen = [];
  function tick(input={}) { w.tick([input]); seen.push(...w.events.filter(e=>e.a===a)); }
  for (let i=0;i<67;i++) tick({held:{main_shot:true}});
  assert.deepEqual(seen.filter(e=>e.type==="chargeReady").map(e=>e.frame),[60]);
  tick({press:["lock"]});
  assert.equal(a.opponent,w.f[3]); assert.equal(seen.filter(e=>e.type==="lockSwitch").length,1);
  const prev = a.move || a.kit.main_shot;
  a.move=prev; a.boost=boostDashCost(a,a.face); tick({press:["boost"]});
  assert.equal(seen.find(e=>e.type==="cancelSnap").cancelledMove,prev);
  assert.equal(seen.filter(e=>e.type==="overheat").length,1);
  const overheatFrames=landingRecovery(a);
  a.pos.y=0; a.vel.y=-2; a.ground=false;
  for(let i=0;i<200;i++) tick();
  const heavy = seen.find(e=>e.type==="land" && e.heavy);
  assert.equal(heavy.frames,overheatFrames);
  assert.ok(seen.some(e=>e.type==="landHeavy" && e.frame===heavy.frame));
  assert.ok(seen.some(e=>e.type==="boostRecover" && e.frame===heavy.frame+overheatFrames));
  const r=a.ammo.main_shot;
  r.n=0; r.cd=0; r.reload=0;
  for(let i=0;i<19;i++) tick({press:["main_shot"]});
  const empty=seen.filter(e=>e.type==="ammoEmpty");
  assert.equal(empty.length,2); assert.equal(empty[1].frame-empty[0].frame,18);
  r.reload=a.kit.main_shot.ammo_recover_ticks-1; tick();
  assert.equal(r.n,1); assert.ok(w.events.some(e=>e.type==="ammoReload" && e.key==="main_shot"));
  for (const block of ["stun","spawnGuard","stop","land","hot","dead"]) {
    const match=duel(), actor=match.f[0]; actor.ammo.main_shot.n=0; actor[block]=2;
    match.readInput(actor,{press:["main_shot"]}); assert.ok(!match.events.some(e=>e.type==="ammoEmpty"),block);
  }
});

test("awakening, shared-cost KO, reduced respawn and timeout events preserve recipients and exact frames", () => {
  const w=duel(true), [a,b,,partner]=w.f;
  a.aw=a.def.awaken_max-.01;
  w.hit(a,b,a.kit.main_shot);
  assert.equal(w.events.filter(e=>e.type==="awakenReady" && e.a===a).length,1);
  a.awake=1; w.tick();
  assert.ok(w.events.some(e=>e.type==="awakenEnd" && e.a===a));
  b.cost=b.def.cost+1000; b.takeDamage(a,b.hp); w.tick();
  for (const [type,actor,team] of [["killConfirm",a,0],["allyDown",partner,1]])
    assert.ok(w.events.some(e=>e.type===type && e.victim===b && e.a===actor && e.team===team));
  assert.ok(w.events.some(e=>e.type==="lowCost" && e.team===1));
  assert.ok(!w.events.some(e=>e.type==="awakenEnd"));
  b.dead=1; w.tick();
  assert.ok(w.events.some(e=>e.type==="costOver" && e.a===b));
  assert.ok(!w.events.some(e=>e.type==="lowCost"));
  w.frame=8999; const tail=[];
  while(w.result===null) { w.tick(); tail.push(...w.events); }
  assert.deepEqual(tail.filter(e=>e.type==="hurryUp").map(e=>e.frame),[9000]);
  assert.deepEqual(tail.filter(e=>e.type==="countdownTick").map(e=>[e.frame,e.remainingSeconds]),
    Array.from({length:10},(_,i)=>[10200+60*i,10-i]));
  assert.deepEqual(tail.filter(e=>e.type==="matchEnd").map(e=>[e.frame,e.winner]),[[10800,w.result]]);
});

test("1v1 plays through three minutes and cues the final thirty and ten seconds of a four-minute duel", () => {
  const w = duel();
  assert.equal(w.remainingFrames, 240 * 60);
  w.frame = 150 * 60 - 1;
  const cues = [];
  while (w.frame < 240 * 60) {
    w.tick();
    for (const event of w.events) {
      if (event.type === "hurryUp" || event.type === "countdownTick")
        cues.push([event.frame, event.type, event.remainingSeconds]);
    }
    if (w.frame < 240 * 60) assert.equal(w.result, null);
    if (w.frame === 180 * 60) assert.equal(w.remainingFrames, 60 * 60);
  }
  assert.deepEqual(cues, [
    [210 * 60, "hurryUp", undefined],
    ...Array.from({length:10}, (_, i) => [(230 + i) * 60, "countdownTick", 10 - i]),
  ]);
  assert.equal(w.remainingFrames, 0);
  assert.ok(w.events.some(e => e.type === "matchEnd" && e.timedOut));
});

test("local perspective filters tactical cues, recognizes ally losses and debounces red lock for 108 ticks", () => {
  const bus=testBus(), w=duel(true), [a,b,c]=w.f;
  bus.setLocalSlots([0]); a.pos.copy(b.pos);
  bus.observeLocks(w.f,1); b.down=1; bus.observeLocks(w.f,2); b.down=0; bus.observeLocks(w.f,3);
  bus.observeLocks(w.f,108); assert.equal(bus.attempts.tactical.red_lock,1);
  b.down=1; bus.observeLocks(w.f,109); b.down=0; bus.observeLocks(w.f,110);
  assert.equal(bus.attempts.tactical.red_lock,2);
  for(const actor of [a,b,c]) bus.event({type:"overheat",a:actor,frame:110});
  bus.event({type:"allyDown",a,team:0,victim:c,frame:110});
  bus.event({type:"allyDown",a:c,team:0,victim:a,frame:110});
  assert.equal(bus.attempts.tactical.overheat,1); assert.equal(bus.attempts.tactical.ally_down,1);
  assert.equal(bus.attempts.operator.ally_down,1);
  bus.event({type:"lowCost",a:b,team:1,frame:111});
  assert.equal(bus.attempts.tactical.low_cost,undefined);
  assert.equal(bus.attempts.tactical.stage_climax_sting,1);
});

test("an opponent's overheat cuts the spatial boost loop and a heavy touchdown carries a lower, louder impact", () => {
  const bus=testBus(), [local,enemy]=duel().f;
  bus.setLocalSlots([local.slot]);
  bus.tacticalBank=atlas("boost_loop");
  enemy.mobility="bd";
  bus.animateEffects([], [local,enemy]);
  const key=enemy.slot+"/boost_loop";
  assert.ok(bus.sustains.has(key));
  enemy.hot=true;
  bus.animateEffects([], [local,enemy]);
  assert.ok(!bus.sustains.has(key));
  const sounds=[];
  bus.play=(name,pan,volume,rate,opts)=>sounds.push({name,volume,rate,point:opts.point});
  for(const heavy of [false,true]) bus.event({type:"land",a:enemy,pos:enemy.pos,frame:40,heavy});
  assert.deepEqual(sounds.map(s=>s.name),["land","land"]);
  assert.ok(sounds.every(s=>s.point===enemy.pos));
  assert.ok(sounds[1].volume>=2*sounds[0].volume && sounds[1].rate<.85*sounds[0].rate);
});

test("loop sprites stay inside their atlas section, track pitch, and release on hurt, pause and disappearance", async () => {
  const bus=testBus(), [a,b]=duel().f, names=["boost_loop","charge_loop","awaken_aura_loop"];
  bus.tacticalBank=atlas(...names); bus.setLocalSlots([0]);
  a.charge=b.charge=12; a.mobility=b.mobility="bd"; a.awake=30;
  bus.animateEffects([], [a,b]);
  assert.equal(bus.sustains.size,4);
  for (const name of names) {
    const src = bus.sustains.get("0/"+name).source, [offset,length] = bus.tacticalBank.index[name];
    assert.equal(src.loop,true);
    assert.deepEqual([src.offset,src.loopStart,src.loopEnd,src.end], [offset,offset,offset+length,Infinity]);
  }
  const charge=bus.sustains.get("0/charge_loop"), boost=bus.sustains.get("0/boost_loop");
  assert.deepEqual([charge.source.loopStart,charge.source.loopEnd,charge.source.playbackRate.value],[1,1.8,.92]);
  a.charge=59; a.vel.x=20; bus.animateEffects([], [a,b]);
  assert.ok(targets(charge.source.playbackRate).at(-1)>1.24);
  assert.ok(targets(boost.source.playbackRate).at(-1)>1);
  bus.event({type:"cancelSnap",a,frame:12});
  bus.animateEffects([], [a,b]); assert.ok(!bus.sustains.has("0/charge_loop"));
  a.charge=0; bus.animateEffects([], [a,b]); a.charge=12; bus.animateEffects([], [a,b]);
  assert.ok(bus.sustains.has("0/charge_loop"));
  a.stun=1; a.mobility="free"; bus.animateEffects([], [a]);
  assert.equal(charge.source.end,.03); assert.equal(boost.source.end,.03);
  assert.equal(bus.sustains.size,1);
  await bus.setMusic("menu",{paused:true}); assert.equal(bus.sustains.size,0);
  bus.animateEffects([], [a]); assert.equal(bus.voices.size,0);
});

test("awakening keeps the battle source and EQ continuous across local seats; hide and pause resume audible time", async () => {
  const bus=testBus(), [a,b,c]=duel(true).f;
  const decoded=[];
  bus.decode=async name=>{ decoded.push(name); return {duration:60}; };
  const {track,entry}=battleSong("tidal_lock"); bus.setBattleContext("tidal_lock",[0,2]);
  await bus.setBattleMusic("tidal_lock");
  const stage=bus.playing.source, initialShelf=targets(bus.dsp.musicClimaxShelf.gain);
  for (const [time,first,second] of [[2,180,0],[4,150,300],[6,0,240],[8,0,0]]) {
    bus.ctx.advance(time);
    a.awake=first; c.awake=second;
    await bus.animateEffects([], [a,b,c]);
    assert.equal(bus.playing.source,stage);
    assert.equal(stage.end,Infinity);
    assert.deepEqual(targets(bus.dsp.musicClimaxShelf.gain),initialShelf);
  }
  assert.deepEqual(decoded,[track+".mp3"]);
  bus.ctx.advance(10); bus.setHidden(true); bus.ctx.advance(20); await bus.setHidden(false);
  assert.equal(bus.playing.offset,entry+10);
  bus.ctx.advance(22); await bus.setBattleMusic("tidal_lock",{paused:true});
  bus.ctx.advance(25); await bus.setBattleMusic("tidal_lock");
  assert.equal(bus.playing.track,track); assert.equal(bus.playing.offset,entry+12);
  assert.equal(bus.playing.source.buffer, stage.buffer);
  assert.equal(bus.playing.source.loopStart, songInfo(track).loop);
  bus.event({type:"hurryUp",a,frame:9000}); bus.event({type:"lowCost",a,team:0,frame:9010});
  assert.equal(targets(bus.dsp.musicClimaxShelf.gain).at(-1),1.8);
  assert.equal(bus.attempts.tactical.stage_climax_sting,1);
  for(const source of [stage,bus.playing.source]) assert.equal(source.playbackRate.value,1);
  bus.endBattle(); assert.equal(targets(bus.dsp.musicClimaxShelf.gain).at(-1),0);
  assert.deepEqual(battleSong("dune_array",track),{track,entry});
  assert.deepEqual(battleSong("dune_array","old_deleted_track"),battleSong("dune_array"));
});

test("results start a single musical cue for victory, defeat and draw", async () => {
  const bus = testBus();
  bus.tacticalBank = atlas("result_fanfare");
  for (const outcome of ["victory", "defeat", "draw"]) {
    await bus.setResultMusic(outcome);
    assert.equal(bus.playing.track, outcome === "draw" ? "menu" : outcome);
    const stings = [...bus.ctx.sources].filter(source => source.buffer === bus.tacticalBank.buffer);
    assert.equal(stings.length, outcome === "draw" ? 1 : 0);
  }
});

test("missing optional music is cached, keeps the stage source live, and select/results fall back to menu", async () => {
  const bus=testBus(), [a]=duel().f, attempts=[];
  bus.decode=async name=>{
    attempts.push(name);
    if (/select|victory|defeat|awaken_burst/.test(name)) throw Error("404");
    return {duration:60};
  };
  for (const key of ["select","defeat","victory","select"]) {
    await bus.setMusic(key,{fadeMs:220}); assert.equal(bus.playing.track,"menu");
  }
  bus.setBattleContext("tidal_lock",[0]); await bus.setBattleMusic("tidal_lock");
  const stage=bus.playing.source;
  for (const awake of [20,0,20,0]) { a.awake=awake; await bus.animateEffects([], [a]); }
  assert.equal(bus.playing.source,stage); assert.equal(stage.end,Infinity);
  for(const track of ["select","victory","defeat"])
    assert.equal(attempts.filter(k=>k===track+".mp3").length,1);
  assert.ok(!attempts.includes("awaken_burst.mp3"));
});

test("a saved retired theme follows the arena and a pinned stage theme keeps playing through burst", async () => {
  for (const preferred of ["awaken_burst", "solar_kiln"]) {
    const bus = testBus(), [pilot] = duel().f;
    bus.settings.battleBgm = preferred;
    bus.setBattleContext("tidal_lock", [0]);
    await bus.setBattleMusic("tidal_lock");
    const source = bus.playing.source;
    assert.equal(bus.playing.track, preferred === "awaken_burst" ? battleSong("tidal_lock").track : preferred);
    for (const awake of [60, 0]) {
      pilot.awake = awake;
      await bus.animateEffects([], [pilot]);
      assert.equal(bus.playing.source, source);
    }
    bus.ctx.advance(2);
    await bus.setBattleMusic("tidal_lock", {paused:true});
    await bus.setBattleMusic("tidal_lock");
    assert.equal(bus.playing.offset, 2);
  }
});

test("a cold decode starts on the exact entry for either an automatic or a pinned vocal", async () => {
  for (const preferred of ["auto", "solar_kiln"]) {
    const bus = testBus();
    bus.settings.battleBgm = preferred;
    bus.setBattleContext("tidal_lock", [0]);
    let finish;
    bus.decode = () => new Promise(resolve => { finish = resolve; });
    const starting = bus.setBattleMusic("tidal_lock");
    bus.ctx.advance(2);
    finish({duration:40});
    await starting;
    assert.equal(bus.playing.offset, battleSong("tidal_lock", preferred).entry);
  }
});

test("operator delay and priority serialize takes; combo hit confirms layer with native impacts and KO vacuum", () => {
  const bus=testBus(), w=duel(), [a,b]=w.f;
  bus.operatorBank=atlas("ready_go","hurry_up","victory");
  bus.operatorCue("ready_go"); const first=bus.announcing;
  bus.operatorCue("hurry_up",{delay:.1,priority:2}); bus.operatorCue("victory",{priority:5});
  assert.equal(bus.announcing,first);
  bus.ctx.advance(.81); assert.equal(bus.announcing.source.offset,2);
  bus.ctx.advance(1.7); bus.operatorCue("victory"); assert.equal(bus.voices.size,0);
  bus.operatorCue("hurry_up",{delay:.3}); bus.ctx.advance(1.9); bus.animateEffects(); assert.equal(bus.voices.size,0);
  bus.ctx.advance(2.1); bus.animateEffects(); assert.equal(bus.announcing.source.offset,1);
  bus.clearEffects();
  bus.bank=atlas("shot_hit","counter","ko","heavy","armor");
  bus.fighterBanks.set("rin",atlas("fx_hit"));
  bus.tacticalBank=atlas("hit_confirm_light","hit_confirm_heavy","hit_confirm_down","hit_confirm_guard","hit_confirm_counter","ko_sub_drop");
  for (const [i,kind] of ["light","heavy","knockdown","armor","counter"].entries()) {
    bus.event({type:kind==="counter"?"counter":"hit",kind,a:b,attacker:a,victim:b,comboHits:20,frame:i*60,pos:b.pos,move:a.kit.main_shot});
    const layer=[...bus.voices].find(v=>v.source.buffer===bus.tacticalBank.buffer && v.source.offset===i);
    assert.equal(layer.source.playbackRate.value,1.25);
    assert.ok([...bus.voices].some(v=>v.source.buffer===bus.fighterBanks.get("rin").buffer));
    bus.ctx.advance(bus.ctx.currentTime+2);
  }
  bus.event({type:"ko",a:b,frame:300});
  assert.equal(bus.attempts.tactical.ko_sub_drop,1);
  assert.deepEqual(targets(bus.dsp.musicLowpass.frequency).slice(-2),[650,20000]);
});

test("activation loads optional atlases once, including when missing, and queues first-screen comms during load", async () => {
  const oldWindow = globalThis.window, oldDocument = globalThis.document, oldFetch = globalThis.fetch;
  try {
    globalThis.window = {AudioContext:ClockContext};
    globalThis.document = {baseURI:"https://audio.test/"};
    for (const present of [false,true]) {
      const calls = new Map(), bus = new AudioBus();
      const count = key => calls.set(key,(calls.get(key) ?? 0)+1);
      globalThis.fetch = async url => {
        const name = new URL(url).pathname.split("/").at(-1);
        count(name);
        return {ok:present || name==="combat.json", json:async () =>
          name==="operator.json" ? {select_fighter:[0,.5]} : {ui_select:[0,.2]}};
      };
      bus.decode = async name => {
        count(name);
        if (!present && ["tactical.mp3","operator.mp3"].includes(name)) throw Error("404");
        return {name,duration:5};
      };
      bus.activate(); bus.operatorCue("select_fighter");
      await Promise.all([bus.optionalReady,bus.loadingBank]);
      bus.activate(); bus.activate();
      for (const key of ["tactical","operator"]) for (const ext of ["json","mp3"])
        assert.equal(calls.get(key+"."+ext),1);
      assert.equal(bus.tacticalCue("ui_select").source.buffer.name,present ? "tactical.mp3" : "combat.wav");
      assert.equal(bus.announcing?.source.buffer.name,present ? "operator.mp3" : undefined);
      assert.equal(bus.attempts.operator.select_fighter,1);
      assert.equal(bus.tacticalCue("unreleased_cue"),undefined);
      assert.equal(bus.attempts.tactical.unreleased_cue,1);
      bus.endBattle();
    }
  } finally {
    if (oldWindow === undefined) delete globalThis.window; else globalThis.window = oldWindow;
    if (oldDocument === undefined) delete globalThis.document; else globalThis.document = oldDocument;
    globalThis.fetch = oldFetch;
  }
});

test("late optional decodes cannot start music after stopMusic", async () => {
  const bus=testBus();
  bus.setBattleContext("polar_dock",[0]); await bus.setBattleMusic("polar_dock");
  const finish = new Map();
  bus.decode=name=>new Promise(resolve=>finish.set(name,resolve));
  const next=bus.setMusic("select",{fadeMs:200}); bus.stopMusic();
  finish.get("select.mp3")({duration:17}); await next; assert.equal(bus.playing,null);
});


test("shipped cast and operator MP3s decode with intact foley, complete scripts and tight median attacks", () => {
  const script = name => JSON.parse(readFileSync(new URL("../scripts/audio/"+name, import.meta.url)));
  const roster = script("roster-lines.json"), effects = script("weapon-foley.json");
  const operator = script("operator-lines.json");
  assert.equal(operator.language_code,"ja");
  assert.equal(operator.model_id,"eleven_v4");
  assert.deepEqual(operator.voice_settings,{stability:.5,similarity_boost:.8});
  assert.equal(Object.keys(operator.lines).length,24);
  for (const text of Object.values(operator.tts_lines))
    assert.match(text,/^\[[a-z, -]+\] [ぁ-ゖァ-ヺー、！。…っ]+$/u);
  const voices = new Set([...Object.values(roster),script("yura-lines.json"),operator].map(s=>s.voice_id));
  assert.equal(voices.size,Object.keys(rosterData.roster).length+1);
  for (const id of [...Object.keys(effects),"operator"]) {
    const stem = id === "operator" ? id : "cast/"+id, index = JSON.parse(asset(stem+".json"));
    const spec = id === "operator" ? operator : roster[id];
    const expected = [...Object.keys(effects[id] || {}), ...Object.keys(spec?.lines || {})
      .map(c => id === "operator" ? c : "vo_"+c)];
    assert.deepEqual(Object.keys(index).sort(), expected.sort(),stem);
    if (spec) assert.deepEqual(Object.keys(spec.lines).sort(),Object.keys(spec.tts_lines).sort());
    const bytes = execFileSync("ffmpeg",["-v","error","-xerror","-i",
      fileURLToPath(new URL("../assets/audio/"+stem+".mp3",import.meta.url)),"-ar","32000","-ac","1","-f","f32le","-"],
      {maxBuffer:32*1024*1024});
    const pcm = new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4), starts=[];
    let lastEnd=0;
    for (const [cue,[offset,length]] of Object.entries(index)) {
      const start=Math.round(offset*32000), end=start+Math.round(length*32000);
      assert.ok(lastEnd<=start && start<end && end<=pcm.length,stem+"/"+cue);
      let first=-1, peak=0;
      for (let i=start;i<end;i++) {
        const v=Math.abs(pcm[i]); peak=Math.max(peak,v);
        if (first<0 && v>=.015) first=i;
      }
      assert.ok(first>=start && peak<.999,stem+"/"+cue);
      assert.ok((first-start)/32<=4,stem+"/"+cue+" decoded onset");
      starts.push((first-start)/32);
      lastEnd=end;
    }
    starts.sort((a,b)=>a-b);
    assert.ok((starts[(starts.length-1)>>1]+starts[starts.length>>1])/2<=4,stem);
  }
});

test("all thirteen shipped voices alternate consecutive combat takes and use dedicated situational lines", () => {
  const intents = {main_shot:"main_shot_2",melee:"melee_alt",hurt:"hurt_2",down:"down_2"};
  for (const [id,def] of Object.entries(rosterData.roster)) {
    const bus = testBus(), actor = {def,slot:0}, stem = id==="yura" ? "yura" : "cast/"+id;
    const index=JSON.parse(asset(stem+".json"));
    bus.fighterBanks.set(id==="yura" ? "moon" : id,{index,buffer:{duration:120}});
    const hear=(intent, expected)=>{
      bus.ctx.advance(bus.ctx.currentTime+5);
      assert.equal(bus.speak(actor,intent)?.source.offset,index["vo_"+expected][0],id+"/"+expected);
    };
    for (const [intent,alt] of Object.entries(intents))
      for (const expected of [intent,alt,intent,alt]) hear(intent,expected);
    for (const cue of ["select","victory","defeat","pinch","awaken_ready","kill","ally_down"]) hear(cue,cue);
  }
});

test("arcade announcements use the shipped sprite and the finish call survives the results transition", () => {
  const bus=testBus(), a=duel().f[0], index=JSON.parse(asset("operator.json"));
  bus.operatorBank={index,buffer:{duration:120}};
  const calls = {awakenReady:"awaken_ready",awaken:"ex_burst",costOver:"cost_over",
    lowCost:"low_cost",allyDown:"ally_down",hurryUp:"hurry_up",doubleKO:"double_ko"};
  const listen = (name, action) => {
    bus.ctx.advance(bus.ctx.currentTime+5); action();
    assert.equal(bus.announcing?.source.offset,index[name][0],name);
  };
  for (const [type,name] of Object.entries(calls)) listen(name,()=>bus.event({type,a,team:0,frame:100}));
  for (let n=10;n>0;n--) listen("count_"+n,()=>bus.event({type:"countdownTick",remainingSeconds:n,a}));
  for (const name of ["select_fighter","select_stage","ready_go","defeat","draw"]) listen(name,()=>bus.operatorCue(name));
  for (const doubleKO of [false,true]) {
    listen(doubleKO ? "double_ko" : "game_set",()=>bus.event({type:"matchEnd",a,doubleKO}));
    const finish=bus.announcing;
    bus.endBattle({keepTail:true});
    bus.operatorCue("victory",{priority:6});
    assert.ok(bus.voices.has(finish));
    bus.ctx.advance(bus.ctx.currentTime+index[doubleKO ? "double_ko" : "game_set"][1]+.01);
    assert.equal(bus.announcing.source.offset,index.victory[0]);
  }
});


test("all ten Japanese countdown calls finish before the next one-second tick", () => {
  const bus=testBus(), a=duel().f[0], index=JSON.parse(asset("operator.json"));
  bus.operatorBank={index,buffer:{duration:120}};
  for (let n=10;n>0;n--) {
    bus.ctx.advance(10-n);
    assert.ok(!bus.voices.has(bus.announcing));
    bus.event({type:"countdownTick",remainingSeconds:n,a});
    const [offset,duration]=index["count_"+n];
    assert.equal(bus.announcing.source.offset,offset);
    assert.ok(duration>0 && duration<.9,"count_"+n+" duration "+duration);
  }
});

test("opposing KOs on the same simulation tick produce one double-KO announcement", () => {
  const index=JSON.parse(asset("operator.json"));
  for (const terminal of [false,true]) {
    const w=duel(), bus=testBus();
    bus.operatorBank={index,buffer:{duration:120}};
    for (const a of w.f) {
      a.cost=a.def.cost+(terminal ? 0 : 2500);
      a.takeDamage(a.opponent,a.hp);
    }
    w.tick();
    const endings=w.events.filter(e=>e.type==="doubleKO" || e.type==="matchEnd");
    assert.equal(endings.length,1);
    assert.equal(endings[0].type,terminal ? "matchEnd" : "doubleKO");
    for (const e of w.events) bus.event(e);
    assert.equal(bus.attempts.operator.double_ko,1);
    assert.equal(bus.attempts.operator.game_set,undefined);
  }
});

const skillIndex=JSON.parse(asset("skill-calls.json"));
function skillDuel(actor) {
  return new Match(rosterData,[actor,"dual_k"],{radius:100,P1Spawn:[0,0,0],EnemySpawn:[34,0,0]});
}
function skillPlayback(w,input,ticks=90) {
  const a=w.f[0], bus=testBus(), calls=[], bank={index:skillIndex,buffer:{duration:60}};
  bus.fighterBanks.set("skill-calls",bank);
  bus.fighterBanks.set(a.def.character_id,{index:JSON.parse(asset("cast/"+a.def.character_id+".json")),buffer:{duration:180}});
  for(let i=0;i<ticks;i++) {
    w.tick([input(i)]);
    for(const e of w.events) if(e.a===a) {
      const last=bus.spoken;
      bus.eventSpeech(e);
      if(bus.spoken!==last) calls.push({cue:bus.actorVoices.get(a).cue,frame:w.frame,bank:bus.spoken.voice.source.buffer});
    }
    bus.ctx.advance(bus.ctx.currentTime+1/60);
  }
  return calls;
}

test("skill recordings follow the form, direction and move that the player actually entered",()=>{
  const shots=[
    ["mecha_s","special_shot","lilyReturn"],["mecha_s","special_melee","lilySight"],
    ["mecha_s","special_melee","lilySky",0,true],["dual_k","special_shot","voltaPartner"],
    ["caster_a","special_shot","seleneColors"],["melody","sub_shot","melodyPair"],
    ["melody","special_melee","melodyOffbeat"],["rin","melee","rinPrick",1],
    ["rin","special_melee","rinLine",-1],["pyro_f","special_shot","snowPetals"],
    ["eleanor","special_shot","courtGravity"],["eleanor","special_melee","courtCrown"],
    ["knight_x","awaken","mareelTide"],["pyro_f","boost","snowInhale",1],
  ];
  for(const [actor,button,cue,x=0,armor=false] of shots) {
    const w=skillDuel(actor);
    if(armor) w.f[0].transform(true);
    if(button==="awaken") w.f[0].awaken();
    const calls=skillPlayback(w,i=>i===0?{x,press:[button],held:button==="boost"?{boost:true}:{}}:{});
    assert.deepEqual(calls.filter(c=>c.cue===cue).map(c=>c.frame),[1],cue);
  }
  const w=skillDuel("pyro_f");
  w.f[0].pos.y=5; w.f[0].ground=false;
  assert.ok(!skillPlayback(w,i=>i?{}:{press:["boost"],held:{boost:true}}).some(c=>c.cue==="snowInhale"));
  assert.equal(Object.keys(skillIndex).length,18);
});

test("Suzune's aside follows the chord by twelve ticks and drops out on a weapon cancel",()=>{
  for(const cancel of [false,true]) {
    const w=skillDuel("suzune"), events=[];
    const emit=w.emit.bind(w);
    w.emit=(type,...args)=>{if(type==="maskBreak") events.push(w.frame);return emit(type,...args);};
    const calls=skillPlayback(w,i=>i===0?{press:["special_melee"]}:cancel&&i===16?{releaseShot:true}:{});
    const asides=calls.filter(c=>c.cue==="maskAside");
    assert.deepEqual(calls.filter(c=>c.cue==="maskGasp").map(c=>c.frame),[1]);
    assert.equal(events.length,1);
    assert.deepEqual(asides.map(c=>c.frame),cancel?[]:[events[0]+12]);
  }
});

test("Eleanor speaks on the first reflection of each shield and on every fourth heavy ray",()=>{
  const w=skillDuel("eleanor"),[a,b]=w.f,bus=testBus(),heard=[];
  bus.fighterBanks.set("skill-calls",{index:skillIndex});
  bus.speak=(actor,candidates)=>heard.push(candidates[0]);
  w.tick([{press:["sub_shot"]}]);
  for(let i=0;i<a.kit.sub_shot.startup_ticks+1;i++) {
    for(const e of w.events) if(e.a===a)bus.eventSpeech(e);
    w.tick();
  }
  assert.deepEqual(heard,[]);
  for(let i=0;i<8;i++) {
    w.tick(); w.hit(b,a,b.kit.main_shot,"beam");
    for(const e of w.events) if(e.a===a)bus.eventSpeech(e);
  }
  assert.deepEqual(heard,["courtReturn"]);
  for(let i=0;i<8;i++) bus.eventSpeech({type:"moveRelease",a,move:a.kit.main_shot});
  assert.deepEqual(heard.slice(1),["main_shot","main_shot","main_shot","courtRay","main_shot","main_shot","main_shot","courtRay"]);
});
