"""Bind-space ink, silk, embroidery and coat paint for the close-up roster.

Brushes are placed on visible triangles, then projected onto each tier's own UVs.
All path coordinates are in the 768px orthographic portrait/garment charts.
"""
import argparse
import io
import os
import tempfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from numba import njit

from portrait_paint import surface, touched_jpeg
from portrait_signatures import paint_signature
from portrait_relief import REGIONS, refinish

Y, X = np.indices((768, 768), dtype=np.float32)


def ease(value, lo, hi):
    t = np.clip((value-lo)/(hi-lo), 0, 1)
    return t*t*(3-2*t)


def bezier(start, segments):
    pts = [start]
    for seg in segments:
        p = np.array(pts[-1])
        if len(seg) == 2:
            pts.append(seg)
            continue
        a, b, c = np.array(seg).reshape(3, 2)
        for t in np.linspace(0, 1, 31)[1:]:
            pts.append((1-t)**3*p + 3*t*(1-t)**2*a + 3*t*t*(1-t)*b + t**3*c)
    return np.array(pts)


class Canvas:
    def __init__(self, image):
        self.rgb = image.astype(np.float32)
        self.mask = np.zeros(image.shape[:2], np.float32)

    def wash(self, color, alpha):
        alpha = np.clip(alpha, 0, 1)
        self.rgb += (np.asarray(color)-self.rgb)*alpha[..., None]
        self.mask = np.maximum(self.mask, alpha)

    def path(self, points, color, stroke=0, alpha=1):
        # Rasterize in fixed-point pixel coordinates to preserve subpixel curves.
        p = np.int32(np.round(16*points))
        mask = np.zeros(self.mask.shape, np.uint8)
        if stroke:
            cv2.polylines(mask, [p], False, 255, stroke, cv2.LINE_AA, shift=4)
        else:
            cv2.fillPoly(mask, [p], 255, cv2.LINE_AA, shift=4)
        self.wash(color, mask.astype(np.float32)*(1/255)*alpha)


def collar(c, image):
    # Dark velvet frame, a raised lavender lip and a pale reflected face on the satin.
    # Replace the sketch inside the loop as well, otherwise its tiny floating ink islands survive.
    for side in (1, -1):
        def draw(start, seg, color, stroke=0):
            pts=bezier(start, seg)
            pts[:,0]=384+side*(pts[:,0]-384)
            c.path(pts,color,stroke)

        # Lift the previous ink from both underlying plies before drawing the new loop.
        # Uncovered fragments become visible just behind the raised ribbon at a quarter turn.
        draw((383,232),[(356,229,316,244,301,261),(289,280,307,298,325,303),
             (342,308,368,276,383,252),(383,232)],(232,219,237))
        reflected=1.-ease(np.abs(np.abs(X-384)-53),5,38)
        satin=np.array([62,52,77])+reflected[:,:,None]*np.array([63,57,68])
        draw((379,236),[(360,234,320,246,305,263),(294,277,309,293,325,299),
             (337,304,353,282,378,252),(382,245,385,241,379,236)],(27,21,42))
        draw((369,245),[(353,248,326,257,317,267),(310,276,317,285,326,288),
             (338,290,359,259,369,245)],(222,210,229))
        draw((359,253),[(347,256,329,261,322,268),(318,272,317,276,318,278),
             (321,269,342,261,359,253)],(109,91,129))
        draw((373,239),[(347,241,320,253,309,265),(304,272,306,278,310,282),
             (309,269,327,255,351,248),(363,244,369,242,373,239)],satin)
        draw((377,246),[(372,272,365,319,359,354),(350,350),(342,354),
             (348,324,357,279,370,249)],(35,27,49))
        draw((373,255),[(364,291,359,327,354,349),(351,350),
             (355,315,362,279,373,255)],(112,97,132))
        # Each scallop has a turned hem, one chain stitch and a recessed eyelet.
        edge=bezier((226,170),[(224,198,240,221,248,236),(258,257,276,277,301,283)])
        inner=bezier((246,166),[(246,197,260,227,274,246),(283,259,291,269,304,274)])
        for i in range(3,len(edge)-2,5):
            a,b=edge[i],inner[i]
            q=a*.40+b*.60
            stroke=bezier(tuple(a*.22+b*.78),[tuple(np.r_[q+[0,2],a+[4,-2],a+[3,0]])])
            stroke[:,0]=384+side*(stroke[:,0]-384)
            c.path(stroke,(166,147,184),1,.85)
            bead=q+np.array([side*.2,0])
            ellipse=np.column_stack((bead[0]+1.3*np.cos(np.linspace(0,2*np.pi,32)),bead[1]+2.2*np.sin(np.linspace(0,2*np.pi,32))))
            ellipse[:,0]=384+side*(ellipse[:,0]-384)
            c.path(ellipse,(160,144,181))
        edge[:,0]=384+side*(edge[:,0]-384)
        c.path(edge+[side*3,-2],(208,184,216),2)
        draw((264,166),[(269,195,285,239,302,261)],(87,70,101),3)
        draw((269,169),[(277,205,288,237,304,256)],(193,172,206),2)
    c.path(bezier((375,234),[(381,230,390,232,395,236),(391,248),(384,254),
           (378,249),(375,234)]),(42,32,54))
    c.path(bezier((378,235),[(381,233,387,234,392,236),(390,239),(379,238)]),(108,89,129))
    for xy,col in [([(370,168),(379,164),(384,169),(379,175)],(218,183,251)),
                   ([(384,169),(395,165),(397,172),(384,185)],(118,63,169)),
                   ([(379,175),(384,169),(384,185)],(178,103,209))]:
        c.path(np.array(xy),col)


def rin_opening(c,yaw):
    # The projected bang is also printed on the face beneath it. Re-ink the
    # exposed triangles at both bearings, including the cast line and brow.
    skin=(252,204,184)
    shadow=(202,151,141)
    lock=(122,97,90)
    brow=(106,79,71)
    if yaw==48:
        c.path(bezier((281,273),[(310,298,356,330,404,339),(437,345,477,342,511,347),
               (489,352,464,350,441,355),(412,359,397,365,382,377),
               (357,376,335,364,312,341),(298,322,286,296,281,273)]),skin)
        c.path(bezier((339,364),[(350,354,379,341,402,336),(410,338),
               (387,344,356,361,339,364)]),brow)
        c.path(bezier((282,274),[(298,294,314,313,335,328),(319,321,296,302,286,287)]),shadow)
        c.path(bezier((342,299),[(359,312,385,329,411,337),(395,334,365,322,352,309)]),lock)
        c.path(bezier((398,326),[(420,334,443,337,461,338),(449,341,416,337,398,331)]),lock)
    elif yaw==-48:
        c.path(bezier((324,323),[(353,295,393,256,422,229),(419,253,412,307,410,350),
               (410,353),(382,345,357,334,324,327)]),skin)
        c.path(bezier((325,325),[(353,331,384,341,411,353),(410,359),
               (381,345,350,335,324,330)]),brow)
        c.path(bezier((422,232),[(418,261,414,288,413,314),(409,298,414,258,417,241)]),shadow)
        c.path(bezier((291,306),[(285,321,277,335,272,341),(280,335,293,324,299,314)]),lock)
    else:
        c.path(bezier((512,301),[(530,317,550,330,582,338),(600,341,614,341,624,345),
               (618,349),(585,349,569,351,548,355),(533,343,522,320,512,301)]),skin)
        c.path(bezier((515,305),[(524,319,536,336,551,346),(540,341,526,329,519,316)]),lock)
        c.path(bezier((552,332),[(562,336,578,341,595,341),(584,344,562,340,552,336)]),shadow)


def lock_planes(c, image, name):
    # Highlights narrow towards the roots and widen at the turn of each forelock.
    # The pale bob also needs an occluded underside to read against Yura's skin.
    rgb=image.astype(np.float32)
    pale=ease(rgb[:,:,2]-rgb[:,:,1],2,11)*ease(rgb.min(2),132,185)
    brown=(1-ease(rgb[:,:,0],165,200))*(1-ease(rgb[:,:,2]-rgb[:,:,0],0,15))
    mask=pale if name=="yura" else brown
    shade=(187,166,206) if name=="yura" else (98,76,77)
    glint=(255,242,255) if name=="yura" else (154,124,114)
    spans=[
        ((361,37),[(318,83,284,161,277,227),(268,196,285,114,318,75),(332,57,348,42,361,37)]),
        ((407,46),[(431,90,450,150,456,192),(446,169,425,108,412,83),(406,68,404,55,407,46)]),
        ((473,60),[(520,98,557,149,570,188),(551,161,513,121,484,102),(476,89,472,71,473,60)]),
        ((248,77),[(204,127,179,174,163,230),(165,186,187,139,210,112),(225,94,240,82,248,77)])]
    for start,seg in spans:
        c.path(bezier(start,seg),glint,alpha=mask*.68)
    if name=="yura":
        for start,seg in [
            ((267,272),[(278,333,313,386,361,398),(325,396,286,371,266,338),(260,321,259,300,267,272)]),
            ((434,329),[(448,345,457,359,456,370),(449,389,436,398,413,400),(429,381,437,356,434,329)]),
            ((526,260),[(531,286,550,321,577,341),(552,336,530,321,523,309),(521,291,522,275,526,260)])]:
            c.path(bezier(start,seg),shade,alpha=mask*.68)


def fringe(c, image, name, yaw):
    src=image.astype(np.float32)
    # A colour edge inside the same lock is paint. Reconstruct continuous pigment
    # only within the hair silhouette, preserving the lashes and skin openings.
    green=(src[:,:,1]-src[:,:,0])>12
    skin=ease(src[:,:,0],170,208)*ease(src[:,:,0]-src[:,:,2],22,40)
    region=(1-ease(Y,380,462))*ease(Y,16,65)*(~green)
    if yaw:
        region*=ease(X,100,165)*(1-ease(X,630,711))
    hair=(1-skin)*(1-ease(src[:,:,2]-src[:,:,0],0,15))
    mask=np.uint8((hair>.75)&(region>.1))
    # Close isolated pale fractures, but preserve actual openings between locks.
    sealed=cv2.morphologyEx(mask,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9)))
    speck=(sealed>mask)&(region>.3)&(Y<346)
    repair=cv2.inpaint(image,speck.astype(np.uint8),5,cv2.INPAINT_TELEA)
    smooth=cv2.bilateralFilter(repair,13,26,6)
    c.wash(smooth,region*hair*.82)
    c.wash(repair,speck*.95)
    if name=='rin':
        rin_opening(c,yaw)
        if not yaw: lock_planes(c,image,name)
        return
    # Each painted reflection turns along a separate chestnut lock.
    for start,seg in [
        ((365,61),[(310,96,294,166,298,227),(286,202,286,155,301,122),(317,89,339,70,365,61)]),
        ((417,47),[(461,90,474,151,469,211),(461,176,461,138,446,100),(437,78,425,62,417,47)]),
        ((511,82),[(554,108,583,156,596,201),(581,181,548,129,520,111),(514,100,510,89,511,82)]),
        ((202,112),[(172,148,151,185,143,241),(141,205,147,163,167,141),(180,124,194,113,202,112)])]:
        c.path(bezier(start,seg),(150,111,90),alpha=region*hair*.75)


def parka(c,image):
    rgb=image.astype(np.float32)
    teal=ease(rgb[:,:,1]-rgb[:,:,0],20,69)*ease(rgb[:,:,2]-rgb[:,:,0],18,55)
    # Tailored outer fold and lighter inner facing, matched to the angled lapels.
    for start,seg,col in [
        ((197,250),[(230,250,272,279,292,325),(305,352,308,388,307,422),(292,377,262,309,226,281),(214,269,202,256,197,250)],(26,141,172)),
        ((575,248),[(538,264,498,301,481,359),(470,394,465,435,459,480),(477,433,485,372,503,339),(523,299,559,272,582,268)],(27,142,174)),
        ((571,279),[(545,298,512,325,498,364),(506,335,529,297,559,280)],(120,225,228)),
        ((210,265),[(246,280,271,311,283,345),(265,317,235,287,213,279)],(110,216,223))]:
        c.path(bezier(start,seg),col,alpha=teal)
    # Hand-set panel break with a second, shorter specular edge on the leather binding.
    for start,seg in [((183,279),[(230,302,255,356,278,410)]),((584,279),[(540,299,498,355,485,406)])]:
        c.path(bezier(start,seg),(45,81,104),3,teal)
        c.path(bezier(start,seg)+[0,3],(151,224,226),1,teal)
    violet=ease(rgb[:,:,2]-rgb[:,:,1],12,32)
    for start,seg,col in [((389,318),[(391,346,371,363,346,372),(359,368,371,365,374,367),(390,354,396,336,389,318)],(81,66,143)),
                     ((396,359),[(414,373,427,393,438,413),(419,401,408,396,396,397)],(154,144,222)),
                     ((382,416),[(393,432,393,465,372,493),(385,486,397,477,404,464)],(118,105,193))]:
        c.path(bezier(start,seg),col,alpha=violet)


@njit
def brow_substrate(triangles, xy, depths, uv, atlas):
    """Paint the brow on the skin under the bang, including occluded UV islands.

    Two depth strata in the bind mesh are ~0.30 eye half-widths apart here.
    Painting just the foremost at each camera bearing left duplicated ink when
    the moving eyelid exposed the deeper triangles.
    """
    for i,j,k in triangles:
        if max(xy[i,0],xy[j,0],xy[k,0])<424 or min(xy[i,0],xy[j,0],xy[k,0])>635: continue
        if max(xy[i,1],xy[j,1],xy[k,1])<252 or min(xy[i,1],xy[j,1],xy[k,1])>371: continue
        a,b,c=uv[i],uv[j],uv[k]
        dx,dy=b-a
        ex,ey=c-a
        det=dx*ey-dy*ex
        if abs(det)<1.e-9: continue
        for v in range(max(0,int(np.floor(min(a[1],b[1],c[1])))),min(atlas.shape[0]-1,int(np.ceil(max(a[1],b[1],c[1]))))+1):
            for u in range(max(0,int(np.floor(min(a[0],b[0],c[0])))),min(atlas.shape[1]-1,int(np.ceil(max(a[0],b[0],c[0]))))+1):
                du,dv=u-a[0],v-a[1]
                r,t=(du*ey-dv*ex)/det,(dx*dv-dy*du)/det
                q=1-r-t
                if min(q,r,t)<-.001:continue
                x=q*xy[i,0]+r*xy[j,0]+t*xy[k,0]; y=q*xy[i,1]+r*xy[j,1]+t*xy[k,1]
                z=q*depths[i]+r*depths[j]+t*depths[k]
                brow=337.5+.00173*(x-576.)**2
                eyelid=348.+.00125*(x-586.)**2
                coverage=min(1.,(x-424.)/9.,(635.-x)/10.,(y-253.)/12.,(eyelid-y)/2.)
                if coverage<=0.:continue
                base=.86-.00355*(x-450.)-.0075*(y-318.)
                # Behind the face are internal triangles and the opposite side of the head.
                if z<base-.21:continue
                lock=min(1.,max(0.,(z-base-.14)/.045))
                thickness=1.5+2.7*max(0.,1.-abs((x-531.)/69.))
                stroke=min(1.,max(0.,thickness+.5-abs(y-brow)))*min(1.,max(0.,(x-462.)/9.))
                for ch in range(3):
                    skin=(253.,206.,186.)[ch]; ink=(110.,83.,77.)[ch]
                    pigment=skin+(ink-skin)*stroke
                    original=float(atlas[v,u,ch])
                    # Keep the lock's broad tonal modelling but remove skin-coloured specks.
                    hair=min((140.,115.,109.)[ch],max((110.,89.,85.)[ch],original))
                    atlas[v,u,ch]=round(original+(pigment+lock*(hair-pigment)-original)*coverage)


def amiya_weave(doc,binary,image):
    """Label Rhodes Island wool, coated lapels, silk cravat and metal findings."""
    blob=bytearray(binary)
    primitives=[p for m in doc['meshes'] for p in m['primitives']]
    for prim in primitives:
        attrs=prim['attributes']
        pos=surface.attribute(doc,binary,attrs['POSITION'])
        uv=surface.attribute(doc,binary,attrs['TEXCOORD_0'])
        px=np.minimum((uv[:,0]*image.shape[1]).astype(int).clip(0),image.shape[1]-1)
        py=np.minimum((uv[:,1]*image.shape[0]).astype(int).clip(0),image.shape[0]-1)
        r,g,b=image[py,px].astype(np.float32).T
        x=384+1050*pos[:,0]; y=(1.67-pos[:,1])*1050
        garment=ease(y,213,248)
        cyan=ease(g-r,12,52)*ease(b-r,15,48)
        navy=(1-ease(np.maximum.reduce([r,g,b]),83,147))*ease(b-r,1,16)
        cravat=ease(b-g,12,36)*ease(b-r,8,29)*ease(y,297,320)*(1-ease(y,494,509))*(1-ease(abs(x-382),53,76))
        clasp=(1-ease(((x-392)/27)**2+((y-286)/19)**2,.65,1.22))
        buckle=(1-ease(((x-351)/49)**2+((y-586)/33)**2,.65,1.2))
        hardware=(clasp+buckle)*ease(np.maximum.reduce([r,g,b]),57,122)*ease(pos[:,2],.024,.059)
        labels=np.column_stack((.92*hardware,.76*navy+.30*cyan,.86*cravat+.27*cyan,.10*navy))
        labels=np.uint8(np.round(255*np.clip(labels*garment[:,None],0,1)))
        if '_WEAVE' in attrs:
            target=surface.attribute(doc,blob,attrs['_WEAVE'])
            np.maximum(target,labels,out=target)
        else:
            blob.extend(b'\0'*(-len(blob)%4))
            view=len(doc['bufferViews'])
            doc['bufferViews'].append({'buffer':0,'byteOffset':len(blob),'byteLength':labels.nbytes,'target':34962})
            attrs['_WEAVE']=len(doc['accessors'])
            doc['accessors'].append({'bufferView':view,'componentType':5121,'count':len(labels),'type':'VEC4','normalized':True})
            blob.extend(labels.tobytes())
    return bytes(blob)


def polish(path, native_root=None):
    original_stat=path.stat()
    doc,binary=surface.read_model(path)
    extras=doc['asset'].setdefault('extras',{})
    name=path.stem
    painted=extras.get('portraitAtelierV1')
    add_weave=name=='ak_amiya' and not extras.get('portraitCoatMaterialsV1')
    upgrade=bool(native_root and painted and name in REGIONS and not extras.get("portraitReliefV2"))
    if painted and not (add_weave or upgrade): return
    views=doc['bufferViews']; desc=views[doc['images'][0]['bufferView']]
    at=desc.get('byteOffset',0); encoded=binary[at:at+desc['byteLength']]
    jpg=Image.open(io.BytesIO(encoded)); original=np.asarray(jpg.convert('RGB')); size=np.array(jpg.size)
    if add_weave:
        binary=amiya_weave(doc,binary,original)
        extras['portraitCoatMaterialsV1']=True
    if not painted:
        encoded=paint_model(doc,binary,name,original,size,encoded,jpg)
    if upgrade:
        relative=Path(*path.parts[path.parts.index('packages'):])
        source,blob=surface.read_model(native_root/relative)
        if source['asset'].get('extras',{}).get('portraitAtelierV1'):
            raise ValueError(f"Expected a pre-atelier reference for {relative}")
        view=source['bufferViews'][source['images'][0]['bufferView']]
        start=view.get('byteOffset',0)
        native=np.array(Image.open(io.BytesIO(blob[start:start+view['byteLength']])).convert('RGB'))
        if native.shape!=original.shape: raise ValueError(f"Atlas dimensions differ for {relative}")
        atlas=original.copy()
        refinish(surface,doc,binary,name,size,native,atlas,occupied_texels(doc,binary,size))
        encoded=touched_jpeg(encoded,original,atlas,jpg)
    extras['portraitAtelierV1']=True
    if name in REGIONS and (not painted or upgrade): extras['portraitReliefV2']=True
    output=surface.replace_image(doc,binary,desc,encoded,[],None)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as staged:
        staged.write(output)
    os.chmod(staged.name,path.stat().st_mode & 0o777)
    current=path.stat()
    if (current.st_ino,current.st_size,current.st_mtime_ns)!=(original_stat.st_ino,original_stat.st_size,original_stat.st_mtime_ns):
        Path(staged.name).unlink()
        raise RuntimeError(f"Model changed during portrait bake: {path}")
    os.replace(staged.name,path)


def occupied_texels(doc,binary,size):
    occupied=np.zeros((size[1],size[0]),np.uint8)
    for mesh in doc['meshes']:
        for prim in mesh['primitives']:
            tri=surface.attribute(doc,binary,prim['indices']).reshape(-1,3)
            uv=surface.attribute(doc,binary,prim['attributes']['TEXCOORD_0'])*size-.5
            surface.mark_uv(tri,uv,occupied)
    return occupied


def paint_model(doc,binary,name,original,size,encoded,jpg):
    occupied=occupied_texels(doc,binary,size)
    atlas=original.copy()
    charts={'rin':[(False,0),(False,-48),(False,48)],'yura':[(True,0),(False,0)],'ak_amiya':[(False,0),(True,0)]}
    for coat,yaw in charts.get(name,[(False,0),(True,0)]):
        depth,coord,parts=surface.chart(doc,binary,name,size,coat=coat,yaw=yaw)
        src=atlas.copy(); image=surface.sample(src,coord)
        image[depth< -900]=[120,160,130]
        canvas=Canvas(image)
        if name not in charts: paint_signature(canvas,image,name,coat,bezier,ease,X,Y)
        elif coat: (collar if name=='yura' else parka)(canvas,image)
        elif name=="yura": lock_planes(canvas,image,name)
        else: fringe(canvas,image,name,yaw)
        guide=np.uint8(np.clip(canvas.rgb,0,255)); replace=np.uint8(255*np.clip(canvas.mask,0,1))
        priority=np.full(occupied.shape,4,np.float32)
        for tri,xy,z,uv in parts:
            surface.transfer(tri,xy,z,uv,depth,guide,image,atlas,priority,occupied,src,replace,True,
                             .48 if name=="yura" and coat else .19)
    if name=="rin":
        _,_,parts=surface.chart(doc,binary,name,size)
        for tri,xy,z,uv in parts:
            brow_substrate(tri,xy,z,uv,atlas)
    if name in REGIONS:
        refinish(surface,doc,binary,name,size,original,atlas,occupied)
    return touched_jpeg(encoded,original,atlas,jpg)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('models',type=Path,nargs='+')
    parser.add_argument('--native-root',type=Path,help='Root containing packages/ before the first atelier pass, for migrating V1 GLBs')
    args=parser.parse_args()
    for path in args.models:
        polish(path,args.native_root)
        print(path,flush=True)
