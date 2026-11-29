"""Paid take cache and transient editing shared by the Wave 3 sprite banks."""
import fcntl
import json
import subprocess
import tempfile
import urllib.request
from pathlib import Path

import numpy as np

from studio import API, api_key


def subscription(key):
    req = urllib.request.Request(API + "user/subscription", headers={"xi-api-key": key})
    with urllib.request.urlopen(req, timeout=30) as response:
        info = json.load(response)
    used, limit = info["character_count"], info["character_limit"]
    print(f"Subscription used {used}, remaining {limit-used}", flush=True)


def validate(path):
    subprocess.run(["ffmpeg", "-v", "error", "-xerror", "-i", str(path), "-f", "null", "-"], check=True)


def cache_takes(folder, cues):
    folder.mkdir(parents=True, exist_ok=True)
    # Serialize paid requests for this bank, including separate CLI invocations.
    with (folder / ".generation.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        key = None
        try:
            for name, (seconds, description) in cues.items():
                path = folder / (name + ".mp3")
                if path.is_file():
                    validate(path)
                    continue
                if key is None:
                    key = api_key()
                    subscription(key)
                loop = name.endswith("_loop")
                payload = dict(model_id="eleven_text_to_sound_v2", loop=loop, prompt_influence=.62,
                               duration_seconds=round(max(.5, seconds + (.85 if loop else .08)), 2),
                               text=description + (" Stable level and pitch throughout, already at speed."
                                                   if loop else " Immediate attack, compact natural decay.")
                               + " One isolated stereo game sound, no voice or background.")
                req = urllib.request.Request(API + "sound-generation?output_format=mp3_44100_128",
                                             data=json.dumps(payload).encode(),
                                             headers={"xi-api-key": key, "Content-Type": "application/json"})
                with tempfile.TemporaryDirectory(dir=folder) as work:
                    take = Path(work) / path.name
                    with urllib.request.urlopen(req, timeout=180) as response:
                        take.write_bytes(response.read())
                        cost = response.headers.get("character-cost", "unreported")
                    validate(take)
                    take.replace(path)
                print(f"{name} cached, character cost {cost}", flush=True)
        finally:
            if key is not None:
                subscription(key)


def read_take(path, rate, channels):
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-xerror", "-i", str(path),
                                   "-ar", str(rate), "-ac", str(channels), "-f", "f32le", "-"])
    x = np.frombuffer(raw, "<f4").reshape(-1, channels)
    if not x.size or not np.isfinite(x).all() or abs(x).max() < .001:
        raise ValueError(f"Invalid or silent take {path}")
    return x


def one_shot(x, seconds, rate, peak=.78):
    x = x * (peak / abs(x).max())
    active = np.flatnonzero(abs(x).max(axis=1) >= .015)
    # Keep the complete gesture, including a second pip or latch, inside the allotted time.
    preroll = round(.0035 * rate)
    start = max(0, active[0]-preroll)
    x = x[start:active[-1] + round(.018 * rate)]
    capacity = round(seconds * rate)
    if len(x) > capacity:
        # Band-limited tape edit: retain both events in a double pip or latch.
        playback_rate = round(rate * len(x) / capacity)
        raw = subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(playback_rate),
                              "-ac", str(x.shape[1]), "-i", "-", "-ar", str(rate), "-f", "f32le", "-"],
                             input=x.astype("<f4").tobytes(), stdout=subprocess.PIPE, check=True).stdout
        x = np.frombuffer(raw, "<f4").reshape(-1, x.shape[1]).copy()
    x *= peak / abs(x).max()
    # Find the mastered transient after the tape edit and retain its original lead-in.
    first = np.flatnonzero(abs(x).max(axis=1) >= .015)[0]
    x = np.pad(x[max(0, first-preroll):], ((max(0, preroll-first), 0), (0, 0)))
    x[:preroll] *= np.linspace(0, 1, preroll)[:, None]
    tail = min(len(x)//3, round(.012 * rate))
    if tail:
        x[-tail:] *= np.linspace(1, 0, tail)[:, None]
    return x
