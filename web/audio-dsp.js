// All synthesis uses private, stage-seeded generators, independent of the match clock and RNG.
const profiles = {
  cloud_harvest: [.30, .10, 0], tidal_lock: [.42, .15, 1],
  dune_array: [.28, .11, 2], verdant_vault: [.36, .13, 3],
  polar_dock: [.54, .18, 4], solar_kiln: [.48, .16, 5],
  prism_relay: [.62, .21, 6], lunar_velodrome: [.72, .24, 7],
};

export function setLevel(param, value, now, duration = .025) {
  if (!param) return;
  param.cancelScheduledValues?.(now);
  if (param.setTargetAtTime) param.setTargetAtTime(value, now, duration / 3);
  else param.value = value;
}

export function distanceCutoffHz(distance) {
  const t = Math.min(1, Math.max(0, (distance - 8) / 57));
  return 18000 - 15200 * t * t * (3 - 2*t);
}

const caps = { ui: 2, tactical: 4, announcer: 1, dialogue: 1, fieldDialogue: 1, impact: 5, weapon: 9, sustain: 6 };
export function reserveVoice(voices, category, priority, release) {
  let count = 0, weakest;
  for (const voice of voices) {
    if (voice.category !== category) continue;
    count++;
    if (!weakest || voice.priority < weakest.priority) weakest = voice;
  }
  if (count >= caps[category]) {
    if (weakest.priority > priority || (category === "sustain" && weakest.priority === priority)) return false;
    release(weakest);
  }
  // Background speech borrows a slot and yields it when the mix is full.
  if (voices.size >= 28 && category !== "fieldDialogue") {
    for (const voice of voices) if (voice.category === "fieldDialogue") { release(voice); break; }
  }
  return voices.size < 28;
}

function noise(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
}

function impulse(ctx, [seconds, , id]) {
  const sr = ctx.sampleRate || 44100, n = Math.floor(sr * seconds);
  const buffer = ctx.createBuffer(2, n, sr);
  const decay = Math.exp(-7 / n), indoor = id >= 4;
  for (let ch = 0; ch < 2; ch++) {
    const samples = buffer.getChannelData(ch), random = noise(931 + 97*id + ch);
    let envelope = indoor ? .06 : .034, smooth = 0;
    for (let i = 0; i < n; i++) {
      smooth = .67*smooth + .33*random();
      samples[i] = smooth * envelope;
      envelope *= decay;
    }
    // The repeating reflections in enclosed arenas give the tail a pitched slap.
    const delay = Math.floor(sr * ((indoor ? .034 : .012) + id*.0011 + ch*.0017));
    let level = .8;
    for (let i = delay; i < n; i += delay) {
      samples[i] += level;
      level *= indoor ? -.64 : .32;
    }
  }
  return buffer;
}

function ambienceBuffer(ctx, id) {
  const sr = 12000, n = sr * 2, buf = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const samples = buf.getChannelData(ch), random = noise(503 + 13*id + ch);
    let wind = 0, peak = 0;
    for (let i = 0; i < n; i++) {
      const phase = 2*Math.PI*i/n;
      wind += (.034 + id*.005) * (random() - wind);
      const breeze = wind * (1.5 + .8*Math.cos(phase + ch));
      const hum = id < 4 ? 0 : .32*Math.sin(phase*(90 + id*9) + ch*.4);
      samples[i] = (breeze + hum) * Math.min(1, i/120, (n-1-i)/120);
      peak = Math.max(peak, Math.abs(samples[i]));
    }
    for (let i = 0; i < n; i++) samples[i] /= peak;
  }
  return buf;
}

function chain(...nodes) {
  let prev;
  for (const node of nodes) if (node) {
    prev?.connect(node);
    prev = node;
  }
}

export function createDspGraph(ctx, master, settings = {}) {
  const gain = (value = 1) => {
    const node = ctx?.createGain?.();
    if (node) node.gain.value = value;
    return node;
  };
  const filter = (type, hz, db = 0, q = .707) => {
    const node = ctx?.createBiquadFilter?.();
    if (!node) return;
    node.type = type;
    node.frequency.value = hz;
    node.gain.value = db;
    node.Q.value = q;
    return node;
  };
  const graph = {
    musicGain: gain(settings.music ?? .4), musicLowpass: filter("lowpass", 20000),
    musicVoiceScoop: filter("peaking", 2400, 0, .9), musicClimaxShelf: filter("highshelf", 4500),
    musicDuck: gain(), musicVoiceDuck: gain(),
    sfxDirect: gain(), sfxBusGain: gain(settings.sfx ?? .75), sfxTactical: gain(settings.sfx ?? .75),
    sfxReverbSend: gain(), arenaConvolver: ctx?.createConvolver?.(), sfxReverbReturn: gain(0),
    dialoguePresence: filter("highshelf", 3200, 2), dialogueComp: ctx?.createDynamicsCompressor?.(),
    dialogueGain: gain(settings.dialogue ?? .9),
    announcerBand: filter("highpass", 180), announcerPresence: filter("peaking", 2800, 3),
    announcerGain: gain(settings.announcer ?? .85), ambienceGain: gain(0),
  };
  const g = graph;
  chain(g.musicGain, g.musicLowpass, g.musicVoiceScoop, g.musicClimaxShelf, g.musicDuck, g.musicVoiceDuck, master);
  chain(g.sfxDirect, g.sfxBusGain, master);
  chain(g.sfxTactical, master);
  if (g.arenaConvolver && ctx.createBuffer) chain(g.sfxReverbSend, g.arenaConvolver, g.sfxReverbReturn, master);
  if (g.dialogueComp) for (const [key, value] of Object.entries({threshold:-18, knee:8, ratio:3, attack:.004, release:.11}))
    g.dialogueComp[key].value = value;
  chain(g.dialoguePresence, g.dialogueComp, g.dialogueGain, master);
  chain(g.announcerBand, g.announcerPresence, g.announcerGain, master);
  chain(g.ambienceGain, master);
  g.dialogueInput = g.dialoguePresence || g.dialogueComp || g.dialogueGain;
  g.announcerInput = g.announcerBand || g.announcerPresence || g.announcerGain;

  const irCache = new Map(), beds = new Map(), speech = new Map();
  let bed, stage, active = false, climax = false;
  function ambienceLevel() {
    if (g.ambienceGain) setLevel(g.ambienceGain.gain, active ? .052*(settings.sfx ?? .75) : 0, ctx.currentTime, .08);
  }
  function setAmbience(on) {
    active = !!(on && stage);
    if (active && !bed && ctx?.createBuffer && ctx.createBufferSource && g.ambienceGain) {
      if (!beds.has(stage)) beds.set(stage, ambienceBuffer(ctx, profiles[stage][2]));
      bed = ctx.createBufferSource();
      bed.buffer = beds.get(stage);
      bed.loop = true;
      bed.connect(g.ambienceGain);
      bed.start(ctx.currentTime);
    } else if (!active && bed) {
      const ending = bed;
      ending.onended = () => ending.disconnect();
      ending.stop(ctx.currentTime + .085);
      bed = null;
    }
    ambienceLevel();
  }
  function setStage(id) {
    if (stage === id) return;
    setAmbience(false);
    stage = profiles[id] ? id : null;
    if (stage && g.arenaConvolver && ctx.createBuffer) {
      if (!irCache.has(id)) irCache.set(id, impulse(ctx, profiles[id]));
      g.arenaConvolver.buffer = irCache.get(id);
    }
    updateLevels();
  }
  function updateLevels() {
    const now = ctx?.currentTime ?? 0;
    for (const [node, value] of [[g.musicGain, settings.music ?? .4], [g.sfxBusGain, settings.sfx ?? .75],
      [g.sfxTactical, settings.sfx ?? .75], [g.dialogueGain, settings.dialogue ?? .9],
      [g.announcerGain, settings.announcer ?? .85], [g.sfxReverbReturn, (profiles[stage]?.[1] || 0)*(settings.sfx ?? .75)]])
      setLevel(node?.gain, value, now);
    ambienceLevel();
  }
  function duckForVoice(presence, duration, channel = "dialogue") {
    const now = ctx?.currentTime ?? 0;
    speech.set(channel, { presence, end: now + duration });
    const layers = [...speech.values()].filter(v => v.end > now);
    for (const [param, base, depth] of [[g.musicVoiceScoop?.gain, 0, 5.5], [g.musicVoiceDuck?.gain, 1, .18]]) {
      const target = at => base - depth * Math.max(0, ...layers.filter(v => v.end > at).map(v => v.presence));
      setLevel(param, target(now), now, .035);
      for (const {end} of layers.sort((a,b) => a.end-b.end)) param?.setTargetAtTime?.(target(end), end, .11);
    }
  }
  function setClimax(isClimax) {
    if (climax === isClimax) return;
    climax = isClimax;
    setLevel(g.musicClimaxShelf?.gain, climax ? 1.8 : 0, ctx?.currentTime ?? 0, .2);
  }
  function koVacuum() {
    const now = ctx?.currentTime ?? 0, param = g.musicLowpass?.frequency;
    setLevel(param, 650, now, .035);
    param?.setTargetAtTime?.(20000, now + .18, .085);
  }
  function clearEnvelopes(keepImpact) {
    speech.clear();
    duckForVoice(0, 0);
    if (keepImpact) return;
    setLevel(g.musicLowpass?.frequency, 20000, ctx?.currentTime ?? 0);
    setLevel(g.musicDuck?.gain, 1, ctx?.currentTime ?? 0);
  }
  return Object.assign(g, { setStage, setAmbience, updateLevels, duckForVoice, koVacuum, setClimax, clearEnvelopes });
}
