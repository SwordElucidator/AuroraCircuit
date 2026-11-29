"""Compose the Phase A evidence sheets from registered, unmodified browser frames."""
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT=Path(__file__).resolve().parents[1]/'media/rsi-face-highpoly'
ROSTER=[('polearm','Long Yan'),('lily','Lily'),('yukino','Yukino'),('chloe','DeepSeek · 大肥鱼'),
        ('eleanor','Eleanor'),('suzune','Suzune'),('yura','Yura'),('melody','Melody'),
        ('rin','Rin'),('selene','Selene'),('kaiden','Kaiden'),('knight','Seraphina'),('angel','Iron Angel')]
FONT=Path('/System/Library/Fonts/Supplemental')

def font(size,bold=False,cjk=False):
    faces=['/System/Library/Fonts/Hiragino Sans GB.ttc','NotoSansCJK-Regular.ttc'] if cjk else []
    for name in faces+[FONT/('Arial Bold.ttf' if bold else 'Arial.ttf'),'DejaVuSans-Bold.ttf' if bold else 'DejaVuSans.ttf']:
        try:return ImageFont.truetype(str(name),size)
        except OSError:pass
    return ImageFont.load_default(size=size)

def draw_text(img,xy,text,size,color='#e4edf4',bold=False):
    ImageDraw.Draw(img).text(xy,text,font=font(size,bold,any(ord(c)>0x3000 for c in text)),fill=color,anchor='lt')

def canvas(w,h,title,caption):
    out=Image.new('RGB',(w,h),'#101b25')
    draw_text(out,(18,13),title,29,bold=True)
    draw_text(out,(19,53),caption,16,'#afc9d6')
    return out

def save(sheet,name):sheet.save(ROOT/(name+'.jpg'),quality=95,subsampling=0,optimize=True)

def frames(name,study=None):
    folder=ROOT/'final'/'studies'/(name+'-face')
    return folder/(study+'.png') if study else ROOT/'final'/(name+'-face.png')

def comparison():
    w,h=810,765
    sheet=canvas(w*2+12,112+(h+40)*len(ROSTER),'Face close-ups','1600 × 900 game frames  /  identical 810 × 765 native-pixel crops')
    for i,text in enumerate(['BEFORE','PHASE A']):draw_text(sheet,(i*(w+12)+18,84),text,18,'#83cfcf',True)
    for i,(name,label) in enumerate(ROSTER):
        y=112+i*(h+40);draw_text(sheet,(18,y+6),label,21,bold=True)
        for j,stage in enumerate(['before','final']):
            image=Image.open(ROOT/stage/(name+'-face.png'))
            assert image.size==(1600,900)
            sheet.paste(image.crop((395,64,1205,829)),(j*(w+12),y+36))
    save(sheet,'face-closeup-comparison')

def study_sheet(file,title,subtitle,columns,roster,crop,tile):
    tw,th=tile;w=len(columns)*(tw+6)-6
    out=canvas(w,112+len(roster)*(th+36),title,subtitle)
    for j,(_,label) in enumerate(columns):draw_text(out,(j*(tw+6)+10,85),label,18,'#83cfcf',True)
    for i,(name,label) in enumerate(roster):
        y=112+i*(th+36);draw_text(out,(12,y+5),label,20,bold=True)
        for j,(key,_) in enumerate(columns):
            with Image.open(frames(name,key)) as image:out.paste(image.crop(crop).resize(tile,Image.Resampling.LANCZOS),(j*(tw+6),y+32))
    save(out,file)

def stages():
    v=ROOT/'verification'
    frames=json.loads((v/'stages/frames.json').read_text())
    stills={r['stage']:v/'stages'/(r['name']+'.png') for r in frames if r['id']=='eleanor'}
    entries=[(stills['polar_dock'],'Eleanor  /  Polar Dock'),(stills['tidal_lock'],'Eleanor  /  White Sail'),
             (v/'ui/eleanor-roster.jpg','Pilot selection'),(v/'ui/eleanor-locked.jpg','Confirmed pilot'),
             (v/'ui/eleanor-moves.jpg','Move guide'),(v/'static/eleanor-hud.jpg','Static release  /  battle HUD'),
             (v/'ui/eleanor-burst.jpg','Awakening'),(v/'ui/eleanor-result.jpg','Result board'),
             (v/'team/rin-enemy-strip.jpg','2v2 enemy lock'),(v/'offline/eleanor-pause.jpg','Offline release  /  pause')]
    sheet=canvas(1928,96+5*582,'Eleanor in the game','Stage lighting and pilot identity across the live interface')
    for i,(p,label) in enumerate(entries):
        y=96+i//2*582;x=i%2*968
        draw_text(sheet,(x+10,y+3),label,22,bold=True)
        with Image.open(p) as im:sheet.paste(im.resize((960,540),Image.Resampling.LANCZOS),(x,y+34))
    save(sheet,'roster-stages-comparison')

if __name__=='__main__':
    import sys
    if 'stages' in sys.argv:stages()
    else:
        comparison()
        study_sheet('sdf-light-sweep','Facial shadow sweep','Fixed camera and expression  /  azimuth in head space',
                    [('sun-65','−65°'),('sun-25','−25°'),('sun25','+25°'),('sun65','+65°')],ROSTER[:-1],(570,320,1030,660),(360,266))
        study_sheet('expressions-sheet','Facial expressions','Fixed simulation pose  /  four independent facial weights',
                    [(s,s.capitalize()) for s in ('neutral','blink','fierce','smile','hurt')],ROSTER[:-1],(565,305,1035,650),(320,235))
        study_sheet('angles-audit','Portrait angles','45° left and right  /  low and elevated cameras',
                    [('left','Left 45°'),('right','Right 45°'),('low','Low angle'),('high','High angle')],ROSTER,(440,130,1160,810),(400,378))
