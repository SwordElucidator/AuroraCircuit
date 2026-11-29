"""Bake four garment response weights from the shipped atlas and joint regions.

RGB+A encode metal, woven pile, smooth leather and sheer fabric. The mesh and
its skin are read-only. Run from the project root after replacing fighter art.
"""
import gzip
import io
import json
import struct
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


def ramp(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def bake(path):
    blob = path.read_bytes()
    size, = struct.unpack_from('<I', blob, 12)
    doc = json.loads(blob[20:20 + size])
    binary = memoryview(blob)[28 + size:]

    def view(i):
        desc = doc['bufferViews'][i]
        offset = desc.get('byteOffset', 0)
        return binary[offset:offset + desc['byteLength']]

    def attr(i):
        desc = doc['accessors'][i]
        dtype = {5126: '<f4', 5123: '<u2', 5121: 'u1'}[desc['componentType']]
        dim = {'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[desc['type']]
        stride = doc['bufferViews'][desc['bufferView']].get('byteStride', dim * np.dtype(dtype).itemsize)
        return np.ndarray((desc['count'], dim), dtype, view(desc['bufferView']),
                          desc.get('byteOffset', 0), (stride, np.dtype(dtype).itemsize))

    payload = bytearray(b'WRB1')
    cache = {}
    for m, mesh in enumerate(doc['meshes']):
        node = next(n for n in doc['nodes'] if n.get('mesh') == m)
        joints = [doc['nodes'][i].get('name', '').lower() for i in doc['skins'][node['skin']]['joints']]
        for j, primitive in enumerate(mesh['primitives']):
            mat = doc['materials'][primitive['material']]['pbrMetallicRoughness']
            texture = doc['textures'][mat['baseColorTexture']['index']]['source']
            if texture not in cache:
                surface = Image.open(io.BytesIO(view(doc['images'][texture]['bufferView']))).convert('RGB')
                cache[texture] = (np.asarray(surface), np.asarray(surface.filter(ImageFilter.GaussianBlur(7))))
            atlas, blurred = cache[texture]
            a = primitive['attributes']
            uv = np.clip(attr(a['TEXCOORD_0']).astype('f8') % 1, 0, 1-1e-12)
            x = (uv[:, 0] * atlas.shape[1]).astype(int)
            y = (uv[:, 1] * atlas.shape[0]).astype(int)
            rgb = atlas[y, x].astype('f4') / 255
            edge = np.abs(rgb - blurred[y, x] / 255).max(axis=1)
            r, g, b = rgb.T
            peak, chroma = rgb.max(axis=1), np.ptp(rgb, axis=1)
            indices, weights = attr(a['JOINTS_0']), attr(a['WEIGHTS_0'])
            joint = indices[np.arange(len(indices)), weights.argmax(axis=1)]
            def region(*tokens):
                return np.array([any(t in name for t in tokens) for name in joints])[joint]
            body = ~region('head', 'neck', 'hand', 'finger')
            boot, leg = region('foot'), region('leg')
            # An achromatic embroidered fold is still cloth. Silver is opt-in
            # within known hardware, in metres in Kaiden's rest pose.
            silver = np.zeros_like(peak)
            if path.stem == 'dual_k':
                px, py, pz = attr(a['POSITION']).T
                buckle = (np.abs(px) < .05) & (pz > .07) & (
                    (np.abs(py-1.396) < .025) | (np.abs(py-1.08) < .027))
                silver = buckle * (1-ramp(chroma,.06,.16)) * ramp(peak,.28,.67)
            # Reserve brass for ochre trim with green between red and blue.
            # Warm pale fabric and pink skin have little green-blue separation.
            brass = ramp(r-b,.18,.38) * ramp(g-b,.075,.21) * ramp(r-g,.035,.14)
            metal = np.maximum(brass, silver) * body
            cloth = body * (1-metal)
            dark = 1-ramp(peak,.38,.67)
            leather = cloth * dark * np.where(boot, .85, .13*ramp(edge,.05,.19))
            stocking = (cloth-leather) * dark * leg * (1-ramp(edge,.045,.19))
            velvet = cloth - leather - stocking
            if path.stem == 'sylvie':
                orm = mat['metallicRoughnessTexture']['index']
                image = doc['images'][doc['textures'][orm]['source']]
                linear = np.asarray(Image.open(io.BytesIO(view(image['bufferView']))))[y,x]/255
                rough, metallic = linear[:,1], linear[:,2]
                px,py,pz = attr(a['POSITION']).T
                skin = ramp(r-g,.055,.145)*ramp(r,.40,.70)*(1-ramp(g-b,.14,.24))
                metal = ramp(metallic,.20,.79)*(1-.3*rough)
                cloth = (1-metal)*(1-skin)*body
                leather = cloth*np.where(boot | (leg & (py<.52)),.8,.32*(1-ramp(peak,.24,.52)))
                stocking = (cloth-leather)*region('hips')*(1-ramp(py,.98,1.15))*(.17+.65*(1-rough))
                velvet = np.maximum(0,cloth-leather-stocking)*(.6+.4*rough)
            if path.stem == 'noel':
                island=np.frombuffer(view(primitive['extras']['sourceIslandBuffer']),'<u2')
                px,py,pz=attr(a['POSITION']).T
                metal=np.isin(island,[57,76,129,131,147,165,169,170,195]).astype(float)
                corset=(island==1)&region('spine')&(py>1.045+.16*abs(px))&(py<1.188-.08*abs(px))&(abs(px)<.165)
                leather=np.where(region('foot','toe'),1.,np.where(corset,.87,0))
                stocking=region('leg')*(py<.77)*(1-leather)
                velvet=(1-metal)*(1-leather)*(1-stocking)*body
            packed = np.rint(np.stack([metal,velvet,leather,stocking],axis=1)*255).astype('u1')
            payload.extend(struct.pack('<HHI', m,j,len(packed)))
            payload.extend(packed.tobytes())
    path.with_suffix('.weave').write_bytes(gzip.compress(bytes(payload), compresslevel=7, mtime=0))


if __name__ == '__main__':
    for lod in sorted(Path('assets/fighters').glob('*.lod')):
        bake(lod.with_suffix('.glb'))
    subprocess.run(["node", "scripts/bake-small-seat.mjs"], check=True)
