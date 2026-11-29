"""Split long portrait edges conformingly, keeping UV islands and the original skin."""

import numpy as np


def midpoint_skin(joints, weights, ends):
    """Average influences by joint identity; two neighbours can store different palettes."""
    a, b = ends.T
    ji = np.concatenate((joints[a], joints[b]), axis=1)
    w = np.concatenate((weights[a], weights[b]), axis=1).astype(float)
    merged = np.zeros((len(a), int(joints.max()) + 1))
    np.add.at(merged, (np.arange(len(a))[:, None], ji), w)
    ids = np.argsort(-merged, axis=1, kind="stable")[:, :4]
    w = np.take_along_axis(merged, ids, axis=1)
    w /= w.sum(axis=1, keepdims=True)
    if np.issubdtype(weights.dtype, np.integer):
        total = np.iinfo(weights.dtype).max
        w = np.rint(w * total)
        w[:, 0] += total - w.sum(axis=1)
    return ids.astype(joints.dtype), w.astype(weights.dtype)


def split_faces(tris, mids):
    """A shared midpoint is inserted on every incident face, including the transition ring."""
    counts = (mids >= 0).sum(axis=1)
    result = [tris[counts == 0]]
    for edges in (1, 2, 3):
        rows = np.flatnonzero(counts == edges)
        if not len(rows):
            continue
        t, m = tris[rows], mids[rows]
        if edges == 3:
            for k in range(3):
                result.append(np.column_stack((t[:, k], m[:, k], m[:, (k - 1) % 3])))
            result.append(m)
            continue
        first = (m >= 0).argmax(axis=1) if edges == 1 else ((m < 0).argmax(axis=1) + 1) % 3
        order = (first[:, None] + np.arange(3)) % 3
        a, b, c = np.take_along_axis(t, order, axis=1).T
        ab, bc, _ = np.take_along_axis(m, order, axis=1).T
        children = (
            [(a, ab, c), (ab, b, c)] if edges == 1 else [(a, ab, c), (ab, b, bc), (ab, bc, c)]
        )
        result.extend(np.column_stack(v) for v in children)
    return np.concatenate(result)


def refine_edges(streams, triangles, limits):
    """limits(position) depends only on bind-space coordinates, also at duplicated UV seams."""
    tris = triangles.astype(np.int64)
    vertex_limit = limits(streams["POSITION"])
    region = np.isfinite(vertex_limit)[tris].any(axis=1)
    unchanged, active = tris[~region], tris[region]
    for _ in range(5):
        pos = streams["POSITION"]
        edges = np.sort(active[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2), axis=1)
        ends, remap = np.unique(edges, axis=0, return_inverse=True)
        a, b = ends.T
        length = np.linalg.norm(pos[a] - pos[b], axis=1)
        split = length > np.minimum(vertex_limit[a], vertex_limit[b])
        if not np.any(split):
            break
        edge_id = np.full(len(ends), -1, dtype=np.int64)
        edge_id[split] = len(pos) + np.arange(split.sum())
        ends = ends[split]
        a, b = ends.T
        joints, weights = midpoint_skin(streams["JOINTS_0"], streams["WEIGHTS_0"], ends)
        new = {"JOINTS_0": joints, "WEIGHTS_0": weights}
        for k, values in streams.items():
            if k not in new:
                # Float64 also prevents overflow in byte pigment coverage.
                mean = (values[a].astype(float) + values[b]) * 0.5
                if k == "NORMAL":
                    mean /= np.maximum(np.linalg.norm(mean, axis=1, keepdims=True), 1e-12)
                if np.issubdtype(values.dtype, np.integer):
                    mean = np.rint(mean)
                new[k] = mean.astype(values.dtype)
        for k in streams:
            streams[k] = np.concatenate((streams[k], new[k]))
        vertex_limit = np.concatenate((vertex_limit, limits(new["POSITION"])))
        active = split_faces(active, edge_id[remap.ravel()].reshape(-1, 3))
    return np.concatenate((unchanged, active))
