"""Make game-ready loop edits and an indexed stereo sound bank from the cached studio takes."""
import argparse
import json
import re
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

from interactive_bgm import TEMPOS as INTERACTIVE_TEMPOS
from guitar import guitar_cues
from studio import CUES, MASTERS, ROOT

OUT = ROOT / "assets/audio"
RATE = 44100
# Measured from the performed downbeats in these takes.
TEMPO = {"menu":122,"solar_kiln":165,"lunar_velodrome":176,"cloud_harvest":156,
         "tidal_lock":158,"verdant_vault":138,"dune_array":150,"polar_dock":144,"prism_relay":162,
         **INTERACTIVE_TEMPOS}


def read_take(kind, name):
    raw = subprocess.check_output(["ffmpeg","-v","error","-i",str(MASTERS/kind/(name+".mp3")),
                                   "-ar",str(RATE),"-ac","2","-f","f32le","-"])
    pcm = np.frombuffer(raw, "<f4").reshape(-1,2).copy()
    if not np.isfinite(pcm).all() or np.max(np.abs(pcm)) < .01:
        raise ValueError("Invalid studio take: "+name)
    return pcm


def block_rms(pcm, step):
    blocks = pcm[:len(pcm)//step*step].reshape(-1,step,2)
    return np.sqrt((blocks**2).mean(axis=(1,2)))


def write_bank(directory):
    index, cursor = {}, 0
    with wave.open(str(directory/"combat.wav"),"wb") as bank:
        bank.setparams((2,2,RATE,0,"NONE","not compressed"))
        for name in CUES:
            x = read_take("sfx",name)
            hop = 88
            energy = block_rms(x,hop)
            audible = np.flatnonzero(energy > max(.0012,energy.max()*.032))
            lo = max(0, int(audible[0]-2)*hop)
            hi = min(len(x), int(audible[-1]+20)*hop)
            x = x[lo:hi]
            # Keep rapid-fire and navigation transients short enough to articulate repeated input.
            cap = {"vulcan":.13,"ui_focus":.095,"ui_select":.19,"land":.29}.get(name)
            if cap:
                x = x[:round(cap*RATE)]
            # Level by the loudest 10-ms blocks, leaving headroom for simultaneous attacks.
            active = block_rms(x,441)
            gain = min(.91 / np.max(np.abs(x)), .37 / max(.02,np.percentile(active,90)), 5)
            x *= gain
            x[:32] *= np.linspace(0,1,32)[:,None]
            tail = min(len(x)//4, round(RATE*(.019 if cap else .007)))
            x[-tail:] *= np.linspace(1,0,tail)[:,None]
            index[name] = [cursor/RATE,len(x)/RATE]
            gap = RATE//40
            bank.writeframes((x*32767).astype("<i2").tobytes()+bytes(4*gap))
            cursor += len(x)+gap
        for name, pcm in guitar_cues(RATE):
            index[name] = [cursor/RATE, len(pcm)/RATE]
            bank.writeframes(pcm.tobytes()+bytes(4*gap))
            cursor += len(pcm)+gap
    (directory/"combat.json").write_text(json.dumps(index, indent=2)+"\n")


def bar_candidates(x, bpm, name):
    """Rank whole-bar edits by the surrounding harmony, bass and stereo energy."""
    hop, width = 220, 4096
    mono = x.mean(axis=1)[::4]
    frames = np.lib.stride_tricks.sliding_window_view(mono, width//4)[::hop//4]
    power = abs(np.fft.rfft(frames * np.hanning(width//4)))**2
    edges = (2, 8, 20, 50, 130, 320, power.shape[1])  # first band is 22–86 Hz
    bands = np.stack([power[:, a:b].sum(axis=1) for a, b in zip(edges, edges[1:])], axis=1)
    bands = 10*np.log10(1e-4 + bands)
    level = 20*np.log10(.0001 + block_rms(x, hop))
    onset = np.maximum(0, np.diff(bands, axis=0, prepend=bands[:1])).mean(axis=1)
    beat = 60*RATE/(bpm*hop)
    # Estimate performed tempo from repeated onsets several beats apart. This only
    # moves edit markers; no resampling or time stretching is applied to the music.
    lags = np.arange(0, round(8.6*beat)+2)
    pulse = onset-onset.mean()
    corr = np.array([np.mean(pulse[k:]*pulse[:len(pulse)-k]) for k in lags])
    trials = np.linspace(.95*beat, 1.05*beat, 151)
    support = sum(np.interp(n*trials, lags, corr) for n in (1, 2, 4, 8))
    beat = trials[np.argmax(support)]
    bar = 4*beat*hop
    # Onset features are centred STFTs. Keep the grid phase close to the opening
    # beat and let the phase search below accommodate small performance variations.
    offsets = np.arange(-round(.14*beat), round(.14*beat)+1)
    beats = np.arange(1, min(32, int(len(onset)/beat)-1))*beat
    indices = np.rint(beats[:, None]+offsets-width/(2*hop)).astype(int)
    phase = offsets[np.argmax(onset[indices].mean(axis=0))]*hop
    wide = name in ("menu", "cloud_harvest_vocal")
    first_bars = [2] if name == "victory" else range(1, 11 if wide else 7)
    choices = []
    context = np.arange(-28, 29, 4)
    min_end = len(x)-1.4*bar if name in INTERACTIVE_TEMPOS else .80*len(x)
    if name == "defeat":
        min_end = len(x)-bar
    for intro in first_bars:
        for span in range(4, int(len(x)/bar)+1, 2):
            for shift in np.arange(-.060, .061, .010):
                start = round(intro*bar + phase + shift*RATE)
                end = round(start + span*bar)
                if name == "victory" and start < round(2*240/bpm*RATE):
                    continue
                if not (min_end < end < len(x)-.20*RATE):
                    continue
                a, b = [round((i-width/2)/hop) for i in (start, end)]
                diff = abs(bands[a+context] - bands[b+context])
                envelope = abs(level[round(start/hop)+context] - level[round(end/hop)+context])
                score = (.55*diff.mean() + .30*diff[:, 0].mean() + .25*envelope.mean()
                         + 17*(1-end/len(x)) + .9*(span%4 != 0))
                choices.append((score, start, end))
    if not choices:
        raise ValueError(f"No whole-bar loop for {name} at {bpm} BPM")
    return sorted(choices)[:160 if wide else 90]


def align_phase(mono, start, end):
    """Normalized lag correlation on the overlapping material, at native sample resolution."""
    width, lag = round(.080*RATE), round(.025*RATE)
    head = mono[start-width:start]
    region = mono[end-width-lag:end+lag]
    fft_size = 1 << (len(region)+width-2).bit_length()
    dot = np.fft.irfft(np.fft.rfft(region, fft_size) *
                       np.fft.rfft(head[::-1], fft_size), fft_size)[width-1:len(region)]
    energy = np.r_[0, np.cumsum(region**2, dtype=float)]
    norm = np.sqrt(np.maximum(1e-16, (energy[width:]-energy[:-width])*np.dot(head, head)))
    corr = dot/norm
    index = int(np.argmax(corr))
    return end + index-lag, corr[index]


def loop_edit(x, bpm, name=""):
    mono = x.mean(axis=1)
    width = round(.060*RATE)
    window = np.hanning(width)[:, None]
    def spectrum(block):
        mag = abs(np.fft.rfft(block * window, axis=0))
        return mag / max(np.linalg.norm(mag), 1e-12)

    best = None
    for distance, start, candidate in bar_candidates(x, bpm, name):
        end, correlation = align_phase(mono, start, candidate)
        head = x[start:start+width]
        head_power = max(float((head**2).mean()), 1e-12)
        head_spectrum = spectrum(head)
        for seconds in (.060, .090, .120):
            n = round(seconds*RATE)
            t = np.linspace(0, np.pi/2, n)[:, None]
            tail = x[end-n:end]*np.cos(t) + x[start-n:start]*np.sin(t)
            seam = tail[-width:]
            jump = abs(10*np.log10(head_power/max((seam**2).mean(), 1e-12)))
            flux = np.linalg.norm(spectrum(seam) - head_spectrum)
            score = (max(0, jump-1)*20 + jump + 3*flux + .40*distance -
                     .8*correlation + .12*abs(seconds-(.120-.060*correlation))/.060)
            if best is None or score < best[0]:
                best = (score, start, end, tail)
    _, start, end, tail = best
    x[end-len(tail):end] = tail
    return x[:end], start/RATE


def loudness(args, raw=None):
    result = subprocess.run(args+["-af", "loudnorm=print_format=json", "-f", "null", "-"],
                            input=raw, stderr=subprocess.PIPE, check=True)
    meter = json.loads(re.search(rb'\{[^{}]*"input_i"[^{}]+\}', result.stderr).group())
    return float(meter["input_i"]), float(meter["input_tp"])


def master_track(directory, name, bpm=None):
    kind = "music_v2" if name in INTERACTIVE_TEMPOS else "music"
    x = read_take(kind, name)
    energy = block_rms(x,220)
    first = int(np.flatnonzero(energy > .004)[0])
    x = x[max(0,(first-3)*220):]
    x, loop_start = loop_edit(x, bpm or TEMPO[name], name)
    x[:100] *= np.linspace(0,1,100)[:,None]
    raw = x.astype("<f4").tobytes()
    ffmpeg = ["ffmpeg", "-hide_banner", "-nostats", "-xerror"]
    input_args = ffmpeg+["-f", "f32le", "-ar", str(RATE), "-ac", "2", "-i", "pipe:0"]
    integrated, _ = loudness(input_args, raw)
    target = -14.15
    gain, ceiling = target-integrated, -2.0
    with tempfile.TemporaryDirectory(dir=directory) as tmp:
        encoded = Path(tmp)/(name+".mp3")
        for _ in range(4):
            filters = (f"volume={gain:.3f}dB,alimiter=limit={10**(ceiling/20):.6f}"
                       ":attack=4:release=65:level=false:latency=true")
            subprocess.run(input_args+["-loglevel", "error", "-af", filters, "-c:a", "libmp3lame",
                                       "-b:a", "192k", "-y", str(encoded)], input=raw, check=True)
            level, peak = loudness(ffmpeg+["-i", str(encoded)])
            if abs(level-target) <= .18 and peak <= -1.5:
                encoded.replace(directory/encoded.name)
                break
            gain += target-level
            if peak > -1.5:
                ceiling -= peak+1.75
        else:
            raise ValueError(f"{name}: MP3 levels out of range ({level} LUFS, {peak} dBTP)")
    print(f"{name}: {len(x)/RATE:.2f}s, loop {loop_start:.6f}s, {level} LUFS, {peak} dBTP", flush=True)
    return round(loop_start, 6)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--combat", action="store_true", help="also rebuild the original combat bank")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=OUT) as work:
        folder = Path(work)
        tracks = {"menu": TEMPO["menu"], **INTERACTIVE_TEMPOS}
        loops = {name:master_track(folder, name, bpm) for name, bpm in tracks.items()}
        if args.combat or not all((OUT/f).is_file() for f in ("combat.wav", "combat.json")):
            write_bank(folder)
        for f in folder.iterdir():
            f.replace(OUT/f.name)
    (ROOT/"web/music-loops.js").write_text("// Intro/loop boundaries measured by scripts/audio/master.py (seconds).\n"
        +"export const loopStarts = "+json.dumps(loops,indent=2)+";\n")
