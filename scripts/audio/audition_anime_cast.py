"""Run the Stage 1B audition with the Wave 4 Python/MLX environment and ffmpeg.

    python -B scripts/audio/audition_anime_cast.py

The first run records the shortlist. Subsequent runs reuse the receipts, MP3s,
measurements and dated subscription snapshot. No production master is opened for writing.
"""
import fcntl
import http.client
from contextlib import contextmanager
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

sys.dont_write_bytecode = True
import numpy as np

from audit_audio import decode, frames, measure_voice, path_name
from studio import API, MASTERS, ROOT, api_key
from voice_qc import recognize, score
from voice_takes import SPECS, save, subscription, target


CACHE = MASTERS / "audition_v3"
REPORT = ROOT / "media/audio-rsi-recast-audition.json"
LEDGER = CACHE / "receipts.json"
CAP = 1500
OPERATOR = "5I5dvUIAoHkJi5p41hL1"
BASELINE = "UiDW9qKjB9LaJDdoINsZ"
SETTINGS = {"stability": 0.5, "similarity_boost": 0.8}
LINES = {
    "mecha_s": "[sweet, gentle, bright] ゆめみたい……リリー、はっしんしますっ！",
    "caster_a": "[soft, serene, youthful] ほしのひかりよ、どうかみちびいて……！",
    "chloe": "[cheerful, cute, bubbly] クロエ、せつぞくかんりょう！おまかせくださいっ！",
    "eleanor": "[poised, bright, refined] ほしぼしよ、わたくしのてのひらで おどりなさい！",
    "yura": "[playful, lively, cute] ゆら、いきますっ！つかまえちゃうよっ！",
    "rin": "[determined, crisp, energetic] れい！いっぽん、おねがいしますっ！",
    "pyro_f": "[quietly, cool, delicate] ゆきのむこうから……こおらせてあげる。",
    "knight_x": "[stern, proud, fierce] ひいろのつばさよ、いまこそ さいだんを！",
    "melody": "[exhilarated, bright, playful] こちらメロディ！ライブみたいに きめてくよっ！",
    "dual_k": "[confident, fierce] さきにいくぜ！せなかは まかせたっ！",
    "polearm_z": "[calm, commanding, heroic] わが りゅうそうのまえに、みちをひらけ！",
}
# Role, library voice name, provider ID, supplied casting direction.
SHORTLIST = [
    ("mecha_s", "Sumire", "KtSs8OSniRPofXnr5PeA", "tender, balanced and soft"),
    ("mecha_s", "Mei", "Raa94hHxcH2itBN60mKp", "friendly, clear and soft"),
    ("mecha_s", "Sakura", "gHBfNp2PWSyFgpPlzCOd", "sweet and gentle"),
    ("mecha_s", "Sameno", "hMK7c1GPJmptCzI4bQIu", "sweet, calming, crystal-clear"),
    ("caster_a", "Suzu", "6awt6FKyZGV0HyQEwisX", "cute, clear and calm teenage anime"),
    ("caster_a", "Izayoi", "cpUQFbEcX3tjJdSSiDPb", "serene, soft and whispery"),
    ("caster_a", "kagura", "JDbrk1l8iJW80Ln72Hoj", "clear, tender, delicate anime"),
    ("caster_a", "Sakuya", "8kgj5469z1URcH4MB2G4", "dreamy yet cool anime girl"),
    ("chloe", "Pipi", "n7534fCgBXcPEM82JQYu", "cute anime"),
    ("chloe", "Irohauta", "uYwU1hsbnP5viqq9qhob", "high-pitched playful cute anime"),
    ("chloe", "Hina", "lhTvHflPVOqgSWyuWQry", "very cute kawaii anime idol"),
    ("chloe", "KawaIIchan", "orJJwOpc1v9dJbhXKsPq", "sweet, youthful anime idol"),
    ("eleanor", "Leira", "SYjaeawCEiQrxiyl1IWh", "elegant aristocratic young lady"),
    ("eleanor", "Yuko", "J6YFreR6shJoaDfv7tLf", "clear, bright, high-toned"),
    ("eleanor", "Yuna", "GSFvrPXzdN7bQvY4mEAd", "cute, bright, youthful anime"),
    ("yura", "Unya", "OPMFuXBnkGNrWUx7xtZY", "sweet, high-pitched, bright, playful"),
    ("yura", "Nao", "iTqcz0mjbxzCZAfsqojU", "cute, playful, bright, teasing"),
    ("yura", "Kano", "OSwaPSNdfituxkWcjlkR", "energetic, cheerful anime girl"),
    ("yura", "Romaco", "KgETZ36CCLD1Cob4xpkv", "lovely, cheerful anime"),
    ("rin", "itsuki", "oAlEJuW30knHWhA6cF0e", "dynamic energetic anime girl"),
    ("rin", "Mitsuki", "gARvXPexe5VF3cKZBian", "lively, vibrant young anime"),
    ("pyro_f", "Yuki", "JTlYtJrcTzPC71hMLOxo", "youthful, calm teenage anime"),
    ("knight_x", "Amuro", "9wuWjGIR6FYAWDzxx9um", "versatile expressive anime VA"),
    ("knight_x", "Kaori", "mDxkcO3nsRCNeB4si9qg", "composed young anime"),
    ("knight_x", "Kagami", "ScazEYvwuU9vkWE1NJuE", "crisp, articulate young"),
    ("dual_k", "Nayuta", "ZcX76PwFSkrkyI78RBTK", "cool edgy anime hero"),
    ("dual_k", "Masaki", "WgK8RclhnOEJ7ks32p7h", "young, bright, boyish edge"),
    ("dual_k", "Minto", "lfG6BR3yQRoBrnUm4Z8N", "bright expressive male"),
    ("polearm_z", "Azel", "FWySLPyI58wEujI5OCqQ", "dramatic commanding anime hero"),
    ("polearm_z", "Aira", "cGbEKHsmg38m62yxIWFk", "cool fantasy hero"),
    ("polearm_z", "Hiro", "E6Kc2m06tkvciUiqnUhB", "cool restrained young male"),
]
MELODY_POOL = ["Hina", "KawaIIchan", "Kano", "Romaco", "Nao"]
VOICES = {name: voice for _, name, voice, _ in SHORTLIST}


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def balance():
    for attempt in range(3):
        try:
            return {**subscription(api_key()), "checked_utc": now()}
        except OSError:
            if attempt == 2:
                raise
            time.sleep(1 + attempt)


@contextmanager
def session():
    CACHE.mkdir(exist_ok=True)
    with (CACHE / "session.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if not LEDGER.exists():
            if any(CACHE.glob("*.mp3")):
                raise RuntimeError("Existing audition MP3s have no receipt ledger")
            save(LEDGER, {"before": balance(), "attempts": {}})
        yield json.loads(LEDGER.read_text())


def cached_audio(record):
    path = ROOT / record["path"]
    return path.is_file() and record.get("sha256") == sha256(path.read_bytes()).hexdigest()


class AuditionConnection(http.client.HTTPSConnection):
    def request(self, *args, **kwargs):
        # Connect before entering http.client's HTTP request state machine.
        # Only the DNS/proxy/TLS setup is retried; the body is sent once.
        for attempt in range(3):
            try:
                self.connect()
                break
            except OSError:
                self.close()
                if attempt == 2:
                    raise
                time.sleep(1 + attempt)
        return super().request(*args, **kwargs)


class AuditionHTTPS(urllib.request.HTTPSHandler):
    def https_open(self, request):
        return self.do_open(AuditionConnection, request)


def account_history(record):
    """A v4 history item may carry both text and voice ID inside dialogue."""
    start = int(datetime.fromisoformat(record["requested_utc"]).timestamp())
    query = dict(source="TTS", model_id="eleven_v4", date_after_unix=start - 10,
                 date_before_unix=start + 240, page_size=100)
    matches = []
    while True:
        url = API + "history?" + urllib.parse.urlencode(query)
        request = urllib.request.Request(url, headers={"xi-api-key": api_key()})
        for attempt in range(3):
            try:
                with urllib.request.urlopen(request, timeout=30) as response:
                    page = json.load(response)
                break
            except (OSError, EOFError):
                if attempt == 2:
                    raise
                time.sleep(1)
        for item in page["history"]:
            lines = item.get("dialogue") or [item]
            if (len(lines) == 1 and lines[0].get("text") == record["payload"]["text"]
                    and lines[0].get("voice_id") == record["voice_id"]
                    and item["model_id"] == record["payload"]["model_id"]):
                matches.append(item)
        if not page.get("has_more"):
            return matches
        query["start_after_history_item_id"] = page["last_history_item_id"]


def record_take(ledger, role, name, *, retry=False):
    """A durable reservation counts every POST, including missing responses."""
    voice = VOICES[name]
    if voice in (OPERATOR, BASELINE):
        raise ValueError("Reserved voice in paid shortlist")
    body = dict(model_id="eleven_v4", language_code="ja", voice_settings=SETTINGS, text=LINES[role])
    take = role + "-" + voice + ("-retry" if retry else "")
    path = CACHE / (take + ".mp3")
    records = ledger["attempts"]
    if take in records:
        record = records[take]
        if record["payload"] != body or record["voice_id"] != voice or record["path"] != path_name(path):
            raise ValueError(f"Cache identity changed for {take}")
        if record["status"] in ("http_error", "no_history_match"):
            return record
        if cached_audio(record) and record.get("billed_characters") is not None:
            return record
        # A post with uncertain delivery must never be repeated. A history GET is free.
        history = record.get("history_item_id")
        if not history or record.get("billed_characters") is None:
            matches = account_history(record)
            if len(matches) != 1:
                record["history_matches"] = len(matches)
                record["history_checked_utc"] = now()
                if not matches and record.get("transport_error"):
                    record["status"] = "no_history_match"
                save(LEDGER, ledger)
                return record
            item = matches[0]
            history = item["history_item_id"]
            record.update(history_item_id=history, recovered_from_history=True,
                          billed_characters=item["character_count_change_to"] - item["character_count_change_from"])
            save(LEDGER, ledger)
        request = urllib.request.Request(API + f"history/{history}/audio", headers={"xi-api-key": api_key()})
    else:
        total = sum(len(row["payload"]["text"]) for row in records.values())
        if total + len(body["text"]) > CAP:
            raise ValueError("Stage 1B submitted-text cap exhausted")
        key = api_key()
        request = urllib.request.Request(API + "text-to-speech/" + voice + "?output_format=mp3_44100_128",
                                         data=json.dumps(body).encode(),
                                         headers={"xi-api-key": key, "Content-Type": "application/json"})
        record = dict(name=name, voice_id=voice, role=role, path=path_name(path), payload=body,
                      submitted_characters=len(body["text"]), requested_utc=now(), status="pending")
        records[take] = record
        ledger.pop("after", None)
        save(LEDGER, ledger)

    try:
        opener = urllib.request.build_opener(AuditionHTTPS())
        with opener.open(request, timeout=120) as response:
            if request.get_method() == "POST":
                charge = response.headers.get("character-cost")
                record.update(http_status=response.status, history_item_id=response.headers.get("history-item-id"),
                              billed_characters=int(charge) if charge is not None else None)
                save(LEDGER, ledger)
            audio = response.read()
        partial = path.with_suffix(".part")
        partial.write_bytes(audio)
        # Decode before accepting even a successful HTTP response.
        if not decode(partial, 16000, 1).size:
            raise ValueError("Empty audio")
        partial.replace(path)
        record.update(status="received", sha256=sha256(audio).hexdigest())
    except urllib.error.HTTPError as error:
        if request.get_method() == "POST":
            record.update(status="http_error", http_status=error.code)
        else:
            record["recovery_http_status"] = error.code
    except (OSError, EOFError, http.client.HTTPException, subprocess.CalledProcessError, ValueError) as error:
        # Store the exception class only. Never serialize a request or its headers.
        record["transport_error"] = type(error).__name__
        if isinstance(error, urllib.error.URLError):
            record["transport_cause"] = type(error.reason).__name__
    save(LEDGER, ledger)
    print(f"{role} / {name}: {record['status']} (HTTP {record.get('http_status', 'unknown')})", flush=True)
    return record


def record_shortlist(ledger):
    planned = sum(len(LINES[role]) for role, *_ in SHORTLIST) + len(LINES["melody"])
    if planned > CAP or len(set(VOICES.values())) != len(SHORTLIST):
        raise ValueError("Invalid shortlist or budget")
    for role, name, _, _ in SHORTLIST:
        record_take(ledger, role, name)


def submitted(ledger):
    return sum(row["submitted_characters"] for row in ledger["attempts"].values())


def recover_shortlist(ledger):
    for role, name, voice, _ in SHORTLIST:
        record = ledger["attempts"][role + "-" + voice]
        if record["status"] == "pending":
            record_take(ledger, role, name)
        if record["status"] == "no_history_match":
            # A replacement is allowed only during the initial recording session,
            # after a history check, with both reservations inside the text cap.
            retried = role + "-" + voice + "-retry" in ledger["attempts"]
            if retried or ("after" not in ledger and submitted(ledger) + len(LINES[role]) <= CAP):
                record_take(ledger, role, name, retry=True)


def model_snapshot(repo):
    folder = Path.home() / ".cache/huggingface/hub" / ("models--mlx-community--" + repo) / "snapshots"
    return next(iter(sorted(p.parent for p in folder.glob("*/weights.npz"))), None)


def spectral_metrics(path):
    rate = 44100
    pcm = decode(path, rate, 1)
    # 20 ms frames at 10 ms intervals. Padding includes the last partial frame.
    blocks = frames(np.pad(pcm, (0, 441)), 882, 441)
    levels = np.sqrt((blocks ** 2).mean(axis=1))
    active = blocks[levels >= max(.002, levels.max() * .04)]
    if not len(active):
        return dict(thickness_db=None, air_db=None, centroid_hz=None, zcr=None)
    magnitude = np.abs(np.fft.rfft(active * np.hanning(882), n=2048))
    hz = np.fft.rfftfreq(2048, 1 / rate)
    power = (magnitude ** 2).sum(axis=0)

    def energy(lo, hi):
        return power[(hz >= lo) & (hz < hi)].sum()

    def ratio_db(a, b):
        return round(float(10 * np.log10(a / b)), 3) if min(a, b) > 0 else None

    return dict(thickness_db=ratio_db(energy(80, 300), energy(800, 4000)),
                air_db=ratio_db(energy(4000, 10000), energy(300, 4000)),
                centroid_hz=round(float(np.average(hz, weights=magnitude.sum(axis=0))), 2),
                zcr=round(float(np.mean(np.diff(np.signbit(active), axis=1))), 6))


def inspect_take(path, script, model):
    digest = sha256(path.read_bytes()).hexdigest()
    cache = CACHE / "analysis" / (digest + ".json")
    cache.parent.mkdir(exist_ok=True)
    if cache.exists():
        row = json.loads(cache.read_text())
        if (row["method_revision"], row["whisper_revision"], row["script"]) == (1, model.name, script):
            return row
    spoken = script.rsplit("]", 1)[-1].strip()
    raw = measure_voice(path, spoken)
    metrics = {k: round(v, 3) if type(v) is float else v for k, v in raw.items()
               if k in {"f0_median_hz", "f0_span_90_10_st", "active_rms_dbfs", "voiced_frames",
                        "duration_s", "active_s", "peak", "clipped"}}
    metrics.update(spectral_metrics(path))
    auto = recognize(path, model)
    japanese = auto if auto["language"] == "ja" else recognize(path, model, "ja")
    asr = dict(detected_language=auto["language"], language_check=auto["language"] == "ja",
               automatic_transcript=auto["text"], japanese_transcript=japanese["text"],
               japanese_decode="automatic" if auto is japanese else "conditioned",
               reading_similarity=round(score(japanese["text"], spoken, "ja"), 3))
    row = dict(path=path_name(path), sha256=digest, method_revision=1, whisper_revision=model.name,
               script=script, spoken_text=spoken, metrics=metrics, mlx_whisper=asr)
    save(cache, row)
    return row


def old_takes(model):
    accepted = json.loads((ROOT / "media/audio-rsi-w4-qc.json").read_text())["takes"]
    result = {}
    for role, spec in SPECS.items():
        if role == "operator":
            continue
        path = target(role, "sortie")
        source = ROOT / accepted[role + "/sortie"]["selected_source"]
        receipt = json.loads(source.with_suffix(".json").read_text())
        if receipt["voice_id"] != spec["voice_id"] or sha256(path.read_bytes()).hexdigest() != receipt["sha256"]:
            raise ValueError(f"Wave 4 receipt mismatch for {role}")
        result[role] = dict(name=spec["voice"], voice_id=spec["voice_id"], cue="sortie",
                            source_role=role, source_kind="wave4_sortie",
                            **inspect_take(path, receipt["payload"]["text"], model))
    return result


def check_reading(take):
    asr = take["mlx_whisper"]
    if asr["language_check"] and asr["reading_similarity"] >= .90:
        return
    model = model_snapshot("whisper-large-v3-turbo-q4")
    if not model:
        return
    cache = CACHE / "analysis" / (take["sha256"] + ".turbo.json")
    result = json.loads(cache.read_text()) if cache.exists() else {}
    if result.get("revision") != model.name:
        transcript = recognize(ROOT / take["path"], model, "ja")["text"]
        result = dict(revision=model.name, japanese_transcript=transcript,
                      reading_similarity=round(score(transcript, take["spoken_text"], "ja"), 3))
        save(cache, result)
    take["mlx_whisper"] = {**asr, "second_japanese_decode": result}


def analyze_candidates(ledger, model):
    takes = {}
    for record in ledger["attempts"].values():
        if record["status"] != "received" or not cached_audio(record):
            continue
        path = ROOT / record["path"]
        row = inspect_take(path, record["payload"]["text"], model)
        takes[(record["role"], record["name"])] = dict(name=record["name"], voice_id=record["voice_id"],
                                                        source_role=record["role"], source_kind="audition", **row)
    return takes


def check_kana(take):
    # Resolve the acoustic readings of Chloe's name and Seraphina's ひいろ.
    from voice_review import KANA, ctc, snapshot
    weights = snapshot(KANA, "model.safetensors")
    if not weights:
        return
    cache = CACHE / "analysis" / (take["sha256"] + ".kana.json")
    result = json.loads(cache.read_text()) if cache.exists() else {}
    if result.get("revision") != weights.parent.name:
        import torch
        processor, network = ctc(weights.parent)
        samples = decode(ROOT / take["path"], 16000, 1).copy()
        inputs = processor(samples, sampling_rate=16000, return_tensors="pt")
        with torch.inference_mode():
            tokens = network(**inputs).logits.argmax(-1)
        result = dict(model=KANA, revision=weights.parent.name, text=processor.batch_decode(tokens)[0])
        save(cache, result)
    take["independent_kana_decode"] = result


# Editorial order for this audition. Shared-role comparisons refer to the original
# take. Reserve the single-role assignments before offering an idol voice to Melody.
ROLES = {
    "mecha_s": ("Lily", "Soft, sweet, airy girl (软妹)", ["Sumire", "Mei", "Sameno", "Sakura"]),
    "caster_a": ("Selene", "Clear, youthful, serene teenage girl (少女)", ["Suzu", "Izayoi", "Sakuya", "kagura"]),
    "chloe": ("DeepSeek · 大肥鱼", "Bright, petite, ultra-cute maid (娇小可爱萌系女仆)", ["Irohauta", "Hina", "Pipi", "KawaIIchan"]),
    "eleanor": ("Eleanor", "Slender, refined young noblewoman (お嬢様)", ["Leira", "Yuko", "Yuna"]),
    "yura": ("Yura", "High, agile, mischievous catgirl (小猫音)", ["Unya", "Romaco", "Nao", "Kano"]),
    "rin": ("Rin", "Crisp, energetic young martial artist", ["itsuki", "Mitsuki"]),
    "pyro_f": ("Yukino", "Quiet, cool, delicate young ice fighter", ["Yuki", "Izayoi"]),
    "knight_x": ("Seraphina", "Proud young knight with an incisive battle call", ["Kaori", "Kagami", "Amuro"]),
    "dual_k": ("Kaiden", "Confident, edgy young anime hero", ["Nayuta", "Minto", "Masaki"]),
    "polearm_z": ("Long Yan", "Calm, commanding fantasy spearman", ["Azel", "Aira", "Hiro"]),
    "suzune": ("Suzune", "Playful live idol, retain the Kurumin reference", ["Kurumin", "KawaIIchan", "Romaco"]),
    "melody": ("Melody", "Exuberant young idol pilot", ["Hina", "KawaIIchan", "Romaco", "Kano", "Nao"]),
}

# Casting judgements for the observed performances. Bind them to the measured
# audio so a replacement cache cannot silently inherit observations about an old take.
NOTES = {
    "mecha_s": "Sumire has the quietest raw Lily take (−26.5 dBFS) and the strongest upper-band air of the four. "
               "Her 7.0-semitone contour keeps the launch gentle. Chinyaku was already high and thin on this cue.",
    "caster_a": "Suzu raises the register from 202 to 261 Hz while keeping the arc below four semitones. "
                "The thinner low band and clear teenage casting brief fit Selene. Izayoi is the breathier alternative.",
    "chloe": "Irohauta reaches 433 Hz with an 11.8-semitone arc and the least low-band energy relative to presence "
             "of the four. Whisper heard プロエ, but the independent kana decode recovered くろえ and the maid’s polite reply.",
    "eleanor": "Leira combines the aristocratic character brief with a 321 Hz median and a 9.1-semitone command. "
               "Thickness drops by 9.1 dB from Madoka, giving the line a lighter body even though its centroid is lower.",
    "yura": "Unya gives the chase line the widest pitch arc in Yura’s pool (13.2 semitones) and its highest median "
            "(371 Hz). The rising-and-falling register suits playful kittenish delivery. Whisper recognizes ゆら.",
    "rin": "itsuki delivers the opening 礼 and the request for 一本 in the second Japanese decode. "
           "The 359 Hz register, 10.9-semitone arc and −12.7 dB thickness give Rin an energetic attack.",
    "pyro_f": "Yuki holds a quiet −34.3 dBFS and a narrow 2.8-semitone arc. Whisper recovers the full ice line. "
              "Izayoi is an airy alternative on Selene’s text, with substantially more high-band energy.",
    "knight_x": "Kaori spans 11.7 semitones at 294 Hz, giving the knight room to move from poise into command. "
                "The independent kana decode recovers ひいろ and さいだん for Kaori and Kagami. Amuro loses both readings.",
    "dual_k": "Nayuta has the lowest register of Kaiden’s three challengers (250 Hz) and a clean 背中は任せた. "
              "The leaner low band preserves an edge while keeping his placement below Masaki’s 340 Hz.",
    "polearm_z": "Azel anchors the opening in a lower register than Aira or Hiro and sweeps across 17.6 semitones. "
                "The 190 Hz median and lighter low band give the command more movement than Zen’s sortie.",
    "suzune": "Keep Kurumin. Her measured sortie already has a 363 Hz median, a 10.0-semitone arc and an intelligible "
              "idol introduction. The other two recordings are cross-role references for the same casting brief.",
    "melody": "Hina’s idol take pairs a 392 Hz median with an 11.2-semitone arc. The softer upper band and lower "
              "centroid separate her from Chloe’s piercing maid register. Melody’s recommendation uses Chloe’s line.",
}


def brief(take):
    return {k: take[k] for k in ("name", "voice_id", "source_role", "source_kind", "path", "metrics")}


def casting(old, auditions):
    files = sorted((t["path"], t["sha256"]) for t in [*old.values(), *auditions.values()])
    fingerprint = sha256(json.dumps(files, separators=(",", ":")).encode()).hexdigest()
    reviewed = fingerprint == "6b4b0850d7893ea0eef4cefb7d8b9f1ff251ef60827d422d3226272bf5e1e66f"
    by_name = {name: take for (role, name), take in auditions.items() if role != "melody"}
    by_name["Kurumin"] = old["suzune"]
    assigned = {}
    fighters = {}
    for role, (display, direction, names) in ROLES.items():
        candidates = [auditions.get((role, n), by_name.get(n)) for n in names]
        candidates = [t for t in candidates if t is not None]
        options = [t for t in candidates if t["voice_id"] not in assigned and t["voice_id"] != OPERATOR
                   and not t["metrics"]["clipped"] and t["metrics"]["voiced_frames"] > 0]
        if role == "suzune":
            options = [t for t in options if t["voice_id"] == BASELINE]
        winner = options[0] if options else None
        recommendation = None
        if winner:
            assigned[winner["voice_id"]] = role
            measured = winner["metrics"]
            old_metrics = old[role]["metrics"]
            deltas = {k: round(measured[k] - old_metrics[k], 3) for k in
                      ("f0_median_hz", "f0_span_90_10_st", "thickness_db", "centroid_hz", "air_db")
                      if None not in (measured[k], old_metrics[k])}
            note = (NOTES[role] if reviewed and winner["name"] == names[0] else
                    f"{winner['name']} is the highest available measured choice in the role’s editorial order. "
                    f"This take measures {measured['f0_median_hz']:.0f} Hz and spans {measured['f0_span_90_10_st']:.1f} semitones.")
            recommendation = dict(**brief(winner), rationale=note, change_from_wave4=deltas)
        fighters[role] = dict(fighter=display, casting_brief=direction, old_voice=brief(old[role]),
                              top_candidates=[brief(t) for t in candidates[:3]],
                              all_compared=[{"name": t["name"], "voice_id": t["voice_id"], "take": t["path"]}
                                            for t in candidates], recommended=recommendation)
    for f in fighters.values():
        for t in f["top_candidates"]:
            t["assigned_fighter"] = assigned.get(t["voice_id"])
    return fighters


def budget_report(ledger):
    rows = list(ledger["attempts"].values())
    charges = [r["billed_characters"] for r in rows if r.get("billed_characters") is not None]
    unresolved = [r["name"] for r in rows if r.get("billed_characters") is None
                  and r["status"] not in ("no_history_match", "http_error")]
    before, after = ledger["before"], ledger["after"]
    account_change = before["remaining"] - after["remaining"]
    return dict(submitted_text_cap=CAP, submitted_characters=submitted(ledger),
                generated_text_characters=sum(r["submitted_characters"] for r in rows if r["status"] == "received"),
                unused_text_allowance=CAP - submitted(ledger), posts_reserved=len(rows),
                charged_receipts=len(charges), attributed_characters_spent=sum(charges),
                unresolved_charges=unresolved, remaining_balance=after["remaining"],
                before_recording=before, after_recording=after, account_balance_decrease=account_change,
                balance_decrease_outside_attributed_receipts=account_change - sum(charges),
                basis="Submitted counts include tags, whitespace, punctuation and every transport attempt. "
                      "Spend sums provider character-cost headers or matching history-item billing deltas. "
                      "The balance is the dated subscription snapshot after recording.")


def report_data(ledger, old, auditions):
    fighters = casting(old, auditions)
    ids = [f["recommended"]["voice_id"] for f in fighters.values() if f["recommended"]]
    all_takes = [*old.values(), *auditions.values()]
    attempts = list(ledger["attempts"].values())
    return {
        "study": "Stage 1B · 12-fighter anime voice audition and acoustic casting",
        "budget": budget_report(ledger),
        "coverage": dict(wave4_fighters=len(old), distinct_shortlist_requested=len(SHORTLIST),
                         distinct_shortlist_measured=len({r["voice_id"] for r in auditions.values()}),
                         total_measured_takes=len(all_takes),
                         japanese_auto_detections=sum(t["mlx_whisper"]["language_check"] for t in all_takes),
                         clipped_takes=[t["path"] for t in all_takes if t["metrics"]["clipped"]],
                         recommended_fighters=len(ids), unique_recommended_ids=len(set(ids)),
                         reserved_operator={"name": SPECS["operator"]["voice"], "voice_id": OPERATOR},
                         operator_overlaps=ids.count(OPERATOR)),
        "fighters": fighters,
        "methods": {
            "synthesis": {"model_id": "eleven_v4", "language_code": "ja", "voice_settings": SETTINGS,
                          "output_format": "mp3_44100_128", "test_lines": LINES},
            "baseline": "All twelve accepted Wave 4 sortie MP3s, including Suzune and Yura, "
                        "verified against their selected-source receipts. One unmastered take per baseline.",
            "pitch_level": "audit_audio.measure_voice on the unmodified MP3. Mono 16 kHz, 25 ms normalized "
                           "autocorrelation windows, 10 ms hop, 70–580 Hz voiced estimates. Span is "
                           "12 × log2(P90 F0 / P10 F0). Active RMS uses 20 ms blocks gated at "
                           "max(0.002, 4% of loudest block RMS). Clipped means native decoded |sample| ≥ 0.999.",
            "spectrum": "Mono 44.1 kHz, active 20 ms Hann frames, 10 ms hop, 2048-point FFT. Same relative "
                        "RMS gate. Sum power over frames and half-open Hz bands. thickness_db = "
                        "10 log10(E80–300 / E800–4000). air_db = 10 log10(E4000–10000 / E300–4000). "
                        "centroid_hz is the magnitude-weighted mean over 0–22050 Hz. zcr is the fraction of "
                        "adjacent samples crossing zero within active frames.",
            "asr": "Local multilingual mlx-whisper small, greedy unprompted automatic language detection. "
                   "Condition on Japanese if detection differs. Reading similarity compares normalized kana. "
                   "Below 0.90 similarity or on a language mismatch, also use local Whisper turbo when available. "
                   "Japanese CTC checks ambiguous name and color readings for Chloe and Seraphina.",
            "casting": "Editorial recommendations use the supplied character briefs, measured tone and intonation, "
                       "and Japanese readings. Shared candidates are assigned once. Kurumin is retained by design. "
                       "Melody and Yukino can borrow identified audition takes. Suzune has two cross-role alternates.",
            "interpretation": "These are single-line acoustic comparisons. Different scripts and directions affect "
                              "pitch span, vowels, sibilants and loudness. Crossing 300 Hz can move the fundamental "
                              "out of the low band. Air and zero crossings capture breath or sibilance. "
                              "No human listening panel rated sweetness, perceived age or character fit.",
        },
        "melody_comparison": dict(planned_text=LINES["melody"], candidates=MELODY_POOL,
                                  dedicated_line_voices=[n for (role, n) in auditions if role == "melody"],
                                  basis=("One finalist check plus reused shortlist takes." if any(
                                      role == "melody" for role, _ in auditions) else
                                      "Five existing audition takes compared to Melody’s Wave 4 sortie. "
                                      "The remaining text allowance was shorter than the 54-character Melody line.")),
        "takes": {t["path"]: t for t in all_takes},
        "shortlist": [dict(role=role, name=n, voice_id=v, supplied_brief=description,
                           measured=(role, n) in auditions) for role, n, v, description in SHORTLIST],
        "receipts": attempts,
    }


def main():
    if (SPECS["operator"]["voice_id"] != OPERATOR or SPECS["suzune"]["voice_id"] != BASELINE
            or set(ROLES) != set(SPECS) - {"operator"} or set(ROLES["melody"][2]) != set(MELODY_POOL)):
        raise ValueError("Casting manifest disagrees with the Stage 1B roles")
    model = model_snapshot("whisper-small-mlx")
    if not model:
        raise SystemExit("The local multilingual whisper-small-mlx snapshot is required.")
    with session() as ledger:
        old = old_takes(model)
        record_shortlist(ledger)
        recover_shortlist(ledger)
        auditions = analyze_candidates(ledger, model)
        if "after" not in ledger:
            finalist = casting(old, auditions)["melody"]["recommended"]
            if finalist and submitted(ledger) + len(LINES["melody"]) <= CAP:
                record_take(ledger, "melody", finalist["name"])
            ledger["after"] = balance()
            save(LEDGER, ledger)
            auditions = analyze_candidates(ledger, model)
        for take in [*old.values(), *auditions.values()]:
            check_reading(take)
        for (role, _), take in auditions.items():
            if role in ("chloe", "knight_x"):
                check_kana(take)
        report = report_data(ledger, old, auditions)
        cover, budget = report["coverage"], report["budget"]
        if (cover["operator_overlaps"] or cover["recommended_fighters"] != cover["unique_recommended_ids"]
                or budget["submitted_characters"] > CAP):
            raise ValueError("Invalid casting assignment or spend")
        save(REPORT, report)
    print(f"{cover['distinct_shortlist_measured']}/{len(SHORTLIST)} shortlist voices measured; "
          f"{cover['unique_recommended_ids']} unique fighter voices. "
          f"{budget['submitted_characters']} submitted, {budget['attributed_characters_spent']} billed, "
          f"{budget['remaining_balance']} remaining. {path_name(REPORT)}")


if __name__ == "__main__":
    main()
