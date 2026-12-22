"""Colours of the head: a few clear areas, sampled from the concept art and painted by position.
The oranges are greyer here than in the art because the light in the game makes them stronger.

`paint(p, n)` takes points in millimetres (see head.py) and normals, any side, and returns sRGB 0..1.
"""
import numpy as np
import head
import fur as fur_module

C = {k: np.array(v) / 255. for k, v in dict(
    orange=(210, 122, 70), light=(222, 148, 92), deep=(178, 88, 50), white=(255, 247, 233), shade=(196, 180, 166),
    black=(46, 31, 26), brown=(104, 56, 34), cream=(244, 224, 196)).items()}

def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def field(p):
    """The skin's distance field at a flat list of points."""
    o = np.argsort(p[:, 1])
    out = np.empty(len(p), np.float32)
    for i in range(0, len(p), 20000):
        q = p[o[i:i + 20000]].astype(np.float32)
        out[o[i:i + 20000]] = head.skin(q[None, :, None, :])[0, :, 0]
    return out


def hollow(p, n):
    """0 in the open, 1 deep in a crease: how much sooner than expected one meets another surface."""
    return sum(w * np.clip(1 - field(p + n * d) / d, 0, 1) for d, w in ((5, .3), (14, .4), (30, .3)))


def paint(p, n, fur=None):
    """fur: height, root and tint of the stroke at each point, from fur.groom."""
    s = np.where(p[:, :1] < 0, [-1, 1, 1], [1, 1, 1])
    p, n = p * s, n * s
    x, f, z = p.T
    H, root, tint = fur if fur is not None else (np.full(len(p), .6), p, np.zeros(len(p)))
    o = np.abs(root * [1, 0, 0]) + root * [0, 1, 1]                     # large areas change stroke by stroke
    ox, of, oz = (p + (o - p) * .30).T
    c = np.broadcast_to(C["orange"], p.shape).copy()

    def mix(col, m):
        nonlocal c
        c = c + (C[col] - c) * np.clip(m, 0, 1)[:, None]

    mix("light", .5 * ss(20, 70, oz) * ss(-60, 20, of))
    mix("light", .75 * ss(24, 8, ox) * ss(50, 90, of))                                   # bridge of the nose
    mix("deep", .55 * ss(-50, -120, of) * ss(-60, 40, oz))
    mix("deep", .5 * ss(14, 26, x) * ss(46, 62, f) * ss(132, 105, f))                    # rust along the muzzle
    mix("light", .45 * ss(60, 80, x) * ss(-45, -10, f) * ss(35, 5, f) * ss(40, 20, z))  # paler cheeks
    # Eyes: warm patch, dark lids, a wing towards the ear and a tear line towards the mouth
    out, up = head.eye_frame()
    q = p - head.BALL
    ball = np.linalg.norm(q, axis=1)
    mix("deep", .85 * ss(58, 30, np.linalg.norm(q * [1, .8, 1.15], axis=1)) * ss(4, 16, x))
    a, b = np.radians(52), np.radians(10)
    corner = head.BALL + head.BALL_R * (np.cos(b) * (np.cos(a) * head.GAZE + np.sin(a) * out) + np.sin(b) * up)

    def line(pts, w):
        d = np.full(len(p), 99.)
        for (u, wu), (v, wv) in zip(zip(pts, w), zip(pts[1:], w[1:])):
            u, v = np.asarray(u, float), np.asarray(v, float)
            t = np.clip((p - u) @ (v - u) / ((v - u) @ (v - u)), 0, 1)
            d = np.minimum(d, np.linalg.norm(p - u - t[:, None] * (v - u), axis=1) - (wu + (wv - wu) * t))
        return d
    # White muzzle, cheeks and throat
    axis = np.array([0, -92., -106]) / 140.4
    top = np.array([0, -58., -22])

    def pale_at(q, points=0., side=0.):
        """Above 0 where the coat is white, in millimetres from the border."""
        x, f, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]
        edge = np.interp(f, [-66, -40, -10, 25, 58, 80, 102, 125, 150, 172], [-34, -12, -5, -7, -17, -30, -42, -36, -30, -30])
        r = q - top
        r = r - (r @ axis)[:, None] * axis
        throat = np.degrees(np.arctan2(x, r @ np.array([0, .755, -.656])))
        return np.maximum(np.minimum(edge - points - z, f + 78), np.where((z < 15) & (f < 5), (68 - throat + side) * 1.6, -99))

    # The border runs in a few large points of fur that aim backwards; large locks have one colour each
    saw = lambda t: np.where(t % 1 < .75, t % 1 / .75, (1 - t % 1) / .25)
    points = (saw(-f / 25 + .3 * np.sin(f / 13)) - .4) * (2 + 11 * ss(110, 20, f))
    border = pale_at(p, points, (saw((p - top) @ axis / 34) - .45) * 12)
    near_lock, number, far, across_lock = head.big_locks(p)
    mid = np.array([(np.array(a) + 2 * np.array(c) + np.array(b)) / 4. for (a, c, b, w, _), _ in head.ALL])
    own = np.where(pale_at(mid) > 0, 6., -6.)[number]
    first = len(head.ALL) - len(head.CHEEK) - len(head.TEMPLE)                         # only these grow out of the face
    border = border + (own - border) * ss(3.5, 1.5, near_lock) * np.where(number >= first, ss(.24, .48, far + .07 * tint), 1)
    mix("light", .6 * ss(-9, -2, border))                                              # pale orange next to it
    white = ss(-1.8, 1.8, border)
    mix("white", white)
    mix("brown", .9 * ss(11, 0, line([(27, 98, -30), (24, 112, -40)], [2, 5])))        # smudge behind the whisker pad
    mix("black", ss(1.5, -1.5, line([corner, corner + [17, -26, 0], corner + [22, -48, -5]], [4.8, 3.2, .3])) * ss(0, 1, 40 - q @ head.GAZE))
    a, b = np.radians(-54), np.radians(-11)
    tear = head.BALL + head.BALL_R * (np.cos(b) * (np.cos(a) * head.GAZE + np.sin(a) * out) + np.sin(b) * up)
    mix("black", .9 * ss(1.4, -1.4, line([tear, tear + [-1, 9, -7], tear + [0, 20, -16]], [3.0, 1.8, .2])))
    lids = head.lid_opening(p)
    rim = 1.3 + 3.9 * ss(-9, 5, q @ up + .35 * (q @ out)) * ss(-26, 2, q @ out)                                             # thick upper lid, fine lower rim
    mix("black", ss(rim, rim - 1.6, lids) * ss(head.BALL_R + 12, head.BALL_R + 8, ball))
    # Mouth and the parting under the nose
    lip = np.interp(f, [52, 90, 130], [1.2, 2.0, 2.4])                                  # thins out towards the corner
    mix("black", ss(lip, lip * .5, np.abs(z - head.mouth_line(f))) * ss(62, 74, f) * (x < 52))
    dots = [(19, 126, -43), (21, 118, -47), (22, 109, -45), (18, 135, -47), (20, 113, -52)]
    mix("brown", .75 * ss(1.7, .7, np.min([np.hypot(f - b, z - c) for a, b, c in dots], 0)) * (x > 10))
    mix("black", ss(2.2, 1.0, x) * ss(150, 156, f) * (z < -42) * (z > head.mouth_line(f) - 1))
    # Ears
    u = (p - head.EAR_IN) @ np.array([.30, -.02, .95]) / 100
    s = head.EAR_OUT - head.EAR_IN
    W = np.linalg.norm(s)
    s = s / W
    k = np.array([.6, 0, 1.]) - (np.array([.6, 0, 1.]) @ s) * s
    k /= np.linalg.norm(k)
    face = np.cross(k, s)
    face = face if face[1] > 0 else -face
    up = (f < -22) * (x > 34)
    on = ss(.10, .22, u) * up
    nm = np.where(p[:, :1] < 0, n, n)
    w = (p - head.EAR_IN) @ s / W
    v = (p - head.EAR_IN) @ face
    cup = ss(-34, -30, v) * ss(3, -3, v) * ss(.18, .30, w) * ss(-.12, -.05, u) * up
    across = np.sqrt(np.maximum(0, 1 - np.clip(nm @ face, -1, 1) ** 2))
    tuft = np.full(len(p), 99.)
    near = (up > 0) & (z > 60)
    q = p[near].astype(np.float32)
    if len(q):
        tuft[near] = np.min([head.lock(q, *row, thin=.5) for row in head.EAR_TUFT], 0)
    deep = np.maximum(on * ss(-34, -30, v), cup) * ss(-1, -9, v) * ss(-.1, .3, nm @ face)
    mix("brown", on * ss(.36, .58, u + tint * .03))
    mix("black", on * ss(.48, .70, u + tint * .03))                                    # dark tip
    mix("black", on * ss(.88, .98, across) * ss(-8, -3, v) * ss(10, 5, v) * ss(.25, .4, u))            # and edge
    mix("brown", deep)
    mix("black", deep * ss(-4, -20, v) * .75)
    mix("cream", ss(2.2, .8, tuft))
    # Large locks: dark at the root, bright at the point; and shade under the jaw
    pale = ss(.35, .75, c.min(1))[:, None]
    root = (ss(3, 1, near_lock) * ss(.62, .12, far) * np.where(number >= first, ss(.05, .30, far), 1))[:, None]
    c = c * (1 - root * (1 - (np.array([.72, .56, .48]) * (1 - pale) + np.array([.90, .86, .85]) * pale)))
    g = fur_module.groove(number, far, across_lock)
    fine = .5 + .5 * np.sin(2 * np.pi * (4.3 * across_lock + number * .37 + .3 * np.sin(4 * far)))
    on_lock = (ss(2.5, .5, near_lock) * ss(.05, .3, far))[:, None]
    c = c * (1 - on_lock * ((1 - g) * .8 + (1 - fine) * .3)[:, None] * (np.array([.20, .28, .30]) * (1 - pale) + np.array([.09, .10, .09]) * pale))
    glow = (ss(2, .5, near_lock) * ss(.55, 1, far))[:, None] * (1 - pale) * .35
    c = c + (np.array([240, 172, 112]) / 255 - c) * glow
    c = c * (1 - (ss(.1, -.8, n[:, 2]) * ss(-60, -76, z) * ss(-60, 10, f))[:, None] * np.array([.17, .19, .18]))
    # Strokes: lighter towards their points, darker where they part; deep hollows get a soft shade
    pale = ss(.35, .75, c.min(1))[:, None]                              # white fur has warm, light shadows
    bare = ss(.16, .28, c.max(1))[:, None]                              # nothing on black
    part = np.array([.70, .58, .54]) * (1 - pale) + np.array([.91, .88, .87]) * pale
    c = c * (1 - bare * (1 - part) * ((.75 - .2 * pale[:, 0]) * ss(.62, .22, H))[:, None])
    c = c + (np.array([255, 226, 180]) / 255 - c) * (bare * (1 - pale) * (.20 * ss(.62, .95, H))[:, None])
    c = c * (1 + bare * (1 - .6 * pale) * .055 * tint[:, None])
    dark = np.array([.74, .66, .62]) * (1 - pale) + np.array([.82, .78, .78]) * pale
    c = c * (1 - (1 - dark) * np.clip(hollow(p, n) * 1.25, 0, 1)[:, None])
    return np.clip(c, 0, 1)
