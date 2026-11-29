"""Reconstruct the inside of both gripping gloves using solid surface intersections."""

import manifold3d as solid
import numpy as np
from scipy.spatial import cKDTree


def manifold(points, faces, ids):
    mesh = solid.Mesh64(
        np.ascontiguousarray(points, dtype="f8"),
        np.ascontiguousarray(faces, dtype="u8"),
        face_id=np.asarray(ids, dtype="u8"),
    )
    part = solid.Manifold(mesh)
    if part.status() != solid.Error.NoError or part.is_empty():
        raise ValueError(f"Invalid local grip solid: {part.status()}")
    return part


def cut_glove(p, t, tex, paint, rims, boundary):
    # Work locally so even coplanar triangles outside the glove retain their
    # authored UVs and vertex positions. Temporary wrist/end caps are discarded.
    start, end = [p[r].mean(0) for r in rims]
    axis = end - start
    length = np.linalg.norm(axis)
    axis /= length
    across = np.cross(axis, [0.0, 1.0, 0.0])
    across /= np.linalg.norm(across)
    up = np.cross(axis, across)
    center = (start + end) / 2
    nearby = (np.linalg.norm(p - center, axis=1) < 43)[t].all(1)
    ids, inverse = np.unique(t[nearby], return_inverse=True)
    tri = inverse.reshape(-1, 3)
    local = p[ids]
    uvs = tex[nearby]
    rings = boundary(tri)
    temporary = []
    for i, r in enumerate(rings):
        temporary.append(np.c_[np.roll(r, -1), r, np.full(len(r), len(ids) + i)])
    verts = np.r_[local, [local[r].mean(0) for r in rings]]
    faces = np.concatenate([tri, *temporary])
    flip = (
        np.einsum(
            "ij,ij->i",
            verts[faces[:, 0]] - center,
            np.cross(verts[faces[:, 1]] - center, verts[faces[:, 2]] - center),
        ).sum()
        < 0
    )
    glove = manifold(verts, faces[:, ::-1] if flip else faces, np.arange(len(faces)))

    # A shallow modulation follows the grip's finger pads. The cutter extends
    # beyond both ends of the fossilized shaft but stops short of each sleeve.
    radius = 6.55
    bands = 14
    azimuths = 60
    theta = np.arange(azimuths) * 2 * np.pi / azimuths
    samples = np.linspace(-5, length + 5, bands)
    skin = []
    for axial in samples:
        r = radius + 0.18 * np.sin(axial * 0.59 + theta) + 0.12 * np.cos(2 * theta)
        skin.append(
            start
            + axial * axis
            + (r * np.cos(theta))[:, None] * across
            + (r * np.sin(theta))[:, None] * up
        )
    wall = []
    ring = np.arange(azimuths)
    for i in range(bands - 1):
        a = ring + i * azimuths
        b = np.roll(a, -1)
        wall.extend([np.c_[a, b, b + azimuths], np.c_[a, b + azimuths, a + azimuths]])
    ends = [start + samples[0] * axis, start + samples[-1] * axis]
    wall.extend(
        [
            np.c_[np.roll(ring, -1), ring, np.full(azimuths, bands * azimuths)],
            np.c_[
                ring + (bands - 1) * azimuths,
                np.roll(ring, -1) + (bands - 1) * azimuths,
                np.full(azimuths, bands * azimuths + 1),
            ],
        ]
    )
    wall = np.concatenate(wall)
    cutter = manifold(np.concatenate([*skin, ends]), wall, len(faces) + np.arange(len(wall)))
    result = (glove - cutter).to_mesh64()
    xyz = np.array(result.vert_properties[:, :3])
    labels = np.array(result.face_id, dtype="i8")
    keep = (labels < len(tri)) | (labels >= len(faces))
    out = np.array(result.tri_verts, dtype="i8")[keep]
    labels = labels[keep]
    if flip:
        out = out[:, ::-1]
    dist, nearest = cKDTree(local).query(xyz)
    new = dist > 1e-8
    remap = ids[nearest].copy()
    remap[new] = np.arange(new.sum()) + len(p)
    output_uv = np.empty((*out.shape, 2), dtype="f4")
    orig = labels < len(tri)
    f = tri[labels[orig]]
    corners = local[f]
    side1 = corners[:, 1] - corners[:, 0]
    side2 = corners[:, 2] - corners[:, 0]
    n = np.cross(side1, side2)
    n /= np.maximum(1e-16, (n * n).sum(1))[:, None]
    delta = xyz[out[orig]] - corners[:, None, 0]
    s = (np.cross(delta, side2[:, None]) * n[:, None]).sum(2)
    v = (np.cross(side1[:, None], delta) * n[:, None]).sum(2)
    weights = np.stack([1 - s - v, s, v], axis=2)
    output_uv[orig] = np.einsum("ijk,ikl->ijl", weights, uvs[labels[orig]])

    # Choose a continuous piece of dark glove leather from the original UV
    # chart. Check a neighbourhood to exclude metal, exterior and UV gutters.
    candidates = uvs[np.linalg.norm(local[tri].mean(1) - center, axis=1) < 24]
    pixels = np.unique(np.rint(candidates.reshape(-1, 2) * 4095).astype(int), axis=0)
    pixels = pixels[((pixels >= 12) & (pixels < 4084)).all(1)]
    target = np.array([72.0, 52.0, 44.0])
    err = np.zeros(len(pixels))
    for dx in [-8, -4, 0, 4, 8]:
        for dy in [-8, -4, 0, 4, 8]:
            rgb = paint[pixels[:, 1] + dy, pixels[:, 0] + dx]
            err += ((rgb - target) ** 2).sum(1)
    swatch = pixels[np.argmin(err)]
    inner = xyz[out[~orig]] - start
    depth = (inner @ axis) / length
    circum = np.arctan2(inner @ up, inner @ across) / np.pi
    wrap = np.ptp(circum, axis=1) > 1
    circum[wrap] = np.where(circum[wrap] < 0, circum[wrap] + 2, circum[wrap])
    output_uv[~orig] = (swatch + np.stack([8 * circum, 14 * (depth - 0.5)], axis=2)) / 4095
    return np.r_[p, xyz[new]], np.r_[t[~nearby], remap[out]], np.r_[tex[~nearby], output_uv]


def palms(p, t, tex, paint, boundary):
    rings = sorted(boundary(t), key=lambda r: p[r, 0].mean())
    for pair in (rings[:2], rings[2:]):
        p, t, tex = cut_glove(p, t, tex, paint, pair, boundary)
    # The cutter can isolate a micron-sized flake where its side touches a
    # temporary end cap. Drop only disconnected fragments at the four cuts.
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    edge = t[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    graph = coo_matrix((np.ones(len(edge), dtype="u1"), edge.T), shape=(len(p),) * 2)
    _, labels = connected_components(graph, directed=False)
    sizes = np.bincount(labels)
    tiny = sizes[labels[t[:, 0]]] < 12
    if np.any(tiny):
        centers = np.stack([p[r].mean(0) for r in rings])
        distance = cKDTree(centers).query(p[np.unique(t[tiny])])[0]
        assert distance.max() < 10
        t, tex = t[~tiny], tex[~tiny]
    assert not boundary(t)
    used, ids = np.unique(t, return_inverse=True)
    return p[used], ids.reshape(-1, 3), tex


def render_comparison(source, original, repaired, paint, destination):
    from PIL import Image, ImageDraw

    size = 420
    proof = Image.new("RGB", (size * 4, (size + 28) * 2), "#23272e")
    draw = ImageDraw.Draw(proof)
    for row, center in enumerate(([148, 228, 350], [245, 195, 430])):
        for col, (p, t, uv) in enumerate([original, repaired]):
            local = np.linalg.norm(p - center, axis=1) < 62
            faces = local[t].all(1)
            for view, (yaw, height) in enumerate([(38, 18), (-76, -5)]):
                shot, _, _ = source.panel(
                    p * [1, -1, 1],
                    t[faces],
                    uv[faces],
                    paint,
                    yaw,
                    height,
                    np.array(center) * [1, -1, 1],
                    54,
                    size,
                )
                x = (2 * col + view) * size
                y = row * (size + 28)
                proof.paste(shot, (x, y))
                label = (
                    ("Right" if row == 0 else "Left")
                    + " glove / "
                    + ("source" if col == 0 else "reconstructed")
                    + " / "
                    + str(yaw)
                    + " deg"
                )
                draw.text((x + 10, y + size + 6), label, fill="#eae8d9")
    proof.save(destination, quality=96)
