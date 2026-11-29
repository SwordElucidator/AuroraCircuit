"""Skin the posed Celestial Scholar, including the separate rings above her right palm."""

import numpy as np
from scipy.sparse import coo_matrix, diags
from scipy.sparse.csgraph import connected_components, dijkstra
from selene_veil import ramp

# Joint centres in the original FBX, measured from front and side depth renders.
PIVOTS = {
    "Hips": (0.105, 0.105, 0.000),
    "Spine": (0.114, 0.245, -0.012),
    "Spine01": (0.119, 0.438, -0.029),
    "Head": (0.093, 0.613, -0.046),
    "RightArm": (-0.023, 0.519, -0.026),
    "RightForeArm": (-0.132, 0.328, 0.099),
    "RightHand": (-0.222, 0.466, 0.198),
    "LeftArm": (0.269, 0.493, -0.080),
    "LeftForeArm": (0.323, 0.247, -0.013),
    "LeftHand": (0.249, 0.305, 0.119),
    "RightUpLeg": (0.029, 0.066, 0.039),
    "RightLeg": (0.027, -0.347, 0.110),
    "RightFoot": (0.008, -0.823, 0.089),
    "LeftUpLeg": (0.184, 0.061, -0.033),
    "LeftLeg": (0.148, -0.353, -0.052),
    "LeftFoot": (0.265, -0.772, -0.210),
}
OFFSET = np.array([-0.105, 0.950088, 0.020], dtype="f4")


def segment(p, a, b):
    delta = b - a
    t = np.clip(((p - a) @ delta) / (delta @ delta), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * delta), axis=1), t


def influences(p, tri, names):
    x, y, z = p.T
    chain = {}
    for side, palm, toe in [
        ("Right", (-0.330, 0.520, 0.210), (0.064, -0.922, 0.175)),
        ("Left", (0.177, 0.355, 0.153), (0.252, -0.918, -0.135)),
    ]:
        for kind, bones, end in [
            ("arm", ["Arm", "ForeArm", "Hand"], palm),
            ("leg", ["UpLeg", "Leg", "Foot"], toe),
        ]:
            pts = [np.array(PIVOTS[side + b]) for b in bones] + [np.array(end)]
            chain[side, kind] = [segment(p, a, b) for a, b in zip(pts, pts[1:])]
    # Follow the mesh around the bent elbows. Euclidean weights alone jump
    # across the air gap between the raised hand, the book and the two sleeves.
    a = tri.ravel()
    b = tri[:, [1, 2, 0]].ravel()
    length = np.linalg.norm(p[a] - p[b], axis=1).clip(0.0001, 0.15)
    graph = coo_matrix((length, (a, b)), shape=(len(p), len(p))).tocsr()
    graph = graph.maximum(graph.T)
    _, island = connected_components(graph, directed=False)
    body = np.bincount(island).argmax()
    globe = island != body
    seeds = np.zeros(len(p), "u1")
    seeds[(y < 0.49) & (y > -0.08)] = 2
    seeds[(y > 0.602) | ((y > 0.515) & (z < -0.10))] = 1
    for i, side in enumerate(["Right", "Left"]):
        arm, leg = chain[side, "arm"], chain[side, "leg"]
        ad = np.minimum.reduce([d for d, _ in arm])
        ld = np.minimum.reduce([d for d, _ in leg])
        # Leave the joint boundary unseeded, including the left hand's
        # contact with the front cover. Nearby surface seeds resolve it.
        seeds[(ad < 0.124) & (y > 0.19) & (y < 0.57)] = 0
        seeds[(ad < 0.079) & (y > 0.203) & (y < 0.558)] = 3 + 2 * i
        if side == "Right":
            seeds[(x < -0.175) & (y > 0.365) & (z > 0.086)] = 3
        else:
            seeds[
                (x > 0.095) & (x < 0.277) & (y > 0.364) & (y < 0.49) & (z > 0.065)
            ] = 2
        seeds[(ld < 0.10) & (y < -0.105)] = 4 + 2 * i
        seeds[(ld < 0.135) & (y < -0.47)] = 4 + 2 * i
    seeds[globe] = 3
    seed = np.flatnonzero(seeds)
    _, _, nearest = dijkstra(
        graph, indices=seed, min_only=True, return_predecessors=True
    )
    mass = np.eye(7, dtype="f4")[seeds[nearest]][:, 1:].copy()
    graph.data = 1 / graph.data
    avg = diags(1 / np.maximum(np.asarray(graph.sum(axis=1)).ravel(), 1)) @ graph
    for _ in range(18):
        mass = 0.2 * mass + 0.8 * (avg @ mass)
    joints = np.empty((len(p), 4), "u1")
    weights = np.empty((len(p), 4), "f4")
    for i in range(0, len(p), 65536):
        s = slice(i, i + 65536)
        h = y[s]
        head, trunk, ra, rl, la, ll = mass[s].T
        w = np.zeros((len(h), len(names)), "f4")
        neck = ramp(h, 0.536, 0.617)
        w[:, names.index("Head")] = head + trunk * neck
        torso = trunk * (1 - neck)
        for bone, lo, hi in [("Spine01", 0.258, 0.414), ("Spine", 0.105, 0.246)]:
            v = torso * ramp(h, lo, hi)
            w[:, names.index(bone)] = v
            torso -= v
        w[:, names.index("Hips")] = torso
        for side, arm, leg in [("Right", ra, rl), ("Left", la, ll)]:
            for kind, amount, bones in [
                ("arm", arm, ["Arm", "ForeArm", "Hand"]),
                ("leg", leg, ["UpLeg", "Leg", "Foot"]),
            ]:
                ds, ts = zip(*chain[side, kind])
                dist = np.stack([v[s] for v in ds], axis=1)
                blend = np.exp(-(dist**2 - dist.min(1)[:, None] ** 2) / 0.00125)
                along = (
                    blend * (np.stack([v[s] for v in ts], axis=1) + np.arange(3))
                ).sum(1) / blend.sum(1)
                middle = ramp(along, 0.72, 1.28)
                end = ramp(along, 1.77, 2.18)
                for bone, factor in zip(bones, [1 - middle, middle - end, end]):
                    w[:, names.index(side + bone)] += amount * factor
        w[globe[s]] = 0
        w[globe[s], names.index("RightHand")] = 1
        top = np.argsort(-w, axis=1, kind="stable")[:, :4]
        val = np.take_along_axis(w, top, axis=1)
        joints[s] = top
        weights[s] = val / val.sum(1, keepdims=True)
    return joints, weights


def book_coordinates(p):
    book_axes = np.array(
        [
            [0.71457, -0.11676, -0.68975],
            [0.26830, 0.95632, 0.11607],
            [0.64607, -0.26800, 0.71468],
        ],
        dtype="f4",
    )
    return ((p - [0.21167, 0.45623, 0.17504]) @ book_axes.T).T


def free_book(p, normals, corners, joints, weights, names):
    """Open the contact seam behind the book so swinging it cannot pull the jacket."""
    u, v, d = book_coordinates(p)
    inside = (
        (u > -0.012)
        & (u < 0.174)
        & (v > -0.214)
        & (v < 0.009)
        & (d > -0.054)
        & (d < 0.019)
    )
    # Include the fingers gripping the spine, through the base of the palm.
    inside |= (
        (u > -0.038)
        & (u < 0.112)
        & (v > -0.192)
        & (v < -0.042)
        & (d > -0.029)
        & (d < 0.075)
    )
    triangles = corners.reshape(-1, 3, 3).copy()
    ids = triangles[:, :, 0]
    held = inside[ids].sum(axis=1) >= 2
    book = triangles[held].copy()
    edges = book[:, [0, 1, 2], 0].ravel()
    ends = book[:, [1, 2, 0], 0].ravel()
    pair = np.sort(np.stack((edges, ends), axis=1), axis=1)
    _, first, count = np.unique(pair, axis=0, return_index=True, return_counts=True)
    take = first[count == 1]
    seam = np.stack((edges[take], ends[take]), axis=1)
    border = np.unique(seam)
    held_ids = np.unique(book[:, :, 0])
    new_id = np.arange(len(p), dtype="i4")
    new_id[border] = np.arange(len(border)) + len(p)
    triangles[held, :, 0] = new_id[book[:, :, 0]]
    pos = np.concatenate([p, p[border]])
    j = np.concatenate([joints, joints[border]])
    w = np.concatenate([weights, weights[border]])
    wrist, chest = names.index("LeftHand"), names.index("Spine01")
    j[new_id[held_ids], 0] = wrist
    w[new_id[held_ids]] = [1, 0, 0, 0]
    # A contact loop around the wrist can follow the palm on both sides.
    # The other loops expose the navy cloth that was underneath the book.

    local = np.searchsorted(border, seam)
    graph = coo_matrix(
        (np.ones(len(seam)), local.T), shape=(len(border), len(border))
    ).tocsr()
    total, groups = connected_components(graph, directed=False)
    caps, centres, cap_normals, cap_joints = [], [], [], []
    # A single point on the original navy lapel colours the new interior.
    distance = np.linalg.norm(p - [-0.043, 0.446, 0.048], axis=1)
    samples = np.flatnonzero(corners[:, 0] == distance.argmin())
    cloth_uv = corners[samples[0], 2]
    anchor = np.zeros(len(p), dtype="u1")
    for group in range(total):
        loop = seam[groups[local[:, 0]] == group]
        rim = np.unique(loop)
        center = p[rim].mean(0)
        wrist_seam = np.median(d[rim]) > -0.038
        outside = wrist if wrist_seam else chest
        anchor[rim] = outside + 1
        direction = np.cross(p[loop[:, 0]] - center, p[loop[:, 1]] - center).sum(0)
        direction /= max(np.linalg.norm(direction), 1e-10)
        for index, normal, bone in [
            (loop, direction, outside),
            (new_id[loop[:, ::-1]], -direction, wrist),
        ]:
            cap = np.empty((len(loop), 3, 3), "i4")
            cap[:, :2, 0] = index
            cap[:, 2, 0] = len(pos) + len(centres)
            cap[:, :, 1] = len(normals) + len(centres)
            cap[:, :, 2] = cloth_uv
            caps.append(cap)
            centres.append(center)
            cap_normals.append(normal)
            cap_joints.append([bone, 0, 0, 0])
    # Ease the contact into the cuff or the chest along the remaining mesh.
    # The two surfaces are millimetres apart in space and separate in motion.
    surface = ids[~held]
    a, b = surface.ravel(), surface[:, [1, 2, 0]].ravel()
    length = np.linalg.norm(p[a] - p[b], axis=1).clip(0.0001, 0.15)
    surface_graph = coo_matrix((length, (a, b)), shape=(len(p), len(p))).tocsr()
    distances, _, owner = dijkstra(
        surface_graph.maximum(surface_graph.T),
        min_only=True,
        indices=np.flatnonzero(anchor),
        return_predecessors=True,
        limit=0.18,
    )
    near = np.flatnonzero(np.isfinite(distances))
    mix = (1 - ramp(distances[near], 0.032, 0.17)).astype("f4")
    full = np.zeros((len(near), len(names)), dtype="f4")
    rows = np.arange(len(near))
    for k in range(4):
        full[rows, j[near, k]] += (1 - mix) * w[near, k]
    full[rows, anchor[owner[near]] - 1] += mix
    selected = np.argsort(-full, axis=1, kind="stable")[:, :4]
    values = np.take_along_axis(full, selected, axis=1)
    j[near] = selected
    w[near] = values / values.sum(1, keepdims=True)
    return (
        np.vstack([pos, centres]).astype("f4"),
        np.vstack([normals, cap_normals]).astype("f4"),
        np.concatenate([triangles, *caps]).reshape(-1, 3),
        np.vstack([j, cap_joints]).astype("u1"),
        np.vstack([w, np.tile([1, 0, 0, 0], (len(centres), 1))]).astype("f4"),
    )
