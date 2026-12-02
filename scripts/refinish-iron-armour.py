"""Machine the near Iron Angel optical assembly to the measured head socket.

An extra UV outside the original transformed [0,1] atlas identifies the lens in
the existing armour shader. The distant mesh keeps the original draw and indices.
"""
import argparse
import json
import os
from pathlib import Path
import struct
import tempfile
import numpy as np


def finish(path):
    state=path.stat(); raw=path.read_bytes();end=20+struct.unpack_from('<I',raw,12)[0]
    doc=json.loads(raw[20:end]);blob=bytearray(raw[end+8:])
    if doc['asset'].get('extras',{}).get('machinedOpticV2'):return
    pr=doc['meshes'][0]['primitives'][0]; attrs=pr['attributes']
    head=next(i for i,j in enumerate(doc['skins'][0]['joints']) if doc['nodes'][j].get('name')=='Head')
    radius=np.array([0,.008,.016,.020,.0225,.0245,.0275,.0305,.035,.0392,.042])
    depth=np.array([.1450,.1447,.1438,.1415,.1389,.1400,.1410,.1402,.1387,.1354,.127])
    slope=np.gradient(depth,radius)
    count=96
    positions=[];normals=[]
    for r,z,dz in zip(radius,depth,slope):
        for step in range(count if r else 1):
            angle=2*np.pi*step/count;cs=np.cos(angle);sn=np.sin(angle)
            positions.append((r*cs,1.785+r*sn,z))
            n=np.array((-dz*cs,-dz*sn,1));normals.append(n/np.linalg.norm(n))
    n=len(positions)
    arrays={'POSITION':np.array(positions,dtype='<f4'),'NORMAL':np.int8(np.rint(np.array(normals)*127)),
            'TEXCOORD_0':np.full((n,2),65535,dtype='<u2'),
            'JOINTS_0':np.tile(np.uint8([head,0,0,0]),(n,1)),
            'WEIGHTS_0':np.tile(np.uint8([255,0,0,0]),(n,1))}
    start=doc['accessors'][attrs['POSITION']]['count'];tri=[]
    for j in range(count):tri.extend([start,start+1+j,start+1+(j+1)%count])
    for i in range(len(radius)-2):
        for j in range(count):
            a=start+1+i*count+j;b=start+1+i*count+(j+1)%count
            tri.extend([a,a+count,b+count,a,b+count,b])
    if max(tri)>65535:raise ValueError('The machined optic exceeds the 16-bit near primitive')
    arrays['indices']=np.array(tri,dtype='<u2').reshape(-1,1)
    # Accessors in this GLB have separate views; preserve all existing bytes,
    # stride padding and distant buffers when appending to the near primitive.
    for key,i in {**attrs,'indices':pr['indices']}.items():
        data=arrays[key];a=doc['accessors'][i];view=doc['bufferViews'][a['bufferView']]
        stride=view.get('byteStride',data.shape[1]*data.itemsize)
        off=view.get('byteOffset',0);old=bytes(blob[off:off+view['byteLength']])
        assert a.get('byteOffset',0)==0 and len(old)==a['count']*stride
        padded=np.zeros((len(data),stride),np.uint8);padded[:,:data.shape[1]*data.itemsize]=data.view(np.uint8).reshape(len(data),-1)
        blob.extend(bytes((-len(blob))%4));view['byteOffset']=len(blob);blob.extend(old);blob.extend(padded.tobytes())
        view['byteLength']=len(old)+padded.nbytes;a['count']+=len(data)
        for field,fn in [('min',np.minimum),('max',np.maximum)]:
            if field in a:a[field]=fn(a[field],getattr(data,field)(axis=0)).tolist()
    # Remove superseded stream storage. Keep the original view indices used by
    # the far mesh, inverse bind matrices, images and packed material maps.
    packed=bytearray()
    for view in doc['bufferViews']:
        old_offset=view.get('byteOffset',0)
        packed.extend(bytes((-len(packed))%4))
        view['byteOffset']=len(packed)
        packed.extend(blob[old_offset:old_offset+view['byteLength']])
    blob=packed
    blob.extend(bytes((-len(blob))%4));doc['buffers'][0]['byteLength']=len(blob)
    doc['asset'].setdefault('extras',{})['machinedOpticV2']={'segments':count,'triangles':len(tri)//3}
    j=json.dumps(doc,separators=(',',':')).encode();j+=b' '*((-len(j))%4)
    data=struct.pack('<4sIIII',b'glTF',2,len(j)+len(blob)+28,len(j),0x4e4f534a)+j+struct.pack('<II',len(blob),0x004e4942)+blob
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:f.write(data)
    current=path.stat()
    if (state.st_ino,state.st_mtime_ns)!=(current.st_ino,current.st_mtime_ns):
        Path(f.name).unlink()
        raise RuntimeError('Concurrent armour edit')
    os.chmod(f.name,state.st_mode & 0o777);os.replace(f.name,path)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('model',type=Path);finish(p.parse_args().model)
