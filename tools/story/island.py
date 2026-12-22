"""Draws the map of the island for the guide: a height field, lit from the north-west like a printed relief map.

    pip install numpy pillow scipy
    python3 tools/story/island.py public/story/island.webp

Winter covers everything but the south, where the village is. Places are given as (x, y) from 0 to 1,
the same numbers as `places` in src/story/content.js.
"""
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, zoom
from scipy.spatial import cKDTree

W, H = 1200, 1350
rng = np.random.default_rng(12)
Y, X = np.mgrid[0:H, 0:W].astype(np.float32)
X /= W
Y /= H
A = H / W  # so that distances are the same both ways


def noise(cells, octaves=5, ridged=False):
    total = np.zeros((H, W), np.float32)
    size, gain = 1.0, 0.0
    for _ in range(octaves):
        n = int(cells) + 3
        g = zoom(rng.random((int(n * A) + 3, n)).astype(np.float32), (H / (n * A - 1), W / (n - 1)), order=3)[:H, :W]
        g = np.pad(g, ((0, H - g.shape[0]), (0, W - g.shape[1])), "edge")
        total += size * ((1 - np.abs(2 * g - 1)) ** 2 if ridged else g)
        gain += size
        size *= 0.4 if ridged else 0.5
        cells *= 2
    return total / gain


def near(x, y, r):
    return np.exp(-(((X - x) ** 2 + ((Y - y) * A) ** 2) / r**2))


def smooth(v, a, b):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# --- the land -------------------------------------------------------------------------
wx = X + (noise(4) - 0.5) * 0.24
wy = Y + (noise(4) - 0.5) * 0.24
r = np.sqrt(((wx - 0.5) / 0.46) ** 2 + ((wy - 0.505) / 0.425) ** 2)
land = 1 - r - 0.5 * near(0.1, 0.23, 0.2) - 0.16 * near(0.95, 0.88, 0.16) + 0.08 * near(0.5, 0.9, 0.12)
ridges = noise(5, 5, ridged=True)
hills = noise(9, 6)
high = (
    0.95 * near(0.54, 0.14, 0.15)  # the mountain with the witch's hall
    + 1.0 * near(0.74, 0.27, 0.13)  # the white peak
    + 0.55 * near(0.8, 0.44, 0.13)
    + 0.6 * near(0.78, 0.61, 0.1)  # above the fire caves
    + 0.35 * near(0.44, 0.3, 0.14)
)
coast = smooth(land, 0, 0.16)
height = coast * (0.10 + 0.16 * hills + high * (0.25 + 0.95 * ridges))
lake = near(0.3, 0.45, 0.075) + 0.6 * near(0.36, 0.48, 0.05)
height -= coast * 0.16 * smooth(lake, 0.35, 0.8)
is_land = land > 0

# --- its colours ----------------------------------------------------------------------
c = lambda h: np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
mix = lambda a, b, t: a + (b - a) * t[..., None]
img = np.ones((H, W, 3), np.float32) * c("#b98f52")
img = mix(img, c("#8c7a3f") * np.ones_like(img), smooth(noise(14, 4), 0.42, 0.62))
img = mix(img, c("#7d6650") * np.ones_like(img), smooth(height, 0.34, 0.5))
warm = 1 - smooth(np.sqrt((X - 0.5) ** 2 + ((Y - 0.885) * A) ** 2) + (noise(9, 4) - 0.5) * 0.14, 0.13, 0.19)  # what the last crystal keeps
snow = mix(np.ones_like(img) * c("#c4d2da"), np.ones_like(img) * c("#f1f4f3"), smooth(height + 0.25 * noise(20, 3), 0.25, 0.65))
rock = smooth(gaussian_filter(np.hypot(*np.gradient(height)), 1.0) * W / 100, 0.075, 0.17)
snow = mix(snow, np.ones_like(img) * c("#7e8c98"), rock * 0.75)
img = mix(img, snow, 1 - warm)

# fire caves: old lava between the rocks
veins = smooth(noise(26, 3, ridged=True), 0.70, 0.84) * smooth(near(0.74, 0.625, 0.075), 0.3, 0.7)
img = mix(img, np.ones_like(img) * c("#43353a"), smooth(near(0.74, 0.625, 0.07), 0.35, 0.8) * 0.8)
img = mix(img, np.ones_like(img) * c("#e8622a"), veins)

# light
relief = gaussian_filter(height, 0.8) * 150
gy, gx = np.gradient(relief)
n = 1 / np.sqrt(gx**2 + gy**2 + 1)
light = np.clip((0.55 * gx + 0.55 * gy + 0.75) * n, 0, 1.25)
img *= (0.40 + 0.66 * light)[..., None]
img = mix(img, img * c("#cfe0f2"), (1 - warm) * smooth(0.75 - light, 0, 0.6))

# --- the sea --------------------------------------------------------------------------
depth = smooth(-land, 0, 0.42)
sea = mix(np.ones_like(img) * c("#5d8a99"), np.ones_like(img) * c("#25465a"), depth)
sea *= (0.94 + 0.1 * noise(30, 3))[..., None]
# In the north-west it is frozen: floes with dark cracks between them.
pts = rng.random((420, 2)) * [0.62, 0.62] - 0.03
jx = X + (noise(22, 3) - 0.5) * 0.02
jy = Y + (noise(22, 3) - 0.5) * 0.02
d, _ = cKDTree(pts * [1, A]).query(np.stack([jx, jy * A], -1).reshape(-1, 2), k=2)
crack = (d[:, 1] - d[:, 0]).reshape(H, W)
frozen = smooth(1.05 - np.hypot(X / 0.52, Y / 0.5) + (noise(7, 4) - 0.5) * 0.3, 0, 0.12)
floe = smooth(crack, 0.0015 + 0.012 * (1 - frozen), 0.005 + 0.012 * (1 - frozen)) * frozen
ice = mix(np.ones_like(img) * c("#a9c8d4"), np.ones_like(img) * c("#e6f0f2"), noise(16, 4))
sea = mix(sea, ice, floe * 0.95)
for k in range(1, 5):  # lines along the coast, as on old charts
    at = 0.022 * k
    sea = mix(sea, sea * 1.28 + 0.03, np.exp(-(((-land - at) / 0.0028) ** 2)) * (0.5 - 0.09 * k) * (1 - floe))
water = np.where(is_land, 0, 1).astype(np.float32)
img = mix(img, sea, gaussian_filter(water, 0.7))
tarn = smooth(lake, 0.62, 0.72) * coast
img = mix(img, mix(np.ones_like(img) * c("#9cc3d1"), np.ones_like(img) * c("#dcebee"), noise(24, 3)), tarn)
img = mix(img, img * 0.45, np.exp(-((land / 0.006) ** 2)) * 0.75)

out = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))

# --- trees and buildings --------------------------------------------------------------
S = 2
big = out.resize((W * S, H * S), Image.LANCZOS)
shade = Image.new("L", big.size, 0)
sd = ImageDraw.Draw(shade)
woods = noise(11, 4)
trees = []
for _ in range(60000):
    x, y = rng.random(2)
    i, j = int(y * H), int(x * W)
    if land[i, j] < 0.05 or height[i, j] > 0.36 or tarn[i, j] > 0.05 or lake[i, j] > 0.55 or veins[i, j] > 0.1:
        continue
    pine = np.exp(-(((x - 0.27) / 0.15) ** 2 + ((y - 0.66) / 0.12) ** 2))
    if rng.random() > max(pine * 1.3, 0.8 * smooth(woods[i, j], 0.52, 0.66)) or np.hypot(x - 0.5, (y - 0.86) * A) < 0.032:
        continue
    if abs(x - (0.5 + 0.02 * np.sin(y * 40))) < 0.012 and 0.66 < y < 0.86:
        continue
    trees.append((y, x, pine))
trees = sorted(trees[:3600])
for y, x, _ in trees:
    px, py = x * W * S, y * H * S
    sd.ellipse([px - 3, py - 4, px + 17, py + 5], fill=120)
big = Image.composite(Image.new("RGB", big.size, (24, 30, 44)), big, shade.filter(ImageFilter.GaussianBlur(2)))
d = ImageDraw.Draw(big)
for y, x, pine in trees:
    px, py, s = x * W * S, y * H * S, 9 + rng.random() * 5
    w = warm[int(y * H), int(x * W)]
    if w > 0.5 and rng.random() < 0.75:
        col = [(214, 150, 52), (196, 104, 44), (222, 176, 78), (170, 72, 38)][rng.integers(4)]
        d.ellipse([px - s * 0.8, py - s * 1.5, px + s * 0.8, py + s * 0.1], fill=tuple(int(v * 0.72) for v in col))
        d.ellipse([px - s * 0.75, py - s * 1.5, px + s * 0.4, py - s * 0.3], fill=col)
    else:
        dark = np.array([52, 74, 58]) if w > 0.5 else np.array([58, 80, 86])
        d.polygon([(px, py - s * 2.4), (px + s * 0.8, py), (px - s * 0.8, py)], fill=tuple(dark))
        lit = np.array([96, 120, 74]) if w > 0.5 else np.array([214, 226, 230])
        d.polygon([(px, py - s * 2.4), (px - s * 0.05, py - s * 0.3), (px - s * 0.7, py - s * 0.1)], fill=tuple(lit))


def house(x, y, s, roof=(150, 88, 46)):
    x, y = x * W * S, y * H * S
    d.polygon([(x - s, y), (x + s, y), (x + s, y - s * 0.8), (x - s, y - s * 0.8)], fill=(92, 70, 54))
    d.polygon([(x - s * 1.25, y - s * 0.7), (x - s * 0.7, y - s * 1.7), (x + s * 0.7, y - s * 1.7), (x + s * 1.25, y - s * 0.7)], fill=roof)
    d.polygon([(x - s * 1.25, y - s * 0.7), (x - s * 0.7, y - s * 1.7), (x - s * 0.1, y - s * 1.7), (x - s * 0.3, y - s * 0.7)], fill=tuple(int(v * 1.25) for v in roof))
    d.rectangle([x - s * 0.2, y - s * 0.5, x + s * 0.25, y], fill=(255, 196, 92))


for x, y, s in [(0.462, 0.892, 15), (0.492, 0.903, 13), (0.528, 0.897, 15), (0.546, 0.88, 12), (0.45, 0.872, 11)]:
    house(x, y, s)
# The temple: broken columns in the lake.
for k in range(6):
    x, y = (0.285 + 0.013 * k) * W * S, (0.462 + 0.004 * (k % 2)) * H * S
    h = [34, 46, 22, 50, 40, 18][k]
    d.rectangle([x - 5, y - h, x + 5, y], fill=(122, 128, 124))
    d.rectangle([x - 5, y - h, x - 1, y], fill=(196, 202, 196))
out = big.resize((W, H), Image.LANCZOS)

# The glow of the last crystal
glow = Image.fromarray((np.clip(near(0.5, 0.86, 0.035)[..., None] * np.array([255, 150, 60]) * 0.8, 0, 255)).astype(np.uint8))
out = ImageChops.screen(out, glow)
out.save(sys.argv[1], quality=84, method=6)
