"""Import Sylvie's Tripo archive and render orthographic unlit UV registration views."""

import argparse
from pathlib import Path
from zipfile import ZipFile
import cv2
import numpy as np
from PIL import Image
from numba import njit


@njit(cache=True)
def render(points, depth, faces, corner_uv, size):
    zbuf = np.full((size, size), -999.0, np.float32)
    uv = np.zeros((size, size, 2), np.float32)
    for n in range(len(faces)):
        i, j, k = faces[n]
        x, y = points[i]
        dx, dy = points[j] - points[i]
        ex, ey = points[k] - points[i]
        det = dx * ey - dy * ex
        if abs(det) < 1e-10:
            continue
        for row in range(
            max(0, int(np.ceil(min(y, y + dy, y + ey)))),
            min(size, 1 + int(np.floor(max(y, y + dy, y + ey)))),
        ):
            for col in range(
                max(0, int(np.ceil(min(x, x + dx, x + ex)))),
                min(size, 1 + int(np.floor(max(x, x + dx, x + ex)))),
            ):
                a = ((col - x) * ey - (row - y) * ex) / det
                b = (dx * (row - y) - dy * (col - x)) / det
                if min(a, b, 1 - a - b) < 0:
                    continue
                z = depth[i] + a * (depth[j] - depth[i]) + b * (depth[k] - depth[i])
                if z <= zbuf[row, col]:
                    continue
                zbuf[row, col] = z
                for c in range(2):
                    u, v, w = corner_uv[n, :, c]
                    uv[row, col, c] = u + a * (v - u) + b * (w - u)
    return uv, zbuf


def panel(p, tri, uv, paint, yaw, elev, center, span, size=640):
    a, b = np.radians([yaw, elev])
    h = np.array([np.cos(a), 0, -np.sin(a)])
    d = np.array([np.sin(a), 0, np.cos(a)])
    v = np.array([0, np.cos(b), 0]) - d * np.sin(b)
    depth = d * np.cos(b) + np.array([0, np.sin(b), 0])
    basis = np.stack([h, -v, depth])
    local = (p - center) @ basis.T
    xy = local[:, :2] * (size / span) + size / 2
    idx, z = render(xy, local[:, 2], tri, uv.reshape(-1, 3, 2), size)
    pic = cv2.remap(
        paint,
        idx * np.array(paint.shape[1::-1], "f4") - 0.5,
        None,
        cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_REPLICATE,
    )
    pic[z == -999] = [35, 39, 46]
    return Image.fromarray(pic), z, basis


def source(folder):
    import bpy

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(next(folder.glob("*.fbx"))))
    mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH").data

    def stream(seq, key, dim, dtype):
        values = np.empty(len(seq) * dim, dtype)
        seq.foreach_get(key, values)
        return values.reshape(-1, dim)

    p = stream(mesh.vertices, "co", 3, "f4")
    tri = stream(mesh.loops, "vertex_index", 1, "i4").reshape(-1, 3)
    uv = stream(mesh.uv_layers.active.data, "uv", 2, "f4")
    uv[:, 1] = 1 - uv[:, 1]
    np.savez(folder / "raw.npz", p=p, tri=tri, uv=uv)


def load(folder):
    if not (folder / "raw.npz").exists():
        source(folder)
    raw = np.load(folder / "raw.npz")
    p = raw["p"][:, [0, 2, 1]].copy()
    p[:, 2] *= -1
    im = Image.open(next(folder.rglob("*basecolor.jpg"))).convert("RGB")
    return p, raw["tri"], raw["uv"], np.asarray(im)


def sheet(p, t, uv, paint, target, center, span, cache=None):
    result = Image.new("RGB", (1920, 1280))
    for i, (name, yaw, elev) in enumerate(
        [
            ("front", 0, 0),
            ("right", 90, 0),
            ("back", 180, 0),
            ("left", -90, 0),
            ("top", 0, 90),
            ("bottom", 0, -90),
        ]
    ):
        im, z, basis = panel(p, t, uv, paint, yaw, elev, center, span)
        if cache:
            np.savez(cache / (name + ".npz"), z=z, basis=basis, center=center, span=span)
        result.paste(im, (i % 3 * 640, i // 3 * 640))
    result.save(target, quality=94)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    parser.add_argument("cache", type=Path)
    args = parser.parse_args()
    args.cache.mkdir(exist_ok=True, parents=True)
    with ZipFile(args.archive) as z:
        z.extractall(args.cache)
    p, t, uv, paint = load(args.cache)
    out = Path("media/rsi-sylvie/baseline")
    out.mkdir(parents=True, exist_ok=True)
    sheet(p, t, uv, paint, out / "source-unlit.jpg", np.array([0, 0.46, 0]), 1.06, args.cache)
    # Head centre measured on the original 640 px registration plates.
    face_center = (np.array([247, -131, 308]) - [320, -598, 320]) * 1.06 / 640
    sheet(p, t, uv, paint, out / "source-face.jpg", face_center, 0.31)
