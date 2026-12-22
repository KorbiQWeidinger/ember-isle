"""The things in the menu: which download each one is, how detailed it stays, and what is changed about its colours.

load(folder, name) is what tools/world/reduce.py calls to get a piece: points and triangles, and a dense cloud of points
with normals and colours. Fronts face +z. Sizes are left as downloaded, about two units across.
"""
import numpy as np

GREY = np.array([0.3, 0.6, 0.1], np.float32)


def smoothstep(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def groove(p):
    """0 to 1: how deep in the carving of the stone disc a point lies. Embers glow there when it is chosen."""
    r = np.hypot(p[:, 0], p[:, 1])
    return smoothstep(-p[:, 2], -0.106, -0.094) * (p[:, 2] > 0.04) * smoothstep(-r, -0.8, -0.74)


def seal(p, n, c):
    """The stone of the game's rocks: a little warmer and darker, the moss olive instead of fresh green."""
    c = c.astype(np.float32)
    green = np.clip((c[:, 1:2] - np.maximum(c[:, 0:1], c[:, 2:3])) / 40, 0, 1)
    olive = (c @ GREY)[:, None] * np.array([1.02, 0.96, 0.42], np.float32)
    c = c * (1 - 0.7 * green) + olive * 0.7 * green
    return c * np.array([1.0, 0.96, 0.91], np.float32)


PIECES = {
    "seal": dict(file="seal", turn=True, grade=seal, glow=groove, levels=[(16000, 1024, True)]),
    "satchel": dict(file="satchel", levels=[(9000, 1024, True)]),
    "tome": dict(file="tome", levels=[(7000, 1024, True)]),
    "map": dict(file="map", levels=[(1197, 1024, True)]),
    "controller": dict(file="controller", levels=[(26000, 1024, True)]),
}


def load_piece(folder, name):
    spec = PIECES[name]
    d = np.load(f"{folder}/{spec['file']}.npz")
    P, F = d["P"], d["F"].astype(np.int64)
    cloud, normals, colors = (np.concatenate([d[k], d["S" + k]]) for k in "PNC")
    if spec.get("turn"):  # its face looks up in the download
        turn = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], -1)
        P, cloud, normals = turn(P), turn(cloud), turn(normals)
    if "grade" in spec:
        colors = np.clip(spec["grade"](cloud, normals, colors), 0, 255).astype(np.uint8)
    return P.astype(np.float32), F, cloud.astype(np.float32), normals.astype(np.float32), colors
