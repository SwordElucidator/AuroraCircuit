"""Register a native Meshy surface to the full animation rig before the usual skin repairs."""
import argparse
import importlib
import io
import json
import struct
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
from meshy_fbx import read_mesh
from refine_skin import attribute, unit

# Centres of the two painted eyes and mouth in the source frontal projection
# (1550 px/m, x=384 at centre, y=360 at 21 cm below the crown).
FEATURES={
    # The source contact sheet used 380 pixels over 39 cm, centred 22 cm below the crown.
    **{name: [((x-190)*.39/380*1550+384, (y-171)*.39/380*1550+375.5) for x,y in points]
       for name,points in {
           'caster_a': [(145,170),(234,169),(189,226)],
           'dual_k': [(153,138),(227,137),(190,197)],
           'knight_x': [(140,155),(236,154),(190,213)],
       }.items()},
    'polearm_z':[(313,322),(439,322),(382,423)],
    'mecha_s_human':[(310,403),(451,403),(382,491)],
    'pyro_f':[(295,354),(458,354),(382,443)]
}


def register(archive, rig, output):
    atlas=importlib.import_module('refine-portrait-atlas')
    pos,norm,uv,corners,paint=read_mesh(archive)
    # Read the depth of each source feature from its front-facing surface.
    high=pos[:,1].max()
    # Intersect the original triangles. A screen pixel can lie inside one large
    # eye polygon while every nearby vertex belongs to hair behind the skull.
    face=pos[corners[:,0].reshape(-1,3)]
    origin=face[:,0]; edge1=face[:,1]-origin; edge2=face[:,2]-origin
    det=edge1[:,0]*edge2[:,1]-edge2[:,0]*edge1[:,1]
    det=np.where(abs(det)>1.e-12,det,np.nan)
    anchors=[]
    for u,v in FEATURES[rig.stem]:
        x=(u-384)/1550; y=high-.21-(v-360)/1550
        dx=x-origin[:,0]; dy=y-origin[:,1]
        s=(dx*edge2[:,1]-dy*edge2[:,0])/det
        t=(edge1[:,0]*dy-edge1[:,1]*dx)/det
        hits=(s>=0)&(t>=0)&(s+t<=1)
        depth=origin[hits,2]+s[hits]*edge1[hits,2]+t[hits]*edge2[hits,2]
        if not len(depth): raise ValueError(f'Missing source landmark in {rig.stem}')
        anchors.append([x,y,depth.max()])
    src=np.asarray(anchors);dst=np.asarray(atlas.LANDMARKS[rig.stem][:3])
    doc,raw=atlas.read_model(rig);binary=bytearray(raw)
    prim=doc['meshes'][0]['primitives'][0];a=prim['attributes']
    donor=attribute(doc,raw,a['POSITION'])
    # A smooth volumetric displacement keeps neighbouring UV islands together.
    floor=pos[:,1].min();scale=np.ptp(donor[:,1])/np.ptp(pos[:,1])
    offset=np.array([0,-floor*scale,(donor[:,2].min()+donor[:,2].max()-(pos[:,2].min()+pos[:,2].max())*scale)/2])
    initial=pos*scale+offset
    field=np.zeros_like(initial)
    tree=cKDTree(donor)
    step=.045
    keys=np.floor((initial-initial.min(0))/step).astype('i4')
    shape=tuple(keys.max(0)+1);cell=tuple(keys.T)
    for _ in range(4):
        posed=initial+field
        dist,ids=tree.query(posed,k=1,workers=4)
        displacement=(donor[ids]-posed)
        count=np.zeros(shape);np.add.at(count,cell,1)
        density=np.maximum(gaussian_filter(count,1.0),.001)
        for c in range(3):
            samples=np.zeros(shape);np.add.at(samples,cell,displacement[:,c])
            field[:,c]+=.86*(gaussian_filter(samples,1.0)/density)[cell]
    # Rigid facial landmarks supersede body registration above the collar.
    def axes(p):
        across=p[1]-p[0];width=np.linalg.norm(across);across/=width
        up=(p[1]+p[0])*.5-p[2];up-=across*(up@across);height=np.linalg.norm(up);up/=height
        return np.stack((across*width,up*height,np.cross(across,up)*width))
    M=np.linalg.solve(axes(src),axes(dst))
    cranial=(pos-src.mean(0))@M+dst.mean(0)
    raw_y=initial[:,1];center=dst[:2,1].mean()
    head=np.clip((raw_y-center+.22)/.16,0,1);head=head*head*(3-2*head)
    head*=1-np.clip((abs(initial[:,0])-.17)/.12,0,1)
    posed=initial+field
    posed+=head[:,None]*(cranial-posed)
    # Interpolate skin weights in the donor pose, averaging on welded points.
    # Include the normal to distinguish close but opposing garment surfaces.
    dj=attribute(doc,raw,a['JOINTS_0']);dw=attribute(doc,raw,a['WEIGHTS_0']).astype('f4')
    dn=attribute(doc,raw,a['NORMAL'])
    vn=np.zeros_like(pos);np.add.at(vn,corners[:,0],norm[corners[:,1]])
    tree=cKDTree(np.c_[donor,dn*.008])
    dist,idx=tree.query(np.c_[posed,unit(vn)*.008],k=5,workers=4)
    blend=1/np.maximum(dist,.0005)**2;blend/=blend.sum(1,keepdims=True)
    j4=np.empty((len(pos),4),'u2');w4=np.empty((len(pos),4),'f4')
    joints=len(doc['skins'][0]['joints'])
    for start in range(0,len(pos),20000):
        s=slice(start,start+20000);neighbors=idx[s];weights=np.zeros((len(neighbors),joints))
        np.add.at(weights,(np.arange(len(neighbors))[:,None,None],dj[neighbors]),dw[neighbors]*blend[s,:,None])
        j=np.argsort(-weights,axis=1)[:,:4];w=np.take_along_axis(weights,j,axis=1);j4[s]=j;w4[s]=w/w.sum(1,keepdims=True)
    unique,indices=np.unique(corners,axis=0,return_inverse=True);v=unique[:,0];n=norm[unique[:,1]]
    cranial_n=unit(n@np.linalg.inv(M).T);n=unit(n*(1-head[v,None])+cranial_n*head[v,None])
    def install(acc,values,fmt,component):
        values=np.ascontiguousarray(values,dtype=fmt);binary.extend(bytes(-len(binary)%4))
        view=dict(buffer=0,byteOffset=len(binary),byteLength=values.nbytes)
        doc['bufferViews'].append(view);ac=doc['accessors'][acc];ac.update(bufferView=len(doc['bufferViews'])-1,byteOffset=0,
            count=len(values),componentType=component);ac.pop('normalized',None)
        if 'min' in ac or 'max' in ac:ac.update(min=values.min(0).tolist(),max=values.max(0).tolist())
        binary.extend(values.tobytes())
    for key,values,fmt,component in [('POSITION',posed[v],'<f4',5126),('NORMAL',n,'<f4',5126),
            ('TEXCOORD_0',uv[unique[:,2]],'<f4',5126),('JOINTS_0',j4[v],'<u2',5123),('WEIGHTS_0',w4[v],'<f4',5126)]:
        install(a[key],values,fmt,component)
    install(prim['indices'],indices.reshape(-1,1),'<u4',5125)
    doc['images'][0]['mimeType']='image/png';view=doc['bufferViews'][doc['images'][0]['bufferView']]
    binary.extend(bytes(-len(binary)%4));view.update(byteOffset=len(binary),byteLength=len(paint));binary.extend(paint)
    binary.extend(bytes(-len(binary)%4));doc['buffers'][0]['byteLength']=len(binary)
    j=json.dumps(doc,separators=(',',':')).encode();j+=b' '*(-len(j)%4)
    output.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(j)+len(binary),len(j),b'JSON')+j+struct.pack('<I4s',len(binary),b'BIN\0')+binary)
    print(rig.stem,len(indices.ravel())//3,'surface triangles',flush=True)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for arg in ('archive','rig','out'):
        p.add_argument(arg,type=Path)
    args=p.parse_args();register(args.archive,args.rig,args.out)
