"""Retain FBX triangles and atlas, binding them to the shipped detachable modules."""
import argparse
import json
import struct
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

from meshy_fbx import read_mesh
from refine_skin import attribute
from socket_caps import cover_components, sealed_surface


def restore(archive, rig, out):
    points, normals, texcoords, corners, paint = read_mesh(archive)
    points[:,1] -= points[:,1].min()
    raw = rig.read_bytes()
    size, = struct.unpack_from('<I',raw,12)
    doc = json.loads(raw[20:20+size])
    binary = raw[28+size:]
    chunks = bytearray()
    views = []
    accessors = []
    def view(data):
        chunks.extend(bytes(-len(chunks)%4))
        views.append(dict(buffer=0,byteOffset=len(chunks),byteLength=len(data)))
        chunks.extend(data)
        return len(views)-1
    def accessor(values, fmt, kind, component, bounds=False, normalized=False):
        values = np.ascontiguousarray(values,dtype=fmt)
        desc = dict(bufferView=view(values.tobytes()),type=kind,componentType=component,count=len(values))
        if normalized:
            desc['normalized']=True
        if bounds:
            desc.update(min=values.min(0).tolist(),max=values.max(0).tolist())
        accessors.append(desc)
        return len(accessors)-1
    parts=[]
    seeds=[]
    owners=[]
    for m,mesh in enumerate(doc['meshes']):
        p=mesh['primitives'][0]
        pos,nor,uv,joints,weights=[attribute(doc,binary,p['attributes'][k]) for k in
                                  ('POSITION','NORMAL','TEXCOORD_0','JOINTS_0','WEIGHTS_0')]
        idx=attribute(doc,binary,p['indices']).reshape(-1,3)
        # Machined joint covers have a constant atlas swatch per triangle.
        covers=cover_components(pos,uv,idx)
        skin=idx[~covers]
        seeds.append(pos[skin].mean(1))
        owners.append(np.full(len(skin),m,'u1'))
        parts.append((pos,nor,uv,joints,weights,idx[covers],np.unique(skin)))
    tree=cKDTree(np.concatenate(seeds)); owner=np.concatenate(owners)
    faces=corners[:,0].reshape(-1,3)
    assignments=np.empty(len(faces),'u1')
    for start in range(0,len(faces),80000):
        end=min(start+80000,len(faces))
        _,near=tree.query(points[faces[start:end]].mean(1),workers=4)
        assignments[start:end]=owner[near]
    for skin in doc['skins']:
        matrix=attribute(doc,binary,skin['inverseBindMatrices'])
        skin['inverseBindMatrices']=accessor(matrix,'<f4','MAT4',5126)
    for m,(pos,nor,uv,joints,weights,collars,surface) in enumerate(parts):
        selected=corners.reshape(-1,3,3)[assignments==m].reshape(-1,3)
        unique,indices=np.unique(selected,axis=0,return_inverse=True)
        xyz=points[unique[:,0]]; normal=normals[unique[:,1]]; uv0=texcoords[unique[:,2]]
        # Search in position and UV together to distinguish contacting sleeves,
        # hair and skirt. Respect the donor's own module and normalized joint IDs.
        tree=cKDTree(np.column_stack((pos[surface],.18*uv[surface])))
        dist,near=tree.query(np.column_stack((xyz,.18*uv0)),k=3,workers=4)
        near=surface[near]; blend=1/np.maximum(dist,.0001)**2
        blend/=blend.sum(axis=1,keepdims=True)
        bone_count=len(doc['skins'][0]['joints'])
        j4=np.empty((len(xyz),4),'u1');w4=np.empty_like(j4)
        for start in range(0,len(xyz),50000):
            sel=slice(start,start+50000);neighbors=near[sel];rows=len(neighbors)
            accum=np.zeros((rows,bone_count),'f4')
            np.add.at(accum,(np.arange(rows)[:,None,None],joints[neighbors]),weights[neighbors]*blend[sel,:,None])
            j=np.argsort(-accum,axis=1)[:,:4];w=np.take_along_axis(accum,j,axis=1)
            w=np.rint(255*w/w.sum(axis=1,keepdims=True)).astype('i4')
            w[:,0]+=255-w.sum(1);j4[sel]=j;w4[sel]=w
        cap,cap_idx=np.unique(collars,return_inverse=True)
        joined=np.r_[indices.ravel(),len(xyz)+cap_idx.ravel()]
        streams=[np.concatenate((hi,lo[cap])) for hi,lo in
                 [(xyz,pos),(normal,nor),(uv0,uv),(j4,joints),(w4,weights)]]
        # Use a dark hardware texel from the existing shoulder and hip covers.
        swatch=uv[collars[0,0]]
        streams,joined=sealed_surface(streams,joined,swatch)
        pos0,n0,t0,j0,w0=streams
        attributes=dict(POSITION=accessor(pos0,'<f4','VEC3',5126,bounds=True),
                        NORMAL=accessor(n0,'<f4','VEC3',5126),
                        TEXCOORD_0=accessor(t0,'<f4','VEC2',5126),
                        JOINTS_0=accessor(j0,'u1','VEC4',5121),
                        WEIGHTS_0=accessor(w0,'u1','VEC4',5121,normalized=True))
        doc['meshes'][m]['primitives']=[dict(attributes=attributes,indices=accessor(joined,'<u4','SCALAR',5125),material=0)]
        print(m,len(joined)//3,len(xyz),flush=True)
    doc['images']=[dict(mimeType='image/png',bufferView=view(paint))]
    chunks.extend(bytes(-len(chunks)%4))
    doc.update(bufferViews=views,accessors=accessors,buffers=[dict(byteLength=len(chunks))])
    head=json.dumps(doc,separators=(',',':')).encode();head+=b' '*(-len(head)%4)
    with out.open('wb') as f:
        f.write(struct.pack('<4sIII4s',b'glTF',2,28+len(head)+len(chunks),len(head),b'JSON'))
        f.write(head);f.write(struct.pack('<I4s',len(chunks),b'BIN\0'));f.write(chunks)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ('archive','rig','out'):
        parser.add_argument(name,type=Path)
    args=parser.parse_args()
    # A raw FBX traversal revisits the same skin vertices across many batches.
    # Restore locality without simplification or attribute quantization.
    tool=Path(__file__).resolve().parents[1]/'node_modules/.bin/gltfpack'
    with tempfile.TemporaryDirectory(dir=args.out.parent) as directory:
        raw=Path(directory)/'surface.glb'
        packed=Path(directory)/'chloe.glb'
        restore(args.archive,args.rig,raw)
        subprocess.run([str(tool),'-i',str(raw),'-o',str(packed),'-kn','-noq','-sp','-ac'],check=True)
        packed.replace(args.out)
