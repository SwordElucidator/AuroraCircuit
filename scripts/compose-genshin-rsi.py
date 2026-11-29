"""Compose registered art-review sheets. Face tiles are original framebuffer pixels."""
from pathlib import Path
import json
import sys
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1] / "media/rsi-genshin"
names = ["kaiden", "selene", "rin", "yura", "melody", "chloe", "eleanor", "suzune",
         "lily", "knight", "polearm", "angel"]
title = {"knight":"Knight X", "polearm":"Polearm Z", "angel":"Iron Angel"}
stages = ["polar_dock", "tidal_lock", "prism_relay", "solar_kiln", "lunar_velodrome"]
stage_name = dict(zip(stages, ["极夜船坞", "白帆", "星棱天文台", "日冕", "月环"]))
font = ImageFont.truetype("/System/Library/Fonts/Hiragino Sans GB.ttc", 24)
stage_names = {**stage_name, "dune_array":"赤砂"}
sheets = {
    "face-hair": ([n+"-face" for n in names], (376, 0, 1224, 900), (848, 900)),
    "upper-body": ([n+"-body" for n in names], None, (800, 450)),
    "roster-stages": (["rin-face"] + ["rin-"+s for s in stages[1:]] +
                      [n+"-body" for n in names], None, (640, 360))
}

def compose(folder, compare=False):
    records = {r["name"]:r for r in json.loads((folder/"frames.json").read_text())}
    specs = dict(sheets)
    if compare:
        specs["fabric-details"] = ([n+"-body" for n in names], (430, 320, 1170, 870), (740, 550))
    for key, (shots, crop, size) in specs.items():
        twin = [root/"before", folder] if compare else [folder]
        cols = 2 if compare else 3
        w,h = size
        total = len(shots)*len(twin)
        out = Image.new("RGB", (cols*w, ((total+cols-1)//cols)*(h+41)), "#1e252f")
        draw = ImageDraw.Draw(out)
        for i, shot in enumerate(shots):
            for j, source in enumerate(twin):
                x = (i*len(twin)+j) % cols*w
                y = (i*len(twin)+j) // cols*(h+41)
                with Image.open(source/(shot+".png")) as im:
                    if crop: im=im.crop(crop)
                    if im.size != size: im=im.resize(size, Image.Resampling.LANCZOS)
                    out.paste(im, (x,y+41))
                name=shot.split("-")[0]
                label=f"{title.get(name,name.title())}   {stage_names[records[shot]['stage']]}   {source.name}"
                draw.text((x+12,y+2), label, font=font, fill="#f4e7d8")
        path = root/(key+"-comparison.jpg") if compare else folder/(key+".jpg")
        out.save(path, quality=95, subsampling=0, optimize=True)

def submitted_and_turns(folder):
    w,h=820,461
    out=Image.new("RGB",(2*w,6*(h+35)),"#1e252f")
    draw=ImageDraw.Draw(out)
    for row,name in enumerate(names[:6]):
        for col,source in enumerate([root/"before",folder]):
            x,y=col*w,row*(h+35)
            with Image.open(source/"submitted"/(name+".png")) as im:
                out.paste(im.resize((w,h),Image.Resampling.LANCZOS),(x,y+35))
            draw.text((x+8,y),f"{name.title()}   {source.name}",font=font)
    out.save(root/"submitted-comparison.jpg",quality=95,subsampling=0)
    turns=folder/"turns"
    out=Image.new("RGB",(1280,790),"#1e252f")
    draw=ImageDraw.Draw(out)
    for i,shot in enumerate(sorted(turns.glob("*.png"))):
        x,y=i%2*640,i//2*395
        with Image.open(shot) as im:
            out.paste(im.resize((640,360),Image.Resampling.LANCZOS),(x,y+35))
        draw.text((x+8,y),shot.stem,font=font)
    out.save(turns/"angles.jpg",quality=94,subsampling=0)


if __name__ == "__main__":
    compose(root/sys.argv[1], "--compare" in sys.argv)
    if "--compare" in sys.argv:
        submitted_and_turns(root/sys.argv[1])
