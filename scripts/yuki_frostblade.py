"""Fit the posed Frostblade Schoolgirl to Yukishiro's battle skeleton."""

import itertools

import numpy as np
import sylvie_guardian as posed
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from selene_veil import ramp

# Centres measured on the front and depth views of the FBX, in native metres.
MARKS = np.array(
    [
        [0.00722, 0.69611, -0.02331],
        [0.12167, 0.71056, -0.05345],
        [0.08333, 0.63111, -0.02170],
    ]
)
CENTRE = {
    "Hips": (0.055, 0.095, -0.056),
    "Spine02": (0.059, 0.208, -0.074),
    "Spine01": (0.063, 0.328, -0.107),
    "Spine": (0.058, 0.445, -0.139),
    "neck": (0.046, 0.547, -0.140),
    "Head": (0.046, 0.608, -0.141),
    "headfront": (0.080, 0.670, -0.025),
    "head_end": (0.040, 0.891, -0.163),
}
LIMBS = {
    "Right": [
        (0, 0.486, -0.085),
        (-0.024, 0.478, -0.042),
        (-0.176, 0.273, 0.013),
        (-0.316, 0.040, 0.092),
        (-0.014, 0.062, -0.014),
        (-0.232, -0.447, 0.013),
        (-0.392, -0.839, 0.020),
        (-0.413, -0.916, 0.132),
    ],
    "Left": [
        (0.095, 0.493, -0.168),
        (0.147, 0.472, -0.208),
        (0.242, 0.228, -0.248),
        (0.433, 0.085, -0.307),
        (0.117, 0.060, -0.110),
        (0.055, -0.438, -0.174),
        (0.028, -0.841, -0.190),
        (0.099, -0.917, -0.106),
    ],
}
PALMS = {"Right": (-0.345, -0.039, 0.130), "Left": (0.532, 0.073, -0.324)}


def frames(names):
    source, target, rotations = posed.rest_frames(names, CENTRE, LIMBS, MARKS)
    # The sculpt lunges with one knee and shoulder leading. Use a symmetric
    # bind skeleton so both feet can plant and both arms have the same reach.
    mirror = np.array([-1, 1, 1])
    for joint in posed.BONES:
        left, right = (names.index(side + joint) for side in ("Left", "Right"))
        mid = (target[left] + target[right] * mirror) / 2
        target[left], target[right] = mid, mid * mirror
    head = names.index("Head")
    head_frame = posed.frame(MARKS[1] - MARKS[0], np.array([0, 1, 0]))
    for joint in ("Head", "headfront", "head_end"):
        rotations[names.index(joint)] = head_frame
    # headfront is the solver's sight axis, not a point on the forehead.
    target[names.index("headfront")] = target[head] + [0, 0, 0.12]
    target[names.index("head_end")] = target[head] + [0, 0.28, 0]
    return source, target, rotations


def separate_sword(p, tri, colors):
    # The ice blade, guard and pommel meet the curled fingers. Use the painted
    # skin as the body seed in the contact zone, then cut along mesh edges.
    x, y, z = p.T
    red, green, blue = colors.astype("f").T
    a = np.array([-0.493, 0.025, 0.070])
    tip = np.array([0.462, -0.388, 0.516])
    radius = posed.distance(p, a, tip)
    grip = (x > -0.409) & (x < -0.282)
    skin = (red > 130) & (red > green + 10) & (red > blue + 9)
    seeds = np.zeros(len(p), "u1")
    seeds[(radius > 0.117) | (y > 0.075) | (z < 0.024)] = 1
    seeds[(radius < 0.059) & ~grip] = 2
    seeds[(radius < 0.115) & (blue > red + 17) & (blue > green + 5) & (z > 0.105)] = 2
    seeds[grip & skin] = 1
    return posed.cut_ownership(p, tri, colors, seeds)


def section_islands(graph, p, height, probes):
    """Identify connected pieces below a horizontal cut using named surface points."""
    vertices = np.flatnonzero(p[:, 1] < height)
    _, components = connected_components(graph[vertices][:, vertices], directed=False)
    islands = {}
    for label, point in probes.items():
        nearest = np.argmin(np.linalg.norm(p[vertices] - point, axis=1))
        islands[label] = components[nearest]
    if len(set(islands.values())) != len(islands):
        raise ValueError(f"Frostblade surface sections merged below {height}")
    return vertices, components, islands


def weights_for(p, tri, colors, names, pivots):
    used = np.unique(tri)
    points = p[used]
    y = points[:, 1]
    faces = np.searchsorted(used, tri)
    a, b = faces.ravel(), faces[:, [1, 2, 0]].ravel()
    length = np.linalg.norm(points[a] - points[b], axis=1).clip(0.0001, 0.15)
    graph = coo_matrix((length, (a, b)), shape=(len(used), len(used))).tocsr()
    graph = graph.maximum(graph.T)

    # The cuffs nearly touch the hair, and the skirt touches both stockings.
    # Slice below their attachment points while the surfaces are disjoint.
    # This assigns the entire folded sleeve, including its far side and lining.
    hair, body, right_arm, right_leg, left_arm, left_leg = range(1, 7)
    labels = np.zeros(len(used), "u1")
    lower_body = CENTRE["Hips"]
    section, pieces, roots = section_islands(graph, points, 0.505, {body: lower_body})
    labels[section[pieces != roots[body]]] = hair
    chains = []
    across = posed.unit(np.subtract(LIMBS["Left"][1], LIMBS["Right"][1]))
    centre = np.array(CENTRE["Spine"])
    lateral = (points - centre) @ across
    jacket = np.zeros(len(used), bool)
    jacket[section[pieces == roots[body]]] = True
    labels[jacket & (y < 0.48) & (abs(lateral) < 0.10)] = body
    for side, arm_label, leg_label in (
        ("Right", right_arm, right_leg),
        ("Left", left_arm, left_leg),
    ):
        bones = LIMBS[side]
        arm = np.array([*bones[1:4], PALMS[side]])
        leg = np.array(bones[4:])
        chains.extend(((side, True, arm), (side, False, leg)))
        distance = np.minimum.reduce(
            [posed.distance(points, a, b) for a, b in itertools.pairwise(arm)]
        )
        sign = 1 if side == "Left" else -1
        labels[jacket & (sign * lateral > 0.14) & (distance < 0.09) & (y < 0.46)] = (
            arm_label
        )

    sleeve_probes = {
        right_arm: PALMS["Right"],
        left_arm: PALMS["Left"],
        body: lower_body,
    }
    section, pieces, roots = section_islands(graph, points, 0.32, sleeve_probes)
    # The two necktie tails hang in front of the torso alongside the hair.
    # They share the torso motion even where the atlas leaves them disconnected.
    chest_front = np.cross(across, [0, 1, 0])
    front = (points - centre) @ chest_front
    labels[section] = hair
    for island in np.unique(pieces):
        piece = section[pieces == island]
        if np.median(front[piece]) > 0.14 and abs(np.median(lateral[piece])) < 0.23:
            labels[piece] = body
    for label, island in roots.items():
        labels[section[pieces == island]] = label
    # Let the upper thigh connect to the hips inside the pleated skirt.
    inner = section[(pieces == roots[body]) & (y[section] < -0.07)]
    labels[inner] = 0
    probes = {right_leg: LIMBS["Right"][6], left_leg: LIMBS["Left"][6]}
    section, pieces, roots = section_islands(graph, points, -0.145, probes)
    labels[section] = body
    for label, island in roots.items():
        labels[section[pieces == island]] = label

    # Seed the collar at the base of the neck. Nearby loose hair joins the
    # skull through surface paths; vertices on the collar join the jacket.
    neck = np.array(CENTRE["neck"])
    neck_radius = np.linalg.norm((points - neck)[:, [0, 2]], axis=1)
    labels[(y > 0.48) & (y < 0.55) & (neck_radius < 0.075)] = body
    labels[y > 0.615] = hair
    seeds = np.flatnonzero(labels)
    _, _, nearest = dijkstra(
        graph, directed=False, indices=seeds, min_only=True, return_predecessors=True
    )
    owners = np.where(nearest >= 0, labels[nearest.clip(0)], 2)
    # Use a distance in source metres for each blend, so the dense folds
    # move as smoothly as the coarser jacket and skirt.
    border = owners[a] != owners[b]
    seam = np.unique(np.concatenate([a[border], b[border]]))
    mass = np.zeros((len(used), 6), "f")
    blend_width = 0.065
    for region in range(1, 7):
        edge = seam[owners[seam] == region]
        distance = dijkstra(
            graph, directed=False, indices=edge, min_only=True, limit=blend_width
        )
        mass[:, region - 1] = np.where(
            owners == region, 1, 1 - ramp(distance, 0, blend_width)
        )
    mass /= mass.sum(axis=1, keepdims=True)
    joints = np.zeros((len(p), 4), "u1")
    weights = np.zeros((len(p), 4), "f")
    weights[:, 0] = 1
    for start in range(0, len(used), 65536):
        sl = slice(start, start + 65536)
        ids = used[sl]
        points = p[ids]
        hair, torso, *regions = mass[sl].T
        w = np.zeros((len(ids), len(names)), "f")
        w[:, names.index("Head")] = hair
        for key, lo, hi in [
            ("neck", 0.515, 0.58),
            ("Spine", 0.32, 0.47),
            ("Spine01", 0.21, 0.34),
            ("Spine02", 0.105, 0.22),
        ]:
            part = torso * ramp(points[:, 1], lo, hi)
            w[:, names.index(key)] += part
            torso = torso - part
        w[:, names.index("Hips")] = torso
        for (side, arm, chain), amount in zip(chains, regions):
            bones = (
                ["Shoulder", "Arm", "ForeArm", "Hand"]
                if arm
                else ["Hips", "UpLeg", "Leg", "Foot"]
            )
            for k, span in enumerate(
                [0.14, 0.125, 0.062] if arm else [0.18, 0.135, 0.085]
            ):
                along = posed.unit(chain[k + 1] - chain[k])
                if k:
                    along = posed.unit(along + posed.unit(chain[k] - chain[k - 1]))
                t = ramp((points - chain[k]) @ along, -span / 2, span / 2)
                prev = bones[k] if bones[k] == "Hips" else side + bones[k]
                w[:, names.index(prev)] += amount * (1 - t)
                amount = amount * t
            w[:, names.index(side + bones[-1])] += amount
        top = np.argsort(-w, axis=1)[:, :4]
        val = np.take_along_axis(w, top, axis=1)
        joints[ids] = top
        weights[ids] = val / val.sum(1, keepdims=True)
    return joints, weights


def source(archive, names):
    attrs, tri, count, targets, marks = posed.source(
        archive,
        names,
        frames=frames,
        weights_for=weights_for,
        classifier=separate_sword,
        landmarks=MARKS,
        height=1.583,
    )

    # Preserve the native fall of the hair when unwinding the FBX. In battle
    # the roots turn with the skull while the long ends rest on the jacket.
    head, chest = (names.index(key) for key in ("Head", "Spine"))
    joints, weights = attrs["JOINTS_0"], attrs["WEIGHTS_0"]
    for start in range(0, len(weights), 65536):
        sl = slice(start, start + 65536)
        height = attrs["POSITION"][sl, 1] - targets["Head"][1]
        carry = 0.90 * (1 - ramp(height, -0.26, 0.006))
        mass = np.zeros((len(height), len(names)), "f")
        rows = np.arange(len(height))
        for k in range(4):
            mass[rows, joints[sl, k]] += weights[sl, k]
        give = mass[:, head] * carry
        mass[:, head] -= give
        mass[:, chest] += give
        top = np.argsort(-mass, axis=1)[:, :4]
        selected = np.take_along_axis(mass, top, axis=1)
        joints[sl] = top
        weights[sl] = selected / selected.sum(axis=1, keepdims=True)
    return attrs, tri, count, targets, marks


def fit_palms(doc, blob, attr, names, targets):
    src, _, rot = frames(names)
    skin = doc["skins"][0]
    inverse = attr(doc, blob, skin["inverseBindMatrices"])
    scale = np.linalg.norm(targets["Head"] - targets["neck"]) / np.linalg.norm(
        src[names.index("Head")] - src[names.index("neck")]
    )
    for side, palm in PALMS.items():
        wrist = names.index(side + "Hand")
        point = targets[side + "Hand"] + scale * rot[wrist] @ (
            np.asarray(palm) - src[wrist]
        )
        children = doc["nodes"][skin["joints"][wrist]].setdefault("children", [])
        label = side + "PalmGrip"
        socket = next((i for i in children if doc["nodes"][i]["name"] == label), None)
        if socket is None:
            socket = len(doc["nodes"])
            children.append(socket)
            doc["nodes"].append({"name": label})
        doc["nodes"][socket]["translation"] = (
            inverse[wrist].reshape(4, 4).T @ np.append(point, 1)
        )[:3].tolist()
