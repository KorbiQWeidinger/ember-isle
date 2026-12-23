"""Reads a skinned GLB, poses it at any moment of any clip and measures how a garment sits on the body."""
import json
import struct

import numpy as np
from scipy.spatial import cKDTree

TYPES = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
SIZES = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


class Glb:
    def __init__(self, path):
        self.data = bytearray(open(path, "rb").read())
        length = struct.unpack_from("<I", self.data, 12)[0]
        self.json = json.loads(self.data[20 : 20 + length])
        self.start = 28 + length

    def array(self, i):
        """A view into the file: writing to it changes self.data."""
        a = self.json["accessors"][i]
        view = self.json["bufferViews"][a["bufferView"]]
        offset = self.start + view.get("byteOffset", 0) + a.get("byteOffset", 0)
        n = SIZES[a["type"]]
        return np.frombuffer(self.data, TYPES[a["componentType"]], a["count"] * n, offset).reshape(a["count"], n)

    def skinned(self):
        node = next(n for n in self.json["nodes"] if "skin" in n)
        p = self.json["meshes"][node["mesh"]]["primitives"][0]
        skin = self.json["skins"][node["skin"]]
        mesh = {k: self.array(v) for k, v in p["attributes"].items()}
        mesh["accessors"] = p["attributes"]
        mesh["triangles"] = self.array(p["indices"]).reshape(-1, 3)
        mesh["joints"] = [self.json["nodes"][j]["name"] for j in skin["joints"]]
        mesh["inverse"] = self.array(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
        return mesh


def dense_weights(mesh, names):
    """One column per joint, in the order of names."""
    order = np.array([names.index(n) for n in mesh["joints"]])
    out = np.zeros((len(mesh["POSITION"]), len(names)))
    np.add.at(out, (np.arange(len(out))[:, None], order[mesh["JOINTS_0"]]), mesh["WEIGHTS_0"])
    return out


def _matrix(t, r, s):
    x, y, z, w = r
    m = np.eye(4)
    m[:3, :3] = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ]) * s
    m[:3, 3] = t
    return m


class Clips:
    def __init__(self, glb):
        self.glb, self.nodes = glb, glb.json["nodes"]
        self.parent = {c: i for i, n in enumerate(self.nodes) for c in n.get("children", [])}
        self.names = [a["name"] for a in glb.json["animations"]]

    def pose(self, name, part, mesh):
        """Skinning matrices of mesh's joints; part runs from 0 to 1 through the clip."""
        clip = self.glb.json["animations"][self.names.index(name)]
        end = max(self.glb.json["accessors"][s["input"]]["max"][0] for s in clip["samplers"])
        local = {i: [n.get("translation", [0, 0, 0]), n.get("rotation", [0, 0, 0, 1]), n.get("scale", [1, 1, 1])] for i, n in enumerate(self.nodes)}
        for channel in clip["channels"]:
            s = clip["samplers"][channel["sampler"]]
            times, values = self.glb.array(s["input"])[:, 0], self.glb.array(s["output"])
            t = np.clip(part * end, times[0], times[-1])
            k = min(np.searchsorted(times, t, side="right"), len(times) - 1)
            a, b = values[max(k - 1, 0)].astype(float), values[k].astype(float)
            f = 0 if k == 0 or s.get("interpolation") == "STEP" else (t - times[k - 1]) / (times[k] - times[k - 1])
            path = channel["target"]["path"]
            if path == "rotation" and a @ b < 0:
                b = -b
            v = a + (b - a) * f
            if path == "rotation":
                v /= np.linalg.norm(v)
            local[channel["target"]["node"]][["translation", "rotation", "scale"].index(path)] = v
        world = {}

        def of(i):
            if i not in world:
                m = _matrix(*local[i])
                world[i] = of(self.parent[i]) @ m if i in self.parent else m
            return world[i]

        index = {n.get("name"): i for i, n in enumerate(self.nodes)}
        return np.array([of(index[n]) @ inv for n, inv in zip(mesh["joints"], mesh["inverse"])])


def bend(points, weights, matrices):
    m = np.einsum("vj,jab->vab", weights, matrices)
    return np.einsum("vab,vb->va", m[:, :3, :3], points) + m[:, :3, 3]


class Surface:
    """Evenly sampled points on some triangles, to look up the nearest one. Moves with its corners."""

    def __init__(self, points, triangles, step=0.003):
        self.corners, self.bary = [], []
        for tri in triangles:
            a, b, c = points[tri]
            n = max(1, int(np.ceil(max(np.linalg.norm(a - b), np.linalg.norm(b - c), np.linalg.norm(c - a)) / step)))
            for i in range(n + 1):
                for j in range(n + 1 - i):
                    self.corners.append(tri)
                    self.bary.append((i / n, j / n, 1 - (i + j) / n))
        self.corners, self.bary = np.array(self.corners), np.array(self.bary)

    def at(self, values):
        return np.einsum("sc,scd->sd", self.bary, values[self.corners])

    def place(self, points):
        a, b, c = (points[self.corners[:, k]] for k in range(3))
        n = np.cross(b - a, c - a)
        self.normals = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
        self.points = self.at(points)
        self.tree = cKDTree(self.points)
        return self

    def distance(self, points):
        """How far points lie outside this surface; negative means inside. Also the nearest sample."""
        d, i = self.tree.query(points)
        side = np.einsum("pd,pd->p", points - self.points[i], self.normals[i])
        return np.sign(side) * d, i
