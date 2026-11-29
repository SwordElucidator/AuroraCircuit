"""Record the four interactive BGM takes. Run master.py next to publish the loops."""
import fcntl
import json
import shutil
import tempfile
import urllib.request
from pathlib import Path

from studio import API, MASTERS, api_key
from studio_sfx import validate

TEMPOS = {"select": 138, "awaken_burst": 178, "victory": 152, "defeat": 96}

INSTRUMENTALS = {
    "select": (38, "138 BPM liquid drum and bass for a futuristic flight hangar. Tight break and "
               "crisp kick pulse from bar one. A short electric-piano motif passes between wide "
               "stereo plucks above a rounded sub. Leave the centre open for a tactical briefing. "
               "Build anticipation, return to the opening harmony and keep the beat to the cut."),
    "victory": (34, "152 BPM orchestral electronic victory theme in 4/4. Exactly two bars of "
                "bright brass and synth fanfare beginning on the first beat. Resolve at bar three "
                "into a repeating celebratory MVP groove with pizzicato strings, punchy live drums "
                "and ascending synth counterpoint. Keep that groove to the end, no fanfare reprise."),
    "defeat": (28, "96 BPM in 4/4. Intimate, warm felt piano plays a reflective original motif "
               "over an atmospheric synth pad and a quiet brushed lo-fi beat. Room for reflection "
               "after a lost match. A little light in the last chord; sustain the pulse without a fade."),
}


def payload(track):
    if track in INSTRUMENTALS:
        seconds, direction = INSTRUMENTALS[track]
        return dict(model_id="music_v2", prompt=direction, music_length_ms=seconds*1000,
                    force_instrumental=True)
    hook = "いま翼をひらけ　光を追い越せ\nこの声が届くまで　空を駆け抜けろ"
    styles = ["178 BPM Japanese electro-rock in 4/4", "soaring Japanese rock lead vocal",
              "sung chorus hook and full band in unison on beat one", "double-time live drums",
              "driving octave bass", "bright synth brass answering wide electric guitars"]
    sections = [("Opening Chorus", 10800, hook),
                ("Verse", 10800, "軌道を蹴って　火花が舞う\n胸の鼓動で　夜をほどく"),
                ("Lift", 10800, "重なる声を　力に変えて\nもう一度　限界の先へ"),
                ("Final Chorus", 11600, hook)]
    chunks = [dict(text=f"[{section}]\n{lyrics}", duration_ms=duration, positive_styles=styles,
                   negative_styles=["ambient intro", "instrumental lead-in", "slow breakdown",
                                    "spoken count-in", "ritardando", "fade-out"])
              for section, duration, lyrics in sections]
    return dict(model_id="music_v2", composition_plan={"chunks": chunks})


def balance(key):
    req = urllib.request.Request(API+"user/subscription", headers={"xi-api-key": key})
    with urllib.request.urlopen(req, timeout=30) as response:
        subscription = json.load(response)
    return subscription["character_limit"] - subscription["character_count"]


def record():
    folder = MASTERS/"music_v2"
    folder.mkdir(exist_ok=True, parents=True)
    with (folder/".record.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        pending = []
        for track in TEMPOS:
            if (folder/(track+".mp3")).exists():
                validate(folder/(track+".mp3"))
            else:
                pending.append(track)
        if not pending:
            print("Four cached music_v2 takes validated.")
            return
        key = api_key()
        before = balance(key)
        print("Credits before recording:", before, flush=True)
        try:
            for track in pending:
                req = urllib.request.Request(API+"music", data=json.dumps(payload(track)).encode(),
                                             headers={"xi-api-key": key, "Content-Type": "application/json"})
                print("Recording", track, flush=True)
                with tempfile.TemporaryDirectory(dir=folder) as tmp:
                    take = Path(tmp)/"take.mp3"
                    with urllib.request.urlopen(req, timeout=360) as response, take.open("wb") as dest:
                        shutil.copyfileobj(response, dest)
                        cost = response.headers.get("character-cost", "unreported")
                    validate(take)
                    take.replace(folder/(track+".mp3"))
                    print(track, "receipt credits:", cost, flush=True)
        finally:
            after = balance(key)
            print("Credits after recording:", after, "balance delta:", before-after, flush=True)


if __name__ == "__main__":
    record()
