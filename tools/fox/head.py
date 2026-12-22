"""The fox's head, sculpted as a distance field from landmarks measured in the concept art.

The three foxes on the two concept sheets show the head from three angles. Fitting one symmetric
set of landmarks (nose, eyes and lid corners, ears, mouth, chin) to all three gives their real
positions, to 1.3 px on the standing fox. Units here are millimetres in the head's own frame:
x = sideways (the field is symmetric), f = forward, z = up.

    python head.py <work dir> [voxel in mm]     writes head.npz (skin) and nose.npz
"""
import sys
import numpy as np

BALL = np.array([40., 27.5, 25.])      # eyeball, a third larger than measured: a game fox needs readable eyes
BALL_R = 28.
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
    a0, b0, a1, b1 = -54., -17., 56., 14.            # inner (tear duct) and outer corner
    t = np.clip((a - a0) / (a1 - a0), 0, 1)
    base = b0 + (b1 - b0) * t
    hi = base + 35 * np.clip(4 * t ** .85 * (1 - t), 0, 1) ** .80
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
    half = np.maximum((wo - wi) / 2, 0) + 4.0
    half = half * np.where(u < 0, 1 + .9 * u, 1)
    mid = (wo + wi) / 2
    deep = .56 * half + 1.5
    v = v + 10 * t * t                               # the tip leans back a little
    k = np.sqrt(((w - mid) / half) ** 2 + (v / deep) ** 2 + 1e-9)
    outer = np.maximum((k - 1) * deep * .8, np.maximum(-u - .35, u - 1) * H)
    hh, hd = np.maximum(half * .84 - 2.4, .6), np.maximum(deep - 3.4, .6)
    k = np.sqrt(((w - mid) / hh) ** 2 + ((v - .30 * deep - 1) / hd) ** 2 + 1e-9)
    inner = smax((k - 1) * hd * .8, (.02 - u) * H, 22)
    return smax(outer, -inner, 2.2)


def lock(p, a, c, b, w, face, thin=.42):
    """One sculpted lock of fur: from its root a, past c, to its point b; `face` is its outer side."""
    a, c, b, n = (np.asarray(q, np.float32) for q in (a, c, b, face))
    ts = np.linspace(0, 1, 9, dtype=np.float32)[:, None]
    pts = (1 - ts) ** 2 * a + 2 * ts * (1 - ts) * c + ts ** 2 * b
    best, g = np.full(p.shape[:-1], 1e9, np.float32), np.zeros(p.shape[:-1], np.float32)
    for i in range(8):                                  # nearest place on the lock's spine
        ab = pts[i + 1] - pts[i]
        q = p - pts[i]
        cu = np.clip(q @ ab / (ab @ ab), 0, 1)
        q = q - cu[..., None] * ab
        e = (q * q).sum(-1)
        g = np.where(e < best, (i + cu) / 8, g)
        best = np.minimum(best, e)
    G = g[..., None]
    q = p - ((1 - G) ** 2 * a + 2 * G * (1 - G) * c + G ** 2 * b)
    t = (1 - G) * (c - a) + G * (b - c)
    t = t / ln(t)[..., None]
    side = np.cross(t, n)
    side = side / np.maximum(ln(side), 1e-4)[..., None]
    nn = np.cross(side, t)
    wide = w * (1 - g ** 1.9) * (.72 + .5 * np.sin(np.pi * np.minimum(g * 1.15, 1))) + 1.0
    deep = wide * thin
    x, y, over = (q * side).sum(-1), (q * nn).sum(-1), (q * t).sum(-1) * ((g < .001) | (g > .999))
    y = y + .35 * thin * np.abs(x) * np.clip(1.6 - np.abs(x) / wide, 0, 1)          # a soft ridge along the middle
    k = np.sqrt((x / wide) ** 2 + (y / deep) ** 2 + 1e-9)
    e = np.maximum(k * (k - 1) / np.sqrt((x / wide ** 2) ** 2 + (y / deep ** 2) ** 2 + 1e-9), -deep)
    return (np.hypot(np.maximum(e, 0), over) + np.minimum(e, 0)).astype(np.float32)


# Locks: root, a point it bends past, tip, half width, outer side.
# The cheek ruff fans out from below the eye and the corner of the mouth; UNDER is its second layer.
CHEEK = [((76, 10, 18), (122, -16, 34), (144, -84, 36), 24, (.8, .5, .4)),
         ((84, 16, -4), (140, -8, 4), (168, -86, -6), 29, (.8, .6, .1)),
         ((80, 22, -28), (138, 2, -30), (170, -72, -54), 31, (.8, .6, -.1)),
         ((66, 28, -48), (118, 10, -62), (144, -48, -106), 29, (.7, .6, -.4)),
         ((46, 34, -60), (82, 18, -90), (94, -26, -142), 26, (.5, .7, -.5)),
         ((22, 34, -66), (40, 22, -102), (40, -14, -150), 23, (.2, .8, -.6))]
UNDER = [((86, -24, 26), (138, -60, 34), (150, -134, 14), 29, (.9, .3, .3)),
         ((90, -16, -8), (152, -46, -14), (170, -122, -52), 33, (.9, .4, 0)),
         ((80, -8, -42), (138, -30, -66), (148, -94, -122), 33, (.8, .4, -.4)),
         ((54, 0, -70), (94, -14, -112), (92, -64, -168), 29, (.5, .6, -.6))]
EAR_TUFT = [((50, -46, 108), (80, -34, 156), (104, -60, 196), 16, (-.2, 1, 0)),
            ((64, -42, 94), (94, -32, 130), (114, -56, 164), 16, (0, 1, 0)),
            ((82, -44, 84), (106, -38, 106), (122, -58, 136), 14, (.1, 1, 0)),
            ((113, -68, 84), (120, -48, 120), (123, -62, 160), 11, (-.4, 1, 0))]
CROWN = [((3, 8, 84), (5, -26, 124), (8, -72, 134), 15, (0, .3, 1)), ((20, -2, 84), (28, -32, 112), (42, -72, 116), 14, (.3, .3, 1)),
         ((8, -30, 94), (12, -70, 126), (4, -118, 124), 17, (0, .2, 1)), ((30, -30, 88), (40, -66, 112), (38, -108, 104), 15, (.3, .2, 1))]


def ruff():
    """Neck and bib: clumps of one long, one middle and one short lock, each bent its own way."""
    a, b = np.array([0, -58., -26]), np.array([0, -150., -132])
    ax = (b - a) / np.linalg.norm(b - a)
    fr = np.cross([1., 0, 0], ax)
    fr = fr if fr[1] > 0 else -fr
    rng = np.random.default_rng(11)
    rows = []

    def put(phi, s, L, w, swing, lift):
        at = lambda ph, q, o: a + (b - a) * q + (np.array([np.sin(ph), 0, 0]) + fr * np.cos(ph)) * (NECK[0] + (NECK[1] - NECK[0]) * min(q, 1) + o)
        len_ = np.linalg.norm(b - a)
        n = np.array([np.sin(phi), 0, 0]) + fr * np.cos(phi)
        rows.append((at(phi, s, -5), at(phi - swing * .6, s + .5 * L / len_, lift), at(phi + swing, s + L / len_, lift * 1.05), w, n))

    for i, (s, count) in enumerate(((-.10, 6), (.20, 7), (.52, 7))):
        for j in range(count):
            phi = np.radians(180 * (j + .5 * (i % 2) + rng.uniform(-.13, .13)) / (count - .5))
            if phi > np.pi:
                continue
            sw = rng.choice([-1, 1]) * rng.uniform(.10, .24)
            put(phi, s + rng.uniform(-.05, .05), rng.uniform(92, 118), rng.uniform(25, 30), sw, rng.uniform(27, 38))
            put(phi + .30 * np.sign(sw), s + rng.uniform(.10, .18), rng.uniform(66, 82), rng.uniform(17, 20), -sw * .8, rng.uniform(22, 30))
            put(phi - .24 * np.sign(sw), s + rng.uniform(.22, .30), rng.uniform(40, 52), rng.uniform(10, 13), sw * 1.3, rng.uniform(20, 26))
    return rows


NECK = (84, 116)                       # radius below the jaw and at the shoulders
RUFF = ruff()


def add_locks(d, p, rows, k, **kw):
    """Blend locks into the field d, each only inside its own box."""
    for a, c, b, w, n in rows:
        q = np.array([a, c, b], float)
        lo, hi = q.min(0) - w - k - 2, q.max(0) + w + k + 2
        if p.ndim == 4:
            sel = tuple(slice(*np.searchsorted(ax, (l, h))) for ax, l, h in
                        zip((p[:, 0, 0, 0], p[0, :, 0, 1], p[0, 0, :, 2]), lo, hi))
        else:
            sel = ((p > lo) & (p < hi)).all(-1)
        if p[sel].size:
            d[sel] = smin(d[sel], lock(p[sel], a, c, b, w, n, **kw), k)
    return d


def mouth_line(f):
    return np.interp(f, [50, 62, 80, 100, 125, 148, 170], [-34, -45, -55, -61.5, -63.5, -61, -56.5])


def skin(p):
    raw = p[..., 0]
    p = p.copy()
    p[..., 0] = np.sqrt(raw ** 2 + 25)                                      # no crease along the middle
    f, z = p[..., 1], p[..., 2]
    d = ell(p, (0, -30, 36), (88, 84, 67))                                  # skull
    d = smin(d, ell(p, (0, 20, 27), (62, 44, 39)), 34)                      # forehead
    d = smin(d, ell(p, (54, -6, -18), (54, 62, 48), (.35, 1, 0)), 42)         # cheek
    d = smin(d, cap(p, (0, -62, -26), (0, -152, -130), *NECK), 34)         # neck
    d = add_locks(d, p, RUFF, 4, thin=.46)
    # Muzzle: a wedge, flat on top, with full lips
    m = cap(p, (0, 56, -14), (0, 114, -30), 45, 29)
    m = smin(m, cap(p, (0, 114, -30), (0, 152, -38), 29, 21), 10)
    m = smin(m, cap(p, (18, 100, -40), (10, 150, -43), 23, 16.5), 12)       # lip pads
    d = smin(d, m, 34)
    d = smin(d, cap(p, (0, 30, -46), (0, 122, -62), 42, 17), 11)
    d = smin(d, ell(p, (0, 134, -66), (15, 17, 14)), 10)                    # chin             # lower jaw
    d = smin(d, cap(p, (0, 40, 40), (0, 98, 2), 22, 14), 26)
    d = smin(d, cap(p, (0, 98, 2), (0, 148, -20), 14, 9.5), 14)            # bridge of the nose
    # Eyes: socket, lids around the ball, brow
    d = smax(d, -ell(p, (56, 74, 16), (20, 24, 15), (.5, .85, -.1)), 22)
    ball = ln(p - BALL.astype(np.float32))
    d = smin(d, ball - BALL_R - 3.4, 10)
    d = smin(d, chain(p, [((25, 60, 53), 4), ((42, 54, 60), 6), ((62, 37, 60), 6), ((80, 8, 47), 4)]), 16)
    d = add_locks(d, p, UNDER, 5)
    d = add_locks(d, p, CHEEK, 6)
    # Ears on a pad of fur
    d = smin(d, ell(p, (72, -58, 68), (42, 38, 44)), 26)
    d = smin(d, ear(p), 12)
    d = add_locks(d, p, EAR_TUFT, 4, thin=.34)
    d = add_locks(d, p, CROWN, 6)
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
