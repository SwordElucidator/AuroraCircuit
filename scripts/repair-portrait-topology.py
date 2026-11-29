"""Remove tiny non-manifold scan flaps and close short simple neck loops in bind space."""
import json
import struct
import sys
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from refine_skin import attribute


def repair(pos, faces, trim_flaps):
    xyz,weld=np.unique(pos,axis=0,return_inverse=True)
    tri=weld.ravel()[faces]
    vi=np.concatenate((faces[:,[0,1]],faces[:,[1,2]],faces[:,[2,0]]))
    endpoints=weld.ravel()[vi]
    key=endpoints.min(1).astype('i8')*len(xyz)+endpoints.max(1)
    order=np.argsort(key)
    keys,start,count=np.unique(key[order],return_index=True,return_counts=True)
    source=order%len(faces)
    boundary=start[count==1]
    if not len(boundary):
        return faces,0,0
    remove=np.zeros(len(faces),bool)
    if trim_flaps:
        pairs=start[count==2]
        graph=coo_matrix((np.ones(len(pairs)),(source[pairs],source[pairs+1])),shape=(len(faces),)*2)
        _,labels=connected_components(graph,directed=False)
        sizes=np.bincount(labels)
        for label in np.unique(labels[source[boundary]]):
            if sizes[label]>12:
                continue
            selected=labels==label
            ids,loss=np.unique(key[np.tile(selected,3)],return_counts=True)
            inds=np.searchsorted(keys,ids)
            after=count[inds]-loss
            if (count[inds]>2).any() and not (after==1).any():
                remove|=selected
                count[inds]=after
        if remove.any():
            repaired,_,closed=repair(pos,faces[~remove],False)
            return repaired,int(remove.sum()),closed
    # Source winding determines cap winding. Preserve the same UV and weights.
    ring=vi[order[boundary]]
    out={};neighbors={}
    for a,b in ring:
        x,y=weld.ravel()[[a,b]]
        neighbors.setdefault(x,set()).add(y);neighbors.setdefault(y,set()).add(x)
        out.setdefault(x,[]).append((y,a))
    caps=[];seen=set()
    for first in neighbors:
        if first in seen:
            continue
        group={first};todo=[first]
        while todo:
            for v in neighbors[todo.pop()]-group:
                group.add(v);todo.append(v)
        seen.update(group)
        if not 3<=len(group)<=32 or any(len(out.get(v,[]))!=1 or len(neighbors[v])!=2 for v in group):
            continue
        pt=xyz[list(group)]
        if pt.mean(0)[1]<1.39 or np.ptp(pt,axis=0).max()>.045:
            continue
        verts=[];v=first
        while True:
            v,a=out[v][0];verts.append(a)
            if v==first:break
        # Only fill convex contours on a local tangent plane.
        points=pos[verts];_,_,axes=np.linalg.svd(points-points.mean(0),full_matrices=False)
        plane=points@axes[:2].T;diff=np.roll(plane,-1,axis=0)-plane
        turn=diff[:,0]*np.roll(diff[:,1],-1)-diff[:,1]*np.roll(diff[:,0],-1)
        if turn.min()<-1.e-7 and turn.max()>1.e-7:continue
        caps.extend((verts[0],verts[i+1],verts[i]) for i in range(1,len(verts)-1))
    return (np.concatenate((faces,np.asarray(caps,dtype=faces.dtype))) if caps else faces),0,len(caps)


def process(path):
    raw=path.read_bytes();size,=struct.unpack_from('<I',raw,12)
    doc=json.loads(raw[20:20+size]);binary=bytearray(raw[28+size:])
    for mesh in doc['meshes']:
        for p in mesh['primitives']:
            pos=attribute(doc,binary,p['attributes']['POSITION']);faces=attribute(doc,binary,p['indices']).reshape(-1,3)
            new,removed,filled=repair(pos,faces,path.stem=='eleanor')
            print(path.stem,removed,filled,flush=True)
            if not (removed or filled):continue
            idx=p['indices'];a=doc['accessors'][idx];v=doc['bufferViews'][a['bufferView']]
            buf=new.astype(faces.dtype).tobytes();a.update(count=new.size,min=[int(new.min())],max=[int(new.max())]);a.pop('byteOffset',None)
            # Replace the accessor view without moving unrelated primitive data.
            a['bufferView']=len(doc['bufferViews'])
            doc['bufferViews'].append(dict(buffer=0,byteOffset=len(binary),byteLength=len(buf),target=34963))
            binary=binary+buf+bytes(-len(buf)%4)
    doc['buffers'][0]['byteLength']=len(binary);head=json.dumps(doc,separators=(',',':')).encode();head+=b' '*(-len(head)%4)
    path.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(head)+len(binary),len(head),b'JSON')+head+struct.pack('<I4s',len(binary),b'BIN\0')+binary)


if __name__=='__main__':
    for arg in sys.argv[1:]:
        process(Path(arg))
