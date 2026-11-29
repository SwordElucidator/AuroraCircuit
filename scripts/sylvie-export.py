"""Compact UV seams, lock the portrait, and export explicit rest and inverse bind data."""

import io
import json
import struct
import subprocess
import sys
from pathlib import Path
import numpy as np
from PIL import Image

cache = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/sylvie-source")
root = Path("media/rsi-sylvie/model")
reg = json.loads((root / "registration.json").read_text())


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-14)


def png(im):
    out = io.BytesIO()
    im.save(out, "PNG", compress_level=3)
    return out.getvalue()


def tex(name):
    return next(cache.rglob("*_" + name + ".jpg"))


def glb(path, attrs, faces, body):
    blob = bytearray()
    views = []
    acc = []

    def view(data):
        blob.extend(bytes(-len(blob) % 4))
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=len(data)))
        blob.extend(data)
        return len(views) - 1

    def accessor(a):
        a = np.ascontiguousarray(a)
        v = dict(
            bufferView=view(a.tobytes()),
            componentType={"f": 5126, "H": 5123, "I": 5125}[a.dtype.char],
            count=len(a),
            type={1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4", 16: "MAT4"}[a.size // len(a)],
        )
        if v["type"] in ("VEC3", "SCALAR"):
            v.update(min=np.atleast_1d(a.min(0)).tolist(), max=np.atleast_1d(a.max(0)).tolist())
        acc.append(v)
        return len(acc) - 1

    doc = dict(
        asset=dict(version="2.0", generator="Aurora Circuit Type C"),
        scene=0,
        scenes=[dict(nodes=[0])],
        nodes=[dict(name="Sylvie" if body else "Polearm", mesh=0)],
        meshes=[
            dict(
                primitives=[
                    dict(
                        attributes={k: accessor(v) for k, v in attrs.items()},
                        material=0,
                        indices=accessor(faces.ravel().astype("u4")),
                    )
                ]
            )
        ],
    )

    def embed(name, fmt, data):
        doc.setdefault("images", []).append(dict(name=name, mimeType=fmt, bufferView=view(data)))
        index = len(doc["images"]) - 1
        doc.setdefault("textures", []).append(dict(source=index))
        return dict(index=index)

    base = embed(
        "Ivory, sage and antique gold",
        "image/png" if body else "image/jpeg",
        png(Image.open(tex("basecolor"))) if body else tex("basecolor").read_bytes(),
    )
    mat = dict(
        name="Sylvie original UV", doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=base)
    )
    if body:
        bones = reg["bones"]
        rest = [np.array(b["rest"]) for b in bones.values()]
        ibm = []
        for i, (n, b) in enumerate(bones.items()):
            par = b["parent"]
            loc = rest[i] - (rest[par] if par >= 0 else 0)
            doc["nodes"].append(dict(name=n, translation=loc.tolist()))
            if par >= 0:
                doc["nodes"][par + 1].setdefault("children", []).append(i + 1)
            mat4 = np.eye(4)
            mat4[:3, 3] = -rest[i]
            ibm.append(mat4.T.ravel())
        doc["skins"] = [
            dict(joints=list(range(1, 25)), skeleton=1, inverseBindMatrices=accessor(np.array(ibm, "f4")))
        ]
        doc["nodes"][0]["skin"] = 0
        doc["scenes"][0]["nodes"].append(1)
        mat["normalTexture"] = embed("Tripo tangent normal", "image/jpeg", tex("normal").read_bytes())
        rough = Image.open(tex("roughness")).convert("L")
        metal = Image.open(tex("metallic")).convert("L")
        packed = Image.merge("RGB", [Image.new("L", rough.size, 255), rough, metal])
        mat["pbrMetallicRoughness"]["metallicRoughnessTexture"] = embed(
            "Linear ORM", "image/png", png(packed)
        )
    else:
        mat["pbrMetallicRoughness"].update(metallicFactor=0.5, roughnessFactor=0.45)
    blob.extend(bytes(-len(blob) % 4))
    doc.update(materials=[mat], accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    path.write_bytes(
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(head) + len(blob), len(head), b"JSON")
        + head
        + struct.pack("<I4s", len(blob), b"BIN\0")
        + blob
    )


def welded_topology(xyz, faces):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    coords, weld = np.unique(xyz, axis=0, return_inverse=True)
    triangles = weld[faces]
    ed = np.sort(triangles[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2), axis=1)
    keys, counts = np.unique(ed[:, 0] * np.int64(len(coords)) + ed[:, 1], return_counts=True)
    a, b = np.divmod(keys, len(coords))
    graph = coo_matrix((np.ones(len(a), dtype="u1"), (a, b)), shape=(len(coords),) * 2)
    n, labels = connected_components(graph, directed=False)
    components = []
    for i in range(n):
        pts = coords[labels == i]
        incidence = counts[labels[a] == i]
        components.append(
            dict(
                triangles=int((labels[triangles[:, 0]] == i).sum()),
                weldedVertices=len(pts),
                openEdges=int((incidence == 1).sum()),
                nonManifold=int((incidence > 2).sum()),
                min=pts.min(0).tolist(),
                max=pts.max(0).tolist(),
            )
        )
    return dict(
        openEdges=int((counts == 1).sum()),
        nonManifold=int((counts > 2).sum()),
        components=sorted(components, key=lambda c: -c["triangles"]),
    )


def rest_measurements(attrs, bones):
    pos, joints, weights = (attrs[key] for key in ("POSITION", "JOINTS_0", "WEIGHTS_0"))
    names = list(bones)
    major = joints[np.arange(len(joints)), weights.argmax(1)]
    record = {}
    for side in ["Left", "Right"]:
        axis = np.array(bones[side + "ForeArm"]["rest"]) - bones[side + "Arm"]["rest"]
        shoe = np.isin(major, [names.index(side + "Foot"), names.index(side + "ToeBase")])
        record[side] = dict(
            soleMinY=float(pos[shoe, 1].min()),
            upperArmAngleFromVertical=float(np.degrees(np.arccos(-axis[1] / np.linalg.norm(axis)))),
        )
    record["maxWeightNormalizationError"] = float(np.abs(weights.sum(1) - 1).max())
    record["maximumPositiveInfluences"] = int((weights > 0).sum(1).max())
    return record


def build(body):
    d = np.load(cache / ("rig.npz" if body else "spear.npz"))
    p = d["p"].astype("f4")
    if not body:
        p = (p - [150, 226, 348]) * np.array([1, -1, 1]) * reg["scale"]
    tri = d["t"]
    tex = d["uv"]
    # A key includes the control point and both face-varying UV bit patterns.
    keys = np.empty((tri.size, 3), "u4")
    keys[:, 0] = tri.ravel()
    keys[:, 1:] = tex.reshape(-1, 2).astype("f4").view("u4")
    packed = keys.view("V12").ravel()
    _, first, inverse = np.unique(packed, return_index=True, return_inverse=True)
    verts = keys[first, 0]
    uv = keys[first, 1:].copy().view("f4")
    indices = inverse.astype("u4").reshape(-1, 3)
    count = len(indices)
    if body:
        high = (p[verts, 1] > 1.425) & (np.abs(p[verts, 0]) < 0.205)
        locked = np.zeros(len(verts), "u1")
        locked[indices[high[indices].any(1)].ravel()] = 1
        portrait_count = int(locked.sum())
        locked[p[verts, 1] < 0.002] = 1
        p[verts].astype("f4").tofile(cache / "position.bin")
        uv.tofile(cache / "uv.bin")
        locked.tofile(cache / "lock.bin")
        indices.tofile(cache / "index.bin")
        # A UV split can make an otherwise legal collapse touch the opposite
        # side of a folded cloth panel. Protect the original local surface
        # around each such edge and solve again against the full topology.
        from scipy.spatial import cKDTree

        coordinates = p[verts]
        tree = cKDTree(coordinates)
        _, original, weld = np.unique(
            coordinates.view("V12").ravel(), return_index=True, return_inverse=True
        )
        for attempt in range(14):
            locked.tofile(cache / "lock.bin")
            subprocess.run(["node", "scripts/sylvie-reduce.mjs", str(cache)], check=True)
            indices = np.fromfile(cache / "reduced.bin", "u4").reshape(-1, 3)
            edges = np.sort(weld[indices[:, [0, 1, 1, 2, 2, 0]]].reshape(-1, 2), axis=1)
            hashes, counts = np.unique(
                edges[:, 0] * np.int64(len(verts)) + edges[:, 1], return_counts=True
            )
            bad = hashes[counts != 2]
            if not len(bad):
                break
            centers = coordinates[original[np.unique(np.r_[bad // len(verts), bad % len(verts)])]]
            for near in tree.query_ball_point(centers, 0.006 + 0.002 * attempt):
                locked[near] = 1
        else:
            raise ValueError("Simplification failed the manifold gate")
        assert np.all(np.isin(np.flatnonzero(locked), indices))
    keep, remap = np.unique(indices, return_inverse=True)
    faces = remap.reshape(-1, 3)
    verts = verts[keep]
    uv = uv[keep]
    xyz = p[verts].astype("f4")
    vt = verts[faces]
    e1 = p[vt[:, 1]] - p[vt[:, 0]]
    e2 = p[vt[:, 2]] - p[vt[:, 0]]
    normal = np.zeros_like(p)
    cross = np.cross(e1, e2)
    for c in vt.T:
        np.add.at(normal, c, cross)
    normal = unit(normal[verts])
    u = uv[faces[:, 1]] - uv[faces[:, 0]]
    v = uv[faces[:, 2]] - uv[faces[:, 0]]
    det = u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
    inv = np.divide(1.0, det, out=np.zeros_like(det), where=abs(det) > 1e-10)[:, None]
    t = (e1 * v[:, 1, None] - e2 * u[:, 1, None]) * inv
    b = (e2 * u[:, 0, None] - e1 * v[:, 0, None]) * inv
    tan = np.zeros_like(xyz)
    bit = tan.copy()
    for c in faces.T:
        np.add.at(tan, c, t)
        np.add.at(bit, c, b)
    tan -= normal * (normal * tan).sum(1)[:, None]
    bad = np.linalg.norm(tan, axis=1) < 1e-9
    tan[bad] = np.cross(np.eye(3)[abs(normal[bad]).argmin(1)], normal[bad])
    tan = unit(tan)
    attrs = dict(
        POSITION=xyz,
        TEXCOORD_0=uv,
        NORMAL=normal.astype("f4"),
        TANGENT=np.c_[tan, np.where((np.cross(normal, tan) * bit).sum(1) < 0, -1, 1)].astype("f4"),
    )
    stats = dict(
        beforeReduction=count, triangles=len(faces), vertices=len(xyz), **welded_topology(xyz, faces)
    )
    if body:
        attrs.update(JOINTS_0=d["j"][verts], WEIGHTS_0=d["w"][verts])
        stats["restMeasurements"] = rest_measurements(attrs, reg["bones"])
        np.savez_compressed(
            root / "source-pose.npz",
            delta=d["corrective"][verts],
            quantum=d["quantum"],
            source=d["source"][verts],
        )
        stats.update(
            lockedVertices=portrait_count, minY=float(xyz[:, 1].min()), height=float(np.ptp(xyz[:, 1]))
        )
    print(stats, flush=True)
    glb(root / ("sylvie.glb" if body else "spear.glb"), attrs, faces, body)
    return stats


if __name__ == "__main__":
    stats = {
        "sourceVertices": 937585,
        "sourceTriangles": 1875386,
        "spear": build(False),
        "body": build(True),
    }
    (root / "topology.json").write_text(json.dumps(stats, indent=2))
