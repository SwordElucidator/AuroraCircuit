"""Japanese fighter recast take cache. Keep every attempt and its provider receipt for offline QC."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import fcntl
from hashlib import sha256
import json
import http.client
from pathlib import Path
import re
import time
import urllib.parse
import urllib.error
import urllib.request

from studio import API, MASTERS, ROOT, api_key

HERE = Path(__file__).resolve().parent
SPECS = json.loads((HERE / "roster-lines.json").read_text())
for name in ("yura", "operator"):
    SPECS[name] = json.loads((HERE / f"{name}-lines.json").read_text())

SELECTED_CAST = ("noel", "sylvie", "meridian")
RECAST = tuple(actor for actor in SPECS if actor not in ("suzune", "operator", *SELECTED_CAST))

def subscription(key):
    request = urllib.request.Request(API + "user/subscription", headers={"xi-api-key": key})
    with urllib.request.urlopen(request, timeout=45) as response:
        data = json.load(response)
    return {k: data[k] for k in ("character_count", "character_limit", "next_character_count_reset_unix")} | {
        "checked_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "remaining": data["character_limit"] - data["character_count"]}

def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    if path.parent == ROOT/"media" and path.name in ("audio-rsi-recast-qc.json", "audio-rsi-recast-audit.json"):
        tmp = MASTERS/"roster_v3"/(path.name + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n")
    tmp.replace(path)

def target(actor, cue):
    if actor in SELECTED_CAST:
        spec = SPECS[actor]
        identity = [spec["voice_id"], spec["model_id"], spec["language_code"], spec["voice_settings"], spec["tts_lines"][cue]]
        version = sha256(json.dumps(identity, sort_keys=True).encode()).hexdigest()[:16]
        return MASTERS / "roster_v6" / actor / version / (cue + ".mp3")
    if actor in ("mecha_s", "eleanor"):
        return MASTERS / "roster_v5" / actor / (cue + ".mp3")
    if actor == "operator":
        return MASTERS / "operator_ja" / (cue + ".mp3")
    if actor == "yura":
        return MASTERS / "yura_v3" / ("vo_" + cue + ".mp3")
    return MASTERS / ("roster_v2" if actor == "suzune" else "roster_v3") / actor / (cue + ".mp3")

def attempt_path(actor, cue, number):
    return target(actor, cue).parent / ".attempts" / cue / f"{number}.mp3"

def payload(actor, cue, number, reasons=()):
    spec = SPECS[actor]
    script = spec["tts_lines"][cue]
    if number:
        tags, words = script.rsplit("]", 1)
        words = words.strip()
        if actor in RECAST:
            choices = [word.strip() for word in tags.lstrip("[").split(",")]
            tag = choices[min(number - 1, len(choices) - 1)]
            if "contrast" in reasons and cue in ("awaken", "ultimate"):
                tag = "shouting" if number == 1 else "excited"
        elif "contrast" in reasons:
            tag = ("shouting" if number == 1 else "battle cry")
        else:
            # Use a single, speakable direction and remove elongating punctuation.
            tag = re.findall(r"\[([\w -]+)", tags)[-1]
            if number >= 2:
                tag = "urgent" if actor == "operator" else ("determined" if cue not in ("down","ko","defeat") else "pained")
        words = re.sub(r"[…]+", "、", words).rstrip("、, ")
        if number >= 2:
            words = words.replace("、", " ").replace("。", " ").strip()
        script = f"[{tag}] {words}"
    settings = dict(spec["voice_settings"])
    return dict(model_id="eleven_v3" if number == 3 else "eleven_v4", language_code=spec["language_code"],
                voice_settings=settings, text=script)

def history_matches(receipt, key):
    start = int(datetime.fromisoformat(receipt["requested_utc"]).timestamp())
    query = dict(source="TTS", model_id=receipt["payload"]["model_id"], date_after_unix=start-10,
                 date_before_unix=start+300, page_size=100)
    matches = []
    while True:
        request = urllib.request.Request(API+"history?"+urllib.parse.urlencode(query), headers={"xi-api-key":key})
        with urllib.request.urlopen(request, timeout=45) as response:
            page = json.load(response)
        for item in page["history"]:
            lines = item.get("dialogue") or [item]
            if (len(lines) == 1 and lines[0].get("text") == receipt["payload"]["text"]
                    and lines[0].get("voice_id") == receipt["voice_id"]
                    and item["model_id"] == receipt["payload"]["model_id"]):
                matches.append(item)
        if not page.get("has_more"):
            return matches
        query["start_after_history_item_id"] = page["last_history_item_id"]


def recover_audio(output, receipt, key):
    request = urllib.request.Request(API+"history/"+receipt["history_item_id"]+"/audio",
                                     headers={"xi-api-key":key})
    for i in range(3):
        try:
            with urllib.request.urlopen(request, timeout=45) as response:
                data = response.read()
            break
        except (OSError, http.client.HTTPException):
            if i == 2:
                raise
    tmp = output.with_suffix(".part")
    tmp.write_bytes(data)
    tmp.replace(output)
    receipt.update(status="received", retrieved_from_history=True, sha256=sha256(data).hexdigest())
    save(output.with_suffix(".json"), receipt)
    return output

def render(actor, cue, number, key, reasons=()):
    if actor == "suzune":
        raise ValueError("Suzune is locked to her approved roster_v2 takes")
    output = attempt_path(actor, cue, number)
    return record_take(actor, cue, number, key, payload(actor, cue, number, reasons), output)


def record_selected(actor):
    spec = SPECS[actor]
    key = api_key()
    for cue, line in spec["tts_lines"].items():
        body = dict(text=line, model_id=spec["model_id"], language_code=spec["language_code"],
                    voice_settings=spec["voice_settings"])
        record_take(actor, cue, 0, key, body, target(actor, cue))
        print(actor, cue, flush=True)

def record_take(actor, cue, number, key, body, output):
    """Record a single versioned take, reusing its receipt on resume."""
    output.parent.mkdir(parents=True, exist_ok=True)
    record = output.with_suffix(".json")
    voice = SPECS[actor]["voice_id"]
    with output.with_suffix(".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if record.exists():
            receipt = json.loads(record.read_text())
            if receipt["payload"] != body or receipt["voice_id"] != voice:
                raise ValueError(f"{actor}/{cue}/{number}: script changed since recording")
            if output.exists() and receipt.get("sha256") == sha256(output.read_bytes()).hexdigest():
                return output
            if receipt["status"] == "pending" and not receipt.get("history_item_id") and receipt.get("requested_utc"):
                matches = history_matches(receipt, key)
                if len(matches) == 1:
                    item = matches[0]
                    receipt.update(history_item_id=item["history_item_id"], billed_characters=
                                   item["character_count_change_to"] - item["character_count_change_from"])
                    save(record, receipt)
            if receipt["status"] == "pending" and receipt.get("history_item_id"):
                return recover_audio(output, receipt, key)
            if receipt["status"] not in ("rejected",):
                raise RuntimeError(f"{actor}/{cue}/{number}: interrupted request, recover from provider history")
        receipt = dict(actor=actor, cue=cue, attempt=number, voice_id=voice, payload=body,
                       input_characters=len(body["text"]), status="pending",
                       requested_utc=datetime.now(timezone.utc).isoformat(timespec="seconds"))
        req = urllib.request.Request(API+"text-to-speech/"+voice+"?output_format=mp3_44100_128",
                                     data=json.dumps(body).encode(), headers={"xi-api-key":key, "Content-Type":"application/json"})
        from audition_anime_cast import AuditionHTTPS
        opener = urllib.request.build_opener(AuditionHTTPS())
        for retry in range(8):
            save(record, receipt)
            try:
                with opener.open(req, timeout=55) as response:
                    charge = response.headers.get("character-cost")
                    receipt.update(http_status=response.status, history_item_id=response.headers.get("history-item-id"),
                                   billed_characters=int(charge) if charge else None)
                    save(record, receipt)
                    data = response.read()
                temp = output.with_suffix(".part")
                temp.write_bytes(data)
                receipt.update(status="received", sha256=sha256(data).hexdigest(), billed_characters=int(charge) if charge else None)
                temp.replace(output)
                save(record, receipt)
                return output
            except urllib.error.HTTPError as error:
                receipt.update(status="rejected", last_rejection_http_status=error.code)
                save(record, receipt)
                if error.code != 429 or retry == 7:
                    raise RuntimeError(f"{actor}/{cue}: provider HTTP {error.code}") from None
                time.sleep(min(30, 2**retry))
            except (OSError, http.client.HTTPException):
                if receipt.get("history_item_id"):
                    return recover_audio(output, receipt, key)
                raise

def subscription_baseline(actors):
    if set(actors) == {"mecha_s"}:
        return target("mecha_s", "sortie").parent / "subscription-before.json"
    return MASTERS / ("operator_ja" if set(actors) == {"operator"} else "roster_v3") / "subscription-before.json"

def initial(actors, key):
    if set(actors) != {"operator"} and not set(actors) <= set(RECAST):
        raise ValueError("Select the recast fighters or the separate operator session")
    before = subscription_baseline(actors)
    if not before.exists():
        save(before, subscription(key))
    jobs = [(a,c) for a in actors for c in SPECS[a]["lines"]]
    with ThreadPoolExecutor(max_workers=4) as pool:
        for i, path in enumerate(pool.map(lambda job: render(*job, 0, key), jobs), 1):
            if i % 25 == 0 or i == len(jobs):
                print(f"Initial recordings: {i}/{len(jobs)}", flush=True)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("actors", nargs="*")
    args = parser.parse_args()
    initial(args.actors or RECAST, api_key())
