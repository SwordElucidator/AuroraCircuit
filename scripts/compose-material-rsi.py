"""Compose registered JPEG review sheets from the original, lossless capture pairs."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]/"media/rsi-material"
font_path = "/System/Library/Fonts/Hiragino Sans GB.ttc"
title = ImageFont.truetype(font_path,48)
label = ImageFont.truetype(font_path,29)
small = ImageFont.truetype(font_path,24)
ink, muted, accent = "#edf4fa", "#a7bbc9", "#8be1da"

# A box is in source pixels; each member of a pair uses exactly the same box.
closeups = [
    ("kaiden","Kaiden · 战术风衣、青色嵌线与胸带",(420,140,1220,590)),
    ("scabbards","Kaiden · 星棱夜景中的双鞘与鞘口",(490,270,1130,630)),
    ("selene-hair","Selene · 兜帽内的白发、冰蓝胸石与肩扣",(490,180,1210,900)),
    ("staff","Selene · 暖光下的法杖与晶刃",(84,0,1204,630)),
    ("funnel","Selene · 浮游炮的晶壳、倒角与内部发光槽",None),
    ("angel","Iron Angel · 目镜、胸核、白釉与钛色骨架",(240,45,1360,885)),
    ("rin","Rin · 极夜船坞的发冠、虹膜与面颊",(528,0,1096,620)),
    ("yura","Yura · 白帆日光下的浅色发束与面部",(545,55,1105,610)),
    ("moons","Yura · 月牙刃与背光晶核",(210,110,1390,774)),
    ("chloe","Chloe · 大剑中央光槽与袖口",(402,0,1162,684)),
    ("melody","Melody · 暖光下的发束与手腕棱镜",(350,90,1330,825)),
    ("melody-trim","Melody · 哑光布料与青色饰条",(330,80,1280,815)),
    ("knight","Knight X · 暖光下的剑刃、深色甲片与外套",(65,95,1275,825)),
]
stages = [
    ("kaiden","白帆海洋实习场 · 日光下的风衣与金属扣",None),
    ("angel","极夜船坞 · 冷环境光下的白甲",None),
    ("moons","星棱天文台 · 月牙刃轮廓",None),
    ("knight","日冕能源工坊 · 暖光下的深色战甲",None),
    ("chloe","月环校际竞速场 · 双手大剑",None),
    ("selene-hair","云海风场 · 兜帽内发丝与胸石",None),
    ("melody","赤砂野外观测站 · 受光侧发束",None),
    ("melody-trim","樱庭教学区 · 深色布料与棱镜",None),
    ("beam","实战回放 · Melody 光束与蓝色点光",None),
    ("blast","实战回放 · 近身爆炸与琥珀色点光",None),
    ("flame","实战回放 · Rin 拔刀突进的焰边",None),
    ("awake","实战回放 · Knight X 觉醒与近身补光",None),
]
compat = [(name,caption,None) for name,caption in [
    ("kaiden","Kaiden · 风衣饰条与配件"),("yura","Yura · 人像特化与紧凑衣料回退"),
    ("rin","Rin · 刘海、眼部与面颊"),("angel","Iron Angel · 机甲与关节"),
    ("chloe","Chloe · 大剑、装甲与袖口"),("beam","Melody · 多光束战斗"),
]]


def sheet(filename,heading,rows,backend=False):
    width,gap,pad=1080,14,24
    heights=[]
    for _,_,box in rows:
        aspect=(box[2]-box[0])/(box[3]-box[1]) if box else 16/9
        heights.append(round(min(800,width/aspect)))
    columns=3 if backend else 2
    image=Image.new("RGB",(2*pad+columns*width+(columns-1)*gap,152+sum(h+77 for h in heights)),"#101922")
    draw=ImageDraw.Draw(image)
    draw.text((pad,12),heading,font=title,fill=ink)
    for j,col in enumerate(("WebGL 2","强制 WebGL 1 · 16 槽","强制 WebGL 1 · 模拟 8 槽能力") if backend else ("基线","最终材质")):
        draw.text((pad+j*(width+gap),89),col,font=label,fill=muted if not j else accent)
    y=146
    for (name,caption,box),h in zip(rows,heights):
        draw.text((pad,y),caption,font=small,fill=ink)
        for j in range(columns):
            folder="final" if backend or j else "before"
            if backend and j==2:folder="gl1-eight"
            suffix="-gl1" if backend and j==1 else ""
            with Image.open(root/folder/(name+suffix+".png")) as raw:
                tile=raw.crop(box) if box else raw
                scale=min(width/tile.width,h/tile.height)
                size=round(scale*tile.width),round(scale*tile.height)
                tile=tile.convert("RGB").resize(size,Image.Resampling.LANCZOS)
                x=pad+j*(width+gap)+(width-size[0])//2
                image.paste(tile,(x,y+43))
        y+=h+77
    image.save(root/filename,quality=94,subsampling=0,optimize=True)


sheet("closeup-comparison.jpg","角色与装备材质",closeups)
sheet("lighting-combat-comparison.jpg","八座舞台与战斗点光",stages)
sheet("webgl-compat.jpg","双后端实机对照",compat,True)
