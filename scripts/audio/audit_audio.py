"""Read-only measurements of the shipped soundtrack, sprites and Japanese source takes."""
import argparse
from hashlib import sha256
import json
import math
import re
import subprocess
import unicodedata
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ASSETS = ROOT / "assets/audio"
MASTERS = ROOT / ".audio-masters"
VOICE_RATE = 16000
CAST = json.loads((HERE / "roster-lines.json").read_text())
CAST["yura"] = json.loads((HERE / "yura-lines.json").read_text())


def path_name(path):
    return str(path.relative_to(ROOT)) if path.is_relative_to(ROOT) else str(path)


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n")


def probe(path):
    data = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "a:0",
                                    "-show_streams", "-show_format", "-of", "json", str(path)])
    return json.loads(data)


def decode(path, rate=None, channels=None):
    cmd = ["ffmpeg", "-v", "error", "-xerror", "-i", str(path), "-map", "0:a:0"]
    if rate:
        cmd += ["-ar", str(rate)]
    if channels:
        cmd += ["-ac", str(channels)]
    return np.frombuffer(subprocess.check_output(cmd + ["-f", "f32le", "-"]), "<f4")


def db(level):
    return float(20 * np.log10(max(level, 1e-10)))


def rms(x):
    return float(np.sqrt(np.mean(np.square(x), dtype=np.float64)))


def frames(x, size, hop):
    if len(x) < size:
        x = np.pad(x, (0, size - len(x)))
    return np.lib.stride_tricks.sliding_window_view(x, size)[::hop]


def bands(pcm, rate):
    size = 2048
    freq = np.fft.rfftfreq(size, 1 / rate)
    energy = np.zeros(len(freq))
    window = np.hanning(size)
    for channel in pcm.T:
        blocks = frames(channel, size, size // 2)
        for start in range(0, len(blocks), 128):
            spectrum = np.fft.rfft(blocks[start:start+128] * window)
            energy += (abs(spectrum) ** 2).sum(axis=0)
    return {key: float(energy[mask].sum() / max(energy.sum(), 1e-20)) for key, mask in
            [("low", freq < 200), ("mid", (freq >= 200) & (freq <= 3500)), ("high", freq > 3500)]}


def music_registry():
    js = 'import {musicCatalog} from "./web/battle-music.js"; console.log(JSON.stringify(musicCatalog()))'
    rows = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js], cwd=ROOT))
    return {row["track"]: {**row, "registry": "battle-music.js"} for row in rows}


def audit_track(path, meta):
    if not path.exists():
        return {"path": path_name(path), "status": "missing", **meta}
    info = probe(path)
    rate = int(info["streams"][0]["sample_rate"])
    pcm = decode(path, channels=2).reshape(-1, 2)
    stats = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path),
                            "-af", "loudnorm=print_format=json", "-f", "null", "-"],
                           check=True, capture_output=True, text=True).stderr
    loud = json.loads(stats[stats.rindex("{"):stats.rindex("}") + 1])
    start = round(meta.get("loop", 0) * rate)
    width = min(round(.060 * rate), len(pcm) - start)
    if start < 0 or width < 2:
        raise ValueError(f"Invalid loop metadata for {path}")
    end, loop = pcm[-width:], pcm[start:start+width]
    def spectrum(block):
        s = abs(np.fft.rfft(block * np.hanning(width)[:, None], axis=0))
        return s / max(np.linalg.norm(s), 1e-20)
    return {"path": path_name(path), "status": "ok", **meta, "size_bytes": path.stat().st_size,
            "sha256": sha256(path.read_bytes()).hexdigest(),
            "duration_s": len(pcm) / rate, "container_duration_s": float(info["format"]["duration"]),
            "bitrate_kbps": int(info["streams"][0]["bit_rate"]) / 1000,
            "integrated_lufs": float(loud["input_i"]), "true_peak_dbtp": float(loud["input_tp"]),
            "lra_lu": float(loud["input_lra"]), "band_energy_fraction": bands(pcm, rate),
            "seam": {"loop_start_s": start / rate, "window_s": width / rate,
                     "rms_jump_db": db(rms(loop)) - db(rms(end)),
                     "spectral_flux_jump": float(np.linalg.norm(spectrum(loop) - spectrum(end))),
                     "boundary_step_peak": float(max(abs(loop[0] - end[-1]))) }}


def distribution(values):
    if not values:
        return {"n": 0, "median": None, "p95": None, "max": None}
    median, p95, maximum = np.percentile(values, [50, 95, 100])
    return dict(n=len(values), median=float(median), p95=float(p95), max=float(maximum))


def onset(samples, threshold=.015):
    hits = np.flatnonzero(samples >= threshold)
    return int(hits[0]) if hits.size else None


def decoder_skip(path):
    packets = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "a:0", "-read_intervals", "%+#1",
        "-show_entries", "packet_side_data=side_data_type,skip_samples", "-of", "json", str(path)]))
    return next((d["skip_samples"] for p in packets.get("packets", []) for d in p.get("side_data_list", [])
                 if "skip_samples" in d), None)


def audit_bank(stem, ext):
    path, index = stem.with_suffix(ext), stem.with_suffix(".json")
    if not (path.exists() and index.exists()):
        return {"status": "absent" if not (path.exists() or index.exists()) else "incomplete",
                "audio_present": path.exists(), "index_present": index.exists()}
    stream = probe(path)["streams"][0]
    rate = int(stream["sample_rate"])
    pcm = decode(path).reshape(-1, int(stream["channels"]))
    amp = abs(pcm).max(axis=1)
    previous_end = 0
    cues = {}
    for name, (offset, length) in json.loads(index.read_text()).items():
        start = round(offset * rate)
        end = start + round(length * rate)
        samples = amp[start:end]
        peak = float(samples.max(initial=0))
        lo = max(previous_end, start - round(.03 * rate))
        previous_end = end
        transient = onset(amp[lo:min(end, start + round(.08 * rate) + 1)])
        error = (lo + transient - start) * 1000 / rate if transient is not None else None
        row = {"offset_s": offset, "duration_s": length, "peak": peak, "clipped": peak >= .999,
               "silent": peak < .015, "within_file": 0 <= start < end <= len(amp), "onset_error_ms": error}
        if stem.name == "tactical" and name in ("boost_loop", "charge_loop", "awaken_aura_loop"):
            width = round(.060 * rate)
            head, tail = pcm[start:start+width], pcm[end-width:end]
            row["seam"] = {"window_s": width/rate, "rms_jump_db": db(rms(head)) - db(rms(tail)),
                           "boundary_step_peak": float(abs(head[0] - tail[-1]).max()),
                           "channel_rms_jump_db": [db(rms(h)) - db(rms(t)) for h,t in zip(head.T, tail.T)]}
        # Reconstruct the PCM that actually entered libmp3lame; mastering adds
        # leading padding. A threshold crossing alone cannot isolate encoder delay.
        if stem.parent.name == "cast" or stem.name == "operator":
            from roster_studio import source_for, trim_take
            from voice_takes import target
            cue = name.removeprefix("vo_")
            speech = name.startswith("vo_") or stem.name == "operator"
            source = target("operator",cue) if stem.name == "operator" else source_for(stem.name,cue)
            if rate == 32000 and source.is_file():
                reference = trim_take(source, speech).astype(float) / 32768
                shift = len(reference) - (end-start)
                if 0 <= shift < len(reference):
                    idx = onset(abs(reference))
                    if idx is not None and error is not None:
                        row["decoded_index_trim_ms"] = 1000 * shift / rate
                        row["reference_onset_ms"] = 1000 * (idx-shift) / rate
                        row["residual_onset_ms"] = error - row["reference_onset_ms"]
        cues[name] = row
    errors = [r["onset_error_ms"] for r in cues.values() if r["onset_error_ms"] is not None]
    residuals = [r["residual_onset_ms"] for r in cues.values() if "residual_onset_ms" in r]
    lengths = [r["duration_s"] for r in cues.values()]
    return {"status": "ok", "path": path_name(path), "cue_count": len(cues), "sample_rate_hz": rate,
            "min_duration_s": min(lengths, default=None), "max_duration_s": max(lengths, default=None),
            "clipped": [k for k,r in cues.items() if r["clipped"]],
            "silent": [k for k,r in cues.items() if r["silent"]],
            "onset_signed_ms": distribution(errors), "onset_absolute_ms": distribution(list(map(abs, errors))),
            "onset_undetected": len(cues)-len(errors), "reference_residual_ms": distribution(residuals),
            "first_packet_skip_samples": decoder_skip(path) if ext==".mp3" else None,
            "cues": cues}


# Common readings in this game's scripts. Unknown ideographs use a two-mora estimate.
READINGS = dict(item.split("=") for item in """
今日=きょう 由良=ゆら 回廊=かいろう 発進=はっしん 満開=まんかい 三=み 薔薇=ばら 一緒=いっしょ
先=さき 行=い 背中=せなか 任=まか 一歩=いっぽ 星=ほし 軌跡=きせき 見切=みき 動=うご 願=ねが
一回=いっかい 一太刀=ひとたち 一度=いちど 一本=いっぽん 一気=いっき 一斉発射=いっせいはっしゃ
一手=いって 一点=いってん 三方向=さんほうこう 二本=にほん 今=いま 今度=こんど 二=ふた 二曲目=にきょくめ
一拍=いっぱく 一文字=いちもんじ 上=あ 下=さ 両=りょう 乱=みだ 交差=こうさ 交差砲=こうさほう
仕上=しあ 休符=きゅうふ 借=か 光=ひかり 光学迷彩=こうがくめいさい 全周波=ぜんしゅうは 全端末=ぜんたんまつ
全翼=ぜんよく 六=む 再=ふたた 再接続=さいせつぞく 冠=かんむり 凍=こお 出力=しゅつりょく 刃=やいば
分離=ぶんり 切=き 切断=せつだん 制限解除=せいげんかいじょ 前=まえ 剣=けん 剣長=けんちょう 務=つと
参=まい 取=と 受=う 右=みぎ 同期=どうき 向=む 咆哮=ほうこう 咲=さ 喪失=そうしつ 四=よ
回線=かいせん 地=ち 地平線=ちへいせん 声=こえ 変=か 大丈夫=だいじょうぶ 大気=たいき 太陽=たいよう
失礼=しつれい 姿勢制御=しせいせいぎょ 守=まも 完了=かんりょう 寒=さむ 射出=しゃしゅつ 展開=てんかい
巡=めぐ 左=ひだり 左旋回=ひだりせんかい 巻=ま 席=せき 幕=まく 平気=へいき 引=ひ 弾=はじ
待=ま 応答=おうとう 息=いき 悔=くや 我=わ 戻=もど 手=て 手拍子=てびょうし 払=はら 折=お
抜=ぬ 押=お 拍手=はくしゅ 拓=ひら 拘束線=こうそくせん 指=ゆび 指示=しじ 挟=はさ 捉=とら
捕=つか 授=さず 接続完了=せつぞくかんりょう 推=お 推力限界=すいりょくげんかい 撃=う 散=ち 整=ととの
斬=き 日蝕=にっしょく 昇=のぼ 星々=ほしぼし 星図=せいず 星庭=ほしにわ 最大=さいだい 最後=さいご
月=つき 極光=きょっこう 槍=やり 横一線=よこいっせん 機関砲=きかんほう 次=つぎ 止=と 残=のこ
氷=こおり 氷片=ひょうへん 決=き 決着=けっちゃく 浮=う 消=き 滑=すべ 滑走路=かっそうろ 炎=ほのお
無礼=ぶれい 照=て 照準=しょうじゅん 王手=おうて 甘=あま 生=い 痺=しび 発射=はっしゃ 皆=みな
直進=ちょくしん 盾=たて 眠=ねむ 知=し 短調=たんちょう 砕=くだ 破=やぶ 礼=れい 礼鏡=れいきょう
私=わたし 穿=うが 突=つ 立=た 管制=かんせい 紅=くれない 紛=まぎ 終=お 結晶=けっしょう 結末=けつまつ
絡=から 統=す 続=つづ 緋色=ひいろ 翼=つばさ 聞=き 聴=き 脇=わき 膝=ひざ 舞=ま 花束=はなたば
落=お 薙=な 術=じゅつ 裁=さば 裂=さ 装甲=そうこう 裏拍=うらはく 見=み 見失=みうしな 覚悟=かくご
計算=けいさん 誓=ちか 読=よ 調律=ちょうりつ 負=ま 貫=つらぬ 貫徹=かんてつ 走=はし 起動=きどう
越=こ 足=あし 足跡=あしあと 足音=あしおと 跪=ひざまず 踊=おど 踏=ふ 込=こ 迎撃=げいげき
近=ちか 近寄=ちかよ 返=かえ 退=ひ 退場=たいじょう 逃=に 通=とお 速度=そくど 遅=おそ 道=みち
還=かえ 鈴音=すずね 鎮魂歌=ちんこんか 開=ひら 間=ま 間合=まあ 防=ふせ 離=はな 離脱=りだつ
雪=ゆき 零度=れいど 雷=いかずち 静=しず 面=めん 音=おと 響=ひび 頭=あたま 頼=たの 飛=と
駆=か 鳴=な 黒=くろ 龍=りゅう 龍槍=りゅうそう
""".split())


def mora_count(text):
    line = re.sub(r"\[[^\]]*\]", "", unicodedata.normalize("NFKC", text))
    line = re.sub(r"[一-龯々]+", lambda m: READINGS.get(m[0], "かな" * len(m[0])), line)
    return sum(ch not in "ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ" for ch in re.findall("[ぁ-ゖァ-ヺー]", line))


def pitches(x, gate):
    # Normalise at each lag using only the overlapping samples. Prefer the
    # first strong periodic peak to avoid selecting multiples of the period.
    blocks = frames(x, 400, 160).astype(float)
    blocks = blocks[np.sqrt(np.mean(blocks ** 2, axis=1)) >= gate]
    if not len(blocks):
        return np.array([])
    blocks -= blocks.mean(axis=1, keepdims=True)
    corr = np.fft.irfft(abs(np.fft.rfft(blocks, 1024)) ** 2, 1024)[:, :231]
    energy = np.pad(np.cumsum(blocks ** 2, axis=1), ((0, 0), (1, 0)))
    lags = np.arange(231)
    corr /= np.maximum(1e-12, np.sqrt(energy[:, 400-lags] * (energy[:, -1:] - energy[:, lags])))
    result = []
    for row in corr:
        peaks = np.flatnonzero((row[1:-1] > row[:-2]) & (row[1:-1] >= row[2:])) + 1
        peaks = peaks[(peaks >= 28) & (peaks <= 229)]
        if not len(peaks):
            continue
        strong = peaks[row[peaks] >= max(.72, .92 * row[peaks].max())]
        if len(strong):
            k = strong[0]
            frac = .5 * (row[k-1] - row[k+1]) / (row[k-1] - 2*row[k] + row[k+1])
            hz = VOICE_RATE / (k + frac)
            if 70 <= hz <= 580:
                result.append(hz)
    return np.array(result)


def features(active):
    # Magnitude centroid and a gain-independent MFCC shape vector (c1..c13).
    spec = abs(np.fft.rfft(active * np.hanning(active.shape[1]), 512))
    hz = np.fft.rfftfreq(512, 1 / VOICE_RATE)
    centroid = np.sum(spec * hz) / max(1e-12, spec.sum())
    edges = 700 * np.expm1(np.linspace(0, np.log1p(8000/700), 28))
    left, center, right = (e[:, None] for e in (edges[:-2], edges[1:-1], edges[2:]))
    filters = np.maximum(0, np.minimum((hz-left)/(center-left), (right-hz)/(right-center)))
    log_mel = np.log(np.maximum(spec ** 2 @ filters.T, 1e-12))
    dct = np.cos(np.pi / 26 * (np.arange(26)[:, None] + .5) * np.arange(1, 14)) * np.sqrt(2/26)
    return float(centroid), (log_mel @ dct).mean(axis=0).tolist()


def measure_voice(path, text):
    stream = probe(path)["streams"][0]
    native = decode(path)
    x = decode(path, VOICE_RATE, 1)
    return measure_samples(native, x, int(stream["sample_rate"])*int(stream["channels"]), text, path_name(path))


def measure_samples(native, x, samples_per_second, text, source):
    peak = float(np.max(abs(native)))
    duration = len(native) / samples_per_second
    blocks = frames(np.pad(x, (0, -len(x) % 320)), 320, 320)
    levels = np.sqrt(np.mean(blocks ** 2, axis=1))
    gate = max(.002, float(levels.max()) * .04)
    ix = np.flatnonzero(levels >= gate)
    bursts = 0
    for segment in np.split(ix, np.flatnonzero(np.diff(ix) >= 9) + 1):
        bursts += int(len(segment) >= 3)
    mora = mora_count(text)
    ratio = duration / mora if mora else None
    flags = []
    if mora >= 2 and ratio > .36:
        flags.append("long_per_mora")
    if 0 < mora <= 8 and duration > 3.6:
        flags.append("long_shout")
    if 0 < mora <= 5 and bursts >= 3:
        flags.append("fragmented_shout")
    f0 = pitches(x, gate)
    cent, mfcc = features(blocks[ix]) if len(ix) else (None, None)
    p = np.percentile(f0, [5, 10, 50, 90, 95]) if len(f0) else None
    active_s = sum(min(320, len(x)-int(i)*320) for i in ix) / VOICE_RATE
    return {"path": source, "text": text, "estimated_mora": mora, "duration_s": duration,
            "active_s": active_s, "duration_per_mora_s": ratio, "active_bursts": bursts,
            "tag_leak_suspect": bool(flags), "flags": flags, "peak": peak, "clipped": peak >= .999,
            "voiced_frames": len(f0), "f0_median_hz": float(p[2]) if p is not None else None,
            "f0_span_90_10_st": float(12*np.log2(p[3]/p[1])) if p is not None else None,
            "f0_span_95_5_st": float(12*np.log2(p[4]/p[0])) if p is not None else None,
            "active_rms_dbfs": db(rms(blocks[ix])) if len(ix) else None,
            "rms_range_db": db(np.percentile(levels[ix],95))-db(np.percentile(levels[ix],20)) if len(ix) else None,
            "crest_db": db(peak) - db(rms(native)), "spectral_centroid_hz": cent, "mfcc13": mfcc}


def contrast(rows, group, reference):
    def mean(keys, field):
        vals = [rows[k][field] for k in keys if k in rows and rows[k][field] is not None]
        return float(np.mean(vals)) if len(vals) == len(keys) else None
    result = {}
    for field, metric in [("f0_median_hz", "pitch_delta_st"), ("active_rms_dbfs", "rms_delta_db")]:
        a, b = mean(group, field), mean(reference, field)
        result[metric] = None if a is None or b is None else (12*math.log2(a/b) if metric == "pitch_delta_st" else a-b)
    return result


def voice_sources(base, pilot):
    # --voice-dir accepts a masters root, roster tree, or single actor folder.
    base = base.resolve()
    folders = [base / s for s in ("roster", "yura", "roster_v2", "yura_v2")]
    if (base.name in (*CAST, "roster", "roster_v2", "yura_v2")
            or (not (base/"roster").is_dir() and any((base/a).is_dir() for a in CAST if a != "yura"))):
        folders = [base]
    for folder in folders:
        if folder.is_dir():
            single = folder.name.removesuffix("_v2")
            for actor, spec in CAST.items():
                directory = folder if single == actor else folder / actor
                if directory.is_dir():
                    prefix = "vo_" if folder.name == "yura_v2" else ""
                    yield folder.name, actor, {k: directory/(prefix+k+".mp3") for k in spec["lines"]}
    if pilot:
        for model in ("v3", "v4"):
            for actor, spec in CAST.items():
                paths = {k: pilot/model/(actor+"_"+k+".mp3") for k in spec["lines"]}
                present = {k: p for k,p in paths.items() if p.is_file()}
                if present:
                    yield "pilot/"+model, actor, present


def compare_voices(voices, banks, baseline):
    comparisons = {}
    for actor in CAST:
        old = baseline["voices"]["yura" if actor == "yura" else "roster"][actor]
        group = "yura_v2" if actor == "yura" else "roster_v2"
        new = voices.get(group, {}).get(actor)
        if not new:
            continue
        stem = "yura" if actor == "yura" else "cast/"+actor
        bank = banks[stem]
        samples = decode(ROOT/bank["path"], VOICE_RATE, 1)
        shipped = {}
        for cue in ("ultimate","awaken","main_shot","sortie"):
            row = bank["cues"]["vo_"+cue]
            start = round(row["offset_s"]*VOICE_RATE)
            x = samples[start:start+round(row["duration_s"]*VOICE_RATE)]
            shipped[cue] = measure_samples(x,x,VOICE_RATE,CAST[actor]["lines"][cue],stem)
        paired = sorted(old["takes"].keys() & new["takes"].keys())
        result = {"paired_cues":len(paired),
                  "decoded_climax_minus_routine":contrast(shipped,["ultimate","awaken"],["main_shot","sortie"])}
        for key, source in (("baseline",old), ("wave4",new)):
            stats = dict(source["contrast"]["climax_minus_routine"])
            for field in ("f0_span_90_10_st","rms_range_db"):
                stats[field] = distribution([source["takes"][c][field] for c in paired
                                             if source["takes"][c][field] is not None])["median"]
            result[key] = stats
        comparisons[actor] = result
    return comparisons


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--skip-voices", action="store_true")
    parser.add_argument("--voice-dir", type=Path, default=MASTERS)
    parser.add_argument("--pilot-dir", type=Path, help="also measure cached v3/ and v4/ pilot takes")
    args = parser.parse_args()
    registry = music_registry()
    music = {p.stem for p in ASSETS.glob("*.mp3")} - {"tactical", "operator", "skill-calls", "awaken_burst"}
    bgm = {k: audit_track(ASSETS/(k+".mp3"), registry.get(k, {"registry": None}))
           for k in sorted(music | registry.keys())}
    print("BGM                              LUFS     dBTP    seam dB    flux", flush=True)
    for k,r in bgm.items():
        if r["status"] == "ok":
            print(f"{k:28} {r['integrated_lufs']:7.2f} {r['true_peak_dbtp']:8.2f} {r['seam']['rms_jump_db']:10.2f} {r['seam']['spectral_flux_jump']:7.3f}")
        else:
            print(k, r["status"])
    stems = {p.stem for p in (ASSETS/"cast").iterdir() if p.suffix in (".mp3", ".json")}
    pairs = [(k, ".wav") for k in ("combat","yura")] + [(k, ".mp3") for k in ("tactical","operator")]
    banks = {k: audit_bank(ASSETS/k, ext) for k,ext in pairs + [("cast/"+s, ".mp3") for s in sorted(stems)]}
    print("\nSprite                        cues    median / P95 audible onset (ms)")
    for k,r in banks.items():
        print(f"{k:28}", r.get("cue_count", ""), r.get("onset_signed_ms", {}).get("median", r["status"]),
              r.get("onset_signed_ms", {}).get("p95", ""))
    voices = {}
    qc_path = ROOT/"media/audio-rsi-w4-qc.json"
    qc = json.loads(qc_path.read_text()) if qc_path.is_file() else {}
    if not args.skip_voices:
        for group, actor, paths in voice_sources(args.voice_dir, args.pilot_dir):
            scripts = CAST[actor]["tts_lines" if group.endswith("_v2") else "lines"]
            rows = {k: measure_voice(p, re.sub(r"\[[^\]]+\]", "", scripts[k]).strip()) for k,p in paths.items() if p.is_file()}
            if group.endswith("_v2"):
                for cue, metrics in rows.items():
                    item = qc.get("takes",{}).get(actor+"/"+cue,{})
                    metrics["legacy_cadence_flags"] = metrics.pop("flags")
                    del metrics["tag_leak_suspect"]
                    metrics["tag_leak_detected"] = None
                    if item.get("accepted") is not None:
                        take = item["attempts"][item["accepted"]]
                        approved = take.get("offline_review",take)
                        if sha256(paths[cue].read_bytes()).hexdigest() == approved["sha256"]:
                            metrics["tag_leak_detected"] = "spoken_direction" in approved["flags"]
            if not rows and actor == "yura" and (group.startswith("roster") or group == "yura_v2"):
                continue  # A foley-only directory has no voice measurements.
            contrasts = {"climax_minus_routine": contrast(rows, ["ultimate","awaken"], ["sortie","main_shot"]),
                         "defeat_minus_main": contrast(rows, ["ko","down"], ["main_shot"])}
            voices.setdefault(group,{})[actor] = {"takes": rows, "contrast": contrasts,
                                                   "missing": sorted(paths.keys()-rows.keys())}
            print(f"{group}/{actor}: {len(rows)} takes, {sum(bool(v.get('legacy_cadence_flags',v.get('flags'))) for v in rows.values())} duration/cadence flags", flush=True)
    methods = {"seam": "Signed head-minus-tail RMS dB and L2 distance of unit-normalized stereo magnitude spectra over 60 ms.",
               "onset": "First sample with any channel >=0.015 absolute in [-30,+80] ms, excluding all samples from the previous cue. Residual subtracts identically thresholded pre-encode PCM when available. Null means no crossing.",
               "voice": "16 kHz mono, 20 ms RMS gate max(0.002, 4% of max RMS), native peak and crest. 25 ms normalized autocorrelation, 10 ms hop. Tag flags screen cadence only. Mora estimates use contextual kanji readings and kana.",
               "contrast": "Equal cue weights. Ratio of mean median voiced F0 in semitones and difference of mean active RMS dBFS. Missing measurements produce null."}
    cast = [c for k,b in banks.items() if k.startswith("cast/") for c in b.get("cues", {}).values()]
    original = [s for g in ("roster", "yura") for s in voices.get(g, {}).values()]
    current = [s for g in ("roster_v2", "yura_v2") for s in voices.get(g, {}).values()]
    performers = current or original
    contrasts = {}
    for name in ("climax_minus_routine", "defeat_minus_main"):
        contrasts[name] = {metric: distribution([s["contrast"][name][metric] for s in performers
                                                  if s["contrast"][name][metric] is not None])
                           for metric in ("pitch_delta_st", "rms_delta_db")}
    summary = {"cast_cues": len(cast), "cast_onset_signed_ms": distribution(
                   [c["onset_error_ms"] for c in cast if c["onset_error_ms"] is not None]),
               "cast_reference_residual_ms": distribution(
                   [c["residual_onset_ms"] for c in cast if "residual_onset_ms" in c]),
               "baseline_actors": len(original), "baseline_takes": sum(len(a["takes"]) for a in original),
               "wave4_actors":len(current), "wave4_fighter_takes":sum(len(a["takes"]) for a in current),
               "contrast_source":"wave4" if current else "original",
               "cast_onset_absolute_ms":distribution([abs(c["onset_error_ms"]) for c in cast if c["onset_error_ms"] is not None]),
               "between_actor_contrast_distributions": contrasts}
    summary["bgm_gates"] = {
        "catalog_complete": len(registry) == 12 and music == registry.keys(),
        "unique_hashes": len({r.get("sha256") for r in bgm.values()} - {None}) == len(bgm),
        "levels_and_seams": all(r["status"] == "ok" and 0 < r.get("loop", 0) < r["duration_s"]
                                and abs(r["integrated_lufs"] + 14) <= .5 and r["true_peak_dbtp"] <= -1.5
                                and abs(r["seam"]["rms_jump_db"]) <= 1.5 for r in bgm.values()),
    }
    summary["audio_allocated_kib"] = int(subprocess.check_output(["du", "-sk", str(ASSETS)]).split()[0])
    summary["audio_within_42_mib"] = summary["audio_allocated_kib"] <= 42*1024
    summary["sprite_banks_pass"] = all(
        b["status"] == "ok" and b["cue_count"] > 0 and not (b["clipped"] or b["silent"] or b["onset_undetected"])
        and b["onset_absolute_ms"]["median"] <= 4 and all(c["within_file"] for c in b["cues"].values())
        for b in banks.values())
    baseline = ROOT/"media/audio-rsi-audit-baseline.json"
    if baseline.is_file() and voices:
        summary["paired_voice_comparison"] = compare_voices(voices,banks,json.loads(baseline.read_text()))
    print("Cast median signed onset / pre-encode residual (ms):",
          summary["cast_onset_signed_ms"]["median"], "/", summary["cast_reference_residual_ms"]["median"])
    if performers:
        for name, metrics in contrasts.items():
            print(name, "actor medians:", {k: round(d["median"], 2) if d["n"] else None for k,d in metrics.items()})
    write_json(args.out, {"methods": methods, "summary": summary, "bgm": bgm, "banks": banks, "voices": voices})
    print("Wrote", args.out)


if __name__ == "__main__":
    main()
