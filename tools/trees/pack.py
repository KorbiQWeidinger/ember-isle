"""Puts all trees into one GLB: a node per tree and level of detail, named tree_0 (close) to tree_2 (far away).

  python pack.py work/ out.glb name...

The pictures go in as WebP here, because the colour under their clear parts must survive: other tools throw it away.
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image

QUALITY = (74, 72, 80)
folder, out, *names = sys.argv[1:]
blob = bytearray()
g = dict(asset={"version": "2.0"}, scene=0, scenes=[{"nodes": []}], nodes=[], meshes=[], materials=[], textures=[], images=[], accessors=[], bufferViews=[],
         extensionsUsed=["EXT_texture_webp"], extensionsRequired=["EXT_texture_webp"])


def view(data):
    blob.extend(b"\0" * (-len(blob) % 4))
    g["bufferViews"].append(dict(buffer=0, byteOffset=len(blob), byteLength=len(data)))
    blob.extend(data)
    return len(g["bufferViews"]) - 1


def accessor(a, kind, component):
    g["accessors"].append(dict(bufferView=view(a.tobytes()), componentType=component, count=len(a), type=kind))
    if kind == "VEC3":
        g["accessors"][-1].update(min=a.min(0).tolist(), max=a.max(0).tolist())
    return len(g["accessors"]) - 1


for name in names:
    d = np.load(f"{folder}/{name}.npz")
    sizes = []
    for i in range(3):
        f = io.BytesIO()
        Image.fromarray(d[f"{i}_picture"]).save(f, "WEBP", quality=QUALITY[i], alpha_quality=70, method=6, exact=True)
        sizes.append(f.tell())
        g["images"].append(dict(bufferView=view(f.getvalue()), mimeType="image/webp"))
        g["textures"].append(dict(extensions=dict(EXT_texture_webp=dict(source=len(g["images"]) - 1))))
        g["materials"].append(dict(name=f"{name}_{i}", doubleSided=True, alphaMode="MASK", alphaCutoff=0.5, pbrMetallicRoughness=dict(baseColorTexture=dict(index=len(g["textures"]) - 1), metallicFactor=0, roughnessFactor=0.95)))
        attributes = dict(POSITION=accessor(d[f"{i}_p"].astype("<f4"), "VEC3", 5126), NORMAL=accessor(d[f"{i}_n"].astype("<f4"), "VEC3", 5126), TEXCOORD_0=accessor(d[f"{i}_uv"].astype("<f4"), "VEC2", 5126))
        if f"{i}_c" in d:
            attributes["COLOR_0"] = accessor(d[f"{i}_c"].astype("<f4"), "VEC3", 5126)
        g["meshes"].append(dict(name=f"{name}_{i}", primitives=[dict(attributes=attributes, indices=accessor(d[f"{i}_f"].reshape(-1, 1).astype("<u2"), "SCALAR", 5123), material=len(g["materials"]) - 1)]))
        g["scenes"][0]["nodes"].append(len(g["nodes"]))
        g["nodes"].append(dict(name=f"{name}_{i}", mesh=len(g["meshes"]) - 1))
    print(name, [len(d[f"{i}_f"]) for i in range(3)], "triangles,", [s // 1000 for s in sizes], "KB")
blob.extend(b"\0" * (-len(blob) % 4))
g["buffers"] = [dict(byteLength=len(blob))]
j = json.dumps(g).encode()
j += b" " * (-len(j) % 4)
with open(out, "wb") as f:
    f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(blob), 0x004E4942) + blob)
