"""Measure the shipped JP voice slices and optionally transcribe them with a local model."""

import argparse
from difflib import SequenceMatcher
import json
from pathlib import Path

import numpy as np
from audit_audio import ROOT, audit_bank, decode, write_json

proof = ROOT / "media/rsi-sylvie"
bank = ROOT / "assets/audio/cast"
spec = json.loads((Path(__file__).with_name("roster-lines.json")).read_text())["sylvie"]


def index(actor):
    return json.loads((bank / (actor + ".json")).read_text())


def pitch(actor):
    import parselmouth

    sound = decode(bank / (actor + ".mp3"), rate=16000, channels=1).ravel()
    frames = []
    medians = {}
    for key, (start, duration) in index(actor).items():
        if not key.startswith("vo_"):
            continue
        signal = sound[round(start * 16000) : round((start + duration) * 16000)]
        estimate = parselmouth.Sound(signal, sampling_frequency=16000).to_pitch(
            time_step=0.01, pitch_floor=75, pitch_ceiling=550
        )
        hz = estimate.selected_array["frequency"]
        voiced = hz[hz > 0]
        if len(voiced):
            medians[key] = round(float(np.median(voiced)), 2)
            frames.extend(voiced.tolist())
    lo, mid, hi = np.percentile(frames, [10, 50, 90])
    return dict(
        voicedFrames=len(frames),
        medianF0Hz=round(mid, 2),
        p10Hz=round(lo, 2),
        p90Hz=round(hi, 2),
        cueMedianF0Hz=medians,
    )


def acoustic_review():
    qc = audit_bank(bank / "sylvie", ".mp3")
    times = sorted(index("sylvie").values())
    qc["overlaps"] = sum(
        round((a + b) * 32000) > round(c * 32000) for (a, b), (c, _) in zip(times, times[1:])
    )
    assert qc["overlaps"] == 0 and qc["onset_absolute_ms"]["max"] < 4
    assert max(c["peak"] for c in qc["cues"].values()) < 0.999
    write_json(proof / "audio-qc.json", qc)
    write_json(
        proof / "voice-comparison.json",
        dict(
            method="Praat autocorrelation, mono 16 kHz, voiced frames every 10 ms, 75–550 Hz, released Japanese voice slices only",
            cast={who: pitch(who) for who in ["sylvie", "noel"]},
        ),
    )


def readings(model):
    import mlx_whisper
    from voice_qc import norm

    audio = decode(bank / "sylvie.mp3", rate=16000, channels=1).ravel()
    rows = {}
    for key, (t, d) in index("sylvie").items():
        if not key.startswith("vo_"):
            continue
        name = key.removeprefix("vo_")
        text = mlx_whisper.transcribe(
            audio[round(t * 16000) : round((t + d) * 16000)].copy(),
            path_or_hf_repo=str(model),
            temperature=0,
            language="ja",
            condition_on_previous_text=False,
            verbose=None,
        )["text"].strip()
        line = spec["tts_lines"][name]
        rows[name] = dict(
            authored=spec["lines"][name],
            spoken=line,
            localASR=text,
            kanaSimilarity=round(SequenceMatcher(None, norm(line, "ja"), norm(text, "ja")).ratio(), 3),
        )
    write_json(
        proof / "voice-readings.json",
        dict(recognizer=f"Local {model.parent.parent.name}, Japanese, temperature 0", takes=rows),
    )


if __name__ == "__main__":
    opts = argparse.ArgumentParser()
    opts.add_argument("--local-model", type=Path)
    args = opts.parse_args()
    if args.local_model:
        readings(args.local_model)
    else:
        acoustic_review()
