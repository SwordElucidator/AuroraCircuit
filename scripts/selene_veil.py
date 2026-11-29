"""Bind Crystal Veil Sorceress in her native T-pose to Selene's gameplay skeleton."""

from io import BytesIO

import numpy as np
from meshy_fbx import read_mesh
from PIL import Image

# Centre of the cylindrical grip in the original right palm (FBX metres).
GRIP = np.array([-0.667, 0.488, 0.075], dtype="f")
FINGER_RADIUS = 0.033


def ramp(value, lo, hi):
    t = np.clip((value - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def bind(points, names):
    """Blend adjacent pivots on each limb; the lateral cape hangs from the hips."""
    x, y, z = points.T
    side = abs(x)
    # Lower hems of the flared sleeves in the source's frontal projection.
    hem = np.interp(
        side, [0.12, 0.20, 0.30, 0.42, 0.54], [0.52, 0.47, 0.435, 0.37, 0.302]
    )
    sleeve = ramp(y, hem - 0.016, hem + 0.012) * (1 - ramp(y, 0.555, 0.605))
    sleeve *= ramp(side, 0.095, 0.216)
    wrist = ramp(side, 0.548, 0.611)
    elbow = ramp(side, 0.335, 0.457)
    shoulder = ramp(side, 0.132, 0.229)
    head = ramp(y, 0.555, 0.62)
    neck = ramp(y, 0.528, 0.581)
    # The legs are close together. Their boots and stockings sit forward of the
    # rear cape, whose two long sides must stay independent of the shins.
    leg = (1 - ramp(side, 0.137, 0.219)) * ramp(z, -0.060, 0.013)
    leg *= 1 - ramp(y, -0.067, 0.153)
    knee = 1 - ramp(y, -0.480, -0.299)
    ankle = 1 - ramp(y, -0.867, -0.750)
    toe = ramp(z, 0.119, 0.177) * (1 - ramp(y, -0.903, -0.842))
    posed = points * 0.855 + np.array([0.003, 0.950267 * 0.855, 0.090], "f")
    posed[:, 1] += sleeve * (0.025 + 0.019 * (1 - elbow))
    posed[:, 2] += 0.023 * head + 0.039 * (1 - ramp(abs(y - 0.12), 0.08, 0.39))
    j = np.empty((len(x), 4), "u1")
    weights = np.empty((len(x), 4), "f")
    # Bound temporary influence storage for four-million-triangle sources.
    slot = {name: i for i, name in enumerate(names)}
    for begin in range(0, len(x), 65536):
        s = slice(begin, begin + 65536)
        w = np.zeros((len(x[s]), len(names)), "f")

        arm = sleeve[s]
        lower = (1 - arm) * leg[s]
        trunk = 1 - arm - lower
        for label, sign in [("Left", x[s] >= 0), ("Right", x[s] < 0)]:
            a = arm * sign
            w[:, slot[label + "Hand"]] = a * wrist[s]
            w[:, slot[label + "ForeArm"]] = a * (1 - wrist[s]) * elbow[s]
            w[:, slot[label + "Arm"]] = a * (1 - elbow[s]) * shoulder[s]
            w[:, slot[label + "Shoulder"]] = a * (1 - elbow[s]) * (1 - shoulder[s])
            l = lower * sign
            w[:, slot[label + "ToeBase"]] = l * ankle[s] * toe[s]
            w[:, slot[label + "Foot"]] = l * ankle[s] * (1 - toe[s])
            w[:, slot[label + "Leg"]] = l * (1 - ankle[s]) * knee[s]
            w[:, slot[label + "UpLeg"]] = l * (1 - knee[s])
        w[:, slot["Head"]] = trunk * head[s]
        w[:, slot["neck"]] = trunk * (1 - head[s]) * neck[s]
        body = trunk * (1 - head[s]) * (1 - neck[s])
        for name, lo, hi in [
            ("Spine", 0.420, 0.519),
            ("Spine01", 0.288, 0.405),
            ("Spine02", 0.147, 0.295),
        ]:
            share = ramp(y[s], lo, hi)
            w[:, slot[name]] = body * share
            body = body * (1 - share)
        w[:, slot["Hips"]] = body
        indices = np.argsort(-w, axis=1, kind="stable")[:, :4]
        values = np.take_along_axis(w, indices, axis=1)
        j[s], weights[s] = indices, values / values.sum(1, keepdims=True)
    return posed, j, weights


def crystal_veil(archive, names):
    position, normal, texcoords, corners, paint = read_mesh(archive)
    posed, joints, weights = bind(position, names)
    # FBX normals and texture coordinates have their own indices at a seam.
    keys = np.ascontiguousarray(corners, dtype="<u4").view("V12").ravel()
    _, first, inverse = np.unique(keys, return_index=True, return_inverse=True)
    pv, nv, tv = corners[first].T
    uv = texcoords[tv]
    # Curl the four fingers around the staff, preserving their arclength and
    # original UVs. The thumb sits forward of them; the casting hand stays open.
    run = np.maximum(0, GRIP[0] - position[:, 0])
    blend = 1 - ramp(position[:, 2], 0.124, 0.145)
    bend = run / FINGER_RADIUS
    bent = (bend > 0) & (blend > 0)
    angle = bend[bent]
    radius = position[bent, 1] - GRIP[1]
    posed[bent, 0] += 0.855 * blend[bent] * (run[bent] - radius * np.sin(angle))
    posed[bent, 1] += 0.855 * blend[bent] * radius * (np.cos(angle) - 1)
    normals = normal[nv].copy()
    angle = bend[pv] * blend[pv]
    nx, ny = normals[:, 0].copy(), normals[:, 1].copy()
    normals[:, 0] = nx * np.cos(angle) - ny * np.sin(angle)
    normals[:, 1] = nx * np.sin(angle) + ny * np.cos(angle)
    atlas = np.asarray(Image.open(BytesIO(paint)).convert("RGB"))
    h, w = atlas.shape[:2]
    x, y, z = position[pv].T
    rgb = (
        atlas[
            (uv[:, 1] * h).astype(int).clip(0, h - 1),
            (uv[:, 0] * w).astype(int).clip(0, w - 1),
        ].astype("f")
        / 255
    )
    r, g, b = rgb.T
    # Include the painted irises and lashes, excluding the bangs in front.
    skin = ramp(r - b, 0.009, 0.08) * ramp(r - g, 0.009, 0.09)
    eyes = (1 - ramp(abs(abs(x + 0.003) - 0.047), 0.022, 0.029)) * (
        1 - ramp(abs(y - 0.724), 0.012, 0.023)
    )
    face = (
        (1 - ramp(abs(x + 0.003), 0.067, 0.105))
        * ramp(y, 0.613, 0.640)
        * (1 - ramp(y, 0.739, 0.762))
    )
    face *= ramp(z, 0.078, 0.133)
    coverage = np.rint(1 + 254 * face * np.maximum(skin, eyes)).astype("u1")
    brass = ramp(r - b, 0.15, 0.36) * ramp(g - b, 0.04, 0.19)
    gem = ramp(b - r, 0.26, 0.48) * ramp(g - r, 0.20, 0.48) * ramp(g, 0.38, 0.7)
    metal = np.maximum(brass, gem)
    limbs = (
        ramp(abs(x), 0.575, 0.62) * ramp(y, 0.41, 0.50)
        + (1 - ramp(abs(x), 0.13, 0.18)) * (1 - ramp(abs(y + 0.10), 0.06, 0.14))
    ).clip(0, 1)
    cloth = (1 - metal) * (1 - coverage.astype("f") / 255) * (1 - skin * limbs)
    leather = cloth * (1 - ramp(y, -0.84, -0.73))
    stocking = (
        (cloth - leather)
        * (1 - ramp(abs(x), 0.127, 0.18))
        * (1 - ramp(y, -0.19, -0.10))
        * ramp(z, -0.05, 0.02)
    )
    weave = (
        np.rint(
            255
            * np.stack([metal, cloth - leather - stocking, leather, stocking], axis=1)
        )
        .clip(0, 255)
        .astype("u1")
    )
    return (
        {
            "POSITION": posed[pv],
            "NORMAL": normals,
            "TEXCOORD_0": uv,
            "JOINTS_0": joints[pv],
            "WEIGHTS_0": weights[pv],
            "coverage": coverage,
            "_WEAVE": weave,
        },
        inverse.reshape(-1, 3),
        len(corners) // 3,
    )
