"""Draws four fallen leaves (maple, oak, beech, birch) with lobes, veins and withered spots.

  python leaves.py folder        writes folder/leaves.npz: one 512 px picture each of colour, cover (alpha) and height

No download had leaves flat enough to photograph, so these are drawn. The same leaves lie in the baked litter (bake.py)
and as single leaves in the game (plants.py).
"""
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter

SIZE = 1024  # drawn at twice the size

# Right half of each outline from tip to stalk, in leaf lengths; the left half is its mirror image. Then the main veins.
MAPLE = [(0, 1.0), (0.05, 0.86), (0.13, 0.84), (0.10, 0.70), (0.13, 0.60), (0.24, 0.72), (0.27, 0.66), (0.42, 0.74), (0.39, 0.62), (0.50, 0.58), (0.40, 0.50),
         (0.38, 0.43), (0.27, 0.40), (0.36, 0.36), (0.47, 0.37), (0.45, 0.31), (0.52, 0.25), (0.40, 0.24), (0.30, 0.18), (0.16, 0.20), (0.05, 0.17), (0, 0.18)]
OAK = [(0, 1.0), (0.07, 0.97), (0.10, 0.90), (0.06, 0.84), (0.09, 0.80), (0.20, 0.82), (0.24, 0.75), (0.19, 0.69), (0.10, 0.67), (0.12, 0.62), (0.27, 0.63), (0.31, 0.55),
       (0.25, 0.49), (0.12, 0.49), (0.12, 0.44), (0.23, 0.42), (0.24, 0.35), (0.17, 0.31), (0.08, 0.32), (0.08, 0.27), (0.14, 0.23), (0.11, 0.18), (0.03, 0.15), (0, 0.13)]


def oval(wide, belly, teeth, depth):
    t = np.linspace(0, 1, teeth * 2 + 1)
    w = wide * np.sin(np.pi * t**belly) ** 0.85 * (1 - 0.25 * (1 - t))
    w = w * (1 - depth * (np.arange(len(t)) % 2))
    return [(float(x), float(1 - 0.85 * k)) for x, k in zip(w, t)]


LEAVES = [
    dict(outline=MAPLE, veins=[(0, 0.96), (0.40, 0.70), (0.48, 0.27)], base=(0, 0.19), inner=(196, 104, 44), outer=(142, 48, 26)),
    dict(outline=OAK, round=16, veins=[(0, 0.97)], base=(0, 0.13), side=[(0.21, 0.78), (0.28, 0.58), (0.21, 0.38), (0.11, 0.21)], inner=(150, 98, 52), outer=(112, 66, 36)),
    dict(outline=oval(0.27, 0.95, 22, 0.05), veins=[(0, 0.97)], base=(0, 0.15), side=8, inner=(196, 138, 56), outer=(150, 84, 34)),
    dict(outline=oval(0.31, 1.25, 13, 0.13), veins=[(0, 0.97)], base=(0, 0.15), side=6, inner=(204, 162, 72), outer=(170, 112, 44)),
]


def noise(rng, size, blur):
    n = gaussian_filter(rng.standard_normal((size, size)), blur, mode="wrap")
    return n / n.std()


def draw(leaf, seed):
    rng = np.random.default_rng(seed)
    S = SIZE
    px = lambda p: (S * (0.5 + p[0] * 0.92), S * (0.98 - p[1] * 0.95))
    half = leaf["outline"]
    # A leaf is never quite the same on both sides.
    left = [(-x * 0.94, y * 0.985 + 0.004) for x, y in half[1:-1]][::-1]
    mask = Image.new("L", (S, S))
    ImageDraw.Draw(mask).polygon([px(p) for p in half + left], fill=255)
    mask = np.asarray(mask.filter(ImageFilter.GaussianBlur(leaf.get("round", 3)))).astype(np.float32) / 255
    mask = gaussian_filter((mask > 0.5).astype(np.float32), 2)
    blade = mask > 0.5

    lines = Image.new("L", (S, S))
    pen = ImageDraw.Draw(lines)
    base = np.array(leaf["base"], float)

    def vein(a, b, width, value=255):
        a, b = np.array(a, float), np.array(b, float)
        bend = np.array([-(b - a)[1], (b - a)[0]]) * 0.08 * np.sign(b[0])  # the middle one stays straight
        t = np.linspace(0, 1, 14)[:, None]
        path = a * (1 - t) + b * t + bend * 4 * t * (1 - t)
        for i in range(13):
            pen.line([px(path[i]), px(path[i + 1])], fill=value, width=max(1, round(width * (1 - 0.7 * i / 13))))
        return path

    mains = [v for v in leaf["veins"]] + [(-x * 0.94, y) for x, y in leaf["veins"] if x]
    for tip in mains:
        path = vein(base, tip, 11)
        way = np.array(tip) - base
        side = np.array([way[1], -way[0]])
        if leaf.get("side") is None:  # maple: short veins off each of the main ones
            for k in np.linspace(0.3, 0.88, 6):
                at = path[int(k * 13)]
                for s in (-1, 1):
                    vein(at, at + way * 0.16 + side * s * 0.17 * (1.15 - k), 4, 170)
    side = leaf.get("side")
    if isinstance(side, int):
        for k in range(side):
            y = 0.2 + 0.68 * k / (side - 1)
            reach = np.interp(1 - (y + 0.1), [1 - p[1] for p in half], [p[0] for p in half])
            for s in (-1, 1):
                vein((0, y), (s * reach * 0.95, y + 0.10 + 0.03 * (s > 0)), 5, 190)
    elif side:
        for x, y in side:
            for s in (-1, 1):
                vein((0, y - 0.13), (s * x, y), 6, 200)
                vein((0, y - 0.06), (s * x * 0.55, y + 0.05), 3, 130)
    veins = gaussian_filter(np.asarray(lines).astype(np.float32) / 255, 1.6) * blade
    stalk = Image.new("L", (S, S))
    ImageDraw.Draw(stalk).line([px((0, base[1] + 0.01)), px((0.012, 0.09)), px((0.03, 0.0))], fill=255, width=13)
    stalk = np.asarray(stalk) > 127

    inside = gaussian_filter(blade.astype(np.float32), 45)
    edge = np.clip((0.93 - inside) * 2.0 + 0.22 * noise(rng, S, 24), 0, 1)
    c = np.array(leaf["inner"], np.float32) * (1 - edge[..., None]) + np.array(leaf["outer"], np.float32) * edge[..., None]
    c *= (1 + 0.10 * noise(rng, S, 9) + 0.05 * noise(rng, S, 2))[..., None]
    fine = np.abs(noise(rng, S, 5))  # the net of the smallest veins
    c *= (0.93 + 0.10 * np.exp(-fine * 6))[..., None]
    c += veins[..., None] * np.array([52, 44, 26], np.float32)
    spots = np.clip(noise(rng, S, 7) - 2.1, 0, 1) + 0.8 * np.clip(noise(rng, S, 18) - 2.0, 0, 1)
    c = c * (1 - 0.6 * np.clip(spots, 0, 1)[..., None]) + np.array([58, 34, 20]) * 0.6 * np.clip(spots, 0, 1)[..., None]
    c[stalk & ~blade] = (112, 68, 38)

    # Curled up at the rim, sunken along the veins.
    yy, xx = np.mgrid[0:S, 0:S] / S - 0.5
    height = 0.10 * np.clip(1 - inside, 0, 1) * 2 + 0.05 * np.sin(xx * 7 + seed) * np.cos(yy * 6) - 0.018 * gaussian_filter(veins, 5) + 0.006 * noise(rng, S, 14)
    cover = np.maximum(mask, stalk * 1.0)
    small = lambda a: a.reshape(S // 2, 2, S // 2, 2, -1).mean((1, 3)).squeeze()
    return np.clip(small(c), 0, 255), small(cover), small(height)


if __name__ == "__main__":
    made = [draw(leaf, 11 + i) for i, leaf in enumerate(LEAVES)]
    np.savez(f"{sys.argv[1]}/leaves.npz", color=np.stack([m[0] for m in made]).astype(np.uint8), cover=np.stack([m[1] for m in made]).astype(np.float32), height=np.stack([m[2] for m in made]).astype(np.float32))
