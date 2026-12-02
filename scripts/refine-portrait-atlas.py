"""Retouch the original face pigment in bind space and write back to its UV islands.

Authoring tool (numpy, Pillow, OpenCV, numba). Input is a directory of original
fighter GLBs, never a previous bake. No additional runtime texture or pass.
"""
import argparse
import base64
import zlib
import io
import json
import struct
import subprocess
from pathlib import Path

import cv2
import numpy as np
from numba import njit
from PIL import Image
from yura_lining import sew_lining
from iris_pigment import polish_irises

from refine_skin import attribute

ROOT = Path(__file__).resolve().parents[1]
LANDMARKS = json.loads(subprocess.check_output(
    ["node", "--input-type=module", "-e", "import {faceLandmarks} from './web/face-landmarks.js';console.log(JSON.stringify(faceLandmarks))"],
    cwd=ROOT))
SIZE = 768


@njit
def raster(triangles, xy, depth, sample, zbuffer, output):
    """Interpolate at pixel centres (integer coordinates denote centres)."""
    h, w = zbuffer.shape
    for i, j, k in triangles:
        a, b, c = xy[i], xy[j], xy[k]
        bx, by = b-a
        cx, cy = c-a
        det = bx*cy-cx*by
        if abs(det) < 1e-8:
            continue
        for y in range(max(0, int(np.ceil(min(a[1],b[1],c[1])))),
                       min(h-1, int(np.floor(max(a[1],b[1],c[1]))))+1):
            for x in range(max(0, int(np.ceil(min(a[0],b[0],c[0])))),
                           min(w-1, int(np.floor(max(a[0],b[0],c[0]))))+1):
                dx, dy = x-a[0], y-a[1]
                u, v = (dx*cy-dy*cx)/det, (bx*dy-by*dx)/det
                if u < 0 or v < 0 or u+v > 1:
                    continue
                t = 1-u-v
                z = t*depth[i]+u*depth[j]+v*depth[k]
                if z > zbuffer[y,x]:
                    zbuffer[y,x] = z
                    for n in range(sample.shape[1]):
                        output[y,x,n]=t*sample[i,n]+u*sample[j,n]+v*sample[k,n]


def read_model(path):
    blob=path.read_bytes()
    size,=struct.unpack_from('<I',blob,12)
    doc=json.loads(blob[20:20+size])
    return doc,blob[28+size:]


def chart(doc, binary, name, atlas_size, coat=False, yaw=0):
    left,right,mouth=np.array(LANDMARKS[name][:3])
    center=(left+right)/2
    width=np.linalg.norm(right-center)
    across=(right-left)/(2*width)
    up=center-mouth
    up-=across*np.dot(up,across)
    height=np.linalg.norm(up)
    up/=height
    axes=np.stack([across/width, up/height, np.cross(across,up)/width]).T
    depth=np.full((SIZE,SIZE),-1000,np.float32)
    coords=np.full((SIZE,SIZE,2),-1,np.float32)
    charts=[]
    for mesh in doc['meshes']:
        for prim in mesh['primitives']:
            attrs=prim['attributes']
            pos=(attribute(doc,binary,attrs['POSITION'])-center)@axes
            if yaw:
                angle=np.deg2rad(yaw)
                x,z=pos[:,0].copy(),pos[:,2].copy()
                pos[:,0]=x*np.cos(angle)-z*np.sin(angle)
                pos[:,2]=x*np.sin(angle)+z*np.cos(angle)
            xy=np.column_stack((384+146*pos[:,0],380-148*pos[:,1]))
            if coat:
                world=attribute(doc,binary,attrs['POSITION'])
                xy=np.column_stack((384+1050*world[:,0],(1.67-world[:,1])*1050))
                pos=np.column_stack(((xy[:,0]-384)/146,(380-xy[:,1])/148,world[:,2]*18))
            uv=attribute(doc,binary,attrs['TEXCOORD_0'])*atlas_size-.5
            triangles=attribute(doc,binary,prim['indices']).reshape(-1,3)
            # Skip triangles wholly outside the useful frontal hemisphere.
            keep=(np.abs(pos[:,0])<3.1)&(np.abs(pos[:,1])<3.2)&(pos[:,2]>-2.5)
            tri=triangles[np.any(keep[triangles],axis=1)]
            raster(tri,xy,pos[:,2],uv,depth,coords)
            charts.append((tri,xy,pos[:,2],uv))
    return depth,coords,charts


def sample(image, xy):
    return cv2.remap(image,xy.astype('f4'),None,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)


# Small pigment defects confirmed on the unlit bind-pose projection. Coordinates
# are local to the eye/mouth frame, independent of the game camera and motion.
REPAIRS = {
    'dual_k': [(219,441,25,13),(369,482,11,8),(492,294,12,29)],
    'yura': [(366,464,23,16),(165,164,10,15),(335,186,7,18)],
    'caster_a': [(395,460,18,26),(186,461,10,13),(592,477,6,8)],
    'melody': [(431,196,10,20),(477,218,9,10),(593,221,15,14)],
    'knight_x': [(391,466,18,29),(307,435,8,14)],
    'eleanor': [(386,467,8,7)],
}


# Silhouettes of exposed skin in the same bind-space chart. They include ink
# (brows, mouth and irises) so those pixels keep the same lighting as the cheek.
# Skin/cloth boundaries never depend on the colour of a single atlas texel.
SKIN = {
    "ak_amiya":[(140,370),(164,337),(213,276),(241,246),(273,333),(312,387),(358,425),(332,378),(434,452),(414,416),(420,344),(432,397),(474,227),(549,329),(609,376),(629,355),(613,413),(554,491),(470,550),(385,581),(275,552),(199,489),(151,422)],
 "meridian":[(144,343),(235,309),(292,306),(355,338),(402,341),(493,290),(591,321),(639,378),(589,463),(519,527),(390,600),(303,563),(222,493),(170,435)],
 'sylvie':[(155,368),(216,353),(277,325),(336,281),(384,243),(418,280),(465,298),(528,332),(584,346),(617,363),(604,401),(588,446),(632,441),(590,480),(515,520),(440,564),(389,580),(332,555),(276,526),(221,492),(181,463),(160,411)],
 'noel':[(154,349),(214,318),(273,230),(280,307),(334,388),(400,410),(426,408),(434,348),(447,391),(496,231),(525,299),(611,365),(585,439),(553,490),(479,535),(379,578),(284,541),(215,492),(174,435)],
 'dual_k':[(186,316),(214,317),(269,367),(350,410),(374,420),(387,371),(389,292),(426,225),(552,224),(632,246),(664,294),(653,355),(717,325),(689,389),(607,445),(547,515),(439,578),(365,605),(316,585),(216,510),(161,459),(197,452)],
 'caster_a':[(138,363),(178,345),(250,255),(268,326),(291,347),(317,378),(369,396),(371,410),(422,387),(470,345),(511,261),(538,300),(586,344),(636,366),(618,426),(581,451),(611,449),(586,483),(530,523),(472,555),(390,598),(369,589),(291,550),(217,500),(177,465)],
 'rin':[(139,351),(165,302),(185,343),(206,293),(238,230),(251,291),(278,337),(331,382),(315,353),(392,402),(457,414),(434,374),(431,337),(452,355),(452,274),(485,310),(532,347),(518,312),(564,341),(630,352),(624,389),(584,433),(552,462),(619,437),(598,467),(566,503),(495,541),(490,597),(506,638),(413,741),(357,748),(263,644),(276,600),(276,540),(225,516),(184,476),(158,443),(214,462),(166,424),(146,396)],
 'yura':[(193,340),(237,307),(257,253),(281,311),(298,388),(319,400),(337,378),(408,437),(433,441),(416,423),(466,337),(505,272),(539,338),(590,377),(585,457),(542,533),(490,577),(482,626),(459,655),(414,669),(392,651),(342,620),(312,579),(310,548),(264,518),(235,471),(223,419)],
 'chloe':[(147,374),(173,330),(258,215),(274,236),(296,345),(334,396),(311,342),(357,388),(424,403),(453,385),(471,368),(498,280),(495,194),(543,283),(601,342),(615,321),(639,376),(617,421),(570,491),(542,538),(467,568),(468,623),(385,685),(293,622),(293,565),(249,548),(184,486),(156,441)],
 'melody':[(152,350),(174,323),(285,278),(297,335),(356,404),(432,400),(483,366),(518,296),(580,324),(637,340),(620,419),(576,469),(547,500),(453,556),(416,589),(318,548),(224,507),(180,448)],
 'eleanor':[(135,377),(163,291),(207,196),(222,278),(271,335),(312,370),(265,298),(316,340),(436,392),(467,351),(470,246),(518,292),(582,320),(621,324),(628,354),(613,414),(575,470),(529,514),(479,554),(415,590),(356,580),(278,550),(217,508),(173,456)],
 'suzune':[(159,371),(194,349),(211,329),(255,302),(236,350),(292,372),(363,350),(418,300),(471,222),(489,215),(501,273),(558,309),(601,333),(617,365),(600,441),(552,499),(465,565),(442,585),(405,614),(331,623),(266,577),(252,530),(187,479),(160,433)],
 'knight_x':[(125,349),(174,321),(247,289),(267,335),(297,360),(285,331),(340,372),(374,397),(345,423),(389,404),(424,419),(405,394),(449,359),(481,325),(509,268),(521,315),(558,343),(550,312),(589,345),(644,351),(633,391),(592,435),(545,472),(609,446),(577,493),(509,545),(390,600),(322,581),(245,537),(185,483),(156,447),(215,472),(164,432)],
 'mecha_s_human':[(132,352),(176,310),(229,251),(256,314),(281,342),(260,300),(310,344),(376,398),(420,412),(406,379),(437,383),(479,309),(496,255),(520,304),(570,334),(615,343),(636,355),(626,396),(581,442),(557,469),(613,437),(566,496),(490,555),(384,634),(286,568),(206,497),(158,448),(207,463),(165,416)],
 'polearm_z':[(161,373),(202,299),(257,263),(464,255),(535,300),(581,348),(635,375),(623,448),(649,469),(586,535),(533,564),(494,594),(393,613),(310,588),(241,541),(192,506)],
 'pyro_f':[(131,352),(171,318),(233,240),(275,296),(316,348),(340,389),(339,410),(387,400),(458,364),(486,323),(529,200),(560,264),(623,333),(650,350),(629,387),(592,424),(553,450),(599,432),(568,476),(605,464),(570,503),(496,548),(421,583),(373,582),(320,563),(251,527),(202,494),(228,492),(178,461),(148,417)]
}


def complexion(name, depth, xy, z):
    field=np.zeros(depth.shape,'u1')
    cv2.fillPoly(field,[np.array(SKIN[name],'i4')],255)
    matte=cv2.GaussianBlur(field,(0,0),5.2)
    x,y=np.rint(xy).astype('i4').T
    inside=(x>=1)&(x<SIZE-1)&(y>=1)&(y<SIZE-1)
    x,y=x.clip(0,SIZE-1),y.clip(0,SIZE-1)
    visible=inside&(np.abs(depth[y,x]-z)<.24)
    return np.where(visible,1+np.rint(matte[y,x]*(254/255.)),0).astype('u1')


def retouch(original, depth, name):
    masks=np.zeros(depth.shape,'u1')
    for x,y,rx,ry in REPAIRS.get(name,[]):
        cv2.ellipse(masks,(x,y),(rx,ry),0,0,360,255,-1)
    # Use surrounding pigment, including blush. Do not push coarse atlas mips
    # across island boundaries: neighbouring pixels here are neighbours on the face.
    filled=cv2.inpaint(original,masks,6,cv2.INPAINT_TELEA)
    base=cv2.medianBlur(filled,7)
    smooth=cv2.bilateralFilter(base,11,24,5)
    yy,xx=np.indices(depth.shape)
    eyes=np.exp(-((abs(xx-384)-146)/91)**4-((yy-379)/44)**4)
    lips=np.exp(-((xx-384)/91)**4-((yy-525)/20)**4)
    preserve=np.maximum(eyes,lips)[...,None]
    paint=filled.astype('f4')
    delta=(smooth.astype('f4')-paint)*(.92*(1-np.minimum(1,1.7*preserve)))
    valid=(depth>-999).astype('u1')
    inside=cv2.distanceTransform(valid,cv2.DIST_L2,3)
    blend=np.minimum(inside/7,1)[...,None]
    return np.uint8(np.clip(paint+delta*blend,0,255))


@njit
def transfer(triangles, xy, depth, uv, field, guide, original, atlas, priority, occupied, source_atlas, replace, subpixel=False, depth_limit=.19):
    h,w=priority.shape
    for i,j,k in triangles:
        a,b,c=uv[i],uv[j],uv[k]
        bx,by=b-a
        cx,cy=c-a
        det=bx*cy-cx*by
        if abs(det)<1.e-9:
            continue
        # Pad only outside texels. A real triangle sample always wins over a
        # neighbouring island's padding. Extrapolate its nearest barycentric mix.
        for y in range(max(0,int(np.floor(min(a[1],b[1],c[1])))-2),
                       min(h-1,int(np.ceil(max(a[1],b[1],c[1])))+2)+1):
            for x in range(max(0,int(np.floor(min(a[0],b[0],c[0])))-2),
                           min(w-1,int(np.ceil(max(a[0],b[0],c[0])))+2)+1):
                dx,dy=x-a[0],y-a[1]
                u,v=(dx*cy-dy*cx)/det,(bx*dy-by*dx)/det
                t=max(0.,1-u-v)
                u=max(u,0.)
                v=max(v,0.)
                norm=t+u+v
                t,u,v=t/norm,u/norm,v/norm
                dist=(x-t*a[0]-u*b[0]-v*c[0])**2+(y-t*a[1]-u*b[1]-v*c[1])**2
                if dist>3.3 or dist>=priority[y,x] or (dist>1.e-8 and occupied[y,x]):
                    continue
                px=t*xy[i,0]+u*xy[j,0]+v*xy[k,0]
                py=t*xy[i,1]+u*xy[j,1]+v*xy[k,1]
                if not (1<px<SIZE-2 and 1<py<SIZE-2):
                    continue
                sx,sy=int(px+.5),int(py+.5)
                z=t*depth[i]+u*depth[j]+v*depth[k]
                gap=abs(field[sy,sx]-z)
                if gap>depth_limit:
                    continue
                fade=min(1.,(px-1)/20,(py-1)/20,(SIZE-2-px)/20,(SIZE-2-py)/20,(depth_limit-gap)/.12)
                # Most texels keep their own sub-pixel detail. At confirmed holes in
                # the cheek/nose, replace the damaged pigment itself.
                diff=0.
                for ch in range(3):
                    diff=max(diff,abs(float(guide[sy,sx,ch])-float(original[sy,sx,ch])))
                replacement=replace[sy,sx]/255.
                if diff<2. and replacement==0.:
                    continue
                priority[y,x]=dist
                for ch in range(3):
                    # Preserve texture detail that is smaller than a chart pixel.
                    fixed=float(guide[sy,sx,ch])-float(original[sy,sx,ch])
                    local=source_atlas[y,x,ch]
                    correction=fixed+replacement*(float(original[sy,sx,ch])-local)
                    if subpixel:
                        ix,iy=int(px),int(py)
                        fx,fy=px-ix,py-iy
                        correction=0.
                        for yy,wy in ((iy,1.-fy),(iy+1,fy)):
                            for xx,wx in ((ix,1.-fx),(ix+1,fx)):
                                sample=float(original[yy,xx,ch])
                                delta=float(guide[yy,xx,ch])-sample
                                correction+=wy*wx*(delta+replace[yy,xx]/255.*(sample-local))
                    atlas[y,x,ch]=round(min(255.,max(0.,local+fade*correction)))


def replace_image(doc,binary,desc,encoded,coverage,coat):
    start=desc.get('byteOffset',0)
    old_end=start+desc['byteLength']
    # glTF buffer views are four-byte aligned; preserve all unrelated streams.
    aligned=(old_end+3)&~3
    data=encoded+b'\x00'*((-len(encoded))%4)
    shift=len(data)-(aligned-start)
    for view in doc['bufferViews']:
        if view is not desc and view.get('byteOffset',0)>=aligned:
            view['byteOffset']+=shift
    desc['byteLength']=len(encoded)

    binary=binary[:start]+data+binary[aligned:]
    for prim,mask in zip((p for m in doc['meshes'] for p in m['primitives']),coverage):
        prim.setdefault('extras',{})['complexionV1']=base64.b64encode(zlib.compress(mask.tobytes(),9)).decode()
    if coat is not None:
        binary=sew_lining(doc,binary,coat)
    doc['buffers'][0]['byteLength']=len(binary)
    header=json.dumps(doc,separators=(',',':')).encode()
    header+=b' '*((-len(header))%4)
    return struct.pack('<4sIII4s',b'glTF',2,28+len(header)+len(binary),len(header),b'JSON')+header+struct.pack('<I4s',len(binary),b'BIN\x00')+binary


@njit
def mark_uv(triangles, uv, covered):
    h,w=covered.shape
    for i,j,k in triangles:
        a,b,c=uv[i],uv[j],uv[k]
        bx,by=b-a
        cx,cy=c-a
        det=bx*cy-by*cx
        if abs(det)<1.e-8:
            continue
        for y in range(max(0,int(np.ceil(min(a[1],b[1],c[1])))),min(h-1,int(np.floor(max(a[1],b[1],c[1]))))+1):
            for x in range(max(0,int(np.ceil(min(a[0],b[0],c[0])))),min(w-1,int(np.floor(max(a[0],b[0],c[0]))))+1):
                dx,dy=x-a[0],y-a[1]
                u,v=(dx*cy-dy*cx)/det,(bx*dy-by*dx)/det
                if u>=0 and v>=0 and u+v<=1:
                    covered[y,x]=1


def polish_coat(paint,name):
    # Work only on the named fabric panels, away from face paint and hardware.
    regions={
        'melody':[[(311,191),(474,198),(504,282),(484,311),(332,307)],
                  [(202,133),(247,123),(274,174),(260,246),(202,234)]],
        'yura':[[(561,231),(610,204),(603,253),(594,288),(573,313),(552,324),(561,287)]],
        'suzune':[[(335,55),(408,50),(424,86),(386,95),(340,86)]]
    }
    mask=np.zeros(paint.shape[:2],'u1')
    for poly in regions.get(name,[]):
        cv2.fillPoly(mask,[np.array(poly,'i4')],255)
    soft=cv2.bilateralFilter(cv2.medianBlur(paint,7),13,35,7).astype('f4')
    if name=='yura':
        yy,xx=np.indices(mask.shape)
        # Alternating folds along the right shoulder flounce.
        pleat=.5+.5*np.cos(.23*yy+.14*xx)
        soft=.27*soft+.73*(np.array([222,211,232])+pleat[...,None]*15)
    blend=cv2.GaussianBlur(mask,(0,0),2)[...,None]/255.
    return np.uint8(np.clip(paint+(soft-paint)*blend,0,255))


def process(path, output, charts_only):
    doc,binary=read_model(path)
    desc=doc['bufferViews'][doc['images'][0]['bufferView']]
    start=desc.get('byteOffset',0)
    atlas=np.array(Image.open(io.BytesIO(binary[start:start+desc['byteLength']])).convert('RGB'))
    depth,coords,charts=chart(doc,binary,path.stem,np.array(atlas.shape[1::-1]))
    original=sample(atlas,coords)
    original[depth<-999]=[69,76,87]
    if charts_only:
        Image.fromarray(original).save(output/(path.stem+'.png'))
        return
    master=atlas.copy()
    occupied=np.zeros(atlas.shape[:2],'u1')
    for mesh in doc['meshes']:
        for prim in mesh['primitives']:
            indices=attribute(doc,binary,prim['indices']).reshape(-1,3)
            uv=attribute(doc,binary,prim['attributes']['TEXCOORD_0'])*np.array(atlas.shape[1::-1])-.5
            mark_uv(indices,uv,occupied)
    touched=np.zeros_like(occupied)
    no_replace=np.zeros(depth.shape,'u1')
    def apply(charts,depth,guide,image,replace=no_replace):
        priority=np.full(atlas.shape[:2],4.,'f4')
        for tri,xy,z,uv in charts:
            transfer(tri,xy,z,uv,depth,guide,image,atlas,priority,occupied,master,replace)
        np.maximum(touched,priority<4.,out=touched)
    for angle in (-44,44):
        side,side_uv,parts=chart(doc,binary,path.stem,np.array(atlas.shape[1::-1]),yaw=angle)
        image=sample(master,side_uv)
        soft=cv2.bilateralFilter(cv2.medianBlur(image,5),9,24,5)
        # Limit colour displacement on eye ink, hems and lock boundaries in oblique views.
        filtered=np.uint8(image+np.clip(soft.astype('f4')-image,-8,8)*.75)
        apply(parts,side,filtered,image)
    coat=None
    if path.stem in ('yura','melody','suzune'):
        coat_z,coat_uv,parts=chart(doc,binary,path.stem,np.array(atlas.shape[1::-1]),coat=True)
        coat_image=sample(master,coat_uv)
        apply(parts,coat_z,polish_coat(coat_image,path.stem),coat_image)
        if path.stem=='yura': coat=coat_image
    guide=retouch(original,depth,path.stem)
    repair_field=no_replace.copy()
    if path.stem in ('dual_k','knight_x'):
        for x,y,rx,ry in REPAIRS[path.stem]:
            if y>400:
                cv2.ellipse(repair_field,(x,y),(rx+2,ry+2),0,0,360,255,-1)
        repair_field=cv2.GaussianBlur(repair_field,(0,0),1.5)
    apply(charts,depth,guide,original,repair_field)
    # No oblique pass, garment pass or JPEG chroma block can rewrite drawn eyes
    # and lips. Include both sides of the outline and its bilinear footprint.
    yy,xx=np.indices(depth.shape)
    features=((((np.abs(xx-384)-146)/98)**2+((yy-378)/48)**2<1) |
              (((xx-384)/92)**2+((yy-526)/21)**2<1)) & (depth>-999)
    ink_uv=np.rint(coords[features]).astype(int)
    protect=np.zeros_like(touched)
    protect[ink_uv[:,1].clip(0,atlas.shape[0]-1),ink_uv[:,0].clip(0,atlas.shape[1]-1)]=1
    protect=cv2.dilate(protect,np.ones((5,5),'u1'))
    # Restore protected pigment before encoding. Preserve fine line contrast in
    # the continuous face chart, away from UV island neighbours.
    atlas[protect!=0]=master[protect!=0]
    ink=features.astype('f4')
    soft=cv2.GaussianBlur(original,(0,0),2.0)
    detail=np.clip(original.astype('f4')-soft,-20,20)*.68*ink[...,None]
    accent=np.uint8(np.clip(original+detail,0,255))
    skin_field=np.zeros(depth.shape,'u1')
    cv2.fillPoly(skin_field,[np.asarray(SKIN[path.stem],'i4')],255)
    accent=polish_irises(accent,cv2.GaussianBlur(skin_field,(0,0),3)/255.,path.stem)
    apply(charts,depth,accent,original)
    if path.stem=='noel':
        # Dye the fitted waist on its original UV islands, leaving the separate bows and sleeves ivory.
        prim=doc['meshes'][0]['primitives'][0]
        ids=doc['bufferViews'][prim['extras']['sourceIslandBuffer']]
        parts=np.frombuffer(binary,'<u2',ids['byteLength']//2,ids['byteOffset'])
        pos=attribute(doc,binary,prim['attributes']['POSITION'])
        tri=attribute(doc,binary,prim['indices']).reshape(-1,3)
        uv=attribute(doc,binary,prim['attributes']['TEXCOORD_0'])*np.array(atlas.shape[1::-1])
        x,y,z=pos.T
        attrs=prim['attributes']
        joints=attribute(doc,binary,attrs['JOINTS_0'])
        weights=attribute(doc,binary,attrs['WEIGHTS_0'])
        torso=weights.copy()
        torso[(joints>3)]=0
        eligible=(parts==1)&(torso.sum(1)>.80)&(y>1.00)&(y<1.27)
        depthmap=np.full(atlas.shape[:2],-1.,'f4')
        coords=np.zeros((*depthmap.shape,2),'f4')
        raster(tri[eligible[tri].any(1)],uv-.5,z+1,np.column_stack((x,y)),depthmap,coords)
        lateral=np.abs(coords[:,:,0]);height=coords[:,:,1]
        dye=((depthmap>=0)&(lateral<.165)&(height>1.045+.16*lateral)&(height<1.188-.08*lateral)).astype('u1')
        mask=cv2.GaussianBlur(cv2.dilate(dye,np.ones((3,3),'u1')).astype('f4'),(0,0),.8)
        atlas=np.uint8(atlas*(1-.78*mask[:,:,None])+mask[:,:,None]*[4,4,9])
        # Remove the contact shadow of the detached grip from the hand's own UV patch.
        hand=np.zeros(atlas.shape[:2],'u1')
        mark_uv(tri[parts[tri[:,0]]==25],uv,hand)
        hand=cv2.dilate(hand,np.ones((5,5),'u1'))
        covered=hand.astype(bool)
        original=atlas[covered].astype('f4')
        light=original.mean(1)
        # The original grip casts a near-black shadow across several UV islands.
        # Regrade those texels with the same warm midtones as the free hand.
        grade=np.clip((207-light)/80,0,1)[:,None]
        skin=np.column_stack((169+.25*light,122+.37*light,127+.34*light))
        atlas[covered]=np.clip(original*(1-grade)+skin*grade,0,255).astype('u1')
    stream=io.BytesIO()
    Image.fromarray(atlas).save(stream,'PNG',compress_level=4)
    encoded=stream.getvalue()
    doc['images'][0]['mimeType']='image/png'
    coverage=[complexion(path.stem,depth,xy,z) for _,xy,z,_ in charts]
    (output/path.name).write_bytes(replace_image(doc,binary,desc,encoded,coverage,coat))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--fighter',choices=LANDMARKS)
    parser.add_argument('--charts-only',action='store_true')
    args=parser.parse_args()
    if args.source.resolve()==args.output.resolve():
        parser.error('source masters and output must be different directories')
    args.output.mkdir(parents=True,exist_ok=True)
    for name in ([args.fighter] if args.fighter else LANDMARKS):
        process(args.source/(name+'.glb'),args.output,args.charts_only)
