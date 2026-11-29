"""Export the approved Sylvie plates and draw the six combat HUD silhouettes."""

import argparse
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

parser = argparse.ArgumentParser()
parser.add_argument("source", type=Path)
src = parser.parse_args().source
out = Path("assets/selection")
proof = Path("media/rsi-sylvie/selection")
im = Image.open(src / "sylvie_full_raw.jpg").convert("RGB")
rgb = np.asarray(im, dtype="f4")
bg = np.median(np.concatenate([rgb[:, :15], rgb[:, -15:]], axis=1), axis=1)[:, None, :]
delta = np.linalg.norm(rgb - bg, axis=2)
n, labels, stats, _ = cv2.connectedComponentsWithStats(np.uint8(delta < 20))
# The navy mat shows through between curls, ribbons and shield. Only accept
# components with a solid core matching the sampled ground within JPEG noise.
background = np.zeros(im.size[::-1], bool)
for i in range(1, n):
    x, y, w, h, count = stats[i]
    if count < 3:
        continue
    part = labels[y : y + h, x : x + w] == i
    if np.min(delta[y : y + h, x : x + w][part]) < 6:
        background[y : y + h, x : x + w] |= part
mask = (~background).astype("u1")
_, fg, areas, _ = cv2.connectedComponentsWithStats(mask)
mask = np.uint8(fg == np.argmax(areas[1:, 4]) + 1)
inside = cv2.distanceTransform(mask, cv2.DIST_L2, 5)
near = cv2.dilate(mask, np.ones((7, 7), "u1")) != 0
alpha = np.where(inside >= 2, 1, np.where(near, np.clip((delta - 5) / 75, 0, 1), 0))
clean = np.clip((rgb - bg * (1 - alpha[:, :, None])) / np.maximum(alpha[:, :, None], 0.03), 0, 255)
rgba = Image.fromarray(np.uint8(np.dstack((clean, 255 * alpha))))
box = rgba.getchannel("A").getbbox()
scale = 1428 / (box[3] - box[1])
width, height = (round(k * scale) for k in im.size)
offset = ((1024 - width) // 2, 47 - round(box[1] * scale))
final = Image.new("RGBA", (1024, 1536))
final.paste(rgba.resize((width, height), Image.Resampling.LANCZOS), offset)
final.save(out / "full/sylvie.webp", lossless=True, method=6, exact=True)
banner = Image.open(src / "sylvie_banner_raw.jpg").convert("RGB")
banner.crop((0, 2, 1264, 845)).resize((1536, 1024), Image.Resampling.LANCZOS).save(
    out / "sylvie.webp", quality=96, method=6
)
banner.crop((720, 32, 1016, 328)).resize((448, 448), Image.Resampling.LANCZOS).filter(
    ImageFilter.UnsharpMask(1, 60, 3)
).save(out / "cards/sylvie.webp", quality=96, method=6)
decoded = Image.open(out / "full/sylvie.webp")
alpha = np.array(decoded.getchannel("A"))
assert not alpha[[0, -1]].any() and not alpha[:, [0, -1]].any()
combined = Image.new("RGB", (1024, 768))
for i, color in enumerate(["#f2ede1", "#171f2b"]):
    back = Image.new("RGBA", final.size, color)
    back.alpha_composite(decoded)
    combined.paste(back.resize((512, 768), Image.Resampling.LANCZOS).convert("RGB"), (512 * i, 0))
combined.save(proof / "matte-proof.jpg", quality=93)
print(
    "eye centre",
    ((456 * scale + offset[0]) / 1024, (193 * scale + offset[1]) / 1536),
    "box",
    box,
    "scale",
    scale,
    "offset",
    offset,
)

for cue in ["main_shot", "charge_shot", "sub_shot", "special_shot", "melee", "special_melee"]:
    tile = Image.new("RGB", (384, 384))
    d = ImageDraw.Draw(tile)
    for row in range(384):
        u = row / 384
        d.line((0, row, 384, row), fill=(round(13 + 9 * u), round(30 + 21 * u), round(40 + 19 * u)))
    mint = "#89ffcc"
    flame = "#2dc58b"
    ivory = "#f7efd3"
    gold = "#e2bb72"
    shade = "#a68c58"

    def poly(points, color, edge=None):
        d.polygon(points, fill=color, outline=edge, width=4)

    if cue == "main_shot":
        poly(
            [
                (81, 314),
                (55, 294),
                (101, 234),
                (94, 205),
                (179, 140),
                (229, 132),
                (174, 205),
                (147, 220),
                (122, 277),
            ],
            ivory,
            gold,
        )
        poly([(118, 208), (46, 212), (85, 178), (163, 149), (185, 140)], gold)
        poly([(151, 218), (159, 268), (202, 219), (211, 162)], ivory, gold)
        poly([(176, 172), (214, 115), (343, 29), (249, 135)], flame)
        d.line((183, 167, 332, 37), fill=mint, width=6)
    if cue == "charge_shot":
        poly(
            [
                (38, 316),
                (104, 260),
                (143, 188),
                (157, 106),
                (145, 64),
                (191, 130),
                (180, 171),
                (236, 123),
                (262, 58),
                (259, 141),
                (230, 204),
                (164, 266),
                (81, 304),
            ],
            flame,
        )
        poly([(42, 312), (125, 258), (190, 197), (248, 104), (219, 209), (148, 274)], mint)
        d.arc((65, 37, 316, 319), 12, 109, fill=gold, width=7)
    if cue == "sub_shot":
        poly(
            [(192, 39), (291, 87), (281, 188), (252, 260), (192, 328), (132, 260), (103, 188), (93, 87)],
            gold,
        )
        poly([(192, 56), (273, 98), (259, 202), (192, 299), (125, 202), (111, 98)], ivory)
        poly([(192, 79), (214, 151), (192, 237), (170, 151)], flame, shade)
        for s in [-1, 1]:
            poly(
                [(192 + 12 * s, 207), (192 + 51 * s, 128), (192 + 65 * s, 112), (192 + 48 * s, 181)], gold
            )
    if cue == "special_shot":
        poly(
            [
                (37, 122),
                (122, 144),
                (168, 177),
                (201, 160),
                (229, 111),
                (247, 100),
                (254, 127),
                (347, 52),
                (311, 132),
                (245, 191),
                (226, 228),
                (118, 299),
                (161, 237),
                (71, 253),
                (131, 211),
            ],
            flame,
        )
        poly(
            [
                (52, 135),
                (150, 178),
                (183, 198),
                (241, 141),
                (324, 80),
                (254, 168),
                (207, 222),
                (134, 269),
                (172, 217),
            ],
            mint,
        )
        d.line((90, 272, 41, 312), fill=gold, width=5)
    if cue == "melee":
        poly(
            [
                (84, 301),
                (57, 282),
                (106, 223),
                (87, 190),
                (122, 201),
                (153, 170),
                (158, 209),
                (196, 215),
                (160, 232),
                (139, 229),
            ],
            gold,
        )
        poly(
            [
                (136, 207),
                (167, 138),
                (188, 162),
                (216, 92),
                (223, 121),
                (333, 30),
                (268, 150),
                (205, 219),
            ],
            flame,
        )
        poly([(141, 207), (182, 172), (195, 182), (308, 60), (220, 187), (164, 218)], mint)
    if cue == "special_melee":
        for s in [-1, 1]:
            poly(
                [
                    (192, 260),
                    (192 + s * 90, 204),
                    (192 + s * 142, 71),
                    (192 + s * 118, 186),
                    (192 + s * 138, 171),
                    (192 + s * 106, 245),
                    (192 + s * 47, 276),
                ],
                flame,
            )
            poly(
                [
                    (192 + s * 35, 252),
                    (192 + s * 67, 176),
                    (192 + s * 91, 148),
                    (192 + s * 81, 210),
                    (192 + s * 119, 183),
                    (192 + s * 83, 240),
                ],
                mint,
            )
        poly([(192, 74), (220, 178), (192, 284), (164, 178)], gold)
        poly([(192, 110), (205, 178), (192, 246), (179, 178)], ivory)
    tile.resize((128, 128), Image.Resampling.LANCZOS).save(
        Path("assets/skin/ui/skills") / ("sylvie-" + cue + ".webp"), lossless=True, method=6
    )
