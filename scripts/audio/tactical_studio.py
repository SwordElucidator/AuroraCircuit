"""Generate cached tactical takes and master the indexed Web Audio MP3 bank."""
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np

from studio import MASTERS, ROOT
from studio_sfx import cache_takes, one_shot, read_take

RATE = 44100
CACHE = MASTERS / "sfx_v2"
OUT = ROOT / "assets/audio"
# Duration of the game edit, and direction for the isolated performance.
CUES = {
    "lock_switch": (.18, "Snappy cockpit reticle relay click ending in a precise needle chirp."),
    "red_lock": (.24, "Urgent arcade targeting double pip, two tightly spaced bright glass tones in stereo."),
    "charge_ready": (.32, "Rising crystal capacitor chime with a clean high ready ping."),
    "overheat": (.52, "Hot metal thruster vent snaps open into a short abrasive electronic warning buzz."),
    "boost_recover": (.30, "Quick pneumatic pressure release with a clear full-gauge confirmation ping."),
    "cancel_snap": (.16, "Taut kinetic whip crack and a sharp lateral vernier puff almost simultaneously."),
    "land_heavy": (.45, "Mech drops onto a composite deck, hydraulic dampers bottom out, deck shudders."),
    "ammo_empty": (.16, "Dry mechanical striker click and a muted electronic reject pip."),
    "ammo_reload": (.28, "Precision magazine slides and locks with a digital recharge ping."),
    "awaken_ready": (.50, "Power gauge full: shimmering clear harmonic chime blossoming upward."),
    "awaken_start": (.58, "Reactor limiter releases with a sharp latch and triumphant rising harmonic flare."),
    "awaken_end": (.48, "Power turbine spins down into a soft dissipating energy sigh."),
    "cost_over": (.60, "Low dramatic warning chime and metallic relay, dark single alert."),
    "low_cost": (.55, "Tense two-note low team-reserve alarm, pulsed and clearly separated."),
    "hurry_up": (.60, "Urgent arcade timer alarm, bright ringing synth bell with an insistent repeat."),
    "countdown_tick": (.14, "Percussive precision clock escapement and tiny high glass tick."),
    "match_end": (.95, "Decisive arcade finish gong struck with an air brake, short ringing cutoff."),
    "kill_confirm": (.29, "Positive target-eliminated confirmation, two ascending metallic pips."),
    "ally_down": (.42, "Ally lost cockpit alert, two falling hollow electronic bells."),
    "ui_confirm": (.20, "Futuristic cockpit glass switch latches with a bright affirmative overtone."),
    "ui_back": (.16, "Soft glass switch release and a descending electronic cancel click."),
    "ui_ready": (.28, "Positive mechanical ready-lock latch with a confident tuning-fork ring."),
    "ui_focus": (.095, "Soft glass detent on a pilot's menu dial, precise quiet cursor tick."),
    "sortie": (.52, "Launch clearance relay closing and a brief rising turbine chime."),
    "hit_confirm_light": (.14, "Dry bright plasma spark tick against light armor."),
    "hit_confirm_heavy": (.26, "Punchy armor crunch layered with a short resonant impact crack."),
    "hit_confirm_down": (.45, "Heavy downward knockback slam and a scattering of glass plasma fragments."),
    "hit_confirm_guard": (.32, "Energy shot deflected, tight metallic shield ring with a clear attack."),
    "hit_confirm_counter": (.42, "Electric parry snap chased by an ascending crystalline counter flash."),
    "ko_sub_drop": (.85, "Deep clean sub-bass impact drops in pitch, trailing a short vacuum swell."),
    "ult_cutin": (.70, "Razor fast stereo anime cut-in whoosh with a shimmering crystalline flash."),
    "stage_climax_sting": (1.10, "Single energetic ascending synth brass orchestral flourish, three crisp notes to announce the final phase."),
    "result_fanfare": (.85, "Decisive neutral results-screen flourish, a short resolved synth-brass chord with a silver bell."),
    "boost_loop": (1.40, "Continuous high-speed mecha thruster, close turbine and broadband air rush, no ignition or release."),
    "charge_loop": (1.20, "Continuous plasma capacitor hum, gently pulsing luminous upper harmonics over a steady pitch."),
    "awaken_aura_loop": (1.60, "Continuous shimmering high-energy aura, wide stereo beating crystalline partials, steady resonance."),
}
# Both shipped and benchmark spellings have independent, ordered sprite ranges.
ALIASES = {"heavy_land":"land_heavy", "ui_select":"ui_confirm", "select_cue":"ui_confirm",
           "cs_ready":"charge_ready", "countdown":"countdown_tick",
           "bd_sustain":"boost_loop", "cs_hum":"charge_loop"}


def sustain(x, seconds):
    length = round(seconds * RATE)
    cross = round(.100 * RATE)
    span = length + cross
    if len(x) < span:
        raise ValueError("Loop take too short for its circular overlap")
    # Prefer a strong, uniform middle section, away from startup and release.
    margin = min((len(x)-span)//2, RATE//10)
    def steadiness(start):
        body = x[start:start+span]
        blocks = body[:len(body)//882*882].reshape(-1, 882, 2)
        levels = np.log(np.maximum(1e-6, np.sqrt(np.mean(blocks**2, axis=(1, 2)))))
        return levels.std() - .12*levels.mean()
    start = min(range(margin, len(x)-span-margin+1, RATE//100), key=steadiness)
    body = x[start:start+span]
    angle = np.linspace(0, np.pi/2, cross)[:, None]
    joined = body[-cross:] * np.cos(angle) + body[:cross] * np.sin(angle)
    ring = np.concatenate((body[cross:-cross], joined))
    # Rotate the completed ring to a mid-channel zero crossing whose preceding
    # and following 60 ms have similar energy in both channels.
    window = round(.060 * RATE)
    mid = ring.mean(axis=1)
    cuts = np.flatnonzero(np.diff(np.signbit(mid))) + 1
    cuts = cuts[(cuts >= window) & (cuts + window <= length)]
    if not len(cuts):
        raise ValueError("Loop has no usable zero crossing")
    energy = np.vstack((np.zeros(2), np.cumsum(ring**2, axis=0, dtype=float)))
    before = energy[cuts] - energy[cuts-window]
    after = energy[cuts+window] - energy[cuts]
    jump = abs(10*np.log10(np.maximum(after, 1e-12)/np.maximum(before, 1e-12))).max(axis=1)
    edge = np.maximum(abs(ring[cuts]), abs(ring[cuts-1])).max(axis=1)
    cut = cuts[np.argmin(jump + 2*edge/abs(ring).max())]
    return np.roll(ring, -cut, axis=0) * (.72/abs(ring).max())


def master(directory):
    sections = {}
    for name, (seconds, _) in CUES.items():
        x = read_take(CACHE / (name + ".mp3"), RATE, 2)
        sections[name] = sustain(x, seconds) if name.endswith("_loop") else one_shot(x, seconds, RATE)
    gap = np.zeros((round(.060 * RATE), 2))
    index, blocks, cursor = {}, [gap], len(gap)
    for name in [*CUES, *ALIASES]:
        section = sections[ALIASES.get(name, name)]
        index[name] = [cursor/RATE, len(section)/RATE]
        blocks.extend((section, gap))
        cursor += len(section) + len(gap)
    mp3 = directory / "tactical.mp3"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "2",
                    "-i", "-", "-c:a", "libmp3lame", "-b:a", "128k", str(mp3)],
                   input=np.concatenate(blocks).astype("<f4").tobytes(), check=True)
    decoded = read_take(mp3, RATE, 2)
    # Measure the actual gapless decode. Shift the indexed attack if MP3
    # pre-echo or attenuation displaced it; keep the original release boundary.
    errors = []
    for name, (offset, duration) in index.items():
        start = round(offset*RATE)
        end = start + round(duration*RATE)
        lo = max(0, start - RATE//50)
        region = decoded[lo:end]
        active = np.flatnonzero(abs(region).max(axis=1) >= .015)
        if not len(active) or abs(region).max() >= .999 or end > len(decoded):
            raise ValueError(f"Silent, clipped or truncated cue {name}")
        onset = lo + int(active[0])
        if ALIASES.get(name, name).endswith("_loop"):
            section = decoded[start:end]
            w = round(.060*RATE)
            jump = abs(10*np.log10(np.mean(section[:w]**2)/np.mean(section[-w:]**2)))
            if jump > 1:
                raise ValueError(f"{name} decoded loop seam {jump:.3f} dB")
        elif abs(onset-start-round(.0035*RATE)) > round(.0004*RATE):
            start = max(0, onset-round(.0035*RATE))
            index[name] = [start/RATE, (end-start)/RATE]
        errors.append(abs(onset-start)*1000/RATE)
    median = np.median(errors)
    if median > 4:
        raise ValueError(f"Decoded median onset {median:.3f} ms")
    (directory / "tactical.json").write_text(json.dumps(index, indent=2) + "\n")
    print(f"{len(index)} tactical cues, decoded median absolute onset {median:.3f} ms")


if __name__ == "__main__":
    cache_takes(CACHE, CUES)
    with tempfile.TemporaryDirectory(dir=OUT) as work:
        master(Path(work))
        for path in Path(work).iterdir():
            path.replace(OUT / path.name)
