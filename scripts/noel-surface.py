"""Build Noel's Type B surface from the supplied FBX. Authoring requires bpy 4.3, scipy, numba and OpenCV."""
import argparse
import importlib
import io
import json
import struct
import tempfile
from pathlib import Path
from zipfile import ZipFile

import bpy
import bmesh
import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

atlas = importlib.import_module('refine-portrait-atlas')
audit = Path('media/rsi-noel')
# World coordinates of this FBX have a small turn about the vertical axis.
c, s = np.cos(.36), np.sin(.36)
def orient(points):
    x, back, y = points.T
    return np.column_stack(((x-.030)*c+(back-.059)*s, y, (x-.030)*s-(back+.06)*c))*1.75

def geometry(obj):
    mesh=obj.data
    mesh.calc_loop_triangles()
    p=orient(np.array([obj.matrix_world@v.co for v in mesh.vertices]))
    loops=np.array([t.loops[:] for t in mesh.loop_triangles])
    vi=np.array([l.vertex_index for l in mesh.loops])
    uv=np.array([u.uv[:] for u in mesh.uv_layers.active.data])
    uv[:,1]=1-uv[:,1]
    return p,vi,uv,loops

def sheet(obj, image, out, face=False):
    p,vi,uv,tris=geometry(obj)
    size=512
    panels=[]
    for name,angle,elev in [('front',0,0),('three-quarter',40,0),('side',90,0),('back',180,0),('crown',0,88),('soles',0,-88)]:
        a,b=np.deg2rad([angle,elev])
        x,y,z=p.T
        depth=x*np.sin(a)+z*np.cos(a)
        v=y*np.cos(b)-depth*np.sin(b)
        coords=np.c_[x*np.cos(a)-z*np.sin(a),-v]
        lo=coords.min(0);hi=coords.max(0)
        scale=(size-32)/max(hi-lo)
        if face:
            scale=1150
            origin=np.array([-.081*np.cos(a)+.074*np.sin(a),-1.48*np.cos(b)+(-.081*np.sin(a)-.074*np.cos(a))*np.sin(b)])
        else: origin=(lo+hi)/2
        xy=(coords-origin)*scale+size/2
        buffer=np.full((size,size),-100.,'f4');lookup=np.full((size,size,2),-100,'f4')
        atlas.raster(tris,xy[vi],(y*np.sin(b)+depth*np.cos(b))[vi],uv*np.array(image.size)-.5,buffer,lookup)
        rgb=cv2.remap(np.asarray(image),lookup,None,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
        rgb[buffer==-100]=[43,47,61]
        panel=Image.fromarray(rgb);ImageDraw.Draw(panel).text((10,10),name,fill='white');panels.append(panel)
    result=Image.new('RGB',(size*3,size*2))
    for i,panel in enumerate(panels):result.paste(panel,(i%3*size,i//3*size))
    result.save(out,quality=94)

def source(archive):
    folder=tempfile.TemporaryDirectory()
    with ZipFile(archive) as z:
        f=next(n for n in z.namelist() if n.endswith('.fbx'))
        Path(folder.name,f).write_bytes(z.read(f))
        paint=Image.open(io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith('.jpg'))))).convert('RGB')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(Path(folder.name,f)))
    obj=next(o for o in bpy.context.scene.objects if o.type=='MESH')
    return obj,paint

def components(mesh):
    edges=np.array([e.vertices[:] for e in mesh.edges])
    graph=coo_matrix((np.ones(len(edges)),edges.T),shape=(len(mesh.vertices),)*2)
    return connected_components(graph,directed=False)[1]

# Coordinates below were picked on the unlit registration sheet, before the final metric transform.
def metric(p):
    return (p+np.array([.068,0,.025]))*.965

def skeleton():
    bones={}
    def put(name,parent,xyz): bones[name]=(parent,np.array(xyz,float))
    for name,parent,y,z in [('Hips',None,.88,-.032),('Spine02','Hips',.99,-.05),('Spine01','Spine02',1.12,-.06),('Spine','Spine01',1.26,-.07),('neck','Spine',1.34,-.07),('Head','neck',1.405,-.072),('headfront','Head',1.405,.06),('head_end','Head',1.68,-.075)]:
        put(name,parent,[-.083,y,z])
    for side,k in [('Right',-1),('Left',1)]:
        def limb(name,parent,x,y,z):
            put(side+name,parent if parent in ('Hips','Spine') else side+parent,[-.085+x*k,y,z])
        limb('Shoulder','Spine',.055,1.30,-.065+k*.025)
        limb('Arm','Shoulder',.139,1.296,-.065+k*.052)
        limb('ForeArm','Arm',.216,1.105,-.035+k*.067)
        limb('Hand','ForeArm',.289,.931,.050+k*.090)
        limb('UpLeg','Hips',.084,.86,-.024)
        limb('Leg','UpLeg',.090,.49,.012)
        limb('Foot','Leg',.095,.15,-.035)
        limb('ToeBase','Foot',.095,.06,.064)
    return bones

SWORD={0,*range(14,25)}
TAIL={*range(175,182)}
HAIR={33,146,191,*range(58,83),84,*range(147,175),*range(183,189),198,*range(199,210)}
# 83 and 182 are the dress bow. 111 and 25 are independent hands.
def weights(obj,p,labels,bones):
    edges=np.array([e.vertices[:] for e in obj.data.edges])
    length=np.linalg.norm(p[edges[:,1]]-p[edges[:,0]],axis=1)
    graph=coo_matrix((length,edges.T),shape=(len(p),)*2).tocsr()
    graph=graph+graph.T
    names=list(bones);idx=names.index
    values=np.zeros((len(p),len(names)))
    body=np.flatnonzero(labels==1)
    def segments(limit):
        region=body[p[body,1]<limit]
        _,comp=connected_components(graph[region][:,region],directed=False)
        return [region[comp==k] for k in np.unique(comp)]

    leg=set()
    for piece in segments(1.04):
        if p[piece,1].min()<.025 and np.ptp(p[piece,0])<.4:
            leg.update(piece)
    sleeve={}
    for piece in segments(1.26):
        if len(piece)>100 and p[piece,1].min()>.80 and np.ptp(p[piece,1])>.20:
            side='Right' if p[piece,0].mean()<-.08 else 'Left'
            sleeve.update(dict.fromkeys(piece,side))
    assert {'Left','Right'}==set(sleeve.values()) and leg
    for i in body:
        x,y,z=p[i];side='Right' if x<-.079 else 'Left'
        if i in sleeve:
            name=sleeve[i]+('ForeArm' if y<1.11 else 'Arm')
        elif i in leg:
            name=side+('ToeBase' if y<.09 and z>.042 else 'Foot' if y<.275 else 'Leg' if y<.50 else 'UpLeg')
        elif y<1.04: name='Hips'
        elif y>1.39: name='Head'
        elif y>1.34: name='neck'
        elif y>=1.26 and abs(x+.083)>.13: name=side+'Arm'
        else: name='Spine' if y>1.22 else 'Spine01' if y>1.08 else 'Spine02'
        values[i,idx(name)]=1
    adj=graph.copy();adj.data=1/np.maximum(adj.data,.003)
    degree=np.maximum(np.asarray(adj.sum(1)).ravel(),1)
    initial=values.copy()
    for _ in range(14):
        values=.14*initial+.86*(adj@values)/degree[:,None]
    tree=cKDTree(p[body])
    for island in set(labels)-{1}:
        ids=np.flatnonzero(labels==island)
        if island in HAIR: name='Head'
        elif island in TAIL or island==125: name='Hips'
        elif island in (25,111): name=('Right' if island==25 else 'Left')+'Hand'
        elif island in {30,31,32,*range(34,47)}: name='RightForeArm'
        elif island in range(135,146): name='LeftForeArm'
        elif p[ids,1].mean()<.30:
            side='Right' if p[ids,0].mean()<-.079 else 'Left'
            name=side+('ToeBase' if p[ids,1].mean()<.09 and p[ids,2].mean()>.042 else 'Foot')
        else:
            # One attachment site per ornament keeps its ends on the same garment.
            _,near=tree.query(p[ids].mean(0),k=3)
            values[ids]=values[body[near]].mean(0)
            continue
        values[ids,idx(name)]=1
    for j,name in enumerate(names):
        group=obj.vertex_groups.new(name=name)
        for i in np.flatnonzero(values[:,j]>.0002):group.add([int(i)],float(values[i,j]),'REPLACE')
    for k in np.unique(labels):
        g=obj.vertex_groups.new(name='island_'+str(k));g.add(np.flatnonzero(labels==k).tolist(),1,'REPLACE')

def write_glb(path,attrs,tri,paint,bones=None,parts=None):
    binary=bytearray();views=[];acc=[]
    def view(raw):
        binary.extend(bytes(-len(binary)%4));views.append(dict(buffer=0,byteOffset=len(binary),byteLength=len(raw)))
        binary.extend(raw);return len(views)-1
    def accessor(data,dtype,kind):
        arr=np.ascontiguousarray(data,dtype=dtype)
        item=dict(bufferView=view(arr.tobytes()),componentType={'f4':5126,'u2':5123,'u4':5125}[dtype],count=len(arr),type=kind)
        if kind in ('VEC3','SCALAR'):item.update(min=np.atleast_1d(arr.min(0)).tolist(),max=np.atleast_1d(arr.max(0)).tolist())
        acc.append(item);return len(acc)-1
    a={k:accessor(v,'u2' if k=='JOINTS_0' else 'f4','VEC'+str(v.shape[1])) for k,v in attrs.items()}
    prim=dict(attributes=a,indices=accessor(tri.ravel(),'u4','SCALAR'),material=0)
    nodes=[dict(name='Noel' if bones else 'Rapier',mesh=0)]
    doc=dict(asset=dict(version='2.0',generator='Noel Type B atelier'),scene=0,scenes=[dict(nodes=[0])],nodes=nodes,meshes=[dict(primitives=[prim])],accessors=acc,bufferViews=views,
        images=[dict(mimeType='image/png',bufferView=view(paint))],textures=[dict(source=0)],materials=[dict(name='Lace and porcelain',doubleSided=True,pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),metallicFactor=0,roughnessFactor=.82))])
    if bones:
        ids={n:i+1 for i,n in enumerate(bones)}
        matrices=[]
        for name,(parent,raw) in bones.items():
            pos=metric(raw)
            nodes.append(dict(name=name,translation=(pos-metric(bones[parent][1]) if parent else pos).tolist()))
            if parent:nodes[ids[parent]].setdefault('children',[]).append(ids[name])
            m=np.eye(4);m[:3,3]=-pos;matrices.append(m.T)
        nodes[0]['skin']=0;doc['scenes'][0]['nodes'].append(1)
        doc['skins']=[dict(joints=list(ids.values()),skeleton=1,inverseBindMatrices=accessor(matrices,'f4','MAT4'))]
        prim['extras']={'sourceIslandBuffer':view(np.ascontiguousarray(parts,dtype='<u2').tobytes())}
    binary.extend(bytes(-len(binary)%4));doc['buffers']=[dict(byteLength=len(binary))]
    header=json.dumps(doc,separators=(',',':')).encode();header+=b' '*(-len(header)%4)
    path.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(header)+len(binary),len(header),b'JSON')+header+struct.pack('<I4s',len(binary),b'BIN\0')+binary)

def surface(obj,labels,bones,selected,close):
    p,vi,uv,loops=geometry(obj)
    keep=np.isin(labels[vi[loops[:,0]]],list(selected))
    keys,inv=np.unique(np.c_[vi,uv][loops[keep]].reshape(-1,3),axis=0,return_inverse=True)
    verts=keys[:,0].astype(int);tri=inv.reshape(-1,3)
    # Normals are averaged on geometry vertices across UV seam copies.
    face=np.cross(p[vi[loops[:,1]]]-p[vi[loops[:,0]]],p[vi[loops[:,2]]]-p[vi[loops[:,0]]])
    norm=np.zeros_like(p)
    for j in range(3):np.add.at(norm,vi[loops[:,j]],face)
    norm/=np.maximum(np.linalg.norm(norm,axis=1,keepdims=True),1e-12)
    pos=metric(p[verts]);norm=norm[verts];tex=keys[:,1:];parts=labels[verts]
    attrs=dict(POSITION=pos,NORMAL=norm,TEXCOORD_0=tex)
    if bones:
        joints=np.zeros((len(p),4),'u2');ws=np.zeros((len(p),4))
        for v in obj.data.vertices:
            hits=sorted(((g.weight,g.group) for g in v.groups if g.group<len(bones) and g.weight>0),reverse=True)[:4]
            for j,(w,b) in enumerate(hits):joints[v.index,j]=b;ws[v.index,j]=w
        attrs.update(JOINTS_0=joints[verts],WEIGHTS_0=ws[verts]/ws[verts].sum(1)[:,None])
    # Line only the requested pieces. Their outside face uses the original paint coordinates.
    reports={};inner=[];caps=[];count=len(pos)
    _,weld=np.unique(pos.astype('f4'),axis=0,return_inverse=True)
    for k in np.unique(parts):
        faces=tri[parts[tri[:,0]]==k]
        e=faces[:,[0,1,1,2,2,0]].reshape(-1,2)
        unique,first,n=np.unique(np.sort((verts if bones else weld)[e],axis=1),axis=0,return_index=True,return_counts=True)
        border=e[first[n%2==1]]
        reports[int(k)]=dict(openBeforeLining=int(sum(n==1)),nonManifoldBefore=int(sum(n>2)))
        if not len(border) or k not in close:continue
        outer=np.unique(faces);offset=np.full(len(pos),-1);offset[outer]=count+np.arange(len(outer));count+=len(outer)
        inner.extend(outer.tolist());caps.append(offset[faces[:,::-1]])
        a,b=border.T;caps.extend([np.c_[b,a,offset[a]],np.c_[b,offset[a],offset[b]]])
    if inner:
        newPos=pos[inner]-norm[inner]*.0006
        for k,v in attrs.items():
            extra=newPos if k=='POSITION' else -v[inner] if k=='NORMAL' else v[inner]
            attrs[k]=np.concatenate([v,extra])
        parts=np.r_[parts,parts[inner]];tri=np.concatenate([tri,*caps])
    attrs['POSITION'][:,1]-=attrs['POSITION'][:,1].min() if bones else 0
    # Verify welded edges per source component, after the actual float32 export conversion.
    for k in np.unique(parts):
        f=tri[parts[tri[:,0]]==k];_,w=np.unique(attrs['POSITION'][f].astype('f4').reshape(-1,3),axis=0,return_inverse=True)
        e=w.reshape(-1,3)[:,[0,1,1,2,2,0]].reshape(-1,2);_,n=np.unique(np.sort(e,axis=1),axis=0,return_counts=True)
        reports[int(k)].update(openEdges=int(sum(n==1)),nonManifold=int(sum(n>2)))
    # Face-varying tangent basis after UV seams, lining and final triangulation.
    xyz=attrs['POSITION'][tri];uvs=attrs['TEXCOORD_0'][tri]
    e1,e2=xyz[:,1]-xyz[:,0],xyz[:,2]-xyz[:,0]
    u,v=uvs[:,1]-uvs[:,0],uvs[:,2]-uvs[:,0]
    determinant=u[:,0]*v[:,1]-u[:,1]*v[:,0]
    safe=np.abs(determinant)>1e-12
    inv=np.divide(1.,determinant,out=np.zeros_like(determinant),where=safe)[:,None]
    ts=(e1*v[:,1,None]-e2*u[:,1,None])*inv
    bs=(e2*u[:,0,None]-e1*v[:,0,None])*inv
    tangent=np.zeros_like(attrs['POSITION']);bitangent=np.zeros_like(tangent)
    for corner in tri.T:
        np.add.at(tangent,corner,ts);np.add.at(bitangent,corner,bs)
    normals=attrs['NORMAL']
    tangent-=normals*(tangent*normals).sum(1)[:,None]
    degenerate=np.linalg.norm(tangent,axis=1)<1e-10
    axis=np.eye(3)[np.abs(normals[degenerate]).argmin(1)]
    tangent[degenerate]=np.cross(axis,normals[degenerate])
    tangent/=np.maximum(np.linalg.norm(tangent,axis=1,keepdims=True),1e-12)
    hand=np.where((np.cross(normals,tangent)*bitangent).sum(1)<0,-1,1)
    attrs['TANGENT']=np.column_stack((tangent,hand))
    return attrs,tri,parts,reports

def build(obj,paint,*,subdivide=True):
    master=audit/'model';master.mkdir(parents=True,exist_ok=True)
    pic=io.BytesIO();paint.save(pic,format='PNG');png=pic.getvalue()
    labels=components(obj.data);p,_,_,source_tris=geometry(obj);bones=skeleton()
    source_stats=dict(sourceVertices=len(p),sourcePolygons=len(obj.data.polygons),
        sourceQuads=sum(len(poly.vertices)==4 for poly in obj.data.polygons),sourceTriangles=len(source_tris))
    assert len(set(labels))==210 and len(p)==10930
    blade=p[labels==0]
    blade_tip=metric(blade[blade[:,1].argmin()])
    a,t,_,reports=surface(obj,labels,None,SWORD,SWORD)
    write_glb(master/'rapier.glb',a,t,png)
    weights(obj,p,labels,bones)
    bm=bmesh.new();bm.from_mesh(obj.data)
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if labels[v.index] in SWORD],context='VERTS')
    # Detach scan fins sharing three or more incident faces before smoothing.
    # Subdivision then gives each sheet its own limit surface and closed perimeter.
    bmesh.ops.split_edges(bm,edges=[e for e in bm.edges if len(e.link_faces)>2])
    bm.to_mesh(obj.data);bm.free()
    if subdivide:
        mod=obj.modifiers.new('UV preserving Catmull-Clark','SUBSURF');mod.levels=1;mod.uv_smooth='PRESERVE_BOUNDARIES'
        bpy.context.view_layer.objects.active=obj;bpy.ops.object.modifier_apply(modifier=mod.name)
    labels=np.array([max(v.groups,key=lambda g:g.weight if g.group>=len(bones) else -1).group-len(bones) for v in obj.data.vertices])
    # Island groups are created consecutively including the removed sword.
    # The game material draws both sides. Keep all painted outer triangles at native
    # density so simplifying a duplicate inward layer cannot stretch the atlas islands.
    pieces=set(labels)
    a,t,parts,body=surface(obj,labels,bones,pieces,pieces if subdivide else set())
    write_glb(master/'noel.glb',a,t,png,bones,parts)
    stage='subdivided' if subdivide else 'native'
    sheet(obj,paint,master/(stage+'-unlit.jpg'));sheet(obj,paint,master/(stage+'-face.jpg'),True)
    guide=a['POSITION']
    pivot=metric(np.array([-.426,.918,-.04]))
    tip=blade_tip
    hand=metric(bones['RightHand'][1])
    axis=(tip-pivot)/np.linalg.norm(tip-pivot)
    (master/'topology.json').write_text(json.dumps(dict(**source_stats,
        vertices=len(guide),triangles=len(t),joints=len(bones),swordIslands=sorted(SWORD),rightHandIsland=25,leftHandIsland=111,
        swordPivot=pivot.tolist(),swordTip=tip.tolist(),swordAxis=axis.tolist(),gripInRightHand=(pivot-hand).tolist(),
        body=body,rapier=reports),indent=2))
    print(len(t),'triangles',len(guide),'vertices',flush=True)


if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('archive',type=Path);args.add_argument('--baseline',action='store_true')
    opts=args.parse_args();obj,paint=source(opts.archive)
    if opts.baseline:
        sheet(obj,paint,audit/'baseline/source-unlit.jpg')
        sheet(obj,paint,audit/'baseline/source-face.jpg',True)
    else: build(obj,paint)
