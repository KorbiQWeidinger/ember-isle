"""Reads one Meshy download and writes its surface as plain numbers, so reduce.py can shrink it.

  python unpack.py download.glb folder/name.npz

The fine relief in the download's normal map is added to the normals: coarse models carry most of their shape there.
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
SAMPLES = 1_500_000  # extra points on the surface, for coarse models with sharp textures


def read(path):
    if path.endswith(".usdz"):
        return read_usdz(path)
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
    bumps = j["materials"][0].get("normalTexture")
    relief = image(bumps["index"]) if bumps else np.full((1, 1, 3), (128, 128, 255), np.uint8)
    return accessor(a["POSITION"]), accessor(a["NORMAL"]), accessor(a["TEXCOORD_0"]), faces, image(m["baseColorTexture"]["index"]), relief


def read_usdz(path):
    """Models made of four-sided faces come in this format (needs usd-core)."""
    import zipfile

    from pxr import Usd, UsdGeom

    stage = Usd.Stage.Open(path)
    mesh = next(UsdGeom.Mesh(p) for p in stage.Traverse() if p.GetTypeName() == "Mesh")
    uv = np.array(UsdGeom.PrimvarsAPI(mesh).GetPrimvar("st").Get(), np.float32)
    uv[:, 1] = 1 - uv[:, 1]
    with zipfile.ZipFile(path) as z:
        image = lambda name: np.asarray(Image.open(io.BytesIO(z.read(name))).convert("RGB"))
        color, relief = image("extracted_image_0.jpg"), image("extracted_image_2.png")
    get = lambda a: np.array(a.Get())
    return get(mesh.GetPointsAttr()).astype(np.float32), get(mesh.GetNormalsAttr()).astype(np.float32), uv, get(mesh.GetFaceVertexIndicesAttr()).reshape(-1, 3).astype(np.int64), color, relief


def sample(img, uv):
    h, w = img.shape[:2]
    return img[np.clip(uv[:, 1] * h, 0, h - 1).astype(int), np.clip(uv[:, 0] * w, 0, w - 1).astype(int)]


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def with_relief(n, uv, corners, uvs, relief):
    """Normals n at uv, bent by the normal map. corners, uvs: of the triangle each of them lies in."""
    e1, e2 = corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]
    d1, d2 = uvs[:, 1] - uvs[:, 0], uvs[:, 2] - uvs[:, 0]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    side = np.where(det < 0, -1, 1)[:, None]
    n = unit(n)
    t = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) * side
    b = (e1 * d2[:, 0:1] - e2 * d1[:, 0:1]) * side  # up in the picture, against v
    t = unit(t - n * (t * n).sum(-1, keepdims=True))
    b = unit(b - n * (b * n).sum(-1, keepdims=True))
    k = sample(relief, uv) / np.float32(127.5) - 1
    return unit(t * k[:, 0:1] + b * k[:, 1:2] + n * np.maximum(k[:, 2:3], 0.1)).astype(np.float32)


if __name__ == "__main__":
    P, N, U, F, img, relief = read(sys.argv[1])
    C = sample(img, U)
    # Weld the seams of the unfolding: the mesh is one surface again.
    q = np.round((P - P.min(0)) / 2e-6).astype(np.int64)
    _, first, inverse = np.unique(q[:, 0] << 42 | q[:, 1] << 21 | q[:, 2], return_index=True, return_inverse=True)
    W = inverse[F]
    some = np.zeros(len(P), np.int64)  # one triangle at each corner
    some[F.ravel()] = np.repeat(np.arange(len(F)), 3)
    some = F[some[first]]
    VN = with_relief(N[first], U[first], P[some], U[some], relief)

    a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    rng = np.random.default_rng(1)
    t = rng.choice(len(F), SAMPLES, p=area / area.sum())
    w = rng.dirichlet((1, 1, 1), SAMPLES).astype(np.float32)[:, :, None]
    corners, uvs = P[F[t]], U[F[t]]
    uv = (uvs * w).sum(1)
    keep = np.all(W[:, [0, 1, 2]] != W[:, [1, 2, 0]], axis=1)
    own = dict(OP=P, ON=unit(N).astype(np.float32), OU=U, OF=F, image=img) if len(F) < 20_000 else {}
    np.savez(
        sys.argv[2], **own, P=P[first], N=VN, C=C[first], F=W[keep].astype(np.int32),
        SP=(corners * w).sum(1), SN=with_relief((N[F[t]] * w).sum(1), uv, corners, uvs, relief), SC=sample(img, uv),
    )
    print(sys.argv[2], len(F), "triangles")
