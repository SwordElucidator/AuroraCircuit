"""Compose round-two review sheets from browser captures, retaining their aspect ratio."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1] / "media/rsi-battle"
OLD = ROOT / "final"
RUN = ROOT / "round2"
NEW = RUN / "final"
INK = "#101a2a"
FONT = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 15)


def frame(folder, name, caption, crop=None):
    with Image.open(folder / (name + ".jpg")) as photo:
        return (photo.crop(crop) if crop else photo.copy(), caption)


def sheet(name, rows, width):
    bands = []
    for row in rows:
        boxes = []
        for photo, caption in row:
            ratio = min(width / photo.width, 520 / photo.height)
            size = (round(ratio * photo.width), round(ratio * photo.height))
            boxes.append((photo.resize(size, Image.Resampling.LANCZOS), caption))
        height = max(photo.height for photo, _ in boxes)
        band = Image.new("RGB", (width * len(row), height + 30), INK)
        pen = ImageDraw.Draw(band)
        for i, (photo, caption) in enumerate(boxes):
            x = i * width
            band.paste(photo, (x + (width - photo.width) // 2, (height - photo.height) // 2))
            pen.text((x + 8, height + 6), caption, fill="#c5deed", font=FONT)
        bands.append(band)
    out = Image.new("RGB", (max(b.width for b in bands), sum(b.height for b in bands)), INK)
    y = 0
    for band in bands:
        out.paste(band, (0, y))
        y += band.height
    out.save(ROOT / (name + ".jpg"), quality=93, subsampling=0)


def pair(name, crop=None):
    return [frame(path, name, label + "   /   " + name, crop)
            for path, label in [(OLD, "Round 1"), (NEW, "Round 2")]]


sheet("flow-comparison", [pair(n) for n in ["select", "stage", "versus", "sortie", "result"]] +
      [[frame(RUN / "layouts", "versus-team", "Round 2   /   2v2 formation"),
        frame(NEW, "result", "Round 2   /   MVP and damage contribution", (57, 200, 1025, 390))]], 720)
duel = (285, 166, 885, 632)
combat = [pair(n, duel) for n in ["block", "cancel", "counter", "armor"]]
combat += [pair("burst"), [frame(NEW, "burst-first", "Round 2   /   full ignition frame"),
                          frame(NEW, "burst-half", "Round 2   /   half gauge")]]
combat += [pair("aura", duel), [frame(NEW, "shield", "Round 2   /   guard before contact", duel),
                                frame(NEW, "ignition", "Round 2   /   pillar on release")], pair("timeout")]
sheet("combat-comparison", combat, 600)
times = [20, 60, 140, 340, 890, 1190, 1430, 1840]
sheet("finish-frames", [[frame(path, f"finish-{i}", f"{label}   /   {times[i]} ms")
                         for i in range(start, start + 4)]
                        for path, label in [(OLD, "Round 1"), (NEW, "Round 2")]
                        for start in [0, 4]], 400)
sheet("impact-frames", [[frame(path, f"hit-{i}", f"{label}   /   hitstop {7-i}", (418, 248, 760, 568))
                         for i in range(6)] for path, label in [(OLD, "Round 1"), (NEW, "Round 2")]], 252)
locks = [("red",(500,303,749,497)),("green",(595,241,844,435)),("yellow-energy",(500,303,749,497))]
resources = [(n, (12, 606, 448, 716)) for n in ["half", "full", "yellow-energy"]]
sheet("hud-details", [[frame(NEW, n, n + "   /   target", crop) for n, crop in locks],
                      [frame(NEW, n, n + "   /   energy", crop) for n, crop in resources],
                      [frame(NEW, "hit-0", "Damage and correction", (0, 108, 370, 214)),
                       frame(NEW, "hud", "Team COST", (349, 0, 941, 83)),
                       frame(NEW, "hud", "Armament", (1018, 462, 1270, 718))]], 385)
sheet("tactics", [[frame(RUN / "tactics", n, label, (0, 0, 1280, 220)) for n, label in
                   [("hurry", "0:30   /   HURRY UP"), ("critical", "0:10   /   COST OVER")]],
                 [frame(RUN / "tactics", "critical", "Three tactical lanes", (330, 0, 950, 233)),
                  frame(RUN / "tactics", "hurry", "Empty magazine, cooldown and CS", (994, 451, 1278, 717))]], 680)
layout = RUN / "layouts"
sheet("split-touch", [[frame(layout, n, title) for n, title in pair_] for pair_ in [
    [("four-1280", "4P   /   1280 x 720"), ("duel-960", "2P   /   960 x 540")],
    [("solo-touch-844", "Solo 2v2   /   844 x 390"), ("four-touch-667", "4P   /   667 x 375")],
    [("solo-touch-390", "Solo 2v2   /   390 x 844"), ("four-touch-390", "4P   /   390 x 844")]]], 660)
sheet("mobile-flow", [[frame(RUN / mode, n, size + "   /   " + n) for mode, size in
                       [("portrait", "390 x 844"), ("landscape", "667 x 375")]]
                      for n in ["select", "stage", "versus", "sortie", "result"]], 490)
