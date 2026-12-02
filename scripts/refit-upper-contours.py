"""Fair short scallops on selected opaque garment silhouettes in bind space.

UV seams sharing a position get one offset. Topology, weights, UVs and all LOD
indices remain intact. Pinned junctions and long, isolated tips retain their ends.
"""
import argparse
import json
import os
import struct
import tempfile
from pathlib import Path

import numpy as np
from portrait_paint import surface

# Frontal costume chart, 400 units. Window edges have a smooth falloff.
WINDOWS = {
    "chloe": [(159,77,241,126,.0038),(142,168,174,213,.0048),(225,168,258,213,.0048),
              (102,184,157,286,.0032),(243,184,297,286,.0032)],
    "yura": [(145,156,182,194,.0023),(219,156,255,194,.0023)],
    "noel": [(151,124,248,152,.0026)],
    "sylvie": [(151,194,182,224,.0020),(220,194,254,225,.0020)],
    "caster_a": [(151,132,247,161,.0021)],
}
def fair(pos,faces,windows):
    x=200+pos[:,0]*(400/1.7);y=200+(1.36-pos[:,1])*(400/1.7)
    limit=np.zeros(len(pos))
    for x0,y0,x1,y1,m in windows:
        rim=np.minimum.reduce((x-x0,x1-x,y-y0,y1-y))
        limit=np.maximum(limit,m*np.clip(rim/3,0,1))
    local=faces[np.any(limit[faces]>0,axis=1)]
    if not len(local):return 0
    ids,rev=np.unique(local,return_inverse=True)
    orig,weld=np.unique(pos[ids],axis=0,return_inverse=True)
    tri=weld.ravel()[rev.reshape(local.shape)]
    raw_edges=np.sort(tri[:,[0,1,1,2,2,0]].reshape(-1,2),axis=1)
    edges,edge_ids,n=np.unique(raw_edges,axis=0,return_inverse=True,return_counts=True)
    edge_ids=edge_ids.ravel()
    lo,hi=edges.T
    length=np.linalg.norm(orig[lo]-orig[hi],axis=1)
    eligible=(length>1e-7)&(length<.038)
    strength=np.zeros(len(orig));np.maximum.at(strength,weld.ravel(),limit[ids])
    normal=np.cross(orig[tri[:,1]]-orig[tri[:,0]],orig[tri[:,2]]-orig[tri[:,0]])
    total=np.zeros_like(orig);votes=np.zeros(len(orig));degree=np.zeros(len(orig),int)
    # Most of the scanned garment is a closed body. Its visible silhouette is
    # the shared edge of front- and back-facing triangles, even with no UV hole.
    for angle in (-52,-24,0,24,52):
        direction=np.array([np.sin(np.deg2rad(angle)),.035,np.cos(np.deg2rad(angle))])
        front=np.repeat((normal@direction)>0,3)
        facing=np.bincount(edge_ids,weights=front,minlength=len(n))
        chain=edges[((n==1)|((n==2)&(facing==1)))&eligible]
        if not len(chain):continue
        a,b=np.concatenate((chain,chain[:,::-1])).T
        count=np.bincount(a,minlength=len(orig))
        active=(count==2)&(strength>0)
        pts=orig.copy()
        for _ in range(7):
            sums=np.zeros_like(pts);np.add.at(sums,a,pts[b])
            pts[active]+=(sums[active]/2-pts[active])*.47
        delta=pts-orig
        delta-=(delta@direction)[:,None]*direction/(direction@direction)
        total[active]+=delta[active];votes[active]+=1
        degree=np.maximum(degree,count)
    d=total/np.maximum(votes,1)[:,None]
    d*=np.minimum(1.,strength/np.maximum(1.e-10,np.linalg.norm(d,axis=1)))[:,None]
    # Carry some offset into the first interior ring so thin folds do not tear.
    a,b=np.concatenate((edges[eligible],edges[eligible][:,::-1])).T
    sums=np.zeros_like(pts);np.add.at(sums,a,d[b]);norm=np.bincount(a,minlength=len(orig))
    inner=(degree==0)&(strength>0)
    d[inner]=.32*sums[inner]/np.maximum(1,norm[inner])[:,None]
    pos[ids]+=d[weld.ravel()]
    return int(np.count_nonzero(np.linalg.norm(d,axis=1)>1.e-6))
def finish(path):
    if path.stem not in WINDOWS:
        return
    state=path.stat();doc,blob=surface.read_model(path);data=bytearray(blob)
    flags=doc["asset"].setdefault("extras",{})
    if flags.get("upperContourV2"):return
    changed=0
    for mesh in doc["meshes"]:
        for p in mesh["primitives"]:
            a=doc["accessors"][p["attributes"]["POSITION"]]
            xyz=surface.attribute(doc,data,p["attributes"]["POSITION"])
            faces=surface.attribute(doc,data,p["indices"]).reshape(-1,3)
            changed+=fair(xyz,faces,WINDOWS[path.stem])
            a["min"]=xyz.min(0).tolist();a["max"]=xyz.max(0).tolist()
    flags.pop("upperContourV1",None)
    flags["upperContourV2"]={"movedPositions":changed}
    header=json.dumps(doc,separators=(",",":")).encode()
    header+=b" "*(-len(header)%4)
    out=struct.pack("<4sIII4s",b"glTF",2,28+len(header)+len(data),len(header),b"JSON")+header+struct.pack("<I4s",len(data),b"BIN\0")+data
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as tmp:tmp.write(out)
    if path.stat().st_mtime_ns!=state.st_mtime_ns:raise RuntimeError("Model changed: "+str(path))
    os.chmod(tmp.name,state.st_mode&0o777);os.replace(tmp.name,path)
    print(path,changed,flush=True)
if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("models",nargs="+",type=Path)
    for p in parser.parse_args().models:finish(p)
