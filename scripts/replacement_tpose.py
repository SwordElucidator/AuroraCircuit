"""Bind the November T-pose replacements in native space, preserving UVs and face geometry."""

from io import BytesIO

import eleanor_scholar
import numpy as np
from meshy_fbx import read_mesh
from PIL import Image
from scipy.spatial.transform import Rotation
from selene_veil import ramp

# Native metres measured on the front and side views. Arm pivots follow the
# centre of each sleeve, even when the hand emerges above its lower hem.
# scale, shoulder height, shoulder/elbow/wrist X, arm Z, hip/knee/ankle X, leg Z
FITS = {
    "rin": (0.992, .529, (.166, .428, .668), -.007, (.084, .099, .094), .000),
    "meridian": (1.0, .553, (.165, .408, .639), -.022, (.085, .096, .093), -.020),
    "polearm_z": (
        1.02,
        0.466,
        (0.168, 0.435, 0.672),
        0.095,
        (0.10, 0.109, 0.124),
        0.105,
    ),
    "suzune": (1.02, 0.488, (0.158, 0.396, 0.647), 0.036, (0.073, 0.078, 0.071), 0.064),
    "dual_k": (0.95, 0.539, (0.187, 0.444, 0.697), 0.102, (0.09, 0.097, 0.100), 0.110),
    "yura": (1.0, 0.491, (0.148, 0.384, 0.635), 0.062, (0.072, 0.078, 0.071), 0.050),
    "mecha_s_human": (0.920, 0.481, (0.151, 0.418, 0.637), 0.007, (0.076, 0.088, 0.076), 0.002),
    "knight_x": (0.925, 0.482, (0.182, 0.441, 0.655), 0.087, (0.094, 0.125, 0.139), 0.103),
}
ARCHIVES = {
    "rin": "Meshy_AI_Rin_v2_fbx.zip",
    "eleanor": "Meshy_AI_Eleanor_v2_fbx.zip",
    "polearm_z": "Meshy_AI_queue_v2_fbx.zip",
    "suzune": "Meshy_AI_Suzune_v2_fbx.zip",
    "dual_k": "Meshy_AI_Volta_v2_fbx.zip",
    "yura": "Meshy_AI_Yura_v2_fbx.zip",
    "mecha_s_human": "Meshy_AI_Lily_v2_fbx.zip",
    "knight_x": "Meshy_AI_Mareel_fbx.zip",
}


def bind_space(points, scale):
    return (points + np.array([0, 0.952, 0], dtype="f4")) * scale


def pivots(name):
    scale, height, arm, arm_z, leg, leg_z = FITS[name]
    points = {
        "Hips": (0, 0.09, leg_z),
        "Spine02": (0, 0.19, leg_z),
        "Spine01": (0, 0.39, arm_z),
        "Spine": (0, 0.48, arm_z),
        "neck": (0, height + 0.092, arm_z),
        "Head": (0, height + 0.16, arm_z),
        "head_end": (0, 0.89, arm_z),
        "headfront": (0, height + 0.16, arm_z + 0.11),
    }
    if name in ("suzune", "yura", "rin"):
        points["Spine"] = (0, 0.24, arm_z)
    for side, sign in (("Right", -1), ("Left", 1)):
        for bone, x, y, z in (
            ("Shoulder", 0.035, height, arm_z),
            ("Arm", arm[0], height, arm_z),
            ("ForeArm", arm[1], height, arm_z),
            ("Hand", arm[2], height, arm_z),
            ("UpLeg", leg[0], 0.055, leg_z),
            ("Leg", leg[1], -0.395, leg_z + 0.015),
            ("Foot", leg[2], -0.838, leg_z),
            ("ToeBase", leg[2], -0.911, leg_z + 0.10),
        ):
            points[side + bone] = (sign * x, y, z)
    return {k: bind_space(np.array(v), scale) for k, v in points.items()}


def fit_skeleton(doc, binary, attr, name, target=None):
    """Move pivots in mesh space; keep the local axes used by existing animation tracks."""
    nodes = doc["nodes"]
    parents = {
        child: i for i, node in enumerate(nodes) for child in node.get("children", [])
    }
    mesh_node = next(i for i, n in enumerate(nodes) if n.get("mesh") == 0)
    skin = doc["skins"][nodes[mesh_node]["skin"]]
    if target is None:
        target = pivots(name)

    def matrix(node):
        m = np.eye(4)
        m[:3, :3] = Rotation.from_quat(
            node.get("rotation", [0, 0, 0, 1])
        ).as_matrix() @ np.diag(node.get("scale", [1, 1, 1]))
        m[:3, 3] = node.get("translation", [0, 0, 0])
        return m

    def world(i):
        m = matrix(nodes[i])
        return world(parents[i]) @ m if i in parents else m

    # Positions and pivots are in scene metres. The animated FBX rigs keep a
    # centimetre mesh node, while GLTFLoader binds their skeleton at identity.
    for i in sorted(skin["joints"], key=lambda n: depth(n, parents)):
        node = nodes[i]
        origin = np.append(target[node["name"]], 1)
        parent = world(parents[i]) if i in parents else np.eye(4)
        node["translation"] = np.linalg.solve(parent, origin)[:3].tolist()
    matrices = attr(doc, binary, skin["inverseBindMatrices"])
    for i, node in enumerate(skin["joints"]):
        matrices[i] = np.linalg.inv(world(node)).T.ravel()


def depth(node, parents):
    return 0 if node not in parents else depth(parents[node], parents) + 1


def influences(p, name, names):
    _, height, (shoulder, elbow, wrist), arm_z, legs, leg_z = FITS[name]
    x, y, z = p.T
    side = abs(x)
    # Distinguish the sleeve from hair, instrument case and cape behind it.
    arm = ramp(side, shoulder - 0.075, shoulder + 0.053) * (
        1 - ramp(abs(y - height), 0.07, 0.150)
    )
    arm *= ramp(z, arm_z - 0.145, arm_z - 0.085)
    if name == "knight_x":
        # The black plume grows from her left pauldron, above the neck line.
        plume = ramp(x, .115, .191) * ramp(y, .51, .58) * ramp(z, -.015, .028)
        arm = np.maximum(arm, plume)
    if name == "meridian":
        # The long half-cape hangs behind the left arm and boot. Keep its hem on the torso.
        arm *= 1 - ramp(x, .12, .20) * (1 - ramp(z, -.113, -.073))
    leg = (1 - ramp(y, -0.10, 0.095)) * (1 - ramp(abs(side - legs[1]), 0.064, 0.129))
    if name == "rin":
        # Below the pleated hem the whole cross-section belongs to the leg,
        # including the wide outer cuffs of the boots.
        leg = 1 - ramp(y, -0.20, -0.12)
    elif name in ("polearm_z", "dual_k", "knight_x", "meridian"):
        leg *= ramp(z, leg_z - 0.148, leg_z - 0.065)
    else:
        # The dress follows the pelvis while each stocking follows its own knee.
        hem = {"suzune": (-0.24, -0.14), "mecha_s_human": (-0.22, -0.11)}
        leg *= 1 - ramp(
            y, *hem.get(name, (-0.12, -0.025))
        )
    neck = ramp(y, height + 0.030, height + 0.12)
    head = ramp(y, height + 0.085, height + 0.152)
    if name == "suzune":
        # The brown case extends above her head on the back of her left shoulder.
        case = ramp(x, 0.085, 0.19) * (1 - ramp(z, -0.175, -0.085))
        neck *= 1 - case
        head *= 1 - case
    lower_arm = ramp(side, elbow - 0.065, elbow + 0.07)
    hand = ramp(side, wrist - 0.040, wrist + 0.040)
    shin = 1 - ramp(y, -0.469, -0.316)
    foot = 1 - ramp(y, -0.883, -0.786)
    toe = ramp(z, leg_z + 0.058, leg_z + 0.128) * (1 - ramp(y, -0.902, -0.855))
    joints = np.empty((len(p), 4), "u1")
    weights = np.empty((len(p), 4), "f4")
    slots = {bone: index for index, bone in enumerate(names)}
    for start in range(0, len(p), 65536):
        t = slice(start, start + 65536)
        w = np.zeros((len(p[t]), len(names)), "f4")

        torso = 1 - arm[t] - leg[t]
        h = torso * head[t]
        w[:, slots["Head"]] += h
        torso = torso - h
        if "neck" in names:
            n = torso * neck[t]
            w[:, slots["neck"]] += n
            torso = torso - n
        spine = (
            [("Spine", 0.32, 0.48), ("Spine01", 0.23, 0.38), ("Spine02", 0.08, 0.22)]
            if "Spine02" in names
            else [("Spine01", 0.27, 0.41), ("Spine", 0.08, 0.24)]
        )
        for b, lo, hi in spine:
            v = torso * ramp(y[t], lo, hi)
            w[:, slots[b]] += v
            torso = torso - v
        w[:, slots["Hips"]] += torso
        for label, sign in [("Right", x[t] < 0), ("Left", x[t] >= 0)]:
            a = arm[t] * sign
            w[:, slots[label + "Hand"]] += a * hand[t]
            w[:, slots[label + "ForeArm"]] += a * (1 - hand[t]) * lower_arm[t]
            upper = a * (1 - lower_arm[t])
            if label + "Shoulder" in names:
                s = upper * (1 - ramp(side[t], shoulder - 0.035, shoulder + 0.05))
                w[:, slots[label + "Shoulder"]] += s
                upper = upper - s
            w[:, slots[label + "Arm"]] += upper
            l = leg[t] * sign
            w[:, slots[label + "UpLeg"]] += l * (1 - shin[t])
            w[:, slots[label + "Leg"]] += l * shin[t] * (1 - foot[t])
            boot = l * shin[t] * foot[t]
            if label + "ToeBase" in names:
                w[:, slots[label + "ToeBase"]] += boot * toe[t]
                boot = boot * (1 - toe[t])
            w[:, slots[label + "Foot"]] += boot
        j = np.argsort(-w, axis=1, kind="stable")[:, :4]
        values = np.take_along_axis(w, j, axis=1)
        joints[t] = j
        weights[t] = values / values.sum(1, keepdims=True)
    return joints, weights


def round_volta_chin(attrs):
    """Round the tip of Neon Blade Phantom in metres, below the painted lower lip."""
    positions, normals = attrs["POSITION"], attrs["NORMAL"]
    x, y, z = positions.T
    region = (abs(x) < 0.043) & (y > 1.497) & (y < 1.536) & (z > 0.131)
    points = positions[region].astype("f8")

    def displacement(points):
        x, y, z = points.T
        lower_jaw = ramp(y, 1.497, 1.513) * (1 - ramp(y, 1.515, 1.536))
        lower_jaw *= ramp(z, 0.131, 0.154) * (1 - ramp(abs(x), 0.018, 0.043))
        center = np.exp(-((x / 0.021) ** 2))
        return lower_jaw[:, None] * np.column_stack(
            (
                0.0010 * np.tanh(x / 0.009),
                0.0022 * center,
                -0.0008 * center,
            )
        )

    shift = displacement(points)
    # Transform the original split normals with the same local deformation.
    # Duplicate UV corners at a position therefore remain coincident.
    step = 0.00001
    jacobian = np.broadcast_to(np.eye(3), (len(points), 3, 3)).copy()
    for axis, offset in enumerate(np.eye(3) * step):
        jacobian[:, :, axis] += (
            displacement(points + offset) - displacement(points - offset)
        ) / (2 * step)
    n = np.linalg.solve(jacobian.transpose(0, 2, 1), normals[region, :, None])[:, :, 0]
    normals[region] = n / np.linalg.norm(n, axis=1, keepdims=True)
    positions[region] = points + shift
    return int(np.count_nonzero(np.any(positions[region] != points, axis=1)))


def source(archive, name, names, marks):
    p, normals, uv, c, paint = read_mesh(archive)
    original_count = len(c) // 3
    if name == "eleanor":
        joints, weights = eleanor_scholar.influences(p, c[:, 0].reshape(-1, 3), names)
        p, normals, c, joints, weights = eleanor_scholar.free_book(
            p, normals, c, joints, weights, names
        )
    else:
        joints, weights = influences(p, name, names)
    keys = np.ascontiguousarray(c, dtype="<u4").view("V12").ravel()
    _, first, inv = np.unique(keys, return_index=True, return_inverse=True)
    v, n, t = c[first].T
    pos = p[v] + eleanor_scholar.OFFSET if name == "eleanor" else bind_space(p[v], FITS[name][0])
    tex = uv[t]
    atlas = np.asarray(Image.open(BytesIO(paint)).convert("RGB"))
    h, w = atlas.shape[:2]
    rgb = (
        atlas[
            (tex[:, 1] * h).astype(int).clip(0, h - 1),
            (tex[:, 0] * w).astype(int).clip(0, w - 1),
        ].astype("f4")
        / 255
    )
    r, g, b = rgb.T
    left, right, mouth = np.array(marks[:3])
    eye = (left + right) / 2
    width = (right[0] - left[0]) * 0.5
    height = eye[1] - mouth[1]
    x = (pos[:, 0] - eye[0]) / width
    y = (pos[:, 1] - eye[1]) / height
    z = pos[:, 2] - eye[2]
    face = (
        (1 - ramp(abs(x), 1.27, 2.0))
        * ramp(y, -1.85, -1.45)
        * (1 - ramp(y, 0.28, 0.75))
        * ramp(z, -0.043, -0.013)
    )
    skin = ramp(r - b, 0.012, 0.09) * ramp(r - g, 0.009, 0.07)
    eyes = (1 - ramp(abs(abs(x) - 1), 0.42, 0.71)) * (1 - ramp(abs(y), 0.20, 0.38))
    cov = np.rint(1 + 254 * face * np.maximum(skin, eyes)).astype("u1")
    # Native texture classifies trim without inheriting a different UV atlas.
    gold = ramp(r - b, 0.16, 0.37) * ramp(g - b, 0.065, 0.18)
    neon = ramp(np.maximum(b, g) - r, 0.39, 0.66) if name == "dual_k" else 0
    metal = np.maximum(gold, neon) * (1 - face)
    cloth = (1 - metal) * (1 - skin * face)
    boot = (1 - ramp(p[v, 1], -0.84, -0.68)) * cloth
    weave = (
        np.rint(
            255 * np.stack([metal, cloth - boot, boot, np.zeros_like(boot)], axis=1)
        )
        .clip(0, 255)
        .astype("u1")
    )
    return (
        {
            "POSITION": pos,
            "NORMAL": normals[n],
            "TEXCOORD_0": tex,
            "JOINTS_0": joints[v],
            "WEIGHTS_0": weights[v],
            "coverage": cov,
            "_WEAVE": weave,
        },
        inv.reshape(-1, 3),
        original_count,
    )
