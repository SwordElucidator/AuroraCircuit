"""Bake an individual close-up painting from a high GLB, or attach it to either tier."""
import argparse
import io
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from portrait_hair_locks import PROOFS
from portrait_plate import project, read_glb, smooth, embed

# Cubics follow the half-size frontal proof. The first third describes the
# part, the middle section the bangs, and the last paths the side locks.
LOCKS = {
    'rin': [
        ((383,91),(363,83),(335,84),(307,90)), ((384,97),(410,82),(442,86),(472,94)),
        ((383,111),(356,95),(297,98),(247,122)), ((384,125),(431,98),(485,108),(523,126)),
        ((382,140),(339,120),(288,130),(237,157)), ((386,145),(425,124),(488,130),(540,166)),
        ((383,163),(352,148),(298,160),(251,194)), ((388,169),(436,154),(503,172),(550,223)),
        ((376,182),(343,201),(314,241),(317,301)), ((367,189),(319,215),(286,274),(284,309)),
        ((350,197),(298,225),(261,287),(245,369)), ((376,191),(338,251),(348,315),(403,385)),
        ((384,191),(382,232),(413,285),(475,322)), ((397,193),(433,211),(457,269),(510,321)),
        ((419,198),(478,214),(526,276),(551,323)), ((492,202),(554,240),(590,296),(566,355)),
        ((271,193),(206,234),(181,304),(184,353)), ((212,218),(161,270),(152,326),(161,379)),
        ((176,255),(134,301),(134,356),(121,411)), ((168,364),(171,413),(187,446),(226,466)),
        ((185,426),(179,459),(198,500),(220,527)), ((564,218),(611,262),(628,324),(638,391)),
        ((587,323),(608,371),(584,426),(536,455)), ((594,417),(599,465),(569,503),(554,522)),
    ],
    'yura': [
        ((371,108),(354,92),(360,73),(382,55)), ((384,114),(411,98),(430,78),(447,64)),
        ((376,126),(352,109),(320,109),(303,113)), ((385,137),(401,123),(432,122),(452,110)),
        ((375,142),(353,143),(329,127),(324,121)), ((387,150),(417,153),(438,141),(447,131)),
        ((365,162),(324,165),(280,211),(252,265)), ((355,167),(313,191),(266,256),(244,292)),
        ((364,176),(334,238),(299,312),(296,371)), ((374,179),(351,259),(334,338),(368,391)),
        ((388,183),(404,249),(437,325),(415,386)), ((401,179),(438,231),(469,319),(460,363)),
        ((416,168),(463,177),(512,232),(540,286)), ((418,162),(469,164),(526,210),(554,255)),
        ((289,193),(239,222),(197,277),(179,305)), ((234,230),(186,276),(151,342),(155,388)),
        ((179,323),(160,382),(182,445),(222,477)), ((160,380),(153,431),(191,492),(250,517)),
        ((192,406),(207,459),(242,497),(282,520)), ((542,235),(588,268),(609,329),(612,380)),
        ((609,352),(618,421),(577,478),(532,505)), ((567,383),(583,430),(547,483),(509,512)),
    ],
}


def relief(shape, locks):
    channels = [np.zeros(shape, np.float32) for _ in range(3)]
    t = np.linspace(0, 1, 100)[:, None]
    for a, b, c, d in locks:
        a, b, c, d = np.asarray([a, b, c, d])
        path = (1-t)**3*a + 3*(1-t)**2*t*b + 3*(1-t)*t**2*c + t**3*d
        tangent = np.gradient(path, axis=0)
        normal = np.column_stack((-tangent[:, 1], tangent[:, 0])) / np.linalg.norm(tangent, axis=1)[:, None]
        if normal[50, 0] + normal[50, 1] < 0:
            normal *= -1
        taper = np.sin(t*np.pi)**.79
        for plane, offset, width in zip(channels, [0, -1.5, -3.7], [.69, .9, 2.35]):
            centre = path + normal*offset
            span = normal*width*taper
            edge = np.vstack([centre+span, (centre-span)[::-1]])
            cv2.fillPoly(plane, [np.rint((edge*2-.5)*16).astype('i4')], 1, shift=4)
    return sum(cv2.GaussianBlur(v, (0,0), sigma)*strength
               for v, sigma, strength in zip(channels, [.79,1.13,3.7], [-27,14,6]))


def keep_anatomy(name, x, y):
    if name == 'rin':
        return y < 541
    allowed = np.ones(x.shape, 'u1')
    ear = [(26,63),(194,62),(248,81),(284,99),(267,135),(231,165),(189,209),(150,235),(78,235),(40,182)]
    clip = [(156,302),(177,296),(198,301),(232,290),(247,294),(235,323),(230,362),(217,368),(196,341),(159,335)]
    ribbon = [(0,223),(104,226),(127,238),(151,244),(146,283),(137,322),(119,323),(102,449),(1,447)]
    mask = [(539,284),(553,290),(566,291),(581,278),(589,298),(613,289),(610,312),(614,332),(602,354),(549,360),(538,338)]
    for poly in [ear, [(768-a,b) for a,b in ear], clip, ribbon, [(768-a,b) for a,b in ribbon], mask]:
        cv2.fillPoly(allowed, [np.int32(poly)*2], 0)
    return (allowed != 0) & (y < 537)


def iris(out, name, x, y, depth, cx, side):
    rin = name == 'rin'
    cy, rx, ry = (406, 29, 21) if rin else (408, 32, 30)
    u, v = (x-cx)/rx, (y-cy)/ry
    radius = np.hypot(u,v)
    # The near lid slopes down into the nose on Rin. Yura's lavender eyes open wider.
    upper = (399 if rin else 391) + side*(x-cx)*(.23 if rin else .09)
    w = (1-smooth(.88,1.01,radius))*smooth(upper,upper+2.5,y)*(1-smooth(.15,.33,depth))
    fall = smooth(-.69,.9,v)
    top, bottom = ((9,10,83),(37,179,249)) if rin else ((53,12,85),(201,112,245))
    color = np.asarray(top) + (np.asarray(bottom)-top)*fall[...,None]
    grain = (.5+.5*np.cos(20*np.arctan2(v,u)+np.sin(4*np.arctan2(v,u))))**5
    color += (grain*fall*smooth(.40,.70,radius)*(1-smooth(.82,1,radius)))[...,None]*[17,22,26]
    color *= (1-.30*smooth(.77,.99,radius))[...,None]
    pupil = 1-smooth(.80,1,np.hypot(u/.28,(v+.11)/.48))
    color += (np.array([10,13,54] if rin else [32,14,43])-color)*pupil[...,None]
    arc=np.exp(-((radius-.73-.035*np.cos(5*np.arctan2(v,u)))/.10)**2)*smooth(.08,.58,v)
    color += arc[...,None]*([32,44,40] if rin else [50,39,36])
    if not rin:
        pearl=smooth(.38,.89,v)*(1-smooth(.77,1,radius))
        color += (np.array([249,214,250])-color)*(.74*pearl)[...,None]
    # The live cornea already draws two gaze-dependent catchlights.
    # A small reflected colour low in the iris leaves the primary light free.
    glint = 1-smooth(.68,1.08,np.hypot((u-.41)/.081,(v-.57)/.070))
    tint = [181,221,249] if rin else [241,191,253]
    color += (tint-color)*glint[...,None]
    out += (color-out)*(.95*w)[...,None]


def depth_image(out, depth, valid):
    rgb=np.clip(out,0,255).astype('u1')
    alpha=np.where(valid,1+254*np.clip((depth+1.5)/4,0,1),0)
    # Texture sampling filters RGB and the encoded front depth independently.
    # Extrude the nearest valid colour underneath the empty alpha border.
    distance,labels=cv2.distanceTransformWithLabels((~valid).astype('u1'),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
    palette=np.zeros((int(labels.max())+1,3),'u1')
    palette[labels[valid]]=rgb[valid]
    rgb[~valid]=palette[labels[~valid]]
    rgb[distance>9]=0
    return Image.fromarray(np.dstack((rgb,np.rint(alpha).astype('u1'))))


def proof_paint(name, rgb, depth):
    """Follow the original highlights and lid silhouettes on the individual proof."""
    locks, eyes = PROOFS[name]
    y, x = (np.indices(depth.shape,dtype='f4')+.5)/4
    paths=[]
    region=np.zeros(depth.shape,'u1')
    for x0,y0,x1,y1,x2,y2 in locks:
        a,b,c=2*np.asarray([[x0,y0],[x1,y1],[x2,y2]],dtype='f4')
        paths.append((a,a+2*(b-a)/3,c+2*(b-c)/3,c))
        t=np.linspace(0,1,65)[:,None]
        line=(1-t)**2*a+2*(1-t)*t*b+t*t*c
        cv2.polylines(region,[np.rint(2*line).astype('i4')],False,255,48)
    hair=cv2.GaussianBlur(region,(0,0),9).astype('f4')/255
    for cx,cy,rx,ry in eyes:
        hair*=smooth(.96,1.35,np.hypot((x-cx)/(1.8*rx),(y-cy)/(1.6*ry)))
    base=rgb.astype('f4')
    median=cv2.medianBlur(rgb,3)
    clean=cv2.bilateralFilter(median,9,17,4).astype('f4')
    value=base.mean(axis=2)
    film=relief(depth.shape,paths)
    # A white lock has little highlight headroom, while black locks carry
    # most of their shape in the light-facing shoulder of the stroke.
    film*=np.where(film>0,.52+.76*(1-value/255),.53+.48*value/255)
    out=base+(clean-base)*(.53*hair)[...,None]+(film*hair)[...,None]*[.94,.91,1.]
    face=np.zeros_like(hair)
    for cx,cy,rx,ry in eyes:
        eye=1-smooth(.75,1.25,np.hypot((x-cx)/(rx*1.75),(y-cy)/(ry*1.55)))
        eye*=1-smooth(.16,.43,depth)
        face=np.maximum(face,eye)
    # Recover the existing iris reflections, lid ink and mouth line using
    # their local pigment. Never impose an open iris on a narrow/covered eye.
    ink=cv2.GaussianBlur(clean,(0,0),2.4)
    mouth=(1-smooth(.64,1.05,np.hypot((x-192)/31,(y-253)/10)))*(1-smooth(.60,1.1,depth))
    face=np.maximum(face,mouth)
    detail=np.clip(clean-ink,-19,19)
    out+=(clean-base+.88*detail)*face[...,None]
    valid=(depth>-1.5)&(depth<2.5)&((hair>.014)|(face>.014))
    return depth_image(out,depth,valid)


def paint(name, rgb, depth):
    if name in PROOFS:
        return proof_paint(name,rgb,depth)
    y, x = (np.indices(depth.shape, dtype='f4')+.5)/2
    valid = (depth > -1.5) & (depth < 2.5) & keep_anatomy(name,x,y)
    base = rgb.astype('f4')
    clean = cv2.bilateralFilter(cv2.medianBlur(rgb,3),11,22,6).astype('f4')
    r,g,b = base.transpose(2,0,1)
    if name == 'rin':
        hair = (1-smooth(158,189,r))*(1-smooth(39,54,r-g))
    else:
        hair = smooth(0,10,b-g)*(1-smooth(0,15,r-b))*smooth(129,180,r)
    # Keep the drawn eyelids and skin outline even when a dark iris shares a hair hue.
    hair *= 1 - smooth(357,384,y)*(1-smooth(436,460,y))*smooth(192,230,x)*(1-smooth(542,569,x))*(1-smooth(.13,.44,depth))
    hair *= valid
    out = base + (clean-base)*(.27+.59*hair)[...,None]
    if name == 'rin':
        # Recover the root pigment on either side of the noisy vertical atlas seam.
        spine = 384 - 1.3*np.sin((y-94)/20)
        root = (1-smooth(2,12,np.abs(x-spine)))*smooth(81,92,y)*(1-smooth(167,186,y))*hair
        weight = smooth(4,11,np.abs(x-spine))*hair
        den = cv2.GaussianBlur(weight,(0,0),11)
        middle = cv2.GaussianBlur(clean*weight[...,None],(0,0),11)/np.maximum(.0001,den)[...,None]
        crease = np.exp(-((x-spine)/1.06)**2)*(.65+.35*np.sin(y/12))
        out += (middle-crease[...,None]*[17,15,14]-out)*root[...,None]
    out += (relief(depth.shape,LOCKS[name])*hair)[...,None]*([1,.86,.8] if name=='rin' else [.85,.99,.78])
    for cx,side in [(289,1),(480,-1)]:
        iris(out,name,x,y,depth,cx,side)
    return depth_image(out,depth,valid)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('fighter',choices=[*LOCKS,*PROOFS])
    parser.add_argument('model',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--embed',type=Path)
    args=parser.parse_args()
    if args.embed:
        embed(args.model,args.embed,args.output,args.fighter)
    else:
        doc,data=read_glb(args.model)
        view=doc['bufferViews'][doc['images'][0]['bufferView']]
        start=view.get('byteOffset',0)
        base=np.asarray(Image.open(io.BytesIO(data[start:start+view['byteLength']])).convert('RGB'))
        paint(args.fighter,*project(doc,data,base,args.fighter)).save(args.output)
