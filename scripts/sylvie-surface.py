"""Build the Type C body and reconstructed polearm from the registered source FBX.

Registration coordinates are pixels in the 640px front and overhead orthographic
plates. Both plates have identical scale. The third coordinate increases forwards.
"""

from pathlib import Path
import importlib
import sys

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

source = importlib.import_module("sylvie-source")
cache = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/sylvie-source")
out = Path("media/rsi-sylvie/model")
out.mkdir(parents=True, exist_ok=True)


def normalize(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def graph(t, n):
    e = t[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    g = coo_matrix((np.ones(len(e), "f4"), e.T), shape=(n, n)).tocsr()
    return g.maximum(g.T)


def split(p, t):
    # Closed cut rings at bare shaft immediately outside each gloved hand.
    # Block graph traversal across the ring, then flood all connected ornaments.
    adj = graph(t, len(p)).tocoo()
    x, y, z = p.T
    keep = np.ones(len(adj.data), bool)
    for cut, Y, Z in [(134, 236, 338), (165, 222, 366), (226, 203, 417), (263, 186, 446)]:
        plane = cut + 0.38 * np.clip(y - 230, -10, 22) if cut == 134 else cut
        signed = x - plane
        crosses = (signed[adj.row] < 0) != (signed[adj.col] < 0)
        near = (np.abs(y[adj.row] - Y) < 13) & (np.abs(z[adj.row] - Z) < 20)
        keep &= ~(crosses & near)
    g = coo_matrix((adj.data[keep], (adj.row[keep], adj.col[keep])), shape=adj.shape)
    _, island = connected_components(g, directed=False)
    shaft = []
    for grip in [[105, 246, 315], [193, 214, 388], [460, 100, 557]]:
        shaft.append(int(island[cKDTree(p).query(grip)[1]]))
    print("split segments", shaft, np.bincount(island), flush=True)
    assert len(set(shaft)) == 3 and max(np.bincount(island)[shaft]) < len(p) * 0.25
    return np.isin(island[t], shaft).sum(1) >= 2


def boundary(t):
    e = t[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    keys = np.minimum(e[:, 0], e[:, 1]).astype("int64") * (int(t.max()) + 1) + np.maximum(
        e[:, 0], e[:, 1]
    )
    order = np.argsort(keys)
    _, i, c = np.unique(keys[order], return_index=True, return_counts=True)
    edges = e[order[i[c == 1]]]
    nexts = {int(a): int(b) for a, b in edges}
    loops = []
    while nexts:
        a = next(iter(nexts))
        loop = []
        while a in nexts:
            loop.append(a)
            a = nexts.pop(a)
        if a != loop[0]:
            raise ValueError("branched cut ring")
        loops.append(np.array(loop))
    return loops


def cap(p, t, tex, weapon):
    loops = sorted(boundary(t), key=lambda ring: p[ring, 0].mean())
    print("rings", [(len(l), p[l].mean(0).round(1).tolist()) for l in loops], flush=True)
    faces = [t]
    uvfaces = [tex]
    lut = np.zeros((len(p), 2))
    lut[t.ravel()] = tex.reshape(-1, 2)

    def patch(f, uv):
        faces.append(np.asarray(f, "i4"))
        uvfaces.append(np.asarray(uv, "f4"))

    if weapon:
        assert len(loops) == 4
        # Zipper each pair of rims around the hidden length of shaft, retaining
        # the original visible ends and their UVs on both sides.
        for l, r in zip(loops[::2], loops[1::2]):
            r = r[::-1]
            r = np.roll(
                r, -np.argmin(np.linalg.norm((p[r] - p[r].mean(0)) - (p[l[0]] - p[l].mean(0)), axis=1))
            )
            i = j = 0
            fs = []
            while i < len(l) or j < len(r):
                a = l[i % len(l)]
                b = r[j % len(r)]
                if (i + 1) / len(l) <= (j + 1) / len(r) and i < len(l):
                    fs.append([l[(i + 1) % len(l)], a, b])
                    i += 1
                else:
                    fs.append([a, b, r[(j + 1) % len(r)]])
                    j += 1
            fs = np.asarray(fs)
            uv = np.broadcast_to(lut[l[len(l) // 2]], (len(fs), 3, 2)).copy()
            patch(fs, uv)
    else:
        return importlib.import_module("sylvie-palms").palms(p, t, tex, paint, boundary)
    return p, np.concatenate(faces), np.concatenate(uvfaces)


def model_part(p, tri, tex, mask, weapon):
    used, idx = np.unique(tri[mask], return_inverse=True)
    return cap(p[used], idx.reshape(-1, 3), tex[mask], weapon)


raw, tri, uv, paint = source.load(cache)
pix = raw * np.array([1, -1, 1]) * 640 / 1.06 + [320, 598, 320]
spear = split(pix, tri)
np.save(cache / "weapon-mask.npy", spear)
for tag, mask, weapon in [("spear", spear, True), ("body", ~spear, False)]:
    pts, faces, tex = model_part(pix, tri, uv.reshape(-1, 3, 2), mask, weapon)
    if not weapon:
        pts, faces, tex, hair, cloth = importlib.import_module("sylvie-hair").separate(
            pts, faces, tex, paint
        )
        np.savez(cache / "tail.npz", hair=hair, cloth=cloth)
        importlib.import_module("sylvie-palms").render_comparison(
            source, (pix, tri, uv.reshape(-1, 3, 2)), (pts, faces, tex), paint, out / "grips.jpg"
        )
    np.savez(cache / (tag + ".npz"), p=pts, t=faces, uv=tex)

artifact = np.load(cache / "spear.npz")
source.sheet(
    (artifact["p"] * [1, -1, 1] - [320, -598, 320]) * 1.06 / 640,
    artifact["t"],
    artifact["uv"],
    paint,
    out / "spear-unlit.jpg",
    np.array([0, 0.46, 0]),
    1.06,
)
