"""Run Lily's two-cue Stage 1 audition with the Wave 4 MLX Python environment."""
import fcntl
from hashlib import sha256
import http.client
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

sys.dont_write_bytecode = True

from audition_anime_cast import (
    AuditionHTTPS, account_history, balance, cached_audio, model_snapshot, now, spectral_metrics,
)
from audit_audio import decode, measure_voice, path_name
from studio import API, MASTERS, ROOT, api_key
from voice_qc import recognize, score
from voice_takes import SPECS, save

CACHE = MASTERS / "audition_lily"
LEDGER = CACHE / "receipts.json"
REPORT = ROOT / "media/audio-rsi-lily-audition.json"
CAP = 1200
MODEL = "eleven_v4"
SETTINGS = {"stability": 0.5, "similarity_boost": 0.8}
SUMIRE = "KtSs8OSniRPofXnr5PeA"
CUES = {
    "soft_select": "[softly, sweet, warm] リリーにまかせて。きょうは まんかいだよっ！",
    "climax_ult": "[earnest, passionate, bright] みっつのバラ、いっしょに さいてっ！",
}
CANDIDATES = (
    ("Sameno", "hMK7c1GPJmptCzI4bQIu"),
    ("Pipi", "n7534fCgBXcPEM82JQYu"),
    ("Yui", "fUjY9K2nAIwlALOwSiwc"),
    ("Momoka", "cLHFgsz6RJ4EBhuBmR7a"),
    ("Aki", "ngvNHfiCrXLPAHcTrZK1"),
    ("Lida", "yPWBURQS57P0VcJh4deb"),
    ("Seyana Seya", "ugYcuAusTuWCSOpJD0Xd"),
    ("Konomi", "MhnQB6oLKSlS0AIJzxtO"),
    ("Kano", "OSwaPSNdfituxkWcjlkR"),
)
TRANSFER_ERRORS = (OSError, EOFError, http.client.HTTPException, subprocess.CalledProcessError, ValueError)


def plan():
    locked = {spec["voice_id"] for role, spec in SPECS.items() if role != "mecha_s"}
    ids = {voice for _, voice in CANDIDATES}
    if len(locked) != 12 or len(ids) != 9 or ids & (locked | {SUMIRE}):
        raise ValueError("Invalid or reserved audition voice ID")
    jobs = {}
    for name, voice in CANDIDATES:
        for cue, script in CUES.items():
            stem = f"{cue}-{name.lower().replace(' ', '_')}-{voice}"
            jobs[stem] = dict(name=name, voice_id=voice, cue=cue, path=path_name(CACHE / (stem + ".mp3")),
                              payload=dict(text=script, model_id=MODEL, language_code="ja", voice_settings=SETTINGS))
    if submitted(jobs) > CAP:
        raise ValueError("Audition exceeds the submitted-text cap")
    return jobs


def submitted(records):
    return sum(len(row["payload"]["text"]) for row in records.values())


def load_ledger(jobs):
    if not LEDGER.exists():
        if REPORT.exists() or any(p.name != "session.lock" for p in CACHE.iterdir()):
            raise RuntimeError("Audition artifacts exist without a receipt ledger")
        save(LEDGER, {"before": balance(), "attempts": {}})
    ledger = json.loads(LEDGER.read_text())
    records = ledger["attempts"]
    for stem, row in records.items():
        if stem not in jobs or any(row[k] != v for k, v in jobs[stem].items()):
            raise ValueError(f"Receipt identity mismatch for {stem}")
    if any(path.stem not in records for path in CACHE.glob("*.mp3")):
        raise ValueError("Found audition MP3 without its reservation")
    return ledger


def accept_audio(row, audio):
    path = ROOT / row["path"]
    part = path.with_suffix(".part")
    digest = sha256(audio).hexdigest()
    if row.get("sha256") and digest != row["sha256"]:
        raise ValueError("Recovered audio disagrees with its receipt")
    try:
        part.write_bytes(audio)
        if not decode(part, 16000, 1).size:
            raise ValueError("Empty audio")
        part.replace(path)
    finally:
        part.unlink(missing_ok=True)
    row.update(status="received", sha256=digest)


def submit(opener, ledger, stem, job):
    records = ledger["attempts"]
    if stem in records or submitted(records) + len(job["payload"]["text"]) > CAP:
        raise ValueError("Already reserved or over the submitted-text cap")
    req = urllib.request.Request(API + "text-to-speech/" + job["voice_id"] + "?output_format=mp3_44100_128",
                                 data=json.dumps(job["payload"]).encode(), headers={"Content-Type": "application/json"})
    req.add_unredirected_header("xi-api-key", api_key())
    row = dict(job, requested_utc=now(), submitted_characters=len(job["payload"]["text"]), status="pending",
               http_status=None, history_item_id=None, billed_characters=None, sha256=None)
    records[stem] = row
    ledger.pop("after", None)
    save(LEDGER, ledger)
    # Persist both the contents and the atomic rename before any billable bytes leave.
    with LEDGER.open("rb") as receipt:
        os.fsync(receipt.fileno())
    directory = os.open(CACHE, os.O_RDONLY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)
    try:
        with opener.open(req, timeout=120) as response:
            cost = response.headers.get("character-cost")
            row.update(http_status=response.status, history_item_id=response.headers.get("history-item-id"),
                       billed_characters=int(cost) if cost is not None else None)
            save(LEDGER, ledger)
            audio = response.read()
        accept_audio(row, audio)
    except urllib.error.HTTPError as error:
        with error:
            cost = error.headers.get("character-cost")
            row.update(status="http_error", http_status=error.code, history_item_id=error.headers.get("history-item-id"),
                       billed_characters=int(cost) if cost is not None else None)
    except TRANSFER_ERRORS as error:
        row["transport_error"] = type(error).__name__
    save(LEDGER, ledger)
    print(f"{row['name']} / {row['cue']}  {row['status']}  HTTP {row['http_status']}", flush=True)


def rejected(row):
    return (row["status"] == "http_error" and 400 <= row["http_status"] < 500
            and row["http_status"] not in (408, 499)
            and not row["history_item_id"] and not row["billed_characters"])


def recover(opener, ledger, row):
    """Only free GETs are allowed once a cue has a reservation."""
    local = cached_audio(row)
    if rejected(row) or (local and row["history_item_id"] and row["billed_characters"] is not None):
        return
    try:
        history = row["history_item_id"]
        if not history or row["billed_characters"] is None:
            matches = account_history(row)
            if history:
                matches = [item for item in matches if item["history_item_id"] == history]
            row.update(history_checked_utc=now(), history_matches=len(matches))
            if len(matches) == 1:
                item = matches[0]
                history = item["history_item_id"]
                cost = item["character_count_change_to"] - item["character_count_change_from"]
                if cost != row["billed_characters"]:
                    ledger.pop("after", None)
                row.update(history_item_id=history, recovered_from_history=True,
                           billed_characters=cost)
                save(LEDGER, ledger)
        if history and not local:
            req = urllib.request.Request(API + f"history/{history}/audio")
            req.add_unredirected_header("xi-api-key", api_key())
            with opener.open(req, timeout=60) as response:
                row["recovery_http_status"] = response.status
                accept_audio(row, response.read())
            row["recovered_from_history"] = True
    except urllib.error.HTTPError as error:
        with error:
            row["recovery_http_status"] = error.code
    except TRANSFER_ERRORS as error:
        row["recovery_error"] = type(error).__name__
    save(LEDGER, ledger)


def measure(path, script, small, turbo):
    digest = sha256(path.read_bytes()).hexdigest()
    file = CACHE / "analysis" / (digest + ".json")
    identity = dict(script=script, small_revision=small.name, turbo_revision=turbo.name if turbo else None)
    if file.exists():
        cached = json.loads(file.read_text())
        if cached["identity"] == identity:
            return dict(cached["measurement"], path=path_name(path))
    spoken = script.rsplit("]", 1)[-1].strip()
    raw = measure_voice(path, spoken)
    keys = ("f0_median_hz", "f0_span_90_10_st", "active_rms_dbfs", "duration_s", "active_s", "peak", "clipped")
    result = {k: round(raw[k], 6) if isinstance(raw[k], float) else raw[k] for k in keys}
    auto = recognize(path, small)
    language = auto["language"]
    japanese = auto if language == "ja" else recognize(path, small, "ja")
    similarity = score(japanese["text"], spoken, "ja")
    asr = dict(model="whisper-small-mlx", detected_language=language, automatic_transcript=auto["text"],
               japanese_decode="automatic" if language == "ja" else "conditioned",
               japanese_transcript=japanese["text"], reading_similarity=round(similarity, 4))
    if turbo and similarity < .90:
        text = recognize(path, turbo, "ja")["text"]
        asr["turbo"] = dict(model="whisper-large-v3-turbo-q4", japanese_transcript=text,
                            reading_similarity=round(score(text, spoken, "ja"), 4))
    result.update(path=path_name(path), sha256=digest, script=script, asr=asr, **spectral_metrics(path))
    file.parent.mkdir(exist_ok=True)
    save(file, dict(identity=identity, measurement=result))
    return result


def contrast(soft, climax):
    a, b = (take.get("active_rms_dbfs") for take in (soft, climax))
    return round(b - a, 6) if a is not None and b is not None else None


def baseline(small, turbo):
    result = dict(name="Sumire", voice_id=SUMIRE)
    for cue in ("select", "ultimate"):
        path = MASTERS / "roster_v3" / "mecha_s" / (cue + ".mp3")
        digest = sha256(path.read_bytes()).hexdigest()
        for receipt in (path.parent / ".attempts" / cue).glob("[0-9]*.json"):
            if not receipt.stem.isdigit():
                continue
            row = json.loads(receipt.read_text())
            if row.get("sha256") == digest and row["voice_id"] == SUMIRE:
                result[cue] = measure(path, row["payload"]["text"], small, turbo)
                break
        else:
            raise ValueError(f"Cannot verify Sumire's {cue} master against its source receipt")
    result["ultimate_minus_select_rms_db"] = contrast(result["select"], result["ultimate"])
    return result


def budget(ledger):
    rows = ledger["attempts"]
    charges = [r["billed_characters"] for r in rows.values() if r["billed_characters"] is not None]
    before, after = ledger["before"], ledger["after"]
    decrease = before["remaining"] - after["remaining"]
    spent = sum(charges)
    return dict(before=before, after=after, submitted_text_cap=CAP, submitted_characters=submitted(rows),
                charged_receipts=sum(c > 0 for c in charges), attributed_characters_spent=spent,
                account_balance_decrease=decrease, remaining_balance=after["remaining"],
                balance_decrease_outside_attributed_receipts=decrease - spent,
                unresolved_charges=[k for k, r in rows.items() if r["billed_characters"] is None and not rejected(r)])


def build_report(ledger, jobs, reference, small, turbo):
    candidates = {name: dict(name=name, voice_id=voice) for name, voice in CANDIDATES}
    measured = []
    for stem in jobs:
        row = ledger["attempts"][stem]
        candidate = candidates[row["name"]]
        if cached_audio(row):
            take = measure(ROOT / row["path"], row["payload"]["text"], small, turbo)
            measured.append(take)
        else:
            take = dict(error=row["status"] if row["status"] != "received" else "audio_unavailable",
                        http_status=row["http_status"], receipt=stem)
        candidate[row["cue"]] = take
    for candidate in candidates.values():
        candidate["climax_minus_soft_rms_db"] = contrast(candidate["soft_select"], candidate["climax_ult"])
    errors = sum(any("error" in c[k] for k in CUES) for c in candidates.values())
    summary = dict(candidates_requested=len(candidates), candidates_completed=len(candidates) - errors,
                   takes_measured=len(measured), clipped_takes=sum(t["clipped"] for t in measured), errors=errors)
    return dict(study="Stage 1 Lily (mecha_s) Firefly-style voice audition", model_id=MODEL, language_code="ja",
                voice_settings=SETTINGS, cues=CUES, budget=budget(ledger), sumire_baseline=reference,
                candidates=list(candidates.values()), summary=summary)


def print_summary(report):
    def fmt(value, spec):
        return format(value, spec) if value is not None else "—"

    print(f"{'Voice':<16} {'Soft Hz':>8} {'Ult Hz':>8} {'Δ RMS dB':>9} {'ASR soft':>9} {'ASR ult':>9}")
    for row in [*report["candidates"], report["sumire_baseline"]]:
        if row["voice_id"] == SUMIRE:
            soft, ult, delta = row["select"], row["ultimate"], row["ultimate_minus_select_rms_db"]
        else:
            soft, ult, delta = row["soft_select"], row["climax_ult"], row["climax_minus_soft_rms_db"]
        values = [fmt(t.get("f0_median_hz"), ".0f") for t in (soft, ult)]
        readings = [fmt(t.get("asr", {}).get("reading_similarity"), ".1%") for t in (soft, ult)]
        print(f"{row['name']:<16} {values[0]:>8} {values[1]:>8} {fmt(delta, '+.2f'):>9} "
              f"{readings[0]:>9} {readings[1]:>9}")
    b = report["budget"]
    print(f"{b['submitted_characters']}/{CAP} characters submitted, {b['charged_receipts']} charged receipts, "
          f"{b['attributed_characters_spent']} credits attributed. Balance {b['before']['remaining']} → "
          f"{b['remaining_balance']} (decrease {b['account_balance_decrease']}). "
          f"Outside audition receipts: {b['balance_decrease_outside_attributed_receipts']}. "
          f"Unresolved charges: {len(b['unresolved_charges'])}.")


def main():
    jobs = plan()
    small = model_snapshot("whisper-small-mlx")
    if not small:
        raise SystemExit("The local multilingual Whisper small snapshot is required.")
    turbo = model_snapshot("whisper-large-v3-turbo-q4")
    CACHE.mkdir(exist_ok=True)
    with (CACHE / "session.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        ledger = load_ledger(jobs)
        reference = baseline(small, turbo)
        opener = urllib.request.build_opener(AuditionHTTPS())
        for stem, job in jobs.items():
            if stem not in ledger["attempts"]:
                submit(opener, ledger, stem, job)
        for row in ledger["attempts"].values():
            recover(opener, ledger, row)
        if "after" not in ledger:
            ledger["after"] = balance()
            save(LEDGER, ledger)
        report = build_report(ledger, jobs, reference, small, turbo)
        # Keep even transient JSON files inside this audition's private directory.
        staged = CACHE / REPORT.name
        save(staged, report)
        staged.replace(REPORT)
    print_summary(report)
    return int(report["summary"]["errors"] > 2)


if __name__ == "__main__":
    sys.exit(main())
