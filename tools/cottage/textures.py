"""Draws the cottage's textures (no photos, no downloads): tileable wood, stone,
plaster and thatch with normal maps, a cut-out sheet (straw fringe, leaves, moss,
grass, flowers, log ends) and the glowing lattice window.

  python3 textures.py <out dir>
"""
import math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = sys.argv[1] if len(sys.argv) > 1 else "out/textures"
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)


def noise(n, fx, fy, octaves=4, gain=0.5, seed=0):
    """Tileable value noise in 0..1; fx, fy are cells across the tile."""
    r = np.random.default_rng(seed)
    out, amp, tot = np.zeros((n, n), np.float32), 1.0, 0.0
    for _ in range(octaves):
        g = r.random((fy, fx)).astype(np.float32)
        def axis(cells):
            t = np.arange(n) * cells / n
            i = t.astype(int)
            f = t - i
            return i % cells, (i + 1) % cells, (f * f * (3 - 2 * f)).astype(np.float32)
        x0, x1, u = axis(fx)
        y0, y1, v = axis(fy)
        v = v[:, None]
        a = g[y0][:, x0] * (1 - u) + g[y0][:, x1] * u
        b = g[y1][:, x0] * (1 - u) + g[y1][:, x1] * u
        out += amp * (a * (1 - v) + b * v)
        tot += amp
        amp *= gain
        fx, fy = min(fx * 2, n // 2), min(fy * 2, n // 2)
    out /= tot
    return (out - out.min()) / (out.max() - out.min())


def lerp(a, b, t):
    return a + (b - a) * t


def ramp(t, stops):
    t = np.clip(t, 0, 1)
    xs = [s[0] for s in stops]
    return np.stack([np.interp(t, xs, [s[1][c] for s in stops]) for c in range(3)], -1).astype(np.float32)


def cracks(n, cells, width, seed, warp=0.03):
    """Distance to the borders of a tileable Voronoi pattern: 1 on a crack, 0 away from it."""
    r = np.random.default_rng(seed)
    p = (np.stack(np.meshgrid(np.arange(cells), np.arange(cells)), -1) + r.random((cells, cells, 2))) / cells
    p = p.reshape(-1, 2)
    p = np.concatenate([p + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)])
    from scipy.spatial import cKDTree
    y, x = np.mgrid[0:n, 0:n] / n
    x = x + (noise(n, 8, 8, 4, seed=seed + 1) - 0.5) * warp * 2
    y = y + (noise(n, 8, 8, 4, seed=seed + 2) - 0.5) * warp * 2
    d, _ = cKDTree(p).query(np.stack([x, y], -1).reshape(-1, 2), k=2, workers=4)
    e = (d[:, 1] - d[:, 0]).reshape(n, n)
    return np.clip(1 - e / width, 0, 1).astype(np.float32)


def normal_map(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    v = np.stack([-dx, dy, np.ones_like(h)], -1)   # OpenGL, +Y up
    v /= np.linalg.norm(v, axis=-1, keepdims=True)
    return v * 0.5 + 0.5


def save(name, a):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, name + ".png"))


def rgb(*c):
    return tuple(x / 255 for x in c)


def wood(n=1024):
    # Grain runs along U.
    warp = ((noise(n, 3, 5, 3, seed=1) - 0.5) * 90).astype(int)
    fine = noise(n, 6, 170, 3, 0.6, seed=2)
    mid = noise(n, 3, 34, 3, 0.55, seed=3)
    rows = (np.arange(n)[:, None] + warp) % n
    cols = np.arange(n)[None, :]
    fine, mid = fine[rows, cols], mid[rows, cols]
    split = noise(n, 4, 60, 2, seed=5)[rows, cols]
    split = np.clip((split - 0.76) / 0.12, 0, 1)
    h = 0.5 * mid + 0.4 * fine - 0.7 * split
    t = 0.55 * mid + 0.45 * fine
    c = ramp(t, [(0.15, rgb(78, 58, 45)), (0.45, rgb(122, 93, 72)), (0.7, rgb(148, 116, 92)), (0.95, rgb(172, 140, 113))])
    c *= (1 - 0.6 * split)[..., None]
    c *= (0.86 + 0.28 * noise(n, 4, 4, 3, seed=6))[..., None]
    save("wood_color", c)
    save("wood_normal", normal_map(h, 5))


def stone(n=1024):
    big, mid, fine = noise(n, 5, 5, 5, seed=11), noise(n, 18, 18, 4, seed=12), noise(n, 110, 110, 2, seed=13)
    pits = np.clip((noise(n, 60, 60, 2, seed=14) - 0.72) / 0.15, 0, 1)
    crack = cracks(n, 5, 0.012, 15, 0.05) * np.clip((noise(n, 6, 6, 2, seed=16) - 0.5) * 6, 0, 1)
    h = 0.9 * big + 0.45 * mid + 0.12 * fine - 0.25 * pits - 0.4 * crack
    c = ramp(0.55 * big + 0.3 * mid + 0.15 * fine,
             [(0.2, rgb(92, 92, 86)), (0.5, rgb(134, 132, 123)), (0.8, rgb(170, 166, 153))])
    lichen = np.clip((noise(n, 14, 14, 4, 0.6, seed=17) - 0.62) / 0.1, 0, 1)[..., None]
    c = lerp(c, np.array(rgb(168, 166, 138), np.float32), lichen * 0.35)
    c *= (1 - 0.3 * pits - 0.5 * crack)[..., None]
    save("stone_color", c)
    save("stone_normal", normal_map(h, 9))


def plaster(n=1024):
    big, mid, fine = noise(n, 4, 4, 5, seed=21), noise(n, 16, 16, 4, seed=22), noise(n, 120, 120, 2, seed=23)
    crack = cracks(n, 4, 0.012, 24, 0.07) * np.clip((noise(n, 5, 5, 2, seed=25) - 0.52) * 8, 0, 1)
    chip = np.clip((noise(n, 7, 7, 5, 0.6, seed=26) - 0.7) / 0.025, 0, 1)
    h = 0.5 * big + 0.35 * mid + 0.1 * fine - 0.5 * crack - 0.3 * chip
    c = ramp(0.6 * big + 0.4 * mid, [(0.2, rgb(172, 154, 125)), (0.5, rgb(204, 188, 158)), (0.8, rgb(226, 212, 184))])
    c = lerp(c, np.array(rgb(160, 137, 106), np.float32), chip[..., None] * 0.6)
    c *= (0.95 + 0.1 * fine)[..., None]
    c *= (1 - 0.62 * crack)[..., None]
    save("plaster_color", c)
    save("plaster_normal", normal_map(h, 7))


def strand(h, c, x0, y0, x1, y1, w, z, col, wrap=True):
    """Paints one round straw stem from (x0,y0) to (x1,y1); keeps whichever stem is higher."""
    n = h.shape[0]
    pad = w + 1
    xa, xb = int(min(x0, x1) - pad), int(max(x0, x1) + pad) + 1
    ya, yb = int(min(y0, y1) - pad), int(max(y0, y1) + pad) + 1
    yy, xx = np.mgrid[ya:yb, xa:xb].astype(np.float32)
    dx, dy = x1 - x0, y1 - y0
    t = np.clip(((xx - x0) * dx + (yy - y0) * dy) / (dx * dx + dy * dy), 0, 1)
    d = np.hypot(xx - x0 - t * dx, yy - y0 - t * dy) / (w * (1 - 0.45 * t))
    prof = np.sqrt(np.clip(1 - d * d, 0, 1))
    zz = z + 0.35 * prof
    H, W = h.shape
    if wrap:
        iy, ix = yy.astype(int) % H, xx.astype(int) % W
        ok = d < 1
    else:
        iy, ix = np.clip(yy.astype(int), 0, H - 1), np.clip(xx.astype(int), 0, W - 1)
        ok = (d < 1) & (yy >= 0) & (yy < H) & (xx >= 0) & (xx < W)
    ok &= zz > h[iy, ix]
    iy, ix = iy[ok], ix[ok]
    h[iy, ix] = zz[ok]
    c[iy, ix] = np.asarray(col) * (0.62 + 0.42 * prof[ok])[:, None] * (0.86 + 0.2 * t[ok])[:, None]


STRAW = np.array([rgb(216, 178, 132), rgb(198, 158, 112), rgb(230, 196, 152), rgb(178, 138, 98), rgb(150, 113, 78), rgb(208, 172, 132)])


def straw_colour():
    return STRAW[rng.integers(len(STRAW))] * rng.uniform(0.86, 1.1)


def thatch(n=1024):
    # Stems run down V (image y grows down the slope).
    h, c = np.zeros((n, n), np.float32), np.zeros((n, n, 3), np.float32)
    c[:] = rgb(92, 66, 40)
    for i in range(5200):
        x, y = rng.uniform(0, n, 2)
        ln, lean = rng.uniform(130, 330), rng.normal(0, 0.09)
        strand(h, c, x, y, x + lean * ln, y + ln, rng.uniform(2.6, 5), i / 5200, straw_colour() * (0.7 + 0.32 * i / 5200))
    # Shallow dents only: the slope itself carries the big shapes.
    save("thatch_color", c)
    save("thatch_normal", normal_map(h, 2.2))


def bleed(im):
    """Spread edge colours under the transparent area so mipmaps do not get dark halos."""
    a = im.getchannel("A")
    base = im.convert("RGB")
    out = Image.new("RGB", im.size)
    for r in (32, 12, 5, 2):
        k = a.filter(ImageFilter.GaussianBlur(r))
        pm = Image.composite(base, Image.new("RGB", im.size), a).filter(ImageFilter.GaussianBlur(r))
        ka = np.asarray(k, np.float32)[..., None] / 255
        col = np.asarray(pm, np.float32) / np.maximum(ka, 1e-3)
        out = Image.composite(Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)), out, k.point(lambda v: 255 if v > 3 else 0))
    out.paste(base, mask=a)
    out.putalpha(a)
    return out


def leaf(size, lobes, seed):
    r = np.random.default_rng(seed)
    S = size * 4
    im = Image.new("RGBA", (S, S))
    d = ImageDraw.Draw(im)
    cx, cy = S / 2, S * 0.6
    tips = [(-205, 0.55), (-150, 0.92), (-90, 1.0), (-30, 0.92), (25, 0.55)]
    pts = []
    for i, (a, l) in enumerate(tips):
        l *= S * 0.5 * r.uniform(0.92, 1.05)
        for da, k in ((-19, 0.66), (-17, 0.80), (-9, 0.76), (0, 1), (9, 0.76), (17, 0.80), (19, 0.66)):
            t = math.radians(a + da)
            pts.append((cx + math.cos(t) * l * k, cy + math.sin(t) * l * k))
        if i < len(tips) - 1:
            t = math.radians((a + tips[i + 1][0]) / 2)
            pts.append((cx + math.cos(t) * S * lobes, cy + math.sin(t) * S * lobes))
    d.polygon(pts, fill=(226, 214, 200, 255))
    d.line([(cx, cy), (cx + S * 0.03, S * 0.97)], fill=(190, 160, 130, 255), width=S // 40)
    for a, l in tips:
        t = math.radians(a)
        d.line([(cx, cy), (cx + math.cos(t) * l * S * 0.42, cy + math.sin(t) * l * S * 0.42)], fill=(172, 150, 128, 255), width=S // 70)
    return im.resize((size, size), Image.LANCZOS)


def cards():
    """1024 sheet. Rows 0-255 and 256-511: straw fringe hanging down.
    Rows 512-767: leaf, leaf, moss, grass. Rows 768-1023: flowers, log end, cut straw, fern moss."""
    sheet = Image.new("RGBA", (1024, 1024))
    for k in range(2):
        h, c = np.zeros((256, 1024), np.float32), np.zeros((256, 1024, 3), np.float32)
        N = 760
        for i in range(N):
            x = rng.uniform(4, 1020)
            ln, lean = 256 * (0.35 + 0.6 * rng.beta(2.2, 1.7)), rng.normal(0, 0.16)
            x1 = min(max(x + lean * ln, 5), 1019)
            strand(h, c, x, 0, x1, ln, rng.uniform(2.6, 4.8), 0.01 + i / N, straw_colour() * (0.72 + 0.3 * i / N), wrap=False)
        a = (h > 0).astype(np.float32)
        im = Image.fromarray((np.clip(np.dstack([c, a]), 0, 1) * 255).astype(np.uint8))
        sheet.paste(im, (0, 256 * k))
    sheet.paste(leaf(256, 0.25, 1), (0, 512))
    sheet.paste(leaf(256, 0.22, 2), (256, 512))

    def tuft(kind, seed):
        r = np.random.default_rng(seed)
        im = Image.new("RGBA", (512, 512))
        d = ImageDraw.Draw(im)
        if kind == "moss":
            for i in range(2600):
                a, q = r.uniform(0, 6.283), r.uniform(0, 1) ** 0.6
                edge = 0.78 + 0.16 * math.sin(3 * a + seed) + 0.1 * math.sin(7 * a + 2)
                x, y = 256 + math.cos(a) * q * 236 * edge, 256 + math.sin(a) * q * 236 * edge
                v = (0.55 + 0.45 * i / 2600) * r.uniform(0.8, 1.15)
                s = r.uniform(4, 10)
                b = r.uniform(0, 6.283)
                d.line([(x, y), (x + math.cos(b) * s * 1.8, y + math.sin(b) * s * 1.8)],
                       fill=(int(158 * v), int(164 * v), int(74 * v), 255), width=int(s * 0.8))
        if kind == "grass":
            for i in range(60):
                x, v = 256 + r.normal(0, 55), r.uniform(0.65, 1.1)
                tx, ty = x + r.normal(0, 90), r.uniform(20, 330)
                mx, my = x + (tx - x) * 0.3, (512 + ty) / 2
                w = r.uniform(5, 9)
                d.polygon([(x - w, 512), (mx - w * 0.7, my), (tx, ty), (mx + w * 0.7, my), (x + w, 512)],
                          fill=(int(112 * v), int(128 * v), int(58 * v), 255))
        if kind == "flowers":
            for i in range(130):
                v = r.uniform(0.6, 1.1)
                a = r.uniform(math.pi, 2 * math.pi)
                l = r.uniform(120, 330)
                x, y = 256 + math.cos(a) * l * 0.72, 500 + math.sin(a) * l
                d.line([(256 + r.normal(0, 30), 512), (x, y)], fill=(int(82 * v), int(98 * v), int(44 * v), 255), width=5)
                d.ellipse([x - 22, y - 10, x + 22, y + 10], fill=(int(98 * v), int(118 * v), int(50 * v), 255))
            for i in range(75):
                a, l = r.uniform(math.pi * 1.03, 1.97 * math.pi), r.uniform(230, 400)
                x, y = 256 + math.cos(a) * l * 0.6, 505 + math.sin(a) * l
                col = [(214, 92, 40), (232, 150, 48), (196, 62, 40)][r.integers(3)]
                for p in range(6):
                    t = p * 1.047
                    px, py = x + math.cos(t) * 10, y + math.sin(t) * 10
                    d.ellipse([px - 9, py - 9, px + 9, py + 9], fill=(*col, 255))
                d.ellipse([x - 5, y - 5, x + 5, y + 5], fill=(120, 60, 24, 255))
        return im.resize((256, 256), Image.LANCZOS)

    sheet.paste(tuft("moss", 3), (512, 512))
    sheet.paste(tuft("grass", 4), (768, 512))
    sheet.paste(tuft("flowers", 5), (0, 768))
    # Log end: rings, radial splits, bark rim. Fills its cell, the mesh cuts the shape.
    y, x = np.mgrid[0:256, 0:256] / 128 - 1
    x, y = x + (noise(256, 4, 4, 3, seed=31) - 0.5) * 0.12, y + (noise(256, 4, 4, 3, seed=32) - 0.5) * 0.12
    r_, a = np.hypot(x, y), np.arctan2(y, x)
    ring = 0.5 + 0.5 * np.sin(r_ * 60)
    ray = np.clip(np.sin(a * 9 + 3 * noise(256, 6, 6, 3, seed=33)) - 0.93, 0, 1) * 12 * (r_ > 0.12)
    c = lerp(np.array(rgb(214, 166, 112)), np.array(rgb(178, 122, 74)), (ring * 0.6 + 0.4 * noise(256, 30, 30, 2, seed=34))[..., None])
    c = c * (1 - 0.5 * np.clip(ray, 0, 1))[..., None]
    sheet.paste(Image.fromarray((np.clip(np.dstack([c, np.ones((256, 256))]), 0, 1) * 255).astype(np.uint8)), (256, 768))
    # Cut straw ends, seen along the stems.
    im = Image.new("RGBA", (512, 512), (70, 48, 28, 255))
    d = ImageDraw.Draw(im)
    for i in range(2600):
        px, py, s = rng.uniform(0, 512), rng.uniform(0, 512), rng.uniform(5, 9)
        q = straw_colour() * (0.6 + 0.4 * i / 2600) * 255
        d.ellipse([px - s, py - s, px + s, py + s], fill=(*[int(min(v, 255)) for v in q], 255))
        d.ellipse([px - s * 0.4, py - s * 0.4, px + s * 0.4, py + s * 0.4], fill=(*[int(v * 0.5) for v in q], 255))
    sheet.paste(im.resize((256, 256), Image.LANCZOS), (512, 768))
    sheet.paste(tuft("moss", 9), (768, 768))
    bleed(sheet).save(os.path.join(OUT, "cards.png"))


def window(w=256, h=512):
    """One casement: warm uneven glass behind a diamond lattice."""
    S = 2
    y, x = np.mgrid[0:h, 0:w]
    u, v = x / w, y / h
    glow = np.exp(-(((u - 0.5) / 0.55) ** 2 + ((v - 0.58) / 0.42) ** 2))
    n = np.asarray(Image.fromarray((noise(512, 7, 7, 4, seed=41) * 255).astype(np.uint8)).resize((w, h)), np.float32) / 255
    g = np.clip(0.25 + 0.6 * glow + 0.35 * (n - 0.5), 0, 1)
    c = ramp(g, [(0.1, rgb(150, 66, 16)), (0.45, rgb(232, 138, 42)), (0.75, rgb(255, 196, 98)), (1, rgb(255, 236, 178))])
    im = Image.fromarray((c * 255).astype(np.uint8)).resize((w * S, h * S))
    mask = Image.new("L", im.size)
    d = ImageDraw.Draw(mask)
    W, H = im.size
    step = W / 2.5
    k = 1.45
    for i in range(-12, 14):
        for s in (1, -1):
            x0 = i * step + W / 2
            d.line([(x0, 0), (x0 + s * H / k, H)], fill=255, width=17)
    d.rectangle([0, 0, W - 1, H - 1], outline=255, width=14)
    mask = mask.resize((w, h), Image.LANCZOS)
    im = im.resize((w, h), Image.LANCZOS)
    Image.composite(Image.new("RGB", (w, h), (0, 0, 0)), im, mask).save(os.path.join(OUT, "window_emissive.png"))
    Image.composite(Image.new("RGB", (w, h), (44, 34, 28)), im.point(lambda p: int(p * 0.55)), mask).save(os.path.join(OUT, "window_color.png"))


for f in (wood, stone, plaster, thatch, cards, window):
    f()
