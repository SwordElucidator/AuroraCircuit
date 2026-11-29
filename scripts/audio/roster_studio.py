"""Generate the cast's original Japanese performances and close-miked weapon takes.
Successful source MP3s are cached per cue. Run with 'voices' or 'foley', then 'master'.
"""
import concurrent.futures
import json
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import wave
from pathlib import Path

import numpy as np
from studio import API, MASTERS, ROOT, api_key
from voice_takes import RECAST, SELECTED_CAST, SPECS, record_selected, save, target

HERE = Path(__file__).resolve().parent
CAST = json.loads((HERE / "roster-lines.json").read_text())
RATE = 32000
MP3_FRAME_SAMPLES = 1152  # MPEG-1 Layer III


def performance(actor, cue):
    if cue == "sortie":
        return actor["opening"], 1.04
    if cue in ("hurt", "down"):
        return "startled", 1.15
    if cue == "ko":
        return "voice breaking", .91
    if cue in ("awaken", "ultimate"):
        return actor["climax"], 1.03
    if cue in ("respawn", "block"):
        return "determined", 1.06
    if cue.startswith("melee") or cue in ("front", "left", "right", "back", "finish"):
        return "sharp battle cry", 1.16
    return "focused" if cue == "main_shot" else actor["climax"], 1.12


def foley_jobs():
    for actor, cues in json.loads((HERE / "weapon-foley.json").read_text()).items():
        for cue, (seconds, description) in cues.items():
            yield actor, cue, "sound-generation", dict(
                text=description + " One isolated, close-miked practical foley take. Immediate dry attack, textured body, short clean decay. No voices or music.",
                duration_seconds=seconds, model_id="eleven_text_to_sound_v2", prompt_influence=.62)


def render(job, key):
    actor, cue, endpoint, payload = job
    folder = MASTERS / "roster" / actor
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / (cue + ".mp3")
    if target.exists():
        return
    request = urllib.request.Request(API + endpoint + "?output_format=mp3_44100_128",
                                     data=json.dumps(payload).encode(),
                                     headers={"xi-api-key":key, "Content-Type":"application/json"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=110) as response:
                data = response.read()
            with tempfile.TemporaryDirectory(dir=folder) as stage:
                take = Path(stage)/"take.mp3"
                take.write_bytes(data)
                subprocess.run(["ffmpeg","-v","error","-xerror","-i",str(take),"-f","null","-"],check=True)
                take.replace(target)
            print(actor, cue, flush=True)
            return
        except urllib.error.HTTPError as error:
            detail = error.read().decode(errors="replace").replace(key,"[redacted]")[:350]
            if error.code not in (409, 429, 500, 502, 503, 504) or attempt == 3:
                raise RuntimeError(f"{actor}/{cue} {error.code}: {detail}") from None
            time.sleep(4 * (attempt + 1))


def trim_take(path, speech, *, legacy=False):
    raw = subprocess.check_output(["ffmpeg","-v","error","-i",str(path),"-ar",str(RATE),
                                  "-ac","1","-f","f32le","-"])
    x = np.frombuffer(raw,"<f4").copy()
    hop = RATE // 200
    rms = np.sqrt(np.mean(x[:len(x)//hop*hop].reshape(-1,hop)**2, axis=1))
    active = np.flatnonzero(rms > max(.0018, rms.max()*.025))
    if not active.size:
        raise ValueError(f"Silent take: {path}")
    cue = path.stem.removeprefix("vo_")
    level = .152 if speech else .20
    if speech and not legacy:
        if cue in ("awaken", "ultimate"):
            level = .245
        elif cue in ("main_shot", "main_shot_2", "sortie"):
            level = .115
        elif cue in ("defeat", "ko"):
            level = .125
    target_gain = level/np.percentile(rms[active],80)
    end = (active[-1]+9)*hop
    if legacy:  # Reproduce pre-Wave-4 reference PCM for the shipped cast audit.
        x = x[max(0,active[0]-3)*hop:end]
    else:
        x *= min(.87/np.max(np.abs(x)), target_gain, 9)
        # Use the first crossing that will still exceed .015 after int16 quantization.
        hits = np.flatnonzero(abs(x) >= np.ceil(.015 * 32768)/32767)
        if not hits.size:
            raise ValueError(f"Inaudible mastered take: {path}")
        first = hits[0]
        preroll = round(.003 * RATE)
        x = np.pad(x[max(0, first-preroll):end], (max(0, preroll-first), 0))
    if not speech:
        # Preserve the onset, but short weapons must leave space for the next strike.
        caps = {"fx_shot":.47,"fx_swing":.45,"fx_hit":.47,"fx_heavy":.82,"fx_beam":1.55}
        x = x[:round(caps.get(path.stem, .95)*RATE)]
    if legacy:
        x *= min(.87/np.max(np.abs(x)), target_gain, 9)
    fade = min(len(x)//4, 84 if legacy else 48)
    x[:fade] *= np.linspace(0,1,fade)
    tail = min(len(x)//3, int(RATE*(.025 if speech else .045)))
    x[-tail:] *= np.linspace(1,0,tail)
    return (x*32767).astype("<i2")


def source_for(actor, cue):
    original = MASTERS/"roster"/actor/(cue+".mp3")
    if cue.startswith("fx_"):
        return original.with_suffix(".wav") if actor == "meridian" else original
    return target(actor, cue)


def verify_sprite(samples, index, rate, *, fighter):
    """Gate every decoded slice, including foley and encoder pre-echo in the guard."""
    from audit_audio import VOICE_RATE, measure_samples
    levels = {}
    previous_end = 0
    for name, (offset, duration) in index.items():
        start = round(offset * rate)
        end = start + round(duration * rate)
        if not previous_end <= start < end <= len(samples):
            raise ValueError(f"Invalid sprite interval: {name}")
        lo = max(previous_end, start - round(.03 * rate))
        hits = np.flatnonzero(abs(samples[lo:end]) >= .015)
        if not len(hits) or abs(lo + hits[0] - start) > .004 * rate:
            raise ValueError(f"Decoded onset outside 4 ms: {name}")
        x = samples[start:end]
        if np.max(abs(x)) >= .999:
            raise ValueError(f"Clipped mastered slice: {name}")
        if fighter and name in ("vo_awaken", "vo_ultimate", "vo_main_shot", "vo_sortie"):
            raw = subprocess.run(["ffmpeg","-v","error","-f","f32le","-ar",str(rate),"-ac","1",
                                  "-i","-","-ar",str(VOICE_RATE),"-f","f32le","-"],
                                 input=x.astype("<f4").tobytes(), capture_output=True, check=True).stdout
            mono = np.frombuffer(raw, "<f4")
            levels[name] = measure_samples(x, mono, rate, "", name)["active_rms_dbfs"]
        previous_end = end
    if fighter and (levels["vo_awaken"] + levels["vo_ultimate"] <=
                    levels["vo_main_shot"] + levels["vo_sortie"]):
        raise ValueError("Mastered climax must exceed the routine calls in active RMS")


def encode_mp3(output, entries, align=None, released_tail=None):
    index = {}
    with wave.open(str(output.with_suffix(".wav")), "wb") as bank:
        bank.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        for name, source, speech in entries:
            if align and name == align[0]:
                # Align the foley to the same MP3 frames, with room for decoder preroll.
                padding = (align[1] - bank.getnframes()) % MP3_FRAME_SAMPLES + 3 * MP3_FRAME_SAMPLES
                bank.writeframes(bytes(padding * 2))
                if released_tail is not None:
                    # Reserve exactly the released timeline; the packet splice restores its audio.
                    index[name] = [bank.getnframes() / RATE, len(released_tail) / RATE]
                    bank.writeframes(released_tail.tobytes())
                    break
            pcm = trim_take(source, speech)
            index[name] = [bank.getnframes() / RATE, len(pcm) / RATE]
            bank.writeframes(pcm.tobytes() + bytes(RATE // 16 * 2))
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(output.with_suffix(".wav")),
                    "-c:a", "libmp3lame", "-b:a", "112k", str(output)], check=True)
    return index


def preserve_foley_tail(encoded, reference, index, original_fx):
    from audit_audio import decode

    def packets(path):
        return json.loads(subprocess.check_output([
            "ffprobe", "-v", "error", "-select_streams", "a:0", "-show_packets",
            "-show_entries", "packet=pos,side_data_list", "-of", "json", str(path)]))["packets"]

    old, new = packets(reference), packets(encoded)
    frame_shift = len(new) - len(old)
    shift = frame_shift * MP3_FRAME_SAMPLES
    first = next(iter(original_fx))
    offset = round(original_fx[first][0] * RATE)
    if round(index[first][0] * RATE) != offset + shift:
        raise ValueError("Foley is not aligned to the reference MP3 frames")
    # Include two decoder preroll frames for the bit reservoir and synthesis filter.
    skip = old[0]["side_data_list"][0]["skip_samples"]
    cut = (offset + skip) // MP3_FRAME_SAMPLES - 2
    old_pos = int(old[cut]["pos"])
    new_pos = int(new[cut + frame_shift]["pos"])
    encoded.write_bytes(encoded.read_bytes()[:new_pos] + reference.read_bytes()[old_pos:])
    previous, current = decode(reference), decode(encoded)
    for cue, (start, duration) in original_fx.items():
        a, n = round(start * RATE), round(duration * RATE)
        if previous[a:a+n].tobytes() != current[a+shift:a+shift+n].tobytes():
            raise ValueError(f"Decoded foley changed: {cue}")
        index[cue] = [(a + shift) / RATE, duration]
    voice_end = max(round((start + duration) * RATE) for cue, (start, duration) in index.items()
                    if cue.startswith("vo_"))
    if np.abs(current[voice_end:offset+shift]).max() >= .015:
        raise ValueError("Audible signal in the voice-to-foley guard")


def master_mp3(stem, entries):
    stem.parent.mkdir(parents=True, exist_ok=True)
    stage_root = target(stem.name, "sortie").parent if stem.name in (*RECAST, *SELECTED_CAST) else stem.parent
    with tempfile.TemporaryDirectory(dir=stage_root) as directory:
        stage = Path(directory)
        encoded = stage / "bank.mp3"
        if stem.name == "mecha_s":
            # Recreate the original encoder context from the Sumire masters and the same
            # weapon takes. Re-encoding even frame-aligned foley can change its PCM.
            original = MASTERS / "roster_v3" / "mecha_s"
            prior = [(cue, original / source.name if speech else source, speech)
                     for cue, source, speech in entries]
            reference = stage / "sumire.mp3"
            old = encode_mp3(reference, prior)
            original_fx = {cue: interval for cue, interval in old.items() if cue.startswith("fx_")}
            first = next(iter(original_fx))
            index = encode_mp3(encoded, entries, (first, round(original_fx[first][0] * RATE)))
            preserve_foley_tail(encoded, reference, index, original_fx)
        elif stem.name in SELECTED_CAST and stem.with_suffix(".mp3").exists():
            reference = stem.with_suffix(".mp3")
            old = json.loads(stem.with_suffix(".json").read_text())
            effects = {cue: timing for cue, timing in old.items() if cue.startswith("fx_")}
            if list(effects) != [name for name, _, speech in entries if not speech]:
                raise ValueError(f"Foley registry differs from released bank: {stem.name}")
            first = next(iter(effects))
            start = round(effects[first][0] * RATE)
            pcm = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(reference), "-f", "s16le", "-"])
            tail = np.frombuffer(pcm, "<i2")[start:]
            index = encode_mp3(encoded, entries, (first, start), tail)
            preserve_foley_tail(encoded, reference, index, effects)
        else:
            index = encode_mp3(encoded, entries)
        # Lossy encoding can suppress the first quiet consonant below the onset gate.
        # Index the decoded crossing but keep the natural release at its original sample.
        decoded = np.frombuffer(subprocess.check_output(["ffmpeg","-v","error","-xerror","-i",
                                str(stage/"bank.mp3"),"-f","f32le","-"]),"<f4")
        for name, (offset, duration) in index.items():
            if stem.name == "skill-calls" and duration < .10:
                raise ValueError(f"Skill call is too short to play: {name}")
            start = round(offset*RATE)
            end = start + round(duration*RATE)
            hits = np.flatnonzero(abs(decoded[start:end])>=.015)
            if not hits.size:
                raise ValueError(f"Silent encoded cue: {stem.name}/{name}")
            if hits[0] > .004*RATE:
                start += int(hits[0]) - round(.003*RATE)
                index[name] = [start/RATE,(end-start)/RATE]
        if stem.name in (*RECAST, *SELECTED_CAST, "skill-calls"):
            verify_sprite(decoded, index, RATE, fighter="vo_sortie" in index)
        (stage/"bank.json").write_text(json.dumps(index, indent=2)+"\n")
        (stage/"bank.mp3").replace(stem.with_suffix(".mp3"))
        (stage/"bank.json").replace(stem.with_suffix(".json"))


def master(actors=None):
    fighters = (*RECAST, *SELECTED_CAST)
    actors = fighters if actors is None else actors
    if set(actors) - set(fighters):
        raise ValueError("Select fighters from the recast roster")
    effects = json.loads((HERE / "weapon-foley.json").read_text())
    for actor in actors:
        voices = [("vo_"+cue, source_for(actor, cue), True) for cue in CAST.get(actor,{}).get("lines",{})]
        foley = [(cue, source_for(actor, cue), False) for cue in effects.get(actor,{})]
        master_mp3(ROOT/"assets/audio/cast"/actor, voices + foley)


def verify_recast():
    """Extend the standard audit (which only enumerates Wave 1/4 sources) with the recast."""
    from hashlib import sha256
    from statistics import median
    from audit_audio import VOICE_RATE, contrast, decode, measure_samples
    from voice_qc import REPORT

    audit_path = ROOT/"media/audio-rsi-recast-audit.json"
    audit = json.loads(audit_path.read_text())
    qc = json.loads(REPORT.read_text())
    baseline = json.loads((MASTERS/"roster_v3/before-recast.json").read_text())
    if SPECS["suzune"] != baseline["suzune_spec"]:
        raise ValueError("Suzune's script or casting changed")
    for name, expected in baseline["protection"].items():
        if sha256((ROOT/name).read_bytes()).hexdigest() != expected:
            raise ValueError(f"Protected file changed: {name}")
    expected = {actor+"/"+cue for actor in RECAST for cue in SPECS[actor]["lines"]}
    if set(qc["takes"]) != expected or qc["summary"]["unresolved"]:
        raise ValueError("QC coverage disagrees with the locked cast")
    history = set()
    credits = 0
    for key, entry in qc["takes"].items():
        actor, cue = key.split("/")
        for index, row in enumerate(entry["attempts"]):
            body = row["payload"]
            if (row["actor"] != actor or row["cue"] != cue or row["attempt"] != index or index > 3
                    or row["voice_id"] != SPECS[actor]["voice_id"] or body["language_code"] != "ja"
                    or body["voice_settings"] != {"stability":.5,"similarity_boost":.8}
                    or body["model_id"] != ("eleven_v3" if index == 3 else "eleven_v4")
                    or row["status"] != "received" or not row["history_item_id"]
                    or row["history_item_id"] in history
                    or sha256((ROOT/row["path"]).read_bytes()).hexdigest() != row["sha256"]):
                raise ValueError(f"Recording receipt failed verification: {key}/{index}")
            if index and not entry["attempts"][index-1]["flags"]:
                raise ValueError(f"Retake without a failed prior attempt: {key}/{index}")
            credits += row["billed_characters"]
            history.add(row["history_item_id"])
    if qc["summary"]["billed_characters"] != credits:
        raise ValueError("Receipt sum and ledger spend disagree")
    actors = {}
    for actor in RECAST:
        old = baseline["actors"][actor]
        if old["cues"] != list(SPECS[actor]["lines"]):
            raise ValueError(f"{actor}: runtime cues changed")
        bank = audit["banks"]["yura" if actor == "yura" else "cast/"+actor]
        sprite = ROOT/bank["path"]
        samples = decode(sprite, VOICE_RATE, 1)
        decoded_rows = {}
        source_rows = {}
        for cue, line in SPECS[actor]["lines"].items():
            row = bank["cues"]["vo_"+cue]
            start = round(row["offset_s"]*VOICE_RATE)
            pcm = samples[start:start+round(row["duration_s"]*VOICE_RATE)]
            decoded_rows[cue] = measure_samples(pcm,pcm,VOICE_RATE,line,bank["path"])
            entry = qc["takes"][actor+"/"+cue]
            if entry["accepted"] is None:
                raise ValueError(f"{actor}/{cue}: unapproved")
            chosen = entry["attempts"][entry["accepted"]]
            verdict = chosen.get("offline_review", chosen)
            if verdict["flags"] or sha256(target(actor,cue).read_bytes()).hexdigest() != verdict["sha256"]:
                raise ValueError(f"{actor}/{cue}: selected source and QC disagree")
            source_rows[cue] = verdict["metrics"]
        def stats(rows):
            return {"median_f0_hz":median(row["f0_median_hz"] for row in rows.values() if row["f0_median_hz"]),
                    "climax_contrast_db":contrast(rows,["awaken","ultimate"],["sortie","main_shot"])["rms_delta_db"]}
        shipped = stats(decoded_rows)
        if shipped["climax_contrast_db"] <= 0:
            raise ValueError(f"{actor}: nonpositive decoded climax contrast")
        group = "yura_v3" if actor == "yura" else "roster_v3"
        audit["voices"].setdefault(group, {})[actor] = {
            "takes":source_rows,"missing":[],
            "contrast":{"climax_minus_routine":contrast(source_rows,["awaken","ultimate"],["sortie","main_shot"]),
                        "defeat_minus_main":contrast(source_rows,["ko","down"],["main_shot"])}}
        old_source = audit["voices"]["yura_v2" if actor=="yura" else "roster_v2"][actor]["takes"]
        actors[actor] = {"old_voice":old["voice"], "new_voice":SPECS[actor]["voice"],
                         "voice_cues":len(decoded_rows),"old_source":stats(old_source),"new_source":stats(source_rows),
                         "old_sprite":{k:old[k] for k in shipped},"new_sprite":shipped,
                         "old_sha256":old["sha256"],"new_sha256":sha256(sprite.read_bytes()).hexdigest()}
    bank_ids = ["cast/"+a for a in RECAST] + ["yura"]
    errors = []
    for name in bank_ids:
        bank = audit["banks"][name]
        if bank["clipped"] or bank["silent"] or bank["onset_undetected"]:
            raise ValueError(f"{name}: failed decoded acoustic gate")
        for cue,row in bank["cues"].items():
            if not row["within_file"] or abs(row["onset_error_ms"]) > 4:
                raise ValueError(f"{name}/{cue}: invalid decoded onset or duration")
            errors.append(abs(row["onset_error_ms"]))
    yura = decode(ROOT/audit["banks"]["yura"]["path"])
    for name,foley_digest in baseline["yura_foley_pcm"].items():
        row = audit["banks"]["yura"]["cues"][name]
        start = round(row["offset_s"]*RATE)
        pcm = yura[start:start+round(row["duration_s"]*RATE)]
        if sha256(pcm.tobytes()).hexdigest() != foley_digest:
            raise ValueError(f"Yura/{name}: Wave 3 foley PCM changed")
    audit["recast"] = {"actors":actors,"qc_ledger":str(REPORT.relative_to(ROOT)),
                       "method":"Median of voiced cue F0 medians. Contrast is the mean active RMS dBFS of "
                                "awaken and ultimate minus that of sortie and main_shot. Identical decoded "
                                "16 kHz slices and thresholds on both sides.",
                       "recording_receipts_verified":len(history),"billed_credits":credits,
                       "decoded_slices":len(errors),"decoded_banks":bank_ids,
                       "absolute_onset_ms":{"median":median(errors),"p95":float(np.percentile(errors,95)),"max":max(errors)},
                       "clipped":0,"silent":0,"protected_file_hashes_verified":len(baseline["protection"]),
                       "unchanged_yura_foley_slices":len(baseline["yura_foley_pcm"])}
    audit["summary"]["recast"] = {"actors":len(actors),"voice_cues":len(expected),"decoded_slices":len(errors),
                                  "max_decoded_onset_ms":max(errors),"all_decoded_climax_contrasts_positive":True}
    audit["methods"]["recast"] = ("The recast section compares the pre-task and current sprites. The v3 source "
                                   "trees contain the selected takes from the recast QC ledger. The standard "
                                   "audit’s baseline and wave4 summaries describe earlier source generations.")
    save(audit_path,audit)
    print(json.dumps(audit["recast"],ensure_ascii=False,indent=2))


if __name__ == "__main__":
    kind = sys.argv[1]
    if kind == "master":
        master(sys.argv[2:] or None)
    elif kind == "verify":
        verify_recast()
    elif kind == "voices":
        from voice_qc import main as record
        actors = sys.argv[2:] or [a for a in CAST if a in RECAST]
        if set(actors) - set((*RECAST, *SELECTED_CAST)):
            raise SystemExit("Choose a fighter with a recordable voice.")
        previous = [actor for actor in actors if actor in RECAST]
        if previous:
            record(previous)
        for actor in actors:
            if actor in SELECTED_CAST:
                record_selected(actor)
    elif kind == "foley":
        key = api_key()
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            tasks = [pool.submit(render, job, key) for job in foley_jobs()]
            errors = []
            for task in concurrent.futures.as_completed(tasks):
                try:
                    task.result()
                except Exception as error:
                    print(error,flush=True)
                    errors.append(error)
        if errors:
            sys.exit(1)
    else:
        sys.exit("Choose voices, foley, master or verify")
