"""Bind and package Silver Meridian's native Meshy surface. Pass the original ZIP."""
import argparse
from importlib import import_module
from io import BytesIO
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import numpy as np
from PIL import Image
import replacement_tpose as bind

atelier = import_module("remodel-originals")
ROOT = atelier.ROOT
ID = "meridian"


def skeleton():
    pivots = bind.pivots(ID)
    parents = {"Spine02":"Hips","Spine01":"Spine02","Spine":"Spine01","neck":"Spine","Head":"neck",
               "headfront":"Head","head_end":"Head"}
    for side in ("Left","Right"):
        for chain, parent in [(("Shoulder","Arm","ForeArm","Hand"),"Spine"),(("UpLeg","Leg","Foot","ToeBase"),"Hips")]:
            for bone in chain:
                parents[side+bone] = parent
                parent = side+bone
    names = list(pivots)
    ids = {n:i+1 for i,n in enumerate(names)}
    nodes = [{"name":"Meridian","mesh":0,"skin":0}]
    matrices = []
    for name, p in pivots.items():
        local = p - pivots[parents[name]] if name in parents else p
        node = {"name":name,"translation":local.tolist()}
        children = [ids[c] for c, parent in parents.items() if parent == name]
        if children: node["children"] = children
        nodes.append(node)
        matrix = np.eye(4);matrix[:3,3] = -p;matrices.append(matrix.T.ravel())
    raw = np.array(matrices,dtype="<f4").tobytes()
    doc = dict(asset={"version":"2.0","generator":"Meridian survey atelier"},scene=0,scenes=[{"nodes":[0,ids["Hips"]]}],
               nodes=nodes,skins=[dict(joints=list(ids.values()),skeleton=ids["Hips"],inverseBindMatrices=0)],
               accessors=[dict(bufferView=0,componentType=5126,count=len(names),type="MAT4")],
               bufferViews=[dict(buffer=0,byteOffset=0,byteLength=len(raw))],meshes=[{"primitives":[{"material":0}]}],
               images=[{}],textures=[{"source":0}],materials=[dict(name="Meridian field coat",doubleSided=True,
               pbrMetallicRoughness=dict(baseColorTexture={"index":0},metallicFactor=0,roughnessFactor=.78))])
    return doc,raw,names


def texture(writer, image, limit):
    image.thumbnail((limit,limit),Image.Resampling.LANCZOS)
    out=BytesIO(); image.save(out,"JPEG",quality=94,subsampling=0)
    return dict(bufferView=writer.view(out.getvalue()),mimeType="image/jpeg")


def build(archive):
    doc,raw,names=skeleton()
    a,tri,count=bind.source(archive,ID,names,atelier.profile.META[0][ID])
    with ZipFile(archive) as z:
        by_name={Path(n).name:n for n in z.namelist()}
        def entry(suffix): return next(n for f,n in by_name.items() if f.endswith(suffix))
        paint=z.read(entry("texture.png"))
        normal=Image.open(BytesIO(z.read(entry("_normal.png")))).convert("RGB")
        rough=Image.open(BytesIO(z.read(entry("_roughness.png")))).convert("L")
        metal=Image.open(BytesIO(z.read(entry("_metallic.png")))).convert("L")
        orm=Image.merge("RGB",(Image.new("L",rough.size,255),rough,metal))
        fbx=z.getinfo(entry(".fbx")); img=z.getinfo(entry("texture.png"))
        origin=dict(archive=archive.name,fbx=fbx.filename,fbxCrc32=f"{fbx.CRC:08x}",atlas=img.filename,
                    atlasCrc32=f"{img.CRC:08x}",originalTriangles=count)
    targets=[min(count,n) for n in atelier.BUDGETS]
    with TemporaryDirectory() as folder:
        levels=atelier.reduce_part(a,tri,targets[:2],Path(folder),ID)
    style=dict(nativeFaceV2=True,sculptedVertices=0,styleReliefMaxMm=0)
    atelier.save_native_master(ID,doc,raw,a,levels,paint,origin,style,targets)
    for tier in atelier.TIERS:
        writer=atelier.Writer(doc,raw); limit=4096 if tier=="high" else 2048
        diffuse=Image.open(BytesIO(paint)).convert("RGB")
        writer.doc["images"]=[texture(writer,diffuse,limit),texture(writer,normal.copy(),limit//2),texture(writer,orm.copy(),limit//2)]
        writer.doc["textures"]=[{"source":i} for i in range(3)]
        mat=writer.doc["materials"][0];mat["normalTexture"]={"index":1,"scale":.28}
        mat["pbrMetallicRoughness"].update(metallicRoughnessTexture={"index":2},metallicFactor=1,roughnessFactor=1)
        counts=atelier.write_primitive(writer,0,0,a,levels,tier,targets)
        writer.doc["asset"]["extras"]=dict(original=origin,tier=tier,triangles=counts,**style)
        path=atelier.RIGS/tier/(ID+".glb")
        writer.save(path);subprocess.run(["node",ROOT/"scripts/rebake-battle.mjs",path],check=True)
        import_module("portrait-atelier").polish(path)
        import_module("refinish-upper-body").finish_model(path)
    print("Native triangles",count,flush=True)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("archive",type=Path)
    build(parser.parse_args().archive)
