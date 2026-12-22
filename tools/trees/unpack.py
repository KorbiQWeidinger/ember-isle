"""Reads one download and writes its surface as plain arrays, standing on the origin at its size in the game.

  python unpack.py downloads/ work/ name...
"""
import io
import json
import os
import struct
import sys

import numpy as np
from PIL import Image

from sources import TREES

Image.MAX_IMAGE_PIXELS = None


def read(path):
    data = np.memmap(path, np.uint8, "r")
    n = struct.unpack("<I", data[12:16].tobytes())[0]
    j = json.loads(data[20 : 20 + n].tobytes())
    start = 20 + n + 8

    def accessor(i):
        a = j["accessors"][i]
        v = j["bufferViews"][a["bufferView"]]
        kind = {5126: "<f4", 5125: "<u4", 5123: "<u2"}[a["componentType"]]
        k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[a["type"]]
        return np.frombuffer(data, kind, a["count"] * k, start + v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, k)

    def image(texture):
        v = j["bufferViews"][j["images"][j["textures"][texture]["source"]]["bufferView"]]
        o = start + v.get("byteOffset", 0)
        return Image.open(io.BytesIO(data[o : o + v["byteLength"]].tobytes())).convert("RGB")

    p = j["meshes"][0]["primitives"][0]
    a = p["attributes"]
    color = image(j["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"])
    return accessor(a["POSITION"]), accessor(a["NORMAL"]), accessor(a["TEXCOORD_0"]), accessor(p["indices"]).reshape(-1, 3), color


if __name__ == "__main__":
    source, work, *names = sys.argv[1:]
    for name in names:
        P, N, U, F, img = read(f"{source}/{TREES[name]['file']}")
        size = np.ptp(P[:, 1])
        foot = P[P[:, 1] < P[:, 1].min() + 0.03 * size]
        middle = np.median(foot, 0)
        P = (P - [middle[0], P[:, 1].min(), middle[2]]) * (TREES[name]["height"] / size)
        # The seams of the unfolding split the surface; W gives every corner the number of its place in space.
        q = np.round((P - P.min(0)) / 2e-5).astype(np.int64)
        W = np.unique(q[:, 0] << 42 | q[:, 1] << 21 | q[:, 2], return_inverse=True)[1]
        out = f"{work}/{name}"
        os.makedirs(out, exist_ok=True)
        np.save(f"{out}/P.npy", P.astype(np.float32))
        np.save(f"{out}/N.npy", N.astype(np.float32))
        np.save(f"{out}/U.npy", U.astype(np.float32))
        np.save(f"{out}/F.npy", F.astype(np.int32))
        np.save(f"{out}/W.npy", W.astype(np.int32))
        np.save(f"{out}/img.npy", np.asarray(img))
        print(name, len(F), "triangles,", img.size, "texture,", np.ptp(P, 0).round(2), "m", flush=True)
