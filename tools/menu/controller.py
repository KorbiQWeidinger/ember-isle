"""Carves the plain controller of the download out of dark wood, with bronze rings: writes the points reduce.py works with.

  python controller.py download.glb points/controller.npz

The download has a shape only. Colours follow the shape, as on painted models: worn light edges and dark hollows.
"""
import json
import struct
import sys

import numpy as np
from scipy.ndimage import map_coordinates
from scipy.sparse import coo_matrix

from pieces import smoothstep

# Where things are on its front: middle and radius.
BUTTONS = [(0.481, 0.469, 0.066), (0.360, 0.351, 0.066), (0.621, 0.340, 0.069), (0.499, 0.221, 0.066), (-0.137, 0.360, 0.045), (0.140, 0.360, 0.045)]
STICKS = [(-0.490, 0.360, 0.139, -0.497, 0.391), (0.257, 0.074, 0.136, 0.261, 0.101)]  # its well, and the top of the stick
CROSS = (-0.247, 0.041, 0.146)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def noise(p, scale, seed):
    """Smooth noise from -1 to 1 at the points p."""
    grid = np.random.default_rng(seed).uniform(-1, 1, (24, 24, 24)).astype(np.float32)
    return map_coordinates(grid, (p * scale + 7.3).T, order=1, mode="grid-wrap")


def fractal(p, scale, seed):
    return sum(noise(p, scale * 2.1**i, seed + i) * 0.55**i for i in range(4)) / 2


b = open(sys.argv[1], "rb").read()
n = struct.unpack("<I", b[12:16])[0]
views = (j := json.loads(b[20 : 20 + n]))["bufferViews"]
data = memoryview(b)[28 + n :]
corners, indices = (a["count"] for a in j["accessors"])
P = np.frombuffer(data, "<f4", corners * 3, views[0].get("byteOffset", 0)).reshape(-1, 3).copy()
F = np.frombuffer(data, "<u4", indices, views[1].get("byteOffset", 0)).reshape(-1, 3).astype(np.int64)

face = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
N = unit(np.stack([sum(np.bincount(F[:, k], face[:, a], len(P)) for k in range(3)) for a in range(3)], -1))
A = coo_matrix((np.ones(F.size, np.float32), (F.ravel(), F[:, [1, 2, 0]].ravel())), (len(P),) * 2).tocsr()
A = A + A.T
count = np.asarray(A.sum(1))
S, bent = P, []
for i in range(1, 121):  # how far a point sticks out of its smoothed surroundings, near and wide
    S = A @ S / count
    if i in (10, 120):
        bent.append(((P - S) * N).sum(1))
edge = np.clip(bent[0] / 0.0022, -1, 1) * 0.6 + np.clip(bent[1] / 0.007, -1, 1) * 0.4

x, y, z = P.T
front = N[:, 2] > -0.3
warp = 0.05 * fractal(P, 3, 1)  # the grain runs across, a little wavy
grain = noise(np.stack([x * 1.6, (y + warp) * 26, z * 26], -1), 1, 5) * 0.6 + noise(np.stack([x * 4, (y + warp) * 70, z * 70], -1), 1, 9) * 0.4
c = np.array([86, 52, 31], np.float32) * (1 + 0.30 * grain + 0.14 * fractal(P, 4, 1))[:, None]
hollow, worn = np.clip(-edge, 0, 1)[:, None], np.clip(edge, 0, 1)[:, None]
c = c * (1 - 0.62 * hollow) + (np.array([184, 126, 76]) - c) * worn * 0.6
bump = np.stack([fractal(P + e, 26, 60) - fractal(P - e, 26, 60) for e in np.eye(3) * 0.004], -1)
N = unit(N - bump * 0.18)


def paint(mask, colour, wear=0.55, dark=0.6):
    global c
    k = (np.array(colour) * (1 + 0.12 * fractal(P, 14, 80)))[:] if np.ndim(colour) == 2 else np.array(colour) * (1 + 0.12 * fractal(P, 14, 80))[:, None]
    k = k * (1 - dark * hollow) + (np.array([244, 206, 140]) * 0.9 - k) * worn * wear
    m = (mask & front)[:, None]
    c = np.where(m, k, c)


BRONZE, BASALT = [150, 103, 52], [44, 38, 35]
for wx, wy, r, tx, ty in STICKS:
    d, top = np.hypot(x - wx, y - wy), np.hypot(x - tx, y - ty)
    ground = np.median(z[(d > r) & (d < r + 0.02) & front])
    paint((d < r) & (z < ground + 0.02), BASALT, 0.2)
    paint((d > r - 0.018) & (d < r + 0.012), BRONZE)
    paint((d < r) & (z > ground + 0.03) | (top < 0.1) & (z > ground + 0.03), BASALT, 0.35)
    paint((top > 0.070) & (top < 0.094) & (z > ground + 0.06), BRONZE)
d = np.hypot(x - CROSS[0], y - CROSS[1])
ax, ay = np.abs(x - CROSS[0]), np.abs(y - CROSS[1])
paint(d < CROSS[2], BASALT, 0.2)
paint((np.maximum(ax, ay) < CROSS[2] * 0.82) & (np.minimum(ax, ay) < 0.036), BRONZE, 0.5, 0.5)
paint((d > CROSS[2] - 0.012) & (d < CROSS[2] + 0.010), BRONZE)
for bx, by, r in BUTTONS:
    d = np.hypot(x - bx, y - by)
    paint(d < r, BASALT, 0.35)
    paint((d > r - 0.004) & (d < r + 0.010), BRONZE)
    flat = (smoothstep(-d, -r * 0.86, -r * 0.72) * front)[:, None]  # polishes the letters off
    N = unit(N * (1 - flat) + np.stack([(x - bx) * 2.5, (y - by) * 2.5, np.ones_like(x)], -1) * flat)
paint((np.abs(x) < 0.21) & (np.hypot(x, y - 0.541) < 0.078) & (np.hypot(x, y - 0.541) > 0.066), BRONZE)

c = np.clip(c, 0, 255).astype(np.uint8)
none = np.zeros((0, 3), np.float32)
np.savez(sys.argv[2], P=P, N=N.astype(np.float32), C=c, F=F.astype(np.int32), SP=none, SN=none, SC=none.astype(np.uint8))
