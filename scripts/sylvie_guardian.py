"""Bind the posed Emerald Elven Guardian scan; the game animates its own sword and shield."""

import itertools
from io import BytesIO
from zipfile import ZipFile

import numpy as np
from meshy_fbx import read_mesh
from PIL import Image
from scipy.sparse import coo_matrix, diags
from scipy.sparse.csgraph import (
    breadth_first_order,
    connected_components,
    dijkstra,
    maximum_flow,
)
from scipy.spatial.transform import Rotation
from selene_veil import ramp

# Source landmarks in metres, sampled on the textured surface.
EYES_MOUTH = np.array(
    [[0.1237, 0.6910, 0.0840], [0.2122, 0.6854, 0.0509], [0.1674, 0.6242, 0.0860]]
)
CENTRE = {
    "Hips": (0.081, 0.11, -0.015),
    "Spine02": (0.078, 0.225, -0.008),
    "Spine01": (0.083, 0.35, -0.008),
    "Spine": (0.107, 0.46, -0.008),
    "neck": (0.144, 0.548, 0.003),
    "Head": (0.154, 0.624, 0.005),
    "headfront": (0.19, 0.66, 0.113),
    "head_end": (0.151, 0.88, -0.018),
}
LIMBS = {
    "Right": [
        (0.048, 0.49, -0.034),
        (-0.004, 0.478, -0.047),
        (-0.145, 0.228, -0.046),
        (-0.247, 0.055, -0.032),
        (0.012, 0.07, -0.07),
        (0.035, -0.397, -0.115),
        (-0.078, -0.831, -0.231),
        (-0.035, -0.924, -0.143),
    ],
    "Left": [
        (0.167, 0.491, -0.001),
        (0.251, 0.51, 0.003),
        (0.393, 0.39, 0.102),
        (0.399, 0.201, 0.183),
        (0.163, 0.075, 0.052),
        (0.147, -0.388, 0.213),
        (0.22, -0.831, 0.327),
        (0.298, -0.926, 0.39),
    ],
}
BONES = ["Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase"]


def unit(p):
    return p / np.maximum(np.linalg.norm(p, axis=-1, keepdims=True), 1e-12)


def frame(across, upward):
    x = unit(across)
    y = unit(upward - x * (upward @ x))
    return np.stack((x, y, np.cross(x, y)))


def rest_frames(names, centre=CENTRE, limbs=LIMBS, eyes_mouth=EYES_MOUTH):
    coordinates = dict(centre)
    parents = dict(
        zip(
            list(centre)[1:],
            ["Hips", "Spine02", "Spine01", "Spine", "neck", "Head", "Head"],
        )
    )
    for side, coords in limbs.items():
        coordinates.update({side + b: c for b, c in zip(BONES, coords)})
        for bone, parent in zip(
            BONES,
            [
                "Spine",
                side + "Shoulder",
                side + "Arm",
                side + "ForeArm",
                "Hips",
                side + "UpLeg",
                side + "Leg",
                side + "Foot",
            ],
        ):
            parents[side + bone] = parent
    p = np.array([coordinates[n] for n in names])
    left, right = eyes_mouth[:2]
    # Unwind the sculpt's yaw. Aligning the eye-to-lip plane vertically
    # would bake in a downward head tilt and shorten the visible eyelids.
    across = right - left
    head = frame([across[0], 0, across[2]], np.array([0, 1, 0]))
    torso = frame(
        p[names.index("LeftArm")] - p[names.index("RightArm")],
        p[names.index("neck")] - p[names.index("Hips")],
    )
    t = np.zeros_like(p)
    rotations = np.zeros((len(names), 3, 3))
    for i, name in enumerate(names):
        sign = -1 if name.startswith("Right") else 1
        parent = names.index(parents[name]) if name in parents else None
        rot = torso
        if name in ("neck", "Head", "headfront", "head_end"):
            rot = head
        elif name.endswith(("Arm", "Leg", "Shoulder", "Foot")):
            child = next(k for k, n in enumerate(names) if parents.get(n) == name)
            a = unit(torso @ (p[child] - p[i]))
            if name.endswith("Foot"):
                toe = p[child] - p[i]
                rot = Rotation.from_rotvec(
                    [0, -np.arctan2(toe[0], toe[2]), 0]
                ).as_matrix()
            else:
                if name.endswith("Arm"):
                    dest = [sign * 0.58, -0.84, 0.12 if "Fore" in name else -0.04]
                elif name.endswith("Shoulder"):
                    dest = [sign, -0.03, 0]
                else:
                    dest = [sign * 0.025, -1, 0.055 if "Up" in name else -0.055]
                b = unit(dest)
                axis = np.cross(a, b)
                rot = (
                    Rotation.from_rotvec(
                        unit(axis) * np.arctan2(np.linalg.norm(axis), a @ b)
                    ).as_matrix()
                    @ torso
                )
        elif name.endswith(("Hand", "ToeBase")):
            rot = rotations[parent]
        rotations[i] = rot
        if parent is not None:
            delta = p[i] - p[parent]
            offset = rotations[parent] @ delta
            if name.endswith("UpLeg"):
                offset = np.array([sign * 0.094, -0.04, 0])
            elif name.endswith("Shoulder"):
                offset = np.array([sign * 0.054, 0.035, 0])
            elif name in ("Spine02", "Spine01", "Spine", "neck", "Head"):
                offset = np.array([0, np.linalg.norm(delta), 0])
            t[i] = t[parent] + offset
    return p, t, rotations


def split_gear(p, t, rgb):
    x, y, z = p.T
    r, g, b = rgb.astype("f").T
    plane = z + 0.75 * x
    hx = np.interp(y, [0.12, 0.22, 0.39, 0.48, 0.54], [0.399, 0.40, 0.40, 0.342, 0.265])
    hz = np.interp(
        y, [0.12, 0.22, 0.39, 0.48, 0.54], [0.212, 0.17, 0.121, 0.075, 0.015]
    )
    arm = (abs(x - hx) < 0.08) & (abs(z - hz) < 0.09) & (y > 0.102) & (y < 0.555)
    forearm = (abs(x - hx) < 0.026) & (abs(z - hz) < 0.020) & (y > 0.132) & (y < 0.49)
    shoulder = (plane < 0.29) & (x > 0.16) & (y > 0.31)
    shade = (x > 0.115) & (plane > 0.28) & (y > -0.17) & (y < 0.76)
    shield = shade & ((plane > 0.43) & ~arm | (plane > 0.555)) & (y > 0.08)
    shield |= (x > 0.56) & (y > 0.01) & (plane > 0.365)
    # Seed the tapered blade, both sides of the handle, and the raised wrist cuff separately.
    bx = np.interp(
        y, [-0.76, -0.22, -0.065, 0.012, 0.14], [-0.619, -0.382, -0.293, -0.251, -0.134]
    )
    bz = np.interp(
        y, [-0.76, -0.22, -0.065, 0.012, 0.14], [0.236, 0.056, 0.000, -0.031, -0.092]
    )
    dx = abs(x - bx)
    dz = abs(z - bz)
    tube = (dx < 0.16) & (dz < 0.13) & (y < 0.16) & (y > -0.79)
    teal = (g - r > 18) & (g > b - 14)
    sword = tube & (
        (y < -0.07) & teal | ((y < -0.088) | (y > 0.095)) & (dx < 0.018) & (dz < 0.025)
    )
    palm = (
        tube
        & (y > -0.025)
        & (y < 0.06)
        & (r > 167)
        & (r - g > 11)
        & (dx < 0.06)
        & (dz < 0.07)
    )
    cuff = (
        tube
        & (y > 0.075)
        & (abs(x - (-0.245 + 0.55 * (y - 0.075))) < 0.018)
        & (abs(z + 0.022) < 0.028)
    )
    cloth = tube & (y < -0.10) & (dx > 0.08) & (dz > 0.055) & ~teal
    train = shade & (y < 0.075) & (z + 0.7 * x < 0.41)
    body = (~shade & ~tube) | forearm | shoulder | palm | cuff | cloth | train
    seeds = np.zeros(len(p), "u1")
    seeds[body] = 1
    seeds[(sword | shield) & ~body] = 2
    # Merge all fixed labels into terminals. Only the ambiguous wrist/cape contacts
    # take part in the flow network. Colour discontinuities cost less to cut.
    return cut_ownership(p, t, rgb, seeds)


def cut_ownership(p, t, rgb, seeds):
    unknown = np.flatnonzero(seeds == 0)
    ix = np.empty(len(p), "i")
    ix[unknown] = np.arange(len(unknown)) + 2
    ix[seeds == 1] = 0
    ix[seeds == 2] = 1
    a = t.ravel()
    b = t[:, [1, 2, 0]].ravel()
    keep = (ix[a] != ix[b]) & ((seeds[a] == 0) | (seeds[b] == 0))
    a = a[keep]
    b = b[keep]
    delta = np.abs(rgb[a].astype("f") - rgb[b]).max(1)
    weight = (
        np.rint(
            1000
            * np.minimum(0.006, np.linalg.norm(p[a] - p[b], axis=1))
            * 40
            / (1 + delta * 0.08)
        )
        .astype("i")
        .clip(1, 500)
    )
    n = len(unknown) + 2
    graph = coo_matrix((weight, (ix[a], ix[b])), shape=(n, n)).tocsr()
    graph = graph + graph.T
    cut = maximum_flow(graph, 0, 1)
    res = (graph - cut.flow).tocsr()
    res.eliminate_zeros()
    connected = breadth_first_order(res, 0, directed=True, return_predecessors=False)
    active = np.zeros(n, bool)
    active[connected] = True
    return active[ix]


def disarm(points, normals, corners, rgb, classifier=split_gear):
    triangles = corners[:, 0].reshape(-1, 3)
    body = classifier(points, triangles, rgb)
    keep = body[triangles].sum(1) >= 2
    # Only the mixed contact triangles can contribute cut edges. Pair their
    # opposite half-edges, then close each remaining wrist or dress boundary.
    mixed = keep & ~body[triangles].all(1)
    contact = corners.reshape(-1, 3, 3)[mixed]
    edges = np.concatenate([contact[:, [i, (i + 1) % 3]] for i in range(3)])
    edges = edges[body[edges[:, 0, 0]] != body[edges[:, 1, 0]]]
    key = np.sort(edges[:, :, 0].astype("int64"), axis=1)
    _, first, count = np.unique(
        key[:, 0] * len(points) + key[:, 1], return_index=True, return_counts=True
    )
    edges = edges[first[count == 1]]
    outgoing = {}
    for i, (a, b) in enumerate(edges[:, :, 0]):
        outgoing.setdefault(a, []).append(i)
    caps, centres, norm = [], [], []
    for start in range(len(edges)):
        a = edges[start, 0, 0]
        if not outgoing.get(a):
            continue
        v, loop = a, []
        while outgoing.get(v):
            edge = edges[outgoing[v].pop()]
            loop.append(edge)
            v = edge[1, 0]
            if v == a:
                break
        if len(loop) < 3 or v != a:
            continue
        edge = np.array(loop)
        coords = points[edge[:, 0, 0]]
        mid = coords.mean(0)
        normal = unit(np.cross(points[edge[:, 1, 0]] - mid, coords - mid).sum(0))
        k = len(centres)
        centres.append(mid)
        norm.append(normal)
        cap = np.empty((len(edge), 3, 3), dtype="i4")
        cap[:, :2] = edge[:, ::-1]
        cap[:, :, 1] = len(normals) + k
        cap[:, 2] = [len(points) + k, len(normals) + k, 0]
        # Sample the adjacent glove, skin or lace chart at each short edge;
        # the opposite side of a packed atlas may contain unrelated colours.
        cap[:, 2, 2] = cap[:, 0, 2]
        caps.append(cap)
    corners = corners.reshape(-1, 3, 3)[keep]
    if caps:
        points = np.vstack([points, np.array(centres, "f")])
        normals = np.vstack([normals, np.array(norm, "f")])
        corners = np.concatenate([corners, *caps])
        rgb = np.vstack([rgb, *[rgb[c[0, 0, 0]][None, :] for c in caps]])
    return points, normals, corners.reshape(-1, 3), rgb


def distance(points, a, b):
    v = b - a
    t = np.clip((points - a) @ v / (v @ v), 0, 1)
    return np.linalg.norm(points - a - t[:, None] * v, axis=1)


def influences(p, tri, rgb, names, pivots):
    x, y, z = p.T
    red, green, blue = rgb.astype("f").T
    # Propagate ownership on the actual surface: a lock crossing a wrist and
    # a skirt crossing a knee must move independently at these intersections.
    labels = np.zeros(len(p), np.uint8)
    scores = np.full(len(p), 0.70, "f")
    hair = (red > green * 1.19) & (blue > green * 0.88) & (red > 128) & (y > 0.045)
    hair &= (z < -0.072) | (x < -0.07) | (y > 0.59)
    labels[hair] = 1
    labels[y > 0.587] = 1
    core = ((y > 0.11) & (y < 0.495) & (abs(x - 0.088) < 0.095) & (z > -0.17)) | (
        (y < 0.12) & (y > -0.64) & ((green > red * 0.91) | (abs(red - blue) < 17))
    )
    labels[core & ~hair] = 2
    for s, side in enumerate(("Right", "Left")):
        for j, limb in enumerate(
            (["Arm", "ForeArm", "Hand"], ["UpLeg", "Leg", "Foot"])
        ):
            ids = [names.index(side + n) for n in limb]
            end = (
                pivots[ids[-1]] + (pivots[ids[-1]] - pivots[ids[-2]]) * 0.29
                if j == 0
                else pivots[names.index(side + "ToeBase")]
            )
            chain = [*pivots[ids], end]
            d = np.minimum.reduce(
                [distance(p, a, b) for a, b in itertools.pairwise(chain)]
            )
            if j == 0:
                good = (d < 0.069) & (y < 0.535) & (y > -0.055) & ~hair
                good &= (x < 0.02) if s == 0 else (x > 0.235)
            else:
                flesh = (red - green > 16) & (red > 135) & (blue < green * 1.1)
                good = (
                    ((d < 0.095) & flesh) | (d < 0.051) | (y < -0.77) & (d < 0.17)
                ) & (y < 0.035)
            use = good & (d < scores)
            labels[use] = 3 + s * 2 + j
            scores[use] = d[use]
    # Seed flowing green panels and ivory scallops away from both calf lines.
    labels[
        (y < 0.12)
        & (labels == 0)
        & (scores > 0.69)
        & ((green >= red * 0.91) | (abs(red - blue) < 18))
    ] = 2
    # Every node (including discarded weapon vertices) has a finite fallback.
    kept = np.unique(tri)
    compact = np.full(len(p), -1, "i")
    compact[kept] = np.arange(len(kept))
    t = compact[tri]
    a = t.ravel()
    b = t[:, [1, 2, 0]].ravel()
    length = np.linalg.norm(p[kept[a]] - p[kept[b]], axis=1).clip(0.00012, 0.1)
    graph = coo_matrix((length, (a, b)), shape=(len(kept), len(kept))).tocsr()
    graph = graph.maximum(graph.T)
    # The stepped legs pass behind pale ribbons. Below these two transverse
    # sections their surface islands can be followed unambiguously to the soles.
    for ceiling in (-0.275, -0.060):
        below = np.flatnonzero(y[kept] < ceiling)
        _, island = connected_components(graph[below][:, below], directed=False)
        actual = kept[below]
        for code, sign in [(4, -1), (6, 1)]:
            sole = (y[actual] < -0.90) & (sign * z[actual] > 0.085)
            island_id = np.bincount(island[sole]).argmax()
            if ceiling == -0.275:
                if sign == -1:
                    labels[actual] = 2
                labels[actual[island == island_id]] = code
            elif sign == 1:
                labels[actual[island == island_id]] = code
    # Each hand is a separate connected surface below the sleeve's contact
    # with the bodice. Carry the whole cuff, including pink reflected light.
    for side, code, ceiling, grip in [
        ("Right", 3, 0.40, [-0.263, 0.017, -0.035]),
        ("Left", 5, 0.465, [0.401, 0.153, 0.197]),
    ]:
        upper, elbow, wrist = np.array(LIMBS[side][1:4])
        tip = wrist + 0.34 * (wrist - elbow)
        chain = [upper, elbow, wrist, tip]
        radius = np.minimum.reduce(
            [distance(p[kept], a, b) for a, b in itertools.pairwise(chain)]
        )
        near_arm = np.flatnonzero((radius < 0.14) & (y[kept] < ceiling))
        actual = kept[near_arm]
        _, island = connected_components(graph[near_arm][:, near_arm], directed=False)
        palm = np.linalg.norm(p[actual] - grip, axis=1) < 0.033
        arm_island = np.bincount(island[palm]).argmax()
        not_arm = actual[(island != arm_island) & (labels[actual] == code)]
        labels[not_arm] = np.where(hair[not_arm], 1, 0)
        labels[actual[island == arm_island]] = code
    seed = np.flatnonzero(labels[kept])
    _, _, near = dijkstra(
        graph, directed=True, indices=seed, min_only=True, return_predecessors=True
    )
    owners = np.where(near >= 0, labels[kept[near.clip(0)]], 2)
    # Smooth surface boundaries before selecting each limb's axial hinge.
    mass = np.eye(7, dtype="f")[owners][:, 1:].copy()
    graph.data = 1 / graph.data
    average = diags(1 / np.maximum(np.asarray(graph.sum(1)).ravel(), 1)) @ graph
    for _ in range(16):
        mass = 0.2 * mass + 0.8 * (average @ mass)
    joints = np.zeros((len(p), 4), "u1")
    weights = np.zeros((len(p), 4), "f")
    weights[:, 0] = 1
    for start in range(0, len(kept), 65536):
        sl = slice(start, start + 65536)
        ids = kept[sl]
        pt = p[ids]
        h = pt[:, 1]
        val = np.zeros((len(ids), len(names)), "f")
        hair, torso, *limbs = mass[sl].T
        head = ramp(h, 0.565, 0.605)
        neck = ramp(h, 0.536, 0.585)
        val[:, names.index("Head")] = hair + torso * head
        val[:, names.index("neck")] = torso * (1 - head) * neck
        body = torso * (1 - neck) * (1 - head)
        for name, lo, hi in [
            ("Spine", 0.28, 0.462),
            ("Spine01", 0.19, 0.336),
            ("Spine02", 0.10, 0.233),
        ]:
            part = body * ramp(h, lo, hi)
            val[:, names.index(name)] = part
            body = body - part
        val[:, names.index("Hips")] = body
        for side, arm, leg in [
            ("Right", limbs[0], limbs[1]),
            ("Left", limbs[2], limbs[3]),
        ]:
            for label, amount, chain, spans in [
                ("Shoulder", arm, ["Arm", "ForeArm", "Hand"], [0.12, 0.105, 0.055]),
                ("Hips", leg, ["UpLeg", "Leg", "Foot"], [0.18, 0.13, 0.08]),
            ]:
                previous = (
                    names.index(side + label) if label != "Hips" else names.index(label)
                )
                for k, (bone, span) in enumerate(zip(chain, spans)):
                    i = names.index(side + bone)
                    direction = (
                        unit(pivots[names.index(side + chain[1])] - pivots[i])
                        if k == 0
                        else unit(pivots[i] - pivots[previous])
                    )
                    if k == 1:
                        direction = unit(
                            direction
                            + unit(pivots[names.index(side + chain[2])] - pivots[i])
                        )
                    f = ramp((pt - pivots[i]) @ direction, -span / 2, span / 2)
                    val[:, previous] += amount * (1 - f)
                    amount = amount * f
                    previous = i
                val[:, previous] += amount
        # The raised left shoulder reaches the chin in the original pose.
        # The gem and gilded neckline follow the chest, and the outer pauldron
        # transitions onto the clavicle. Pink strands lie behind this panel.
        lateral, _, depth = pt.T
        upper_edge = 0.574 + 0.039 * ramp(lateral, 0.15, 0.205)
        panel = (
            ramp(lateral, 0.052, 0.094)
            * ramp(depth, -0.014, 0.039)
            * ramp(h, 0.414, 0.47)
            * (1 - ramp(h, upper_edge - 0.010, upper_edge + 0.006))
        )
        shoulder = ramp(lateral, 0.165, 0.294)
        arm = ramp(lateral, 0.223, 0.347)
        val *= 1 - panel[:, None]
        val[:, names.index("Spine")] += panel * (1 - shoulder)
        val[:, names.index("LeftShoulder")] += panel * shoulder * (1 - arm)
        val[:, names.index("LeftArm")] += panel * shoulder * arm
        ji = np.argsort(-val, axis=1)[:, :4]
        w = np.take_along_axis(val, ji, axis=1)
        joints[ids] = ji
        weights[ids] = w / w.sum(1, keepdims=True)
    return joints, weights


def multiply(a, b):
    xyz = (
        a[..., 3, None] * b[..., :3]
        + b[..., 3, None] * a[..., :3]
        + np.cross(a[..., :3], b[..., :3])
    )
    return np.concatenate(
        [xyz, (a[..., 3] * b[..., 3] - (a[..., :3] * b[..., :3]).sum(-1))[..., None]],
        axis=-1,
    )


def source(archive, names, *, frames=rest_frames, weights_for=influences,
           classifier=split_gear, landmarks=EYES_MOUTH, height=1.74):
    p, n, uv, c, paint = read_mesh(archive)
    c = c.astype("i4")
    raw = len(c) // 3
    atlas = np.asarray(Image.open(BytesIO(paint)).convert("RGB"))
    rgb = np.zeros_like(p, dtype="u1")
    for i in range(0, len(c), 500000):
        v, _, u = c[i : i + 500000].T
        tex = (uv[u] * atlas.shape[1::-1]).astype(int)
        rgb[v] = atlas[
            tex[:, 1].clip(0, atlas.shape[0] - 1), tex[:, 0].clip(0, atlas.shape[1] - 1)
        ]
    p, n, c, rgb = disarm(p, n, c, rgb, classifier)
    P, T, R = frames(names)
    joints, weights = weights_for(p, c[:, 0].reshape(-1, 3), rgb, names, P)
    q = Rotation.from_matrix(R).as_quat()
    dual = 0.5 * multiply(np.c_[T - np.einsum("nij,nj->ni", R, P), np.zeros(len(P))], q)
    posed = np.empty_like(p)
    rot = np.empty((len(p), 4), "f")
    for i in range(0, len(p), 65536):
        sl = slice(i, i + 65536)
        j = joints[sl]
        w = weights[sl]
        sign = np.where((q[j] * q[j[:, 0], None]).sum(2) < 0, -1, 1)
        mix = (w * sign)[:, :, None]
        qr = (q[j] * mix).sum(1)
        length = np.linalg.norm(qr, axis=1)[:, None]
        qr /= length
        d = (dual[j] * mix).sum(1) / length
        posed[sl] = (
            Rotation.from_quat(qr).apply(p[sl])
            + 2 * multiply(d, qr * [-1, -1, -1, 1])[:, :3]
        )
        rot[sl] = qr
    keys = np.ascontiguousarray(c).view("V12").ravel()
    _, first, inv = np.unique(keys, return_index=True, return_inverse=True)
    v, ni, ti = c[first].T
    pos = posed[v].copy()
    floor = pos[:, 1].min()
    scale = height / (pos[:, 1].max() - floor)
    offset = np.array([0, -floor, 0])
    pos = ((pos + offset) * scale).astype("f")
    normal = np.empty_like(pos)
    for i in range(0, len(v), 65536):
        sl = slice(i, i + 65536)
        normal[sl] = Rotation.from_quat(rot[v[sl]]).apply(n[ni[sl]])
    head = names.index("Head")
    marks = ((landmarks - P[head]) @ R[head].T + T[head] + offset) * scale
    targets = dict(zip(names, (T + offset) * scale))
    left, right, mouth = marks
    mid = (left + right) / 2
    horiz, vert, depth = (pos - mid).dot(frame(right - left, mid - mouth).T).T
    horiz /= np.linalg.norm(right - left) * 0.5
    vert /= (mid - mouth) @ frame(right - left, mid - mouth)[1]
    face = (
        (1 - ramp(abs(horiz), 1.3, 2.15))
        * ramp(vert, -1.82, -1.54)
        * (1 - ramp(vert, 0.34, 0.83))
        * ramp(depth, -0.052, -0.02)
    )
    red, green, blue = rgb[v].astype("f").T / 255
    eyes = (1 - ramp(abs(abs(horiz) - 1), 0.42, 0.72)) * (
        1 - ramp(abs(vert), 0.22, 0.39)
    )
    skin = ramp(red - blue, 0.025, 0.12) * ramp(red - green, 0.014, 0.075)
    cov = (1 + 254 * face * np.maximum(skin, eyes)).round().astype("u1")
    metal = ramp(red - blue, 0.11, 0.3) * ramp(green - blue, 0.035, 0.13) * (1 - face)
    cloth = (1 - metal) * (1 - skin * face)
    boot = (1 - ramp(p[v, 1], -0.83, -0.65)) * cloth
    weave = (
        (255 * np.column_stack([metal, cloth - boot, boot, np.zeros(len(v))]))
        .round()
        .clip(0, 255)
        .astype("u1")
    )
    return (
        {
            "POSITION": pos,
            "NORMAL": normal,
            "TEXCOORD_0": uv[ti],
            "JOINTS_0": joints[v],
            "WEIGHTS_0": weights[v],
            "coverage": cov,
            "_WEAVE": weave,
        },
        inv.reshape(-1, 3),
        raw,
        targets,
        marks,
    )


def replace_maps(doc, binary, archive, title="Emerald Elven Guardian"):
    """Keep the tangent and metal/rough channels registered to the V2 UV atlas."""
    with ZipFile(archive) as files:

        def load(suffix):
            return Image.open(
                BytesIO(
                    files.read(next(n for n in files.namelist() if n.endswith(suffix)))
                )
            )

        normal = load("_normal.png").convert("RGB")
        rough = load("_roughness.png").convert("L")
        metal = load("_metallic.png").convert("L")
        orm = Image.merge("RGB", (Image.new("L", rough.size, 255), rough, metal))
        for index, suffix, img, fmt in [
            (1, "tangent normal", normal, "JPEG"),
            (2, "metal and roughness", orm, "PNG"),
        ]:
            buf = BytesIO()
            img.save(buf, fmt, quality=96, subsampling=0)
            data = buf.getvalue()
            if index == len(doc["images"]):
                doc["images"].append({"bufferView": len(doc["bufferViews"])})
                doc["bufferViews"].append({})
                doc["textures"].append({"source": index})
            image = doc["images"][index]
            image.update(name=f"{title} {suffix}", mimeType="image/" + fmt.lower())
            doc["bufferViews"][image["bufferView"]] = {
                "buffer": 0,
                "byteOffset": len(binary),
                "byteLength": len(data),
            }
            binary.extend(data)
    doc["images"][0]["name"] = f"{title} base colour"



def fit_grip(doc, names, target):
    """Attach the sword to the centre of the native curled fingers."""
    source, _, rotations = rest_frames(names)
    wrist = names.index("RightHand")
    elbow = names.index("RightForeArm")
    scale = np.linalg.norm(
        target["RightHand"] - target["RightForeArm"]
    ) / np.linalg.norm(source[wrist] - source[elbow])
    local = scale * (
        rotations[wrist] @ (np.array([-0.259, 0.016, -0.032]) - source[wrist])
    )
    nodes = doc["nodes"]
    wrist_node = nodes[doc["skins"][0]["joints"][wrist]]
    children = wrist_node.setdefault("children", [])
    socket = next(
        (i for i in children if nodes[i].get("name") == "RightPalmGrip"), None
    )
    if socket is None:
        socket = len(nodes)
        children.append(socket)
        nodes.append({"name": "RightPalmGrip"})
    nodes[socket]["translation"] = local.tolist()
