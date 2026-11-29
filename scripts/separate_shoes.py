"""Close and independently bind shoes joined at their inner edges in the source scan."""
import numpy as np
from refine_skin import attribute


def separate_shoes(doc, blob):
    primitive = doc["meshes"][0]["primitives"][0]
    access = primitive["attributes"]
    arrays = {k: attribute(doc, blob, i) for k, i in access.items()}
    pos = arrays["POSITION"]
    faces = attribute(doc, blob, primitive["indices"]).reshape(-1, 3)
    names = [doc["nodes"][i]["name"] for i in doc["skins"][0]["joints"]]
    # Use the actual ankle centreline. Both feet are distinct above the cuff.
    feet = [names.index(side + "Foot") for side in ("Right", "Left")]
    inverse = attribute(doc, blob, doc["skins"][0]["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    middle = np.linalg.inv(inverse[feet])[:, 0, 3].mean()
    ankles = pos[faces, 1].max(axis=1) < .28 * np.ptp(pos[:, 1])
    right = ankles & (pos[faces, 0].mean(axis=1) < middle)
    left = ankles & ~right
    # Find the true shared edges, welding only for this query across atlas seams.
    _, weld = np.unique(pos, axis=0, return_inverse=True)
    weld = weld.reshape(-1)
    def border(tris):
        edges = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
        keys = np.sort(weld[edges], axis=1)
        ids = keys[:, 0].astype(np.int64) * len(pos) + keys[:, 1]
        keys, first, counts = np.unique(ids, return_index=True, return_counts=True)
        return keys[counts == 1], edges[first[counts == 1]]
    rk, re = border(faces[right])
    lk, le = border(faces[left])
    _, ri, li = np.intersect1d(rk, lk, return_indices=True)
    parts = {k: [v.copy()] for k, v in arrays.items()}
    face_parts = [faces[~ankles]]
    offset = len(pos)
    for label, selected, seam in (("Right",right,re[ri]),("Left",left,le[li])):
        other = "Left" if label == "Right" else "Right"
        vertices, new_faces = np.unique(faces[selected], return_inverse=True)
        data = {k:v[vertices].copy() for k,v in arrays.items()}
        # Transfer each stray influence to its homologous joint on this leg.
        # The original foot/toe flex ratios, UV split and atlas stay intact.
        mirror = np.array([names.index(label + n[len(other):]) if n.startswith(other)
                           and n[len(other):] in ("UpLeg","Leg","Foot","ToeBase") else i
                           for i,n in enumerate(names)])
        data["JOINTS_0"][:] = mirror[data["JOINTS_0"]]
        face_parts.append(offset + new_faces.reshape(-1,3))
        for k,v in data.items():
            parts[k].append(v)
        offset += len(vertices)
        # Cap each disconnected contact separately. A small inward dome avoids
        # a flat open slit when the ankles pass one another during a stride.
        groups = {}
        def root(i):
            while groups[i] != i:
                groups[i] = groups[groups[i]]
                i = groups[i]
            return i
        for a,b in weld[seam]:
            groups.setdefault(a,a)
            groups.setdefault(b,b)
            groups[root(b)] = root(a)
        buckets = {}
        for edge in seam:
            buckets.setdefault(root(weld[edge[0]]), []).append(edge)
        for edges in buckets.values():
            edges = np.asarray(edges)
            originals = np.unique(edges)
            centre = pos[originals].mean(axis=0)
            near = originals[np.argmin(np.linalg.norm(pos[originals]-centre,axis=1))]
            inner = 1 if label == "Right" else -1
            centre[0] += inner * .0018
            rows = np.r_[originals, near]
            cap = {k:v[rows].copy() for k,v in arrays.items()}
            cap["POSITION"][-1] = centre
            cap["NORMAL"][:] = [inner, 0, 0]
            cap["JOINTS_0"][:] = mirror[cap["JOINTS_0"]]
            cap["TEXCOORD_0"][:] = arrays["TEXCOORD_0"][near]
            ids = np.searchsorted(originals, edges)
            face_parts.append(offset + np.c_[ids[:,1],ids[:,0],np.full(len(edges),len(originals))])
            for k,v in cap.items():
                parts[k].append(v)
            offset += len(rows)
    out = bytearray(blob)
    def store(i, values):
        out.extend(b'\0'*(-len(out)%4))
        start = len(out)
        out.extend(values.tobytes())
        a = doc["accessors"][i]
        view = {"buffer":0,"byteOffset":start,"byteLength":len(out)-start}
        doc["bufferViews"].append(view)
        a.update(bufferView=len(doc["bufferViews"])-1,byteOffset=0,count=len(values))
        if "min" in a or "max" in a:
            a.update(min=values.min(axis=0).tolist(),max=values.max(axis=0).tolist())
    for k, blocks in parts.items():
        store(access[k], np.concatenate(blocks))
    store(primitive["indices"], np.concatenate(face_parts).astype(faces.dtype).reshape(-1,1))
    return out, len(ri)
