"""Fit the source pose and bake a 24-joint symmetric rest frame with DQS."""

import importlib
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix, diags
from scipy.sparse.csgraph import dijkstra, connected_components
from scipy.spatial.transform import Rotation as Rot

src = importlib.import_module("sylvie-source")
root = Path("media/rsi-sylvie")
cache = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/sylvie-source")
names = []
parents = []
points = []


def joint(name, parent, point):
    names.append(name)
    parents.append(names.index(parent) if parent else -1)
    points.append(point)


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


def xyz(p):
    return np.asarray(p) * [1, -1, 1]


joint("Hips", None, [271, 332, 299])
joint("Spine02", "Hips", [259, 281, 299])
joint("Spine01", "Spine02", [248, 238, 296])
joint("Spine", "Spine01", [234, 193, 292])
joint("neck", "Spine", [242, 158, 301])
joint("Head", "neck", [247, 131, 308])
joint("headfront", "Head", [262, 138, 345])
joint("head_end", "Head", [249, 58, 299])
for side, sgn, pts in [
    (
        "Right",
        -1,
        [
            [215, 175, 278],
            [184, 177, 259],
            [137, 201, 254],
            [147, 221, 331],
            [243, 340, 274],
            [209, 345, 423],
            [113, 543, 453],
            [99, 580, 483],
        ],
    ),
    (
        "Left",
        1,
        [
            [257, 167, 303],
            [287, 177, 324],
            [282, 208, 381],
            [256, 200, 423],
            [276, 314, 295],
            [406, 433, 323],
            [544, 542, 233],
            [564, 579, 255],
        ],
    ),
]:
    for name, parent, point in zip(
        ["Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase"],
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
        pts,
    ):
        joint(side + name, parent, point)
P = xyz(points).astype(float)
lookup = names.index


def frame(across, up):
    x = unit(across)
    y = unit(up - x * np.dot(up, x))
    return np.column_stack([x, y, np.cross(x, y)])


facez = np.load(cache / "front.npz")["z"]


def front_pick(x, y):
    return xyz([x, y, 320 + facez[y, x] * 640 / 1.06])


eyes = np.array([front_pick(242, 119), front_pick(269, 127)])
mouth = front_pick(250, 145)
head = frame(eyes[1] - eyes[0], eyes.mean(0) - mouth).T
torso = frame(P[lookup("LeftArm")] - P[lookup("RightArm")], P[4] - P[0]).T
T = P.copy()
T[0] = [0, 0, 0]
R = np.repeat(np.eye(3)[None], 24, axis=0)


def align(a, b):
    u = unit(a)
    v = unit(b)
    c = np.cross(u, v)
    return Rot.from_rotvec(unit(c) * np.arctan2(np.linalg.norm(c), np.dot(u, v))).as_matrix()


for i, name in enumerate(names):
    par = parents[i]
    side = -1 if name.startswith("Right") else 1
    if i < 6:
        R[i] = torso if i < 4 else head
    if name.endswith(("Leg", "Arm", "Foot", "Shoulder")):
        child = next(j for j in range(i + 1, len(P)) if parents[j] == i)
        a = P[child] - P[i]
        if name.endswith("Shoulder"):
            dest = [side, -0.03, 0]
        elif name.endswith("Arm"):
            dest = [side * 0.58, -0.84, 0.12 if "Fore" in name else -0.04]
        elif name.endswith("Foot"):
            dest = [side * 0.06, -0.74, 0.7]
        else:
            dest = [side * 0.025, -1, 0.055 if "Up" in name else -0.055]
        # Resolve twist with the original leg/arm bend plane. Both soles use
        # the ankle-to-heel heading to stay horizontal in the target frame.
        R[i] = align(torso @ a, dest) @ torso
        if name.endswith("Foot"):
            heel = xyz([111, 590, 432] if side < 0 else [552, 589, 212])
            fwd = P[child] - heel
            flat = np.array([fwd[0], 0, fwd[2]])
            R[i] = Rot.from_rotvec([0, -np.arctan2(flat[0], flat[2]), 0]).as_matrix()
    elif name.endswith("Hand"):
        R[i] = R[par]
    elif i > 5:
        R[i] = R[par]
    if par >= 0:
        if name.endswith("UpLeg"):
            offset = unit(np.array([side * 42, -4, 0])) * np.linalg.norm(P[i] - P[par])
        elif name.endswith("Shoulder"):
            offset = unit(np.array([side * 24, 15, 0])) * np.linalg.norm(P[i] - P[par])
        elif name in ["Spine02", "Spine01", "Spine", "neck", "Head"]:
            offset = [0, np.linalg.norm(P[i] - P[par]), 0]
        else:
            offset = R[par] @ (P[i] - P[par])
        T[i] = T[par] + offset


def distances(p, a, b):
    delta = b - a
    f = np.clip((p - a) @ delta / np.dot(delta, delta), 0, 1)
    return np.linalg.norm(p - (a + f[:, None] * delta), axis=1)


def surface_weights(p, tri, uv, paint):
    x, y, z = p.T
    rgb = np.zeros((len(p), 3), "u1")
    coords = (uv * 4095).astype(int).clip(0, 4095)
    rgb[tri.ravel()] = paint[coords[:, :, 1].ravel(), coords[:, :, 0].ravel()]
    red, green, blue = rgb.astype("f4").T
    e = tri[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    g = coo_matrix((np.ones(len(e), "f4"), e.T), shape=(len(p),) * 2).tocsr()
    g = g.maximum(g.T).tocoo()
    length = np.linalg.norm(p[g.row] - p[g.col], axis=1)
    adj = coo_matrix((np.maximum(0.05, length), (g.row, g.col)), shape=g.shape).tocsr()
    # Interior seeds only. Unseeded garment and hair vertices propagate on their
    # connected surface, independent of the distance to a passing limb.
    scores = np.full((len(p), len(P)), 1e3, "f4")
    hair = (red > green * 1.11) & (green > blue * 1.035) & (red > 120) & (y > -327) & (z < 347)
    for i, n in enumerate(names):
        if i in [6, 7] or n.endswith("ToeBase"):
            continue
        children = [j for j, k in enumerate(parents) if k == i]
        b = P[children[0]] if children else P[i] + (P[i] - P[parents[i]]) * 0.27
        d = distances(p, P[i], b)
        if i == 0:
            scores[:, i] = np.where(y < -280, 8, 22)
        elif i < 5:
            scores[:, i] = d - [45, 34, 37, 38, 14][i]
            scores[y < -300, i] = 1e3
        elif i == 5:
            scores[:, i] = np.where((y > -153) & (x < 316) & (x > 181), -100, 1e3)
            scores[hair & ((z < 278) | (x > 304) | (x < 181)), i] = -27
        else:
            leg = "Leg" in n or "Foot" in n
            r = (
                31
                if "UpLeg" in n
                else 21
                if "Leg" in n
                else 23
                if "Foot" in n
                else 19
                if "Arm" in n
                else 16
            )
            scores[:, i] = d - r
            if leg:
                skin = (red > green * 1.13) & (red > 120)
                scores[(y > -408) & ~skin, i] += 10
                scores[y > -292, i] = 1e3
            else:
                scores[(y < -240) | (y > -153), i] = 1e3
                scores[hair & (z < 280), i] += 40
    # Seed distinct low-hanging cloth by its paint and by its distance from the
    # leg centreline. Relocate overhanging pink locks with the head.
    garment = (y < -302) & ((green >= red * 0.91) | (green <= blue * 1.04)) & (green > 65)
    leg_dist = scores[
        :, [lookup(s + n) for s in ["Right", "Left"] for n in ["UpLeg", "Leg", "Foot"]]
    ].min(1)
    scores[garment & (leg_dist > -9), 0] = -22
    garment_tip = (y < -300) & (leg_dist > 10)
    scores[garment_tip, 0] = -36

    # Classify continuous boot, bare leg and hanging skirt below the first
    # fully separated transverse section. Sampling RGB here can split a boot
    # into hundreds of metallic highlights with inconsistent ownership.
    def components(mask):
        ids = np.flatnonzero(mask)
        _, labels = connected_components(adj[ids][:, ids], directed=False)
        return [ids[labels == k] for k in np.unique(labels)]

    domains = np.full(len(p), -1, int)
    for part in components(y < -388):
        xy = p[part]
        if xy[:, 1].min() < -594:
            domains[part] = 1 if xy[:, 0].mean() < 300 else 2
        else:
            domains[part] = 0
    domains[(y < -285) & (y >= -388) & (leg_dist > 19)] = 0
    # Place core seeds on the exposed spherical knee and thigh, staying
    # inside the leg silhouette as it passes behind the tunic.
    for side, tag in [("Right", 1), ("Left", 2)]:
        k = lookup(side + "UpLeg")
        d = distances(p, P[k], P[k + 1])
        limb = (d < 31) & (y < -306) & (y >= -388) & (red > green * 1.13)
        domains[limb] = tag
    for tag, side in [(1, "Right"), (2, "Left")]:
        k = lookup(side + "UpLeg")
        thigh = distances(p, P[k], P[k + 1])
        calf = distances(p, P[k + 1], P[k + 2])
        # Dense contact-zone seeds carry the whole boot cuff and bare thigh
        # across the transverse section. Shade changes on skin are not seams.
        flesh = (red > 85) & (red - green > 13) & (green > blue * 0.97)
        solid = ((thigh < 47) & flesh) | ((thigh < 31) | (calf < 34))
        domains[(y < -297) & (y >= -397) & solid] = tag
    domains[(y > -283) & (y < -245)] = 0
    domain_dist = []
    for tag in range(3):
        domain_dist.append(
            dijkstra(adj, directed=False, indices=np.flatnonzero(domains == tag), min_only=True)
        )
    field = np.stack(domain_dist, axis=1)
    legs = np.exp(-np.minimum(100, (field - field.min(1)[:, None]) / 8))
    legs /= legs.sum(1)[:, None]
    # Independent arm segments selected by their measured top or front
    # cross section; strands behind the elbow have different connectivity.
    arm_owner = np.zeros(len(p), int)
    for part in components((x < 171) & (y > -248)):
        if z[part].max() > 365:
            arm_owner[part] = 1
    for part in components((z > 340) & (y > -240)):
        if x[part].min() > 210 and z[part].max() > 420:
            arm_owner[part] = 2
    for tag, side in [(1, "Right"), (2, "Left")]:
        ids = [lookup(side + n) for n in ["Shoulder", "Arm", "ForeArm", "Hand"]]
        a = arm_owner == tag
        scores[np.ix_(a, np.setdiff1d(np.arange(24), ids))] = 1e3
        scores[np.ix_(a, ids)] -= 28
    # Core pink locks far outside the shoulder follow the head through their
    # entire connected tip, including highlights of nearly white hair.
    strands = ((x > 307) & (y > -326) & (z < 305) & (y > -283 - 0.3 * (x - 307))) | (
        (x < 181) & (y > -210) & (z < 237)
    )
    scores[strands, 5] = -90
    best = scores.argmin(1)
    ordered = np.partition(scores, 1, axis=1)
    confident = (ordered[:, 1] - ordered[:, 0] > 9) | (ordered[:, 0] < -45)
    geo = np.full_like(scores, np.inf)
    for b in np.unique(best):
        seeds = np.flatnonzero(confident & (best == b))
        if len(seeds):
            geo[:, b] = dijkstra(adj, directed=False, indices=seeds, min_only=True)
    val = np.exp(-np.minimum(100, (geo - geo.min(1)[:, None]) / 8))

    def ease(t):
        t = np.clip(t, 0, 1)
        return t * t * (3 - 2 * t)

    lower = y < -283
    val[lower] = 0
    val[lower, 0] = legs[lower, 0]
    for tag, side in [(1, "Right"), (2, "Left")]:
        hi = lookup(side + "UpLeg")
        kn = hi + 1
        ank = hi + 2
        upper = unit(P[kn] - P[hi])
        shin = unit(P[ank] - P[kn])
        # Bisector planes provide a continuous hinge across both surfaces,
        # including the bent knee at the front of the original sculpture.
        knee = ease(0.5 + ((p - P[kn]) @ unit(upper + shin)) / 65)
        foot = ease(0.5 + ((p - P[ank]) @ shin) / 42)
        # A broad, smooth hip socket keeps the upper thigh round during flexion.
        along = (p - P[hi]) @ upper
        mass = legs[lower, tag] * ease((along[lower] + 36) / 81)
        val[lower, 0] += legs[lower, tag] - mass
        val[lower, hi] = mass * (1 - knee[lower])
        val[lower, kn] = mass * knee[lower] * (1 - foot[lower])
        val[lower, ank] = mass * knee[lower] * foot[lower]
    # Hair colour marks the contiguous locks even where the ends flow below
    # the waist. Geodesic distance prevents the neighboring skirt from joining.
    tail = (x > 294) & (y < -166) & (y > -335) & (z < 305)
    hair_seeds = tail & (red > 115) & (red - green > 22) & (green - blue > 8)
    cloth_seeds = (y < -278) & ((red - green < 8) | (red < 85)) & (z < 306)
    dh = dijkstra(adj, directed=False, indices=np.flatnonzero(hair_seeds), min_only=True)
    dc = dijkstra(adj, directed=False, indices=np.flatnonzero(cloth_seeds), min_only=True)
    lock_tail = tail & (dh < dc + 5)
    hair_mix = ease(np.clip((dc - dh + 8) / 17, 0, 1)) * lock_tail
    val *= 1 - hair_mix[:, None]
    val[:, 5] += hair_mix
    g.data = 1 / np.maximum(length, 0.5)
    avg = diags(1 / np.maximum(np.asarray(g.sum(1)).ravel(), 1e-6)) @ g.tocsr()
    for _ in range(9):
        val = 0.25 * val + 0.75 * (avg @ val)
    # Harmonic interpolation across the short fused junctures between cloth,
    # armour and skin avoids sharp per-edge changes in extreme limb poses.
    active = (y < -290) & (y > -422)
    blend = np.clip(np.minimum(-290 - y, y + 422) / 21, 0, 1)[:, None]
    sub = avg[active]
    for _ in range(56):
        val[active] += blend[active] * 0.84 * (sub @ val - val[active])
    # The source hair was cast through the trailing linen. With the two new
    # closed rims, the isolated tips can remain rigid even during a full crouch.
    tail_regions = np.load(cache / "tail.npz")
    for region, bone in [("hair", 5), ("cloth", 0)]:
        selected = tail_regions[region]
        val[selected] = 0
        val[selected, bone] = 1
    lock = (y > -154) & (x > 179) & (x < 318) & (z < 370)
    val[lock] = 0
    val[lock, 5] = 1
    ji = np.argsort(-val, axis=1)[:, :4]
    w = np.take_along_axis(val, ji, axis=1)
    return ji.astype("u2"), (w / w.sum(1)[:, None]).astype("f4")


def multiply(a, b):
    return np.concatenate(
        [
            a[..., 3, None] * b[..., :3]
            + b[..., 3, None] * a[..., :3]
            + np.cross(a[..., :3], b[..., :3]),
            (a[..., 3] * b[..., 3] - (a[..., :3] * b[..., :3]).sum(-1))[..., None],
        ],
        axis=-1,
    )


def dqs(p, j, w, P, T, R):
    real = Rot.from_matrix(R).as_quat()
    offset = T - np.einsum("nij,nj->ni", R, P)
    dual = 0.5 * multiply(np.c_[offset, np.zeros(len(R))], real)
    sign = np.where((real[j] * real[j[:, 0], None]).sum(2) < 0, -1, 1)
    mix = (w * sign)[:, :, None]
    q = (real[j] * mix).sum(1)
    norm = np.linalg.norm(q, axis=1)[:, None]
    q /= norm
    d = (dual[j] * mix).sum(1) / norm
    return Rot.from_quat(q).apply(p) + 2 * multiply(d, q * [-1, -1, -1, 1])[:, :3]


data = np.load(cache / "body.npz")
p = xyz(data["p"])
tri = data["t"]
uv = data["uv"]
paint = np.asarray(Image.open(next(cache.rglob("*basecolor.jpg"))).convert("RGB"))
j, w = surface_weights(p, tri, uv, paint)
posed = dqs(p, j, w, P, T, R)
# Preserve differential surface lengths at fused contacts and broad joint
# transitions. Rigid head and boot interiors pin to their measured DQS frame.
# A screened Poisson solve spreads local strain over the connected surface.
import pyamg


def relax(source, target, tri, j, w):
    edges = tri[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    g = coo_matrix((np.ones(len(edges), "f4"), edges.T), shape=(len(p),) * 2).tocsr()
    g = g.maximum(g.T).tocoo()
    a, b = g.row, g.col
    quat = Rot.from_matrix(R).as_quat()
    sign = np.where((quat[j] * quat[j[:, 0], None]).sum(2) < 0, -1, 1)
    vertex_rot = unit((quat[j] * (w * sign)[:, :, None]).sum(1))
    rhs = np.zeros_like(source)
    coeff = np.empty(len(a), "f4")
    strain = np.zeros(len(p))
    for start in range(0, len(a), 200000):
        sl = slice(start, start + 200000)
        u, v = a[sl], b[sl]
        delta = source[u] - source[v]
        qa, qb = vertex_rot[u], vertex_rot[v]
        mid = qa + qb * np.where((qa * qb).sum(1) < 0, -1, 1)[:, None]
        desired = Rot.from_quat(mid).apply(delta)
        length = np.maximum(0.35, np.linalg.norm(delta, axis=1))
        coeff[sl] = 1 / length
        for k in range(3):
            np.add.at(rhs[:, k], u, desired[:, k] * coeff[sl])
        np.maximum.at(strain, u, np.linalg.norm((target[u] - target[v]) - desired, axis=1) / length)
    g.data = coeff
    degree = np.asarray(g.sum(axis=1)).ravel()
    stiffness = 0.00042 / (1 + strain * 6)
    head = (p[:, 1] > -149) & (j[:, 0] == 5)
    stiffness[head] = 1
    boots = (p[:, 1] < -521) & np.isin(j[:, 0], [lookup("LeftFoot"), lookup("RightFoot")])
    stiffness[boots] = 0.4
    hands = np.isin(j[:, 0], [lookup("LeftHand"), lookup("RightHand")]) & (w[:, 0] > 0.97)
    stiffness[hands] = 0.18
    screen = stiffness * degree
    A = (diags(degree + screen) - g.tocsr()).tocsr()
    solver = pyamg.smoothed_aggregation_solver(A, max_levels=8)
    positions = np.column_stack(
        [
            solver.solve(
                rhs[:, k] + screen * target[:, k], x0=target[:, k], tol=1e-8, maxiter=40, accel="cg"
            )
            for k in range(3)
        ]
    )
    # Keep the original facial, ear and crown samples bit-exact in head space.
    positions[head] = target[head]
    return positions


posed = relax(p, posed, tri, j, w)
# Ground both independently fitted shoe soles, fading the correction above the ankle.
soles = []
for side in ("Right", "Left"):
    shoe = (j[:, 0] == lookup(side + "Foot")) & (p[:, 1] < -526)
    soles.append(posed[shoe, 1].min())
for side, floor in zip(("Right", "Left"), soles):
    foot = (w * (j == lookup(side + "Foot"))).sum(1)
    posed[:, 1] -= (floor - min(soles)) * np.minimum(1.0, foot * 3)
low = posed[:, 1].min()
scale = 1.755 / (posed[:, 1].max() - low)


def metric(a):
    return (a - [0, low, 0]) * scale


q = metric(posed)
face = (np.vstack([eyes, mouth]) - P[5]) @ R[5].T + T[5]
print("landmarks", metric(face).round(6), flush=True)
back = dqs(posed, j, w, T, P, R.transpose(0, 2, 1))
errors = np.linalg.norm(back - p, axis=1) * scale
# Source-space, signed 16-bit pose correctives invert the surface regularizer.
# They are an offline sculpt inspection target, never a runtime animation dependency.
delta = (p - back) * scale
quantum = np.maximum(np.abs(delta).max(0) / 32767, 1e-12)
corrective = np.rint(delta / quantum).astype("<i2")
reverse = back + corrective * quantum / scale
closed = np.linalg.norm(reverse - p, axis=1) * scale
closure = {
    n: float(closed[j[:, 0] == lookup(n)].max())
    for n in ["RightHand", "LeftHand", "LeftFoot", "RightFoot", "Head"]
}
src.sheet(
    (reverse - [320, -598, 320]) * 1.06 / 640,
    tri,
    uv,
    paint,
    root / "model/round-trip-unlit.jpg",
    np.array([0, 0.46, 0]),
    1.06,
)

reference = {
    "landmarks": metric(face).tolist(),
    "bones": {
        n: {
            "parent": parents[i],
            "source": P[i].tolist(),
            "rest": metric(T[i]).tolist(),
            "rotation": R[i].tolist(),
        }
        for i, n in enumerate(names)
    },
    "scale": scale,
    "floor": low,
    "rawReverseDqsMeters": {"max": float(errors.max()), "p95": float(np.percentile(errors, 95))},
    "roundTripMeters": {
        "max": float(closed.max()),
        "p95": float(np.percentile(closed, 95)),
        "regions": closure,
    },
}
(root / "model/registration.json").write_text(json.dumps(reference, indent=2))
np.savez(
    cache / "rig.npz",
    p=q.astype("f4"),
    j=j,
    w=w,
    t=tri,
    uv=uv,
    corrective=corrective,
    quantum=quantum,
    source=p.astype("f4"),
)
src.sheet(q, tri, uv, paint, root / "model/rest-unlit.jpg", np.array([0, 0.88, 0]), 1.99)
src.sheet(
    (xyz(data["p"]) - [320, -598, 320]) * 1.06 / 640,
    tri,
    uv,
    paint,
    root / "model/disarmed-unlit.jpg",
    np.array([0, 0.46, 0]),
    1.06,
)
