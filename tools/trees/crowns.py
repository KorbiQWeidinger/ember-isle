"""Crowns built from many small painted sprays of leaves or needles, placed where the download has its foliage.

The sprays are drawn here, leaf by leaf, eight of them per tree. Light and dark come in at three scales: each leaf, each
spray (lighter on top) and the whole crown (darker inside and below, kept as a colour at each corner).
"""
import numpy as np
from PIL import Image, ImageDraw
from scipy.cluster.vq import kmeans2
from scipy.ndimage import distance_transform_edt

FINE = 3  # drawn this much larger
#         column, row of the eight sprays in the picture; the lower right corner is for the wood
CELLS = [(0, 0), (1, 0), (2, 0), (0, 1), (1, 1), (2, 1), (0, 2), (1, 2)]
CELL = 0.328  # of the picture's side


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def oak_leaf():
    """One half of an oak leaf from stem to point, (across, along): four round lobes."""
    t = np.linspace(0, 1, 40)
    wide = 0.34 * np.sin(np.pi * t**0.72) ** 0.8
    return np.stack([wide * (0.80 + 0.22 * np.cos(2 * np.pi * (t * 2.7 - 0.30))) + 0.012, t], -1)


def tones(color, rng):
    """A leaf's own shade of the tree's colour, some more yellow, some more red."""
    k = np.clip(rng.normal(), -1.8, 1.8) * 0.10
    return np.array(color, float) * [1 + 0.10 * k, 1 + k, 1 + 0.4 * k] * (1 + rng.normal() * 0.07)


def paint(draw, points, color, light):
    draw.polygon([tuple(p) for p in points], fill=tuple(np.clip(color * light, 0, 255).astype(int)) + (255,))


def leaf_spray(size, color, rng):
    """A round bunch of leaves seen from outside the crown."""
    s = size * FINE
    img = Image.new("RGBA", (s, s))
    draw = ImageDraw.Draw(img)
    half = oak_leaf()
    count = 150
    far = np.sqrt((np.arange(count) + 0.5) / count)[::-1]  # the outer leaves lie at the back
    lobes = 1 + 0.24 * np.sin(rng.integers(2, 5) * np.linspace(0, 2 * np.pi, 361) + rng.uniform(0, 6))
    for i, r in enumerate(far):
        a = i * 2.399963 + rng.normal() * 0.25
        reach = r * 0.345 * lobes[int(np.degrees(a) % 360)]
        at = np.array([0.5 + np.cos(a) * reach, 0.5 + np.sin(a) * reach * 0.92])
        # They hang, and those at the rim point outwards.
        d = np.array([np.cos(a), np.sin(a)]) * (0.10 + 0.75 * r**2) + rng.normal(size=2) * 0.36 + [0, 0.62]
        d /= np.linalg.norm(d)
        across = np.array([-d[1], d[0]])
        long = 0.132 * rng.uniform(0.8, 1.15) * (0.9 + 0.1 * r)
        squash = rng.uniform(0.6, 1.0)
        shape = lambda side: (at + ((half[:, 1:] - 0.45) * d + half[:, :1] * across * side * squash) * long) * s
        depth = 0.60 + 0.42 * (i / count) ** 0.8
        light = depth * (1.16 - 0.42 * (at[1] - 0.15) / 0.7)
        c = tones(color, rng)
        sunny = 1 if across[1] < 0 else -1
        shadow = [p + np.array([0.006, 0.013]) * s for p in np.concatenate([shape(1), shape(-1)[::-1]])]
        paint(draw, shadow, c, light * 0.62) if i > count * 0.25 else None
        paint(draw, np.concatenate([shape(sunny), [shape(sunny)[0]]]), c, light * 1.05)
        paint(draw, np.concatenate([shape(-sunny), [shape(-sunny)[0]]]), c, light * 0.91)
        rib = [tuple((at + (t - 0.45) * d * long) * s) for t in (-0.12, 0.92)]
        draw.line(rib, fill=tuple(np.clip(c * light * 1.16 + 6, 0, 255).astype(int)) + (255,), width=max(1, int(s * 0.0030)))
    return img.resize((size, size), Image.LANCZOS)


def needle_spray(size, color, rng):
    """A fir bough from above: it grows up the picture, its side twigs spread and carry needles on both sides."""
    s = size * FINE
    img = Image.new("RGBA", (s, s))
    draw = ImageDraw.Draw(img)
    twigs = [(np.array([0.5, 0.985]), np.array([0.5 + rng.normal() * 0.02, 0.05]), 1.0)]
    n = 11
    for k in range(n):
        t = (k + 0.4) / n
        for side in (-1, 1):
            root = twigs[0][0] * (1 - t) + twigs[0][1] * t + [0, rng.normal() * 0.012]
            long = 0.42 * (1 - t) ** 0.62 * np.clip(t * 5 + 0.45, 0, 1) * rng.uniform(0.86, 1.1)
            a = np.radians(rng.normal(47, 5))
            twigs.append((root, root + np.array([side * np.sin(a), -np.cos(a)]) * long, 0.86))
    strokes = []
    for root, tip, big in twigs[::-1]:
        d = tip - root
        long = np.linalg.norm(d)
        d = d / max(long, 1e-6)
        across = np.array([-d[1], d[0]])
        for j in range(int(long * 240)):
            t = j / (long * 240)
            for side in (-1, 1):
                a = np.radians(rng.normal(40, 9))
                e = d * np.cos(a) + across * side * np.sin(a)
                reach = 0.060 * big * (1 - 0.35 * t) * rng.uniform(0.8, 1.15)
                base = root + d * long * t
                strokes.append((base, base + e * reach, 0.52 + 0.66 * t**1.5 + rng.normal() * 0.08 + 0.07 * side))
        strokes.append((root, tip, None))
    for a, b, light in strokes:
        if light is None:
            draw.line([tuple(a * s), tuple(b * s)], fill=(74, 58, 40, 255), width=int(s * 0.0065))
            continue
        c = tones(color, rng) * np.clip(light, 0.4, 1.25)
        m = (a + b) / 2
        w = np.array([-(b - a)[1], (b - a)[0]])
        w = w / max(np.linalg.norm(w), 1e-6) * 0.0046
        draw.polygon([tuple(p * s) for p in (a - w * 0.6, m - w, b, m + w, a + w * 0.6)], fill=tuple(np.clip(c, 0, 255).astype(int)) + (255,))
    return img.resize((size, size), Image.LANCZOS)


def picture_of(kind, color, size, seed=5):
    """The eight sprays in one picture, and the colour of the nearest leaf under the clear parts."""
    rng = np.random.default_rng(seed)
    cell = int(CELL * size)
    out = np.zeros((size, size, 4), np.float32)
    for x, y in CELLS:
        spray = np.asarray((needle_spray if kind == "pine" else leaf_spray)(cell - 8, color, rng), np.float32)
        out[y * cell + 4 : y * cell + 4 + cell - 8, x * cell + 4 : x * cell + 4 + cell - 8] = spray
    # Resizing darkens half covered pixels.
    hole = distance_transform_edt(out[..., 3] < 200, return_indices=True, return_distances=False)
    out[..., :3] = out[hole[0], hole[1], :3]
    return out


def sites_of(p, count, rng):
    """Where the sprays go, and how deep in the crown each lies: 0 outside, 1 in its heart."""
    some = p[rng.choice(len(p), 60_000, replace=False)]
    at = kmeans2(some, count, iter=18, minit="++", seed=3)[0]
    at = at[np.isfinite(at).all(1)]
    low, high = np.percentile(some[:, 1], (2, 99))
    middle = np.array([np.median(some[:, 0]), low + 0.40 * (high - low), np.median(some[:, 2])])
    a, b = some - middle, at - middle
    ra, rb = np.linalg.norm(a, axis=1), np.linalg.norm(b, axis=1)
    same = (b / rb[:, None]) @ (a / ra[:, None]).T > 0.93
    beyond = (same & (ra[None] > rb[:, None] + 0.25)).sum(1) / np.maximum(same.sum(1), 1)
    return at, np.clip(beyond * 1.3, 0, 1), middle, low, high


def quad(at, right, up, cell, bow=None):
    """One spray: corners, uv, triangles. With bow it has a fold across its middle, pushed by that vector."""
    x, y = CELLS[cell]
    rows = (-1, 0, 1) if bow is not None else (-1, 1)
    p = [at + right * i + up * j + (bow if j == 0 and bow is not None else 0) for j in rows for i in (-1, 1)]
    uv = [((x + 0.5 + 0.485 * i) * CELL, (y + 0.5 - 0.485 * j) * CELL) for j in rows for i in (-1, 1)]
    f = [t for r in range(len(rows) - 1) for t in ((2 * r, 2 * r + 1, 2 * r + 3), (2 * r, 2 * r + 3, 2 * r + 2))]
    return p, uv, f


def oak_crown(p, count, big, seed=11):
    rng = np.random.default_rng(seed)
    at, deep, middle, low, high = sites_of(p, count, rng)
    P, N, UV, F, C = [], [], [], [], []
    for m, inside in zip(at, deep):
        out = unit(m - middle)
        face = unit(out + rng.normal(size=3) * 0.38)
        side = unit(np.cross([0, 1, 0.01], face))
        tint = 1 + rng.normal(size=3) * [0.03, 0.05, 0.03]
        # Broad masses of light and shade.
        mass = 1 + 0.16 * np.sin(m[0] * 1.3 + 1) * np.sin(m[1] * 1.7) + 0.12 * np.sin(m[2] * 1.5 + m[1] * 0.8)
        light = mass * (1.10 - 0.58 * inside) * (0.80 + 0.26 * np.clip((m[1] - low) / (high - low), 0, 1)) * (1 + rng.normal() * 0.05)
        for look in (face, side):
            right = unit(np.cross([0, 1, 0.01], look))
            up = np.cross(look, right)
            a = rng.normal() * 0.35
            right, up = right * np.cos(a) + up * np.sin(a), up * np.cos(a) - right * np.sin(a)
            half = big / 2 * rng.uniform(0.84, 1.16) * (rng.choice((-1, 1)) if look is face else 1)
            q, uv, f = quad(m, right * half, up * abs(half), int(rng.integers(8)))
            F += [tuple(i + len(P) for i in t) for t in f]
            for corner in q:
                # Round as a whole, with a bump for each spray.
                N.append(unit(unit((corner - middle) * [1, 0.85, 1] + [0, 0.6, 0]) + 0.55 * unit(corner - m + out * big * 0.45)))
                C.append(np.clip(light * tint, 0.15, 1.25))
            P += q
            UV += uv
    return pack(P, N, UV, F, C)


def pine_crown(p, count, big, curved, seed=11):
    """Boughs in tiers: each is a small roof of two sprays that slopes away from the trunk."""
    rng = np.random.default_rng(seed)
    at, _, middle, low, high = sites_of(p, count, rng)
    axis = lambda y: np.interp(y, levels, xs), lambda y: np.interp(y, levels, zs)
    levels = np.linspace(low, high, 14)
    some = p[rng.choice(len(p), 60_000, replace=False)]
    band = np.clip(np.digitize(some[:, 1], levels), 1, 13)
    xs, zs = (np.array([np.median(some[band == min(max(k, 1), 13), i]) if (band == min(max(k, 1), 13)).any() else 0 for k in range(14)]) for i in (0, 2))
    reach = np.array([np.percentile(np.hypot(some[band == min(max(k, 1), 13), 0] - xs[k], some[band == min(max(k, 1), 13), 2] - zs[k]), 93) if (band == min(max(k, 1), 13)).any() else 0.3 for k in range(14)])
    P, N, UV, F, C = [], [], [], [], []
    for m in at[at[:, 1] < high - 0.5]:
        high_up = np.clip((m[1] - low) / (high - low), 0, 1)
        centre = np.array([axis[0](m[1]), m[1], axis[1](m[1])])
        away = (m - centre) * [1, 0, 1]
        r = np.linalg.norm(away)
        share = np.clip(r / max(np.interp(m[1], levels, reach), 0.2), 0, 1.1)
        turn = rng.uniform(0, 2 * np.pi)
        away = unit(away) if r > 0.12 else np.array([np.cos(turn), 0, np.sin(turn)])
        away = unit(away + [rng.normal() * 0.16, 0, rng.normal() * 0.16])
        slope = 0.36 - 0.75 * high_up**2.2 + rng.normal() * 0.09  # hanging below, reaching up at the top
        along = unit(away * np.cos(slope) - np.array([0, np.sin(slope), 0]))
        side = unit(np.cross([0, 1, 0], along))
        top = np.cross(along, side)
        long = big * (1.06 - 0.42 * high_up) * rng.uniform(0.85, 1.15)
        if high_up > 0.72:  # near the top nothing hangs in the air beside the thin stem
            k = np.clip((high_up - 0.72) / 0.12, 0, 1)
            m = m * (1 - k) + (centre + along * long * 0.44) * k
        light = (0.50 + 0.58 * share**1.4) * (0.86 + 0.20 * high_up) * (1 + rng.normal() * 0.06)
        cell = int(rng.integers(8))
        for tilt in (-0.52, 0.52):
            right = side * np.cos(tilt) + top * np.sin(tilt)
            q, uv, f = quad(m, right * long * 0.5, along * long * 0.5, cell if tilt < 0 else (cell + 3) % 8, bow=top * long * 0.07 if curved else None)
            F += [tuple(i + len(P) for i in t) for t in f]
            for k, corner in enumerate(q):
                N.append(unit(away * 0.75 + top * 0.75 + unit(corner - m + top * 0.3) * 0.45))
                C.append(np.full(3, np.clip(light * ((0.74, 1.0, 1.14) if curved else (0.78, 1.1))[k // 2], 0.15, 1.25)))
            P += q
            UV += uv
    # The young shoot at the very top, and what stands around it.
    for down, wide in ((0, 0.36), (0.4, 0.40), (0.8, 0.60), (1.25, 0.75)):
        for a in range(3):
            turn = a * np.pi / 3 + down
            right = np.array([np.cos(turn), 0, np.sin(turn)])
            tall = big * 0.62
            q, uv, f = quad(np.array([xs[-1], high + tall * (-0.12 - down), zs[-1]]), right * tall * wide * 0.8, np.array([0, tall / 2, 0]), a)
            F += [tuple(i + len(P) for i in t) for t in f]
            N += [unit(np.array([0, 0.9, 0]) + right * np.sign((c - q[0]) @ right - 0.01)) for c in q]
            C += [np.full(3, 0.80 - 0.2 * down)] * 4
            P += q
            UV += uv
    return pack(P, N, UV, F, C)


def pack(P, N, UV, F, C):
    return dict(p=np.array(P, np.float32), n=np.array(N, np.float32), uv=np.array(UV, np.float32), f=np.array(F), c=np.array(C, np.float32))


def points_of(mesh, picture, count, seed=2):
    """A cloud of coloured points on the sprays, for the pictures of the whole tree."""
    rng = np.random.default_rng(seed)
    p, f = mesh["p"], mesh["f"]
    area = np.linalg.norm(np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]), axis=1)
    t = f[rng.choice(len(f), count, p=area / area.sum())]
    w = rng.dirichlet((1, 1, 1), count).astype(np.float32)[:, :, None]
    mix = lambda v: (v[t] * w).sum(1)
    uv = (mix(mesh["uv"]) * picture.shape[0]).astype(int)
    texel = picture[uv[:, 1], uv[:, 0]]
    keep = texel[:, 3] > 128
    # The corner colours are linear, the picture is not.
    return mix(p)[keep], (texel[:, :3] * mix(mesh["c"]) ** (1 / 2.2))[keep]
