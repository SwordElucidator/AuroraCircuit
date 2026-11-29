"""Screen and select Japanese recast performances with local multilingual MLX Whisper small.

Run in a Python environment with numpy, mlx-whisper and pykakasi. A local model
directory may be supplied with --model. Paid attempts and ASR results survive restarts.
"""
import argparse
from difflib import SequenceMatcher
from functools import lru_cache
from hashlib import sha256
import json
from pathlib import Path
import re
import shutil
import subprocess
import unicodedata

import numpy as np

from audit_audio import measure_voice, path_name
from pilot_emotion_tags import PHONETIC
from voice_takes import RECAST, SPECS, ROOT, api_key, attempt_path, payload, render, save, subscription, subscription_baseline, target

REPORT = ROOT / "media/audio-rsi-recast-qc.json"
LILY_REPORT = ROOT / "media/audio-rsi-lily-v2-qc.json"
OPERATOR_REPORT = ROOT / "media/audio-rsi-operator-ja-qc.json"
JA_NUMBERS = "ぜろ いち に さん よん ご ろく なな はち きゅう じゅう".split()
NAVI_DIRECTIONS = {**PHONETIC, "bright":"ブライト", "cheerful":"チアフル", "poised":"ポイズド",
                   "commanding":"コマンディング", "dramatic":"ドラマティック", "urgent":"アージェント",
                   "sharp":"シャープ", "worried":"ウォリード", "intense":"インテンス",
                   "joyful":"ジョイフル", "calm":"カーム", "sympathetic":"シンパセティック"}
RECAST_DIRECTIONS = {**NAVI_DIRECTIONS, "sweet":"スイート", "gentle":"ジェントル",
    "softly":"ソフトリー", "cute":"キュート", "serene":"セリーン", "youthful":"ユースフル",
    "clear":"クリア", "focused":"フォーカスト", "earnest":"アーネスト", "cries":"クライズ",
    "out":"アウト", "sad":"サッド", "bubbly":"バブリー", "playfully":"プレイフリー",
    "proud":"プラウド", "crisp":"クリスプ", "shocked":"ショックト", "lively":"ライブリー",
    "giggles":"ギグルズ", "frustrated":"フラストレイテッド", "quietly":"クワイエットリー",
    "cool":"クール", "breathy":"ブレシー", "weak":"ウィーク", "stern":"スターン",
    "strained":"ストレインド", "sorrowful":"ソロウフル", "solemn":"ソレム",
    "exhilarated":"エグジラレイテッド", "breathless":"ブレスレス", "heroic":"ヒロイック",
    "stoic":"ストイック", "pained":"ペインド", "resolute":"レゾリュート",
    "relieved":"リリーブド", "shaken":"シェイクン", "warm":"ウォーム",
    "passionate":"パッショネイト", "flustered":"フラスタード", "tender":"テンダー"}
NUMBERS = "zero one two three four five six seven eight nine ten".split()
# Prefer the contextual pronunciations used by these scripts.
READINGS = {"由良":"ゆら", "回廊":"かいろう", "極光":"きょっこう", "星庭":"ほしにわ", "薔薇":"ばら",
            "礼鏡":"れいきょう", "鎮魂歌":"ちんこんか", "一太刀":"ひとたち", "跪け":"ひざまずけ",
            "穿て":"うがて", "薙ぎ払う":"なぎはらう", "鈴音":"すずね",
            "deepseek": "でぃーぷしーく"}
@lru_cache
def converter():
    from pykakasi import kakasi
    return kakasi()

def norm(s, language):
    s = unicodedata.normalize("NFKC", s).lower()
    if language == "en":
        s = re.sub(r"\b(?:10|[0-9])\b", lambda m: NUMBERS[int(m[0])], s)
        return "".join(re.findall("[a-z]",s))
    for term, reading in READINGS.items():
        s = s.replace(term, reading)
    s = "".join(i["hira"] for i in converter().convert(s))
    return "".join(re.findall("[ぁ-ゖー]",s))

def score(heard, text, language):
    return SequenceMatcher(None, norm(heard,language), norm(text,language), autojunk=False).ratio()

def recognize(path, model, language=None):
    import mlx_whisper
    r = mlx_whisper.transcribe(str(path), path_or_hf_repo=str(model), temperature=0,
                               language=language, condition_on_previous_text=False, fp16=True, verbose=None)
    return {"text":r["text"].strip(), "language":r["language"]}

def navi_reading(text):
    text = unicodedata.normalize("NFKC", text).lower().replace("ko", "ケーオー")
    digits = {str(i):n for i,n in enumerate(JA_NUMBERS)} | {"30":"さんじゅう"}
    text = re.sub(r"\d+", lambda m: digits.get(m[0], m[0]), text)
    # Whisper may return the standalone countdown number as kanji.
    kanji = dict(zip("一二三四五六七八九十", JA_NUMBERS[1:]))
    text = re.sub(r"^\W*([一二三四五六七八九十])\W*$", lambda m: kanji[m[1]], text)
    # A final small tsu marks an abrupt release ("にっ！") without changing the word.
    return norm(text, "ja").removesuffix("っ")

def navi_score(texts, spoken):
    expected = navi_reading(spoken)
    return max(SequenceMatcher(None, navi_reading(t), expected, autojunk=False).ratio() for t in texts)

def navi_direction_matches(texts, directions):
    return [w for w in directions if any(re.search(r"\b"+w+r"\b", t, re.I)
            or (w in NAVI_DIRECTIONS and norm(NAVI_DIRECTIONS[w],"ja") in norm(t,"ja")) for t in texts)]

def recast_directions(texts, directions, spoken):
    # A legitimate loanword such as クリア in the script is not evidence of a leaked tag.
    expected = norm(spoken, "ja")
    readings = [norm(t, "ja") for t in texts]
    matches = []
    for word in directions:
        kana = norm(RECAST_DIRECTIONS[word], "ja") if word in RECAST_DIRECTIONS else None
        if any(re.search(r"\b" + word + r"\b", t, re.I) for t in texts) or (
                kana and any(t.count(kana) > expected.count(kana) for t in readings)):
            matches.append(word)
    return matches

def inspect(actor, cue, path, model):
    receipt = json.loads(path.with_suffix(".json").read_text())
    script = receipt["payload"]["text"]
    spoken = re.sub(r"\[[^\]]+\]", "", script).strip()
    lang = SPECS[actor]["language_code"]
    cache = path.with_suffix(".inspection.json")
    row = json.loads(cache.read_text()) if cache.exists() else {}
    if row.get("sha256") != receipt["sha256"] or row.get("whisper_model") != model.name:
        row = {**receipt,"whisper_model":model.name,"path":path_name(path)}
        row["metrics"] = measure_voice(path, spoken)
        row["asr"] = recognize(path, model, lang if actor == "operator" else None)
        if row["asr"]["language"] != lang:
            row["language_conditioned_asr"] = recognize(path, model, lang)
        save(cache, row)
    metrics = row["metrics"]
    if "tag_leak_suspect" in metrics:
        metrics["legacy_cadence_suspect"] = metrics.pop("tag_leak_suspect")
        metrics["legacy_cadence_flags"] = metrics.pop("flags")
    records = [row["asr"]] + ([row["language_conditioned_asr"]] if "language_conditioned_asr" in row else [])
    texts = [r["text"] for r in records]
    directions = re.findall("[a-z]+", " ".join(re.findall(r"\[([^\]]+)\]", script)).lower())
    row["direction_matches"] = [word for word in directions if any(
        re.search(r"\b"+word+r"\b", t, flags=re.I) or PHONETIC.get(word, "\0") in t for t in texts)]
    reasons = []
    if metrics["clipped"]:
        reasons.append("clipped")
    if metrics["peak"] < .015 or metrics["active_s"] < .04:
        reasons.append("silent")
    if metrics["duration_s"] > 4.2:
        reasons.append("duration")
    if metrics["estimated_mora"] >= 4 and metrics["duration_per_mora_s"] > .42:
        reasons.append("cadence")
    similarity = max(score(t,spoken,lang) for t in texts)
    if actor == "operator":
        countdown = cue.startswith("count_")
        if countdown and "silent" not in reasons:
            from roster_studio import RATE, trim_take
            row["playable_duration_s"] = len(trim_take(path, True)) / RATE
            if row["playable_duration_s"] >= .9:
                reasons.append("countdown_duration")
        threshold = 1.0 if countdown else .95
        similarity = navi_score(texts, spoken)
        if similarity < threshold:
            from voice_review import secondary
            row["secondary"] = secondary(path,lang,row)
            texts.extend(r["text"] for r in row["secondary"])
            similarity = navi_score(texts, spoken)
        if similarity < threshold:
            reasons.append("operator_reading")
        row["direction_matches"] = navi_direction_matches(texts, directions)
    elif lang == "en":
        if not any(norm(t,lang) == norm(spoken,lang) for t in texts):
            reasons.append("operator_reading")
    elif actor in RECAST:
        from voice_review import reading, secondary
        expected = reading(spoken, "ja")
        def similarity_to_script():
            return max(SequenceMatcher(None, reading(t,"ja"), expected, autojunk=False).ratio() for t in texts)
        similarity = similarity_to_script()
        # Whisper often represents a nonlexical wince with a different vowel or only punctuation.
        interjection = bool(re.fullmatch(r"[あいうえおはひふほくぐちつぬむやせきゃゅょたっー]{1,4}", expected)
                            and cue in ("hurt","hurt_2","melee","melee_2"))
        row["nonlexical_interjection"] = interjection
        threshold = .80
        if not interjection and (similarity < threshold or any(
                k in SPECS[actor]["lines"][cue] and not any(v in norm(t,lang) for t in texts)
                for k,v in READINGS.items())):
            row["secondary"] = secondary(path, lang, row)
            texts.extend(r["text"] for r in row["secondary"])
            similarity = similarity_to_script()
        if not interjection and similarity < threshold:
            reasons.append("reading_mismatch")
        row["direction_matches"] = recast_directions(texts, directions, spoken)
    elif metrics["estimated_mora"] >= 4:
        if row["asr"]["language"] != lang and similarity < .65:
            reasons.append("language_drift")
        elif similarity < .45:
            reasons.append("reading_mismatch")
    row["reading_similarity"] = similarity
    if row["direction_matches"]:
        reasons.append("spoken_direction")
    for key, kana in READINGS.items():
        if key in SPECS[actor]["lines"][cue] and not any(
                kana in norm(t,lang) or key in t for t in texts):
            reasons.append("key_reading:"+key)
    row["flags"] = reasons
    return row

def review_exhausted(actor, cue, attempts, model):
    """Resolve exact written Japanese matches or an explicitly documented same-voice comp."""
    from voice_review import adjudicate
    accepted, chosen = adjudicate(actor, cue, attempts, model, ROOT)
    if accepted or actor not in RECAST:
        return accepted, chosen

    # Kana dictionaries can give a different standalone reading for a correctly recognized kanji.
    def written(text):
        return re.sub(r"[^一-龯々ぁ-ゖァ-ヺーa-z0-9]", "", unicodedata.normalize("NFKC", text).lower())
    for raw in attempts:
        verdict = raw.get("offline_review")
        if not verdict or set(verdict["flags"]) != {"reading_mismatch"}:
            continue
        texts = [r["text"] for r in [verdict["asr"], *verdict["secondary"]]]
        exact = next((t for t in texts if written(t) == written(SPECS[actor]["lines"][cue])), None)
        if exact:
            verdict.update(flags=[], exact_written_transcript=exact)
            return raw, ROOT/verdict["path"]
    recipe = SPECS[actor].get("recast_comp", {}).get(cue)
    if not recipe:
        return None, None
    from audit_audio import decode
    rate = 44100
    parts = []
    for spec in recipe["parts"]:
        path = attempt_path(actor, cue, spec["attempt"])
        if sha256(path.read_bytes()).hexdigest() != spec["sha256"]:
            raise ValueError(f"{actor}/{cue}: comp source changed")
        x = decode(path, rate, 1)
        end = round(rate * spec["end_s"]) if "end_s" in spec else len(x)
        parts.append(x[round(rate * spec["start_s"]):end].copy())
    head, tail = parts
    n = round(rate * recipe["crossfade_s"])
    head[:n] *= np.linspace(0, 1, n)
    head[-n:] *= np.linspace(1, 0, n)
    tail[:n] *= np.linspace(0, 1, n)
    signal = np.concatenate((head[:-n], head[-n:] + tail[:n], tail[n:]))
    index = recipe["parts"][0]["attempt"]
    raw = attempts[index]
    dest = attempt_path(actor, cue, index).with_name("selected-comp.mp3")
    subprocess.run(["ffmpeg","-y","-v","error","-f","f32le","-ar",str(rate),"-ac","1",
                    "-i","-","-b:a","192k",str(dest)],input=signal.astype("<f4").tobytes(),check=True)
    receipt = json.loads(attempt_path(actor,cue,index).with_suffix(".json").read_text())
    save(dest.with_suffix(".json"), {**receipt, "comp":recipe, "sha256":sha256(dest.read_bytes()).hexdigest()})
    row = inspect(actor, cue, dest, model)
    if row["flags"]:
        return None, None
    raw["offline_review"] = row
    return raw, dest

def energy(row, routine):
    # Either a clearly raised register or greater vocal intensity can convey the accent.
    m = row["metrics"]
    hz = [r["metrics"]["f0_median_hz"] for r in routine]
    db = [r["metrics"]["active_rms_dbfs"] for r in routine]
    pitch = 12*np.log2(m["f0_median_hz"]/np.mean(hz)) if all(hz) and m["f0_median_hz"] else None
    level = m["active_rms_dbfs"]-np.mean(db) if all(x is not None for x in [m["active_rms_dbfs"],*db]) else None
    return {"pitch_delta_st":pitch, "rms_delta_db":level}

def process(actors, model):
    key = api_key()
    operator = set(actors) == {"operator"}
    if not operator and not set(actors) <= set(RECAST):
        raise ValueError("Only recast fighters may enter the recast QC ledger")
    lily = set(actors) == {"mecha_s"}
    report_path = LILY_REPORT if lily else OPERATOR_REPORT if operator else REPORT
    before = subscription_baseline(actors)
    if not before.exists():
        save(before,subscription(key))
    report = json.loads(report_path.read_text()) if report_path.exists() else {"takes":{}}
    rows = report["takes"]
    report["methods"] = {
        "asr":"Local MLX Whisper small, automatic language, greedy unprompted decoding; second pass in target language on disagreement.",
        "reading":"Kana-normalized script/transcript similarity, explicit named readings and exact English callouts. Short interjections have unreliable language ID.",
        "acoustic":"Native peak >= 0.999, silence, duration > 4.2 s, or > 0.42 s per mora for lines with four or more morae.",
        "contrast":"Each climax must exceed the actor’s two routine calls by at least 1.5 semitones or 2 dB active RMS.",
        "adjudication":"After the three v4 attempts and one v3 fallback, recheck ambiguous readings offline with unprompted Whisper large-v3-turbo and Japanese kana CTC. Reinspect any silence or isolated-wince edit. Paid raw audio and verdicts are retained.",
    }
    if not operator:
        report["methods"]["adjudication"] += (" An exact unprompted transcription of the written line can resolve "
            "a dictionary-reading ambiguity. A hash-locked comp uses only the same actor's recorded cue attempts "
            "and passes a fresh ASR, tag and acoustic inspection.")
        report["cast"] = {a: {k:SPECS[a][k] for k in ("voice","voice_id","model_id","language_code","voice_settings")}
                          for a in (("mecha_s",) if lily else RECAST)}
        report["methods"]["reading"] = ("Pykakasi kana similarity >=0.80 for lexical cues and explicit named readings. "
            "Ambiguous lexical readings also use Japanese Whisper turbo and kana CTC. Short nonlexical winces "
            "use acoustic and direction-leak gates. All transcripts screen English tags and their Japanese readings.")
    report["before"] = json.loads(before.read_text())
    if operator:
        report["voice"] = SPECS["operator"]["voice"]
        report["voice_id"] = SPECS["operator"]["voice_id"]
        probes = before.parent/".attempts/_availability"
        report["availability_probes"] = [json.loads(p.read_text()) for p in sorted(probes.glob("*.json"))]
        report["methods"] = {
            "asr":"Local MLX Whisper small, unprompted Japanese. Ambiguous readings also use Whisper large-v3-turbo and Japanese kana CTC when installed.",
            "reading":"Pykakasi kana similarity >= 0.95. Countdown requires an exact normalized reading. Screen English and phonetic performance tags in transcripts.",
            "acoustic":"Native peak < 0.999, peak >= 0.015, active span >= 0.04 s, raw duration <= 4.2 s and mastered countdown slice < 0.9 s.",
            "retries":"Initial v4, up to two v4 retakes, then one v3 fallback."
        }
    for actor in actors:
        selected = {}
        cues = SPECS[actor]["lines"]
        order = list(dict.fromkeys((["sortie","main_shot"] if actor!="operator" else [])+list(cues)))
        for cue in order:
            existing = rows.get(f"{actor}/{cue}", {})
            if existing.get("accepted") is not None:
                first = existing["attempts"][0]
                take = existing["attempts"][existing["accepted"]]
                approved = take.get("offline_review", take)
                dest = target(actor, cue)
                if (first["payload"] == payload(actor, cue, 0) and first["whisper_model"] == model.name and
                        first["voice_id"] == SPECS[actor]["voice_id"] and dest.is_file() and
                        sha256(dest.read_bytes()).hexdigest() == approved["sha256"]):
                    selected[cue] = approved
                    continue
            attempts = []
            reasons = []
            for i in range(4):
                path = render(actor,cue,i,key,reasons)
                row = inspect(actor,cue,path,model)
                if cue in ("ultimate","awaken") and all(k in selected for k in ("sortie","main_shot")):
                    compare = energy(row,[selected["sortie"],selected["main_shot"]])
                    row["climax_vs_routine"] = compare
                    if (compare["pitch_delta_st"] or 0)<1.5 and (compare["rms_delta_db"] or 0)<2:
                        row["flags"].append("contrast")
                attempts.append(row)
                reasons = row["flags"]
                if not reasons:
                    break
            dest = target(actor,cue)
            accepted = next((r for r in attempts if not r["flags"]),None)
            chosen = ROOT/accepted["path"] if accepted else None
            if not accepted:
                accepted, chosen = review_exhausted(actor,cue,attempts,model)
            if accepted:
                selected[cue] = accepted
                tmp = dest.with_suffix(".tmp")
                shutil.copyfile(chosen,tmp)
                tmp.replace(dest)
            rows[f"{actor}/{cue}"] = {"accepted":accepted["attempt"] if accepted else None,
                                      "target":path_name(dest), "selected_source":path_name(chosen) if chosen else None, "attempts":attempts}
            print(actor,cue, [r["flags"] for r in attempts],flush=True)
            save(report_path,report)
    attempts = [r for entry in rows.values() for r in entry["attempts"]]
    report["after"] = subscription(key)
    if not report.get("after_recording") or report.get("recording_attempt_count") != len(attempts):
        report["after_recording"] = report["after"]
        report["recording_attempt_count"] = len(attempts)
    report["summary"] = {"cues":len(rows),"accepted":sum(t["accepted"] is not None for t in rows.values()),
                         "attempts":len(attempts),"retries":len(attempts)-len(rows),
                         "v3_attempts":sum(r["attempt"]==3 for r in attempts),
                         "input_characters":sum(r["input_characters"] for r in attempts),
                         "billed_characters":sum(r["billed_characters"] for r in attempts) if all(
                             r["billed_characters"] is not None for r in attempts) else None,
                         "unresolved":[k for k,v in rows.items() if v["accepted"] is None]}
    approved = [entry["attempts"][entry["accepted"]] for entry in rows.values() if entry["accepted"] is not None]
    final = [r.get("offline_review",r) for r in approved]
    report["summary"].update(v3_selected=sum(r["attempt"]==3 for r in approved),
                             v4_retries=sum(r["attempt"] in (1,2) for r in attempts),
                             editorial_trims=sum(bool(r.get("trim_bounds_s")) for r in final),
                             offline_adjudications=sum("offline_review" in r for r in approved),
                             editorial_comps=sum(bool(r.get("comp")) for r in final),
                             final_tag_leaks=sum("spoken_direction" in r["flags"] for r in final),
                             final_clipped=sum(r["metrics"]["clipped"] for r in final),
                             final_silent=sum(r["metrics"]["peak"]<.015 for r in final))
    if report["summary"]["billed_characters"] is not None:
        account_delta = report["before"]["remaining"] - report["after_recording"]["remaining"]
        report["summary"]["account_delta_during_recording"] = account_delta
        report["summary"]["account_delta_unattributed_to_receipts"] = account_delta-report["summary"]["billed_characters"]
        if operator and all(p.get("billed_characters") is not None for p in report["availability_probes"]):
            probe_cost = sum(p["billed_characters"] for p in report["availability_probes"])
            total = report["summary"]["billed_characters"] + probe_cost
            report["summary"].update(probe_credits=probe_cost, total_receipted_credits=total,
                                     account_delta_unattributed_to_receipts=account_delta-total)
    save(report_path,report)
    return report

def main(actors=None, model=None):
    if model is None:
        cache = Path.home()/".cache/huggingface/hub/models--mlx-community--whisper-small-mlx/snapshots"
        weights = next(cache.glob("*/weights.npz"),None)
        if weights is None:
            raise SystemExit("Supply --model with the local multilingual MLX Whisper small directory.")
        model = weights.parent
    if not (model/"config.json").is_file():
        raise SystemExit(f"Missing local Whisper model in {model}")
    actors = list(actors or RECAST)
    unresolved = []
    for group in ([a for a in actors if a != "operator"], [a for a in actors if a == "operator"]):
        if group:
            unresolved.extend(process(group, model)["summary"]["unresolved"])
    if unresolved:
        raise SystemExit("Unresolved takes: "+", ".join(unresolved))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model",type=Path)
    parser.add_argument("actors",nargs="*",choices=None)
    args = parser.parse_args()
    main(args.actors,args.model)
