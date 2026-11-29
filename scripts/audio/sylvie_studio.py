"""Record Sylvie's selected Japanese voice and rebuild her synthesized weapon foley."""
import json
import subprocess
from pathlib import Path

import numpy as np

from studio import MASTERS
from voice_takes import record_selected

def synthesize():
    specs = json.loads((Path(__file__).with_name("weapon-foley.json")).read_text())["sylvie"]
    rng = np.random.default_rng(3000)
    folder = MASTERS / "roster/sylvie"
    folder.mkdir(parents=True, exist_ok=True)
    for cue, (duration, _) in specs.items():
        rate = 48000
        t = np.arange(round(duration * rate)) / rate

        def wave(hz, sweep=0):
            return np.sin(2 * np.pi * (hz * t + sweep * t * t / 2))

        noise = rng.standard_normal(len(t))
        wind = np.convolve(noise, np.ones(15) / 15, "same")
        if cue == "fx_hit":
            signal = (wave(531) + 0.4 * wave(1287) + noise * 0.95) * np.exp(-22 * t)
        elif cue == "fx_shot":
            signal = (
                (wave(1530, -2800) + 0.5 * wave(2020, -3400)) * (0.56 + 0.44 * wave(29)) * np.exp(-10 * t)
            )
        elif cue == "fx_shield":
            signal = sum(
                wave(hz) * np.exp(-t * decay) for hz, decay in [(457, 7), (739, 9), (1213, 14)]
            ) + noise * np.exp(-80 * t)
        elif cue == "fx_bird":
            signal = (wave(540, 1550) + wind * 3) * np.sin(np.pi * t / duration) ** 2 + 0.28 * wave(
                1230, -1400
            )
        elif cue == "fx_flame":
            signal = (wind * 4 + 0.4 * wave(184, -156) + 0.3 * wave(372, -280)) * np.sin(
                np.pi * t / duration
            )
        else:
            signal = wave(104, 42) + 0.45 * wave(318, 145) + wind * (1 + wave(17)) + wave(896, 175) * t
        signal *= np.minimum(1, t / 0.001) * np.minimum(1, (duration - t) / 0.055)
        pcm = np.float32(signal * 0.80 / max(abs(signal)))
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-y",
                "-f",
                "f32le",
                "-ar",
                str(rate),
                "-ac",
                "1",
                "-i",
                "-",
                "-b:a",
                "160k",
                folder / (cue + ".mp3"),
            ],
            input=pcm.tobytes(),
            check=True,
        )


if __name__ == "__main__":
    synthesize()
    record_selected("sylvie")
