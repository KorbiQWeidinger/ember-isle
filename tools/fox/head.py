"""The fox's head, sculpted as a distance field from landmarks measured in the concept art.

The three foxes on the two concept sheets show the head from three angles. Fitting one symmetric
set of landmarks (nose, eyes and lid corners, ears, mouth, chin) to all three gives their real
positions, to 1.3 px on the standing fox. Units here are millimetres in the head's own frame:
x = sideways (the field is symmetric), f = forward, z = up.

    python head.py <work dir> [voxel in mm]     writes head.npz (skin) and nose.npz
"""
import sys
import numpy as np

BALL = np.array([38.5, 29., 25.])      # eyeball, a third larger than measured: a game fox needs readable eyes
BALL_R = 24.
GAZE = np.array([.43, .90, .0]); GAZE /= np.linalg.norm(GAZE)
EAR_IN, EAR_OUT, EAR_TIP = np.array([40., -50, 118]), np.array([114., -78, 78]), np.array([124., -74, 216])


def ln(v):
    return np.sqrt((v * v).sum(-1))


def ell(p, c, r, axis=None):
    """Ellipsoid; axis (optional) is the direction its second radius points in."""
    q = p - np.asarray(c, np.float32)
    if axis is not None:
        a = np.asarray(axis, float); a /= np.linalg.norm(a)
        s = np.cross(a, [0, 0, 1.]); s /= np.linalg.norm(s)
        q = q @ np.stack([s, a, np.cross(s, a)], 1).astype(np.float32)
    r = np.asarray(r, np.float32)
    k0, k1 = ln(q / r), ln(q / (r * r))
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def cap(p, a, b, ra, rb, squash=None, thin=1.0):
    """Tapered capsule; squash is a direction in which it is flattened to `thin`."""
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    ab = b - a
    q = p - a
    t = np.clip(q @ ab / (ab @ ab), 0, 1)
    d = q - t[..., None] * ab
    if squash is not None:
        n = np.asarray(squash, np.float32); n = n / np.linalg.norm(n)
        d = d + (d @ n)[..., None] * n * (1 / thin - 1)
        return (ln(d) - (ra + (rb - ra) * t)) * thin
    return ln(d) - (ra + (rb - ra) * t)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * .25


def smax(a, b, k):
    return -smin(-a, -b, k)


def eye_frame():
    out = np.cross(GAZE, [0, 0, 1.]); out /= np.linalg.norm(out)       # towards the ear
    return out, np.cross(out, GAZE)


def lid_opening(p):
    """Negative inside the almond between the lids, in millimetres on the eyeball."""
    out, up = eye_frame()
    q = p - BALL.astype(np.float32)
    g = np.maximum(q @ GAZE, 1e-3)
    a, b = np.degrees(np.arctan2(q @ out, g)), np.degrees(np.arctan2(q @ up, np.hypot(q @ out, g)))
    a0, b0, a1, b1 = -51., -17., 52., 12.            # inner (tear duct) and outer corner
    t = np.clip((a - a0) / (a1 - a0), 0, 1)
    base = b0 + (b1 - b0) * t
    hi = base + 30 * np.clip(4 * t ** .85 * (1 - t), 0, 1) ** .80
    lo = base - 25 * np.clip(4 * t ** 1.15 * (1 - t), 0, 1) ** .95
    k = BALL_R * np.pi / 180
    return np.maximum(np.maximum(b - hi, lo - b), np.maximum(a0 - a, a - a1)) * k * .8


def ear(p):
    s = EAR_OUT - EAR_IN
    W = np.linalg.norm(s); s = s / W
    a = EAR_TIP - EAR_IN
    tw = a @ s
    a = a - tw * s
    H = np.linalg.norm(a); a = a / H
    n = np.cross(a, s)                               # out of the opening, forwards
    if n[1] < 0:
        n = -n
    q = p - EAR_IN.astype(np.float32)
    w, v, u = q @ s, q @ n, q @ a / H
    t = np.clip(u, 0, 1)
    wi = tw * (t ** 1.15) - 5 * np.sin(np.pi * t)
    wo = W - (W - tw) * t ** 2.1 + 3 * np.sin(np.pi * t)
    half = np.maximum((wo - wi) / 2, 0) + 2.6
    half = half * np.where(u < 0, 1 + .9 * u, 1)
    mid = (wo + wi) / 2
    deep = .56 * half + 1.5
    v = v + 10 * t * t                               # the tip leans back a little
    k = np.sqrt(((w - mid) / half) ** 2 + (v / deep) ** 2 + 1e-9)
    outer = np.maximum((k - 1) * deep * .8, np.maximum(-u - .35, u - 1) * H)
    hh, hd = np.maximum(half * .86 - 1.5, .6), np.maximum(deep - 2.6, .6)
    k = np.sqrt(((w - mid) / hh) ** 2 + ((v - .30 * deep - 1) / hd) ** 2 + 1e-9)
    inner = smax((k - 1) * hd * .8, (.02 - u) * H, 22)
    return smax(outer, -inner, 2.2)


def leaf(p, a, b, w, face, thin=.36, bend=0.0):
    """One sculpted lock of fur: a flat leaf from a to its point b, `face` is its outer side."""
    a, b, n = (np.asarray(q, np.float32) for q in (a, b, face))
    ab = b - a
    L = np.linalg.norm(ab)
    t = ab / L
    n = n - (n @ t) * t
    n = n / np.linalg.norm(n)
    s = np.cross(t, n)
    q = p - a
    u = q @ t / L
    c = np.clip(u, 0, 1)
    wide = w * (1 - c ** 1.6) ** .9 * (.80 + .45 * np.sin(np.pi * np.minimum(c * 1.25, 1))) + .8
    v = q @ n - bend * L * c * c
    out = np.maximum(np.maximum(-u, u - 1), 0) * L
    k = np.sqrt((q @ s / wide) ** 2 + (v / (wide * thin)) ** 2 + 1e-9)
    return np.hypot(np.maximum((k - 1) * wide * thin, 0), out) + np.minimum((k - 1) * wide * thin, 0)


# Cheek ruff: root, point, width, outer side. The upper layer lies over the lower one.
CHEEK = [((82, 0, 10), (152, -72, 22), 26, (.8, .6, .3)), ((88, 4, -14), (166, -70, -22), 29, (.8, .6, 0)),
         ((82, 10, -38), (154, -62, -70), 29, (.8, .6, -.2)), ((62, 18, -58), (118, -46, -110), 27, (.7, .6, -.5)),
         ((32, 24, -72), (62, -30, -136), 24, (.4, .7, -.6))]
UNDER = [((80, -30, 2), (150, -112, -2), 28, (.9, .4, .1)), ((82, -24, -32), (156, -106, -54), 30, (.9, .4, -.1)),
         ((64, -14, -62), (134, -92, -106), 29, (.8, .5, -.4))]
EAR_TUFT = [((50, -44, 116), (104, -54, 196), 13, (-.2, 1, 0)), ((58, -40, 100), (114, -52, 164), 14, (0, 1, 0)),
            ((74, -40, 86), (122, -56, 132), 13, (.1, 1, 0)),
            ((110, -66, 84), (124, -56, 158), 9, (-.3, 1, 0)), ((102, -56, 78), (112, -48, 128), 10, (-.1, 1, 0))]


# Three locks between the ears
CROWN = [((2, 14, 88), (4, -56, 134), 17, (0, .4, 1)), ((22, 4, 89), (34, -64, 117), 16, (.2, .4, 1)),
         ((2, -30, 102), (5, -102, 124), 18, (0, .3, 1))]


def ruff():
    """Rows of locks around the neck."""
    a, b = np.array([0, -58., -22]), np.array([0, -150., -128])
    ax = (b - a) / np.linalg.norm(b - a)
    f = np.cross([1., 0, 0], ax)
    f = f if f[1] > 0 else -f
    rows = []
    for i, s in enumerate((.02, .24, .46, .68, .90)):
        c, rad = a + (b - a) * s, 98 + 20 * s
        for j in range(11):
            h = ((j * 7 + i * 5) % 11) / 11                                 # fixed variation
            phi = np.radians((j + .5 * (i % 2) + .25 * (h - .5)) * 18)
            if phi > np.pi:
                continue
            o = np.array([np.sin(phi), 0, 0]) + f * np.cos(phi)
            rows.append((c + o * (rad + 2), c + ax * (78 + 32 * h) + o * (rad + 32 + 16 * h), 20 + 6 * h, o))
    return rows


RUFF = ruff()


def leaves(p, rows, k, **kw):
    d = None
    f0, f1 = p[0, 0, 0, 1], p[0, -1, 0, 1]
    for a, b, w, n in rows:
        if max(a[1], b[1]) + 40 < f0 or min(a[1], b[1]) - 40 > f1:
            continue
        e = leaf(p, a, b, w, n, **kw)
        d = e if d is None else smin(d, e, k)
    return np.full(p.shape[:-1], 99., np.float32) if d is None else d


def mouth_line(f):
    return np.interp(f, [50, 62, 80, 100, 125, 148, 170], [-41, -48, -56, -61.5, -63, -60, -55.5])


def skin(p):
    raw = p[..., 0]
    p = p.copy()
    p[..., 0] = np.sqrt(raw ** 2 + 25)                                      # no crease along the middle
    f, z = p[..., 1], p[..., 2]
    d = ell(p, (0, -30, 38), (92, 84, 72))                                  # skull
    d = smin(d, ell(p, (0, 20, 28), (68, 44, 44)), 34)                      # forehead
    d = smin(d, ell(p, (54, -6, -18), (54, 62, 48), (.35, 1, 0)), 42)         # cheek
    d = smin(d, cap(p, (0, -62, -26), (0, -152, -130), 98, 118), 40)         # neck
    d = smin(d, leaves(p, RUFF, 1.5, thin=.42), 3)
    # Muzzle: a wedge, flat on top, with full lips
    m = cap(p, (0, 56, -14), (0, 114, -30), 45, 29)
    m = smin(m, cap(p, (0, 114, -30), (0, 152, -38), 29, 21), 10)
    m = smin(m, cap(p, (18, 100, -40), (10, 150, -43), 23, 16.5), 12)       # lip pads
    d = smin(d, m, 34)
    d = smin(d, cap(p, (0, 30, -46), (0, 122, -63), 42, 15), 11)             # lower jaw
    d = smin(d, cap(p, (0, 40, 40), (0, 98, 2), 22, 14), 26)
    d = smin(d, cap(p, (0, 98, 2), (0, 148, -20), 14, 9.5), 14)            # bridge of the nose
    # Eyes: socket, lids around the ball, brow
    d = smax(d, -ell(p, (56, 74, 16), (20, 24, 15), (.5, .85, -.1)), 22)
    ball = ln(p - BALL.astype(np.float32))
    d = smin(d, ball - BALL_R - 3.4, 10)
    d = smin(d, chain(p, [((26, 60, 46), 4), ((42, 54, 53), 6), ((60, 37, 55), 6), ((76, 10, 45), 4)]), 16)
    d = smin(d, leaves(p, UNDER, 3), 9)
    d = smin(d, leaves(p, CHEEK, 3, bend=.06), 9)
    # Ears on a pad of fur
    d = smin(d, ell(p, (72, -58, 68), (42, 38, 44)), 26)
    d = smin(d, ear(p), 12)
    d = smin(d, leaves(p, EAR_TUFT, 2.5, bend=-.05), 5)
    d = smin(d, leaves(p, CROWN, 2.5, bend=.12), 7)
    d = smax(d, -np.maximum(np.maximum(lid_opening(p), BALL_R - 5 - ball), ball - BALL_R - 12), 1.8)
    # Mouth: a groove of even depth that turns up into a smile
    groove = np.maximum(np.abs(z - mouth_line(f)) - .9, -(d + 6))
    d = smax(d, -np.maximum(groove, 52 - f), 3.4)
    groove = np.maximum(np.abs(raw) - .6, -(d + 3))
    d = smax(d, -np.maximum(groove, np.maximum(z + 44, mouth_line(f) - z)), 3)  # below the nose
    return smax(d, -ell(p, (0, 171, -35.5), (17.0, 13, 13.4)), 1.5)         # seat of the nose


def chain(p, pts):
    d = None
    for (a, ra), (b, rb) in zip(pts, pts[1:]):
        e = cap(p, a, b, ra, rb)
        d = e if d is None else smin(d, e, 5)
    return d


def nose(p):
    x, f, z = p[..., 0], p[..., 1], p[..., 2]
    d = ell(p, (0, 168, -31), (18.0, 14, 10.5))
    d = smin(d, ell(p, (0, 168, -40), (11, 13.5, 10)), 9)
    d = smax(d, -cap(p, (7.8, 186, -35.5), (9.6, 170, -36), 3.4, 2.6), 2.5)   # nostril
    d = smax(d, -cap(p, (10, 180, -36), (19, 172, -38.5), 1.6, .8), 2)       # and its slit
    return smax(d, -np.maximum(np.abs(x) - .3, np.maximum(-(d + 1.8), z + 34)), 1.5)


FIELDS = {"skin": (skin, (-215, 175), (-215, 224), 196), "nose": (nose, (150, 186), (-56, -14), 24)}


def slab(args):
    name, ax, i = args
    g = np.stack(np.meshgrid(ax[0], ax[1][i:i + 24], ax[2], indexing="ij"), -1).astype(np.float32)
    g[..., 0] = np.sqrt(g[..., 0] ** 2 + .04)
    return FIELDS[name][0](g).astype(np.float32)


def mesh(name, vox):
    from multiprocessing import Pool
    from skimage.measure import marching_cubes
    _, fr, zr, xm = FIELDS[name]
    ax = [np.arange(-3, xm / vox + 3) * vox, np.arange(fr[0], fr[1], vox), np.arange(zr[0], zr[1], vox)]
    with Pool(4) as pool:
        vol = np.concatenate(pool.map(slab, [(name, ax, i) for i in range(0, len(ax[1]), 24)], 1), 1)
    full = np.concatenate([vol[:3:-1], vol[3:]], 0)
    v, f, _, _ = marching_cubes(full, 0.0, spacing=(vox,) * 3)
    v += np.array([-(vol.shape[0] - 4) * vox, fr[0], zr[0]])
    return np.stack([v[:, 0], -v[:, 1], v[:, 2]], 1).astype(np.float32) / 1000, f.astype(np.int32)   # metres, z up, facing -y


if __name__ == "__main__":
    vox = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
    for part, size in (("skin", vox), ("nose", vox * .5)):
        v, f = mesh(part, size)
        np.savez(f"{sys.argv[1]}/{'head' if part == 'skin' else 'nose'}.npz", v=v, f=f)
        print(part, len(f), "triangles")
