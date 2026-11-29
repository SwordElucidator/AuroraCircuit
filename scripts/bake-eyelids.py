"""Paint the closed lash from each face's own local diffuse chart. No new UV set or sampler."""
import base64
import importlib
import json
import sys
import zlib
from pathlib import Path

import cv2
import numpy as np

portrait = importlib.import_module("refine-portrait-atlas")
# Each tuple describes the corners, upper arc and lower arc in the frontal chart.
EYES = {
    "ak_amiya":[(148,368,306,380,33,52),(459,378,624,360,34,50)],
    "meridian": [(169,377,301,381,19,24),(459,387,607,370,20,25)],
    'sylvie': [(166,362,323,392,15,27),(463,397,606,359,16,27)],
    'noel': [(156,355,309,379,20,59),(455,384,600,365,26,60)],
    'caster_a': [(144,367,318,385,19,38),(459,387,632,365,20,37)],
    'dual_k': [(156, 356, 313, 390, 18, 22), (455, 389, 636, 346, 18, 25)],
    'eleanor': [(146,367,301,388,28,37),(459,383,621,350,26,49)],
    'knight_x': [(141,360,306,376,12,34),(469,377,639,359,12,34)],
    'mecha_s_human': [(138,366,311,375,26,46),(465,376,628,365,26,46)],
    'melody': [(149,379,317,381,40,48),(466,380,628,351,26,59)],
    'polearm_z': [(155, 361, 318, 390, 12, 12), (457, 390, 624, 359, 12, 12)],
    'pyro_f': [(149,354,311,383,23,43),(470,389,641,355,23,44)],
    'chloe': [(147,374,320,384,52,56),(453,381,635,369,51,60)],
    'rin': [(150,355,306,390,16,35),(459,390,622,354,16,35)],
    'suzune': [(148, 379, 302, 384, 25, 30), (463, 385, 624, 375, 25, 32)],
    'yura': [(139, 361, 304, 374, 27, 51), (466, 374, 636, 362, 27, 51)],
}

def paint(chart, name):
    y,x=np.indices(chart.shape[:2],dtype=float)
    layer=np.zeros((*chart.shape[:2],4),'u1')
    skin=np.zeros(chart.shape[:2],'u1')
    cv2.fillPoly(skin,[np.int32(portrait.SKIN[name])],255)
    skin=cv2.GaussianBlur(skin,(0,0),1.5)/255
    for x0,y0,x1,y1,top,bottom in EYES[name]:
        u=(x-x0)/(x1-x0); t=2*u-1
        arc=np.sqrt(np.maximum(0,1-t*t))
        mid=y0+(y1-y0)*u
        upper=mid-top*arc; lower=mid+bottom*arc
        alpha=np.minimum.reduce([(y-upper+10)/8,(lower-y+11)/8,(x-x0+5)/5,(x1-x+5)/5])
        alpha=np.clip(alpha,0,1)*skin
        # An intact patch of this cheek supplies complexion and warmth.
        region=(abs(t)<.58)&(y>lower+8)&(y<lower+30)&(skin>.88)
        pixels=chart[region].astype(float)
        if not len(pixels):
            pixels=chart[475:495,360:390].reshape(-1,3).astype(float)
        base=np.median(pixels,axis=0)
        # Ink uses the artist's upper lashes, avoiding isolated black scan specks.
        stroke=chart[(abs(t)<.60)&(abs(y-upper)<12)&(skin>.6)].astype(float)
        ink=np.percentile(stroke,13,axis=0) if len(stroke) else base*.34
        ink=np.minimum(ink,base*.51)
        crease=mid+.23*bottom*arc
        distance=y-crease
        radius=(.55+2.45*np.clip(arc,0,1))*(.82+.23*abs(t))
        lash=np.clip(radius+.9-abs(distance),0,1)*np.clip((1-abs(t))/.09,0,1)
        # Reconstruct the local gradient from surrounding clean skin. This
        # retains the rosy upper lid without a flat cheek-coloured sticker.
        lo=max(0,int(x0)-85);hi=min(chart.shape[1],int(x1)+85)
        box=np.s_[240:520,lo:hi]
        original=chart[box].astype('f4')
        similar=np.linalg.norm(original-base,axis=2)<48
        healthy=(skin[box]>.82)&similar&(alpha[box]<.001)
        w=cv2.GaussianBlur(healthy.astype('f4'),(0,0),20)
        smooth=cv2.GaussianBlur(original*healthy[...,None],(0,0),20)
        flesh=np.broadcast_to(base,(*chart.shape[:2],3)).copy()
        flesh[box]=(smooth+.013*base)/(w[...,None]+.013)
        flesh+=np.exp(-(distance/12)**2)[...,None]*[-4,-10,-9]
        rgb=flesh+(ink-flesh)*lash[...,None]
        keep=alpha>0
        layer[keep,:3]=np.uint8(np.clip(rgb[keep],0,255))
        layer[keep,3]=np.uint8(255*alpha[keep])
    # Premultiply before reducing the pigment patch to avoid a dark outer fringe.
    crop=layer[275:467,112:656].astype('f4')
    crop[:,:,:3]*=crop[:,:,3:]/255
    small=cv2.resize(crop,(256,96),interpolation=cv2.INTER_AREA)
    small[:,:,:3]*=255/np.maximum(small[:,:,3:],1)
    return np.uint8(np.clip(np.rint(small),0,255))

if __name__=='__main__':
    from PIL import Image
    import io
    assets=Path(sys.argv[1]); output=Path(sys.argv[2]); result={}
    selected=sys.argv[3:]
    if selected and output.exists():
        result=json.loads(output.read_text().split('export const lidPaints = ',1)[1].strip().removesuffix(';'))
    for name in selected or EYES:
        folder=assets/'high' if name=='caster_a' and (assets/'high').is_dir() else assets
        path=folder/(name+'.glb')
        if name=='ak_amiya' and not path.exists():
            path=assets.parent/'packages/arknights/fighters/ak_amiya/models/high/ak_amiya.glb'
        doc,binary=portrait.read_model(path)
        view=doc['bufferViews'][doc['images'][0]['bufferView']]
        start=view.get('byteOffset',0)
        atlas=np.asarray(Image.open(io.BytesIO(binary[start:start+view['byteLength']])).convert('RGB'))
        _,coords,_=portrait.chart(doc,binary,name,np.array(atlas.shape[1::-1]))
        layer=paint(portrait.sample(atlas,coords),name)
        result[name]=base64.b64encode(zlib.compress(layer.tobytes(),9)).decode()
    output.write_text('// Generated by scripts/bake-eyelids.py from the native diffuse atlases.\nexport const lidPaints = '+json.dumps(result,indent=2)+';\n')
