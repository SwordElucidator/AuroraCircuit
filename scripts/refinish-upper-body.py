"""Retouch mapped cloth and skin in bind space, keeping untouched JPEG blocks intact."""
import argparse
import importlib
import io
import os
import subprocess
import tempfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from portrait_paint import surface, touched_jpeg

# Each rectangle is measured on a frontal, 400-unit costume or facial chart.
# Islands are sampled through the surface; the same brush fits both GLB tiers.
COSTUMES = {
    "suzune": [("cotton", 88, 145, 312, 199), ("ruffle", 156, 145, 185, 181),
               ("ruffle", 216, 145, 245, 181)],
    "yura": [("hem", 144, 159, 188, 194), ("hem", 212, 159, 256, 194),
             ("flesh", 184, 155, 216, 174), ("wrist",39,163,55,196), ("wrist",345,163,361,196)],
    "chloe": [("hem", 142, 171, 174, 213), ("hem", 226, 171, 258, 213),
              ("cap", 156, 80, 244, 129)],
    "sylvie": [("gilt", 148, 144, 248, 184), ("cotton", 147, 199, 249, 244)],
    "noel": [("pearl", 155, 133, 244, 170), ("lace", 149, 207, 250, 243)],
    "meridian": [("hem", 183, 140, 246, 173)],
    "rin": [("cotton", 178, 148, 222, 200), ("lapel", 152, 161, 249, 220)],
    "melody": [("lace", 152, 151, 233, 186), ("pearl", 148, 90, 216, 132)],
    "eleanor": [("lapel", 155, 158, 235, 191), ("lace", 190, 153, 221, 180)],
    "caster_a": [("gilt", 156, 135, 245, 171), ("gilt", 144, 196, 261, 225)],
    "dual_k": [("lapel", 158, 151, 245, 195)],
    "knight_x": [("gilt", 118, 186, 275, 218), ("lapel", 175, 177, 227, 210)],
    "mecha_s_human": [("cotton", 163, 185, 235, 201), ("gilt", 135, 198, 265, 229)],
    "polearm_z": [("gilt", 117, 140, 279, 184), ("gilt", 154, 61, 248, 89)],
    "pyro_f": [("hem", 160, 215, 240, 255), ("pearl", 149, 167, 251, 197)],
}
FACE = {
    "chloe": [("lip", 164, 260, 236, 286), ("hair", 145, 167, 245, 203)],
    "rin": [("hair", 143, 132, 250, 194)],
    "sylvie": [("brow", 76, 146, 152, 188)], "noel": [("hair", 155, 156, 241, 211)],
    "meridian": [("hair", 146, 153, 226, 221), ("nose", 179, 225, 221, 266),
                 ("mouth", 143, 261, 258, 286)], "caster_a": [("hair", 171, 143, 245, 205)],
    "dual_k": [("hair", 140, 140, 235, 205)], "knight_x": [("brow", 73, 152, 154, 190)],
    "polearm_z": [("brow", 77, 145, 153, 184)], "eleanor": [("hair", 148, 142, 243, 201)],
    "pyro_f": [("hair", 152, 151, 248, 206)], "melody": [("hair", 146, 143, 237, 194)],
    "mecha_s_human": [("brow", 77, 149, 151, 186)],
}

def ramp(x, low, high):
    t = np.clip((x-low)/(high-low), 0, 1)
    return t*t*(3-2*t)

def blur(a, radius):
    return cv2.GaussianBlur(a, (0, 0), radius)

def mix(a,b,weight):
    return a+(b-a)*weight[...,None]

def ellipse(x,y,cx,cy,rx,ry):
    return 1-ramp(((x-cx)/rx)**2+((y-cy)/ry)**2,.77,1)

def brush(image, valid, x, y, rect, name):
    kind,x0,y0,x1,y1=rect
    dx,dy=x1-x0,y1-y0
    cover=ramp(x,x0,x0+.09*dx)*(1-ramp(x,x1-.09*dx,x1))*ramp(y,y0,y0+.09*dy)*(1-ramp(y,y1-.09*dy,y1))*valid
    src=image.astype(np.float32)
    med=cv2.medianBlur(image,5)
    sm=cv2.bilateralFilter(med,9,30,4).astype(np.float32)
    r,g,b=sm.transpose(2,0,1)
    lum=.2126*r+.7152*g+.0722*b
    ridge=blur(lum,1.15)-blur(lum,5.5)
    white=ramp(lum,118,202)
    if kind=="ruffle":
        # Re-dye the ruffle only. Its scanned brown grain and muddy pits were
        # picked up as colour, whereas the underlying folds still exist in 3D.
        distance=np.abs(x-200)
        panel=ellipse(distance,y,29.,161.,13.4,19.)*ramp(y,146,151)
        cloth=np.clip(225+.13*(blur(lum,9)-178)+.23*np.clip(ridge,-14,13),208,241)
        target=cloth[...,None]*np.array([1.022,1.003,.987])
        # Long brown hair crosses the left ruffle in the same armature
        # weights. Use its continuous chestnut pigment and measured footprint.
        strand=ramp(r,104,134)*(1-ramp(r,184,207))*ramp(r-g,21,31)*(1-ramp(r-g,47,61))
        strand*=ramp(g-b,5,9)*(1-ramp(g-b,21,28))
        left=(x<200)
        strand_zone=np.maximum(ramp(x,172.0,175.4),1-ramp(x,165,169))
        protect=np.maximum(blur(strand,1.4)*left, left*strand_zone*ramp(r-g,22,30)*(1-ramp(lum,192,206)))
        cover*=panel*(1-np.clip(protect,0,1))
    elif kind in ("nose", "mouth"):
        # Sample intact skin above, below, and beside the feature in this same
        # projection. The median excludes the long scan line from the base tone.
        skinmask = ramp(r-b, 6, 21)*ramp(r, 155, 207)
        smooth_skin = cv2.GaussianBlur(sm*skinmask[..., None], (0,0), 25)
        smooth_skin /= np.maximum(.01, blur(skinmask,25))[..., None]
        if kind == "nose":
            width = np.interp(y, [225,237,254,266], [1.2,3.7,5.5,2.1])
            tip = np.exp(-((x-202.4)/3.2)**2-((y-256.)/1.9)**2)
            edge = np.exp(-((x-198.7)/1.5)**2)*ramp(y,231,239)*(1-ramp(y,257,260))
            target = smooth_skin-edge[...,None]*np.array([8.,10.,11.])+tip[...,None]*np.array([4.,3.,2.])
            cover *= (1-ramp(abs(x-200.),width*.64,width))*ramp(y,225,236)*(1-ramp(y,260,265))
        else:
            u=(x-200.8)/52.
            line=274.7-3.9*u*u-.36*u
            body=np.maximum(0,1-u*u)
            ink=np.exp(-((y-line)/(.40+.28*body))**2)*ramp(body,0,.32)
            target=mix(smooth_skin,np.broadcast_to([105,77,77],sm.shape),.72*ink)
            cover *= (1-ramp(abs(y-line),1.2,4.4))*ramp(body,0,.23)
    elif kind=="lip":
        # Recover the centre line per column. Both clean skin samples are taken
        # outside the mouth and the original corners determine its width.
        centre=np.interp(x,[175,190,201,214,225],[273.0,273.9,274.2,273.8,272.8])
        border=ellipse(x,y,200,274,25,4.4)
        surround=blur(sm,12)
        sep=y-centre
        ink=np.exp(-(sep/.75)**2)*(1-ramp(abs(x-200),17.5,25.2))
        target=mix(surround,np.array([142,91,101]),ink*.75)
        target+=np.exp(-((sep-1.5)/1.1)**2)[...,None]*np.array([3.,.2,1.])
        cover*=border
    elif kind=="wrist":
        distance=np.minimum(x,400-x)
        # The knitted cuff ends at chart x=49. The skin immediately outside
        # it contains isolated black and white scan tears along both wrists.
        boundary=49.0+.23*np.sin((y-177.)*.27)
        cuff=ramp(distance-boundary,-.12,.17)
        rib=8.0+2.6*np.cos((y-173.)*1.61)
        knitted=np.stack([rib+14,rib+7,rib+23],axis=-1)
        flesh=blur(sm,9)
        bad=ramp(169-lum,3,48)
        flesh=mix(flesh,np.broadcast_to([246,215,210],sm.shape),bad*.95)
        target=mix(flesh,knitted,cuff)
        cover*= (1-ramp(abs(distance-boundary),1.1,3.4))*(.18+.82*ramp(y,168,173)*(1-ramp(y,185,189)))
    elif kind=="flesh":
        skin=ramp(r-g,7,23)*ramp(lum,136,184)
        low=blur(sm,19)
        # Keep the top of the silk bodice and its purple pendant intact.
        trench=np.clip(blur(lum,13)-lum,0,15)
        target=mix(sm,low,skin*.81)+(.74*trench)[...,None]
        skin*=1-ramp(b-r,1,13)
        cover*=skin
    elif kind=="cotton":
        target=sm+(.22*np.clip(ridge,-13,13))[...,None]
        neutral=ramp(lum,124,199)*(1-ramp(r-b,52,81))
        target=mix(target,blur(sm,3)+np.array([1,2,4]),neutral*.56)
        cover*=neutral
    elif kind in ("hem","lace","cap","hair","brow"):
        # Two adjacent pigments get separate filtered colours. Reconstruct
        # coverage only around their boundary; interiors retain original folds.
        low=cv2.erode(lum,np.ones((13,13),np.uint8))
        high=cv2.dilate(lum,np.ones((13,13),np.uint8));contrast=high-low
        threshold=(blur(low,2)+blur(high,2))*.5
        tone=ramp(lum-threshold,-12,12)
        coverage=blur(cv2.medianBlur(tone,5),2.0)
        def side(w):
            return blur(sm*w[...,None],5)/np.maximum(.001,blur(w,5))[...,None]
        target=mix(side(1-tone),side(tone),ramp(coverage,.23,.77))
        edge=ramp(contrast,15,60)
        target=mix(sm,target,.88*edge)
        if kind=="brow":
            pigment=ramp(r-b,9,32)
            target=mix(sm,blur(sm,2.8),pigment*.39)
            # Isolated dark grains in skin have no connected stroke footprint.
            debris=np.uint8((cv2.cvtColor(med,cv2.COLOR_RGB2GRAY).astype(float)-cv2.cvtColor(image,cv2.COLOR_RGB2GRAY)>12)&(pigment>.25))*255
            if debris.any(): target=mix(target,cv2.inpaint(med,debris,3,cv2.INPAINT_TELEA),blur(debris/255.,1.2))
        if kind=="cap":cover*=white
        if kind=="hair":cover*=.45+.55*edge
    elif kind in ("gilt","pearl","lapel"):
        gold=ramp(r-b,8,47)*ramp(g-b,-2,30)
        material=gold if kind=="gilt" else white if kind=="pearl" else np.ones_like(lum)
        # Filter the scan in the flat valleys; preserve the directional ridge of piping.
        broad=blur(sm,4.2)
        target=broad+(sm-broad)*(.53+.40*material[...,None])
        bevel=np.clip(blur(lum,1.8)-blur(lum,8),-14,15)
        target+=bevel[...,None]*(.42*material[...,None])*np.array([1,.98,.90])
        cover*=.38+.62*material
    else:
        raise ValueError(kind)
    cover=np.float32(np.clip(cover,0,1))
    return np.uint8(np.clip(mix(src,target,cover),0,255)),np.uint8(cover*255)

def projected_parts(doc,blob,prim,name,size,face,rect,yaw,faceparts):
    kind,x0,y0,x1,y1=rect
    cx,cy=(x0+x1)/2,(y0+y1)/2
    width=max(x1-x0,y1-y0)*1.19
    tri,pos,uv=prim
    if face:
        _,xy,z,_=faceparts
        coords=xy*400/768
        projected=coords
    else:
        coords=np.column_stack((200+pos[:,0]*400/1.7,200+(1.36-pos[:,1])*400/1.7))
        angle=np.deg2rad(yaw)
        projected=coords.copy()
        projected[:,0]=(coords[:,0]-cx)*np.cos(angle)-(pos[:,2]-.06)*400/1.7*np.sin(angle)+cx
        z=(pos[:,0]*np.sin(angle)+pos[:,2]*np.cos(angle))*18
    xy=(projected-[cx,cy])*768/width+383.5
    mins=xy[tri].min(1);maxs=xy[tri].max(1)
    tri=tri[(mins[:,0]<768)&(mins[:,1]<768)&(maxs[:,0]>0)&(maxs[:,1]>0)]
    field=np.full((768,768),-1000,np.float32);samples=np.zeros((768,768,4),np.float32)
    surface.raster(tri,xy,z,np.column_stack((uv,coords)),field,samples)
    return tri,xy,z,uv,field,samples

def retouch(path, reference=None):
    if path.stem not in COSTUMES:
        return
    state=path.stat();doc,blob=surface.read_model(path);extras=doc["asset"].setdefault("extras",{})
    if extras.get("upperBodyFinishV1") and reference is None:return
    name=path.stem;v=doc["bufferViews"][doc["images"][0]["bufferView"]]
    start=v.get("byteOffset",0);encoded=blob[start:start+v["byteLength"]]
    if reference is not None:
        base,buf=surface.read_model(reference);view=base["bufferViews"][base["images"][0]["bufferView"]]
        pos=view.get("byteOffset",0);encoded=buf[pos:pos+view["byteLength"]]
    jpg=Image.open(io.BytesIO(encoded));source=np.array(jpg.convert("RGB"));atlas=source.copy()
    size=np.array(jpg.size);occ=np.zeros(atlas.shape[:2],np.uint8);parts=[]
    for m in doc["meshes"]:
        for p in m["primitives"]:
            tri=surface.attribute(doc,blob,p["indices"]).reshape(-1,3)
            uv=surface.attribute(doc,blob,p["attributes"]["TEXCOORD_0"])*size-.5
            parts.append((tri,surface.attribute(doc,blob,p["attributes"]["POSITION"]),uv))
            surface.mark_uv(tri,uv,occ)
    facial=surface.chart(doc,blob,name,size)[2] if name in FACE else []
    for face,rectangles in [(False,COSTUMES[name]),(True,FACE.get(name,[]))]:
        for rect in rectangles:
            angles=(0,-33,33) if rect[0] in ("ruffle","flesh") else (0,)
            for yaw in angles:
                for i,prim in enumerate(parts):
                    tri,xy,z,uv,depth,coords=projected_parts(doc,blob,prim,name,size,face,rect,yaw,facial[i] if face else None)
                    valid=depth>-900
                    src=atlas.copy();image=surface.sample(src,coords[:,:,:2])
                    guide,mask=brush(image,valid,coords[:,:,2],coords[:,:,3],rect,name)
                    priority=np.full(occ.shape,4,np.float32)
                    surface.transfer(tri,xy,z,uv,depth,guide,image,atlas,priority,occ,src,mask,True,.19)
    if name == "yura":
        # The lit collar/skin chart includes a near-vertical UV gutter. Keep the
        # surrounding soft clavicle values continuous across the island boundary.
        r, g, b = source.astype(np.int16).transpose(2, 0, 1)
        skin = ramp(r-g, 7, 20)*ramp(r-b, 8, 26)*ramp(r, 128, 185)
        for channel in range(3):
            delta = atlas[:, :, channel].astype(np.float32) - source[:, :, channel]
            stable = np.clip(cv2.medianBlur(delta, 5), -7, 7)
            atlas[:, :, channel] = np.uint8(np.clip(source[:, :, channel]+delta*(1-skin)+stable*skin, 0, 255))
    if name == "chloe":
        # Closely nested hair/face UV islands share filter footprints along
        # their boundaries. Reject isolated corrections in atlas space so a
        # garment sample cannot introduce a dotted line on the cheek or bangs.
        repaired = atlas.astype(np.int16) - source.astype(np.int16)
        for channel in range(3):
            field = repaired[:, :, channel].astype(np.float32)
            coherent = cv2.medianBlur(field, 5)
            color = np.clip(coherent, -22, 22)
            atlas[:, :, channel] = np.uint8(np.clip(source[:, :, channel] + color, 0, 255))
    fixed=touched_jpeg(encoded,source,atlas,jpg)
    extras["upperBodyFinishV1"]=True
    out=surface.replace_image(doc,blob,v,fixed,[],None)
    if path.stat().st_mtime_ns!=state.st_mtime_ns:raise RuntimeError(f"Concurrent model edit: {path}")
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:f.write(out)
    os.chmod(f.name,state.st_mode&0o777);os.replace(f.name,path)
    print(path,flush=True)

def finish_model(path):
    if path.stem not in COSTUMES:
        return
    retouch(path)
    contours = importlib.import_module("refit-upper-contours")
    if path.stem in contours.WINDOWS:
        contours.finish(path)
    subprocess.run(["node", Path(__file__).with_name("bake-split-lods.mjs"), path], check=True)


if __name__=="__main__":
    args=argparse.ArgumentParser(description=__doc__)
    args.add_argument("models",nargs="+",type=Path)
    args.add_argument("--reference-root",type=Path,help="Previously reviewed model tree for a repeat bake")
    opts=args.parse_args()
    for model in opts.models:
        ref=opts.reference_root/Path(*model.parts[model.parts.index("assets"):]) if opts.reference_root else None
        retouch(model,ref)
