"""Extract triangle corners from binary FBX 7400 Meshy texture exports."""
import io
import struct
import zlib
from zipfile import ZipFile
import numpy as np


def read_mesh(archive):
    with ZipFile(archive) as bundle:
        f = io.BytesIO(bundle.read(next(n for n in bundle.namelist() if n.endswith('.fbx'))))
        paint = bundle.read(next(n for n in bundle.namelist() if n.endswith('texture.png')))
    if not f.read(23).startswith(b'Kaydara FBX Binary') or struct.unpack('<I', f.read(4))[0] != 7400:
        raise ValueError('Expected binary FBX 7400')
    def prop():
        kind = f.read(1)
        if kind in (b'S', b'R'):
            size, = struct.unpack('<I', f.read(4))
            return f.read(size)
        if kind in (b'd', b'f', b'l', b'i', b'b', b'c'):
            n, compressed, size = struct.unpack('<III', f.read(12))
            data = f.read(size)
            return np.frombuffer(zlib.decompress(data) if compressed else data,
                                 {b'd':'<f8', b'f':'<f4', b'l':'<i8', b'i':'<i4', b'b':'u1', b'c':'u1'}[kind], n)
        fmt = {b'Y':'<h', b'C':'?', b'I':'<i', b'F':'<f', b'D':'<d', b'L':'<q'}[kind]
        return struct.unpack(fmt, f.read(struct.calcsize(fmt)))[0]
    def node():
        end, count, _, length = struct.unpack('<IIIB', f.read(13))
        if not end:
            return None
        key = f.read(length).decode()
        values = [prop() for _ in range(count)]
        children = {}
        while f.tell() < end:
            child = node()
            if child:
                name, value = child
                children.setdefault(name, []).append(value)
        return key, (values, children)
    while item := node():
        if item[0] == 'Objects':
            break
    geometries = item[1][1]['Geometry']
    if len(geometries) != 1:
        raise ValueError('Expected one source mesh')
    mesh = geometries[0][1]
    def array(parent, key):
        return parent[key][0][0][0]
    indices = array(mesh, 'PolygonVertexIndex').reshape(-1, 3)
    if not ((indices[:,:2]>=0).all() and (indices[:,2]<0).all()):
        raise ValueError('Expected triangulated source')
    normal = mesh['LayerElementNormal'][0][1]
    tex = mesh['LayerElementUV'][0][1]
    corners = np.column_stack((np.where(indices<0, ~indices, indices).ravel(),
                               array(normal,'NormalsIndex'), array(tex,'UVIndex')))
    def oriented(values):
        p = values.reshape(-1,3)[:,[0,2,1]].astype('f4')
        p[:,2] *= -1
        return p
    uv = array(tex, 'UV').reshape(-1, 2).astype('f4')
    uv[:,1] = 1 - uv[:,1]
    return oriented(array(mesh,'Vertices')), oriented(array(normal,'Normals')), uv, corners, paint
