"""Shipping portrait paint and skin coverage (numpy, Pillow, OpenCV, numba, jpeglib).
Rin and Yura keep their original DCT blocks outside the brush footprints. Volta
only changes the vertex coverage. Both tiers use the same bind-space brush chart.
"""

import argparse
import base64
import importlib
import io
import tempfile
import zlib
from pathlib import Path

import cv2
import jpeglib
import numpy as np
from PIL import Image, JpegImagePlugin

surface = importlib.import_module("refine-portrait-atlas")


def brush(shape, points, feather):
    mask = np.zeros(shape, np.uint8)
    cv2.fillPoly(mask, [np.array(points, np.int32)], 255, lineType=cv2.LINE_AA)
    return cv2.GaussianBlur(mask.astype(np.float32) / 255, (0, 0), feather)


def rin_paint(image):
    shape = image.shape[:2]
    original = image.astype(np.float32)
    # Loose grey diagonal in the opening between the bang and right eyebrow.
    patch = brush(shape, [(452, 301), (459, 300), (492, 324), (491, 334), (480, 334), (454, 313)], 0.7)
    ink = ((patch > 0.22) & (image[:, :, 0] < 213)).astype(np.uint8)
    ink = cv2.dilate(ink, np.ones((3, 3), np.uint8))
    fixed = cv2.inpaint(image, ink, 6, cv2.INPAINT_TELEA).astype(np.float32)
    # Turn each reflection with the direction of its lock. Both taper before the lash.
    hair = np.clip((179 - original[:, :, 0]) / 32, 0, 1)
    left = brush(
        shape, [(300, 92), (283, 136), (277, 184), (281, 229), (295, 264), (286, 217), (287, 171), (296, 128)], 3
    )
    right = brush(
        shape, [(392, 68), (419, 99), (442, 145), (470, 188), (511, 226), (480, 205), (449, 170), (424, 128)], 3
    )
    fixed += (hair * (left + right))[:, :, None] * [16, 10, 12]
    for lid in [
        [(152, 358), (174, 352), (195, 351), (234, 354), (267, 363), (241, 358), (194, 355), (170, 357)],
        [(473, 377), (497, 364), (535, 353), (571, 350), (603, 354), (574, 354), (535, 357), (506, 365)],
    ]:
        width = brush(shape, lid, 0.85) * np.clip((200 - original[:, :, 0]) / 120, 0, 1)
        fixed += (np.array([38, 25, 43]) - fixed) * width[:, :, None] * 0.47
    return np.uint8(np.clip(fixed, 0, 255))


def yura_paint(image):
    shape = image.shape[:2]
    rgb = image.astype(np.float32)
    corrected = rgb.copy()
    light_cloth = np.clip((rgb.min(2) - 122) / 75, 0, 1)
    dark_ribbon = np.clip((108 - rgb.max(2)) / 69, 0, 1)
    fold = [(263, 168), (273, 195), (286, 227), (305, 253), (306, 266), (295, 254), (281, 226), (268, 196)]
    silk = [(373, 241), (354, 246), (331, 254), (317, 266), (316, 271), (321, 264), (340, 254), (361, 248)]
    tail = [(373, 259), (369, 282), (358, 330), (354, 347), (355, 329), (362, 289)]
    for side in (1, -1):

        def reflect(stroke):
            return [(384 + side * (x - 384), y) for x, y in stroke]

        shadow = brush(shape, reflect(fold), 2.7) * light_cloth
        ribbon = (brush(shape, reflect(silk), 0.9) + brush(shape, reflect(tail), 1.2)) * dark_ribbon
        corrected -= shadow[:, :, None] * [30, 34, 18]
        corrected += ribbon[:, :, None] * [25, 19, 34]
    # One dark facet and a smaller reflected face inside the heart silhouette.
    purple = np.clip((rgb[:, :, 2] - rgb[:, :, 1] - 12) / 36, 0, 1)
    shade = brush(shape, [(383, 173), (395, 168), (394, 176), (384, 185)], 0.8) * purple
    shine = brush(shape, [(373, 169), (377, 166), (382, 169), (379, 172)], 0.75) * purple
    corrected -= shade[:, :, None] * [42, 39, 17]
    corrected += shine[:, :, None] * [34, 38, 24]
    return np.uint8(np.clip(corrected, 0, 255))


def touched_jpeg(encoded, original, painted, jpeg):
    with tempfile.TemporaryDirectory() as folder:
        src, edit, out = [Path(folder) / name for name in ("src.jpg", "edit.jpg", "out.jpg")]
        src.write_bytes(encoded)
        Image.fromarray(painted).save(edit, qtables=jpeg.quantization, subsampling=JpegImagePlugin.get_sampling(jpeg))
        base, revision = jpeglib.read_dct(str(src)), jpeglib.read_dct(str(edit))
        touched = np.any(original != painted, axis=2)
        for dest, source in zip((base.Y, base.Cb, base.Cr), (revision.Y, revision.Cb, revision.Cr)):
            rows, cols = dest.shape[:2]
            # The authoring atlases are power-of-two, MCU-aligned images.
            active = touched.reshape(rows, touched.shape[0] // rows, cols, touched.shape[1] // cols).any(axis=(1, 3))
            dest[active] = source[active]
        base.write_dct(str(out))
        return out.read_bytes()


def vertex_pigment(xy, uv, shape, atlas):
    x, y = np.rint(xy).astype(int).T
    u, v = np.rint(uv).astype(int).T
    rgb = atlas[v.clip(0, atlas.shape[0] - 1), u.clip(0, atlas.shape[1] - 1)].astype(np.float32)
    return x.clip(0, shape[1] - 1), y.clip(0, shape[0] - 1), rgb


def volta_forehead(doc, parts, depth, atlas):
    # Frontal islands of exposed skin between the two-colour fringe and brow.
    # Sample the vertex's own UV so a lock overlapping this chart stays hair.
    shape = depth.shape
    outer = brush(shape, [(408, 214), (591, 214), (650, 249), (651, 324), (561, 347), (459, 363), (417, 338)], 2.0)
    outer += brush(shape, [(158, 289), (222, 231), (286, 232), (300, 336), (266, 352), (162, 347)], 2.0)
    primitives = [p for m in doc["meshes"] for p in m["primitives"]]
    coverage = []
    for prim, (_, xy, z, uv) in zip(primitives, parts, strict=True):
        old = np.frombuffer(zlib.decompress(base64.b64decode(prim["extras"]["complexionV1"])), np.uint8)
        x, y, rgb = vertex_pigment(xy, uv, shape, atlas)
        peach = np.clip((rgb[:, 0] - rgb[:, 2] - 10) / 21, 0, 1) * np.clip((rgb[:, 0] - 181) / 39, 0, 1)
        visible = np.clip((0.17 - np.abs(z - depth[y, x])) / 0.11, 0, 1)
        painted = np.rint(255 * outer[y, x] * peach * visible).clip(0, 255).astype(np.uint8)
        coverage.append(np.maximum(old, painted))
    return coverage


def yura_trim(doc, binary, parts, depth, atlas):
    """Assign the existing metal and satin lobes to the brooch and bow."""
    binary = bytearray(binary)
    shape = depth.shape
    heart = brush(
        shape, [(371, 166), (377, 161), (384, 164), (391, 161), (398, 166), (399, 173), (384, 188), (369, 174)], 1.0
    )
    bow = brush(
        shape,
        [
            (375, 232),
            (396, 232),
            (465, 258),
            (466, 286),
            (450, 301),
            (424, 291),
            (435, 357),
            (404, 360),
            (384, 265),
            (365, 360),
            (340, 357),
            (354, 291),
            (322, 303),
            (301, 286),
            (301, 261),
        ],
        1.0,
    )
    primitives = [p for m in doc["meshes"] for p in m["primitives"]]
    for prim, (_, xy, z, uv) in zip(primitives, parts, strict=True):
        weave = surface.attribute(doc, binary, prim["attributes"]["_WEAVE"])
        x, y, rgb = vertex_pigment(xy, uv, shape, atlas)
        front = np.clip((0.14 - np.abs(depth[y, x] - z)) / 0.09, 0, 1)
        gem = heart[y, x] * front * np.clip((rgb[:, 2] - rgb[:, 1] - 13) / 42, 0, 1)
        silk = bow[y, x] * front * np.clip((85 - rgb.max(1)) / 65, 0, 1)
        weave[:, 0] = np.maximum(weave[:, 0], np.rint(178 * gem))
        weave[:, 2] = np.maximum(weave[:, 2], np.rint(134 * silk))
    return bytes(binary)


def polish(path):
    path = path.resolve()
    name = path.stem
    if name not in ("dual_k", "rin", "yura"):
        raise ValueError(f"No painted study for {name}")
    doc, binary = surface.read_model(path)
    extras = doc["asset"].setdefault("extras", {})
    painted = extras.get("portraitPaintV1")
    if painted and (name != "yura" or extras.get("portraitBroochV1")):
        return
    desc = doc["bufferViews"][doc["images"][0]["bufferView"]]
    start = desc.get("byteOffset", 0)
    encoded = binary[start : start + desc["byteLength"]]
    jpeg = Image.open(io.BytesIO(encoded))
    original = np.array(jpeg.convert("RGB"))
    size = np.array(jpeg.size)
    depth, coord, parts = surface.chart(doc, binary, name, size, coat=name == "yura")
    if name == "dual_k":
        coverage = volta_forehead(doc, parts, depth, original)
    else:
        coverage = []
        if not painted:
            encoded = paint_jpeg(doc, binary, name, depth, coord, parts, original, size, encoded, jpeg)
        if name == "yura":
            binary = yura_trim(doc, binary, parts, depth, original)
            extras["portraitBroochV1"] = True
    extras["portraitPaintV1"] = True
    result = surface.replace_image(doc, binary, desc, encoded, coverage, None)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as staged:
        staged.write(result)
    target = Path(staged.name)
    target.chmod(path.stat().st_mode & 0o777)
    target.replace(path)


def paint_jpeg(doc, binary, name, depth, coord, parts, original, size, encoded, jpeg):
    image = surface.sample(original, coord)
    painted = rin_paint(image) if name == "rin" else yura_paint(image)
    atlas = original.copy()
    occupied = np.zeros(original.shape[:2], np.uint8)
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            tri = surface.attribute(doc, binary, prim["indices"]).reshape(-1, 3)
            uv = surface.attribute(doc, binary, prim["attributes"]["TEXCOORD_0"]) * size - 0.5
            surface.mark_uv(tri, uv, occupied)
    priority = np.full(occupied.shape, 4, np.float32)
    replace = np.zeros(depth.shape, np.uint8)
    for tri, xy, z, uv in parts:
        surface.transfer(tri, xy, z, uv, depth, painted, image, atlas, priority, occupied, original, replace)
    if not np.any(atlas != original):
        raise ValueError(f"Empty paint transfer for {name}")
    return touched_jpeg(encoded, original, atlas, jpeg)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("models", nargs="+", type=Path)
    for model in parser.parse_args().models:
        polish(model)
        print(model, flush=True)
