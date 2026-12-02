from pathlib import Path
import argparse
import json
import os
import numpy as np
from PIL import Image,ImageDraw,ImageFont
parser=argparse.ArgumentParser(description="Compare the matched game frames and weapon-hidden backgrounds.")
parser.add_argument("before",type=Path)
parser.add_argument("after",type=Path)
parser.add_argument("--out",type=Path,default=Path("media/gameplay/shot-expansion"))
args=parser.parse_args()
old,new,dst=args.before,args.after,args.out
dst.mkdir(exist_ok=True,parents=True)
names={'harmonica':'满帆七联光','relay':'分离手甲','bindArray':'四束拘束阵','satellites':'浮游炮弹','satelliteBinder':'浮游炮拘束束','frostOrbit':'后副射·环绕冰晶','crystalLances':'侧 CS · 冰枪','microMissileArc':'装甲后 CS · 微型导弹','finger':'星律 · 指尖脉冲','twinRail':'双轨弹','saya':'凛 · 刀波','moonClaw':'由良 · 月爪','lunarPair':'双月刃','frost':'雪代 · 霜刃','twinKunai':'双苦无','storm':'沃尔塔 · 雷刃','katana':'投掷雷刀','dragon':'却月 · 龙枪','guardSnipe':'防御派生狙击','votive':'玛瑞尔 · 圣剑弹','judgment':'审判之剑','quaver':'铃音 · 音符','minorChord':'双音','meridianPoint':'衡司 · 引力球','giltRay':'埃莉诺 · 金光照射','starBall':'星球','vsbrPair':'诺艾尔 · VSBR','artsCrossfire':'阿米娅 · 交叉火力'}
names.update(overheadPulse='头顶浮游炮弹',prismFunnel='浮游冰枪',roseRocket='蔷薇火箭',fullSpectrum='五束合奏',prismChord='棱镜和弦',orbitBlades='环绕雷刀',wardReturn='盾面反射弹',zoomLauncher='蓄力重光',spiritBurst='精神爆发',emotionFlare='情绪迸发')
batches=[['sylvie','chloe','caster_a','mecha_s'],['melody','rin','yura','pyro_f'],['dual_k','polearm_z','knight_x','suzune'],['meridian','eleanor','noel','ak_amiya']]
fontfile=os.environ.get("SHOT_REPORT_FONT","/System/Library/Fonts/STHeiti Medium.ttc")
def tx(d,xy,v,size=19,fill='#eff4f8'): d.text(xy,v,font=ImageFont.truetype(fontfile,size),fill=fill,anchor='lt')
def load(p): return json.loads(p.read_text())
out=[]
for key,n in names.items():
 for scene in ['sand','sky']:
  a,b=[load(root/scene/(key+'.json')) for root in [old,new]]
  for k in ['frame','world','pixel','type','diameter','startRange','gl','radius','variant','style']:assert a.get(k)==b.get(k),(key,k,a.get(k),b.get(k))
  x,y=a['pixel'];r=(x-80,y-72,x+81,y+89)
  row={k:v for k,v in a.items() if k!='seen'};row['scene']=scene
  folder=dst/scene;folder.mkdir(exist_ok=True)
  for i,root in enumerate([old,new]):
   lab=['before','after'][i]
   with Image.open(root/scene/(key+'.png')) as im,Image.open(root/scene/(key+'-background.png')) as bg:
    im=im.convert('RGB');crop=im.crop(r);back=bg.convert('RGB').crop(r)
    diff=np.asarray(crop,dtype=float)-np.asarray(back,dtype=float)
    row[lab]=int((np.abs(diff@np.array([.2126,.7152,.0722]))>=28).sum())
    if i==0:pair=Image.new('RGB',(322,322))
    pair.paste(crop,(161*i,0));pair.paste(back,(161*i,161))
    im.save(folder/(key+'-'+lab+'.jpg'),quality=95,subsampling=0)
  pair.save(folder/(key+'-samples.png'))
  out.append(row)
(dst/'contrast.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
for i,ids in enumerate(batches):
 keys=[k for k in names if len([r for r in out if r['key']==k and r['id'] in ids])==2]
 if not keys:continue
 sheet=Image.new('RGB',(1320,141+158*len(keys)),'#14202b');d=ImageDraw.Draw(sheet)
 tx(d,(20,15),'25 米追视  /  '+'、'.join(ids),29);tx(d,(20,62),'同一战斗帧的弹道局部放大。像素数为武装相对同帧底图的亮度差达到 28/255 的面积。',18)
 for j,t in enumerate(['亮沙 · 调整前','亮沙 · 调整后','天空 · 调整前','天空 · 调整后']):tx(d,(213+j*274,109),t,19,'#a5dbe1')
 for j,k in enumerate(keys):
  y=143+j*158;tx(d,(14,y+38),names[k],18);tx(d,(15,y+70),k,14,'#acc1c9')
  for v,scene in enumerate(['sand','sky']):
   row=next(r for r in out if r['key']==k and r['scene']==scene); ax,ay=row['pixel']
   for z,phase in enumerate(['before','after']):
    with Image.open((new if z else old)/scene/(k+'.png')) as src:
     pic=src.crop((ax-74,ay-36,ax+74,ay+38)).resize((257,129),Image.Resampling.LANCZOS)
    x=213+(v*2+z)*274;sheet.paste(pic,(x,y));tx(d,(x+3,y+132),f"{row[phase]} px",15)
 sheet.save(dst/f'batch-{i+1}.jpg',quality=93,subsampling=0)
for r in out:print(r['key'],r['scene'],r['before'],r['after'])

def frame_links(scene, key):
    files = [('前', 'before.jpg'), ('后', 'after.jpg'), ('取样', 'samples.png')]
    return '／'.join(f'[{label}]({scene}/{key}-{file})' for label, file in files)

def write_index(rows):
    lookup = {(row['key'], row['scene']): row for row in rows}
    lines = ['# 25 米实机逐项对照', '',
             '每组链接从左到右为改前完整画面、改后完整画面、无损取样。无损图上排保留武装，下排仅隐藏武装。左右两栏对应改前与改后。像素数为同版本画面相对底图的亮度差绝对值达到 28/255 的面积。', '']
    for batch, roster in enumerate(batches, 1):
        lines += [f'## 第 {batch} 批', '', f'[整批对比图](batch-{batch}.jpg)', '',
                  '| 角色 · 武装 | 实体直径 m | 亮沙高对比像素 | 亮沙原图 | 天空组高对比像素 | 天空组原图 |',
                  '|---|---:|---:|---|---:|---|']
        for pilot in roster:
            for key in names:
                sand, sky = lookup[key, 'sand'], lookup[key, 'sky']
                if sand['id'] != pilot:
                    continue
                lines.append(f"| {pilot} · {key} | {sand['diameter']:.3f} | "
                             f"{sand['before']} → {sand['after']} | {frame_links('sand', key)} | "
                             f"{sky['before']} → {sky['after']} | {frame_links('sky', key)} |")
        lines.append('')
    (dst / 'samples.md').write_text('\n'.join(lines))

write_index(out)
