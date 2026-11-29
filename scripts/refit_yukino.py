"""Refit Yukino's long hair in the metre-scale bind pose, before mesh simplification."""
import io

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from refine_skin import attribute, unit


def ramp(x, low, high):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t*t*(3 - 2*t)


def back_hair_mask(points, triangles):
    x, y, z = points.T
    # In the T-pose the hair and skirt overlap in projection. Below the shoulder
    # contact they are disconnected surfaces. Weld UV seams for this query only.
    free = y < 1.12
    cut = triangles[free[triangles].all(axis=1)]
    labels = np.arange(len(points))
    while True:
        old = labels.copy()
        lowest = old[cut].min(axis=1)
        for corner in cut.T:
            np.minimum.at(labels, corner, lowest)
        labels = labels[labels]
        if np.array_equal(old, labels):
            break
    body = labels == labels[y.argmin()]
    # The sleeve line is slightly oblique in this bind pose.
    mask = (1 - ramp(z - .055*x, .065, .125)) * (1 - ramp(y, 1.34, 1.41))
    mask[free] = (~body[free]) * ramp(y[free], .50, .65)
    # Blend through the fused nape/shoulder on the surface, keeping the air
    # gap between the sleeves and the free locks. Both ends of the band stay pinned.
    edges = triangles[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    edges = np.unique(np.sort(edges, axis=1), axis=0)
    a, b = edges.T
    src, dst = np.r_[a, b], np.r_[b, a]
    band = (y[src] > 1.095) & (y[src] < 1.35)
    src, dst = src[band], dst[band]
    weights = 1 / np.maximum(.002, np.linalg.norm(points[src] - points[dst], axis=1))
    total = np.bincount(src, weights, minlength=len(points))
    active = total > 0
    for _ in range(24):
        neighbours = np.bincount(src, weights * mask[dst], minlength=len(points))
        mask[active] = .4*mask[active] + .6*neighbours[active]/total[active]
    return mask


def drape(points, influence):
    x, y, z = points.T
    gather = influence * (1 - ramp(y, 1.02, 1.31))
    tips = influence * (1 - ramp(y, .78, 1.10))
    return np.column_stack((x*(1 - .42*gather), y + .06*tips,
                            z + (.045 - z)*.56*gather))


def clean_paint(doc, blob, uv, faces, hair, positions):
    material = doc['materials'][doc['meshes'][0]['primitives'][0]['material']]
    texture = material['pbrMetallicRoughness']['baseColorTexture']['index']
    image = doc['images'][doc['textures'][texture]['source']]
    view = doc['bufferViews'][image['bufferView']]
    start = view.get('byteOffset', 0)
    source = Image.open(io.BytesIO(blob[start:start + view['byteLength']])).convert('RGB')
    # Assign UV islands from mesh ownership. The headband and face share this
    # atlas with the pale locks. Protect their texels, including at mip borders.
    islands = Image.new('L', source.size)
    draw = ImageDraw.Draw(islands)
    hair_faces = (hair[faces].min(axis=1) > .75) & (positions[faces, 1].max(axis=1) < 1.29)
    x, y, z = positions[faces].mean(axis=1).T
    skirt = (~hair_faces) & (y > .67) & (y < .98) & (abs(x) < .225) & (z < .19)
    coords = (uv*np.array(source.size)).astype(int)
    for mask, label in ((hair_faces, 2), (skirt, 1), (~(hair_faces | skirt), 3)):
        for triangle in coords[faces[mask]].reshape(-1, 6).tolist():
            draw.polygon(triangle, fill=label)
    owner = np.asarray(islands)
    def area(label):
        inside = owner == label
        gutter = Image.fromarray(inside.astype('uint8')*255).filter(ImageFilter.MaxFilter(7))
        return inside | ((owner == 0) & (np.asarray(gutter) > 0))

    pixels = np.array(source)
    locks = area(2)
    rgb = pixels[locks].astype(float)
    # Keep the painted strand values. Pull the cyan/pink scan spill and
    # near-black crumbs toward the blue-silver already on the healthy tips.
    value = rgb @ np.array([.24, .64, .12])
    silver = np.maximum(value, 70 + .52*value)[:, None] + [-4, 1, 7]
    blend = .27 + .65*ramp(np.ptp(rgb, axis=1), 15, 47)
    blend = np.maximum(blend, .83*(1 - ramp(value, 45, 120)))
    pixels[locks] = np.clip(rgb + blend[:, None]*(silver - rgb), 0, 255).round()

    cloth = area(1)
    rgb = pixels[cloth].astype(float)
    r, g, b = rgb.T
    spill = ramp(g - r, 16, 31) * (1 - ramp(b - g, 2, 17))
    navy = np.column_stack((.79*r, .81*g, np.maximum(b, g + 15)))
    pixels[cloth] = np.clip(rgb + spill[:, None]*(navy - rgb), 0, 255).round()

    stream = io.BytesIO()
    Image.fromarray(pixels).save(stream, 'PNG')
    painted = stream.getvalue()
    padding = -len(blob) % 4
    view.update(byteOffset=len(blob) + padding, byteLength=len(painted))
    image['mimeType'] = 'image/png'
    return blob + b'\0'*padding + painted


def refit_yukino(doc, blob):
    primitive = doc['meshes'][0]['primitives'][0]
    access = primitive['attributes']
    pos = attribute(doc, blob, access['POSITION'])
    faces = attribute(doc, blob, primitive['indices']).reshape(-1, 3)
    points, weld = np.unique(pos, axis=0, return_inverse=True)
    weld = weld.reshape(-1)
    hair = back_hair_mask(points, weld[faces])[weld]
    ids = np.flatnonzero(hair > .0001)

    joints = attribute(doc, blob, access['JOINTS_0'])
    weights = attribute(doc, blob, access['WEIGHTS_0'])
    names = [doc['nodes'][node]['name'] for node in doc['skins'][0]['joints']]
    # The source assigns opposite sets of locks to the arms. The roots follow
    # the head and the free length rests against the upper back as the arms swing.
    mix = np.zeros((len(ids), len(names)))
    np.add.at(mix, (np.arange(len(ids))[:, None], joints[ids]), weights[ids]*(1 - hair[ids, None]))
    head = .20 + .80*ramp(pos[ids, 1], 1.05, 1.34)
    mix[:, names.index('Head')] += head*hair[ids]
    mix[:, names.index('Spine')] += (1 - head)*hair[ids]
    strongest = np.argsort(-mix, axis=1, kind='stable')[:, :4]
    assigned = np.take_along_axis(mix, strongest, axis=1)
    joints[ids] = strongest
    weights[ids] = assigned / assigned.sum(axis=1, keepdims=True)

    original = pos.astype(np.float64)
    section = original[ids]
    influence = hair[ids]
    delta = .0001
    jacobian = np.stack([(drape(section + d, influence) - drape(section - d, influence))/(2*delta)
                         for d in np.eye(3)*delta], axis=-1)
    normals = attribute(doc, blob, access['NORMAL'])
    normals[ids] = unit(np.linalg.solve(jacobian.transpose(0, 2, 1), normals[ids, :, None])[..., 0])
    pos[ids] = drape(section, influence)
    # The native FBX has a few fused skirt/hair islands. Remove residual arm
    # weights there, including a soft band outside the free length of the locks.
    x,y,z=pos.T
    rear=(1-ramp(z,-.035,-.010))*ramp(y,.74,.80)*(1-ramp(y,1.09,1.16))
    arm=np.array([any(token in name for token in ('Shoulder','Arm','Hand','Finger')) for name in names])
    residual=rear[:,None]*arm[joints]*weights
    affected=np.flatnonzero(residual.sum(axis=1)>0)
    if len(affected):
        corrected=np.zeros((len(affected),len(names)))
        np.add.at(corrected,(np.arange(len(affected))[:,None],joints[affected]),weights[affected]-residual[affected])
        corrected[:,names.index('Spine')]+=residual[affected].sum(axis=1)
        top=np.argsort(-corrected,axis=1,kind='stable')[:,:4]
        values=np.take_along_axis(corrected,top,axis=1)
        joints[affected]=top
        weights[affected]=values/values.sum(axis=1,keepdims=True)
    doc['accessors'][access['POSITION']].update(min=pos.min(axis=0).tolist(), max=pos.max(axis=0).tolist())
    return clean_paint(doc, blob, attribute(doc, blob, access['TEXCOORD_0']), faces, hair, original)
