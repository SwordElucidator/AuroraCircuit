"""Refit the playable source skins in bind space before reducing their triangle counts."""
import numpy as np


def attribute(doc, blob, index):
    a = doc["accessors"][index]
    view = doc["bufferViews"][a["bufferView"]]
    dtype = np.dtype({5126: "<f4", 5125: "<u4", 5123: "<u2", 5121: "u1"}[a["componentType"]])
    size = {"VEC2": 2, "VEC3": 3, "VEC4": 4, "SCALAR": 1, "MAT4": 16}[a["type"]]
    return np.ndarray((a["count"], size), dtype, blob,
                      offset=view.get("byteOffset", 0) + a.get("byteOffset", 0),
                      strides=(view.get("byteStride", size * dtype.itemsize), dtype.itemsize))


def trim_lily_head_markers(doc, blob):
    # Leave both sightline landmarks in the scene graph. Only the skin palette
    # and its inverse-bind accessor lose their two unreferenced trailing entries.
    skin = doc["skins"][0]
    joints = skin["joints"]
    if [doc["nodes"][j]["name"] for j in joints[-2:]] != ["head_end", "headfront"]:
        return
    count = len(joints) - 2
    for mesh in doc["meshes"]:
        for primitive in mesh["primitives"]:
            for key, index in primitive["attributes"].items():
                if key.startswith("JOINTS_") and attribute(doc, blob, index).max() >= count:
                    return
    del joints[count:]
    doc["accessors"][skin["inverseBindMatrices"]]["count"] = count


def refit_lily_pelvis(doc, blob):
    # Source skin is in metres, with centimetre joints under a scaled armature.
    # The original hip pivot is in the front skirt. Put the axes inside the
    # body, preserving the rest mesh and the local rotation axes of every clip.
    depth = {"Hips": .046, "LeftUpLeg": .046, "RightUpLeg": .046,
             "Spine02": .043, "Spine01": .036, "Spine": .024,
             "LeftLeg": .051, "RightLeg": .051}
    skin = doc["skins"][0]
    inverse = attribute(doc, blob, skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    joints = skin["joints"]
    bind = np.linalg.inv(inverse.astype(np.float64))
    offsets = np.zeros((len(joints), 3))
    by_node = {node: i for i, node in enumerate(joints)}
    parent = {child: i for i, node in enumerate(doc["nodes"]) for child in node.get("children", [])}
    for i, node in enumerate(joints):
        name = doc["nodes"][node]["name"]
        if name in depth:
            offsets[i, 2] = depth[name] - bind[i, 2, 3]
    for i, node_id in enumerate(joints):
        node = doc["nodes"][node_id]
        p = parent[node_id]
        if p in by_node:
            pi = by_node[p]
            local = np.linalg.solve(bind[pi, :3, :3], offsets[i] - offsets[pi])
        else:
            # Root's local rotation and scale are already in bind. Its parent
            # is the unrotated Armature node with the importer's uniform scale.
            local = offsets[i] / doc["nodes"][p]["scale"]
        if np.any(local):
            node["translation"] = (np.asarray(node.get("translation", [0., 0., 0.])) + local).tolist()
        inverse[i, :3, 3] -= inverse[i, :3, :3] @ offsets[i]


# Centre height and half-width of the fine silhouette that receives the most
# attention, as fractions of each skin's own height (hood, coat, skirt, mantle).
EDGE_BANDS = {
    "caster_a": (.86, .19), "dual_k": (.44, .25), "polearm_z": (.41, .27),
    "mecha_s_human": (.54, .20), "knight_x": (.48, .26), "pyro_f": (.76, .22),
}


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-12)


def fit_lily_silhouette(points):
    # Work on the original metre-scale T-pose. At this height both legs and
    # both sleeves share the dress texture, so protect the inner leg volume
    # and fade the cape adjustment out before it reaches the arm joints.
    def ramp(value, low, high):
        t = np.clip((value - low) / (high - low), 0, 1)
        return t * t * (3 - 2*t)

    x, y, z = points.T
    depth = z - .046  # centre of the refitted pelvis
    outer = ramp(np.hypot(x, depth), .115, .198)
    skirt = outer * ramp(y, .685, .765) * (1 - ramp(y, .855, 1.16))
    cape = (ramp(y, .99, 1.12) * (1 - ramp(y, 1.29, 1.385))
            * (1 - ramp(abs(x), .235, .32)))
    fitted = points.copy()
    fitted[:, 0] = x * (1 - .19*skirt - .08*cape)
    fitted[:, 2] = .046 + depth * (1 - .25*skirt - .09*cape)
    # The free hand has no finger bones. Curl the four fingers gently from
    # their knuckles in bind space, leaving the thumb and wrist mobile.
    fingers = x > .55
    radius = .063 + .11*ramp(z[fingers], .063, .080)
    bend = (x[fingers] - .55) / radius
    knuckle_y = 1.324
    distance = radius + y[fingers] - knuckle_y
    fitted[fingers, 0] = .55 + distance*np.sin(bend)
    fitted[fingers, 1] = knuckle_y - radius + distance*np.cos(bend)
    return fitted


def refine_skin(doc, blob, name):
    if name == "mecha_s_human":
        refit_lily_pelvis(doc, blob)
    primitive = doc["meshes"][0]["primitives"][0]
    position_id = primitive["attributes"]["POSITION"]
    pos = attribute(doc, blob, position_id)
    normal = attribute(doc, blob, primitive["attributes"]["NORMAL"])
    triangles = attribute(doc, blob, primitive["indices"]).reshape(-1, 3)
    points, weld = np.unique(pos, axis=0, return_inverse=True)
    weld = weld.reshape(-1)
    tri = weld[triangles]
    pairs = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    edges, uses = np.unique(np.sort(pairs, axis=1), axis=0, return_counts=True)
    a, b = edges.T
    count = len(points)
    height = np.ptp(points[:, 1])
    normals = np.zeros_like(points)
    np.add.at(normals, weld, normal)
    split = np.linalg.norm(normals, axis=1) < .91 * np.bincount(weld, minlength=count)
    normals = unit(normals)
    # Fit the small-scale surface on its own side of a seam. Closely spaced
    # vertices get more influence than the far end of a long skinny triangle.
    src, dst = np.concatenate((a, b)), np.concatenate((b, a))
    length = np.linalg.norm(points[src] - points[dst], axis=1)
    agreement = np.sum(normals[src] * normals[dst], axis=1)
    weights = np.clip((agreement - .35) / .56, 0, 1) / np.maximum(length, height * .001)
    weight_sum = np.bincount(src, weights, minlength=count)
    den = np.maximum(weight_sum, 1e-8)[:, None]

    # Only simple two-neighbour borders slide along their original polyline.
    # Pin acute ends, junctions, explicit normal splits and folded-back edges.
    border = edges[uses == 1]
    start, end = np.concatenate((border[:, 0], border[:, 1])), np.concatenate((border[:, 1], border[:, 0]))
    degree = np.bincount(start, minlength=count)
    turns = np.zeros_like(points)
    np.add.at(turns, start, unit(points[end] - points[start]))
    fair_border = (degree == 2) & (np.linalg.norm(turns, axis=1) < 1.22) & ~split
    pin = split | (weight_sum == 0)
    pin[edges[uses > 2].ravel()] = True
    pin[(degree != 0) & ~fair_border] = True
    centre, width = EDGE_BANDS[name]
    y = (points[:, 1] - points[:, 1].min()) / height
    focus = np.clip(1 - abs(y - centre) / width, 0, 1)
    limit = height * (.0010 + .00072 * focus)
    refined = points.copy()
    for gain in (.54, -.18, .53, -.15, .39):
        neighbours = np.zeros_like(points)
        np.add.at(neighbours, src, refined[dst] * weights[:, None])
        delta = neighbours / den - refined
        displacement = np.sum(delta * normals, axis=1)[:, None] * normals
        if len(start):
            neighbours.fill(0)
            np.add.at(neighbours, start, refined[end])
            displacement[fair_border] = neighbours[fair_border] * .5 - refined[fair_border]
        displacement[pin] = 0
        change = refined - points + gain * displacement
        scale = np.minimum(1, limit / np.maximum(np.linalg.norm(change, axis=1), 1e-12))
        refined = points + change * scale[:, None]
    pos[:] = refined[weld]
    averaged = np.zeros_like(points)
    np.add.at(averaged, src, normals[dst] * weights[:, None])
    local = unit(averaged)[weld]
    blend = (.37 + .13 * focus[weld]) * (~split[weld]) * np.clip((np.sum(local * normal, axis=1) - .70) / .27, 0, 1)
    normal[:] = unit(normal + blend[:, None] * (local - normal))
    if name == "mecha_s_human":
        # Inverse transpose of the fit's local Jacobian preserves painted folds
        # and hard normal seams without baking a different face or hand shape.
        original = pos.astype(np.float64)
        epsilon = .0001
        jacobian = np.stack([(fit_lily_silhouette(original + d) - fit_lily_silhouette(original - d))
                             / (2*epsilon) for d in np.eye(3)*epsilon], axis=-1)
        normal[:] = unit(np.linalg.solve(jacobian.transpose(0, 2, 1), normal[..., None])[..., 0])
        pos[:] = fit_lily_silhouette(original)
    doc["accessors"][position_id].update(min=pos.min(axis=0).tolist(), max=pos.max(axis=0).tolist())
    return int(np.count_nonzero(np.any(points != refined, axis=1)))
