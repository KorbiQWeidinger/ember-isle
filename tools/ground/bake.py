"""Bakes the tileable ground: photographs of the ground from straight above, made of many small things that lie on it.

  python bake.py folder grass|moss|path|litter      writes folder/tile_<name>.npz (colour, normal, height)
  python bake.py folder pack public/ground/         puts them into the .webp files of the game

Everything is a cloud of coloured points (points.py, leaves.py, or made below) that is dropped onto the tile turned, scaled
and flattened. For each pixel the highest point wins. What reaches over one border comes in again at the opposite one, so
the tile repeats without a seam. There is no light in the colours, only the dark of the gaps between things.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

METRES = {"grass": 2.4, "moss": 1.6, "path": 2.4, "litter": 2.4}  # must match src/terrain.js
S = 2048  # photographed at twice the size of the texture
FOLDER = sys.argv[1]


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def noise(rng, blur, size=S):
    """Tileable, about -2..2. blur in pixels, or a pair for noise that is drawn out in one direction."""
    f = np.fft.fft2(rng.standard_normal((size, size)))
    by, bx = blur if isinstance(blur, tuple) else (blur, blur)
    y, x = np.meshgrid(np.fft.fftfreq(size), np.fft.fftfreq(size), indexing="ij")
    n = np.real(np.fft.ifft2(f * np.exp(-2 * np.pi**2 * ((x * bx) ** 2 + (y * by) ** 2))))
    return ((n - n.mean()) / n.std()).astype(np.float32)


class Cloud:
    def __init__(self, P, N, C):
        self.P, self.N, self.C = P.astype(np.float32), unit(N.astype(np.float32)), C.astype(np.float32)

    def pick(self, mask, count=None, rng=None):
        i = np.nonzero(mask)[0]
        if count and len(i) > count:
            i = rng.choice(i, count, replace=False)
        return Cloud(self.P[i], self.N[i], self.C[i])


def load(name):
    d = np.load(f"{FOLDER}/{name}.npz")
    return Cloud(d["P"], d["N"], d["C"])


class Tile:
    def __init__(self, metres, height, colour):
        self.m = metres
        self.h = height.astype(np.float32)
        gy, gx = np.gradient(np.pad(self.h, 1, mode="wrap"), metres / S)
        self.n = unit(np.stack([-gx, np.ones_like(gx), -gy], -1)[1:-1, 1:-1]).astype(np.float32)
        self.c = colour.astype(np.float32)

    def drop(self, cloud, x, z, turn, size, y=0.0, flat=1.0, tint=(1, 1, 1), tilt=0.0):
        """y: height of the cloud's zero in metres over what already lies there. flat: how much of its height is left."""
        P, N = cloud.P, cloud.N
        if tilt:
            c, s = np.cos(tilt), np.sin(tilt)
            R = np.array([[1, 0, 0], [0, c, -s], [0, s, c]], np.float32)
            P, N = P @ R.T, N @ R.T
        c, s = np.cos(turn), np.sin(turn)
        px = ((P[:, 0] * c + P[:, 2] * s) * size + x) * (S / self.m)
        pz = ((P[:, 2] * c - P[:, 0] * s) * size + z) * (S / self.m)
        ground = self.h[int(z / self.m * S) % S, int(x / self.m * S) % S]
        h = P[:, 1] * size * flat + y + ground
        k = np.floor(pz).astype(np.int64) % S * S + np.floor(px).astype(np.int64) % S
        order = np.lexsort((h, k))
        k = k[order]
        top = order[np.r_[k[1:] != k[:-1], True]]
        k = np.r_[k[:-1][k[1:] != k[:-1]], k[-1:]]
        higher = h[top] > self.h.reshape(-1)[k]
        k, top = k[higher], top[higher]
        self.h.reshape(-1)[k] = h[top]
        n = N[top]
        n = np.stack([n[:, 0] * c + n[:, 2] * s, np.abs(n[:, 1]) / max(flat, 0.2), n[:, 2] * c - n[:, 0] * s], -1)
        self.n.reshape(-1, 3)[k] = unit(n)
        self.c.reshape(-1, 3)[k] = cloud.C[top] * np.array(tint, np.float32)

    def finish(self, name, gaps=0.75, relief=1.0):
        """Darkens the gaps, scales down and saves."""
        lie = lambda b: gaussian_filter(self.h, b * S / self.m, mode="wrap")
        near, wide = self.h - lie(0.008), self.h - lie(0.035)
        shade = 1 - gaps * np.clip(-near / 0.014, 0, 1) * 0.55 - gaps * np.clip(-wide / 0.03, 0, 1) * 0.6
        shade *= 1 + 0.18 * np.clip(wide / 0.02, 0, 1)
        colour = np.clip(self.c * np.clip(shade, 0.18, 1.3)[..., None], 0, 255)
        half = lambda a: a.reshape(S // 2, 2, S // 2, 2, -1).mean((1, 3))
        n = self.n.copy()
        n[..., 1] /= relief
        h = half(self.h)[..., 0]
        lo, hi = np.percentile(h, (1, 99.5))
        out = dict(colour=half(colour).astype(np.uint8), normal=unit(half(unit(n))).astype(np.float32), height=np.clip((h - lo) / (hi - lo), 0, 1).astype(np.float32))
        np.savez(f"{FOLDER}/tile_{name}.npz", **out)
        # A picture to look at: 2 x 2 tiles, lit from the left.
        light = np.clip((out["normal"] * unit(np.array([-0.62, 0.62, 0.4]))).sum(-1, keepdims=True), 0, 1)
        view = np.clip(out["colour"] * (0.45 + 0.85 * light), 0, 255).astype(np.uint8)
        Image.fromarray(np.tile(view, (2, 2, 1))).resize((1536, 1536), Image.LANCZOS).save(f"{FOLDER}/tile_{name}.jpg", quality=88)
        print(name, "mean colour", out["colour"].reshape(-1, 3).mean(0).round(), "height", h.min().round(3), h.max().round(3))


# --- small things ------------------------------------------------------------------------


WISPS = 48


def straw():
    """The dry grass clump, cut into thin wedges of a few blades each: wider ones would show as fans from above."""
    g = load("grass")
    g.P[:, 1] -= g.P[:, 1].min()
    a = np.arctan2(g.P[:, 2], g.P[:, 0])
    r = np.hypot(g.P[:, 0], g.P[:, 2])
    out = []
    rng = np.random.default_rng(4)
    for k in range(WISPS):
        mid = -np.pi + k * 2 * np.pi / WISPS
        away = np.abs((a - mid + np.pi) % (2 * np.pi) - np.pi)
        s = g.pick((away * r < 0.035 + 0.02 * np.sin(r * 23 + k)) & (r > 0.2 + 0.1 * (k % 4)) & (g.P[:, 1] < 0.75), 60_000, rng)
        c, t = np.cos(mid), np.sin(mid)
        s.P = np.stack([s.P[:, 0] * c + s.P[:, 2] * t - 0.55, s.P[:, 1], s.P[:, 2] * c - s.P[:, 0] * t], -1)
        s.N = np.stack([s.N[:, 0] * c + s.N[:, 2] * t, s.N[:, 1], s.N[:, 2] * c - s.N[:, 0] * t], -1)
        # Grey-gold in the download; only its light and dark are used, the colour comes with the tint.
        s.C = np.clip((s.C @ np.array([0.3, 0.6, 0.1], np.float32) / 128) ** 1.25, 0.12, 1.7)[:, None] * np.array([150, 150, 150], np.float32)
        out.append(s)
    return out


def stones():
    """The four mossy rocks and the monolith as pebbles: grey-brown, a little of their moss left."""
    out = []
    r = load("rocks")
    for part in split(r.P):
        out.append(r.pick(part))
    out.append(load("monolith"))
    for s in out:
        s.P = s.P - (s.P.max(0) + s.P.min(0)) / 2
        s.P /= np.abs(s.P[:, [0, 2]]).max() * 2  # one metre across
        light = s.C @ np.array([0.3, 0.5, 0.2], np.float32)
        light = light / light.mean()
        s.C = np.clip(light, 0.35, 1.7)[:, None] * np.array([124, 116, 106], np.float32)
        s.P[:, 1] *= 0.75
    return out


def split(P):
    """The rocks stand apart from each other seen from above."""
    from scipy.ndimage import binary_erosion, label

    q = ((P[:, [0, 2]] + 1) * 200).astype(int)
    seen = np.zeros((401, 401), bool)
    seen[q[:, 0], q[:, 1]] = True
    core, n = label(binary_erosion(seen, iterations=9))
    near = distance_transform_edt(core == 0, return_indices=True, return_distances=False)
    whole = core[near[0], near[1]]
    mine = whole[q[:, 0], q[:, 1]]
    return [mine == k for k in range(1, n + 1) if (mine == k).sum() > 50_000]


def leaf_clouds():
    d = np.load(f"{FOLDER}/leaves.npz")
    out = []
    for c, a, h in zip(d["color"], d["cover"], d["height"]):
        rng = np.random.default_rng(3)
        for bend in (0.12, -0.10):
            yx = rng.random((420_000, 2)) * 511
            keep = a[yx[:, 0].astype(int), yx[:, 1].astype(int)] > 0.5
            yx = yx[keep]
            at = lambda img: map_coordinates(img, yx.T, order=1)
            x, z = yx[:, 1] / 511 - 0.5, yx[:, 0] / 511 - 0.5
            hh = h + bend * ((np.mgrid[0:512, 0:512][1] / 511 - 0.5) ** 2 * 2.4)
            gz, gx = np.gradient(hh, 1 / 511)
            P = np.stack([x, at(hh), z], -1)
            N = np.stack([-at(gx), np.ones(len(x)), -at(gz)], -1)
            out.append(Cloud(P, N, np.stack([at(c[..., k].astype(np.float32)) for k in range(3)], -1)))
    return out


def twig(rng, length=0.22, thick=0.004):
    """A thin crooked stick with one or two side shoots."""
    lines = []
    walk = np.cumsum(np.r_[[[0, 0]], np.stack([np.full(11, length / 11), rng.normal(0, length * 0.018, 11)], -1)], 0)
    lines.append((walk, thick))
    for _ in range(rng.integers(1, 3)):
        i = rng.integers(3, 9)
        a = rng.choice([-1, 1]) * rng.uniform(0.5, 0.9)
        d = np.linspace(0, length * rng.uniform(0.2, 0.4), 5)[:, None]
        lines.append((walk[i] + d * [np.cos(a), np.sin(a)], thick * 0.6))
    P, N, C = [], [], []
    for path, r in lines:
        n = 26_000
        t = rng.random(n) * (len(path) - 1.001)
        i = t.astype(int)
        f = (t - i)[:, None]
        mid = path[i] * (1 - f) + path[i + 1] * f
        way = unit(path[i + 1] - path[i])
        across = np.stack([-way[:, 1], way[:, 0]], -1)
        a = rng.random(n) * np.pi
        rr = r * (1 - 0.5 * t / len(path)) * (1 + 0.15 * np.sin(t * 9))
        side = np.cos(a)[:, None] * across
        P.append(np.stack([mid[:, 0] + side[:, 0] * rr, np.sin(a) * rr + r, mid[:, 1] + side[:, 1] * rr], -1))
        N.append(np.stack([side[:, 0], np.sin(a), side[:, 1]], -1))
        bark = 0.75 + 0.25 * np.sin(t * 40 + np.sin(a * 9) * 2) * rng.random(n)
        C.append(bark[:, None] * np.array([104, 78, 56]))
    c = Cloud(np.concatenate(P), np.concatenate(N), np.concatenate(C))
    c.P[:, 0] -= length / 2
    return c


def earth(rng, metres, colour, rough=1.0):
    """Crumbly soil: height and colour."""
    m = S / metres  # pixels per metre
    h = 0.010 * noise(rng, 0.10 * m) + 0.0045 * noise(rng, 0.03 * m) * rough + 0.0022 * noise(rng, 0.010 * m) * rough + 0.0010 * noise(rng, 0.004 * m) * rough
    crumbs = np.maximum(noise(rng, 0.0055 * m) - 0.7, 0)
    h += 0.0035 * crumbs * rough
    tone = 1 + 0.10 * noise(rng, 0.14 * m) + 0.08 * noise(rng, 0.02 * m) + 0.07 * noise(rng, 0.004 * m) + 0.10 * crumbs
    warm = 0.06 * noise(rng, 0.18 * m)
    c = np.array(colour, np.float32) * tone[..., None] * np.stack([1 + warm, np.ones_like(warm), 1 - warm], -1)
    return h, c


# Tints of single blades of grass, over a grey of 150: rust, ochre, straw, a little olive.
BLADES = np.array([[1.02, 0.60, 0.29], [1.22, 0.80, 0.36], [1.32, 0.98, 0.52], [1.44, 1.14, 0.68], [0.84, 0.76, 0.38], [0.86, 0.48, 0.25]])


def grass():
    rng = np.random.default_rng(21)
    m = METRES["grass"]
    t = Tile(m, *earth(rng, m, (78, 58, 40)))
    slices = straw()
    lay = noise(rng, 0.30 * S / m) * 1.1  # the way it lies, changing slowly
    kind = noise(rng, 0.16 * S / m)
    for layer, (n, size, y, dark) in enumerate([(5200, 0.30, -0.004, 0.62), (5200, 0.26, 0.002, 0.85), (3600, 0.21, 0.006, 1.05)]):
        for x, z in rng.random((n, 2)) * m:
            i, j = int(z / m * S), int(x / m * S)
            a = lay[i, j] * 1.6 + rng.normal(0, 0.75)
            k = np.clip(kind[i, j] * 0.9 + 1.6 + rng.normal(0, 0.8), 0, 3)
            tint = BLADES[int(k)] if rng.random() > 0.12 else BLADES[4 + int(rng.random() * 2)]
            t.drop(slices[rng.integers(WISPS)], x, z, a, size * rng.uniform(0.8, 1.25), y=y, flat=0.16, tint=tint * dark * rng.uniform(0.85, 1.12))
    leaves = leaf_clouds()
    for x, z in rng.random((16, 2)) * m:
        t.drop(leaves[rng.integers(8)], x, z, rng.random() * 6.3, rng.uniform(0.05, 0.08), y=0.004, tint=np.full(3, rng.uniform(0.6, 0.85)), tilt=rng.normal(0, 0.15))
    t.finish("grass", gaps=0.85, relief=0.8)


def moss():
    """Cushions: pieces of the mossy tops of the rocks, each pressed into a low dome."""
    rng = np.random.default_rng(5)
    m = METRES["moss"]
    t = Tile(m, *earth(rng, m, (62, 52, 34)))
    r = load("rocks")
    up = unit(r.N)[:, 1] > 0.45
    green = (r.C[:, 1] - np.maximum(r.C[:, 0], r.C[:, 2]) > 6) & up
    p = r.P
    cell = np.floor(p[:, [0, 2]] / 0.05).astype(int)
    # Places where almost everything around is moss.
    spots = []
    for x, z in rng.uniform(-0.9, 0.9, (900, 2)):
        near = (np.abs(p[:, 0] - x) < 0.17) & (np.abs(p[:, 2] - z) < 0.17) & up
        if near.sum() > 20_000 and green[near].mean() > 0.80:
            spots.append((x, z, near))
        if len(spots) == 26:
            break
    print(len(spots), "mossy places")
    cushions = []
    for x, z, near in spots:
        c = r.pick(near & green)
        q = c.P - np.array([x, 0, z], np.float32)
        d = np.hypot(q[:, 0], q[:, 2]) / 0.17
        a = np.arctan2(q[:, 2], q[:, 0])
        d = d * (1 + 0.13 * np.sin(a * 3 + x * 40) + 0.08 * np.sin(a * 5 + z * 40) + 0.05 * np.sin(a * 11))
        keep = d < 0.98
        A = np.c_[q[:, 0], q[:, 2], q[:, 0] ** 2, q[:, 2] ** 2, q[:, 0] * q[:, 2], np.ones(len(q))]
        smooth = A @ np.linalg.lstsq(A, q[:, 1], rcond=None)[0]
        dome = np.sqrt(np.clip(1 - d**2, 0, 1))
        q[:, 1] = (q[:, 1] - smooth) * 0.7 + 0.075 * dome
        n = c.N.copy()
        n[:, [0, 2]] = n[:, [0, 2]] * 0.7 + 0.55 * (q[:, [0, 2]] / 0.17) * d[:, None] ** 2
        light = c.C @ np.array([0.3, 0.6, 0.1], np.float32)
        light = np.clip(light / np.median(light), 0.25, 2.2)
        # From bright green to the olive and ochre of late autumn.
        w = np.clip((light - 0.5) / 1.3, 0, 1)[:, None]
        col = (np.array([52, 50, 18]) * (1 - w) + np.array([176, 150, 58]) * w) * (0.7 + 0.3 * light[:, None])
        cushions.append(Cloud(q[keep], n[keep], col[keep]))
    for n, size, y in [(150, 0.95, -0.012), (190, 0.70, -0.004), (150, 0.48, 0.0)]:
        for x, z in rng.random((n, 2)) * m:
            tint = np.array([[1, 1, 1], [1.12, 1.0, 0.8], [0.84, 0.95, 0.95], [1.2, 0.95, 0.75]])[rng.integers(4)] * rng.uniform(0.85, 1.12)
            t.drop(cushions[rng.integers(len(cushions))], x, z, rng.random() * 6.3, size * rng.uniform(0.75, 1.2), y=y - t.h[int(z / m * S), int(x / m * S)] * 0.75, tint=tint)
    slices = straw()
    for x, z in rng.random((120, 2)) * m:
        t.drop(slices[rng.integers(WISPS)], x, z, rng.random() * 6.3, 0.14, y=0.004, flat=0.2, tint=BLADES[rng.integers(4)] * 0.9)
    t.finish("moss", gaps=0.8)


def pebbles(t, rng, count, small, big, shapes, sunk=0.3, warm=0.0):
    m = t.m
    for x, z in rng.random((count, 2)) * m:
        size = small * (big / small) ** (rng.random() ** 2.2)
        s = shapes[rng.integers(len(shapes))]
        s = s.pick(np.ones(len(s.P), bool), int(max(6000, 1.4e8 * size**2 * (S / 2048) ** 2)), rng)
        tone = rng.uniform(0.72, 1.2) * np.array([1 + warm + rng.normal(0, 0.05), 1, 1 - warm + rng.normal(0, 0.05)])
        t.drop(s, x, z, rng.random() * 6.3, size, y=size * (0.18 - sunk * rng.random()), tint=tone, tilt=rng.choice([0, 0.4, 3.0]))


def path():
    rng = np.random.default_rng(8)
    m = METRES["path"]
    h, c = earth(rng, m, (112, 88, 66), rough=0.8)
    # Trodden flat, with shallow hollows that are a little darker and damper.
    hollow = noise(rng, 0.13 * S / m)
    h -= 0.010 * np.clip(hollow, 0, 1.5)
    c *= (1 - 0.13 * np.clip(hollow, 0, 1.5))[..., None]
    t = Tile(m, h, c)
    shapes = stones()
    pebbles(t, rng, 3200, 0.006, 0.016, shapes, sunk=0.35, warm=0.06)
    pebbles(t, rng, 420, 0.016, 0.045, shapes, sunk=0.42, warm=0.03)
    pebbles(t, rng, 46, 0.045, 0.095, shapes, sunk=0.5, warm=0.02)
    slices = straw()
    for x, z in rng.random((150, 2)) * m:
        t.drop(slices[rng.integers(WISPS)], x, z, rng.random() * 6.3, rng.uniform(0.06, 0.12), y=-0.002, flat=0.1, tint=BLADES[rng.integers(4)] * 0.8)
    leaves = leaf_clouds()
    for x, z in rng.random((9, 2)) * m:
        t.drop(leaves[rng.integers(8)], x, z, rng.random() * 6.3, rng.uniform(0.045, 0.07), y=0.002, flat=0.5, tint=np.full(3, rng.uniform(0.45, 0.7)))
    t.finish("path", gaps=0.6)


def litter():
    rng = np.random.default_rng(13)
    m = METRES["litter"]
    t = Tile(m, *earth(rng, m, (66, 50, 36), rough=1.3))
    pebbles(t, rng, 300, 0.008, 0.03, stones(), sunk=0.3)
    leaves = leaf_clouds()
    slices = straw()
    for n, dark, y in [(560, 0.52, 0.0), (400, 0.74, 0.004), (210, 1.0, 0.008)]:
        for x, z in rng.random((n, 2)) * m:
            k = rng.choice(4, p=[0.24, 0.32, 0.26, 0.18]) * 2 + rng.integers(2)
            v = rng.uniform(0.75, 1.2) * dark
            wither = rng.uniform(0.0, 0.6)  # towards brown
            tint = np.array([1 - 0.1 * wither, 1 - 0.05 * wither, 1 + 0.2 * wither]) * v
            t.drop(leaves[k], x, z, rng.random() * 6.3, rng.uniform(0.12, 0.185), y=y - 0.3 * max(0, t.h[int(z / m * S), int(x / m * S)]), flat=0.8, tint=tint, tilt=rng.normal(0, 0.22))
        for x, z in rng.random((5, 2)) * m:
            t.drop(twig(rng, rng.uniform(0.10, 0.30), rng.uniform(0.0022, 0.0045)), x, z, rng.random() * 6.3, 1.0, y=0.004, tint=np.full(3, 0.6 + 0.5 * dark))
        for x, z in rng.random((12, 2)) * m:
            t.drop(slices[rng.integers(WISPS)], x, z, rng.random() * 6.3, rng.uniform(0.12, 0.2), y=0.002, flat=0.14, tint=BLADES[rng.integers(4)] * (0.4 + 0.5 * dark))
    t.finish("litter", gaps=0.8, relief=0.9)


def painted(c, reach):
    """Like brush strokes: every pixel takes the mean of the calmest of the four squares around it (Kuwahara's filter)."""
    from scipy.ndimage import uniform_filter

    size = reach + 1
    light = c @ np.array([0.3, 0.6, 0.1], np.float32)
    best, out = np.full(light.shape, np.inf), np.zeros_like(c)
    mean = np.dstack([uniform_filter(c[..., k], size, mode="wrap") for k in range(c.shape[2])])
    spread = uniform_filter(light**2, size, mode="wrap") - uniform_filter(light, size, mode="wrap") ** 2
    for dy in (-reach // 2, reach // 2):
        for dx in (-reach // 2, reach // 2):
            s = np.roll(spread, (dy, dx), (0, 1))
            calmer = s < best
            best = np.where(calmer, s, best)
            out[calmer] = np.roll(mean, (dy, dx), (0, 1))[calmer]
    return out


def pack(out):
    """Colours with the height in the alpha channel; the slopes of two tiles share one picture; four leaves on a sheet."""
    out = Path(out)
    # How much of the light and dark of the photograph stays, so that the ground is calm from eye height.
    calm = {"grass": (0.36, 0.95), "moss": (0.6, 1.0), "path": (0.85, 1.05), "litter": (0.74, 1.12)}
    slopes = {}
    for name, (contrast, light) in calm.items():
        d = np.load(f"{FOLDER}/tile_{name}.npz")
        # The strokes follow the leaves and stones, the grain of the photograph goes.
        c = painted(d["colour"].astype(np.float32), {"litter": 5, "path": 9}.get(name, 7))
        # Broad patches even out, or one would see the tile repeat.
        broad = gaussian_filter(c, (70, 70, 0), mode="wrap")
        c = (c.mean((0, 1)) + 0.25 * (broad - c.mean((0, 1))) + contrast * (c - broad)) * light
        # Never quite clear: browsers lose the colour of clear pixels.
        h = 90 + 165 * d["height"]
        Image.fromarray(np.dstack([c, h]).clip(0, 255).round().astype(np.uint8)).save(out / f"{name}.webp", quality=76, alpha_quality=60, method=6, exact=True)
        n = d["normal"].reshape(512, 2, 512, 2, 3).mean((1, 3))
        # The picture runs down towards +z, its second slope counts upwards.
        slopes[name] = np.stack([n[..., 0], -n[..., 2]], -1) * 127 + 128
    # Both slopes of one tile side by side in red and green, the other tile's in blue and alpha.
    for a, b in (("grass", "moss"), ("path", "litter")):
        n = np.dstack([slopes[a], slopes[b]]).clip(0, 255).round().astype(np.uint8)
        Image.fromarray(n).save(out / f"{a}_{b}_slope.webp", quality=88, alpha_quality=80, method=6, exact=True)
    d = np.load(f"{FOLDER}/leaves.npz")
    leaf = lambda i: Image.fromarray(np.dstack([d["color"][i], d["cover"][i] * 255]).clip(0, 255).astype(np.uint8)).resize((256, 256), Image.LANCZOS)
    sheet = Image.new("RGBA", (512, 512))
    for i in range(4):
        sheet.paste(leaf(i), (i % 2 * 256, i // 2 * 256))
    sheet.save(out / "leaves.webp", quality=82, method=6, exact=True)


if __name__ == "__main__":
    globals()[sys.argv[2]](*sys.argv[3:])
