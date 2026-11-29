"""Bake side-profile sculpts into the rigged masters. Input is the pre-repair fighter directory.

Uses NumPy and SciPy. No runtime modifier or new draw call. Model units are metres.
"""

import argparse
import base64
import json
import struct
import subprocess
import zlib
from pathlib import Path

import numpy as np
from portrait_subdivision import refine_edges
from refine_skin import attribute
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation

ROOT = Path(__file__).resolve().parents[1]
# Nose centre in the calibrated eye-to-mouth chart, nose / lip / chin relief in mm,
# and sweep-back of the side lock or hood edge in mm. Native sculpted faces need less.
# Positive vertical chart coordinates run down from the eye line.
PROFILES = {
    "melody": (0.58, 10.0, 5.0, 4.0, 12),
    "rin": (0.55, 8.2, 4.3, 3.6, 23),
    "suzune": (0.57, 7.0, 3.7, 3.2, 9),
    "eleanor": (0.57, 7.5, 3.6, 3.2, 4),
    "yura": (0.61, 5.2, 3.1, 2.0, 6),
    "caster_a": (0.55, 6.2, 3.7, 3.1, 30),
    "dual_k": (0.60, 5.1, 3.1, 2.6, 3),
    "knight_x": (0.58, 5.2, 3.0, 2.8, 5),
    "mecha_s_human": (0.57, 6.2, 3.8, 3.3, 9),
    "polearm_z": (0.57, 3.0, 2.4, 1.5, 1),
    "pyro_f": (0.56, 5.5, 3.5, 2.5, 10),
    "chloe": (0.56, 3.5, 2.9, 2.0, 3),
    "noel": (0.55, 6.0, 3.6, 3.1, 8),
    "sylvie": (0.61, 1.8, 1.5, 1.0, 2),
}
# Edge limits for the oversimplified scans. Other areas retain the source tessellation.
REFINE = {
    "melody": 0.0034,
    "suzune": 0.0038,
    "rin": 0.0035,
    "eleanor": 0.0038,
    "caster_a": 0.0048,
    "dual_k": 0.0048,
    "knight_x": 0.0048,
}
META = json.loads(
    subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            (
                "import {faceLandmarks,mouthContours} from './web/face-landmarks.js';"
                "console.log(JSON.stringify([faceLandmarks,mouthContours]))"
            ),
        ],
        cwd=ROOT,
    )
)


def smooth(value, low, high):
    t = np.clip((value - low) / (high - low), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1.0e-15)


class Portrait:
    def __init__(self, name, positions, coverage, head):
        left, right, mouth = np.asarray(META[0][name][:3])
        self.center = (left + right) * 0.5
        across = unit(right - left)
        up = self.center - mouth
        up -= across * (up @ across)
        self.width, self.height = np.linalg.norm(right - left) * 0.5, np.linalg.norm(up)
        up = unit(up)
        self.axes = np.stack((across, up, np.cross(across, up))).T
        self.name = name
        self.settings = PROFILES[name]
        self.mouth_x = (META[1][name][0] - 384) / 146
        self.mouth_y = (META[1][name][1] - 380) / 148
        # Only exposed painted skin contributes reference depths. A glove or a strand
        # in front of the cheek must not become the reconstructed cheek surface.
        seeds = (coverage > 165) & (head > (0.75 if name == "yura" else 0.16))
        coords = np.unique(positions[seeds], axis=0)
        self.skin = (coords - self.center) @ self.axes
        self.tree = cKDTree(self.skin[:, :2])
        self.surface = cKDTree(self.skin)
        # Sample the reference field once on a regular chart. Fitting a different
        # neighbour set at each render vertex etched the edges of the old triangles.
        self.step = 0.001
        self.origin = np.array([-2.5 * self.width, -2.25 * self.height])
        gx = np.arange(self.origin[0], 2.5 * self.width + self.step, self.step)
        gy = np.arange(self.origin[1], 1.24 * self.height + self.step, self.step)
        xx, yy = np.meshgrid(gx, gy)
        xy = np.column_stack((xx.ravel(), yy.ravel()))
        d, ix = self.tree.query(xy, k=24)
        near = self.skin[ix]
        uv = (near[:, :, :2] - xy[:, None, :]) / 0.009
        mat = np.concatenate((uv, np.ones((*uv.shape[:2], 1))), axis=2)
        kernel = 1 / (1 + (d / 0.008) ** 2) ** 2
        # Reject a stray painted lock in front of the cheek when fitting the skin.
        median = np.median(near[:, :, 2], axis=1, keepdims=True)
        kernel /= 1 + ((near[:, :, 2] - median) / 0.014) ** 4
        trans = (mat * kernel[:, :, None]).transpose(0, 2, 1)
        lhs = trans @ mat + np.diag([0.08, 0.08, 0.00001])
        field = np.linalg.solve(lhs, trans @ near[:, :, 2:3])[:, 2, 0]
        self.depth = gaussian_filter(field.reshape(xx.shape), 2.5, mode="nearest")
        self.support = gaussian_filter(d[:, 0].reshape(xx.shape), 2.0, mode="nearest")

    def coords(self, p):
        return (p - self.center) @ self.axes

    def limits(self, p):
        local = self.coords(p)
        x, y, z = (local / [self.width, -self.height, self.width]).T
        facial = (abs(x) < 1.8) & (y > -0.35) & (y < 1.88) & (z > -0.85) & (z < 1.02)
        fringe = (abs(x) < 2.35) & (y > -0.96) & (y < 1.15) & (z > -0.95) & (z < 1.36)
        out = np.full(len(p), np.inf)
        out[fringe] = 0.0105
        near = self.surface.query(local[facial], k=1)[0] < 0.026
        out[np.flatnonzero(facial)[near]] = REFINE[self.name]
        return out

    def sculpt(self, p, head):
        loc = self.coords(p)
        x, y, z = (loc / [self.width, -self.height, self.width]).T
        area = (abs(x) < 3.7) & (y > -0.98) & (y < 2.13) & (z > -2.3) & (z < 1.8)
        ids = np.flatnonzero(area)
        q = loc[ids]
        x, y, z = x[ids], y[ids], z[ids]
        chart = ((q[:, :2] - self.origin) / self.step).T[::-1]
        fit = map_coordinates(self.depth, chart, order=1, mode="nearest")
        support = map_coordinates(self.support, chart, order=1, mode="nearest")
        gap = fit - q[:, 2]
        skin = (
            (1 - smooth(abs(gap), 0.005, 0.016))
            * (1 - smooth(support, 0.009, 0.023))
            * (1 - smooth(abs(x), 1.40, 1.92))
            * (1 - smooth(y, 1.67, 1.98))
            * smooth(y, -0.52, -0.22)
        )
        if self.name == "yura":
            skin *= smooth(head[ids], 0.50, 0.85)
        nose_y, nose, lip, chin, sweep = self.settings

        # Widths are normalized by eye spacing; the lip centre follows the actual
        # painted seam (not the mesh origin on the asymmetric / posed characters).
        def bump(cx, cy, sx, sy):
            return np.exp(-0.5 * (((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2))

        mx, my = self.mouth_x, self.mouth_y
        tip = 0.76 * bump(0, nose_y, 0.235, 0.118) + 0.36 * bump(0, nose_y - 0.21, 0.17, 0.235)
        wings = 0.16 * (
            bump(-0.22, nose_y + 0.038, 0.10, 0.083) + bump(0.22, nose_y + 0.038, 0.10, 0.083)
        )
        under_nose = 0.23 * bump(0, nose_y + 0.19, 0.23, 0.085)
        cupid = 0.82 * (
            bump(mx - 0.12, my - 0.065, 0.17, 0.057) + bump(mx + 0.12, my - 0.065, 0.17, 0.057)
        )
        lower_lip = 1.12 * bump(mx, my + (0.115 if self.name == "melody" else 0.082), 0.32, 0.068)
        opening = 0.56 * bump(mx, my + 0.006, 0.36, 0.044)
        chin_pad = bump(mx, my + 0.34, 0.40, 0.12) - 0.48 * bump(mx, my + 0.208, 0.34, 0.062)
        cheeks = bump(-0.90, 0.45, 0.38, 0.35) + bump(0.90, 0.45, 0.38, 0.35)
        lid = bump(-1, 0.115, 0.40, 0.085) + bump(1, 0.115, 0.40, 0.085)
        relief = (
            nose * (tip + wings - under_nose)
            + lip * (cupid + lower_lip - opening)
            + chin * chin_pad
            + 0.38 * chin * cheeks
            + 0.28 * lip * lid
        ) * 0.001
        relax = 0.95 if self.name in REFINE else 0.24
        dz = skin * (relief + relax * 0.0045 * np.tanh(gap / 0.0045))
        # Sweep the curtain beside the cheek toward the ear, lifting its tip at eye
        # level. A hood has a broader, deeper rim than a strand of hair.
        side = abs(x)
        cloth = (
            smooth(side, 1.25, 1.95)
            * (1 - smooth(side, 2.8, 3.65))
            * smooth(z, -2.15, -0.94)
            * (1 - smooth(z, 1.18, 1.70))
            * smooth(y, -0.95, -0.32)
            * (1 - smooth(y, 1.42, 2.05))
        )
        cloth *= smooth(head[ids], 0.20, 0.78) * (1 - skin)
        back = sweep * 0.001 * cloth
        offset = np.column_stack((np.sign(x) * back * 0.12, back * 0.16, dz - back))
        out = p.copy()
        out[ids] = p[ids] + offset @ self.axes.T
        return out, ids, skin, cloth


def preserve_seams(old, new, ids):
    """Move all UV copies together without collapsing distinct float32 positions."""
    group, inv = np.unique(old[ids], axis=0, return_inverse=True)
    inv = inv.ravel()
    sums = np.zeros_like(group, dtype=float)
    np.add.at(sums, inv, new[ids] - old[ids])
    edited = (group + sums / np.bincount(inv)[:, None]).astype(old.dtype)
    # Nearby layers can round to exactly the same coordinate after sculpting.
    # Keep their distinct weld identities at the precision of the exported GLB.
    while True:
        _, first = np.unique(edited, axis=0, return_index=True)
        if len(first) == len(edited):
            break
        duplicate = np.ones(len(edited), dtype=bool)
        duplicate[first] = False
        # Move an edited point if its unmodified neighbour occupies that location.
        for i in np.flatnonzero(duplicate):
            if np.array_equal(edited[i], group[i]):
                matches = np.flatnonzero(np.all(edited[first] == edited[i], axis=1))
                i = first[matches[0]]
            edited[i] = np.nextafter(edited[i], group[i])
    new[ids] = edited[inv]


def local_normals(streams, new, tris, ids, skin, cloth, coarse):
    """Preserve authored normal detail while rotating it with the edited surface."""
    old = streams["POSITION"]
    touched = np.zeros(len(old), bool)
    touched[ids] = (skin + cloth) > 0.00001
    local = tris[touched[tris].any(axis=1)]
    vertices, compact = np.unique(local, return_inverse=True)
    faces = compact.reshape(-1, 3)
    _, weld = np.unique(old[vertices], axis=0, return_inverse=True)
    weld = weld.ravel()

    def normals(xyz):
        t = xyz[vertices][faces]
        area = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
        sum_norm = np.zeros((weld.max() + 1, 3))
        for v in faces.T:
            np.add.at(sum_norm, weld[v], area)
        return unit(sum_norm)[weld]

    base, target = normals(old), normals(new)
    original = streams["NORMAL"][vertices]
    sign = np.where((original * base).sum(axis=1, keepdims=True) < 0, -1.0, 1.0)
    target *= sign
    rotated = unit(original + target - base * sign)
    mix = np.zeros(len(old))
    mix[ids] = (0.73 if coarse else 0.16) * skin + 0.12 * cloth
    n = unit(rotated * (1 - mix[vertices, None]) + target * mix[vertices, None])
    selected = touched[vertices] & (np.linalg.norm(base, axis=1) > 0.5)
    vi = vertices[selected]
    streams["NORMAL"][vi] = n[selected]
    if "TANGENT" in streams:
        tangent = streams["TANGENT"][vi, :3]
        nn = n[selected]
        streams["TANGENT"][vi, :3] = unit(tangent - nn * (tangent * nn).sum(axis=1, keepdims=True))


def smooth_skin_normals(frame, streams, new, ids, skin):
    # Reconstruct the normals of the exposed skin from its smoothed depth field.
    # The original vertex normals on a decimated triangle can still contain its
    # flat facet even after the silhouette and interpolated positions are repaired.
    local = frame.coords(new[ids])
    face = (skin > 0.06) & (np.abs(local[:, 0]) < frame.width * 1.8)
    fids = ids[face]
    if len(fids):
        uv = ((local[face, :2] - frame.origin) / frame.step).T[::-1]
        weight = np.zeros_like(frame.depth)
        sample = np.zeros_like(weight)
        iy, ix = np.rint(uv).astype(int)
        ok = (iy >= 0) & (ix >= 0) & (iy < weight.shape[0]) & (ix < weight.shape[1])
        # One contribution per welded position, independent of UV seam multiplicity.
        _, unique = np.unique(new[fids[ok]], axis=0, return_index=True)
        nidx = np.flatnonzero(ok)[unique]
        np.add.at(weight, (iy[nidx], ix[nidx]), 1)
        np.add.at(sample, (iy[nidx], ix[nidx]), local[face, 2][nidx])
        den = gaussian_filter(weight, 3.0)
        height = (gaussian_filter(sample, 3.0) + 0.015 * frame.depth) / (den + 0.015)
        gy, gx = np.gradient(gaussian_filter(height, 1.1), frame.step)
        grad = np.column_stack(
            (
                -map_coordinates(gx, uv, order=1, mode="nearest"),
                -map_coordinates(gy, uv, order=1, mode="nearest"),
                np.ones(len(fids)),
            )
        )
        surface = unit(grad) @ frame.axes.T
        original = streams["NORMAL"][fids]
        blend = 0.85 * skin[face] * smooth(original @ frame.axes[:, 2], 0.10, 0.57)
        streams["NORMAL"][fids] = unit(original * (1 - blend[:, None]) + surface * blend[:, None])


def repack(doc, raw, updates):
    # Some exporters pack all meshes' position arrays into one bufferView.
    # Preserve the other accessors, their alignment, and all embedded images.
    binary = bytearray()
    for index, view in enumerate(doc["bufferViews"]):
        start = view.get("byteOffset", 0)
        source = raw[start : start + view["byteLength"]]
        if index in updates:
            edits = sorted(updates[index], key=lambda edit: edit[0])
            result = bytearray()
            cursor = 0
            for offset, old_size, array, accessor_id in edits:
                result.extend(source[cursor:offset])
                doc["accessors"][accessor_id]["byteOffset"] = len(result)
                result.extend(array.tobytes())
                result.extend(bytes(-len(result) % 4))
                cursor = offset + old_size
            result.extend(source[cursor:])
            for aid, acc in enumerate(doc["accessors"]):
                if acc["bufferView"] != index or any(aid == e[3] for e in edits):
                    continue
                offset = acc.get("byteOffset", 0)
                delta = sum(
                    (a.nbytes + (-a.nbytes % 4)) - old
                    for off, old, a, _ in edits
                    if off + old <= offset
                )
                acc["byteOffset"] = offset + delta
            source = result
        binary.extend(bytes(-len(binary) % 4))
        view.update(byteOffset=len(binary), byteLength=len(source))
        binary.extend(source)
    binary.extend(bytes(-len(binary) % 4))
    doc["buffers"][0]["byteLength"] = len(binary)
    h = json.dumps(doc, separators=(",", ":")).encode()
    h += b" " * (-len(h) % 4)
    return (
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(h) + len(binary), len(h), b"JSON")
        + h
        + struct.pack("<I4s", len(binary), b"BIN\0")
        + binary
    )


def correct_source_pose(source, output, registration, joints, weights, movement):
    # Preserve the full-resolution source sculpture as the inverse-DQS target.
    orig = np.load(source)
    bones = json.loads(registration.read_text())["bones"].values()
    q = Rotation.from_matrix(
        np.asarray([b["rotation"] for b in bones]).transpose(0, 2, 1)
    ).as_quat()[joints]
    signs = np.where((q * q[:, :1]).sum(axis=2) < 0.0, -1.0, 1.0)
    rotation = Rotation.from_quat((q * (signs * weights)[:, :, None]).sum(axis=1))
    delta = orig["delta"] * orig["quantum"] - rotation.apply(movement)
    quantum = np.maximum(np.abs(delta).max(axis=0) / 32767.0, 1e-12)
    np.savez_compressed(
        output, source=orig["source"], delta=np.rint(delta / quantum).astype("<i2"), quantum=quantum
    )


def process(src, out, registration):
    name = src.stem
    data = src.read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20 : 20 + size])
    raw = data[28 + size :]
    prim = doc["meshes"][0]["primitives"][0]
    attrs = prim["attributes"]
    if prim.get("extras", {}).get("sideProfileVersion"):
        raise ValueError(f"{name}: input already contains the side-profile sculpt")
    streams = {k: attribute(doc, raw, i).copy() for k, i in attrs.items()}
    tri = attribute(doc, raw, prim["indices"]).reshape(-1, 3)
    old_count = len(tri)
    coverage = zlib.decompress(base64.b64decode(prim["extras"]["complexionV1"]))
    streams["coverage"] = np.frombuffer(coverage, "u1")
    rig = doc["skins"][next(n["skin"] for n in doc["nodes"] if n.get("mesh") == 0)]["joints"]
    head_ids = [
        i
        for i, j in enumerate(rig)
        if doc["nodes"][j].get("name", "").lower() in ("head", "head_end", "headfront")
    ]

    def head_weights():
        w = streams["WEIGHTS_0"]
        scale = np.iinfo(w.dtype).max if np.issubdtype(w.dtype, np.integer) else 1.0
        return np.where(np.isin(streams["JOINTS_0"], head_ids), w, 0).sum(1) / scale

    frame = Portrait(name, streams["POSITION"], streams["coverage"], head_weights())
    if name in REFINE:
        tri = refine_edges(streams, tri, frame.limits)
    old = streams["POSITION"]
    new, ids, skin, cloth = frame.sculpt(old, head_weights())
    preserve_seams(old, new, ids)
    local_normals(streams, new, tri, ids, skin, cloth, name in REFINE)
    if name in REFINE:
        smooth_skin_normals(frame, streams, new, ids, skin)
    streams["POSITION"] = new
    if name == "sylvie":
        correct_source_pose(
            src.parent.parent / "source-pose.npz",
            out.parent / "source-pose.npz",
            registration,
            streams["JOINTS_0"],
            streams["WEIGHTS_0"],
            new - old,
        )
    changes = {}
    index_id = prim["indices"]
    target_index = (
        "<u4" if tri.max() > 65535 or doc["accessors"][index_id]["componentType"] == 5125 else "<u2"
    )
    replacements = [
        (i, streams[k])
        for k, i in attrs.items()
        if name in REFINE or k in ("POSITION", "NORMAL", "TANGENT")
    ]
    if name in REFINE:
        replacements.append((index_id, tri.astype(target_index).reshape(-1, 1)))
    for aid, arr in replacements:
        acc = doc["accessors"][aid]
        before = attribute(doc, raw, aid)
        if aid == index_id:
            acc["componentType"] = 5125 if arr.dtype.itemsize == 4 else 5123
        changes.setdefault(acc["bufferView"], []).append(
            (acc.get("byteOffset", 0), before.nbytes, arr, aid)
        )
        acc["count"] = len(arr)
        if "min" in acc:
            acc["min"] = arr.min(axis=0).tolist()
        if "max" in acc:
            acc["max"] = arr.max(axis=0).tolist()
    prim["extras"]["complexionV1"] = base64.b64encode(
        zlib.compress(streams["coverage"].tobytes(), 9)
    ).decode()
    prim["extras"].pop("cavityPairsV1", None)
    prim["extras"]["sideProfileVersion"] = 1
    (out / src.name).write_bytes(repack(doc, raw, changes))
    mm = np.linalg.norm(new - old, axis=1) * 1000
    print(
        f"{name:15} {old_count:9} -> {len(tri):9} tris; {sum(mm > 0.05):6} vertices moved >0.05 mm; peak {mm.max():.2f} mm",
        flush=True,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("fighters", nargs="*")
    args = parser.parse_args()
    if args.source.resolve() == args.output.resolve():
        parser.error("Choose a separate bake directory")
    args.output.mkdir(parents=True, exist_ok=True)
    for name in args.fighters or PROFILES:
        process(
            args.source / (name + ".glb"),
            args.output,
            ROOT / "media/rsi-sylvie/model/registration.json",
        )
