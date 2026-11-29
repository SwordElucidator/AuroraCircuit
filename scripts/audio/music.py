"""Render the stage soundtrack with Python, NumPy and ffmpeg (no sample libraries)."""
import argparse
import subprocess
from functools import lru_cache
from pathlib import Path

import numpy as np

from score import SCORES

RATE = 32000
TAU = 2 * np.pi
OUT = Path(__file__).resolve().parents[2] / ".audio-masters/legacy"
MODES = {"minor": (0, 2, 3, 5, 7, 8, 10), "major": (0, 2, 4, 5, 7, 9, 11),
         "phrygian": (0, 1, 3, 5, 7, 8, 10)}
# Kick positions, backbeat, bass accents (sixteenths) and accompaniment.
GROOVES = {
    "lounge": ([0, 10], [4, 12], [0, 7, 10, 14], "keys"),
    "breaks": ([0, 3, 9, 10], [4, 12], [0, 3, 6, 9, 12, 14], "pluck"),
    "rock": ([0, 2, 8, 10, 15], [4, 12], [0, 2, 4, 6, 8, 10, 12, 14], "guitar"),
    "pop": ([0, 6, 8, 11], [4, 12], [0, 3, 6, 8, 11, 14], "guitar"),
    "garage": ([0, 7, 10], [4, 12], [0, 3, 7, 10, 13], "keys"),
    "desert": ([0, 3, 6, 10], [4, 12], [0, 3, 6, 10, 13], "pluck"),
    "halftime": ([0, 7, 13], [8], [0, 6, 10, 13], "glass"),
    "trance": ([0, 4, 8, 12], [4, 12], [2, 6, 10, 14], "pluck"),
    "race": ([0, 3, 10], [4, 12], [0, 2, 5, 8, 10, 13, 15], "guitar"),
}


def timebase(seconds):
    return np.arange(max(1, round(seconds * RATE))) / RATE


def band_noise(t, lo, hi, seed):
    generator = np.random.default_rng(seed)
    freq = np.fft.rfftfreq(len(t), 1 / RATE)
    shape = np.exp(-(freq / hi) ** 4) * (1 - np.exp(-(freq / lo) ** 4))
    noise = np.fft.irfft(np.fft.rfft(generator.standard_normal(len(t))) * shape, n=len(t))
    return noise / max(.01, noise.std())


def soften(x, t, attack, release):
    return x * np.minimum(1, t / attack) * np.minimum(1, (t[-1] - t) / release)


@lru_cache(maxsize=1024)
def instrument(name, midi, ms):
    t = timebase(ms / 1000)
    f = 440 * 2 ** ((midi - 69) / 12)
    p = TAU * f * t
    if name in ("bass", "guitar"):
        # Plucked string, pick transient, early loss of upper partials, amp saturation.
        body = sum(np.sin(h*p + .06*h) * np.exp(-t*(1.5 + h*2.8)) / h**.88
                   for h in range(1, 13))
        if name == "bass":
            wave = .62*np.sin(p) + .64*np.tanh(1.5*body) + .13*np.sin(2*p)*np.exp(-18*t)
        else:
            edge = np.sin(1.003*p) + .43*np.sin(2.006*p) + .24*np.sin(3.009*p)
            wave = np.tanh((body + .48*edge) * 2.4) * np.exp(-2.6*t)
        return soften(wave, t, .003, .023).astype("f")
    if name in ("keys", "mallet", "glass", "pluck"):
        mod, decay = {"keys": (1.01, 3.2), "mallet": (3.02, 5.6),
                      "glass": (2.71, 2.4), "pluck": (2.005, 5.2)}[name]
        wave = (np.sin(p + (1.9*np.exp(-t*9)+.12)*np.sin(mod*p)) +
                .35*np.sin(p*2.002)*np.exp(-t*3.4) + .14*np.sin(3*p+.4))
        wave *= .24 + .76*np.exp(-decay*t)
        return soften(wave, t, .005, .038).astype("f")
    if name == "pad":
        wave = sum(np.sin(h*p + .13*h) / h**1.45 +
                   .7*np.sin(h*p*1.0028 + .67*h) / h**1.45 for h in range(1, 8))
        return soften(wave*.58, t, .095, .11).astype("f")
    # Small pitch scoop and delayed vibrato make long topline notes sing.
    phase = p - TAU*f*.00062*(1-np.exp(-t*65)) + .28*np.sin(TAU*5.3*t)*np.minimum(t/.18, 1)
    harmonics = {"pulse": (1,.42,.33,.10,.12), "drive": (.92,.48,.40,.22,.20),
                 "ribbon": (1,.40,.18,.11,.06), "reed": (1,.13,.62,.10,.21),
                 "prism": (1,.32,.32,.18,.10), "octave": (.83,.73,.18,.30,.07)}[name]
    wave = sum(a*np.sin((h+1)*phase+.12*h) for h,a in enumerate(harmonics))
    wave += .2*np.sin(phase*1.003+.42) + .16*np.sin(2*phase*.998)
    return soften(np.tanh(wave*1.1), t, .011, .037).astype("f")


@lru_cache(maxsize=80)
def drum(name, tuning):
    length = {"kick": .32, "snare": .28, "hat": .11, "open": .32, "crash": 1.05, "tom": .27}[name]
    t = timebase(length)
    if name == "kick":
        wave = np.sin(TAU*((48+tuning)*t+3.3*(1-np.exp(-t*51))))*np.exp(-t*14)
        wave += .18*band_noise(t, 1400, 5800, 41+tuning)*np.exp(-t*130)
    elif name in ("snare", "tom"):
        body = np.sin(TAU*((165+tuning*2)*t+1.4*(1-np.exp(-t*46))))*np.exp(-26*t)
        snap = band_noise(t, 870, 7500, 54+tuning)*np.exp(-t*19)
        wave = .7*body + (.66 if name == "snare" else .11)*snap
    else:
        ring = sum(np.sin(TAU*f*t + 2.7*np.sin(TAU*(f*.816)*t)) for f in [3121,4109,5807])/3
        noise = band_noise(t, 4800, 12500, 68+tuning)
        decay = {"hat": 69, "open": 14, "crash": 4.4}[name]
        wave = (.44*noise+.35*ring)*np.exp(-t*decay)
    return soften(np.tanh(wave), t, .0015, .015).astype("f")


class Mix:
    def __init__(self, length):
        self.length = length
        self.bus = np.zeros((length + RATE*2, 2), dtype="f")

    def put(self, sec, sample, level, pan=0):
        start = round(sec*RATE)
        if start < 0 or start >= self.length:
            return
        end = start+len(sample)
        angle = (pan+1)*np.pi/4
        self.bus[start:end, 0] += sample*(level*np.cos(angle))
        self.bus[start:end, 1] += sample*(level*np.sin(angle))

    def loop(self):
        # Fold release tails over beat one rather than putting a fade/gap at the seam.
        tail = self.bus[self.length:]
        self.bus[:len(tail)] += tail
        return self.bus[:self.length]


def render(key, score, seed):
    beat = 60 / score.bpm
    bars = 24 if key == "menu" else 32
    count = round(beat*4*bars*RATE)
    rhythm, band, vocal = (Mix(count) for _ in range(3))
    kick, snare, bass, comp = GROOVES[score.band]
    scale = MODES[score.mode]
    rng = np.random.default_rng(seed)
    tuning = 2 + seed % 8
    menu = key == "menu"

    def pitch(degree):
        return score.tonic + 12*(degree//7) + scale[degree % 7]

    def note(bus, voice, degree, when, length, volume, pan=0):
        bus.put(when, instrument(voice, pitch(degree), round(length*1000)), volume, pan)

    for bar in range(bars):
        chorus = bar >= bars//2 if not menu else bar >= 16
        lift = bar >= bars-8
        stop = bar % 8 == 7
        start = bar*4*beat
        chord = int((score.hook_chords if chorus else score.verse_chords)[bar%8])
        chord_notes = [chord, chord+2, chord+4, chord+6]
        # Invert high chords into a shared register, keeping the bass on the root.
        voicing = sorted(d-7 if d >= 5 else d for d in chord_notes)
        def strike(name, step, volume, pan=0):
            when = start + step*beat/4
            if name in ("snare","hat"):
                when += .004
            rhythm.put(when, drum(name, tuning), volume, pan)
        for step in kick:
            if stop and step >= 12:
                continue
            strike("kick", step, .76 if step % 4 == 0 else .58)
        for step in snare:
            strike("snare", step, .49 if menu else .63, .045)
        if bar%4 == 2 and not menu:
            strike("snare", 15, .17, -.13)
        if stop:
            for k in [12,14,15]:
                strike("tom" if k == 14 else "snare", k, .22+(k-12)*.075, (k-13)*.22)
        if bar%8 == 0:
            strike("crash", 0, .24 if chorus else .16, -.38)
        for step in range(0,16,2):
            off = .34 if score.band in ("garage","lounge") and step%4 else 0
            strike("open" if step == 14 or (chorus and step == 6) else "hat",
                   step+off, (.20 if step%4 else .125)*rng.uniform(.86,1.05), .38)
            if score.band in ("breaks","race","garage") and step in (6,12):
                strike("hat", step+1, .09, -.35)
        for i,step in enumerate(bass):
            deg = chord-14 + (7 if i == len(bass)-1 and bar%2 == 0 else 0)
            if deg > -10 and pitch(deg) > 55:
                deg -= 7
            if i == len(bass)-2 and bar%2:
                deg += 4
            until = bass[i+1] if i+1 < len(bass) else 16
            note(band,"bass",deg,start+step*beat/4,(until-step)*beat*.21,.48 if i==0 else .39)
        if not (bar%8 == 7 and not chorus):
            for i,d in enumerate(voicing):
                note(band,"pad",d,start+i*.009,beat*3.98,.115 if chorus else .077,(-1)**i*.55)
        if comp == "guitar":
            for step in ([0,3,6,8,11,14] if score.band == "pop" else [0,2,4,6,8,10,12,14]):
                hold = (1.45 if step in (0,8) and chorus else .75)*beat/2
                for d,pan in [(chord-7,-.70),(chord-3,.66)]:
                    note(band,comp,d,start+step*beat/4+(pan>0)*.009,hold,.25 if chorus else .17,pan)
        else:
            for step in ([2,7,10,14] if score.band == "garage" else [2,6,10,14]):
                for i,d in enumerate(voicing[:3]):
                    note(band,comp,d,start+step*beat/4+i*.007,beat*.38,.10, -.48+i*.24)
        arp = [0,2,1,3,2,1,3,2] if score.band in ("trance","breaks","lounge") else [2,1,3,0]
        if score.band != "rock" or lift:
            for i,idx in enumerate(arp):
                note(band,"pluck",chord_notes[idx],start+beat*4*i/len(arp)+.012,beat*.40,
                     .095 if chorus else .067, -.6 if i%2 else .62)
        pattern = (score.hook if chorus else score.verse).split()[bar%8]
        assert len(pattern) == 8, (key,pattern)
        for i,n in enumerate(pattern):
            if n in ".-":
                continue
            d = int(n, 16)
            end = i+1
            while end < 8 and pattern[end] == "-":
                end += 1
            when = start+i*beat/2 + .006
            length = (end-i)*beat*.49
            note(vocal,score.lead,d,when,length,.54 if chorus else .43, -.05)
            if lift and (i == 0 or end-i >= 2):
                note(vocal,"ribbon" if score.lead != "ribbon" else "keys",d-2,
                     when+.014,length,.19,.32)
    dry = rhythm.loop()
    backing = band.loop()
    lead = vocal.loop()
    positions = (np.arange(count)/RATE/beat) % 1
    backing *= (1-.20*np.exp(-positions*7))[:,None]
    dry += backing + lead
    for beats,gain in ((.75,.16),(1.5,.072),(2.25,.032)):
        dry += gain*np.roll(lead[:,::-1], round(beats*beat*RATE), axis=0)
    # Short room reflections and parallel soft saturation; match integrated energy between maps.
    dry += .065*np.roll(backing[:,::-1],round(.039*RATE),axis=0)
    dry = np.tanh(dry*1.35)
    dry *= min(.90/np.max(np.abs(dry)), .216/np.sqrt(np.mean(dry**2)))
    pcm = (dry*32767).astype("<i2").tobytes()
    subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-f","s16le","-ar",str(RATE),
                    "-ac","2","-i","pipe:0","-c:a","libmp3lame","-b:a","128k",
                    "-metadata","title="+score.title,str(OUT/(key+".mp3"))],input=pcm,check=True)
    print(f"{key}  {score.title}  {score.bpm} BPM  {count/RATE:.2f}s",flush=True)
    instrument.cache_clear()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tracks", nargs="*", help="stage IDs; default renders the entire score")
    args = parser.parse_args()
    OUT.mkdir(exist_ok=True, parents=True)
    for index, (name, song) in enumerate(SCORES.items()):
        if not args.tracks or name in args.tracks:
            render(name, song, index+1)
