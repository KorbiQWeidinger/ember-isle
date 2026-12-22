"""The small plants of public/plants.glb: grass and fern on crossed cards, mushrooms as a light mesh.

  python plants.py <folder with the points and world/unpack.py's redcaps.npz> out.glb
"""
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

here = Path(__file__).parent
sys.path += [str(here.parent / "world"), str(here.parent / "trees")]
from cards import photograph  # noqa: E402
from reduce import level, unit  # noqa: E402
from scipy.spatial import cKDTree  # noqa: E402

folder, out = sys.argv[1:]


def crossed(name, height):
    """The clump photographed from three sides. Lit like the ground it grows from."""
    d = np.load(f"{folder}/{name}.npz")
    p, c = d["P"].astype(np.float32), d["C"].astype(np.float32)
    p -= [np.median(p[:, 0]), p[:, 1].min(), np.median(p[:, 2])]
    p *= height / np.percentile(p[:, 1], 99.9)
    reach = np.percentile(np.hypot(p[:, 0], p[:, 2]), 98.5)
    w, h = 512, 384
    atlas = np.zeros((h * 2, w * 2, 4), np.float32)
    P, N, UV, F = [], [], [], []
    for i in range(3):
        a = i * np.pi / 3
        right, toward = np.array([np.cos(a), 0, -np.sin(a)]), np.array([np.sin(a), 0, np.cos(a)])
        s = np.stack([(p @ right + reach) / (2 * reach) * w / h, p[:, 1] / (height * 1.14), p @ toward], -1)
        img, cov, _, _ = photograph(s, c, np.array([1.0, 0, 0]), np.array([0, 1.0, 0]), np.array([0, 0, 1.0]), np.zeros(2), np.array([w / h, 1.0]), h)
        # It ends below in single stems, not in a straight line.
        stems = np.random.default_rng(i).uniform(0, 0.07, w // 5 + 1).repeat(5)[:w] * h
        cov[:h, :w] *= np.arange(h)[::-1, None] >= stems
        x, y = i % 2, i // 2
        rim = np.minimum(np.arange(w), w - 1 - np.arange(w))
        atlas[y * h : y * h + h, x * w : x * w + w] = np.dstack([img[:h, :w], cov[:h, :w] * np.clip(rim / 3, 0, 1)])
        k = len(P)
        for e, r in ((0, 0), (1, 0), (1, 1), (0, 1)):
            P.append(right * (e * 2 - 1) * reach + [0, r * height * 1.14, 0] + toward * 0.10 * (r - 0.4))
            N.append(unit(np.array([0, 1.0, 0]) + right * (e - 0.5) * 0.5))
            UV.append(((x + 0.004 + e * 0.992) / 2, (y + 1 - 0.004 - r * 0.99) / 2))
        F += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    hole = distance_transform_edt(atlas[..., 3] < 0.35, return_indices=True, return_distances=False)
    atlas[..., :3] = atlas[hole[0], hole[1], :3]
    atlas[..., 3] *= 255
    return dict(p=np.array(P), n=np.array(N), uv=np.array(UV), f=np.array(F), color=np.clip(atlas, 0, 255).astype(np.uint8))


def toadstool(c):
    """Cream stems and a deeper red, so that they belong to the autumn forest."""
    r, g, b = np.maximum(c, 1).T
    light = (c @ [0.3, 0.6, 0.1])[:, None]
    stem = (np.clip((g / r - 0.42) / 0.12, 0, 1) * np.clip((r - b - 40) / 40, 0, 1) * (g < r * 1.02))[:, None]
    green = (g > r * 1.02)[:, None]
    cream = light * np.array([1.20, 1.04, 0.80])
    olive = light * np.array([0.72, 0.66, 0.34])
    cap = light * 0.16 + c * np.array([0.80, 0.86, 0.72])
    return np.clip(np.where(green, olive, cap * (1 - stem) + cream * stem), 0, 255)


def solid(name, height, triangles, size, foot_cut, grade):
    d = np.load(f"{folder}/{name}.npz")
    P, F = d["P"], d["F"].astype(np.int64)
    cloud, N, C = (np.concatenate([d[k], d["S" + k]]) for k in "PNC")
    # Without the clod of earth they grew on.
    low = P[:, 1].min() + foot_cut * np.ptp(P[:, 1])
    F = F[(P[F][:, :, 1] > low).any(1)]
    used, F = np.unique(F, return_inverse=True)
    P, F = P[used], F.reshape(-1, 3)
    scale = height / np.ptp(P[:, 1])
    foot = np.array([np.median(P[:, 0]), P[:, 1].min(), np.median(P[:, 2])])
    piece = ((P - foot) * scale, F, ((cloud - foot) * scale).astype(np.float32), N, grade(C.astype(np.float32)).astype(np.uint8))
    return level(piece, cKDTree(piece[2]), triangles, size, False)


PLANTS = {
    "grass": crossed("grass", 0.55),
    "fern": crossed("fern", 0.62),
    "mushrooms": solid("redcaps", 0.24, 1500, 1024, 0.13, toadstool),
}
blob = bytearray()
g = dict(asset={"version": "2.0"}, scene=0, scenes=[{"nodes": [0, 1, 2]}], nodes=[], meshes=[], materials=[], textures=[], images=[], accessors=[], bufferViews=[],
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


for i, (name, d) in enumerate(PLANTS.items()):
    f = io.BytesIO()
    Image.fromarray(d["color"]).save(f, "WEBP", quality=84, method=6, exact=True)
    g["images"].append(dict(bufferView=view(f.getvalue()), mimeType="image/webp"))
    g["textures"].append(dict(extensions=dict(EXT_texture_webp=dict(source=i))))
    g["materials"].append(dict(name=name, doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=i), metallicFactor=0, roughnessFactor=0.95)) | (dict(alphaMode="MASK") if name != "mushrooms" else {}))
    a = dict(POSITION=accessor(d["p"].astype("<f4"), "VEC3", 5126), NORMAL=accessor(d["n"].astype("<f4"), "VEC3", 5126), TEXCOORD_0=accessor(d["uv"].astype("<f4"), "VEC2", 5126))
    g["meshes"].append(dict(name=name, primitives=[dict(attributes=a, indices=accessor(d["f"].reshape(-1, 1).astype("<u2"), "SCALAR", 5123), material=i)]))
    g["nodes"].append(dict(name=f"{name}_0", mesh=i))
    print(name, len(d["f"]), "triangles,", f.tell() // 1000, "KB")
blob.extend(b"\0" * (-len(blob) % 4))
g["buffers"] = [dict(byteLength=len(blob))]
j = json.dumps(g).encode()
j += b" " * (-len(j) % 4)
with open(out, "wb") as f:
    f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(blob), 0x004E4942) + blob)
