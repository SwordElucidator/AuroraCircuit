from pathlib import Path
from PIL import Image
import cv2, numpy as np
import argparse
parser=argparse.ArgumentParser(description='Prepare approved Noel full-body and landscape originals')
parser.add_argument('source',type=Path)
src=parser.parse_args().source
out=Path('assets/selection')
im=Image.open(src/'noel_full_raw.jpg').convert('RGB');rgb=np.float32(im)
# Estimate the source ground by row from both unloaded gutters.
bg=np.median(np.concatenate([rgb[:,:16],rgb[:,-16:]],1),1)[:,None,:]
delta=np.linalg.norm(rgb-bg,axis=2)
_,labels,stats,_=cv2.connectedComponentsWithStats((delta<21).astype('u1'))
border=np.unique(np.r_[labels[0],labels[-1],labels[:,0],labels[:,-1]])
# Enclosed negative spaces have the same flat blue as the exterior and extend over several pixels.
# Sample the four openings between the curls, plus the two underarm gaps.
# Keep the similarly coloured panels of the corset and cannons opaque.
gaps=[k for k,r in enumerate(stats) if k and r[4]>45 and
      ((120<=r[0]<=630 and 270<=r[1]<=345) or (330<=r[0]<=340 and 405<=r[1]<=415) or
       (525<=r[0]<=530 and 495<=r[1]<=500))]
background=np.isin(labels,[*border[border!=0],*gaps])
mask=(~background).astype('u1')
_,fg,areas,_=cv2.connectedComponentsWithStats(mask)
mask=np.uint8(fg==1+np.argmax(areas[1:,4]))
dist=cv2.distanceTransform(mask,cv2.DIST_L2,5)-cv2.distanceTransform(1-mask,cv2.DIST_L2,5)
alpha=np.clip(.5+dist*.39,0,1)
alpha=cv2.GaussianBlur(alpha,(3,3),.42)
clean=np.clip((rgb-bg*(1-alpha[:,:,None]))/np.maximum(.08,alpha[:,:,None]),0,255)
rgba=Image.fromarray(np.uint8(np.dstack((clean,alpha*255))))
box=rgba.getchannel('A').getbbox(); print('bounds',box)
scale=(1475-47)/(box[3]-box[1]); resized=rgba.resize((round(im.width*scale),round(im.height*scale)),Image.Resampling.LANCZOS)
canvas=Image.new('RGBA',(1024,1536));off=((1024-resized.width)//2,47-round(box[1]*scale));canvas.paste(resized,off)
canvas.save(out/'full/noel.webp',quality=96,method=6,exact=True)
banner=Image.open(src/'noel_banner_raw.jpg').convert('RGB').crop((0,2,1264,845)).resize((1536,1024),Image.Resampling.LANCZOS)
banner.save(out/'noel.webp',quality=95,method=6)
banner.crop((827,15,1245,433)).resize((448,448),Image.Resampling.LANCZOS).save(out/'cards/noel.webp',quality=96,method=6)
final=Image.open(out/'full/noel.webp');a=final.getchannel('A');print(scale,off,a.getbbox(),np.asarray(a)[[0,-1]].max(),np.asarray(a)[:,[0,-1]].max())
proof=Image.new('RGB',(1024,768))
for i,color in enumerate(['#f7f4ef','#171a28']):
 panel=Image.new('RGBA',final.size,color);panel.alpha_composite(final);proof.paste(panel.resize((512,768),Image.Resampling.LANCZOS).convert('RGB'),(512*i,0))
proof.save('media/rsi-noel/selection/matte-proof.jpg',quality=94)

# Preserve the HUD's 128 px icon grid. Each silhouette uses the same pale core
# as its in-game counterpart, readable against either map at reduced size.
from PIL import ImageDraw
S=384
for cue in ('main_shot','charge_shot','sub_shot','special_shot','melee','special_melee'):
 tile=Image.new('RGB',(S,S),'#172842')
 draw=ImageDraw.Draw(tile)
 for row in range(S):
  t=row/S;draw.line((0,row,S,row),fill=(int(16+22*t),int(32+18*t),int(53+26*t)))
 def beam(x,y,dx,dy,size):
  draw.line((x,y,x+dx,y+dy),fill='#438fa9',width=size+22)
  draw.line((x,y,x+dx,y+dy),fill='#8febff',width=size+9)
  draw.line((x,y,x+dx,y+dy),fill='#f3ffff',width=size)
 if cue in ('main_shot','charge_shot','sub_shot'):
  for j in ([0,85] if cue=='sub_shot' else [35]):
   x,y=56+j,270+j//4
   draw.polygon([(x-28,y+28),(x-23,y-9),(x+62,y-92),(x+88,y-85),(x+78,y-53),(x+14,y+28)],fill='#d3dbe9',outline='#7184aa',width=6)
   beam(x+75,y-78,156,-146,23 if cue=='charge_shot' else 8)
 elif cue=='special_shot':
  draw.ellipse((50,43,334,337),outline='#9eefff',width=15)
  draw.arc((68,62,317,317),5,210,fill='#eeb7e0',width=14)
  beam(98,285,184,-193,9)
 elif cue=='melee':
  beam(113,254,190,-209,14);draw.line((54,312,115,248),fill='#e9e4f1',width=27)
  draw.line((87,226,137,272),fill='#a6cddd',width=12)
 else:
  for j,ink in enumerate(('#685e91','#ab90bd','#c5faff')):
   x=58+74*j;y=142-j*19
   draw.polygon([(x,y),(x+2,y-61),(x+28,y-36),(x+65,y-40),(x+89,y-68),(x+87,y),(x+79,y+33),(x+53,y+54),(x+23,y+45)],fill=ink)
   draw.polygon([(x+17,y+53),(x+70,y+47),(x+109,y+132),(x-8,y+142)],fill=ink)
 tile.resize((128,128),Image.Resampling.LANCZOS).save(Path('assets/skin/ui/skills')/('noel-'+cue+'.webp'),quality=94,method=6)
