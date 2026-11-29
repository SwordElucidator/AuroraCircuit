"""Record or resume the 18 Stage 1 Lily audition takes with the local MLX venv."""
import fcntl
import http.client
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

from audition_anime_cast import (
    AuditionHTTPS, account_history, balance, cached_audio, model_snapshot, now, spectral_metrics,
)
from audition_lily_firefly import accept_audio, contrast, rejected
from audit_audio import measure_voice, path_name
from studio import API, MASTERS, ROOT, api_key
from voice_qc import recast_directions, recognize, score
from voice_takes import SPECS, save

CACHE = MASTERS / "audition_lily_v2"
LEDGER = CACHE / "receipts.json"
REPORT = ROOT / "media/audio-rsi-lily-v2-audition.json"
MODEL = "eleven_v4"
SETTINGS = {"stability": 0.5, "similarity_boost": 0.8}
CAP = 1200  # Submitted characters, including explicitly rejected rate-limited requests.
CUES = {
    "select": "[gentle, sweet, warm] リリーにまかせて。きょうは まんかいだよっ！",
    "mecha_main": "[earnest, sweet, bright] きかんほう、いくよっ！",
    "ultimate": "[earnest, passionate, bright] みっつのバラ、いっしょに さいてっ！",
}
CANDIDATES = {
    "Lida": "yPWBURQS57P0VcJh4deb", "Momoka": "cLHFgsz6RJ4EBhuBmR7a",
    "kagura": "JDbrk1l8iJW80Ln72Hoj", "Sakura": "gHBfNp2PWSyFgpPlzCOd",
    "MEI.": "Raa94hHxcH2itBN60mKp", "Yuna": "GSFvrPXzdN7bQvY4mEAd",
}
PREVIOUS = {"KtSs8OSniRPofXnr5PeA", "n7534fCgBXcPEM82JQYu"}  # Sumire and Pipi
NETWORK_ERRORS = (OSError, EOFError, http.client.HTTPException)


def plan():
    locked = {actor: spec["voice_id"] for actor, spec in SPECS.items() if actor != "mecha_s"}
    ids = set(CANDIDATES.values())
    if len(locked) != 14 or len(set(locked.values())) != 14 or len(ids) != 6:
        raise ValueError("Unexpected locked cast or duplicate candidate ID")
    if ids & (set(locked.values()) | PREVIOUS | {SPECS["mecha_s"]["voice_id"]}):
        raise ValueError("Candidate uses a reserved voice")
    jobs = {}
    for name, voice in CANDIDATES.items():
        for cue, line in CUES.items():
            stem = name.lower().rstrip(".") + "-" + cue
            jobs[stem] = dict(name=name, voice_id=voice, cue=cue, path=path_name(CACHE / (stem + ".mp3")),
                              payload=dict(text=line, model_id=MODEL, language_code="ja", voice_settings=SETTINGS))
    if sum(len(job["payload"]["text"]) for job in jobs.values()) > CAP:
        raise ValueError("Plan exceeds submitted-character budget")
    return jobs, locked


def persist(ledger):
    save(LEDGER, ledger)
    with LEDGER.open("rb") as file:
        os.fsync(file.fileno())
    directory = os.open(CACHE, os.O_RDONLY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)


def load_ledger(jobs):
    if not LEDGER.exists():
        if REPORT.exists() or any(p.name != "session.lock" for p in CACHE.iterdir()):
            raise ValueError("Existing audition artifacts have no receipt ledger")
        persist(dict(before=balance(), attempts={}))
    ledger = json.loads(LEDGER.read_text())
    for stem, attempts in ledger["attempts"].items():
        if not attempts or any(any(row[k] != v for k, v in jobs[stem].items()) for row in attempts):
            raise ValueError(f"Receipt identity mismatch for {stem}")
        if any(not rejected(row) or row["http_status"] != 429 for row in attempts[:-1]):
            raise ValueError(f"Ambiguous repeated reservation for {stem}")
    if any(p.stem not in ledger["attempts"] for p in CACHE.glob("*.mp3")):
        raise ValueError("Found an MP3 without a receipt")
    return ledger


def post(opener, job, stem, ledger):
    attempts = ledger["attempts"].get(stem, [])
    if attempts and not (rejected(attempts[-1]) and attempts[-1]["http_status"] == 429 and len(attempts) < 4):
        raise ValueError(f"Already reserved {stem}")
    used = sum(r["submitted_characters"] for seq in ledger["attempts"].values() for r in seq)
    size = len(job["payload"]["text"])
    if used + size > CAP:
        raise ValueError("Submitted-character cap reached")
    req = urllib.request.Request(API + "text-to-speech/" + job["voice_id"] + "?output_format=mp3_44100_128",
                                 data=json.dumps(job["payload"]).encode(), headers={"Content-Type": "application/json"})
    req.add_unredirected_header("xi-api-key", api_key())
    row = dict(job, requested_utc=now(), status="pending", submitted_characters=size,
               http_status=None, history_item_id=None, billed_characters=None, sha256=None)
    ledger["attempts"].setdefault(stem, []).append(row)
    ledger.pop("after", None)
    persist(ledger)
    try:
        with opener.open(req, timeout=120) as response:
            cost = response.headers.get("character-cost")
            row.update(history_item_id=response.headers.get("history-item-id"), http_status=response.status,
                       billed_characters=int(cost) if cost is not None else None)
            persist(ledger)
            accept_audio(row, response.read())
    except urllib.error.HTTPError as error:
        with error:
            cost = error.headers.get("character-cost")
            row.update(status="http_error", http_status=error.code, history_item_id=error.headers.get("history-item-id"),
                       billed_characters=int(cost) if cost is not None else None)
    except NETWORK_ERRORS as error:
        row["transport_error"] = type(error).__name__
    persist(ledger)
    print(stem, row["status"], row["http_status"], flush=True)
    return row


def recover(opener, row, ledger):
    if rejected(row):
        return
    if not row["history_item_id"] or row["billed_characters"] is None:
        matches = account_history(row)
        if row["history_item_id"]:
            matches = [m for m in matches if m["history_item_id"] == row["history_item_id"]]
        row.update(history_checked_utc=now(), history_matches=len(matches))
        if len(matches) == 1:
            item = matches[0]
            row.update(history_item_id=item["history_item_id"],
                       billed_characters=item["character_count_change_to"] - item["character_count_change_from"])
        persist(ledger)
    if not cached_audio(row) and row["history_item_id"]:
        req = urllib.request.Request(API + "history/" + row["history_item_id"] + "/audio")
        req.add_unredirected_header("xi-api-key", api_key())
        with opener.open(req, timeout=60) as response:
            accept_audio(row, response.read())
        row["recovered_from_history"] = True
        persist(ledger)


def measure(row, small, turbo):
    path = ROOT / row["path"]
    script = row["payload"]["text"]
    spoken = script.rsplit("]", 1)[1].strip()
    raw = measure_voice(path, spoken)
    keys = ("f0_median_hz", "f0_span_90_10_st", "active_rms_dbfs", "duration_s", "active_s", "peak", "clipped")
    auto = recognize(path, small)
    ja = auto if auto["language"] == "ja" else recognize(path, small, "ja")
    second = recognize(path, turbo, "ja")
    texts = [auto["text"], ja["text"], second["text"]]
    def transcript_result(text):
        # These lines use 今日は for "today" and 行くよ for "here we go".
        contextual = text.replace("今日は", "きょうは").replace("行くよ", "いくよ")
        return dict(japanese_transcript=text, raw_reading_similarity=score(text, spoken, "ja"),
                    reading_similarity=score(contextual, spoken, "ja"))

    asr = dict(detected_language=auto["language"], automatic_transcript=auto["text"],
               **transcript_result(ja["text"]), turbo=transcript_result(second["text"]),
               direction_matches=recast_directions(texts, re.findall("[a-z]+", script.split("]")[0]), spoken))
    return dict(path=row["path"], sha256=row["sha256"], history_item_id=row["history_item_id"],
                billed_credits=row["billed_characters"], script=script, asr=asr,
                **{k: raw[k] for k in keys}, **spectral_metrics(path))


def run(jobs, locked, small, turbo):
    ledger = load_ledger(jobs)
    opener = urllib.request.build_opener(AuditionHTTPS())
    for stem, job in jobs.items():
        seq = ledger["attempts"].get(stem, [])
        row = seq[-1] if seq else post(opener, job, stem, ledger)
        while rejected(row) and row["http_status"] == 429 and len(ledger["attempts"][stem]) < 4:
            time.sleep(2 ** len(ledger["attempts"][stem]))
            row = post(opener, job, stem, ledger)
        recover(opener, row, ledger)
        if not cached_audio(row) or not row["history_item_id"] or row["billed_characters"] is None:
            raise RuntimeError(f"{stem} has no verified audio or billing receipt ({row['status']}, HTTP {row['http_status']})")
    if "after" not in ledger:
        ledger["after"] = balance()
        persist(ledger)
    rows = [r for seq in ledger["attempts"].values() for r in seq]
    spent = sum(r["billed_characters"] or 0 for r in rows)
    delta = ledger["before"]["remaining"] - ledger["after"]["remaining"]
    if delta != spent and "immediate_after" not in ledger:
        # The subscription endpoint can lag behind the individual response receipts.
        ledger["immediate_after"] = ledger["after"]
        ledger["after"] = balance()
        delta = ledger["before"]["remaining"] - ledger["after"]["remaining"]
        persist(ledger)
    candidates = {name: dict(name=name, voice_id=voice) for name, voice in CANDIDATES.items()}
    for stem in jobs:
        row = ledger["attempts"][stem][-1]
        candidates[row["name"]][row["cue"]] = measure(row, small, turbo)
    for entry in candidates.values():
        entry["ultimate_minus_select_rms_db"] = contrast(entry["select"], entry["ultimate"])
    report = dict(study="Lily Stage 1 Firefly v2", model_id=MODEL, language_code="ja", voice_settings=SETTINGS,
                  cues=CUES, locked_cast=locked, excluded_previous_ids=sorted(PREVIOUS),
                  whisper_models=dict(small=small.name, turbo=turbo.name),
                  metrics="F0 span is P90–P10 in semitones. Centroid uses active-frame magnitude. Air is 4–10 kHz / 0.3–4 kHz. Thickness is 80–300 Hz / 0.8–4 kHz. ASR scores compare kana readings with contextual 今日は=きょうは and 行くよ=いくよ. Raw scores preserve the default dictionary readings.",
                  candidates=list(candidates.values()), measured_takes=len(jobs),
                  budget=dict(receipts=path_name(LEDGER), submitted_character_cap=CAP, requests=len(rows),
                              submitted_characters=sum(r["submitted_characters"] for r in rows),
                              billed_credits=spent, before=ledger["before"], after=ledger["after"],
                              immediate_after=ledger.get("immediate_after", ledger["after"]),
                              account_delta=delta, unattributed_delta=delta-spent))
    save(REPORT, report)
    print(f"{len(jobs)} takes measured, {spent} credits", flush=True)


def main():
    os.environ.pop("ELEVENLABS_API_KEY", None)  # studio.api_key() must select the macOS Keychain.
    jobs, locked = plan()
    small = model_snapshot("whisper-small-mlx")
    turbo = model_snapshot("whisper-large-v3-turbo-q4")
    if not small or not turbo:
        sys.exit("Both local MLX Whisper snapshots are required")
    CACHE.mkdir(exist_ok=True)
    with (CACHE / "session.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        run(jobs, locked, small, turbo)


if __name__ == "__main__":
    main()
