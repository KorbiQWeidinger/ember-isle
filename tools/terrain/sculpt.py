"""Sculpt the mossy cliff block and a loose boulder as signed distance fields.
Z up, front (the side the concept picture shows) towards -Y, origin at ground centre, metres.
usage: sculpt.py outdir [voxel]   ->  cliff.npz, boulder.npz"""
import sys
import numpy as np
from scipy.ndimage import label
from skimage.measure import marching_cubes
from sculpt_noise import noise

OUT = sys.argv[1]
VOX = float(sys.argv[2]) if len(sys.argv) > 2 else 0.016


def smax(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + h * h * k * 0.25


def smin(a, b, k):
    return -smax(-a, -b, k)


class Field:
    def __init__(self, lo, hi, vox):
        self.lo, self.vox = np.array(lo, float), vox
        self.n = np.ceil((np.array(hi) - lo) / vox).astype(int) + 1
        self.ax = [(l + np.arange(n) * vox).astype(np.float32) for l, n in zip(lo, self.n)]
        self.d = np.full(self.n, 1.0, np.float32)
        self.root = np.full(self.n, 1.0, np.float32)

    def window(self, lo, hi):
        s = tuple(slice(max(0, int((a - l) / self.vox)), min(n, int((b - l) / self.vox) + 2))
                  for a, b, l, n in zip(lo, hi, self.lo, self.n))
        return s, np.stack(np.meshgrid(*[a[i] for a, i in zip(self.ax, s)], indexing="ij"), -1)

    def rock(self, x0, x1, y0, y1, z0, z1, rng, cuts=16, turn=0.17, seam=0.008):
        """A block of split stone: a box, turned a little, with its corners and edges knocked off."""
        c = np.array([x0 + x1, y0 + y1, z0 + z1]) / 2
        h = np.array([x1 - x0, y1 - y0, z1 - z0]) / 2
        a, b, g = rng.normal(0, turn, 3) * [0.55, 0.55, 1]
        R = (np.array([[np.cos(g), -np.sin(g), 0], [np.sin(g), np.cos(g), 0], [0, 0, 1]])
             @ np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
             @ np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]]))
        s, P = self.window(c - h * 1.3 - 0.08, c + h * 1.3 + 0.08)
        if 0 in P.shape:
            return
        # Slightly wavy faces, so that the planes read as broken stone.
        L = (P - c) @ R
        L = L + 0.018 * np.stack([noise(P, 0.4, 40 + i) for i in range(3)], -1)
        planes = [(np.eye(3)[i] * g, h[i]) for i in range(3) for g in (-1, 1)]
        for _ in range(cuts):
            n = rng.choice([-1, 1], 3) * rng.uniform(0.15, 1, 3)
            if rng.random() < 0.55:
                n[rng.integers(3)] *= 0.15
            n = n / h ** 0.7
            n /= np.linalg.norm(n)
            planes.append((n, (np.abs(n) @ h) * rng.uniform(0.62, 0.86)))
        d = None
        for n, o in planes:
            q = L @ n.astype(np.float32) - o
            d = q if d is None else smax(d, q, 0.012)
        # A crack across some stones.
        if rng.random() < 0.7:
            n = rng.normal(0, 1, 3) * [1, 1, 0.5]
            n /= np.linalg.norm(n)
            gap = np.abs(L @ n.astype(np.float32) + 0.05 * noise(P, 0.3, int(rng.integers(999)))) - 0.004
            d = np.maximum(d, -np.maximum(gap, -d - 0.05))
        # Neighbouring stones keep a dark seam between them instead of melting together.
        self.d[s] = np.minimum(self.d[s], d + seam)

    def tube(self, pts, r0, r1):
        """A root: a chain of capsules getting thinner."""
        pts = np.array(pts, float)
        rng = np.random.default_rng(len(pts) * 7)
        fine = []
        for a, b in zip(pts[:-1], pts[1:]):
            for t in np.linspace(0, 1, 5, endpoint=False):
                fine.append(a + (b - a) * t + rng.normal(0, 0.012, 3))
        fine.append(pts[-1])
        for i, (a, b) in enumerate(zip(fine[:-1], fine[1:])):
            r = r0 + (r1 - r0) * i / len(fine)
            s, P = self.window(np.minimum(a, b) - r - 0.06, np.maximum(a, b) + r + 0.06)
            ab = b - a
            t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1)
            q = np.linalg.norm(P - a - t[..., None] * ab, axis=-1) - r
            self.root[s] = np.minimum(self.root[s], q)

    def surface(self, x, y, z=None):
        """Front surface: y of the first stone met when walking in from -Y at (x, z)."""
        i = int((x - self.lo[0]) / self.vox)
        k = int((z - self.lo[2]) / self.vox)
        hit = np.flatnonzero(self.d[i, :, k] < 0)
        return self.ax[1][hit[0]] if len(hit) else y

    def save(self, name):
        d = smin(self.d, self.root, 0.02)
        P = np.stack(np.meshgrid(*self.ax, indexing="ij"), -1)
        up = np.gradient(d, self.vox, axis=2)
        # Moss cushions: on ledges and in the seams on top of stones.
        patch = noise(P, 0.5, 3) * 0.6 + noise(P, 0.19, 4) * 0.4
        moss = np.clip((up - 0.38) * 2.6, 0, 1) * np.clip(patch * 2.4 + 0.9, 0, 1)
        moss[np.abs(d) > 0.08] = 0
        d = d - moss * (0.026 + 0.012 * noise(P, 0.05, 5))
        # Only the outer skin counts: fill hidden hollows, drop loose crumbs.
        air = label(d > 0)[0]
        d = np.where((d > 0) & (air != air[0, 0, -1]), -0.01, d)
        solid, n = label(d <= 0)
        if n > 1:
            d = np.where((d <= 0) & (solid != 1 + np.argmax(np.bincount(solid.ravel())[1:])), 0.01, d)
        v, f, _, _ = marching_cubes(d, 0.0, spacing=(self.vox,) * 3)
        np.savez(f"{OUT}/{name}.npz", v=(v + self.lo).astype(np.float32), f=f[:, ::-1].astype(np.int32),
                 d=d.astype(np.float16), moss=moss.astype(np.float16), root=self.root.astype(np.float16),
                 lo=self.lo, vox=self.vox)
        print(name, self.n, len(f), "triangles", v.min(0) + self.lo, v.max(0) + self.lo)


rng = np.random.default_rng(11)
F = Field((-1.85, -1.8, -0.1), (1.85, 1.7, 3.35), VOX)
# x0, x1, y0, y1, z0, z1, read off the picture (front and right side); the rest is invented.
STONES = [
    (-1.55, -0.52, -1.30, 0.00, 1.18, 2.38),   # big block, top left
    (-0.50, 0.66, -1.38, 0.10, 1.12, 2.42),    # big block, top middle
    (0.62, 1.56, -0.85, 0.45, 1.75, 2.90),     # top right, set back
    (-1.10, 0.02, -0.35, 1.10, 2.10, 2.98),    # slabs on top at the back
    (-0.95, -0.15, 0.10, 1.05, 2.55, 3.16),
    (0.05, 0.62, -0.25, 0.60, 2.20, 2.88),
    (-1.48, -0.60, -1.32, 0.10, -0.1, 1.24),   # lower left
    (-0.98, -0.18, -1.45, -0.20, 0.50, 1.32),
    (-0.42, 0.36, -1.62, -0.50, -0.1, 0.62),   # small one at the foot
    (-0.05, 1.06, -1.42, -0.20, 0.42, 1.20),   # ledge with leaves
    (0.40, 1.28, -1.50, -0.30, -0.1, 0.82),
    (0.72, 1.46, -1.02, 0.10, 1.04, 1.86),     # right, middle
    (1.02, 1.64, -0.72, 0.40, -0.1, 1.22),
    (1.05, 1.62, 0.20, 1.25, -0.1, 1.05),      # right side, back
    (0.90, 1.60, 0.30, 1.40, 0.95, 2.25),
    (0.10, 1.10, 0.55, 1.48, 1.50, 2.62),      # back
    (-1.20, 0.20, 0.70, 1.52, 1.10, 2.30),
    (-0.10, 1.05, 0.75, 1.58, -0.1, 1.60),
    (-1.25, 0.00, 0.80, 1.62, -0.1, 1.18),
    (-1.60, -0.95, -0.15, 1.10, 1.05, 2.20),   # left side
    (-1.66, -0.90, 0.00, 1.30, -0.1, 1.15),
]
for st in STONES:
    F.rock(*st, rng)
s, P = F.window((-1.1, -0.85, -0.1), (1.05, 0.95, 2.2))   # solid heart, so no gap is see-through
F.d[s] = np.minimum(F.d[s], np.maximum.reduce([np.abs(P[..., 0]) - 1.02, np.abs(P[..., 1]) - 0.85, P[..., 2] - 2.1]))


def root(line, r0, r1, sink=-0.35):
    F.tube([(x, F.surface(x, -1.3, z) + r0 * sink, z) for x, z in line], r0, r1)


root([(0.62, 2.30), (0.70, 2.05), (0.66, 1.80), (0.60, 1.52), (0.50, 1.36)], 0.044, 0.012)
root([(0.68, 1.92), (0.82, 1.78), (0.98, 1.72)], 0.026, 0.009)
root([(0.65, 1.70), (0.74, 1.50), (0.78, 1.34)], 0.028, 0.009)
root([(-0.20, 1.16), (-0.24, 0.92), (-0.38, 0.74), (-0.58, 0.56), (-0.82, 0.50)], 0.042, 0.012)
root([(-0.25, 0.86), (-0.12, 0.74), (0.02, 0.68)], 0.024, 0.008)
root([(-0.44, 1.92), (-0.38, 1.74), (-0.28, 1.62)], 0.024, 0.008)
F.save("cliff")

rng = np.random.default_rng(5)
B = Field((-0.75, -0.65, -0.12), (0.75, 0.65, 0.75), 0.008)
B.rock(-0.56, 0.52, -0.42, 0.42, -0.3, 0.56, rng, cuts=14, turn=0.3, seam=0)
B.save("boulder")
