import {bladeBeat,contactStroke} from "./impact-timing.js";
import {isFireCutImpact} from "./rin.js";
import {stageEntry} from "./stage-packages.js";
import {fighterEntry} from "./fighter-packages.js";
import { earMix, moonEffect, fighterLineCandidates, candidatesForLine, availableLines, linePriority, shotTake } from "./fighter-audio.js";
import { battleSong, songInfo } from "./battle-music.js";
import { assetUrl } from "./assets.js";
import { impactAccent } from "./hit-impact.js";
import { contactMove } from "./move-style.js";

import { createDspGraph, distanceCutoffHz, reserveVoice, setLevel } from "./audio-dsp.js";
import { CHARGE_TICKS, canAimAt } from "./combat.js";
import { openingSkillCall } from "./skill-calls.js";

const audioDir = "assets/audio/";
const battleMusicGain = 10 ** (1.5 / 20); // +1.5 dB in the battle mix
const battleSfxGain = 10 ** (-7.5 / 20);
async function requestAsset(name) {
  const response = await fetch(assetUrl(audioDir + name));
  if (!response.ok) throw new Error("Audio asset unavailable: " + name);
  return response;
}

const optionalTracks = new Set(["select", "victory", "defeat"]);
const hudCues = {
  lockSwitch:"lock_switch", chargeReady:"charge_ready", overheat:"overheat", boostRecover:"boost_recover",
  ammoEmpty:"ammo_empty", ammoReload:"ammo_reload", cancelSnap:"cancel_snap", awakenReady:"awaken_ready",
  awakenEnd:"awaken_end", awaken:"awaken_start", ultimate:"ult_cutin", landHeavy:"heavy_land",
  lowCost:"low_cost", hurryUp:"hurry_up", countdownTick:"countdown_tick", matchEnd:"match_end",
  costOver:"cost_over", killConfirm:"kill_confirm", allyDown:"ally_down",
};
const teamCues = new Set(["lowCost","costOver","killConfirm","allyDown"]);
const globalCues = new Set(["hurryUp","countdownTick","matchEnd"]);
const operatorEvents = new Set(["lowCost","hurryUp","costOver","allyDown","awakenReady"]);
const fallbackFx = { cancel_snap:"step", boost_recover:"boost", heavy_land:"land", ui_ready:"ui_select", ui_back:"ui_focus" };
const cueAliases = { charge_ready:"cs_ready", countdown_tick:"countdown" };

function loopPosition(elapsed, duration, loop) {
  return elapsed < duration ? elapsed : loop + (elapsed-duration) % (duration-loop);
}

export function fireCue(move) {
  const style = move.projectile_visual_style || "";
  if (move.variant==="blackSun") return "pressure";
  if (move.variant==="starBall" || move.variant==="starCrown") return "crystal";
  if (move.variant === "bindArray") return "funnel";
  if (move.variant === "satellites") return "funnel";
  if (style === "rose_rocket") return "rocket";
  if (style === "rail_flechette" || style === "rose_needle") return "sniper";
  if (style === "chord_prism") return "crystal";
  if (style === "dragon_snipe") return "sniper";
  if (style === "vulcan_round") return "vulcan";
  if (/ice|frost/.test(style)) return "crystal";
  if (/rose|holy/.test(style)) return "petal";
  if (/dragon|missile/.test(style)) return "lance";
  return "energy";
}

export class AudioBus {
  constructor(settings = {}) {
    this.settings = settings;
    this.track = "menu";
    this.offset = 0;
    this.paused = false;
    this.hidden = false;
    this.musicRevision = 0;
    this.fadingMusic = new Set();
    this.tracks = new Map();
    this.missingTracks = new Set();
    this.voices = new Set();
    this.lastImpact = new WeakMap();
    this.lastShot = new WeakMap();
    this.lastWall = new WeakMap();
    this.actorVoices = new WeakMap();
    this.courtShots = new WeakMap();
    this.fighterBanks = new Map();
    this.bankLoads = new Map();
    this.listeners = [];
    this.setLocalSlots();
    this.voiceOrigins = [];
    this.localAttackUntil = 0;
    this.redLocks = new Map();
    this.sustains = new Map();
    this.cancelledCharge = new WeakSet();
    this.operatorTimes = new Map();
    this.attempts = { tactical:Object.create(null), operator:Object.create(null) };
    this.climax = false;
  }
  activate() {
    if (!this.ctx) {
      const Context = globalThis.window?.AudioContext || globalThis.window?.webkitAudioContext;
      if (!Context) return;
      const ctx = this.ctx = new Context();
      this.master = ctx.createGain();
      this.master.gain.value = this.settings.master ?? .8;
      const limiter = ctx.createDynamicsCompressor?.();
      if (limiter) {
        for (const [key, value] of Object.entries({threshold:-6, knee:5, ratio:9, attack:.003, release:.13}))
          limiter[key].value = value;
        this.master.connect(limiter);
        limiter.connect(ctx.destination);
      } else this.master.connect(ctx.destination);
      const dsp = this.dsp = createDspGraph(ctx, this.master, this.settings);
      this.music = dsp.musicGain;
      this.sfx = dsp.sfxDirect;
      this.dialogue = dsp.dialogueInput;
      this.duck = dsp.musicDuck;
      this.voiceDuck = dsp.musicVoiceDuck;
      dsp.setStage(stageEntry(this.stage)?.theme ?? this.stage);
      dsp.setAmbience(this.inBattle && !this.hidden && !this.paused);
      this.syncMusic();
    }
    if (!this.bank && !this.loadingBank) {
      this.loadingBank = this.loadAtlas("combat", "wav").then(bank => {
        this.bank = bank;
        if (this.pendingUi && this.ctx.currentTime - this.pendingUi.time < .35)
          this.interfaceCue(this.pendingUi.name);
        this.pendingUi = null;
      }).catch(error => console.warn("Combat audio", error)).finally(() => { this.loadingBank = null; });
    }
    this.optionalReady ??= Promise.all(["tactical","operator"].map(async key => {
      try { this[key+"Bank"] = await this.loadAtlas(key, "mp3"); }
      catch { this[key+"Bank"] = null; }
    })).then(() => this.flushOperator());
    if (this.ctx.state === "suspended" || this.ctx.state === "interrupted")
      this.ctx.resume?.()?.catch(() => {});
  }
  async loadAtlas(name, ext) {
    const [index, buffer] = await Promise.all([
      requestAsset(name + ".json").then(r => r.json()), this.decode(name + "." + ext),
    ]);
    return {index, buffer};
  }
  levels() {
    if (!this.ctx) return;
    this.dsp?.updateLevels();
    setLevel(this.master?.gain, this.settings.master ?? .8, this.ctx.currentTime);
  }
  async prepareFighters(ids) {
    if (!this.ctx) return;
    const keys = new Set(ids);
    for (const id of ids) {
      const entry=fighterEntry(id);
      if (entry && !entry.assets.voice) keys.delete(id);
      if (entry?.combat?.style && entry.assets.altVoice) keys.add(id+"/alt");
    }
    if (keys.has("mecha_s")) keys.add("mecha_s_mecha");
    if (keys.has("yura")) keys.add("moon");
    if (["mecha_s","caster_a","dual_k","melody","rin","knight_x","pyro_f","eleanor","suzune"].some(id=>keys.has(id)))
      keys.add("skill-calls");
    await Promise.all([...keys].map(key => this.loadFighterBank(key)));
  }
  loadFighterBank(key) {
    if (this.fighterBanks.has(key)) return;
    if (this.bankLoads.has(key)) return this.bankLoads.get(key);
    const file = key === "moon" ? "yura" : key==="skill-calls" ? key : "cast/" + key;
    const loading = this.loadAtlas(file, key === "moon" ? "wav" : "mp3")
      .then(bank => { if (this.bankLoads.get(key)===loading) this.fighterBanks.set(key,bank); })
      .catch(error => console.warn("Fighter audio", key, error))
      .finally(() => { if (this.bankLoads.get(key)===loading) this.bankLoads.delete(key); });
    this.bankLoads.set(key, loading);
    return loading;
  }
  async decode(name) {
    const bytes = await (await requestAsset(name)).arrayBuffer();
    return this.ctx.decodeAudioData(bytes);
  }
  setLocalSlots(slots = [0], watched = []) {
    this.localSlots = new Set(slots);
    this.hudSlots = new Set([...slots,...watched]);
  }
  setBattleContext(stage, slots) {
    this.endBattle();
    this.stage = stage;
    this.setLocalSlots(slots);
    this.dsp?.setStage(stageEntry(stage)?.theme ?? stage);
  }
  endBattle({ keepTail = false } = {}) {
    this.clearEffects({keepTail});
    this.actorVoices = new WeakMap();
    this.inBattle = this.climax = false;
    this.dsp?.setClimax(false);
    this.dsp?.setAmbience(false);
    this.stage = this.battleTrack = null;
    this.voiceOrigins.length = 0;
    this.listeners = [];
    this.redLocks.clear();
  }
  setBattleMusic(stage, opts = {}) {
    this.stage = stage;
    const preferred = this.settings.battleBgm;
    const {track, entry} = battleSong(stage, this.missingTracks.has(preferred) ? "auto" : preferred);
    if (opts.restart || this.battleTrack !== track) {
      this.battleTrack = track;
      this.climax = false;
      this.dsp?.setClimax(false);
    }
    this.inBattle = !opts.paused;
    this.dsp?.setAmbience(this.inBattle && !this.hidden);
    return this.setMusic(track, { entry, ...opts });
  }
  setResultMusic(outcome) {
    const draw = outcome === "draw";
    const transition = this.setMusic(draw ? "menu" : outcome, {fadeMs:400});
    if (draw) this.tacticalCue("result_fanfare", {volume:.52});
    return transition;
  }
  setMusic(track, { paused = false, restart = false, entry = 0, fadeMs = 0 } = {}) {
    const changed = this.track !== track || restart;
    this.musicRevision++;
    if (paused || restart || (changed && !fadeMs)) this.stopMusic();
    if (changed) {
      this.offset = entry;
      this.track = track;
      for (const key of this.tracks.keys())
        if (![track, this.playing?.track, "menu"].includes(key)) this.tracks.delete(key);
    }
    this.paused = paused;
    if (paused) this.dsp?.setAmbience(false);
    this.fadeMs = fadeMs;
    if (paused || restart) this.clearEffects();
    return this.syncMusic();
  }
  setHidden(hidden) {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    this.dsp?.setAmbience(!hidden && this.inBattle && !this.paused);
    if (hidden) {
      this.stopMusic();
      this.clearEffects();
    } else return this.syncMusic();
  }
  stopMusic(fadeMs = 32) {
    this.musicRevision++;
    for (const tail of this.fadingMusic) {
      if (tail.endsAt <= this.ctx.currentTime + fadeMs/1000) continue;
      setLevel(tail.gain.gain, 0, this.ctx.currentTime, fadeMs/1000);
      tail.endsAt = this.ctx.currentTime + fadeMs/1000 + .013;
      tail.source.stop(tail.endsAt);
    }
    const playing = this.playing;
    if (!playing) return;
    const { source, gain, started, offset, track } = playing, now = this.ctx.currentTime;
    if (track === this.track)
      this.offset = loopPosition(offset + now - started, source.buffer.duration, source.loopStart);
    setLevel(gain.gain, 0, now, Math.max(.005, fadeMs / 1000));
    playing.endsAt = now + fadeMs/1000 + .013;
    this.fadingMusic.add(playing);
    source.stop(playing.endsAt);
    this.playing = null;
  }
  async syncMusic() {
    if (!this.ctx || this.hidden || this.playing?.track === this.track) return;
    const key = this.track, revision = this.musicRevision;
    let buffer;
    if (!this.missingTracks.has(key)) {
      let decoding = this.tracks.get(key);
      try {
        if (!decoding) {
          decoding = this.decode(key + ".mp3");
          this.tracks.set(key, decoding);
        }
        buffer = await decoding;
      } catch (error) {
        if (this.tracks.get(key) === decoding) this.tracks.delete(key);
        if (optionalTracks.has(key)) this.missingTracks.add(key);
        else console.warn("Stage music", key, error);
      }
    }
    if (revision !== this.musicRevision || this.track !== key || this.hidden || this.paused) return;
    if (!buffer) {
      if (optionalTracks.has(key)) {
        if (key === "victory" || key === "defeat") this.tacticalCue("result_fanfare", {volume:.52});
        if (key === this.battleTrack && this.stage) {
          const {track, entry} = battleSong(this.stage);
          this.track = this.battleTrack = track;
          this.offset = entry;
        } else {
          this.track = "menu";
          this.offset = 0;
        }
        return this.syncMusic();
      }
      return;
    }
    const ctx = this.ctx, now = ctx.currentTime;
    if (this.playing?.track === key || !ctx.createGain || !ctx.createBufferSource) return;
    if (this.playing) this.stopMusic(this.fadeMs || 32);
    const gain = ctx.createGain(), source = ctx.createBufferSource();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(key === this.battleTrack ? battleMusicGain : 1, now + (this.fadeMs || 60)/1000);
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = Math.max(0, Math.min(songInfo(key)?.loop || 0, buffer.duration-.001));
    this.offset = loopPosition(this.offset, buffer.duration, source.loopStart);
    source.connect(gain);
    gain.connect(this.music || this.master || ctx.destination);
    const playing = {source, gain, track:key, started:now, offset:this.offset};
    source.onended = () => { this.fadingMusic.delete(playing); source.disconnect(); gain.disconnect(); };
    source.start(now, this.offset);
    this.playing = playing;
  }
  interfaceCue(name) {
    if (!this.ctx || this.hidden) return;
    if (!this.bank && !this.tacticalBank?.index[name]) {
      if (name !== "ui_focus") this.pendingUi = { name, time: this.ctx.currentTime };
      return;
    }
    this.tacticalCue(name, {volume:({ui_focus:.21, ui_select:.43, ui_ready:.43, ui_back:.25, sortie:.70})[name], category:"ui"});
  }
  tacticalCue(name, {pan = 0, level = 1, volume = .65, rate = 1, category = "tactical", priority = 2} = {}) {
    const attempts = this.attempts.tactical;
    attempts[name] = (attempts[name] || 0) + 1;
    const key = this.tacticalBank?.index[name] ? name : cueAliases[name];
    const dedicated = key && this.tacticalBank?.index[key];
    const fallback = this.bank?.index[name] ? name : fallbackFx[name];
    return this.play(dedicated ? key : fallback || name, pan, level*volume, rate, {
      bank:dedicated ? this.tacticalBank : this.bank, category, priority, dry:true,
    });
  }
  operatorCue(name, {priority = 3, delay = 0, expires = Infinity, terminal = false} = {}) {
    const attempts = this.attempts.operator;
    attempts[name] = (attempts[name] || 0) + 1;
    if (!this.ctx || this.hidden || this.paused || this.settings.announcer === 0) return;
    const now = this.ctx.currentTime;
    if (now - (this.operatorTimes.get(name) ?? -Infinity) < 1.5 || this.pendingOperator?.priority > priority) return;
    if (terminal && this.voices.has(this.announcing)) this.release(this.announcing);
    this.pendingOperator = {name, priority, due:now + delay, expiresAt:now + expires, terminal};
    this.flushOperator();
  }
  flushOperator() {
    const pending = this.pendingOperator;
    if (!pending || this.voices.has(this.announcing) || this.operatorBank === undefined) return;
    const now = this.ctx.currentTime;
    if (pending.due > now) {
      clearTimeout(this.operatorTimer);
      this.operatorTimer = setTimeout(() => this.flushOperator(), (pending.due-now)*1000);
      return;
    }
    this.pendingOperator = null;
    if (now > pending.expiresAt) return;
    const {name, priority} = pending, bank = this.operatorBank;
    const voice = this.play(name, 0, .94, 1, {bank, category:"announcer", priority, dry:true});
    if (!voice) return;
    voice.terminal = pending.terminal;
    this.announcing = voice;
    this.operatorTimes.set(name, now);
    this.dsp?.duckForVoice(this.settings.announcer ?? .85, bank?.index[name]?.[1] ?? 0, "announcer");
  }
  clearEffects({keepTail = false} = {}) {
    const terminal = keepTail && this.announcing?.terminal ? this.announcing : null;
    this.pendingSpeech = this.pendingFieldSpeech = this.pendingOperator = this.spoken = this.fieldSpeech = this.pendingUi = null;
    this.localAttackUntil = 0;
    this.announcing = terminal;
    clearTimeout(this.operatorTimer);
    this.operatorTimes.clear();
    this.sustains.clear();
    for (const voice of this.voices)
      if (voice !== terminal && (!keepTail || ["sustain","announcer","dialogue","fieldDialogue"].includes(voice.category))) this.release(voice);
    this.dsp?.clearEnvelopes(keepTail);
    if (!keepTail) setLevel(this.duck?.gain, 1, this.ctx?.currentTime ?? 0);
    setLevel(this.voiceDuck?.gain, 1, this.ctx?.currentTime ?? 0);
  }
  release(voice) {
    if (!this.voices.delete(voice)) return;
    const now = this.ctx.currentTime;
    setLevel(voice.gain?.gain, 0, now, .022);
    voice.source?.stop(now+.03);
  }
  observeLocks(actors, frame) {
    for (const a of actors) {
      if (!this.hudSlots.has(a.slot)) continue;
      const b = a.opponent, m = a.move;
      const move = m?.travel?.directionalBlink || m?.variant === "roseSnipe" || m?.variant === "meteorKick" ? m : a.kit.main_shot;
      const red = a.hp > 0 && !a.dead && b?.hp > 0 && canAimAt(a, b, move);
      const state = this.redLocks.get(a.slot) || {at:-Infinity};
      if (red && (!state.red || state.target !== b) && frame - state.at >= 108) {
        this.tacticalCue("red_lock");
        state.at = frame;
      }
      state.red = red;
      state.target = b;
      this.redLocks.set(a.slot, state);
    }
  }
  updateSustain(actor, name, on, volume, rate) {
    const key = actor.slot + "/" + name, current = this.sustains.get(key);
    if (!on) {
      if (current) { this.release(current); this.sustains.delete(key); }
      return;
    }
    if (this.voices.has(current)) {
      setLevel(current.source.playbackRate, rate, this.ctx.currentTime, .05);
      return;
    }
    const bank = this.tacticalBank;
    if (!bank?.index[name]) return;
    const voice = this.play(name, 0, volume, rate, {bank, category:"sustain", priority:name === "boost_loop" ? 1 : 2,
      point:actor.pos, loop:true});
    if (voice) { voice.actor = actor; this.sustains.set(key, voice); }
  }
  animateEffects(listeners = this.listeners, actors = []) {
    this.listeners = listeners;
    if (!this.ctx || this.paused || this.hidden) return;
    let i=0;
    for (const slot of this.localSlots) this.voiceOrigins[i++]=actors[slot]?.pos;
    this.voiceOrigins.length=i;
    this.flushSpeech();
    if (this.pendingFieldSpeech) this.flushSpeech(true);
    this.flushOperator();
    for (const [key, voice] of this.sustains) if (!actors.includes(voice.actor)) {
      this.release(voice);
      this.sustains.delete(key);
    }
    for (const a of actors) {
      const local = this.hudSlots.has(a.slot), alive = a.hp > 0 && !a.dead;
      if (a.charge < 12) this.cancelledCharge.delete(a);
      const charge = alive && local && !this.cancelledCharge.has(a) && !a.stun && !a.down && !a.spawnGuard &&
        !a.suppressed?.has("main_shot") && a.charge >= 12 && a.charge < CHARGE_TICKS;
      const aura = alive && local && a.awake > 0;
      this.updateSustain(a, "boost_loop", alive && !a.hot && a.mobility === "bd", .32,
        .93 + Math.min(.18, Math.hypot(a.vel?.x ?? 0,a.vel?.z ?? 0)*.006) + .025*Math.abs(a.bank || 0));
      this.updateSustain(a, "charge_loop", charge, .30, .92 + .33*Math.max(0,a.charge-12)/(CHARGE_TICKS-12));
      this.updateSustain(a, "awaken_aura_loop", aura, .16, 1);
    }
    for (const voice of this.voices) {
      if (voice.beam && voice.beam.actor.move !== voice.beam.move) { this.release(voice); continue; }
      if (voice.point) this.positionVoice(voice, this.mixAt(voice.point,voice.category));
    }
  }
  mixAt(point, category) {
    if (category !== "fieldDialogue") return earMix(point,this.listeners);
    const mix=earMix(point,this.listeners,this.voiceOrigins);
    if (this.voices.has(this.spoken?.voice) || this.ctx.currentTime < this.localAttackUntil) mix.level *= .45;
    return mix;
  }
  canHearFieldVoice(actor) {
    return earMix(actor.pos,this.listeners,this.voiceOrigins).level >= .02;
  }
  positionVoice(voice, mix) {
    const now = this.ctx.currentTime;
    setLevel(voice.spatial.gain, mix.level, now);
    setLevel(voice.panner?.pan, mix.pan, now);
    setLevel(voice.air?.frequency, distanceCutoffHz(mix.distance), now);
    setLevel(voice.send?.gain, .25 + .75*Math.min(1, mix.distance/65), now);
  }
  play(name, pan = 0, volume = .75, rate = 1, {
    beam, limit, important = false, bank = this.bank, point, speech = false,
    category = speech ? "dialogue" : beam ? "sustain" : "weapon", priority = important ? 3 : 1,
    loop = false, dry = false,
  } = {}) {
    const ctx = this.ctx;
    if (!ctx?.createBufferSource || !ctx.createGain || !bank?.index[name] || this.hidden || this.settings.master === 0) return;
    const fader = category === "announcer" ? "announcer" : speech ? "dialogue" : "sfx";
    if (this.settings[fader] === 0 || !reserveVoice(this.voices, category, priority, v => this.release(v))) return;
    const level = this.inBattle && fader === "sfx" && category !== "ui" ? volume * battleSfxGain : volume;
    const [offset, length] = bank.index[name], now = ctx.currentTime;
    const duration = Math.min(length/rate, limit ?? Infinity);
    const source = ctx.createBufferSource(), gain = ctx.createGain(), spatial = ctx.createGain();
    source.buffer = bank.buffer;
    if (source.playbackRate) source.playbackRate.value = rate;
    gain.gain.setValueAtTime(level, now);
    if (loop) {
      source.loop = true;
      source.loopStart = offset;
      source.loopEnd = offset + length;
    } else {
      gain.gain.setValueAtTime(level, now + Math.max(0, duration-.022));
      gain.gain.linearRampToValueAtTime(0, now+duration);
    }
    const dsp = this.dsp, world = point && !dry && !speech;
    const panner = ctx.createStereoPanner?.();
    const air = (world || category === "fieldDialogue") ? ctx.createBiquadFilter?.() : null;
    const send = world && dsp?.arenaConvolver?.buffer ? ctx.createGain() : null;
    const mix = this.mixAt(point, category);
    if (air) { air.type = "lowpass"; air.frequency.value = distanceCutoffHz(mix.distance); }
    if (panner) panner.pan.value = point ? mix.pan : pan;
    spatial.gain.value = mix.level;
    source.connect(gain);
    gain.connect(air || spatial);
    air?.connect(spatial);
    if (panner) spatial.connect(panner);
    const output = panner || spatial;
    const target = speech ? this.dialogue : category === "announcer" ? dsp?.announcerInput :
      dry ? dsp?.sfxTactical : this.sfx;
    output.connect(target || this.master || ctx.destination);
    if (send) {
      send.gain.value = .25 + .75*Math.min(1, mix.distance/65);
      output.connect(send);
      send.connect(dsp.sfxReverbSend);
    }
    const voice = {source, gain, spatial, panner, air, send, point, beam, important, category, priority};
    this.voices.add(voice);
    source.onended = () => {
      this.voices.delete(voice);
      for (const node of [source, gain, spatial, panner, air, send]) node?.disconnect();
      if (this.spoken?.voice === voice) this.flushSpeech();
      if (this.fieldSpeech?.voice === voice) this.flushSpeech(true);
      if (this.announcing === voice) this.flushOperator();
    };
    if (loop) source.start(now, offset);
    else source.start(now, offset, duration*rate);
    return voice;
  }
  duckMusic(depth, hold) {
    const now = this.ctx.currentTime, param = this.duck?.gain;
    setLevel(param, depth, now, .022);
    param?.setTargetAtTime?.(1, now+hold, .12);
  }
  flushSpeech(field = false) {
    const key = field ? "pendingFieldSpeech" : "pendingSpeech";
    const queued = this[key];
    if (!queued) return;
    const now = this.ctx.currentTime;
    if (now > queued.expiresAt) { this[key] = null; return; }
    const current = field ? this.fieldSpeech : this.spoken;
    if (this.voices.has(current?.voice)) {
      // Let short takes finish. Share a long equal-priority cut-in after its opening accent.
      if (queued.priority < 5 || queued.priority !== current.priority ||
          current.endsAt <= queued.expiresAt || now - current.started < .42) return;
      // A pilot can move out of earshot while waiting for another field line.
      if (field && !this.canHearFieldVoice(queued.actor)) { this[key] = null; return; }
      this.release(current.voice);
    }
    this[key] = null;
    this.speak(queued.actor, queued.cue, {...queued.opts,priority:queued.priority});
  }
  speak(actor, cueOrCandidates, opts = {}) {
    if (!actor || !cueOrCandidates || !this.ctx || this.hidden || this.paused || this.settings.dialogue === 0) return;
    const id = actor.def.character_id;
    const bank = opts.bank ?? this.fighterBanks.get(id === "yura" ? "moon" : id);
    if (!bank) return;
    const candidates = Array.isArray(cueOrCandidates) ? cueOrCandidates : candidatesForLine(cueOrCandidates);
    const available = availableLines(candidates, bank.index);
    if (!available.length) return;
    const now = this.ctx.currentTime, intent = candidates[0], priority = opts.priority ?? linePriority(intent);
    const last = this.actorVoices.get(actor), cue = available.find(name => name !== last?.cue) ?? available[0];
    if ((last?.intent === intent || last?.cue === cue) && now-last.time < (priority <= 2 ? 3 : 1)) return;
    if (opts.follows && last?.cue!==opts.follows) return;
    if (last && priority <= 2 && now-last.time < 1.12 && !opts.follows) return;
    const field = this.inBattle && !this.localSlots.has(actor.slot);
    const current = field ? this.fieldSpeech : this.spoken;
    if (field) {
      const reaction = ["hurt","down","block","pinch"].includes(intent);
      if (!opts.follows && current && priority < 4 && now-current.started < (reaction ? 4 : 2.4)) return;
      if (!this.canHearFieldVoice(actor)) return;
    }
    if (this.voices.has(current?.voice) && current.priority >= priority && !(opts.follows && current.actor===actor)) {
      const localWins = priority >= 5 && current.priority === priority && this.localSlots.has(actor.slot) &&
        !this.localSlots.has(current.actor.slot);
      if (!localWins) {
        const key = field ? "pendingFieldSpeech" : "pendingSpeech";
        const queued = this[key];
        if (priority >= (field ? 5 : 4) && current.actor !== actor && (!queued || queued.expiresAt <= now || queued.priority < priority))
          this[key] = {actor, cue:candidates, priority, opts, expiresAt:now+.65};
        return;
      }
    }
    if (current) this.release(current.voice);
    const voice = this.play("vo_"+cue, 0, opts.volume ?? .98, 1, {bank, speech:true, important:true, priority,
      category:field ? "fieldDialogue" : "dialogue", point:field ? actor.pos : undefined});
    if (!voice) return;
    const duration = bank.index["vo_"+cue][1];
    if (!this.inBattle) {
      const presence = this.settings.dialogue ?? .9;
      if (this.dsp) this.dsp.duckForVoice(presence, duration);
      else {
        setLevel(this.voiceDuck?.gain, 1-.18*presence, now, .035);
        this.voiceDuck?.gain.setTargetAtTime?.(1, now+duration, .11);
      }
    }
    const line = {actor, voice, priority, started:now, endsAt:now+duration};
    if (field) this.fieldSpeech = line;
    else {
      this.spoken = line;
      const background=this.fieldSpeech?.voice;
      if (this.voices.has(background)) this.positionVoice(background,this.mixAt(background.point,background.category));
    }
    this.actorVoices.set(actor, {intent, cue, time:now});
    return voice;
  }
  eventSpeech(e) {
    const bank=this.fighterBanks.get("skill-calls"), a=e.a, m=e.move;
    const localSkill=this.inBattle && this.localSlots.has(a?.slot) && (e.type==="skillCall" ||
      (e.type==="moveRelease" && ["charge_shot","sub_shot","special_shot","special_melee"].includes(m?.move_id)));
    if (bank) {
      let cue;
      if (e.type==="skillCall") cue=e.cue;
      else if (e.type==="ultimate" && a?.def.character_id==="knight_x") cue="mareelTide";
      else if (e.type==="dash" && e.frostSprint) cue="snowInhale";
      else if (e.type==="wardImpact" && m?.variant==="courtWard") {
        if (!e.firstMirror) return;
        cue="courtReturn";
      } else if (e.type==="moveRelease") {
        if (m.variant==="courtWard" || bank.index["vo_"+openingSkillCall(m)]) return;
        if (m.variant==="giltRay" && !m.ultimateName) {
          const count=(this.courtShots.get(a) ?? 0)+1;
          this.courtShots.set(a,count);
          if (count%4===0) cue="courtRay";
        }
      }
      if (cue && bank.index["vo_"+cue]) {
        const options=localSkill ? {bank,priority:3} : {bank};
        if (cue==="mareelTide") options.priority=5;
        if (cue==="courtReturn") options.priority=3;
        if (cue==="snowInhale") Object.assign(options,{priority:0,volume:.42});
        if (cue==="maskAside") Object.assign(options,{follows:"maskGasp",priority:1,volume:.78});
        this.speak(a,[cue],options);
        return;
      }
    }
    const lines=fighterLineCandidates(e);
    if (lines.length) this.speak(a,lines,localSkill ? {priority:3} : undefined);
  }
  event(e, camera) {
    if (this.paused || this.hidden || this.settings.master === 0 || !this.ctx) return;
    const m = e.move, a = e.a;
    const location = e.impactPos || e.pos;
    if (camera) this.listeners=Array.isArray(camera) ? camera : [camera];
    const {pan,level}=earMix(location,this.listeners);
    if (e.type === "cancelSnap" && a.charge >= 12 && a.charge < CHARGE_TICKS) {
      this.cancelledCharge.add(a);
      this.updateSustain(a, "charge_loop", false);
    }
    const hud = hudCues[e.type];
    const teamHeard = e.type === "allyDown" ? this.hudSlots.has(a?.slot) :
      teamCues.has(e.type) && [...this.hudSlots].some(slot => slot % 2 === e.team);
    const heard = teamCues.has(e.type) ? teamHeard : globalCues.has(e.type) || this.hudSlots.has(a?.slot);
    if (hud && heard) {
      this.tacticalCue(hud, {priority:globalCues.has(e.type) || teamHeard ? 4 : 2});
      if (operatorEvents.has(e.type)) this.operatorCue(hud);
      else if (e.type === "awaken") this.operatorCue("ex_burst");
      else if (e.type === "countdownTick") this.operatorCue("count_"+e.remainingSeconds, {priority:2, expires:.75});
      else if (e.type === "matchEnd") this.operatorCue(e.doubleKO ? "double_ko" : "game_set", {priority:6, terminal:true});
    }
    if (e.type === "doubleKO") this.operatorCue("double_ko", {priority:5});
    if (e.type === "ko") {
      this.tacticalCue("ko_sub_drop", {pan, level, category:"impact", priority:5});
      this.dsp?.koVacuum();
    }
    if ((e.type === "lowCost" || e.type === "hurryUp") && !this.climax) {
      this.climax = true;
      this.dsp?.setClimax(true);
      this.tacticalCue("stage_climax_sting", {priority:4});
    }
    const owner = e.attacker || a;
    const localAttack = this.inBattle && m && this.localSlots.has(owner?.slot);
    if (localAttack && e.type === "moveRelease") this.localAttackUntil = this.ctx.currentTime + .5;
    if (!hud || heard || e.type === "awaken" || e.type === "ultimate") {
      this.eventSpeech(e);
    }
    if (e.type === "counter" && e.victim?.hp) this.speak(e.victim,"hurt");
    if (!a?.def || this.settings.sfx === 0) return;
    const impact = ["hit","counter","ko","wardImpact","shieldBlock","bladeClash"].includes(e.type);
    const play=(name,stereo,volume,rate,opts)=>this.play(name,stereo,volume,rate,{
      point:location, ...(impact ? {category:"impact"} : {}), ...opts,
      priority:(opts?.priority ?? (opts?.important ? 3 : 1)) + (localAttack ? 1 : 0),
    });
    const rig = m?.audioForm || owner.def.character_id;
    const bank = this.fighterBanks.get(rig);
    const native = (cue, volume, rate, opts={}) => {
      if (!bank?.index[cue]) return false;
      play(cue,pan,volume,rate,{bank,...opts});
      return true;
    };
    if(e.type==="bladeClash") {
      play("metal",pan,.95,1.28,{important:true});play("guard",pan,.32,.88);return;
    }
    const moon = this.fighterBanks.get("moon");
    if (e.type==="tracer" && m?.variant==="mirrorReturn") {
      play("energy",pan,.82,1.18);
      return;
    }
    if (e.type==="frostBloom") {
      play("crystal",pan,.80,.82);
      return;
    }
    if (e.type==="gravityCollapse") {
      play("heavy",pan,.84,.64);
      return;
    }
    if (a.def.character_id==="yura" && moon) {
      const effect=moonEffect(e);
      if (effect) {
        if (e.type === "fire" && this.lastShot.get(a) === e.frame) return;
        if (e.type === "fire") this.lastShot.set(a,e.frame);
        const turn = e.type === "moonTurn";
        play(effect,pan,turn ? .50 : .84,(turn ? 1.23 : 1)+.045*Math.sin(e.frame+a.slot),{bank:moon});
        return;
      }
    }
    if (e.type==="sayaSeat" && a.def.character_id==="rin") {
      play("metal",pan,.34,1.62,{limit:.068});
      return;
    }
    if (e.type === "moveRelease") return;
    if (m && a.def.character_id==="suzune") {
      if (m.variant==="resonanceDome" && !m.ultimateName) {
        if (e.type==="active") return;
        if (e.type==="maskBreak") {
          play("guitar_minor",pan,.94,.84);
          play("guitar_finish",pan,.59,1.07);
          return;
        }
      }
      if (e.type==="stageBeat") {
        play(["guitar_maj7","guitar_am7","guitar_dm7","guitar_g6"][e.beat],pan,.69);
        return;
      }
      if (e.type==="fire" || e.type==="active" || e.type==="wave") {
        if (this.lastShot.get(a)===e.frame) return;
        this.lastShot.set(a,e.frame);
        const sounds={main_shot:"guitar_pick",charge_shot:"guitar_minor",sub_shot:"guitar_harmonic",
          special_shot:"guitar_up",melee:"guitar_mute",melee_2:"guitar_up",melee_3:"guitar_finish",special_melee:"guitar_finish"};
        play(sounds[m.move_id],pan,.87);
        return;
      }
    }
    // Authored chain tones rise by stage. Per-hit detuning can invert adjacent notes.
    const chainContact=e.delivery==="contact" && m?.chainLength;
    const variation = chainContact ? 1 : 1 + .035*Math.sin(e.frame*2.1 + a.slot);
    if (e.type === "hit" || e.type === "counter") {
      const victim = e.victim || a;
      const accent = impactAccent(e, e.frame-(this.lastImpact.get(victim) ?? -Infinity));
      if (!accent) return;
      this.lastImpact.set(victim,e.frame);
      const layer = e.type === "counter" ? "counter" : e.kind === "armor" || e.kind === "guard" ? "guard" :
        e.kind === "knockdown" ? "down" : e.kind === "heavy" ? "heavy" : "light";
      const combo = Math.max(0, (e.comboHits ?? victim.combo ?? 1) - 1);
      this.tacticalCue("hit_confirm_"+layer, {pan, level, volume:.32+.22*accent,
        rate:1+Math.min(.25, combo*.035), category:"impact", priority:3});
      let cue = "shot_hit";
      if (e.type === "counter") cue = "counter";
      else if (e.kind === "knockdown" || (e.kind === "heavy" && e.delivery === "shot")) cue = "heavy";
      else if (e.kind === "armor") cue = "armor";
      else if (e.delivery === "contact" && e.attacker.def.character_id!=="suzune") {
        if (e.attacker.form) cue = "punch";
        else cue = e.attacker.def.character_id === "mecha_s" ? "whip_hit" : "metal";
      }
      if (accent * level >= .55) this.duckMusic(accent === 1 ? .48 : .65, accent === 1 ? .15 : .08);
      if (isFireCutImpact(e)) {
        const edge={important:true,limit:.09};
        if (!native("fx_hit",.76,1.16,edge)) play("metal",pan,.76,1.16,edge);
        play("heavy",pan,.66,.82,{important:true,limit:.21});
        return;
      }
      if (m?.variant === "meteorKick" && e.kind === "knockdown") {
        native("fx_hit", .52, variation, {important:true});
        play("punch",pan,.83,1.04,{important:true});
        if (!native("fx_heavy",.76,.84,{important:true})) play("heavy",pan,.77,.84,{important:true});
        return;
      }
      if (e.kind!=="armor" && e.type==="hit") {
        if (e.impactProfile==="blast") {
          if (!native("fx_hit",.70,1.16,{limit:.08})) play("metal",pan,.55,1.16,{limit:.08});
          play("heavy",pan,.98,.75,{important:true,limit:.24});
          return;
        }
        if (e.impactProfile==="drive") {
          if (!native("fx_hit",.67,1.12,{limit:.11})) play("shot_hit",pan,.66,1.14,{limit:.11});
          play("punch",pan,.65,.88,{important:true,limit:.16});
          return;
        }
        if (e.impactProfile==="pulse") {
          play("energy",pan,.54,.83,{limit:.17});
          play("punch",pan,.53,.82,{limit:.14});
          return;
        }
        if (e.impactProfile==="smash") {
          if (!native("fx_hit",.58,.95,{limit:.12})) play("punch",pan,.59,.95,{limit:.12});
          play("heavy",pan,.81,.84,{important:true,limit:.19});
          return;
        }
      }
      const stroke=e.delivery==="contact" ? contactStroke(m) : null;
      const stagePitch=stroke ? 1+.045*Math.min(4,bladeBeat(m)) : 1;
      const pitch=stagePitch*(stroke==="slam" ? .81*variation : stroke==="thrust" ? 1.18*variation :
        stroke==="heavy" && cue==="metal" ? .90*variation : cue==="heavy" && e.kind==="heavy" ? 1.15*variation : cue==="armor" ? .78*variation : e.type==="counter" ? 1.08*variation : m?.variant==="twinRush" && e.kind!=="knockdown"
        ? variation*(m.rushHand>0 ? 1.21 : .96) : variation);
      const contact = e.delivery === "contact" || e.type === "counter";
      if(chainContact && e.kind==="knockdown"){
        if(!native("fx_hit",.76,pitch,{important:true}))play(e.attacker.form?"punch":"metal",pan,.58,pitch);
        if(!native("fx_heavy",.64,.81,{important:true}))play("heavy",pan,.66,.81,{important:true});
      } else if (e.type==="hit" && e.kind!=="armor" && e.impactProfile==="jab") {
        native("fx_hit",.63,pitch,{important:true,limit:.11});
        play("punch",pan,.69,pitch,{important:true,limit:.11,dry:true});
      } else if (e.type==="hit" && e.kind!=="armor" && (e.impactProfile==="heavy" || e.impactProfile==="slam")) {
        if (!native("fx_hit",.94,pitch,{important:true,limit:.12})) play("metal",pan,.84,pitch,{important:true,limit:.12});
        const slam=e.impactProfile==="slam";
        play("heavy",pan,slam ? .88 : .73,slam ? .74 : .89,{important:true,limit:slam ? .23 : .16});
      } else if (native("fx_hit", (contact ? .52 : .25)+.42*accent,pitch,{important:true})) {
        if (cue === "heavy" || cue === "armor" || cue === "counter" || stroke==="thrust" || !contact)
          play(cue,pan,.23+.23*accent,pitch);
      } else play(cue,pan,.48+.55*accent,pitch,{important:true});
      return;
    }
    if(e.type==="intervalGuard" || e.type==="wardImpact" || e.type==="shieldBlock") { this.tacticalCue("hit_confirm_guard", {pan,level,category:"impact"}); if(a.def.character_id!=="sylvie" || !native("fx_shield",.88,1)) play("guard",pan,e.melee?.96:.82,e.melee?.79:1.12); return; }
    if (e.type === "fire") {
      if (this.lastShot.get(a) === e.frame) return; // one muzzle accent per simultaneous volley
      this.lastShot.set(a,e.frame);
      if (m.variant === "roseSnipe") { play("sniper",pan,.95,variation,{important:true}); return; }
      if ((m.variant === "horizon" || m.radiantBlade) && native("fx_swing",.96,.83)) return;
      const cue = fireCue(m);
      const weight = cue==="vulcan" || m.funnel_count ? .52 : .83;
      const pitch = variation*(m.move_id === "charge_shot" ? .88 : 1);
      if (!native(shotTake(m,bank?.index || {}),weight,pitch)) play(cue,pan,weight,pitch);
      else if (["rocket","funnel","sniper"].includes(cue) || m.move_id === "charge_shot")
        play(cue,pan,.30,pitch);
      return;
    }
    if (e.type === "wall") {
      if (!m.blast_ticks && e.frame - (this.lastWall.get(a) ?? -Infinity) >= 7) {
        this.lastWall.set(a, e.frame);
        play("wall_hit", pan, .36, variation);
      }
      return;
    }
    if (e.type === "wave") {
      const cue = m?.variant === "pressure" ? "pressure" : m?.blast_ticks ? "blast" : "shock";
      if (level > .45) this.duckMusic(cue === "shock" ? .65 : .40, cue === "shock" ? .09 : .22);
      if (native("fx_heavy",.78,.9)) play(cue,pan,.45,1);
      else play(cue,pan,.97,1,{important:true});
      return;
    }
    if (e.type === "active") {
      if (m.variant==="sailWhip") { play("whip",pan,.73,variation); return; }
      if (a.def.character_id==="sylvie") {
        const cue=m.variant==="phantomLight" ? "fx_phantom" : m.variant==="mirageBird" ? "fx_bird" : m.move_id.startsWith("melee") ? "fx_flame" : null;
        if(cue && native(cue,.9,variation))return;
      }
      if (m.variant === "meteorKick") { play("thrust",pan,.90,.88); return; }
      if (m.variant === "meridianSync" && native("fx_phase",.84,1)) return;
      if (m.variant === "mepe" && native("fx_phase",.84,1)) return;
      if (m.variant === "saberSpin" && native("fx_swing",.9,1.06)) return;
      if (m.variant === "flameRush" && native("fx_flame",.94,variation)) return;
      if (m.variant === "bindRay" || m.variant === "arrayRay") {
        if (!native("fx_beam",.74,1.16,{limit:.34})) play("beam",pan,.58,1.28,{limit:.34});
        return;
      }
      if (m.is_beam) {
        const sustain = {beam:{actor:a,move:m},limit:m.active_ticks/60};
        if (!native("fx_beam",.90,1,sustain)) {
          native("fx_shot",.74,variation);
          play("beam",pan,.54,m.beam_count>1 ? 1.14 : 1,sustain);
        }
        return;
      }
      if ((contactMove(m) || m.variant === "satelliteCut") && !m.counter_stun_ticks) {
        const stroke = m.chainStep ?? ({melee_2:2,melee_3:3}[m.move_id] || 1);
        const pitch = m.meleeBranch === "finish" || m.move_id === "melee_3" ? .84 : stroke%2 ? 1.05 : .94;
        if (native("fx_swing",.82,variation*pitch)) return;
      }
      if (m.variant === "courtWard") { play("guard",pan,.77,.94); return; }
      if (m.variant === "pressure") return; // the actual wave owns its sound
      if (m.variant === "satelliteCut") play("swish",pan,.84,.87);
      else if (m.funnel_count) play("funnel",pan,.64);
      else if (m.counter_stun_ticks) play("guard",pan,.62);
      else if (m.rush_distance_m || m.travel?.approach) play("thrust",pan,.80);
      else if (m.directional_dash) play("step",pan,.56,variation);
      else if (contactMove(m)) play(a.def.character_id==="mecha_s"&&!a.form?"whip":"swish",pan,.65,variation);
      return;
    }
    if (e.type === "land") {
      const down = !!a.down;
      play("land",pan,down ? .86 : e.heavy ? .68 : .34,variation * (down ? .68 : e.heavy ? .82 : 1));
      return;
    }
    const cues = {dash:"boost",step:"step",inertiaJump:"jump",warp:"warp",awaken:"awaken",
      ultimate:"pressure",form:"form",ko:"ko",respawn:"respawn"};
    const cue = cues[e.type];
    if (cue) play(cue,pan,.8,e.type === "form" && !a.form ? .79 : variation);
  }
}
