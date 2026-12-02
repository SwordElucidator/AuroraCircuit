"""Build independently loadable portrait / battle assets from registered native FBX surfaces."""

import argparse
import base64
import copy
import gzip
import importlib
import io
import json
import struct
import subprocess
import sys
import tempfile
import unicodedata
import zlib
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import eleanor_scholar
import replacement_tpose
import sylvie_guardian
import yuki_frostblade
from meshy_fbx import read_mesh
from PIL import Image
from refine_skin import unit
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from selene_veil import GRIP, bind, crystal_veil

ROOT = Path(__file__).resolve().parents[1]
RIGS = ROOT / "assets/fighters"
profile = importlib.import_module("refit-portrait-profile")
restore = importlib.import_module("restore-fbx-surface")
PATTERNS = {
    **replacement_tpose.ARCHIVES,
    "melody": "*Melody_fbx.zip",
    "noel": "anime girl 3d model.zip",
    "sylvie": "Meshy_AI_sylvie_v2_fbx.zip",
    "chloe": "*whale_maid_character*fbx.zip",
    "caster_a": "Meshy_AI_Crystal_Veil_Sorceress_20261127_texture_fbx.zip",
    "pyro_f": "Meshy_AI_Yuki_v2_fbx.zip",
}
BUDGETS = [2300000, 600000, 120000, 80000, 40000, 30000, 15000, 10000]
TIERS = {"standard": [1, 3, 5, 7], "high": [0, 2, 4, 6]}
DTYPES = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
SIZES = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def glb(path):
    b = path.read_bytes()
    end = 20 + struct.unpack_from("<I", b, 12)[0]
    return json.loads(b[20:end]), memoryview(b)[end + 8 :]


def attr(doc, blob, i):
    a = doc["accessors"][i]
    v = doc["bufferViews"][a["bufferView"]]
    dt = np.dtype(DTYPES[a["componentType"]])
    size = SIZES[a["type"]]
    return np.ndarray(
        (a["count"], size),
        dt,
        blob,
        offset=v.get("byteOffset", 0) + a.get("byteOffset", 0),
        strides=(v.get("byteStride", size * dt.itemsize), dt.itemsize),
    )


def unpack(doc, blob, p):
    return {
        key: attr(doc, blob, index).copy() for key, index in p["attributes"].items()
    }, attr(doc, blob, p["indices"]).reshape(-1, 3)


def garment(path):
    b = gzip.decompress(path.read_bytes())
    pos = 8 if b[:4] == b"WRB2" else 4
    end = struct.unpack_from("<I", b, 4)[0] if pos == 8 else len(b)
    data = {}
    while pos < end:
        m, j, n = struct.unpack_from("<HHI", b, pos)
        pos += 8
        data[m, j] = np.frombuffer(b, "u1", count=n * 4, offset=pos).reshape(-1, 4)
        pos += n * 4
    return data


def cafe_sleeves(p, corners):
    """Split the native cardigan at contact and free both wrists for the guitar hands."""
    xyz = p[corners[:, 0].reshape(-1, 3)].mean(1)
    x, y, z = xyz.T
    right = x < np.interp(
        y,
        [0.19, 0.245, 0.32, 0.405, 0.475, 0.54, 0.64],
        [-0.257, -0.198, -0.135, -0.133, -0.122, -0.121, -0.111],
    )
    right &= (
        (
            z
            > np.interp(
                y,
                [0.19, 0.288, 0.36, 0.42, 0.54],
                [-0.028, -0.066, -0.075, -0.043, -0.046],
            )
        )
        & (y > 0.218)
        & (y < 0.644)
    )
    left = x > np.interp(
        y,
        [-0.06, 0.02, 0.10, 0.17, 0.25, 0.32, 0.38, 0.47, 0.55, 0.64],
        [0.263, 0.241, 0.205, 0.165, 0.144, 0.112, 0.104, 0.10, 0.108, 0.116],
    )
    left &= (
        (y > -0.062)
        & (y < 0.644)
        & (
            z
            > np.interp(
                y,
                [0, 0.18, 0.28, 0.36, 0.48, 0.64],
                [0.016, -0.008, -0.007, 0.006, -0.017, -0.013],
            )
        )
    )
    left &= z < np.interp(
        y, [0.03, 0.15, 0.26, 0.38, 0.55], [0.199, 0.197, 0.197, 0.159, 0.144]
    )
    keep = ~(((x < -0.151) & (y > 0.439) & (z > 0.148)) | (left & (y < 0.056)))
    region = np.where(left, 2, np.where(right, 1, 0))
    return np.column_stack(
        [corners.reshape(-1, 3, 3)[keep].reshape(-1, 3), np.repeat(region[keep], 3)]
    )


def native_meshy(archive, donor, name):
    p, n, u, c, _ = read_mesh(archive)
    raw_count = len(c) // 3
    if name == "suzune":
        c = cafe_sleeves(p, c)
    packed = np.ascontiguousarray(c, dtype="<u4").view(f"V{4 * c.shape[1]}").ravel()
    _, first, indices = np.unique(packed, return_index=True, return_inverse=True)
    ci = c[first]
    uv = u[ci[:, 2]]
    # The atlas is shared with the rigging donor. Fit the bind transform from
    # corresponding UV samples, rejecting seams and historically moved limbs.
    sample = np.random.default_rng(431).choice(
        len(ci), min(90000, len(ci)), replace=False
    )
    d, idx = cKDTree(donor["TEXCOORD_0"]).query(uv[sample], workers=4)
    a = np.c_[p[ci[sample, 0]], np.ones(len(sample))]
    b = donor["POSITION"][idx]
    good = d < np.quantile(d, 0.70)
    for _ in range(6):
        M = np.linalg.lstsq(a[good], b[good], rcond=None)[0]
        err = np.linalg.norm(a @ M - b, axis=1)
        good = (err < max(0.001, np.quantile(err, 0.55))) & (d < 0.008)
    if not 0.65 < np.linalg.det(M[:3]) < 1.55:
        raise ValueError(f"Invalid UV registration: {M}")
    posed = p @ M[:3] + M[3]
    # Low-frequency rest-pose corrections follow UV controls. Cap drift near
    # the face so the actual native shape survives the transfer.
    residual = b - a @ M
    valid = (d < 0.0025) & (np.linalg.norm(residual, axis=1) < 0.22)
    lo = posed.min(0)
    step = 0.028
    cv = np.floor((posed[ci[sample[valid], 0]] - lo) / step).astype(int)
    cell = np.floor((posed - lo) / step).astype(int)
    shape = tuple(cell.max(0) + 1)
    count = np.zeros(shape)
    np.add.at(count, tuple(cv.T), 1)
    den = np.maximum(0.1, gaussian_filter(count, 0.95))
    for axis in range(3):
        total = np.zeros(shape)
        np.add.at(total, tuple(cv.T), residual[valid, axis])
        delta = map_coordinates(
            gaussian_filter(total, 0.95) / den,
            ((posed - lo) / step - 0.5).T,
            order=1,
            mode="nearest",
        )
        posed[:, axis] += delta
    attrs = {
        "POSITION": posed[ci[:, 0]].astype("f4"),
        "NORMAL": unit(n[ci[:, 1]] @ np.linalg.inv(M[:3]).T).astype("f4"),
        "TEXCOORD_0": uv,
    }
    if name == "suzune":
        attrs["cuffRegion"] = ci[:, 3]
        attrs["sourcePoint"] = p[ci[:, 0]]
    return attrs, indices.reshape(-1, 3), raw_count


def guide(d, blob, p, weave):
    a, triangles = unpack(d, blob, p)
    a["triangles"] = triangles
    xyz = a["POSITION"]
    n = len(xyz)
    encoded = p.get("extras", {}).get("complexionV1")
    a["coverage"] = (
        np.frombuffer(zlib.decompress(base64.b64decode(encoded)), dtype="u1")
        if encoded
        else np.zeros(n, "u1")
    )
    a["_WEAVE"] = weave if weave is not None else np.zeros((n, 4), "u1")
    pairs = p.get("extras", {}).get("cavityPairsV1")
    if pairs:
        values = np.frombuffer(base64.b64decode(pairs), "u1")
        a["_CAVITY"] = (
            np.stack([values & 15, values >> 4], axis=1).ravel()[:n, None] * 51
        )
    return a


def transfer(a, donor, same_uv):
    def features(s):
        chunks = [s["POSITION"], 0.008 * s["NORMAL"]]
        if same_uv:
            chunks.append(0.105 * s["TEXCOORD_0"])
        return np.column_stack(chunks)

    if np.array_equal(a["POSITION"], donor["POSITION"]) and np.array_equal(
        a["TEXCOORD_0"], donor["TEXCOORD_0"]
    ):
        idx = slice(None)
    else:
        _, idx = cKDTree(features(donor)).query(features(a), workers=4)
    for key in ["JOINTS_0", "WEIGHTS_0", "coverage", "_WEAVE", "_CAVITY"]:
        if key not in a and key in donor:
            a[key] = donor[key][idx]
    w = a["WEIGHTS_0"].astype("f4")
    w /= np.maximum(w.sum(1, keepdims=True), 1.0e-15)
    a["WEIGHTS_0"] = w
    return a


def rig_cuffs(a, names):
    reg = a.pop("cuffRegion")
    _, y, z = a.pop("sourcePoint").T
    j = a["JOINTS_0"].copy()
    w = a["WEIGHTS_0"].copy()
    spine = names.index("Spine01")
    arms = [
        names.index(side + bone)
        for side in ("Right", "Left")
        for bone in ("Arm", "ForeArm", "Hand")
    ]
    w[(reg == 0)[:, None] & np.isin(j, arms)] = 0
    empty = (reg == 0) & (w.sum(1) < 0.001)
    j[empty, 0] = spine
    w[empty, 0] = 1
    for label, side in [(1, "Right"), (2, "Left")]:
        ids = np.flatnonzero(reg == label)
        v = y[ids]
        depth = z[ids]
        if label == 1:
            elbow = np.maximum.reduce(
                [
                    (depth - 0.061) / 0.093,
                    (0.323 - v) / 0.075,
                    (depth + 0.35 * (v - 0.35) - 0.076) / 0.064,
                ]
            ).clip(0, 1)
            shoulder = ((v - 0.534) / 0.110).clip(0, 1) * (
                1 - ((depth - 0.116) / 0.028).clip(0, 1)
            )
        else:
            elbow = ((0.371 - v) / 0.092).clip(0, 1)
            shoulder = ((v - 0.535) / 0.103).clip(0, 1)
        j[ids] = [names.index(side + "ForeArm"), names.index(side + "Arm"), spine, 0]
        w[ids] = np.column_stack(
            [
                (1 - shoulder) * elbow,
                (1 - shoulder) * (1 - elbow),
                shoulder,
                np.zeros(len(ids)),
            ]
        )
    a["JOINTS_0"] = j
    a["WEIGHTS_0"] = w / w.sum(1, keepdims=True)


def sculpt(name, a, tri, rig, reference):
    heads = [
        i for i, n in enumerate(rig) if n.lower() in ("head", "head_end", "headfront")
    ]
    h = (a["WEIGHTS_0"] * np.isin(a["JOINTS_0"], heads)).sum(1)
    frame = profile.Portrait(name, a["POSITION"], a["coverage"], h)
    new, ids, skin, cloth = frame.sculpt(a["POSITION"], h)
    # Match Chloe's normalized cheek-to-nose relief while preserving each
    # fighter's eye spacing, mouth placement and asymmetric bind pose.
    q = frame.coords(a["POSITION"][ids])
    xy = q[:, :2]
    src = map_coordinates(
        frame.depth, ((xy - frame.origin) / frame.step).T[::-1], order=1, mode="nearest"
    )
    refxy = xy * [reference.width / frame.width, reference.height / frame.height]
    dst = map_coordinates(
        reference.depth,
        ((refxy - reference.origin) / reference.step).T[::-1],
        order=1,
        mode="nearest",
    )
    relief = (
        np.clip(dst * frame.width / reference.width - src, -0.014, 0.014) * 0.40 * skin
    )
    if name != "chloe":
        new[ids] += relief[:, None] * frame.axes[:, 2]
    profile.local_normals(a, new, tri, ids, skin, cloth, False)
    a["POSITION"] = new
    return {
        "sculptedVertices": int((skin > 0.1).sum()),
        "styleReliefMaxMm": round(float(np.abs(relief).max() * 1000), 2)
        if name != "chloe"
        else 0,
    }


class Writer:
    def __init__(self, template, raw):
        self.doc = copy.deepcopy(template)
        self.buf = bytearray()
        self.doc["accessors"] = []
        self.doc["bufferViews"] = []
        remap = {}

        def retain(i):
            if i not in remap:
                a = template["accessors"][i]
                remap[i] = self.accessor(
                    attr(template, raw, i),
                    a["componentType"],
                    a["type"],
                    a.get("normalized", False),
                    "min" in a,
                )
            return remap[i]

        for skin in self.doc.get("skins", []):
            skin["inverseBindMatrices"] = retain(skin["inverseBindMatrices"])
        for clip in self.doc.get("animations", []):
            for s in clip["samplers"]:
                for key in ["input", "output"]:
                    s[key] = retain(s[key])

    def view(self, data):
        self.buf.extend(bytes(-len(self.buf) % 4))
        v = {"buffer": 0, "byteOffset": len(self.buf), "byteLength": len(data)}
        self.doc["bufferViews"].append(v)
        self.buf.extend(data)
        return len(self.doc["bufferViews"]) - 1

    def accessor(self, value, component, kind, normalized=False, bounds=False):
        a = np.ascontiguousarray(value, dtype=DTYPES[component])
        s = {
            "bufferView": self.view(a.tobytes()),
            "componentType": component,
            "type": kind,
            "count": len(a),
        }
        if normalized:
            s["normalized"] = True
        if bounds:
            s.update(
                min=np.atleast_1d(a.min(0)).tolist(),
                max=np.atleast_1d(a.max(0)).tolist(),
            )
        self.doc["accessors"].append(s)
        return len(self.doc["accessors"]) - 1

    def save(self, path):
        self.buf.extend(bytes(-len(self.buf) % 4))
        self.doc["buffers"] = [{"byteLength": len(self.buf)}]
        header = json.dumps(self.doc, separators=(",", ":")).encode()
        header += b" " * (-len(header) % 4)
        path.parent.mkdir(parents=True, exist_ok=True)
        temp = path.with_suffix(".tmp")
        with temp.open("wb") as f:
            f.write(
                struct.pack(
                    "<4sIII4s",
                    b"glTF",
                    2,
                    28 + len(header) + len(self.buf),
                    len(header),
                    b"JSON",
                )
            )
            f.write(header)
            f.write(struct.pack("<I4s", len(self.buf), b"BIN\0"))
            f.write(self.buf)
        temp.replace(path)


def source_parts(name, archive, folder, donors):
    if name in restore.FEATURES or name in ("noel", "chloe"):
        path = folder / (
            "noel-original-surface/model/noel.glb" if name == "noel" else name + ".glb"
        )
        if not path.exists():
            if name == "noel":
                author = importlib.import_module("noel-surface")
                author.audit = path.parent.parent
                author.build(*author.source(archive), subdivide=False)
            elif name == "chloe":
                subprocess.run(
                    [
                        sys.executable,
                        ROOT / "scripts/restore-chloe.py",
                        archive,
                        RIGS / "chloe.glb",
                        path,
                    ],
                    check=True,
                )
            else:
                restore.register(archive, RIGS / (name + ".glb"), path)
        doc, buf = glb(path)
        parts = {
            (m, j): unpack(doc, buf, p)
            for m, mesh in enumerate(doc["meshes"])
            for j, p in enumerate(mesh["primitives"])
        }
        if name == "noel":
            native = json.loads((path.parent / "topology.json").read_text())[
                "sourceTriangles"
            ]
        elif name == "chloe":
            native = len(read_mesh(archive)[3]) // 3
        else:
            native = sum(len(t) for _, t in parts.values())
        return parts, native
    a, t, n = native_meshy(archive, donors[0, 0], name)
    parts = {(0, 0): (a, t)}
    if name == "yura":
        a = donors[0, 1]
        d, b = glb(RIGS / "yura.glb")
        _, t = unpack(d, b, d["meshes"][0]["primitives"][1])
        parts[0, 1] = (a, t)  # game-authored inner bodice, absent from Meshy's scan
    return parts, n


def setup_textures(writer, source_doc, blob, paint, limit):
    for i, img in enumerate(writer.doc["images"]):
        v = source_doc["bufferViews"][img["bufferView"]]
        start = v.get("byteOffset", 0)
        data = paint if i == 0 else blob[start : start + v["byteLength"]]
        im = Image.open(io.BytesIO(data))
        has_alpha = "A" in im.getbands() and im.getchannel("A").getextrema()[0] < 255
        im = im.convert("RGBA" if has_alpha else "RGB")
        im.thumbnail((limit, limit), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        if has_alpha:
            im.save(out, "PNG")
            mime = "image/png"
        else:
            im.save(out, "JPEG", quality=96 if limit > 2048 else 93, subsampling=0)
            mime = "image/jpeg"
        img.update(bufferView=writer.view(out.getvalue()), mimeType=mime)


def write_primitive(writer, m, j, a, levels, tier, targets):
    portrait = levels[TIERS[tier][0]]
    keep = np.unique(portrait)
    remap = np.full(len(a["POSITION"]), -1, "i4")
    remap[keep] = np.arange(len(keep))
    w = a["WEIGHTS_0"][keep]
    weights = np.floor(w * 255).astype("i2")
    spare = 255 - weights.sum(1)
    order = np.argsort(-(w * 255 - weights), axis=1)
    for k in range(4):
        weights[np.arange(len(keep)), order[:, k]] += spare > k
    if not (weights.sum(1) == 255).all():
        raise ValueError("Non-unit skin weights")
    attrs = {}
    for key, data in a.items():
        if key == "coverage":
            continue
        v = weights if key == "WEIGHTS_0" else data[keep]
        component = (
            5121 if key in ("WEIGHTS_0", "JOINTS_0", "_WEAVE", "_CAVITY") else 5126
        )
        if key == "JOINTS_0" and v.max() > 255:
            component = 5123
        attrs[key] = writer.accessor(
            v,
            component,
            {1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4"}[v.shape[1]],
            key in ("_WEAVE", "_CAVITY", "WEIGHTS_0"),
            key == "POSITION",
        )
    indices = remap[portrait.ravel()]
    battle_targets = [min(len(indices) // 3, targets[i]) for i in TIERS[tier][1:]]
    ct = 5123 if len(keep) <= 65535 else 5125
    prim = writer.doc["meshes"][m]["primitives"][j]
    prim.update(
        attributes=attrs,
        indices=writer.accessor(indices, ct, "SCALAR"),
        extras={
            "complexionV1": base64.b64encode(
                zlib.compress(a["coverage"][keep].tobytes(), 6)
            ).decode(),
            "battleLodsV1": [
                {
                    "bufferView": writer.view(bytes(count * 3 * np.dtype(DTYPES[ct]).itemsize)),
                    "componentType": ct,
                    "count": count * 3,
                }
                for count in battle_targets
            ],
        },
    )
    return [len(indices) // 3, *battle_targets]


def reduce_part(a, t, targets, work, name):
    p = a["POSITION"]
    w = a["WEIGHTS_0"]
    j = a["JOINTS_0"].astype("f4")
    left, right, mouth = np.array(profile.META[0][name][:3])
    mid = (left + right) * 0.5
    width = np.linalg.norm(right - left) * 0.5
    horizontal = (right - left) / (2 * width)
    vertical = mid - mouth
    vertical -= horizontal * (vertical @ horizontal)
    vertical /= np.linalg.norm(vertical)
    front = np.cross(horizontal, vertical)
    loc = (p - mid) @ np.stack((horizontal, vertical, front)).T
    mask = np.exp(
        -0.5
        * (
            (loc[:, 0] / (0.98 * width)) ** 2
            + (loc[:, 1] / (0.089)) ** 2
            + (loc[:, 2] / 0.066) ** 2
        )
    )
    features = np.column_stack(
        [
            a["NORMAL"],
            a["TEXCOORD_0"],
            (np.sin(j * 2.4) * w).sum(1),
            (np.cos(j * 2.4) * w).sum(1),
            mask * loc[:, 0] / width,
            mask * loc[:, 1] / width,
            mask * loc[:, 2] / width,
        ]
    )
    # Uniform 2.2 mm samples anchor both sides of the eyes, lips and cheek;
    # repeated copies on a UV seam receive identical protection.
    anchors = np.zeros(len(p), "u1")
    face = np.flatnonzero(mask > 0.26)
    if len(face):
        cells = np.floor(p[face] / 0.0022).astype("i4")
        _, first = np.unique(cells, axis=0, return_index=True)
        anchors[face[first]] = 1
    native_uv = name in ("caster_a", "sylvie", "eleanor", "pyro_f") or name in replacement_tpose.FITS
    if native_uv:
        anchors[a["coverage"] > 40] = 1
    p.astype("<f4").tofile(work / "pos.bin")
    features.astype("<f4").tofile(work / "features.bin")
    anchors.tofile(work / "anchors.bin")
    t.astype("<u4").tofile(work / "indices.bin")
    subprocess.run(
        [
            "node",
            str(ROOT / "scripts/remodel-indices.mjs"),
            str(work),
            json.dumps(targets),
            "native-uv" if native_uv else "registered",
        ],
        check=True,
    )
    if native_uv:
        a["_CAVITY"] = np.fromfile(work / "cavity.bin", dtype="u1")[:, None]
    return [
        np.fromfile(work / f"level-{i}.bin", dtype="<u4") for i in range(len(targets))
    ]


def save_native_master(name, doc, raw, attrs, levels, paint, provenance, style, targets):
    """Keep the character tools' 4K rig master and external LODs on the same revision."""
    writer = Writer(doc, raw)
    writer.doc["images"][0].update(bufferView=writer.view(paint), mimeType="image/png")
    for image, original in zip(writer.doc["images"][1:], doc["images"][1:]):
        view = doc["bufferViews"][original["bufferView"]]
        offset = view.get("byteOffset", 0)
        image["bufferView"] = writer.view(raw[offset:offset+view["byteLength"]])
    tier = "high" if name in ("polearm_z", "mecha_s_human") else "standard"
    counts = write_primitive(writer, 0, 0, attrs, levels, tier, targets)
    writer.doc["asset"]["extras"] = dict(
        original=provenance, tier="authoring", triangles=counts, **style
    )
    prim = writer.doc["meshes"][0]["primitives"][0]
    weave = attr(writer.doc, writer.buf, prim["attributes"]["_WEAVE"]).copy()
    payload = b"WRB1" + struct.pack("<HHI", 0, 0, len(weave)) + weave.tobytes()
    with tempfile.TemporaryDirectory(dir=RIGS) as directory:
        work = Path(directory)
        writer.save(work / (name + ".glb"))
        subprocess.run(["node", ROOT / "scripts/rebake-battle.mjs", work / (name + ".glb")], check=True)
        (work / (name + ".weave")).write_bytes(gzip.compress(payload, mtime=0))
        for script in ("bake-main-lod.mjs", "bake-small-seat.mjs"):
            subprocess.run(["node", ROOT / "scripts" / script, work], check=True)
        if name == "yura":
            subprocess.run(["node", ROOT / "scripts/bake-portrait-lod.mjs", work], check=True)
        for path in work.iterdir():
            path.replace(RIGS / path.name)


def build(name, options, reference):
    (archive,) = options.downloads.glob(PATTERNS[name])
    with ZipFile(archive) as bundle:
        f = next(i for i in bundle.infolist() if i.filename.lower().endswith(".fbx"))
        image = next(
            i
            for i in bundle.infolist()
            if i.filename.lower().endswith(("texture.png", "basecolor.jpg"))
        )
        paint = bundle.read(image)
        provenance = {
            "archive": unicodedata.normalize("NFC", archive.name),
            "fbx": f.filename,
            "fbxCrc32": f"{f.CRC:08x}",
            "atlas": image.filename,
            "atlasCrc32": f"{image.CRC:08x}",
        }
    d, b = glb(RIGS / (name + ".glb"))
    rig = d["skins"][next(n["skin"] for n in d["nodes"] if n.get("mesh") == 0)][
        "joints"
    ]
    names = [d["nodes"][node]["name"] for node in rig]
    replacement = name in replacement_tpose.FITS or name in ("sylvie", "eleanor", "pyro_f")
    if name in ("sylvie", "pyro_f"):
        source = yuki_frostblade.source if name == "pyro_f" else sylvie_guardian.source
        attrs, triangles, original_count, target, marks = source(archive, names)
        if not np.allclose(profile.META[0][name][:3], marks, atol=.00005):
            raise ValueError(f"{name} V2 face landmarks do not match the source: {marks}")
        b = bytearray(b)
        replacement_tpose.fit_skeleton(d, b, attr, name, target=target)
        if name == "pyro_f":
            yuki_frostblade.fit_palms(d, b, attr, names, target)
            sylvie_guardian.replace_maps(d, b, archive, "Frostblade Schoolgirl")
            material = d["materials"][0]
            material["normalTexture"] = {"index": 1, "scale": .7}
            material["pbrMetallicRoughness"].update(
                metallicRoughnessTexture={"index": 2}, metallicFactor=1, roughnessFactor=1
            )
        else:
            sylvie_guardian.fit_grip(d, names, target)
            sylvie_guardian.replace_maps(d, b, archive)
        parts = {(0, 0): (attrs, triangles)}
    elif replacement:
        if name == "rin" and len(d["meshes"]) == 2:
            # The previous scan carried a painted sword. The V2 outfit carries
            # the game's separate katana and scabbard on this hip socket.
            grip = next(i for i, node in enumerate(d["nodes"]) if node.get("name") == "SheathedGrip")
            if d["nodes"][grip]["mesh"] != 1:
                raise ValueError("Unexpected sheathed grip mesh")
            d["meshes"].pop()
            d["scenes"][d.get("scene", 0)]["nodes"].remove(grip)
            d["nodes"][rig[names.index("Hips")]]["children"].append(grip)
            d["nodes"][grip] = {"name": "RinSayaMount"}
        # The Moonlit source includes its own bodice. Remove the old lining and atlas.
        if name == "yura":
            d["meshes"][0]["primitives"] = d["meshes"][0]["primitives"][:1]
            for key in ("materials", "textures", "images"):
                d[key] = d[key][:1]
        b = bytearray(b)
        target = None
        if name == "eleanor":
            target = {k: np.array(p) + eleanor_scholar.OFFSET for k, p in eleanor_scholar.PIVOTS.items()}
            sylvie_guardian.replace_maps(d, b, archive, "Celestial Scholar")
            material = d["materials"][0]
            material["normalTexture"] = {"index": 1, "scale": .7}
            material["pbrMetallicRoughness"].update(
                metallicRoughnessTexture={"index": 2}, metallicFactor=1, roughnessFactor=1
            )
        replacement_tpose.fit_skeleton(d, b, attr, name, target=target)
        attrs, triangles, original_count = replacement_tpose.source(
            archive, name, names, profile.META[0][name]
        )
        parts = {(0, 0): (attrs, triangles)}
    elif name == "caster_a":
        attrs, triangles, original_count = crystal_veil(archive, names)
        parts = {(0, 0): (attrs, triangles)}
        skin = d["skins"][next(n["skin"] for n in d["nodes"] if n.get("mesh") == 0)]
        wrist = names.index("RightHand")
        inverse_bind = attr(d, b, skin["inverseBindMatrices"])[wrist].reshape(4, 4).T
        palm, _, _ = bind(GRIP[None, :], names)
        local = inverse_bind @ np.append(palm[0], 1)
        children = d["nodes"][rig[wrist]].setdefault("children", [])
        marker = next(
            (i for i in children if d["nodes"][i]["name"] == "RightPalmGrip"), None
        )
        if marker is None:
            marker = len(d["nodes"])
            children.append(marker)
            d["nodes"].append({"name": "RightPalmGrip"})
        d["nodes"][marker]["translation"] = local[:3].tolist()
    else:
        weave = garment(RIGS / (name + ".weave"))
        donors = {
            (m, j): guide(d, b, p, weave.get((m, j)))
            for m, mesh in enumerate(d["meshes"])
            for j, p in enumerate(mesh["primitives"])
        }
        parts, original_count = source_parts(
            name, archive, options.native, donors
        )
    provenance["originalTriangles"] = original_count
    limits = [min(limit, original_count) for limit in BUDGETS]
    writers = {tier: Writer(d, b) for tier in TIERS}
    for tier, writer in writers.items():
        setup_textures(writer, d, b, paint, 2048 if tier == "standard" else 4096)
    total = sum(len(t) for a, t in parts.values())
    counts = {k: np.zeros(4, int) for k in TIERS}
    style = {"sculptedVertices": 0, "styleReliefMaxMm": 0}
    for (m, j), (a, t) in parts.items():
        if not replacement and name != "caster_a":
            transfer(a, donors[m, j], name not in ("dual_k", "knight_x"))
        if not replacement and name != "caster_a" and (m, j) == (0, 0):
            if "cuffRegion" in a:
                rig_cuffs(a, names)
            style = sculpt(name, a, t, names, reference)
        if replacement:
            style["nativeFaceV2"] = True
            if name == "dual_k":
                style["sculptedVertices"] = replacement_tpose.round_volta_chin(a)
        targets = [max(1, min(len(t), limit * len(t) // total)) for limit in limits]
        with tempfile.TemporaryDirectory(dir=options.native) as temp:
            levels = reduce_part(a, t, targets[:2], Path(temp), name)
        for tier, writer in writers.items():
            counts[tier] += write_primitive(writer, m, j, a, levels, tier, targets)
        if name == "caster_a" or replacement:
            save_native_master(name, d, b, a, levels, paint, provenance, style, targets)
    for tier, writer in writers.items():
        measurements = counts[tier].tolist()
        if any(
            count > limits[level]
            for count, level in zip(measurements, TIERS[tier], strict=True)
        ):
            raise ValueError(f"{name} exceeds its {tier} triangle budget")
        writer.doc["asset"]["extras"] = dict(
            original=provenance, tier=tier, triangles=measurements, **style
        )
        # The final battle streams are baked against this tier's own UV charts
        # and normalized skin weights. Publish the tier only after validation.
        with tempfile.TemporaryDirectory(dir=RIGS / tier) as staging:
            path = Path(staging) / (name + ".glb")
            writer.save(path)
            subprocess.run(["node", ROOT / "scripts/rebake-battle.mjs", path], check=True)
            if name in ("dual_k", "rin", "yura"):
                from portrait_paint import polish
                polish(path)
            if name in ("eleanor", "suzune", "chloe", "pyro_f", "polearm_z", "mecha_s_human", "knight_x", "dual_k", "caster_a", "melody", "rin", "yura", "noel", "sylvie"):
                importlib.import_module("portrait-atelier").polish(path)
            if name == "suzune":
                subprocess.run(["node", ROOT / "scripts/bake-awakening-lod.mjs", path], check=True)
            importlib.import_module("refinish-upper-body").finish_model(path)
            final_doc, _ = glb(path)
            counts[tier] = np.array(final_doc["asset"]["extras"]["triangles"])
            path.replace(RIGS / tier / path.name)
    print(
        name,
        provenance["originalTriangles"],
        {k: v.tolist() for k, v in counts.items()},
        style,
        flush=True,
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("names", nargs="+", choices=PATTERNS)
    p.add_argument("--downloads", type=Path, default=Path.home() / "Downloads")
    p.add_argument(
        "--native",
        type=Path,
        required=True,
        help="Folder for registered FBX products from restore-chloe, restore-fbx-surface and noel-surface",
    )
    # Older batch commands supplied the Tripo reconstruction cache for the roster.
    p.add_argument("--sylvie-cache", type=Path, help=argparse.SUPPRESS)
    o = p.parse_args()
    o.native.mkdir(parents=True, exist_ok=True)
    d, b = glb(RIGS / "chloe.glb")
    a = guide(d, b, d["meshes"][0]["primitives"][0], None)
    ref = profile.Portrait(
        "chloe", a["POSITION"], a["coverage"], np.ones(len(a["coverage"]))
    )
    del a, d, b
    for name in o.names:
        build(name, o, ref)
