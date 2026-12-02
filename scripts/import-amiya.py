"""Build Amiya's portrait and battle tiers from the Meshy V2 source archive."""
import argparse
import importlib
import io
import json
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra

from meshy_fbx import read_mesh
from replacement_tpose import fit_skeleton

model = importlib.import_module("remodel-originals")
ROOT = Path(__file__).resolve().parents[1]
PACKAGE = ROOT / "assets/packages/arknights/fighters/ak_amiya"
# High and standard portrait, followed by nested combat index streams.
TARGETS = [900000, 565000, 55000, 34000, 21000, 14000, 9000, 6500]


def smooth(value, low, high):
    t = np.clip((value-low)/(high-low), 0, 1)
    return t*t*(3-2*t)


def shape_hand(points):
    """Taper the native palm and fingers in bind space, including their rings."""
    x, y, z = points.T
    side = np.sign(x)
    x = abs(x)
    depth = -y
    weight = smooth(depth, .018, .060)*smooth(x,.322,.354)*smooth(z,-.014,.002)
    weight *= 1-smooth(depth,.154,.169)
    palm_x = .362 + .48*np.maximum(0,depth-.016)
    palm_z = .048 + .040*depth
    # Measured centres and slopes of four fingers at the 126 mm cross-section.
    centers = np.array([[.391,.030],[.412,.043],[.426,.057],[.451,.075]])
    slopes = np.array([[.045,.22],[.22,.18],[.28,.21],[.48,.07]])
    axes = centers + (depth[:,None,None]-.126)*slopes
    cross = np.stack((x,z),axis=1)
    distances = ((cross[:,None,:]-axes)**2).sum(axis=2)
    mix = np.exp(-(distances-distances.min(axis=1)[:,None])/(2*.006**2))
    finger = (axes*mix[:,:,None]).sum(axis=1)/mix.sum(axis=1)[:,None]
    # The thumb branches earlier and crosses the palm plane at a different angle.
    thumb = smooth(z,.081,.097)*(1-smooth(depth,.086,.098))
    thumb_axis = np.stack((.407+.65*(depth-.070),.110+.82*(depth-.070)),axis=1)
    finger = finger*(1-thumb[:,None]) + thumb_axis*thumb[:,None]
    taper = np.maximum(smooth(depth,.077,.100),thumb*smooth(depth,.047,.066))
    cross -= weight[:,None]*((cross-np.stack((palm_x,palm_z),axis=1))*[.15,.13]
                              + .25*taper[:,None]*(cross-finger))
    return np.stack((side*cross[:,0],y,cross[:,1]),axis=1)


def apply_sculpt(p, normals, vertices, shape):
    original = p[vertices].astype('f8')
    shaped = shape(original)
    # Transport the native split normals through the same local deformation.
    gradients = []
    for axis in np.eye(3)*.00004:
        gradients.append((shape(original+axis)-shape(original-axis))/.00008)
    dx,dy,dz = gradients
    n = normals[vertices]
    transformed = np.cross(dy,dz)*n[:,0:1]+np.cross(dz,dx)*n[:,1:2]+np.cross(dx,dy)*n[:,2:3]
    normals[vertices] = transformed/np.maximum(np.linalg.norm(transformed,axis=1,keepdims=True),1e-12)
    p[vertices] = shaped
    return vertices[np.linalg.norm(original-shaped,axis=1)>1e-7]


def refine_forearms(p, normals, sleeves):
    """Narrow both sleeve cross-sections around the original wrist–elbow axis."""
    targets = pivots()
    wrist = np.array(targets['LeftHand'])
    axis = targets['LeftForeArm'] - wrist
    along = axis / np.dot(axis,axis)

    def coordinates(points):
        offset = points.copy()
        offset[:,0] = abs(offset[:,0])
        offset -= wrist
        return offset, offset @ along

    def shape(points):
        offset,t = coordinates(points)
        # Keep the cuff slightly flared. Ease back into the upper sleeve just
        # past the elbow and into the exposed wrist before the finger rings.
        cuff = smooth(t,-.15,.10)
        middle = smooth(t,.05,.36)
        shrink = (.055+.065*middle)*cuff*(1-smooth(t,.72,1.18))
        shrink *= smooth(points[:,1],-.055,-.027)
        radial = offset - t[:,None]*axis
        radial[:,0] *= np.sign(points[:,0])
        return points - shrink[:,None]*radial

    vertices = np.flatnonzero(sleeves & (p[:,1]>-.055))
    _,t = coordinates(p[vertices].astype('f8'))
    return apply_sculpt(p,normals,vertices[(t>-.15)&(t<1.18)],shape)


def limb_islands(p, triangles, region, seeds):
    # Weld UV seams for classification only.
    cut = triangles[region[triangles].all(axis=1)]
    vertices, corners = np.unique(cut, return_inverse=True)
    points, inverse = np.unique(p[vertices], axis=0, return_inverse=True)
    faces = inverse[corners.reshape(-1, 3)]
    edges = coo_matrix((np.ones(faces.size, 'u1'),
                        (faces.ravel(), faces[:, [1, 2, 0]].ravel())),
                       shape=(len(points), len(points)))
    _, labels = connected_components(edges, directed=False)
    limbs = np.unique(labels[inverse[seeds[vertices]]])
    if len(limbs) != 2:
        raise ValueError("Expected separate left and right limb islands")
    result = np.zeros(len(p), dtype=bool)
    result[vertices] = np.isin(labels[inverse], limbs)
    return result


def bind_weights(p, triangles, names):
    x, y, z = p.T
    a = abs(x)
    shoulder = .40*np.maximum(.38-y, 0)
    arm = smooth(a, .119+shoulder, .185+shoulder)*(1-smooth(y,.38,.48))*smooth(y,-.24,-.19)
    # The loose locks descend behind the sleeves. The exposed fingers are
    # lateral to the coat and must follow the wrist all the way to the tips.
    hand = smooth(a,.304,.342)*smooth(y,-.23,-.18)*(1-smooth(y,-.03,.07))
    arm = np.maximum(arm,hand)
    back_hair = (1-smooth(z,-.105,-.065))*smooth(y,-.035,.055)*smooth(a,.18,.26)
    arm *= 1-back_hair
    # Sleeves, hanging hair and coat panels overlap in the rest pose. Trace
    # the sleeve out from the fingertips before blending its welded armpit.
    sleeve = limb_islands(p, triangles, (a>.25-.25*y)&(y>-.175)&(y<.28)&(z>-.115),
                           (a>.40)&(y<-.105)&(y>-.145)&(z>.025)&(z<.080))
    nearby = (a>.10)&(y>-.245)&(y<.36)
    cut = triangles[nearby[triangles].all(axis=1)]
    vertices, corners = np.unique(cut,return_inverse=True)
    xyz, inverse = np.unique(p[vertices],axis=0,return_inverse=True)
    faces = inverse[corners.reshape(-1,3)]
    edges = np.sort(np.stack((faces.ravel(),faces[:,[1,2,0]].ravel()),axis=1),axis=1)
    edges = np.unique(edges,axis=0)
    lengths = np.linalg.norm(xyz[edges[:,0]]-xyz[edges[:,1]],axis=1)
    graph = coo_matrix((lengths,(edges[:,0],edges[:,1])),shape=(len(xyz),len(xyz))).tocsr()
    inside = np.zeros(len(xyz),bool)
    inside[inverse[sleeve[vertices]]] = True
    boundary = edges[inside[edges[:,0]] != inside[edges[:,1]]].ravel()
    distance = dijkstra(graph,directed=False,indices=np.unique(boundary[inside[boundary]]),
                        min_only=True,limit=.056)
    sleeve_weight = sleeve.astype('f4')
    sleeve_weight[vertices] = np.where(inside,1,1-smooth(distance,.002,.056))[inverse]
    join = smooth(y,.16,.28)
    arm = (1-join)*sleeve_weight+join*arm
    leg = (1-smooth(y,-.18,.025))*(1-smooth(abs(a-.114),.071,.125))*(1-(1-smooth(z,-.07,-.015))*smooth(y,-.51,-.35))
    hem = 1-smooth(y,-.25,-.185)
    boots = limb_islands(p,triangles,y<-.18,y<-.90)
    # The sides of the coat follow the pelvis with a little upper-thigh drag.
    cloth_drag = .14*smooth(a,.05,.18)
    leg = (1-hem)*leg + hem*np.where(boots, 1, cloth_drag)
    body = np.maximum(0,1-arm-leg)
    head = smooth(y,.435,.505)
    weights = np.zeros((len(p),len(names)), 'f4')

    def add(name, value):
        weights[:, names.index(name)] += value

    add('Head',body*head)
    body *= 1-head
    for name, low, high in [('Spine01',.20,.33),('Spine',.01,.17)]:
        part = body*smooth(y,low,high)
        add(name,part)
        body -= part
    add('Hips',body)
    for label, side in [('Right',x<0),('Left',x>=0)]:
        hand = 1-smooth(y,-.055,.012)
        elbow = 1-smooth(y,.115,.215)
        shin = (1-smooth(y,-.54,-.41)) * (1-hem*(~boots))
        foot = 1-smooth(y,-.87,-.80)
        for joint, weight in [('Hand',arm*hand),('ForeArm',arm*(1-hand)*elbow),
                              ('Arm',arm*(1-hand)*(1-elbow)),('UpLeg',leg*(1-shin)),
                              ('Leg',leg*shin*(1-foot)),('Foot',leg*shin*foot)]:
            add(label+joint,side*weight)
    joints = np.argsort(-weights, axis=1)[:,:4]
    values = np.take_along_axis(weights,joints,axis=1)
    return joints, values/values.sum(1)[:,None], sleeve


def pivots():
    target = {'Hips':(0,-.035,0),'Spine':(0,.105,-.006),'Spine01':(0,.28,-.012),'Head':(0,.477,-.010)}
    for side, sign in [('Right',-1),('Left',1)]:
        for name,x,y,z in [('Arm',.163,.379,-.018),('ForeArm',.275,.159,-.005),('Hand',.356,-.014,.046),
                           ('UpLeg',.091,-.073,0),('Leg',.118,-.475,-.015),('Foot',.123,-.847,-.039)]:
            target[side+name] = (sign*x,y,z)
    return target


def build(archive, destination, work):
    with ZipFile(archive) as bundle:
        fbx = next(f for f in bundle.infolist() if f.filename.endswith('.fbx'))
        atlas = next(f for f in bundle.infolist() if f.filename.endswith('_texture.png'))
    # Both revisions use the same internal filenames, with different faces and UVs.
    if (fbx.CRC, atlas.CRC) != (0x1b1a0ac1, 0x04e03690):
        raise ValueError("Expected Amiya V2 geometry and its matching diffuse atlas")
    p,n,uv,c,paint = read_mesh(archive)
    # Each FBX corner independently addresses position, normal and UV.
    key_parts = c.astype('u8')
    keys = (key_parts[:,0]*len(n)+key_parts[:,1])*len(uv)+key_parts[:,2]
    _, unique, triangles = np.unique(keys,return_index=True,return_inverse=True)
    corners = c[unique]
    p,n,uv = p[corners[:,0]],n[corners[:,1]],uv[corners[:,2]]
    tri = triangles.astype('<u4').reshape(-1,3)
    head_patch = (p[tri,1]>.46).any(axis=1)
    fingers = (abs(p[:,0])>.337)&(p[:,1]<-.056)&(p[:,1]>-.16)&(p[:,2]>-.012)
    hand_patch = fingers[tri].any(axis=1)
    patch = head_patch | hand_patch
    x,y,z = p.T
    hand = (abs(x)>.322)&(y<-.018)&(y>-.169)&(z>-.014)
    hand_edits = apply_sculpt(p,n,np.flatnonzero(hand),shape_hand)
    tri[patch].tofile(work/'patch.bin')
    tri[~patch].tofile(work/'body.bin')
    tri.tofile(work/'indices.bin')
    p.tofile(work/'pos.bin')
    doc, raw = model.glb(ROOT/'assets/packages/base/fighters/rin/models/standard/rin.glb')
    raw = bytearray(raw)
    origin = np.array([0,-p[:,1].min(),0],'f4')
    joints,weights,sleeves = bind_weights(p,tri,[doc['nodes'][i]['name'] for i in doc['skins'][0]['joints']])
    features = np.zeros((len(p),10),'f4')
    features[:,:3],features[:,3:5] = n,uv
    features[:,5] = (np.sin(joints*2.4)*weights).sum(1)
    features[:,6] = (np.cos(joints*2.4)*weights).sum(1)
    features.tofile(work/'features.bin')
    np.zeros(len(p),'u1').tofile(work/'anchors.bin')
    subprocess.run(['node',ROOT/'scripts/remodel-indices.mjs',work,json.dumps(TARGETS),'portrait-patch'],check=True)
    levels = [np.fromfile(work/f'level-{i}.bin','<u4') for i in range(len(TARGETS))]
    # Share the same silhouette edit across the existing portrait and combat
    # vertex pools. The sculpt does not require a new bind or new LOD indices.
    forearm_edits = refine_forearms(p,n,sleeves)
    sculpted = int(np.union1d(hand_edits,forearm_edits).size)
    # Paint expresses which points may receive face lighting. Leave the brown
    # fringe, back of the skull and the white shirt out of the skin channel.
    image = np.asarray(Image.open(io.BytesIO(paint)).convert('RGB'))
    texel = np.clip(uv*image.shape[1::-1],0,np.array(image.shape[1::-1])-1).astype(int)
    r,g,b = image[texel[:,1],texel[:,0]].astype('f4').T
    x,y,z = p.T
    face = (abs(x)<.096)&(y>.475)&(y<.654)&(z>.014)
    skin = smooth(r,153,211)*smooth(g,108,156)*smooth(r-b,7,24)
    # The eyelid shader uses the same eligibility channel as the complexion.
    # Dark lashes and turquoise irises still need the original painted lid.
    profile = json.loads(subprocess.check_output(
        ['node','--input-type=module','-e',
         "import {faceLandmarks} from './web/face-landmarks.js'; console.log(JSON.stringify(faceLandmarks.ak_amiya))"],
        cwd=ROOT))
    for eye in profile[:2]:
        ex,ey,ez = np.asarray(eye)-origin
        radial = ((x-ex)/.031)**2 + ((y-ey)/.024)**2
        eye = (1-smooth(radial,1.,1.6))*(1-smooth(abs(z-ez),.014,.023))
        skin = np.maximum(eye,skin)
    coverage = np.where(face,1+np.rint(254*skin),1).astype('u1')
    fit_skeleton(doc,raw,model.attr,'ak_amiya',{k:origin+v for k,v in pivots().items()})
    doc['nodes'][-1]['name']='Amiya'
    doc['materials'][0]['name']='RhodesIslandCoat'
    original = dict(archive=archive.name,fbx=Path(fbx.filename).name,fbxCrc32=f'{fbx.CRC:08x}',
                    diffuseCrc32=f'{atlas.CRC:08x}',originalTriangles=len(tri))
    attrs = dict(POSITION=p+origin,NORMAL=n,TEXCOORD_0=uv,WEIGHTS_0=weights,JOINTS_0=joints,coverage=coverage)
    for tier in ('standard','high'):
        writer = model.Writer(doc,raw)
        # Both use the native 4K atlas. 4:4:4 protects iris and lash colours.
        model.setup_textures(writer,doc,raw,paint,4096)
        counts = model.write_primitive(writer,0,0,attrs,levels,tier,[len(level)//3 for level in levels])
        prim = writer.doc['meshes'][0]['primitives'][0]
        portrait, *combat = model.TIERS[tier]
        pool = np.unique(levels[portrait])
        for entry, level in zip(prim['extras']['battleLodsV1'],combat):
            local = np.searchsorted(pool,levels[level])
            if not np.array_equal(pool[local],levels[level]):
                raise ValueError('Combat index outside portrait vertex pool')
            view = writer.doc['bufferViews'][entry['bufferView']]
            if local.nbytes == 0 or len(local) != entry['count']:
                raise ValueError('Invalid combat index count')
            start = view['byteOffset']
            writer.buf[start:start+view['byteLength']] = local.astype(model.DTYPES[entry['componentType']]).tobytes()
        writer.doc['asset']['extras'] = dict(original=original,tier=tier,triangles=counts,sculptedVertices=sculpted,
                                              sculptedForearmVertices=int(forearm_edits.size),
                                              nativeFaceV2=True,protectedHeadTriangles=int(head_patch.sum()),
                                              protectedHandTriangles=int(hand_patch.sum()))
        path = destination/tier/'ak_amiya.glb'
        path.parent.mkdir(parents=True,exist_ok=True)
        writer.save(path)
        importlib.import_module("portrait-atelier").polish(path)
        print(tier,counts,'protected head',int(head_patch.sum()),'hands',int(hand_patch.sum()),flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive',type=Path)
    parser.add_argument('--out',type=Path,default=PACKAGE/'models')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as scratch:
        build(args.archive,args.out,Path(scratch))
