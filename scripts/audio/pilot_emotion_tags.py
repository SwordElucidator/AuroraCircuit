"""Run the capped Japanese emotion-tag pilot. A durable receipt precedes each paid POST."""
import argparse
import contextlib
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import urllib.error
import urllib.request

import numpy as np

from audit_audio import CAST, measure_voice, path_name, write_json
from roster_studio import performance
from studio import API, MASTERS, api_key

PILOT = MASTERS / "pilot"
LEDGER = PILOT / "receipts.json"
TRANSCRIPTS = PILOT / "transcripts.json"
CAP = 2000
CUES = ["sortie", "hurt", "ko", "ultimate"]
TAGS = {
    "mecha_s": ["[cheerfully, excited]", "[gasps]", "[tearful, voice breaking]", "[laughs] [triumphant]"],
    "dual_k": ["[confident, grinning]", "[grunts]", "[panting, bitter]", "[fierce, shouting]"],
    "yura": ["[playful, determined]", "[gasps]", "[stunned, whispering]", "[fierce, shouting]"],
}
DOC = "https://elevenlabs.io/docs/eleven-api/guides/how-to/text-to-speech/migrate-from-openai"


def commit(ledger):
    tmp = LEDGER.with_suffix(".tmp")
    with tmp.open("w") as f:
        json.dump(ledger, f, indent=2, ensure_ascii=False)
        f.flush()
        os.fsync(f.fileno())
    tmp.replace(LEDGER)


@contextlib.contextmanager
def exclusive_cache():
    PILOT.mkdir(parents=True, exist_ok=True)
    fd = os.open(PILOT, os.O_RDONLY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        os.close(fd)


def validate(path):
    subprocess.run(["ffmpeg", "-v", "error", "-xerror", "-i", str(path), "-f", "null", "-"], check=True)


def payload_for(model, actor, cue):
    script = TAGS[actor][CUES.index(cue)] + " " + CAST[actor]["lines"][cue]
    settings = {"stability": .5, "similarity_boost": .80}
    if model == "v3":
        settings["speed"] = 1.0
    return {"text": script, "model_id": "eleven_"+model, "language_code": "ja", "voice_settings": settings}


def absolute_cost(ledger):
    return sum(r.get("billed_characters", r["reserved"]) for r in ledger["takes"].values())


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def render(model, actor, cue, payload, key, ledger):
    name = model + "/" + actor + "_" + cue
    folder = PILOT/model
    folder.mkdir(exist_ok=True)
    target = PILOT/(name+".mp3")
    tmp = target.with_suffix(".part")
    takes = ledger["takes"]
    receipt = takes.get(name)
    if receipt and receipt["requested_payload"] != payload:
        raise ValueError(f"{name}: requested script/settings differ from the cache receipt")
    if target.exists() or tmp.exists():
        cached = target if target.exists() else tmp
        validate(cached)
        if not receipt or "sha256" not in receipt or digest(cached) != receipt["sha256"]:
            raise ValueError(f"{name}: cached audio has no matching receipt; preserved")
        if cached == tmp:
            tmp.replace(target)
        return target, False
    if receipt:
        raise ValueError(f"{name}: unresolved paid request; recover the audio from provider history before retrying")
    # Reserve input text and headroom for any voice-specific provider multiplier.
    chars = len(payload["text"])
    reserved = 3 * chars
    if absolute_cost(ledger) + reserved > CAP or sum(r["input_characters"] for r in takes.values()) + chars > CAP:
        raise ValueError("Pilot budget exhausted")
    voice = CAST[actor]["voice_id"]
    endpoint = "text-to-speech/" + voice + "?output_format=mp3_44100_128"
    accepted = json.loads(json.dumps(payload))
    for field in ledger["omitted_fields"].get(model, []):
        if field == "language_code":
            accepted.pop(field, None)
        else:
            accepted["voice_settings"].pop(field, None)
    receipt = {"requested_payload": payload, "voice_id": voice, "reserved": reserved,
               "input_characters": len(payload["text"]), "status": "pending"}
    takes[name] = receipt
    while True:
        commit(ledger)
        req = urllib.request.Request(API+endpoint, data=json.dumps(accepted).encode(),
                                     headers={"xi-api-key": key, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=120) as res:
                # Persist billing before decoding. Never replay an ambiguous or paid request.
                charge = res.headers.get("character-cost")
                receipt.update(status="received", accepted_payload=accepted,
                               character_cost_header=charge, http_status=res.status)
                if charge is not None:
                    receipt["billed_characters"] = int(charge)
                commit(ledger)
                with tmp.open("xb") as f:
                    f.write(res.read())
                    f.flush()
                    os.fsync(f.fileno())
            validate(tmp)
            receipt.update(status="validated", sha256=digest(tmp))
            commit(ledger)
            tmp.replace(target)
            return target, True
        except urllib.error.HTTPError as exc:
            # Only retry explicit pre-synthesis rejections of a named optional field.
            body = exc.read().decode(errors="replace").replace(key,"[redacted]").lower()
            fields = [f for f in ("language_code","similarity_boost","speed","stability")
                      if f in body and (f in accepted or f in accepted["voice_settings"])]
            if exc.code in (400,422) and len(fields) == 1 and re.search("not supported|unsupported|not permitted", body):
                field = fields[0]
                ledger["omitted_fields"].setdefault(model, []).append(field)
                receipt.setdefault("schema_rejections", []).append({"status": exc.code, "field": field})
                if field == "language_code":
                    del accepted[field]
                else:
                    del accepted["voice_settings"][field]
                continue
            receipt.update(status="http_error", http_status=exc.code)
            commit(ledger)
            raise RuntimeError(f"{name}: provider returned HTTP {exc.code}") from None


def baseline(actor, cue):
    folder = MASTERS/"yura" if actor == "yura" else MASTERS/"roster"/actor
    return folder/(cue+".mp3")


def transcription_cache(paths, model):
    """Optional offline check. Once cached, the normal CLI only needs NumPy and FFmpeg."""
    cache = json.loads(TRANSCRIPTS.read_text()) if TRANSCRIPTS.exists() else {"transcripts": {}}
    if model is not None:
        import mlx_whisper
        if not model.is_dir():
            raise ValueError("Pass a local MLX Whisper model directory")
        if cache.get("model_revision") != model.name:
            cache["transcripts"] = {}
        cache.update(engine="mlx-whisper small multilingual, automatic language, greedy decoding, no script prompt",
                     model_revision=model.name)
        for variants in paths.values():
            for path in variants.values():
                sha = digest(path)
                entries = cache["transcripts"]
                if entries.get(path_name(path), {}).get("sha256") == sha:
                    continue
                result = mlx_whisper.transcribe(str(path), path_or_hf_repo=str(model), temperature=0,
                                                condition_on_previous_text=False, fp16=True, verbose=None)
                entries[path_name(path)] = {"text": result["text"].strip(), "language": result["language"],
                                            "sha256": sha}
                tmp = TRANSCRIPTS.with_suffix(".tmp")
                write_json(tmp, cache)
                tmp.replace(TRANSCRIPTS)
    return cache


# Screen for a literal English direction or its phonetic rendering in Japanese.
# Exclude laugh/grunt interjections: those can be the intended performance.
PHONETIC = {"cheerfully":"チアフリー", "excited":"エキサイテッド", "gasps":"ガスプ",
            "tearful":"ティアフル", "voice":"ボイス", "breaking":"ブレイキング",
            "laughs":"ラフズ", "triumphant":"トライアンファント", "confident":"コンフィデント",
            "grinning":"グリニング", "grunts":"グランツ", "panting":"パンティング", "bitter":"ビター",
            "fierce":"フィアス", "shouting":"シャウティング", "playful":"プレイフル",
            "determined":"ディターミンド", "stunned":"スタンド", "whispering":"ウィスパリング",
            "startled":"スタートルド", "energetic":"エナジェティック"}


def check_words(path, tags, transcripts):
    record = transcripts.get(path_name(path))
    if not record or record["sha256"] != digest(path):
        return {"status": "untranscribed", "matches": []}
    words = re.findall(r"[a-z]+", tags.lower())
    heard = record["text"].lower()
    matches = [w for w in words if re.search(r"\b"+w+r"\b", heard) or
               (w in PHONETIC and PHONETIC[w] in heard)]
    status = "matched_direction" if matches else "no_direction_recognized"
    if not tags:
        status = "untagged_control"
    elif not matches and record["language"] not in ("ja", "en"):
        status = "uncertain_language"
    return {"status": status, "matches": matches, "direction": tags,
            "transcript": record["text"], "language": record["language"]}


def analyze(paths, transcripts):
    rows = []
    for actor in TAGS:
        for cue in CUES:
            metrics = {}
            for condition, path in paths[actor, cue].items():
                data = measure_voice(path, CAST[actor]["lines"][cue])
                tags = TAGS[actor][CUES.index(cue)]
                if condition == "A":
                    tags = "" if actor == "yura" else performance(CAST[actor], cue)[0]
                data["word_check"] = check_words(path, tags, transcripts)
                if data["word_check"]["matches"]:
                    data["flags"].append("direction_in_transcript")
                    data["tag_leak_suspect"] = True
                vec = data["mfcc13"]
                ref = vec if condition == "A" else metrics["A"]["mfcc13"]
                if vec is not None and ref is not None and np.linalg.norm(vec)*np.linalg.norm(ref) > 0:
                    data["mfcc_cosine_vs_A"] = float(np.clip(np.dot(vec,ref)/(np.linalg.norm(vec)*np.linalg.norm(ref)), -1, 1))
                else:
                    data["mfcc_cosine_vs_A"] = None
                metrics[condition] = data
            rows.append({"actor": actor, "cue": cue, "takes": metrics})
    return rows


def summarize(rows):
    result = {}
    for condition in "ABC":
        takes = [r["takes"][condition] for r in rows if condition in r["takes"]]
        entry = {"n": len(takes), "tag_leak_suspects": sum(t["tag_leak_suspect"] for t in takes),
                 "asr_screened": sum(t["word_check"]["status"]!="untranscribed" for t in takes),
                 "asr_direction_matches": sum(bool(t["word_check"]["matches"]) for t in takes),
                 "asr_uncertain_language": sum(t["word_check"]["status"]=="uncertain_language" for t in takes),
                 "clipped": sum(t["clipped"] for t in takes)}
        for metric in ("duration_s","f0_span_90_10_st","f0_span_95_5_st","rms_range_db","mfcc_cosine_vs_A"):
            values = [t[metric] for t in takes if t[metric] is not None]
            entry["median_"+metric] = float(np.median(values)) if values else None
        result[condition] = entry
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--whisper-model", type=Path, help="optional local MLX Whisper directory to populate the transcript cache")
    args = parser.parse_args()
    paths = {(actor,cue): {"A": baseline(actor,cue)} for actor in TAGS for cue in CUES}
    for takes in paths.values():
        validate(takes["A"])
    with exclusive_cache():
        ledger = json.loads(LEDGER.read_text()) if LEDGER.exists() else {"takes": {}, "omitted_fields": {}}
        models = ["v3", "v4"]
        missing = any(not (PILOT/model/(a+"_"+c+".mp3")).exists() for model in models for a,c in paths)
        key = api_key() if missing else None
        if missing:
            req = urllib.request.Request(API+"models", headers={"xi-api-key": key})
            with urllib.request.urlopen(req, timeout=30) as res:
                catalog = json.load(res)
            ledger["catalog"] = {m["model_id"]: {"japanese": any(l["language_id"]=="ja" for l in m["languages"]),
                                                "tts": m["can_do_text_to_speech"], "rates": m.get("model_rates")}
                                 for m in catalog if m["model_id"] in ("eleven_v3","eleven_v4")}
            commit(ledger)
        new = []
        for model, condition in zip(models, "BC"):
            meta = ledger["catalog"].get("eleven_"+model, {})
            if not meta.get("japanese") or not meta.get("tts"):
                print(model, "unavailable for Japanese TTS")
                continue
            for (actor,cue), variants in paths.items():
                payload = payload_for(model,actor,cue)
                path, paid = render(model,actor,cue,payload,key,ledger)
                variants[condition] = path
                if paid:
                    new.append(model+"/"+actor+"_"+cue)
                    print(model,actor,cue,"validated",flush=True)
        cache = transcription_cache(paths, args.whisper_model)
    rows = analyze(paths, cache["transcripts"])
    results = summarize(rows)
    complete = all(results[k]["n"] == 12 for k in "ABC")
    preferred = min("BC", key=lambda k:(results[k]["asr_direction_matches"], results[k]["tag_leak_suspects"],
                                         -results[k]["median_mfcc_cosine_vs_A"])) if complete else None
    receipts = ledger["takes"]
    billed = sum(r["billed_characters"] for r in receipts.values()) if all("billed_characters" in r for r in receipts.values()) else None
    report = {"conditions": {"A": "Existing roster v3 single-tag performances and Yura untagged multilingual v2.",
                             "B": "eleven_v3 compound tags", "C": "eleven_v4 identical scripts"},
              "api": {"models": ledger["catalog"], "endpoint": "POST /v1/text-to-speech/{voice_id}?output_format=mp3_44100_128",
                      "omissions": ledger["omitted_fields"], "speed_note": "v3 speed 1.0; v4 omits speed (documented as ignored).",
                      "speed_source": DOC, "receipts": receipts},
              "budget": {"cap": CAP, "input_characters_total": sum(r["input_characters"] for r in receipts.values()),
                         "provider_billed_characters_total": billed, "new_requests_this_run": len(new),
                         "billed_this_run": sum(receipts[n]["billed_characters"] for n in new)
                         if all("billed_characters" in receipts[n] for n in new) else None},
              "transcription": {k: v for k,v in cache.items() if k != "transcripts"},
              "takes": rows, "summary": results,
              "recommendation": {"action": "blind_listening_shortlist" if complete else "incomplete_comparison",
                                 "first_candidate": {"B": "eleven_v3", "C": "eleven_v4"}.get(preferred),
                                 "production_rollout": False,
                                 "selection_rule": "Fewest directions matched by ASR, then fewest suspect takes, then highest median paired MFCC cosine.",
                                 "reason": "One take per condition and cue. Use the lower-flag set for the first listening pass, comparing the other model and the master for timbre. ASR can miss directions, particularly on brief interjections.",
                                 "v4_minus_v3": {metric: results["C"][metric] - results["B"][metric]
                                                 for metric in ("tag_leak_suspects","median_duration_s","median_f0_span_90_10_st",
                                                                "median_rms_range_db","median_mfcc_cosine_vs_A")
                                                 if complete and None not in (results["B"][metric], results["C"][metric])}}}
    write_json(args.out, report)
    print(json.dumps(results, indent=2))
    print("Pilot budget", report["budget"])


if __name__ == "__main__":
    main()
