"""Separate the locked rear hair from the cloak at their fused original leather/cloth seam."""

import numpy as np
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.sparse import coo_matrix


def separate(p, t, uv, paint):
    x, y, z = p.T
    mask = (x > 345) & (y > 278) & (y < 382) & (z < 279)
    ids = np.flatnonzero(mask)
    edges = t[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    g = coo_matrix((np.ones(len(edges), "f4"), edges.T), shape=(len(p),) * 2).tocsr()
    g = g.maximum(g.T).tocoo()
    g.data = np.maximum(0.05, np.linalg.norm(p[g.row] - p[g.col], axis=1))
    g = g.tocsr()
    _, lab = connected_components(g[ids][:, ids], directed=False)
    ids = ids[lab == np.argmax(np.bincount(lab))]
    g = g[ids][:, ids]
    rgb = np.zeros((len(p), 3), "u1")
    atlas = paint
    u = (uv * 4095).astype(int).clip(0, 4095)
    rgb[t.ravel()] = atlas[u[:, :, 1].ravel(), u[:, :, 0].ravel()]
    R, G, B = rgb[ids].astype("f4").T
    X, Y, Z = p[ids].T
    hair = (Y < 305) | ((R - G > 29) & (G - B > 9) & (R > 128) & (np.abs(X - 401) < 65) & (Y < 371))
    cloth = (Y > 307) & ((R - G < 15) | (G - B < 1) | (G / B > 1.32) | (X > 470) | (Y > 371))
    cloth |= (Y > 305) & ((X < 362) | (X > 430))
    hair &= ~cloth
    dh = dijkstra(g, indices=np.flatnonzero(hair), min_only=True)
    dc = dijkstra(g, indices=np.flatnonzero(cloth), min_only=True)
    owner = np.zeros(len(p), bool)
    owner[ids] = dh < dc
    # retain the principal hair tips linked to the upper inlet
    n, ll = connected_components(g[dh < dc][:, dh < dc], directed=False)
    ii = ids[dh < dc]
    for i in np.unique(ll):
        a = ii[ll == i]
        if min(y[a]) > 282:
            owner[a] = False
    frame = owner.astype(float)
    grid = coo_matrix((np.ones(len(edges), "f4"), edges.T), shape=(len(p),) * 2).tocsr()
    grid = grid.maximum(grid.T)
    degree = np.asarray(grid.sum(1)).ravel()
    for _ in range(4):
        frame = 0.27 * frame + 0.73 * (grid @ frame) / degree
    face = frame[t].mean(1) > 0.503
    e = t[face][:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    key = np.minimum(*e.T).astype("int64") * len(p) + np.maximum(*e.T)
    _, ix, n = np.unique(key, return_index=True, return_counts=True)
    ee = e[ix[n == 1]]
    mat = coo_matrix((np.ones(len(ee)), ee.T), shape=(len(p),) * 2).tocsr()
    cutids = np.unique(ee)
    _, ll = connected_components(mat[cutids][:, cutids], directed=False)
    candidates = [cutids[ll == i] for i in np.unique(ll)]
    ring = next(r for r in candidates if len(r) > 150 and y[r].min() > 305)
    half = ee[np.isin(ee[:, 0], ring)]
    following = dict(half.tolist())
    ordered = [int(ring[0])]
    while len(ordered) < len(ring):
        ordered.append(following[ordered[-1]])
    assert following[ordered[-1]] == ordered[0]
    ring = np.array(ordered)
    # Only this closed contour connects two distinct materials. The upper
    # hair roots stay joined to the head throughout the operation.
    count = len(p)
    duplicate = np.arange(count, count + len(ring))
    mapping = np.arange(count)
    mapping[ring] = duplicate
    t = t.copy()
    t[face] = mapping[t[face]]
    rim = p[ring]
    center = rim.mean(0)
    n = np.cross(rim - center, np.roll(rim, -1, axis=0) - center).sum(0)
    n /= np.linalg.norm(n)
    pts = [p, rim + n * 0.13]
    faces = [t]
    tex = [uv]
    idx = count + len(rim)
    for h, outer in [(True, duplicate), (False, ring[::-1])]:
        coords = rim + n * 0.13 if h else rim[::-1]
        # Four concentric curved ribbons close the split. Both use neighbouring
        # UVs from their own material, including the colour at the perimeter.
        outeruv = np.empty((len(p) + len(rim), 2), "f4")
        outeruv[t[face if h else ~face].ravel()] = uv[face if h else ~face].reshape(-1, 2)
        lip = outeruv[outer].copy()
        for shrink, bias in [(0.76, 0.8), (0.48, 1.4), (0.22, 1.7)]:
            inner = np.arange(idx, idx + len(rim))
            idx += len(rim)
            pts.append(center + (coords - center) * shrink + n * bias * (1 if h else -1))
            f = np.r_[
                np.c_[np.roll(outer, -1), outer, inner],
                np.c_[np.roll(outer, -1), inner, np.roll(inner, -1)],
            ]
            faces.append(f)
            tex.append(
                np.r_[
                    np.stack([np.roll(lip, -1, axis=0), lip, lip], 1),
                    np.stack([np.roll(lip, -1, axis=0), lip, np.roll(lip, -1, axis=0)], 1),
                ]
            )
            outer = inner
        pts.append((center + n * 1.8 * (1 if h else -1))[None])
        faces.append(np.c_[np.roll(outer, -1), outer, np.full(len(rim), idx)])
        idx += 1
        tex.append(np.stack([np.roll(lip, -1, axis=0), lip, lip], 1))
    p = np.concatenate(pts)
    t = np.concatenate(faces)
    uv = np.concatenate(tex)
    # The fused patch has a strip of painted linen and a hanging tassel on its
    # hair side. Rebuild only that compromised lock from an intact cross-section.
    # Preserve the separate tassel on the cloak in the original sculpt position.
    edges = t[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    g = coo_matrix((np.ones(len(edges), "u1"), edges.T), shape=(len(p),) * 2).tocsr()

    def islands(mask):
        ids = np.flatnonzero(mask)
        _, labels = connected_components(g[ids][:, ids], directed=False)
        return [ids[labels == i] for i in np.unique(labels)]

    tail = next(a for a in islands(p[:, 1] > 316) if 405 < p[a, 1].max() < 421 and p[a, 0].min() > 350)
    removed = np.zeros(len(p), bool)
    removed[tail] = True
    tassel = next(a for a in islands(removed & (p[:, 1] > 351)) if p[a, 1].max() > 408)
    removed[tassel] = False
    kept = removed[t].sum(1) < 2
    t, uv = t[kept], uv[kept]
    outer = t[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    hashes = np.min(outer, 1).astype("int64") * len(p) + np.max(outer, 1)
    _, first, counts = np.unique(hashes, return_index=True, return_counts=True)
    rimEdges = outer[first[counts == 1]]
    following = dict(rimEdges.tolist())
    pts = [p]
    faces = [t]
    tex = [uv]
    idx = len(p)
    lut = np.empty((len(p), 2), "f4")
    lut[t.ravel()] = uv.reshape(-1, 2)
    while following:
        start = next(iter(following))
        ring = []
        current = start
        while current in following:
            ring.append(current)
            current = following.pop(current)
        assert current == start
        ring = np.array(ring)
        coords = p[ring]
        center = coords.mean(0)
        lip = lut[ring]
        is_tassel = center[1] > 340
        direction = np.array([0.15, -1, 0.05]) if is_tassel else np.array([0.24, 1, -0.48])
        length = 2 if is_tassel else np.clip(1.5 * np.ptp(coords, axis=0).max(), 12, 37)
        prev = ring
        for fraction in [0.22, 0.47, 0.70, 0.88]:
            inner = np.arange(idx, idx + len(ring))
            idx += len(ring)
            offset = direction * length * fraction + np.array([4, 0, 2]) * np.sin(np.pi * fraction)
            pts.append(center + offset + (coords - center) * (1 - fraction) ** 0.70)
            faces.append(
                np.r_[
                    np.c_[np.roll(prev, -1), prev, inner],
                    np.c_[np.roll(prev, -1), inner, np.roll(inner, -1)],
                ]
            )
            tex.append(
                np.r_[
                    np.stack([np.roll(lip, -1, axis=0), lip, lip], 1),
                    np.stack([np.roll(lip, -1, axis=0), lip, np.roll(lip, -1, axis=0)], 1),
                ]
            )
            prev = inner
        pts.append((center + direction * length)[None])
        faces.append(np.c_[np.roll(prev, -1), prev, np.full(len(prev), idx)])
        idx += 1
        tex.append(np.stack([np.roll(lip, -1, axis=0), lip, lip], 1))
    p = np.concatenate(pts)
    t = np.concatenate(faces)
    uv = np.concatenate(tex)
    used, local = np.unique(t, return_inverse=True)
    p = p[used]
    t = local.reshape(-1, 3).astype("i4")
    x, y, z = p.T
    mask = (x > 345) & (y > 278) & (y < 430) & (z < 279)
    ids = np.flatnonzero(mask)
    ed = t[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    g = coo_matrix((np.ones(len(ed), "u1"), ed.T), shape=(len(p),) * 2).tocsr()
    _, labels = connected_components(g[ids][:, ids], directed=False)
    hair = np.zeros(len(p), bool)
    cloth = hair.copy()
    for label in np.unique(labels):
        group = ids[labels == label]
        if y[group].min() < 282:
            hair[group] = True
        else:
            cloth[group] = True
    assert x[hair].max() < 480 and x[cloth].max() > 500
    return p, t, uv, hair, cloth
