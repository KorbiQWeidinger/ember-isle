"""Puts all reduced pieces into one GLB: one node per level of detail, named piece_0 (close) and piece_1 (far)."""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image

folder, out, *names = sys.argv[1:]
blob = bytearray()
g = dict(asset={"version": "2.0"}, scene=0, scenes=[{"nodes": []}], nodes=[], meshes=[], materials=[], textures=[], images=[], accessors=[], bufferViews=[], buffers=[])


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


def texture(img):
    f = io.BytesIO()
    Image.fromarray(img).save(f, "PNG", compress_level=1)
    g["images"].append(dict(bufferView=view(f.getvalue()), mimeType="image/png"))
    g["textures"].append(dict(source=len(g["images"]) - 1))
    return dict(index=len(g["textures"]) - 1)


for name in names:
    d = np.load(f"{folder}/{name}.npz")
    for i in range(3):
        if f"{i}_p" not in d:
            break
        m = dict(name=f"{name}_{i}", pbrMetallicRoughness=dict(baseColorTexture=texture(d[f"{i}_color"]), metallicFactor=0, roughnessFactor=0.4 if name.startswith("ice") else 0.95))
        if f"{i}_normal" in d:
            relief = d[f"{i}_normal"]
            if name.startswith(("oak", "pine")):  # leaves and needles hide half of it anyway
                relief = np.asarray(Image.fromarray(relief).resize((relief.shape[1] // 2, relief.shape[0] // 2), Image.LANCZOS))
            m["normalTexture"] = texture(relief)
        g["materials"].append(m)
        f = d[f"{i}_f"].reshape(-1, 1).astype(np.uint16)
        prim = dict(
            attributes=dict(
                POSITION=accessor(d[f"{i}_p"].astype("<f4"), "VEC3", 5126),
                NORMAL=accessor(d[f"{i}_n"].astype("<f4"), "VEC3", 5126),
                TEXCOORD_0=accessor(d[f"{i}_uv"].astype("<f4"), "VEC2", 5126),
            ),
            indices=accessor(f, "SCALAR", 5123),
            material=len(g["materials"]) - 1,
        )
        g["meshes"].append(dict(name=f"{name}_{i}", primitives=[prim]))
        g["scenes"][0]["nodes"].append(len(g["nodes"]))
        g["nodes"].append(dict(name=f"{name}_{i}", mesh=len(g["meshes"]) - 1))
blob.extend(b"\0" * (-len(blob) % 4))
g["buffers"] = [dict(byteLength=len(blob))]
j = json.dumps(g).encode()
j += b" " * (-len(j) % 4)
with open(out, "wb") as f:
    f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(blob), 0x004E4942) + blob)
