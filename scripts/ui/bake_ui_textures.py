"""Bake the original arcade skin from a 4x raster at double logical resolution. Requires Pillow and NumPy."""
from pathlib import Path
import hashlib

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[2] / "assets/skin/ui"
S = 4
EXPORT_SCALE = 2
CYAN = (41, 219, 244)
GOLD = (255, 183, 85)
ROSE = (255, 83, 113)
STEEL = (125, 154, 177)


def tint(color, factor):
    return tuple(min(255, round(v * factor)) for v in color)


class Bake:
    def __init__(self, w, h, name):
        self.w, self.h, self.name = w, h, name
        self.img = Image.new("RGBA", (w*S, h*S))
        self.d = ImageDraw.Draw(self.img)
        seed = int.from_bytes(hashlib.sha256(name.encode()).digest()[:4], 'big')
        self.rng = np.random.default_rng(seed)

    def pts(self, points):
        return [(round(x*S), round(y*S)) for x, y in points]

    def line(self, points, color, width=1):
        self.d.line(self.pts(points), fill=color, width=max(1, round(width*S)))

    def metal(self, points, color, depth=2):
        # Crop each relief before deriving its height field and directional normals.
        pts = self.pts(points)
        x0 = max(0, min(x for x,y in pts)-2)
        y0 = max(0, min(y for x,y in pts)-2)
        x1 = min(self.w*S, max(x for x,y in pts)+3)
        y1 = min(self.h*S, max(y for x,y in pts)+3)
        m = Image.new('L',(x1-x0,y1-y0))
        ImageDraw.Draw(m).polygon([(x-x0,y-y0) for x,y in pts], fill=255)
        hf = np.asarray(m.filter(ImageFilter.GaussianBlur(depth*S*.48)),dtype=float)/255
        dy, dx = np.gradient(hf)
        light = (dx*.8+dy)*depth*S
        y,x = np.indices(hf.shape)
        t = (y+y0)/(self.h*S)
        band = np.exp(-((t-.28)/.15)**2)
        if self.name=='vs-emblem':
            angle=t+.16*(x+x0)/(self.w*S)
            band += 1.15*np.exp(-((angle-.46)/.028)**2)+.9*np.exp(-((angle-.61)/.052)**2)
        if self.name.startswith('score-'):
            sweep=(x+x0)/(self.w*S)+.2*t
            band += .95*np.exp(-((sweep-.54)/.13)**2)
        brushing = self.rng.normal(0,1,(len(y),1))+self.rng.normal(0,1,hf.shape)
        gain = (.52+.35*(1-t)+.26*band+.09*np.sin(t*12)+1.9*light)
        rgb = gain[:,:,None]*color + (brushing+61*np.maximum(light,0)**1.2)[:,:,None]
        layer = Image.fromarray(np.uint8(np.clip(rgb,0,255)))
        self.img.paste(layer,(x0,y0),m)

    def save(self):
        self.img.resize((self.w*EXPORT_SCALE,self.h*EXPORT_SCALE),Image.Resampling.LANCZOS).save(
            OUT/(self.name+'.webp'),quality=91,method=6,exact=True)


def cut(x,y,w,h,c):
    return [(x+c,y),(x+w-c,y),(x+w,y+c),(x+w,y+h-c),(x+w-c,y+h),
            (x+c,y+h),(x,y+h-c),(x,y+c)]


def plate(name,w,h,color,margin):
    b=Bake(w,h,name)
    c=min(margin*.54,h*.28)
    for inset,shade,bevel in [(1,(85,105,125),2),(3,(32,42,56),1),
                               (5,(64,78,94),2),(7,(18,28,41),2)]:
        x,y=inset,inset
        r,t=w-x,h-y
        edge=max(2,c-inset*.48)
        points=cut(x,y,w-2*x,h-2*y,edge)
        if name=='hud-clock-frame':
            points=[(x,y+5),(x+11,y+5),(x+16,y),(r-16,y),(r-11,y+5),(r,y+5),
                    (r-4,t-15),(r-12,t-11),(r-15,t),(x+15,t),(x+12,t-11),(x+4,t-15)]
        elif name=='btn-plate-active':
            points=[(x+3,y+12),(x+15,y),(r-17,y),(r,y+13),(r-5,t-7),
                    (r-13,t),(x+10,t),(x,t-10)]
            if inset==7:
                shade=(26,54,69)
        elif name=='hud-energy-deck':
            points=[(x,y+13),(x+13,y),(r-10,y),(r,y+9),(r,t-16),(r-15,t),
                    (x+9,t),(x,t-8)]
        elif name=='callout-plate':
            points=[(x,y+14),(x+15,y),(r-2,y),(r,t-14),(r-14,t),(x,t)]
        elif name=='telemetry-rail':
            points=[(x,y+3),(x+8,y+3),(x+11,y),(r,y),(r,t-5),(r-8,t-5),
                    (r-11,t),(x,t)]
        elif name.startswith('hud-weapon'):
            points=[(x,y+9),(x+8,y),(r-12,y),(r,y+11),(r,t-7),(r-7,t),
                    (x+11,t),(x,t-10)]
        b.metal(points,shade,bevel)
    for flip in (False,True):
        def mirror(p):
            return [(w-x if flip else x,y) for x,y in p]
        b.line(mirror([(3,c+6),(3,c),(c,3),(margin-2,3)]),color,1.4)
        b.line(mirror([(3,h-c-3),(c,h-3),(margin-1,h-3)]),tint(color,.55),1)
        if h>=46:
            cx,cy=margin*.58,h*.5
            b.metal(mirror(cut(cx-2,cy-2,4,4,.9)),(104,119,135),.9)
            b.line(mirror([(cx-1,cy+1),(cx+1,cy-1)]),(13,19,29),.7)
    if name=='hud-clock-frame':
        for side in (0,1):
            def wing(points):
                return [(w-x if side else x,y) for x,y in points]
            b.metal(wing([(2,13),(13,9),(16,12),(12,h-16),(6,h-21)]),STEEL,1.3)
            for y in (24,30,36):
                b.line(wing([(6,y),(11,y-2)]),GOLD,1.3)
    elif name.startswith('hud-weapon'):
        for j in range(3):
            b.line([(w-14,19+j*6),(w-7,16+j*6)],tint(color,.8),1.6)
        b.metal([(4,13),(10,8),(15,8),(15,h-7),(9,h-7),(4,h-14)],(34,54,68),1.5)
        b.line([(15,12),(15,h-13)],color,1.3)
    elif name=='hud-energy-deck':
        for i in range(3):
            b.line([(4+i*3,h-16),(10+i*2,h-23)],GOLD,1.4)
        b.line([(19,h-5),(w-20,h-5)],(123,95,51),1.4)
    elif name=='telemetry-rail':
        for i in range(8,w-7,6):
            b.line([(i,h-7),(i,h-(11 if i%3 else 9))],STEEL,.8)
    elif name=='callout-plate':
        for i in (0,4):
            b.line([(4+i,22),(13+i,12)],ROSE,1.7)
    elif name=='btn-plate-active':
        b.line([(23,5),(w-23,5)],CYAN,2.3)
        b.metal([(4,16),(16,5),(22,5),(18,18),(14,h-11),(8,h-6),(3,h-14)],STEEL,2)
        b.metal([(5,22),(13,11),(10,h-17),(5,h-12)],CYAN,1.2)
        b.line([(16,h-15),(20,13),(24,8)],GOLD,1.25)
        b.metal([(w-23,5),(w-18,4),(w-2,15),(w-5,23),(w-13,15)],STEEL,1.6)
        b.line([(24,h-5),(w-23,h-5)],(48,111,120),1.4)
    if name.startswith('frame-panel'):
        for i in (0,w-21):
            for j in (0,h-20):
                for u,v in ((11,10),(16,10)):
                    b.metal(cut(i+u,j+v,2.7,2.7,.7),(141,161,170),.75)
    b.save()


def tiles():
    for name in ('metal-brushed','hex-mesh','hazard-amber','hazard-crimson','hud-bar-gloss'):
        w,h=128,96
        b=Bake(w,h,name)
        y,x=np.indices((h*S,w*S))/S
        if name=='metal-brushed':
            noise=b.rng.normal(0,1.8,(h*S,1))+b.rng.normal(0,1.5,x.shape)
            v=5*np.sin(2*np.pi*y/h*39+np.sin(2*np.pi*x/w))+4*np.cos(2*np.pi*x/w)+2*np.sin(2*np.pi*y/h)+noise
            rgb=np.array([29,39,52])+v[:,:,None]
        elif name=='hex-mesh':
            weave=np.where(((x//4+y//4)%2)==0,np.cos(x*np.pi/2),np.cos(y*np.pi/2))*2.8
            rgb=np.array([15,22,32])+weave[:,:,None]
        elif name.startswith('hazard'):
            v=((x+y)%32 < 13)*.75+.18
            rgb=v[:,:,None]*np.array(GOLD if name.endswith('amber') else ROSE)
        else:
            v=.5+.33*np.cos(2*np.pi*(y/h-.16))+.22*np.exp(-((y/h-.19)/.036)**2)
            rgb=v[:,:,None]*np.array([242,249,255])
        b.img=Image.fromarray(np.uint8(np.clip(rgb,0,255))).convert('RGBA')
        b.d=ImageDraw.Draw(b.img)
        if name=='hud-bar-gloss':
            alpha=(12+v*98).astype('uint8')
            b.img.putalpha(Image.fromarray(alpha))
            for xx in range(0,w,8):
                b.line([(xx,h-2),(xx,h-(13 if xx%32==0 else 7))],(218,238,250,162),1.15)
            b.line([(0,2),(w,2)],(224,249,255,169),1.7)
        if name=='hex-mesh':
            for j in range(-1,14):
                for i in range(-1,10):
                    a=i*16+(j%2)*8
                    k=j*12
                    b.line([(a-8,k-4),(a,k-8),(a+8,k-4),(a+8,k+4),(a,k+8),(a-8,k+4),(a-8,k-4)],(33,47,62),.85)
        b.save()


LETTERS={
 'V':[[(0,0),(27,0),(38,66),(77,0),(100,0),(42,100),(20,100)]],
 'S':[[(22,0),(100,0),(86,21),(34,21),(27,36),(76,40),(88,52),(68,88),(53,100),(0,100),(12,78),(51,78),(60,62),(13,56),(6,43)]],
 'A':[[(0,100),(57,0),(86,0),(100,100),(72,100),(70,79),(37,79),(25,100)],[(48,59),(68,59),(65,28)]],
 'B':[[(0,100),(20,0),(80,0),(98,13),(93,39),(78,50),(88,61),(80,90),(65,100)],[(41,39),(64,39),(73,32),(75,21),(45,21)],[(32,79),(57,79),(66,73),(68,61),(35,61)]],
 'E':[[(0,100),(22,0),(100,0),(90,23),(45,23),(41,39),(82,39),(76,58),(37,58),(32,78),(79,78),(72,100)]],
 'X':[[(0,100),(42,49),(22,0),(52,0),(64,29),(88,0),(115,0),(77,48),(97,100),(68,100),(56,68),(28,100)]]
}


def glyph(b,letter,x,y,w,h,col):
    polys=[[(x+a*w/100,y+c*h/100) for a,c in p] for p in LETTERS[letter]]
    p=polys[0]
    if b.name=='vs-emblem':
        # Sweep every edge through the extrusion vector so side walls join at corners.
        for i,(ax,ay) in enumerate(p):
            bx,by=p[(i+1)%len(p)]
            if np.hypot(bx-ax,by-ay)>0:
                face=.38+.22*abs(by-ay)/np.hypot(bx-ax,by-ay)
                b.metal([(ax,ay),(bx,by),(bx+7,by+11),(ax+7,ay+11)],tint(col,face),1)
    else:
        b.metal([(a+3,c+6) for a,c in p],tint(col,.37),3)
    b.metal(p,col,3)
    for hole in polys[1:]:
        b.metal(hole,(22,32,46),1.4)


def wings(b,col):
    w,h=b.w,b.h
    for side in (0,1):
        for i in range(3):
            p=[(.05+i*.047,.18+i*.18),(.38,.43+i*.10),(.47,.53+i*.10),(.30+i*.025,.49+i*.12)]
            b.metal([((1-x if side else x)*w,y*h) for x,y in p],tint(col,1-i*.14),2)


def badge(name):
    rank=name.startswith('rank')
    w,h=(224,224) if rank else (352,164)
    b=Bake(w,h,name)
    col={'rank-s':GOLD,'rank-a':CYAN,'rank-b':(218,141,111)}.get(name,STEEL)
    if rank:
        for scale,shade in [(1,col),(.94,(48,61,79)),(.83,tint(col,.60)),(.79,(24,37,53))]:
            pts=[(.5,.04),(.88,.23),(.83,.67),(.67,.82),(.5,.96),(.18,.7),(.12,.23)]
            b.metal([((.5+(x-.5)*scale)*w,(.5+(y-.5)*scale)*h) for x,y in pts],shade,3)
        glyph(b,name[-1].upper(),56,54,111,108,col)
        for i in range({'s':3,'a':2,'b':1}[name[-1]]):
            x=w/2+(i-({'s':3,'a':2,'b':1}[name[-1]]-1)/2)*13
            b.metal([(x,171),(x+4,176),(x,181),(x-4,176)],col,1)
    else:
        wings(b,GOLD if name=='hud-ex-emblem' else STEEL)
        if name=='vs-emblem':
            glyph(b,'V',67,24,112,112,(255,211,139))
            glyph(b,'S',161,28,120,108,(199,216,229))
        if name=='hud-ex-emblem':
            b.metal([(176,8),(258,79),(176,157),(94,79)],GOLD,4)
            b.metal([(176,20),(245,79),(176,143),(107,79)],(25,37,50),3)
            glyph(b,'E',124,48,58,62,(255,225,140))
            glyph(b,'X',168,48,62,62,(250,251,255))
    b.save()


def target(name,col):
    b=Bake(128,128,name)
    def arc(radius,start,end,shade,width):
        box=(int((64-radius)*S),)*2+(int((64+radius)*S),)*2
        b.d.arc(box,start,end,fill=shade,width=round(width*S))
    if name.startswith('reticle') and name!='reticle-hit-burst':
        for a in range(0,360,90):
            arc(44,a+12,a+77,tint(col,.7),1.6)
            if name=='reticle-immune':
                arc(49,a+4,a+82,col,2.4)
            for degree in range(a+20,a+75,10):
                theta=np.deg2rad(degree)
                b.line([(64+r*np.cos(theta),64+r*np.sin(theta)) for r in (46,49)],col,1)
    if name.startswith('reticle'):
        dark=(16,22,30)
        hot=(252,231,227) if name=='reticle-engaged' else (231,249,249)
        for a in range(0,360,90):
            radius=28 if name=='reticle-hit-burst' else 44
            arc(radius,a+9,a+81,dark,5)
            arc(radius,a+11,a+79,col,3)
            arc(radius,a+17,a+40,hot,1.5)
            if name!='reticle-hit-burst':
                for deg in (a+24,a+38,a+52,a+66):
                    rad=np.deg2rad(deg)
                    pts=[(64+r*np.cos(rad),64+r*np.sin(rad)) for r in (46,51)]
                    b.line(pts,dark,3.6)
                    b.line(pts,hot,1.65)
    for i in range(4):
        def turn(points):
            out=[]
            for x,y in points:
                x,y=x-64,y-64
                for _ in range(i):
                    x,y=-y,x
                out.append((64+x,64+y))
            return out
        if name=='corner-brackets':
            b.line(turn([(8,36),(8,17),(17,8),(36,8)]),col,2)
        elif name=='reticle-hit-burst':
            b.line(turn([(35,7),(60,48)]),(22,25,29),5)
            b.line(turn([(64,22),(64,63)]),(22,25,29),7)
            b.metal(turn([(36,8),(60,47),(53,41)]),col,1)
            b.line(turn([(43,37),(49,44)]),col,2)
            b.metal(turn([(61,60),(64,23),(67,60),(72,63),(64,65)]),GOLD,1)
            arc(24,i*90+22,i*90+64,(255,245,210),2)
        else:
            if name=='reticle-engaged':
                b.metal(turn([(54,13),(74,13),(64,39)]),(21,26,34),1.2)
                b.metal(turn([(56,15),(72,15),(64,36)]),col,1.1)
                b.line(turn([(57,16),(64,32)]),(255,225,211),1.7)
            r=20 if name=='reticle-engaged' else 13
            b.line(turn([(r,49),(r,41),(41,r),(50,r)]),(19,28,39),5)
            b.line(turn([(r,49),(r,41),(41,r),(50,r)]),col,2)
            b.line(turn([(64,19),(64,28 if name=='reticle-immune' else 24)]),col,2)
    b.save()


def score_row(name, color):
    b=Bake(480,50,name)
    b.metal([(1,3),(471,3),(478,10),(478,35),(467,46),(11,46),(1,40)],STEEL,1.3)
    b.metal([(2,5),(470,5),(476,11),(476,33),(465,44),(12,44),(2,39)],
            (38,56,76),2)
    b.metal([(1,4),(80,4),(56,15),(34,40),(9,44),(1,39)],tint(color,.78),2)
    b.metal([(1,4),(71,4),(47,12),(17,16),(1,31)],color,1.4)
    b.line([(11,43),(34,38),(54,16)],tint(color,1.15),1)
    b.line([(78,4),(469,4)],(174,190,200),.8)
    b.metal([(477,14),(477,34),(466,45),(448,45),(458,39),(467,39)],color,1.3)
    b.save()


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    tiles()
    score_row("score-blue",(62,176,247))
    score_row("score-rose",ROSE)
    for n,col in [('cyan',CYAN),('gold',GOLD),('neutral',STEEL)]:
        plate('frame-panel-'+n,256,144,col,24)
    for n,col in [('idle',STEEL),('active',CYAN)]:
        plate('btn-plate-'+n,224,64,col,24)
    for n,w,h,col in [('hud-clock-frame',128,76,GOLD),('hud-hp-rail',256,32,CYAN),
                       ('hud-portrait-socket',96,96,STEEL),('hud-energy-deck',224,64,GOLD),
                       ('hud-weapon-slot',168,64,CYAN),('hud-weapon-cancel',168,64,GOLD),
                       ('callout-plate',256,80,ROSE),('telemetry-rail',224,34,STEEL),
                       ('keycap',40,40,STEEL)]:
        plate(n,w,h,col,16)
    for n in ('vs-emblem','rank-s','rank-a','rank-b','hud-ex-emblem','sortie-wings'):
        badge(n)
    for n,col in [('search',CYAN),('engaged',ROSE),('immune',GOLD),('hit-burst',GOLD)]:
        target('reticle-'+n,col)
    target('corner-brackets',CYAN)
    b=Bake(48,48,'radar-chevron')
    b.metal([(24,3),(43,42),(24,32),(5,42)],CYAN,2)
    b.save()
    b=Bake(384,96,'finish-slash-frame')
    for k,c in [(0,ROSE),(4,(69,83,98)),(7,(29,37,49))]:
        b.metal([(4+k,84-k),(67+k,8+k),(379-k,8+k),(316-k,84-k)],c,2)
    b.save()


if __name__=='__main__':
    main()
