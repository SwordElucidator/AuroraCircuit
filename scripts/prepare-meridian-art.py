"""Convert the supplied full-body art and its landscape key art into the game's layouts."""
import argparse
import math
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

parser=argparse.ArgumentParser()
parser.add_argument("portrait",type=Path)
parser.add_argument("banner",type=Path)
args=parser.parse_args()
out=Path("assets/selection")
im=np.asarray(Image.open(args.portrait).convert("RGB"),dtype="float32")
# The photographed backing changes value across both axes. Flood from the margins
# and keep enclosed costume panels even where silver cloth matches the background.
h,w=im.shape[:2]
left=np.median(im[:,:12],axis=1)[:,None,:]
right=np.median(im[:,-12:],axis=1)[:,None,:]
bg=left+(right-left)*np.linspace(0,1,w,dtype="float32")[None,:,None]
delta=np.linalg.norm(im-bg,axis=2)
_,labels,stats,_=cv2.connectedComponentsWithStats(np.uint8(delta<23))
exterior=np.unique(np.r_[labels[0],labels[-1],labels[:,0],labels[:,-1]])
gaps=[i for i,(x,y,ww,hh,n) in enumerate(stats) if i and n>650 and hh>100 and (x<w*.40 or x>w*.59) and y>h*.26]
mask=np.uint8(~np.isin(labels,[*exterior[exterior!=0],*gaps]))
_,labs,areas,_=cv2.connectedComponentsWithStats(mask)
mask=np.uint8(labs==1+np.argmax(areas[1:,4]))
alpha=cv2.GaussianBlur(mask.astype("float32"),(3,3),.54)
color=np.clip((im-bg*(1-alpha[...,None]))/np.maximum(.10,alpha[...,None]),0,255)
rgba=Image.fromarray(np.uint8(np.dstack((color,255*alpha))))
body=rgba.crop(rgba.getchannel("A").getbbox())
body=body.resize((round(body.width*1430/body.height),1430),Image.Resampling.LANCZOS)
canvas=Image.new("RGBA",(1024,1536));canvas.paste(body,((1024-body.width)//2,46))
canvas.save(out/"full/meridian.webp",quality=95,method=6,exact=True)
banner=Image.open(args.banner).convert("RGB").resize((1536,1024),Image.Resampling.LANCZOS)
banner.save(out/"meridian.webp",quality=94,method=6)
banner.crop((859,0,1307,448)).save(out/"cards/meridian.webp",quality=95,method=6)
# The same polar glyphs appear in the hand cast and the six HUD silhouettes.
for i,cue in enumerate(("main_shot","charge_shot","sub_shot","special_shot","melee","special_melee")):
    tile=Image.new("RGB",(384,384)); d=ImageDraw.Draw(tile)
    for y in range(384):
        d.line((0,y,384,y),fill=(15+y//38,19+y//27,39+y//18))
    d.arc((42,42,342,342),184,347,fill="#4e526e",width=3)
    d.arc((42,42,342,342),5,158,fill="#4e526e",width=3)
    ink=["#81cfff","#c694ff","#5bbdff","#ff5576","#cbd7ff","#ed4671"][i]
    glyph=Image.new("RGBA",tile.size); g=ImageDraw.Draw(glyph)
    if i==0:
        g.polygon([(66,311),(164,176),(312,69),(209,220)],fill=ink)
        g.line([(89,291),(192,191),(286,89)],fill="white",width=8)
    elif i==1:
        for x,y,c in [(80,183,"#68cfff"),(133,278,"#ff6b88")]:g.ellipse((x-21,y-21,x+21,y+21),fill=c)
        g.polygon([(84,227),(144,176),(327,66),(204,212),(127,259)],fill=ink)
        g.line((123,222,311,83),fill="white",width=8)
    elif i==2:
        for j in range(3):
            pts=[]
            for k in range(64):
                t=k/63; a=2*math.pi*j/3+3*t;r=133*(1-.87*t)
                pts.append((192+r*math.cos(a),192+r*math.sin(a)))
            g.line(pts,fill=ink,width=12)
        g.ellipse((165,165,219,219),fill="#172b57",outline="white",width=5)
    elif i==3:
        for r in (45,79,124):g.arc((156-r,211-r,156+r,211+r),205,430,fill=ink,width=9)
        g.line([(88,268),(194,181),(290,116)],fill="white",width=13)
    elif i==4:
        g.polygon([(67,264),(119,197),(136,139),(167,113),(187,126),(205,111),(226,122),(246,117),(268,142),(286,148),(283,178),(240,234),(194,250),(137,302)],fill=ink)
        for x in (160,190,219):g.line((x,145,x+25,167),fill="#596286",width=7)
    else:
        pts=[(87,314),(177,202),(144,201),(227,75),(214,164),(267,131),(208,217),(238,219),(110,294)]
        g.polygon(pts,fill="#14101f",outline=ink,width=12)
        g.line([(100,303),(190,193),(165,196),(218,103)],fill="white",width=4)
    tile=tile.convert("RGBA")
    tile.alpha_composite(glyph.filter(ImageFilter.GaussianBlur(8)));tile.alpha_composite(glyph)
    tile.convert("RGB").resize((128,128),Image.Resampling.LANCZOS).save(Path("assets/skin/ui/skills")/f"meridian-{cue}.webp",quality=94)
