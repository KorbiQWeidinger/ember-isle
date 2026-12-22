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
EAR_IN, EAR_OUT, EAR_TIP = np.array([42., -42, 114]), np.array([113., -94, 76]), np.array([122., -80, 212])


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
    a0, b0, a1, b1 = -54., -11., 57., 13.            # inner (tear duct) and outer corner
    t = np.clip((a - a0) / (a1 - a0), 0, 1)
    base = b0 + (b1 - b0) * t
    hi = base + 33 * np.clip(4 * t ** .75 * (1 - t), 0, 1) ** .80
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
    half = np.maximum((wo - wi) / 2, 0) + 5.5
    half = half * np.where(u < 0, 1 + .9 * u, np.sqrt(np.clip(1 - (np.maximum(u - .84, 0) / .165) ** 2, .02, 1)))   # round tip
    mid = (wo + wi) / 2
    deep = .64 * half + 1.5
    v = v + 10 * t * t                               # the tip leans back a little
    k = np.sqrt(((w - mid) / half) ** 2 + (v / deep) ** 2 + 1e-9)
    outer = np.maximum((k - 1) * deep * .8, np.maximum(-u - .35, u - 1) * H)
    hh, hd = np.maximum(half * .84 - 2.4, .6), np.maximum(deep - 3.4, .6)
    k = np.sqrt(((w - mid) / hh) ** 2 + ((v - .30 * deep - 1) / hd) ** 2 + 1e-9)
    inner = smax((k - 1) * hd * .8, (.02 - u) * H, 22)
    return smax(outer, -inner, 2.2)


def lock(p, a, c, b, w, face, thin=.42, along=False):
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
    d = (np.hypot(np.maximum(e, 0), over) + np.minimum(e, 0)).astype(np.float32)
    return (d, g, x / wide) if along else d


ALL = []                               # every large lock with its flatness, for the painter


def big_locks(p):
    """For a flat list of points: distance to the nearest large lock, its number, how far along it (0..1),
    how far across it (-1..1), and the locks."""
    if not ALL:
        ALL.extend([(r, .46) for r in RUFF] + [(r, .42) for r in THROAT] + [(r, .40) for r in UNDER + CHEEK] + [(r, .40) for r in TEMPLE])
    best, num = np.full(len(p), 99., np.float32), np.full(len(p), -1)
    far, lat = np.zeros(len(p), np.float32), np.zeros(len(p), np.float32)
    for i, ((a, c, b, w, n), thin) in enumerate(ALL):
        q = np.array([a, c, b], float)
        sel = np.nonzero(((p > q.min(0) - w - 3) & (p < q.max(0) + w + 3)).all(1))[0]
        if len(sel):
            d, g, x = lock(p[sel].astype(np.float32), a, c, b, w, n, thin, along=True)
            win = d < best[sel]
            j = sel[win]
            best[j], num[j], far[j], lat[j] = d[win], i, g[win], x[win]
    return best, num, far, lat


def split(rows, seed):
    """Give broad locks a second, smaller point beside their own."""
    rng = np.random.default_rng(seed)
    out = []
    for a, c, b, w, n in rows:
        a, c, b, n = (np.array(q, float) for q in (a, c, b, n))
        out.append((a, c, b, w, n))
        if w > 17:
            t = b - a
            s = np.cross(t / np.linalg.norm(t), n / np.linalg.norm(n)) * rng.choice([-1, 1])
            out.append((a + .30 * t + s * w * .25, c + .22 * t + s * w * .8, a + t * rng.uniform(.80, .95) + s * w * rng.uniform(.9, 1.25) - n * 4,
                        w * rng.uniform(.42, .55), n))
    return out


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


def ear_at(u, w, v):
    """A place on the ear: u from base to tip, w from the inner to the outer edge, v out of the opening."""
    s = EAR_OUT - EAR_IN
    W = np.linalg.norm(s); s = s / W
    a = EAR_TIP - EAR_IN
    tw = a @ s
    a = a - tw * s
    H = np.linalg.norm(a); a = a / H
    n = np.cross(a, s)
    n = n if n[1] > 0 else -n
    t = np.clip(u, 0, 1)
    wi = tw * t ** 1.15 - 5 * np.sin(np.pi * t)
    wo = W - (W - tw) * t ** 2.1 + 3 * np.sin(np.pi * t)
    return EAR_IN + s * (wi + (wo - wi) * w) + a * H * u + n * (v - 10 * t * t), n


# Fringe inside the ear, laid from both edges over the dark hollow
EAR_TUFT = [(ear_at(*a)[0], ear_at(*c)[0], ear_at(*b)[0], w, ear_at(*a)[1]) for a, c, b, w in (
    ((-.10, .06, 7), (.08, .16, 15), (.24, .46, 6), 9.5), ((.02, .05, 7), (.20, .14, 14), (.40, .48, 4), 9.5),
    ((.15, .05, 6), (.32, .15, 12), (.52, .50, 2), 8.5), ((.28, .05, 5), (.45, .16, 10), (.66, .52, 0), 7.5),
    ((.42, .06, 4), (.58, .18, 7), (.78, .50, -2), 6), ((-.12, .34, 9), (.03, .38, 17), (.17, .56, 7), 9),
    ((-.12, .60, 8), (.01, .62, 15), (.13, .70, 6), 8), ((-.04, .95, 4), (.12, .88, 11), (.27, .72, 4), 7),
    ((.12, .96, 3), (.27, .92, 8), (.41, .76, 2), 5.5))]
# Small locks that lead from the face into the ruff
TEMPLE = [((70, -18, 64), (92, -34, 76), (102, -68, 68), 12, (.8, .3, .5)), ((78, -4, 46), (104, -24, 56), (118, -64, 46), 14, (.8, .4, .4)),
          ((82, 8, 26), (110, -10, 36), (130, -54, 24), 15, (.8, .5, .2)), ((82, 26, -10), (114, 10, -8), (136, -30, -18), 14, (.8, .6, 0)),
          ((72, 38, -30), (102, 24, -36), (122, -14, -56), 14, (.7, .7, -.2)), ((56, 46, -46), (82, 34, -64), (94, 0, -90), 12, (.6, .7, -.4))]
# Throat and chest: long, loose locks in three layers, with a few thin ones between them
def loose(rows):
    out = []
    for a, c, b, w, n, lift in rows:
        a, c, b, n = (np.array(q, float) for q in (a, c, b, n))
        n /= np.linalg.norm(n)
        out.append((a, c + n * lift * .6, b + (b - c) * .25 + n * lift, w, n))
    return out


THROAT = loose([
    ((6, 48, -92), (22, 20, -136), (4, -20, -164), 18, (.1, .7, -.7), 16), ((36, 30, -88), (50, 8, -128), (58, -34, -158), 21, (.4, .6, -.6), 20),
    ((60, 0, -88), (90, -26, -120), (82, -72, -150), 21, (.7, .4, -.5), 18), ((22, 40, -92), (30, 22, -126), (28, -2, -150), 9, (.3, .7, -.7), 22),
    ((22, 2, -112), (44, -20, -160), (20, -66, -192), 23, (.2, .7, -.7), 20), ((54, -18, -108), (68, -44, -156), (76, -88, -180), 24, (.5, .6, -.6), 22),
    ((44, 0, -108), (54, -22, -146), (44, -48, -172), 10, (.4, .6, -.6), 26), ((2, 14, -112), (4, -8, -152), (12, -40, -180), 10, (0, .7, -.7), 24),
    ((6, -30, -140), (-4, -52, -190), (16, -96, -216), 24, (0, .7, -.7), 24), ((42, -40, -138), (64, -64, -180), (42, -112, -208), 25, (.4, .6, -.6), 24),
    ((26, -28, -138), (30, -48, -176), (34, -74, -200), 11, (.2, .7, -.7), 30)])
CHEEK, UNDER, THROAT = split(CHEEK, 1), split(UNDER, 2), split(THROAT, 3)
CROWN = [((4, 16, 76), (6, -20, 126), (10, -72, 138), 15, (0, .3, 1)), ((20, 8, 78), (32, -24, 116), (40, -66, 124), 14, (.3, .3, 1)),
         ((10, -20, 90), (4, -60, 134), (12, -104, 118), 17, (0, .2, 1)), ((32, -14, 84), (42, -52, 114), (34, -92, 106), 13, (.3, .2, 1)),
         ((12, 24, 70), (18, 4, 104), (24, -28, 116), 9, (.1, .4, 1))]
EAR_BASE = [((50, -26, 84), (58, -28, 112), (60, -44, 136), 11, (-.2, 1, .3)), ((70, -18, 72), (80, -22, 98), (90, -42, 116), 12, (.1, 1, .3)),
            ((92, -30, 56), (106, -34, 78), (113, -56, 100), 11, (.5, .8, .3))]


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

    for i, (s, count) in enumerate(((-.10, 4), (.20, 5), (.52, 5))):
        for j in range(count):
            phi = np.radians(68 + 112 * (j + .5 * (i % 2) + rng.uniform(-.13, .13)) / (count - .5))
            if phi > np.pi:
                continue
            sw = rng.choice([-1, 1]) * rng.uniform(.10, .24)
            put(phi, s + rng.uniform(-.05, .05), rng.uniform(92, 118), rng.uniform(26, 31), sw, rng.uniform(30, 42))
            put(phi + .30 * np.sign(sw), s + rng.uniform(.10, .18), rng.uniform(66, 82), rng.uniform(13, 16), -sw * .8, rng.uniform(22, 30))
            put(phi - .24 * np.sign(sw), s + rng.uniform(.22, .30), rng.uniform(40, 52), rng.uniform(8, 10), sw * 1.3, rng.uniform(20, 26))
    for phi, s in ((3.02, -.12), (2.55, .02), (3.0, .22), (2.5, .38), (3.03, .55)):              # nape
        put(phi, s, 112, 27, .12, 46)
    return rows


NECK = (84, 116)                       # radius below the jaw and at the shoulders
RUFF = ruff()


def add_locks(d, p, rows, k, root=0, **kw):
    """Blend locks into the field d, each only inside its own box; softly at the root."""
    root = max(root, k)
    for a, c, b, w, n in rows:
        q = np.array([a, c, b], float)
        lo, hi = q.min(0) - w - root - 2, q.max(0) + w + root + 2
        if p.ndim == 4:
            sel = tuple(slice(*np.searchsorted(ax, (l, h))) for ax, l, h in
                        zip((p[:, 0, 0, 0], p[0, :, 0, 1], p[0, 0, :, 2]), lo, hi))
        else:
            sel = ((p > lo) & (p < hi)).all(-1)
        if p[sel].size:
            e, g, _ = lock(p[sel], a, c, b, w, n, along=True, **kw)
            d[sel] = smin(d[sel], e, k + (root - k) * np.clip(1 - g * 1.8, 0, 1))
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
    d = add_locks(d, p, RUFF, 2.5, thin=.46)
    # Muzzle: a wedge, flat on top, with full lips
    m = cap(p, (0, 56, -14), (0, 114, -30), 45, 29)
    m = smin(m, cap(p, (0, 114, -30), (0, 152, -38), 29, 21), 10)
    m = smin(m, cap(p, (18, 100, -40), (10, 150, -43), 23, 16.5), 12)       # lip pads
    d = smin(d, m, 34)
    d = smin(d, cap(p, (0, 30, -46), (0, 122, -62), 42, 17), 11)
    d = smin(d, ell(p, (0, 139, -66.5), (16, 18, 15.5)), 10)                    # chin
    d = smin(d, ell(p, (0, 74, -60), (33, 56, 27)), 16)                     # jowls
    d = smin(d, cap(p, (0, 52, -70), (0, -40, -112), 33, 46), 30)           # throat
    d = smin(d, cap(p, (0, 40, 40), (0, 98, 2), 22, 14), 26)
    d = smin(d, cap(p, (0, 98, 2), (0, 148, -20), 14, 9.5), 14)            # bridge of the nose
    # Eyes: socket, lids around the ball, brow
    d = smax(d, -ell(p, (56, 74, 16), (20, 24, 15), (.5, .85, -.1)), 22)
    ball = ln(p - BALL.astype(np.float32))
    d = smin(d, ball - BALL_R - 3.4, 10)
    d = smin(d, chain(p, [((24, 54, 55), 4), ((42, 48, 57), 5), ((62, 32, 55), 4), ((80, 6, 44), 3)]), 30)
    d = add_locks(d, p, THROAT, 2, root=8, thin=.42)
    d = add_locks(d, p, UNDER, 3, root=10, thin=.40)
    d = add_locks(d, p, CHEEK, 3, root=22, thin=.40)
    d = add_locks(d, p, TEMPLE, 4, root=22, thin=.40)
    # Ears on a pad of fur
    d = smin(d, ell(p, (72, -58, 68), (42, 38, 44)), 26)
    d = smin(d, ear(p), 12)
    d = add_locks(d, p, EAR_TUFT, 3, thin=.5)
    d = add_locks(d, p, EAR_BASE, 4, root=18, thin=.4)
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
    p = p + np.array([0, 3, 0], np.float32)             # set into the muzzle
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
