"""Adjudicate exhausted Wave 4 takes locally, retaining the initial Whisper-small verdict."""
import json
from functools import lru_cache
from hashlib import sha256
from pathlib import Path
import re
import subprocess

import numpy as np

from audit_audio import decode, frames
from voice_takes import save, SPECS
from voice_qc import READINGS, inspect, norm, recognize

CACHE = Path.home()/".cache/huggingface/hub"
TURBO = "mlx-community/whisper-large-v3-turbo-q4"
KANA = "TKU410410103/wav2vec2-base-japanese-asr"

def snapshot(repo, filename):
    return next((CACHE/("models--"+repo.replace("/","--"))/"snapshots").glob("*/"+filename), None)

@lru_cache
def ctc(folder):
    from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor
    import torch
    torch.set_num_threads(2)
    return Wav2Vec2Processor.from_pretrained(folder), Wav2Vec2ForCTC.from_pretrained(folder).eval()

def secondary(path, lang, receipt):
    results = []
    for repo, filename, suffix in [(TURBO,"weights.npz",".second.json"),(KANA,"model.safetensors",".kana.json")]:
        cache = path.with_suffix(suffix)
        record = json.loads(cache.read_text()) if cache.exists() else {}
        if record.get("sha256") != receipt["sha256"]:
            weights = snapshot(repo,filename)
            if not weights or (repo==KANA and lang!="ja"):
                continue
            folder = weights.parent
            if repo == TURBO:
                record = recognize(path,folder,lang)
            else:
                import torch
                proc, net = ctc(folder)
                inputs = proc(decode(path,16000,1).copy(),sampling_rate=16000,return_tensors="pt")
                with torch.inference_mode():
                    ids = net(**inputs).logits.argmax(-1)
                record = {"text":proc.batch_decode(ids)[0]}
            record.update(engine=repo,revision=folder.name,sha256=receipt["sha256"])
            save(cache,record)
        results.append(record)
    return results

def reading(text, lang):
    # Decimal dictation and these contextual kanji spellings have the same pronunciation.
    if lang == "ja":
        text = text.replace("1.2","いってんに").replace("人たち","ひとたち")
        text = re.sub("痛[ぇえ]+","いてえ",text)
    return norm(text,lang).replace("づ","ず")

def trim_padding(path, edit=None):
    # Keep the original wave, including breaths. Only remove silence outside the active span.
    rate = 44100
    x = decode(path,rate,1)
    hop = rate//100
    blocks = frames(x,hop,hop)
    active = np.flatnonzero(np.sqrt(np.mean(blocks**2,axis=1)) >= .0015)
    if not active.size:
        return None
    start=max(0,int(active[0]-3)*hop)
    end=min(len(x),int(active[-1]+8)*hop)
    receipt = json.loads(path.with_suffix(".json").read_text())
    cue_edit = edit and edit["sha256"] == receipt["sha256"]
    if cue_edit:
        start = max(start,round(edit["start_s"]*rate))
    if len(x)-(end-start)<hop:
        return None
    edit = path.with_name(path.stem+("-cut.mp3" if cue_edit else "-trim.mp3"))
    if not edit.exists():
        subprocess.run(["ffmpeg","-v","error","-y","-f","f32le","-ar",str(rate),"-ac","1","-i","-",
                        "-c:a","libmp3lame","-b:a","192k",str(edit)],input=x[start:end].tobytes(),check=True)
    receipt.update(sha256=sha256(edit.read_bytes()).hexdigest(),trimmed_from_sha256=receipt["sha256"],
                   trim_bounds_s=[start/rate,end/rate])
    save(edit.with_suffix(".json"),receipt)
    return edit

def adjudicate(actor, cue, attempts, model, root):
    from difflib import SequenceMatcher
    lang = SPECS[actor]["language_code"]
    passing = []
    for raw in attempts:
        path = root/raw["path"]
        row = raw
        if any(f in raw["flags"] for f in ("duration","cadence")):
            edit = trim_padding(path,SPECS[actor].get("source_edits",{}).get(cue))
            if not edit:
                continue
            row = inspect(actor,cue,edit,model)
            path = edit
        evidence = secondary(path,lang,row)
        words = re.sub(r"\[[^\]]+\]", "", row["payload"]["text"]).strip()
        heard = [row["asr"], *evidence]
        if "language_conditioned_asr" in row:
            heard.append(row["language_conditioned_asr"])
        readings = [reading(r["text"],lang) for r in heard]
        expected = reading(words,lang)
        similarity = max(SequenceMatcher(None,s,expected,autojunk=False).ratio() for s in readings)
        flags = list(row["flags"])
        for issue in list(flags):
            if issue.startswith("key_reading:"):
                key = issue.split(":",1)[1]
                if any(READINGS[key] in s for s in readings):
                    flags.remove(issue)
            elif issue in ("reading_mismatch","language_drift") and similarity >= .80:
                flags.remove(issue)
        # Also screen directions in the supplemental unprompted transcripts.
        directions = re.findall(r"[a-z]+"," ".join(re.findall(r"\[([^\]]+)\]",row["payload"]["text"])).lower())
        if any(re.search(r"\b"+w+r"\b",r["text"],re.I) for w in directions for r in evidence):
            flags.append("spoken_direction")
        if "contrast" in raw["flags"] and "contrast" not in flags:
            flags.append("contrast")
        verdict = {"path":row["path"],"sha256":row["sha256"],"metrics":row["metrics"],"asr":row["asr"],
                   "secondary":evidence,"reading_similarity":similarity,"flags":flags,
                   "trim_bounds_s":row.get("trim_bounds_s")}
        raw["offline_review"] = verdict
        if not flags:
            # Among eligible v4 takes prefer independent kana confirmation for a named reading.
            terms = [READINGS[f.split(":",1)[1]] for f in raw["flags"] if f.startswith("key_reading:")]
            kana_text = next((reading(r["text"],lang) for r in evidence if r.get("engine")==KANA),"")
            confirmations = sum(term in kana_text for term in terms)
            passing.append(((raw["attempt"]==3, -confirmations, bool(row.get("trim_bounds_s")), raw["attempt"]),raw,path))
    if passing:
        _, raw, path = min(passing,key=lambda item:item[0])
        return raw, path
    return None, None
