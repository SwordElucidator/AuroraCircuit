"""Master Yura's Japanese voice takes and her studio-recorded crescent-blade foley."""

import json
import tempfile
import wave
from pathlib import Path

import numpy as np

from roster_studio import trim_take, verify_sprite
from voice_takes import target

from studio import MASTERS, ROOT
from studio_sfx import one_shot, read_take

RATE = 32_000
CACHE = MASTERS / "yura_v2"
EFFECTS = {
    "shield_open": (.47, "Crystalline crescent moon barrier snaps open, ethereal glass chime on a magnetic shield hum."),
    "shield_hit": (.41, "Energy bolt deflected by crystal crescent shield, bright metallic glass ping over a tight absorbed impact."),
    "claw_throw": (.23, "Single curved moon blade thrown like a boomerang, razor metal ring and swift spinning air cut."),
    "twin_throw": (.31, "Twin crescent blades spin out together, layered stereo metallic whine and two sharp air cuts."),
    "vault": (.53, "Agile acrobat vaulting upward, taut cloth and boot push-off into a rising crescent wind slice."),
    "pass": (.23, "Lightning-fast aerial zigzag slash, sudden razor wind cut with a crisp metallic trail."),
    "scissors": (.41, "Twin crescent blades clamp together in a decisive scissor slash, heavy steel lock and tearing kinetic shock burst."),
}


def main():
    lines = json.loads(Path(__file__).with_name("yura-lines.json").read_text())["lines"]
    tracks = {f"vo_{cue}": trim_take(target("yura", cue), True).tobytes() for cue in lines}
    for name, (seconds, _) in EFFECTS.items():
        source = read_take(CACHE / f"fx_{name}.mp3", RATE, 1)
        signal = one_shot(source, seconds, RATE, peak=.68)
        tracks[name] = (signal * 32767).astype("<i2").tobytes()

    output = ROOT / "assets/audio"
    cues = {}
    with tempfile.TemporaryDirectory(dir=MASTERS/"yura_v3") as work:
        wav = Path(work) / "yura.wav"
        with wave.open(str(wav), "wb") as bank:
            bank.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            for name, data in tracks.items():
                cues[name] = [bank.getnframes() / RATE, len(data) / (2 * RATE)]
                bank.writeframes(data + bytes(512 * 2))
        with wave.open(str(wav), "rb") as bank:
            pcm = np.frombuffer(bank.readframes(bank.getnframes()), "<i2").astype(float) / 32768
        verify_sprite(pcm, cues, RATE, fighter=True)
        index = Path(work) / "yura.json"
        index.write_text(json.dumps(cues, indent=2) + "\n")
        wav.replace(output / wav.name)
        index.replace(output / index.name)


if __name__ == "__main__":
    main()
