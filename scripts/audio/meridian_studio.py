"""Record Meridian's Japanese voice and rebuild the five spatial weapon sounds."""
import subprocess

import numpy as np

from roster_studio import RATE, master
from studio import MASTERS
from voice_takes import record_selected


def synthesize():
    folder = MASTERS / "roster" / "meridian"
    folder.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(311)
    for cue, seconds, base_hz, sweep in [
        ("shot", .28, 560, -950), ("swing", .24, 240, 850), ("hit", .46, 135, -250),
        ("heavy", .79, 250, -260), ("phase", .91, 275, 710),
    ]:
        t = np.arange(int(seconds * RATE)) / RATE
        phase = 2 * np.pi * (base_hz * t + .5 * sweep * t * t)
        overtone = np.sin(phase * 2.013 + t * 6) * .22
        snap = rng.normal(0, .30, len(t)) * np.exp(-t * 38)
        sound = (np.sin(phase) + overtone) * np.exp(-t * 4 / seconds) + snap
        if cue == "hit":
            sound += np.sin(2 * np.pi * 72 * t) * np.exp(-abs(t - .035) * 37)
        peak = np.max(abs(sound))
        audible = np.flatnonzero(abs(sound) > peak * .008)
        sound = sound[max(0, audible[0] - 128):audible[-1] + 161].copy()
        sound[:80] *= np.linspace(0, 1, 80)
        sound[-100:] *= np.linspace(1, 0, 100)
        pcm = (32767 * .83 * np.tanh(sound / peak * 1.45)).astype("<i2")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(RATE),
                        "-ac", "1", "-i", "-", str(folder / f"fx_{cue}.wav")],
                       input=pcm.tobytes(), check=True)


if __name__ == "__main__":
    synthesize()
    record_selected("meridian")
    master(["meridian"])
