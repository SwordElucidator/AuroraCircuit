"""Record the approved Japanese skill calls, or master the cached takes offline."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from roster_studio import master_mp3
from studio import MASTERS, ROOT, api_key
from voice_takes import SPECS, record_take


LINES = json.loads(Path(__file__).with_name("skill-lines.json").read_text())
OUTPUT = ROOT / "assets/audio/skill-calls"


def take(cue):
    actor, _, script = LINES[cue]
    spec = SPECS[actor]
    body = dict(model_id="eleven_v4", language_code="ja", voice_settings=spec["voice_settings"], text=script)
    version = sha256(json.dumps([body, spec["voice_id"]], sort_keys=True).encode()).hexdigest()[:16]
    path = MASTERS / "skill_calls" / actor / version / (cue + ".mp3")
    return actor, body, path


def record(cues):
    key = api_key()
    for cue in cues:
        actor, body, path = take(cue)
        record_take(actor, cue, 0, key, body, path)
        print(actor, cue, flush=True)


def master():
    with TemporaryDirectory() as directory:
        # The first breath is isolated. The voiced phonetic prompt follows after 1.17s.
        breath = Path(directory) / "snowInhale.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-i", str(take("snowInhale")[2]),
                        "-t", "0.70", "-c:a", "pcm_s24le", str(breath)], check=True)
        entries = [("vo_" + cue, breath if cue == "snowInhale" else take(cue)[2], True)
                   for cue in LINES]
        master_mp3(OUTPUT, entries)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("record", "master"))
    parser.add_argument("cues", nargs="*")
    args = parser.parse_args()
    if set(args.cues) - LINES.keys() or (args.action == "master" and args.cues):
        parser.error("Provide known cue names only when recording.")
    if args.action == "record":
        record(args.cues or LINES)
    else:
        master()
