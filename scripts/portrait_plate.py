"""Project and embed a depth-masked face and hair painting in the rig's bind frame."""
import json
import struct
import subprocess
from pathlib import Path

import cv2
import numpy as np
from refine_skin import attribute

ROOT = Path(__file__).resolve().parents[1]
# The wider bind chart retains the original eye texel density (4/3 texels per unit).
WIDTH, HEIGHT = 1536, 1152
LEFT, TOP = -192, -231
SPAN_X, SPAN_Y = 1152, 864
DENSITY = WIDTH / SPAN_X


def read_glb(path):
    blob = path.read_bytes()
    size, = struct.unpack_from('<I', blob, 12)
    return json.loads(blob[20:20 + size]), blob[28 + size:]


def project(doc, binary, base, fighter="suzune"):
    landmarks = subprocess.check_output(['node', '--input-type=module', '-e',
        "import {faceLandmarks} from './web/face-landmarks.js';console.log(JSON.stringify(faceLandmarks[process.argv[1]]))", fighter], cwd=ROOT)
    left, right, mouth = np.array(json.loads(landmarks)[:3])
    center = (left + right) / 2
    width = np.linalg.norm(right - center)
    across = (right - center) / width
    up = center - mouth
    up -= across * np.dot(across, up)
    height = np.linalg.norm(up)
    up /= height
    axes = np.stack([across / width, up / height, np.cross(across, up) / width]).T
    zbuf = np.full((HEIGHT, WIDTH), -1000, np.float32)
    coords = np.zeros((HEIGHT, WIDTH, 2), np.float32)
    for mesh in doc['meshes']:
        for prim in mesh['primitives']:
            pos = (attribute(doc, binary, prim['attributes']['POSITION']) - center) @ axes
            uv = attribute(doc, binary, prim['attributes']['TEXCOORD_0']) * base.shape[0] - .5
            faces = attribute(doc, binary, prim['indices']).reshape(-1, 3)
            xy = (np.stack((384 + 146 * pos[:, 0], 380 - 148 * pos[:, 1]), axis=1) - [LEFT, TOP] + .5) * DENSITY - .5
            a, b, c = xy[faces[:, 0]], xy[faces[:, 1]], xy[faces[:, 2]]
            lo = np.maximum(0, np.ceil(np.minimum(np.minimum(a, b), c))).astype('i4')
            hi = np.minimum([WIDTH - 1, HEIGHT - 1], np.floor(np.maximum(np.maximum(a, b), c))).astype('i4')
            det = (b[:, 0]-a[:, 0])*(c[:, 1]-a[:, 1]) - (b[:, 1]-a[:, 1])*(c[:, 0]-a[:, 0])
            visible = (hi >= lo).all(1) & (np.abs(det) > .0001) & (pos[faces, 2].max(1) > -1.5)
            for k in np.flatnonzero(visible):
                i, j, l = faces[k]
                x, y = lo[k]
                X, Y = hi[k] + 1
                dy, dx = np.ogrid[y:Y, x:X]
                dx, dy = dx - a[k, 0], dy - a[k, 1]
                s = (dx*(c[k,1]-a[k,1]) - dy*(c[k,0]-a[k,0])) / det[k]
                t = (dy*(b[k,0]-a[k,0]) - dx*(b[k,1]-a[k,1])) / det[k]
                z = pos[i,2] + s*(pos[j,2]-pos[i,2]) + t*(pos[l,2]-pos[i,2])
                depth = zbuf[y:Y,x:X]
                hit = (s >= 0) & (t >= 0) & (s+t <= 1) & (z > depth)
                depth[hit] = z[hit]
                coords[y:Y,x:X][hit] = uv[i]+s[hit,None]*(uv[j]-uv[i])+t[hit,None]*(uv[l]-uv[i])
    rgb = cv2.remap(base, coords, None, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    return rgb, zbuf


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def embed(path, image, output, fighter="suzune"):
    doc, data = read_glb(path)
    if len(doc['buffers']) != 1:
        raise ValueError('Bake the uncompressed authoring GLB')
    png = image.read_bytes()
    plate = doc['materials'][0].get('extras', {}).get('portraitPlateV1')
    if plate is None:
        data += bytes(-len(data) % 4)
        view_id = len(doc['bufferViews'])
        doc['bufferViews'].append({'buffer':0, 'byteOffset':len(data), 'byteLength':0})
        image_id, plate = len(doc['images']), len(doc['textures'])
        doc['images'].append({'bufferView':view_id, 'mimeType':'image/png', 'name':f'{fighter.capitalize()} portrait plate'})
        doc['textures'].append({'source':image_id})
        for material in doc['materials']:
            material.setdefault('extras', {})['portraitPlateV1'] = plate
    else:
        view_id = doc['images'][doc['textures'][plate]['source']]['bufferView']
    for material in doc['materials']:
        if fighter != 'suzune':
            material['extras']['portraitPlateFighter'] = fighter
        material['extras']['portraitPlateRect'] = [LEFT, TOP, SPAN_X, SPAN_Y]
    view = doc['bufferViews'][view_id]
    offset, length = view['byteOffset'], view['byteLength']
    end = offset + length + (-length % 4)
    padded = png + bytes(-len(png) % 4)
    data = data[:offset] + padded + data[end:]
    view['byteLength'] = len(png)
    for i, other in enumerate(doc['bufferViews']):
        if i != view_id and other.get('byteOffset',0) >= end:
            other['byteOffset'] += len(padded) - (end - offset)
    doc['buffers'][0]['byteLength'] = len(data)
    js = json.dumps(doc,separators=(',',':')).encode()
    js += b' ' * (-len(js) % 4)
    output.write_bytes(struct.pack('<4sIIII',b'glTF',2,28+len(js)+len(data),len(js),0x4e4f534a) + js +
                       struct.pack('<I4s',len(data),b'BIN\0') + data)
