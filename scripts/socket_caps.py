"""Close the cut surface on each detachable module with independently skinned socket backs."""
from collections import defaultdict
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components


def cover_components(pos,uv,tri):
    # Centres of machined lids use a second swatch. Include the whole connected
    # component of a constant-UV sidewall, preserving the historical end plates.
    _,weld=np.unique(pos,axis=0,return_inverse=True)
    face=weld.ravel()[tri]
    graph=coo_matrix((np.ones(face.size), (face.ravel(),np.roll(face,-1,axis=1).ravel())),shape=(len(pos),)*2)
    _,labels=connected_components(graph,directed=False)
    owner=labels[face[:,0]]
    uniform=(np.ptp(uv[tri],axis=1).max(axis=1)<1.e-8)
    size=np.bincount(owner)
    return np.isin(owner,np.unique(owner[uniform & (size[owner]<3000)]))


def sealed_surface(streams,indices,swatch):
    pos,nor,uv,joint,weights=streams
    xyz,weld=np.unique(pos,axis=0,return_inverse=True);weld=weld.ravel()
    faces=indices.reshape(-1,3)
    edges=np.concatenate([faces[:,[0,1]],faces[:,[1,2]],faces[:,[2,0]]])
    pairs=weld[edges]
    keys=pairs.min(1).astype('i8')*len(xyz)+pairs.max(1)
    _,first,counts=np.unique(keys,return_index=True,return_counts=True)
    boundary=edges[first[counts==1]]
    outgoing=defaultdict(list)
    for a,b in boundary:
        outgoing[weld[a]].append((weld[b],a))
    caps=[[] for _ in streams];extra=[];offset=len(pos)
    # Split an Euler walk at each repeated point. A pinched rim can therefore
    # close as two independent sockets without spanning their shared corner.
    while outgoing:
        v=next(iter(outgoing));path=[];at={}
        while v in outgoing:
            at[v]=len(path)
            dest,idx=outgoing[v].pop()
            if not outgoing[v]:del outgoing[v]
            path.append((v,idx));v=dest
            if v not in at:continue
            start=at[v];loop=path[start:];del path[start:]
            for prev,_ in loop:del at[prev]
            rim=np.asarray([i for _,i in loop])
            if len(rim)<3:raise ValueError('Degenerate socket rim')
            pts=pos[rim];mid=pts.mean(0)
            normal=-np.cross(pts-mid,np.roll(pts,-1,axis=0)-mid).sum(0)
            normal/=max(np.linalg.norm(normal),1.e-10)
            # Recess the back plate inside its own part. Its sibling owns the
            # opposite winding, which also separates the two surfaces at rest.
            center=mid-.0022*normal
            ring=np.vstack((pts,center));end=offset+len(rim)
            caps[0].append(ring);caps[1].append(np.tile(normal,(len(ring),1)))
            caps[2].append(np.tile(swatch,(len(ring),1)))
            # Match the exact rim weights at seams; blend all incident bones for
            # the centre so articulation cannot pull it to the opposite limb.
            total=np.bincount(joint[rim].ravel(),weights[rim].ravel(),minlength=4)
            j=np.argsort(-total)[:4];w=np.rint(255*total[j]/total[j].sum()).astype('i4');w[0]+=255-w.sum()
            caps[3].append(np.vstack((joint[rim],j)));caps[4].append(np.vstack((weights[rim],w)))
            ids=np.arange(offset,end);extra.append(np.column_stack((np.roll(ids,-1),ids,np.full(len(ids),end))).ravel())
            offset=end+1
        if path:raise ValueError('Open or inconsistently wound module rim')
    return [np.concatenate([base,*added]) for base,added in zip(streams,caps)],np.concatenate([indices,*extra])
