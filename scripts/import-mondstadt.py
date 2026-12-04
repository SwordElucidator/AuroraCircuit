"""Build the lakeside landmark from HoYoMap's single highest-detail Mondstadt city HLOD."""
import argparse
import importlib
import math
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image

Writer = importlib.import_module("remodel-originals").Writer
DEST = Path(__file__).resolve().parents[1] / "assets/packages/arknights/stages/gi_mondstadt/city.glb"


def convert(obj, atlas, ground, ground_atlas):
    streams = {"v": [], "vt": [], "vn": []}
    corners = []
    for line in obj.read_text().splitlines():
        fields = line.split()
        if not fields:
            continue
        kind, values = fields[0], fields[1:]
        if kind in streams:
            streams[kind].append([float(v) for v in values])
        elif kind == "f":
            if len(values) != 3:
                raise ValueError("Expected triangulated HLOD")
            corners.extend([int(v) - 1 for v in triple.split("/")] for triple in values)

    keys, indices = np.unique(corners, axis=0, return_inverse=True)
    positions = np.asarray(streams["v"])[keys[:, 0]]
    uvs = np.asarray(streams["vt"])[keys[:, 1]]
    normals = np.asarray(streams["vn"])[keys[:, 2]]
    uvs[:, 1] = 1 - uvs[:, 1]
    texture = BytesIO()
    with Image.open(atlas) as im:
        im.convert("RGB").save(texture, format="JPEG", quality=95, subsampling=0)
    writer = Writer({"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}],
                     "nodes": [{"name": "Mondstadt", "mesh": 0, "translation": [134, 17.55, -1],
                                "scale": [.33, .33, .33], "rotation": [0, math.sin(math.radians(54)), 0, math.cos(math.radians(54))]}],
                     "textures": [{"source": 0}], "materials": [{"name": "City",
                        "pbrMetallicRoughness": {"metallicFactor": 0, "roughnessFactor": 1,
                                                 "baseColorTexture": {"index": 0}}, "doubleSided": True}]}, b"")
    doc = writer.doc
    doc["images"] = [{"mimeType": "image/jpeg", "bufferView": writer.view(texture.getvalue())}]
    attrs = {name: writer.accessor(data, 5126, kind, bounds=name == "POSITION")
             for name, data, kind in [("POSITION", positions, "VEC3"), ("TEXCOORD_0", uvs, "VEC2"), ("NORMAL", normals, "VEC3")]}
    doc["meshes"] = [{"primitives": [{"attributes": attrs, "material": 0,
                         "indices": writer.accessor(indices.ravel(), 5123 if len(keys) < 65536 else 5125, "SCALAR")}]}]
    # The city HLOD contains architecture. The matching world block supplies
    # the stepped island, cathedral foundations and the shoreline below it.
    terrain_vertices, faces = [], []
    for line in ground.read_text().splitlines():
        fields = line.split()
        if fields[:1] == ["v"]:
            terrain_vertices.append([float(v) for v in fields[1:4]])
        elif fields[:1] == ["f"]:
            faces.append([int(v.split("/")[0]) - 1 for v in fields[1:]])
    vertices = np.array(terrain_vertices)
    low, high = vertices.min(0), vertices.max(0)
    # Upstream positions the 1024 m block at its bounding-box centre.
    vertices = vertices - [(high[0]+low[0])/2+285, 263, (high[2]+low[2])/2-271]
    # Resample the surrounding world block inside the town footprint. Its
    # original very long triangles also connect to the opposite mainland.
    xs, zs = np.arange(-165, 169, 4.), np.arange(-215, 220, 4.)
    gx, gz = np.meshgrid(xs, zs)
    heights = np.full_like(gx, -66.)
    for va, vb, vc in vertices[np.asarray(faces)]:
        xmin, xmax = sorted(np.searchsorted(xs, [min(va[0],vb[0],vc[0]), max(va[0],vb[0],vc[0])]))
        zmin, zmax = sorted(np.searchsorted(zs, [min(va[2],vb[2],vc[2]), max(va[2],vb[2],vc[2])]))
        if xmin == xmax or zmin == zmax:
            continue
        section = np.s_[zmin:zmax, xmin:xmax]
        x, z = gx[section]-va[0], gz[section]-va[2]
        ab, ac = vb-va, vc-va
        determinant = ab[0]*ac[2]-ac[0]*ab[2]
        if abs(determinant)<1e-5:
            continue
        u, v = (x*ac[2]-ac[0]*z)/determinant, (ab[0]*z-x*ab[2])/determinant
        inside = (u>=0) & (v>=0) & (u+v<=1)
        heights[section] = np.where(inside, np.maximum(heights[section], va[1]+u*ab[1]+v*ac[1]), heights[section])
    # Sampled architecture vertices define the coastline; leave a narrow beach
    # around buildings before blending the island into the underwater lakebed.
    shore_distance = np.full_like(gx, 1e6)
    for px, pz in np.unique(np.round(positions[:, [0, 2]]/6)*6, axis=0):
        shore_distance = np.minimum(shore_distance,(gx-px)**2+(gz-pz)**2)
    shore = np.clip((np.sqrt(shore_distance)-9)/16, 0, 1)
    heights = heights*(1-shore)+(-65)*shore
    vertices = np.stack([gx, heights, gz], axis=-1).reshape(-1,3)
    ground_uv = 1 - ((vertices[:, [0,2]] + [(high[0]+low[0])/2+285, (high[2]+low[2])/2-271])
                  - low[[0,2]]) / (high-low)[[0,2]]
    ii=np.arange(gx.size).reshape(gx.shape)[:-1,:-1].ravel()
    n=len(xs)
    faces=np.concatenate([np.stack([ii,ii+n,ii+1],axis=1),np.stack([ii+1,ii+n,ii+n+1],axis=1)])
    faces=faces[heights.ravel()[faces].max(1)>-60]
    land_image = BytesIO()
    with Image.open(ground_atlas) as im:
        im.convert("RGB").save(land_image, format="JPEG", quality=93, subsampling=0)
    doc["images"].append({"mimeType": "image/jpeg", "bufferView": writer.view(land_image.getvalue())})
    doc["textures"].append({"source": 1})
    doc["materials"].append({"name": "Cider Lake Island", "pbrMetallicRoughness": {
        "baseColorTexture": {"index": 1}, "metallicFactor": 0, "roughnessFactor": 1}, "doubleSided": True})
    doc["extensionsUsed"] = ["KHR_materials_unlit"]
    for material in doc["materials"]:
        material["extensions"] = {"KHR_materials_unlit": {}}
    # Planar terrain UVs stretch the shoreline into vertical bands on the cut
    # rock faces. Map those steep triangles in metres along the face instead.
    normal = np.cross(vertices[faces[:, 1]]-vertices[faces[:, 0]], vertices[faces[:, 2]]-vertices[faces[:, 0]])
    steep = abs(normal[:, 1]) < .62 * np.linalg.norm(normal, axis=1)
    grid_y, grid_x = np.mgrid[0:256, 0:256] * (2 * np.pi / 256)
    phase = 7*grid_y + .63*np.sin(grid_x+grid_y) + .27*np.cos(3*grid_x-grid_y)
    seam = np.maximum(0, np.cos(phase)) ** 17
    grain = np.sin(11*grid_x+5*grid_y) * np.cos(9*grid_y-7*grid_x)
    rock = np.array([155, 156, 142]) + (11*np.sin(phase)-18*seam+4*grain)[:, :, None]
    rock_image = BytesIO()
    Image.fromarray(np.uint8(rock)).save(rock_image, format="JPEG", quality=91)
    doc["images"].append({"mimeType": "image/jpeg", "bufferView": writer.view(rock_image.getvalue())})
    doc["textures"].append({"source": 2})
    doc["materials"].append({**doc["materials"][1], "name": "Weathered shore",
                             "pbrMetallicRoughness": {"baseColorTexture": {"index": 2}, "metallicFactor": 0}})
    for selected, mat, axis in [(~steep, 1, 0), (steep & (abs(normal[:,0])>=abs(normal[:,2])), 2, 2),
                                (steep & (abs(normal[:,0])<abs(normal[:,2])), 2, 0)]:
        if not selected.any():
            continue
        used, remap = np.unique(faces[selected], return_inverse=True)
        uv = ground_uv[used] if mat == 1 else vertices[used][:, [axis, 1]] / [24, -29]
        doc["meshes"][0]["primitives"].append({"attributes": {
            "POSITION": writer.accessor(vertices[used], 5126, "VEC3", bounds=True),
            "TEXCOORD_0": writer.accessor(uv, 5126, "VEC2")},
            "material": mat, "indices": writer.accessor(remap.ravel(), 5123, "SCALAR")})
    writer.save(DEST)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("obj", type=Path)
    cli.add_argument("atlas", type=Path)
    cli.add_argument("ground", type=Path)
    cli.add_argument("ground_atlas", type=Path)
    args = cli.parse_args()
    convert(args.obj, args.atlas, args.ground, args.ground_atlas)
