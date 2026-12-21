"""Sculpt the mossy cliff block and a loose boulder as signed distance fields.
Z up, front (the side the concept picture shows) towards -Y, origin at ground centre, metres.
usage: sculpt.py outdir [voxel]   ->  cliff.npz, boulder.npz"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, label, map_coordinates
from scipy.spatial import ConvexHull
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
        self.leaves = np.zeros((0, 3))
        self.root = np.full(self.n, 1.0, np.float32)

    def window(self, lo, hi):
        s = tuple(slice(max(0, int((a - l) / self.vox)), min(n, int((b - l) / self.vox) + 2))
                  for a, b, l, n in zip(lo, hi, self.lo, self.n))
        return s, np.stack(np.meshgrid(*[a[i] for a, i in zip(self.ax, s)], indexing="ij"), -1)

    def hull(self, pts, rng, seam=0.006, chips=0.035, bevel=0.012):
        """A traced stone: the convex hull of its corners, with every corner broken off a little."""
        pts = np.asarray(pts, float)
        eq = ConvexHull(pts, qhull_options="QJ").equations
        eq = eq[np.unique(np.round(eq, 2), axis=0, return_index=True)[1]]
        planes = [(e[:3], -e[3]) for e in eq]
        mid = pts.mean(0)
        for p in pts:
            n = (p - mid) / np.linalg.norm(p - mid) + rng.normal(0, 0.35, 3)
            n /= np.linalg.norm(n)
            planes.append((n, (pts @ n).max() - chips * rng.uniform(0.2, 1)))
        s, P = self.window(pts.min(0) - 0.12, pts.max(0) + 0.12)
        L = P + 0.010 * np.stack([noise(P, 0.3, 40 + i) for i in range(3)], -1)
        d = None
        for n, o in planes:
            q = L @ n.astype(np.float32) - o
            d = q if d is None else smax(d, q, bevel)
        # Split stone: shallow steps where thin sheets have come off.
        step = noise(P + 0.06 * noise(P, 0.12, 77)[..., None], 0.26, int(rng.integers(999)))
        d += 0.014 * np.clip(step * 7, 0, 1) + 0.004 * noise(P, 0.07, 78) - 0.006
        self.d[s] = np.minimum(self.d[s], d + seam)

    def hit(self, u, v):
        """First stone met by the picture's line of sight through pixel (u, v)."""
        t = np.arange(-2.6, 2.6, self.vox * 0.7)
        P = sight(np.asarray(u, float)[..., None], np.asarray(v, float)[..., None], t)
        d = map_coordinates(self.d, np.moveaxis((P - self.lo) / self.vox, -1, 0), order=1, mode="constant", cval=1)
        i = np.argmax(d < 0, -1)
        return np.take_along_axis(P, i[..., None, None], -2)[..., 0, :], (d < 0).any(-1)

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

    def save(self, name):
        d = smin(self.d, self.root, 0.02)
        P = np.stack(np.meshgrid(*self.ax, indexing="ij"), -1)
        up = np.gradient(gaussian_filter(d, 1.5), self.vox, axis=2)
        # Moss cushions: thick on ledges, hanging a little way over their edges, thinner in seams.
        patch = noise(P, 0.55, 3) * 0.6 + noise(P, 0.19, 4) * 0.4
        top = np.clip((up - 0.55) * 4, 0, 1) * (d < 0.03) * (d > -0.05)
        drop = np.clip(patch * 1.5 + 0.6, 0.1, 1.3) * 0.13 / self.vox      # how far it hangs down
        hang = top.copy()
        for k in range(1, int(0.17 / self.vox)):
            down = np.zeros_like(top)
            down[..., :-k] = top[..., k:]
            hang = np.maximum(hang, down * (k < drop))
        moss = gaussian_filter(hang * np.clip(patch * 2.6 + 1.0, 0, 1), 1.3)
        moss = np.clip(moss * 1.7, 0, 1)
        moss[np.abs(d) > 0.1] = 0
        d = d - moss * (0.034 + 0.016 * noise(P, 0.07, 5))
        # Only the outer skin counts: fill hidden hollows, drop loose crumbs.
        air = label(d > 0)[0]
        d = np.where((d > 0) & (air != air[0, 0, -1]), -0.01, d)
        solid, n = label(d <= 0)
        if n > 1:
            d = np.where((d <= 0) & (solid != 1 + np.argmax(np.bincount(solid.ravel())[1:])), 0.01, d)
        v, f, _, _ = marching_cubes(d, 0.0, spacing=(self.vox,) * 3)
        np.savez(f"{OUT}/{name}.npz", v=(v + self.lo).astype(np.float32), f=f[:, ::-1].astype(np.int32),
                 d=d.astype(np.float16), moss=moss.astype(np.float16), root=self.root.astype(np.float16),
                 leaves=self.leaves, lo=self.lo, vox=self.vox)
        print(name, self.n, len(f), "triangles", v.min(0) + self.lo, v.max(0) + self.lo)


# --- the picture (ref.png): seen straight on from 20 degrees above, 290 pixels to the metre ---
PX, TILT, U0, V0 = 290.0, np.radians(20), 485.0, 811.0


def corner(u, v, y=None, z=None):
    """Traced point: pixel plus either its depth y or its height z."""
    s = (V0 - v) / PX
    if y is None:
        y = (s - z * np.cos(TILT)) / np.sin(TILT)
    return [(u - U0) / PX, y, (s - y * np.sin(TILT)) / np.cos(TILT)]


def sight(u, v, t):
    """Points along the line of sight through a pixel; t grows away from the viewer."""
    s = (V0 - v) / PX
    y = s * np.sin(TILT) + t * np.cos(TILT)
    z = s * np.cos(TILT) - t * np.sin(TILT)
    return np.stack(np.broadcast_arrays((u - U0) / PX, y, z), -1)


# Each visible stone: how far it runs back, its corners by depth (u, v, y), and by height (u, v, z).
TRACED = {
    "top left": (1.2, [(35, 430, -1.2), (295, 490, -1.42), (370, 545, -1.0), (300, 600, -1.2), (180, 640, -1.35), (150, 585, -1.42), (75, 555, -1.15)],
                 [(45, 330, 2.13), (240, 348, 2.2), (300, 308, 2.2)]),
    "its belly": (0.6, [(32, 430, -1.28), (62, 402, -1.3), (160, 412, -1.46), (172, 520, -1.5), (150, 556, -1.47), (82, 562, -1.25), (45, 505, -1.27)], []),
    "big middle": (1.1, [(450, 385, -1.6), (385, 520, -1.25), (470, 565, -1.58), (600, 500, -0.98), (695, 420, -0.35), (682, 490, -0.42)],
                   [(340, 350, 2.14), (650, 245, 2.2)]),
    "under it": (1.1, [(388, 500, -1.22), (470, 562, -1.54), (600, 505, -0.96), (660, 535, -0.62), (610, 608, -1.1), (510, 632, -1.45), (425, 640, -1.3), (400, 590, -1.25)], []),
    "top right": (0.9, [(720, 430, -0.7), (742, 437, -0.7), (790, 300, -0.78), (845, 390, -0.46), (900, 400, 0.15), (916, 250, 0.2)],
                  [(640, 205, 2.45), (700, 215, 2.45), (850, 185, 2.45), (890, 140, 2.45)]),
    "its foot": (0.6, [(745, 435, -0.62), (845, 388, -0.44), (882, 455, -0.12), (900, 395, 0.1), (850, 460, -0.35)], []),
    "slab": (0.5, [(180, 240, -0.12), (270, 242, -0.24)],
             [(195, 170, 2.4), (270, 180, 2.4), (360, 185, 2.4), (430, 148, 2.4), (480, 100, 2.4), (410, 87, 2.4), (310, 95, 2.4)]),
    "slab in front": (0.4, [(290, 236, -0.4), (400, 233, -0.42), (495, 205, -0.15)], [(275, 205, 2.36), (410, 205, 2.36), (495, 180, 2.36), (470, 170, 2.36)]),
    "small on top": (0.45, [(500, 152, 0.0), (548, 184, -0.1), (605, 162, 0.1), (622, 142, 0.25)], [(510, 112, 2.55), (585, 100, 2.55)]),
    "low left": (0.9, [(70, 745, -1.2), (155, 728, -1.4), (235, 850, -1.5), (240, 948, -1.45), (95, 942, -1.3), (75, 800, -1.2), (105, 668, -0.9), (270, 800, -1.2), (340, 938, -1.25), (330, 860, -1.1)], []),
    "mid left": (1.0, [(220, 650, -1.2), (310, 620, -1.35), (345, 690, -1.5), (390, 600, -0.95), (422, 650, -1.0), (405, 760, -1.15), (310, 842, -1.4), (280, 820, -1.35), (225, 700, -1.3), (330, 790, -1.5)], []),
    "foot": (0.9, [(365, 875, -1.55), (460, 875, -1.75), (545, 850, -1.6), (582, 930, -1.5), (490, 960, -1.75), (410, 956, -1.7), (355, 930, -1.5), (400, 808, -1.25), (520, 812, -1.25), (465, 905, -1.79)], []),
    "ledge": (0.9, [(440, 760, -1.45), (560, 800, -1.62), (600, 800, -1.6), (755, 715, -1.05), (572, 860, -1.5)],
              [(425, 690, 1.0), (540, 705, 1.0), (562, 713, 1.0), (748, 645, 1.0), (770, 575, 1.0), (650, 575, 1.0)]),
    "low right": (0.9, [(590, 870, -1.3), (600, 930, -1.35), (670, 944, -1.5), (780, 915, -1.1), (828, 855, -0.6), (846, 825, -0.4), (800, 690, -0.3)],
                  [(595, 800, 0.5), (665, 825, 0.5), (775, 735, 0.5)]),
    "right middle": (1.0, [(715, 550, -0.75), (790, 640, -0.85), (832, 662, -0.9), (862, 600, -0.6)], [(712, 500, 1.42), (820, 520, 1.42), (846, 490, 1.42), (810, 437, 1.42)]),
    "right low": (0.8, [(800, 685, -0.6), (870, 662, -0.5), (895, 590, 0.0), (938, 560, 0.5), (946, 690, 0.6), (912, 718, 0.3), (845, 790, -0.45), (820, 770, -0.55), (905, 480, 0.5)], []),
    "right back": (0.7, [(880, 445, 0.1), (905, 462, 0.4), (938, 540, 0.7), (895, 590, 0.1), (870, 520, 0.0), (905, 380, 0.5)], []),
}
rng = np.random.default_rng(11)
F = Field((-1.85, -2.0, -0.1), (1.85, 1.75, 2.95), VOX)
for back, by_depth, by_height in TRACED.values():
    front = np.array([corner(u, v, y=y) for u, v, y in by_depth] + [corner(u, v, z=z) for u, v, z in by_height])
    F.hull(np.concatenate([front, front * [0.94, 1, 0.97] + [0, back, 0]]), rng)
# The back and the left side are not in the picture: split blocks of the same kind.
for x0, x1, y0, y1, z0, z1 in [
    (-1.55, -0.75, -0.55, 0.55, -0.1, 1.25), (-1.50, -0.70, 0.40, 1.50, -0.1, 1.05), (-1.58, -0.80, -0.30, 0.80, 1.05, 2.05),
    (-1.35, -0.35, 0.60, 1.55, 0.95, 2.15), (-0.75, 0.35, 0.70, 1.62, -0.1, 1.15), (-0.45, 0.65, 0.60, 1.58, 1.05, 2.30),
    (0.25, 1.30, 0.70, 1.60, -0.1, 1.40), (0.55, 1.45, 0.45, 1.45, 1.25, 2.30),
]:
    c, h = np.array([x0 + x1, y0 + y1, z0 + z1]) / 2, np.array([x1 - x0, y1 - y0, z1 - z0]) / 2
    q = rng.normal(0, 1, (26, 3))
    q = np.clip(q / np.abs(q).max(1, keepdims=True) * rng.uniform(0.9, 1.25, (26, 3)), -1, 1)
    F.hull(c + h * q, rng)
s, P = F.window((-1.3, -0.85, -0.1), (1.05, 1.1, 2.2))   # solid heart, its top carries the moss between the stones
F.d[s] = np.minimum(F.d[s], np.maximum.reduce([np.abs(P[..., 0] + 0.18) - 1.0, np.abs(P[..., 1] - 0.2) - 0.92, P[..., 2] - 2.12 + 0.03 * noise(P, 0.4, 8)]))


def root(line, r0, r1):
    u, v = np.array(line, float).T
    p, ok = F.hit(u, v)
    F.tube((p - np.array([0, np.cos(TILT), -np.sin(TILT)]) * r0 * 0.3)[ok], r0, r1)


root([(600, 215), (650, 235), (680, 290), (688, 370), (655, 400), (645, 470)], 0.045, 0.012)
root([(690, 320), (725, 350), (770, 385)], 0.022, 0.009)
root([(688, 370), (715, 420), (735, 465)], 0.026, 0.009)
root([(700, 400), (704, 440), (710, 482)], 0.018, 0.008)
root([(412, 690), (405, 765), (355, 800), (340, 840), (272, 870)], 0.040, 0.012)
root([(408, 765), (430, 800)], 0.020, 0.009)
root([(420, 770), (470, 800)], 0.018, 0.008)
root([(345, 460), (375, 480), (410, 520)], 0.022, 0.008)
root([(352, 468), (385, 540)], 0.016, 0.008)
root([(175, 455), (188, 470), (205, 480)], 0.014, 0.008)

# Fallen leaves, where the picture has them.
F.leaves = F.hit(*np.array([(218, 262), (480, 232), (458, 273), (635, 632), (690, 598), (703, 622), (875, 558)], float).T)[0]

# Bare shape from the picture's viewpoint, next to the picture: check this before anything else.
U, V = np.meshgrid(np.arange(0, 960, 2.0), np.arange(0, 1000, 2.0))
p, ok = F.hit(U, V)
at = lambda q: map_coordinates(F.d, np.moveaxis((q - F.lo) / VOX, -1, 0), order=1, mode="nearest")
g = np.stack([at(p + k * VOX) - at(p - k * VOX) for k in np.eye(3)], -1)
g /= np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-9)
lit = np.where(ok, 60 + 170 * np.clip(g @ np.array([0.45, -0.45, 0.77]), 0, 1), 150)
both = np.concatenate([np.array(Image.open(__file__.replace("sculpt.py", "ref.png")).convert("RGB").resize((480, 500))),
                       np.repeat(lit[..., None], 3, -1).astype(np.uint8)], 1)
Image.fromarray(both).save(f"{OUT}/shape_check.png")
F.save("cliff")

rng = np.random.default_rng(5)
B = Field((-0.75, -0.65, -0.12), (0.75, 0.65, 0.75), 0.008)
q = rng.normal(0, 1, (22, 3))
q = q / np.linalg.norm(q, axis=1, keepdims=True) * rng.uniform(0.85, 1.1, (22, 1))
B.hull(q * [0.56, 0.44, 0.48] + [0, 0, 0.08], rng, seam=0)
B.save("boulder")
