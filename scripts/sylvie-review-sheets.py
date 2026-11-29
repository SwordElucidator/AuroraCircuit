from PIL import Image, ImageDraw
from pathlib import Path

r = Path("media/rsi-sylvie")


def sheet(files, output, cols, w, h):
    if not files:
        raise ValueError(f"No frames for {output}")
    dest = Image.new("RGB", (cols * w, ((len(files) + cols - 1) // cols) * (h + 22)), "#202730")
    d = ImageDraw.Draw(dest)
    for i, (lbl, path) in enumerate(files):
        im = Image.open(path).convert("RGB")
        im.thumbnail((w, h), Image.Resampling.LANCZOS)
        x = i % cols * w
        y = i // cols * (h + 22)
        dest.paste(im, (x + (w - im.width) // 2, y))
        d.text((x + 9, y + h + 4), lbl, fill="#e7e8da")
    dest.save(output, quality=94)


# Cyan/magenta registration: coincident silhouettes are neutral.
original = Image.open(r / "model/disarmed-unlit.jpg").convert("L")
reverse = Image.open(r / "model/round-trip-unlit.jpg").convert("L")
Image.merge("RGB", (original, reverse, original)).save(r / "model/return-overlay.jpg", quality=96)
sheet([(p.stem, p) for p in sorted((r / "rig").glob("*.jpg"))], r / "rig-poses.jpg", 4, 355, 355)
sheet(
    [
        (s, r / p)
        for s, p in [
            ("Source FBX - six unlit views", "baseline/source-unlit.jpg"),
            ("Original pose - polearm detached", "model/disarmed-unlit.jpg"),
            ("24-joint DQS rest pose", "model/rest-unlit.jpg"),
            ("Sculpt overlay - reverse corrective", "model/return-overlay.jpg"),
            ("Detached original polearm", "model/spear-unlit.jpg"),
            ("Original facial sampling", "baseline/source-face.jpg"),
        ]
    ],
    r / "geometry.jpg",
    2,
    800,
    535,
)
for name, keys, cols in [
    ("lobby", ["select-desktop", "select-portrait", "select-landscape"], 3),
    (
        "sortie-gear",
        [
            "buster",
            "flame-wave",
            "shield-charge",
            "shield-block",
            "bird",
            "light",
            "sword",
            "ultimate-fire",
        ],
        2,
    ),
    (
        "hero",
        [
            "sortie",
            "chase-36",
            "awaken-14",
            "awaken-15",
            "ultimate-close",
            "ultimate-card",
            "ko-impact",
            "ko-slash",
            "ko-breakup",
            "victory-smile",
            "victory-blink",
            "victory-narrow",
        ],
        3,
    ),
]:
    sheet([(k, r / "scenes" / (k + ".jpg")) for k in keys], r / (name + ".jpg"), cols, 500, 310)
sheet([(p.stem, p) for p in sorted((r / "release").glob("*load*.jpg"))], r / "loading.jpg", 3, 480, 270)
for n in ["sylvie-face", "sylvie-sail-face"]:
    files = [(p.stem, p) for p in sorted((r / "faces/studies" / n).glob("*.png"))]
    if not files:
        files = [
            (p.stem, p)
            for p in sorted((r / "faces/studies").glob(n + "-*.png"))
            if not (n == "sylvie-face" and "sail" in p.stem)
        ]
    sheet([(n, r / "faces" / (n + ".png"))] + files, r / (n + ".jpg"), 3, 520, 293)
