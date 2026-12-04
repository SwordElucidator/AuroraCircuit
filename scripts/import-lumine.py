"""Convert the supplied The Models Resource archive, preserving its mesh, UVs and skin."""
import argparse
import base64
import importlib
from io import BytesIO
import json
import subprocess
import tempfile
import xml.etree.ElementTree as ET
import zlib
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from PIL import Image

Writer = importlib.import_module("remodel-originals").Writer
ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "assets/packages/arknights/fighters/gi_lumine/models/lumine.glb"
ALIASES = {"Bip001_Pelvis": "Hips", "Bip001_Spine": "Spine02", "Bip001_Spine1": "Spine",
           "Bip001_Spine2": "Spine01", "Bip001_Neck": "neck", "Bip001_Head": "Head"}
for side, prefix in [("L", "Left"), ("R", "Right")]:
    for old, new in zip(["Clavicle", "UpperArm", "Forearm", "Hand", "Thigh", "Calf", "Foot", "Toe0"],
                        ["Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase"]):
        ALIASES[f"Bip001_{side}_{old}"] = prefix + new


def y_up(points):
    return points[..., [0, 2, 1]] * [1, 1, -1]


def parse(archive, path):
    root = ET.fromstring(archive.read(path))
    for el in root.iter():
        el.tag = el.tag.split("}")[-1]
    return root


def numbers(node, key, dtype=float):
    return np.fromstring(node.findtext(key), sep=" ", dtype=dtype)


def skeleton(doc, root, writer):
    nodes, positions, joints = doc["nodes"], [], {}

    def visit(el, parent, matrix):
        world = matrix @ numbers(el, "matrix").reshape(4, 4)
        index = len(nodes)
        position = y_up(world[:3, 3])
        sid = el.attrib["sid"]
        joints[sid] = index
        nodes.append({"name": ALIASES.get(sid, sid),
                      "translation": (position if parent is None else position - positions[parent]).tolist()})
        positions.append(position)
        if parent is not None:
            nodes[parent].setdefault("children", []).append(index)
        for child in el.findall("node[@type='JOINT']"):
            visit(child, index, world)

    armature = root.find(".//visual_scene/node")
    visit(armature.find("node[@type='JOINT']"), None, numbers(armature, "matrix").reshape(4, 4))
    inverse = np.tile(np.eye(4), (len(nodes), 1, 1))
    inverse[:, 3, :3] = -np.array(positions)
    doc["skins"] = [{"joints": list(range(len(nodes))), "skeleton": 0,
                     "inverseBindMatrices": writer.accessor(inverse.reshape(-1, 16), 5126, "MAT4")}]
    return joints


def weights(skin, joints):
    ids = [joints[name] for name in skin.findtext("source/Name_array").split()]
    vw = skin.find("vertex_weights")
    weight_source = vw.find("input[@semantic='WEIGHT']").get("source")[1:]
    values = numbers(skin.find(f"source[@id='{weight_source}']"), "float_array")
    pairs = numbers(vw, "v", int).reshape(-1, 2)
    counts = numbers(vw, "vcount", int)
    bones, blend = np.zeros((len(counts), 4), "u1"), np.zeros((len(counts), 4), "f4")
    start = 0
    for i, count in enumerate(counts):
        joint, weight = pairs[start:start + count].T
        start += count
        keep = np.argsort(-values[weight])[:4]
        bones[i, :len(keep)] = np.asarray(ids)[joint[keep]]
        blend[i, :len(keep)] = values[weight[keep]] / values[weight[keep]].sum()
    return bones, blend


def primitive(writer, mesh, tri, mat, binding, work, surface, outfit_masks):
    inputs = {x.get("semantic"): x for x in tri.findall("input")}
    stride = 1 + max(int(x.get("offset")) for x in inputs.values())
    corners = numbers(tri, "p", int).reshape(-1, stride)
    semantics = ["VERTEX", "NORMAL", "TEXCOORD"]
    keys, indices = np.unique(corners[:, [int(inputs[k].get("offset")) for k in semantics]],
                              axis=0, return_inverse=True)
    indices = indices.ravel().astype("<u4")
    attrs = {}
    streams = []
    for i, (key, name, size) in enumerate(zip(semantics, ["POSITION", "NORMAL", "TEXCOORD_0"], [3, 3, 2])):
        source = inputs[key].get("source")[1:]
        if i == 0:
            source = mesh.find(f"vertices[@id='{source}']/input[@semantic='POSITION']").get("source")[1:]
        data = numbers(mesh.find(f"source[@id='{source}']"), "float_array").reshape(-1, size)[keys[:, i]]
        if size == 3:
            data = y_up(data)
        else:
            data[:, 1] = 1 - data[:, 1]
        streams.append(data)
        attrs[name] = writer.accessor(data, 5126, "VEC" + str(size), bounds=i == 0)
    if binding:
        for name, stream, ct in zip(["JOINTS_0", "WEIGHTS_0"], binding, [5121, 5126]):
            attrs[name] = writer.accessor(stream[keys[:, 0]], ct, "VEC4")
    coverage = bytes(len(keys))
    if surface == "outfit":
        uv = streams[2] % 1
        height, width = outfit_masks.shape[:2]
        labels = outfit_masks[(uv[:, 1] * height).astype(int), (uv[:, 0] * width).astype(int)]
        attrs["_WEAVE"] = writer.accessor(labels[:, :4].copy(), 5121, "VEC4", normalized=True)
        coverage = labels[:, 4].tobytes()
    ix = writer.accessor(indices, 5123, "SCALAR")
    count = len(indices) // 3
    targets = [max(1, round(count * k)) for k in (.9, .75, .57)] if count > 600 else [count] * 3
    indices.tofile(work / "indices.bin")
    streams[0].astype("<f4").tofile(work / "pos.bin")
    np.column_stack([streams[1], streams[2], np.zeros((len(keys), 5))]).astype("<f4").tofile(work / "features.bin")
    np.zeros(len(keys), "u1").tofile(work / "anchors.bin")
    subprocess.run(["node", ROOT / "scripts/remodel-indices.mjs", work, json.dumps(targets)], check=True)
    levels = []
    for i in range(3):
        data = np.fromfile(work / f"level-{i}.bin", "<u4").astype("<u2")
        levels.append({"bufferView": writer.view(data.tobytes()), "componentType": 5123, "count": len(data)})
    extras = {"battleLodsV1": levels, "complexionV1": base64.b64encode(zlib.compress(coverage)).decode()}
    if surface:
        extras["illustrationRegion"] = surface
    return {"material": mat, "indices": ix, "attributes": attrs, "extras": extras}


def costume_masks(archive):
    prefix = "Lumine/Avatar_Girl_Sword_PlayerGirl_Tex_Body_"
    def pixels(name, mode):
        with Image.open(BytesIO(archive.read(prefix + name + ".png"))) as image:
            return np.asarray(image.convert(mode), dtype=np.float32) / 255
    # The brightest red-mask islands are the metal findings. The blue ribbons
    # and pale fabric share a diffuse atlas with exposed skin.
    metal = np.clip((pixels("Lightmap_R", "L") - .7) / .3, 0, 1)
    r, g, b = pixels("Diffuse", "RGB").transpose(2, 0, 1)
    ribbon = np.clip((b - r) * 4, 0, 1) * (1 - metal)
    pale = np.clip(1 - (np.maximum.reduce([r, g, b]) - np.minimum.reduce([r, g, b])) * 9, 0, 1)
    cloth = .25 * pale * np.clip((r - .45) * 3, 0, 1) * (1 - metal)
    skin = np.clip((pixels("Lightmap_A", "L") - .90) * 10, 0, 1)
    return np.rint(255 * np.stack([metal, cloth, .72 * ribbon, np.zeros_like(metal), skin], axis=-1)).astype("u1")


def build(archive, work):
    writer = Writer({"asset": {"version": "2.0"}, "nodes": [], "meshes": [], "images": [],
                     "textures": [], "materials": [], "scenes": [{"nodes": [0]}], "scene": 0}, b"")
    doc = writer.doc
    root = parse(archive, "Lumine/Lumine.dae")
    joints = skeleton(doc, root, writer)
    materials = {}
    for name, path in [(s, f"Lumine/Avatar_Girl_Sword_PlayerGirl_Tex_{s}_Diffuse.png")
                       for s in ("Body", "Hair", "Face")] + [("StarSword", "Lumine/Objects/StarSword/CS_Item_StarSword_01_Diffuse.png")]:
        i = len(materials)
        materials[name] = i
        doc["images"].append({"bufferView": writer.view(archive.read(path)), "mimeType": "image/png"})
        doc["textures"].append({"source": i})
        doc["materials"].append({"name": name, "pbrMetallicRoughness": {"baseColorTexture": {"index": i},
                                "metallicFactor": 0, "roughnessFactor": .91}, "doubleSided": True})
    sword = parse(archive, "Lumine/Objects/StarSword/StarSword.dae")
    outfit_masks = costume_masks(archive)
    for name in ["Body", "Face", "Face_Eye", "Brow", "StarSword"]:
        is_sword = name == "StarSword"
        geometry = sword.find(".//geometry/mesh") if is_sword else root.find(f".//geometry[@id='{name}-mesh']/mesh")
        skin = None if is_sword else root.find(f".//skin[@source='#{name}-mesh']")
        binding = None if is_sword else weights(skin, joints)
        parts = []
        for tri in geometry.findall("triangles"):
            label = tri.get("material")
            material = next((i for k, i in materials.items() if k in label), materials["Body"])
            surface = None if is_sword else {materials["Hair"]: "hair", materials["Face"]: "face"}.get(material, "outfit")
            parts.append(primitive(writer, geometry, tri, material, binding, work, surface, outfit_masks))
        doc["scenes"][0]["nodes"].append(len(doc["nodes"]))
        doc["nodes"].append({"name": name, "mesh": len(doc["meshes"]), **({"translation": [0, .32, 0]} if is_sword else {"skin": 0})})
        doc["meshes"].append({"name": name, "primitives": parts})
    writer.save(DEST)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("archive", type=Path)
    with ZipFile(cli.parse_args().archive) as archive, tempfile.TemporaryDirectory() as work:
        build(archive, Path(work))
