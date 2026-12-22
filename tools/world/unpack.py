"""Reads one Meshy download and writes its surface as plain numbers, so reduce.py can work on single pieces.

  python unpack.py download.glb folder/name.npz [gap]

A collection (many trees in one model) is one mesh; its pieces are found as parts that do not touch, joined again
where they stand closer than `gap` seen along the two axes the collection is laid out on (see PLAN).
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

Image.MAX_IMAGE_PIXELS = None
PLAN = {"conifer": ((0, 1), 0.0), "tree": ((0, 2), 0.012)}  # axes, gap
SAMPLES = 1_500_000  # extra points on the surface, for coarse models with sharp textures


def read(path):
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    j = json.loads(b[20 : 20 + n])
    data = memoryview(b)[20 + n + 8 :]

    def accessor(i):
        a = j["accessors"][i]
        v = j["bufferViews"][a["bufferView"]]
        kind = {5126: "<f4", 5125: "<u4", 5123: "<u2"}[a["componentType"]]
        k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[a["type"]]
        return np.frombuffer(data, kind, a["count"] * k, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, k)

    def image(texture):
        v = j["bufferViews"][j["images"][j["textures"][texture]["source"]]["bufferView"]]
        o = v.get("byteOffset", 0)
        return np.asarray(Image.open(io.BytesIO(data[o : o + v["byteLength"]])).convert("RGB"))

    p = j["meshes"][0]["primitives"][0]
    m = j["materials"][0]["pbrMetallicRoughness"]
    a = p["attributes"]
    faces = accessor(p["indices"]).reshape(-1, 3).astype(np.int64)
    return accessor(a["POSITION"]), accessor(a["NORMAL"]), accessor(a["TEXCOORD_0"]), faces, image(m["baseColorTexture"]["index"])


def sample(img, uv):
    h, w = img.shape[:2]
    return img[np.clip(uv[:, 1] * h, 0, h - 1).astype(int), np.clip(uv[:, 0] * w, 0, w - 1).astype(int)]


def pieces(P, F, axes, gap):
    n = len(P)
    a, b = np.r_[F[:, 0], F[:, 1]], np.r_[F[:, 1], F[:, 2]]
    count, label = connected_components(coo_matrix((np.ones(len(a), bool), (a, b)), (n, n)), False)
    size = np.bincount(label)
    lo = np.full((count, 3), 9.0)
    hi = -lo
    for k in range(3):
        np.minimum.at(lo[:, k], label, P[:, k])
        np.maximum.at(hi[:, k], label, P[:, k])
    parent = list(range(count))

    def root(i):
        while parent[i] != i:
            i = parent[i]
        return i

    for i in range(count):
        for j in range(i):
            overlap = min(min(hi[i, k], hi[j, k]) - max(lo[i, k], lo[j, k]) for k in axes)
            crumb = min(size[i], size[j]) < 3000
            if overlap > -gap or (crumb and overlap > -0.03):
                parent[root(i)] = root(j)
    return np.unique([root(i) for i in range(count)], return_inverse=True)[1][label]


if __name__ == "__main__":
    P, N, U, F, img = read(sys.argv[1])
    name = sys.argv[2].split("/")[-1][:-4]
    C = sample(img, U)
    # Weld the seams of the unfolding: the mesh is one surface again.
    q = np.round((P - P.min(0)) / 2e-6).astype(np.int64)
    _, first, inverse = np.unique(q[:, 0] << 42 | q[:, 1] << 21 | q[:, 2], return_index=True, return_inverse=True)
    W = inverse[F]
    G = pieces(P[first], W, *PLAN[name]) if name in PLAN else np.zeros(len(first), int)

    a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    rng = np.random.default_rng(1)
    t = rng.choice(len(F), SAMPLES, p=area / area.sum())
    w = rng.dirichlet((1, 1, 1), SAMPLES).astype(np.float32)[:, :, None]
    keep = np.all(W[:, [0, 1, 2]] != W[:, [1, 2, 0]], axis=1)
    np.savez(
        sys.argv[2], P=P[first], N=N[first], C=C[first], G=G.astype(np.int16), F=W[keep].astype(np.int32),
        SP=(P[F[t]] * w).sum(1), SN=(N[F[t]] * w).sum(1), SC=sample(img, (U[F[t]] * w).sum(1)), SG=G[W[t, 0]].astype(np.int16),
    )
    print(name, len(F), "triangles,", G.max() + 1, "pieces")
