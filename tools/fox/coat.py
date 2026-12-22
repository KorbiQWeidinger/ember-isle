"""Colours of the head: a few clear areas, sampled from the concept art and painted by position.
The oranges are greyer here than in the art because the light in the game makes them stronger.

`paint(p, n)` takes points in millimetres (see head.py) and normals, any side, and returns sRGB 0..1.
"""
import numpy as np
import head

C = {k: np.array(v) / 255. for k, v in dict(
    orange=(210, 122, 70), light=(222, 148, 92), deep=(178, 88, 50), white=(253, 248, 240), shade=(196, 180, 166),
    black=(40, 29, 27), brown=(104, 56, 34), cream=(230, 204, 172)).items()}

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
    return sum(w * np.clip(1 - field(p + n * d) / d, 0, 1) for d, w in ((5, .45), (14, .55)))


def paint(p, n, fur=None):
    """fur: height, root and tint of the stroke at each point, from fur.groom."""
    s = np.where(p[:, :1] < 0, [-1, 1, 1], [1, 1, 1])
    p, n = p * s, n * s
    x, f, z = p.T
    H, root, tint = fur if fur is not None else (np.full(len(p), .6), p, np.zeros(len(p)))
    o = np.abs(root * [1, 0, 0]) + root * [0, 1, 1]                     # large areas change stroke by stroke
    ox, of, oz = (p + (o - p) * .85).T
    c = np.broadcast_to(C["orange"], p.shape).copy()

    def mix(col, m):
        nonlocal c
        c = c + (C[col] - c) * np.clip(m, 0, 1)[:, None]

    mix("light", .5 * ss(20, 70, oz) * ss(-60, 20, of))
    mix("light", .75 * ss(24, 8, ox) * ss(50, 90, of))                                   # bridge of the nose
    mix("deep", .55 * ss(-50, -120, of) * ss(-60, 40, oz))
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
    edge = np.interp(of, [-66, -40, -10, 25, 58, 80, 102, 125, 150, 172], [-34, 0, 9, -2, -15, -30, -42, -36, -30, -30])
    axis = np.array([0, -92., -106]) / 140.4
    r = np.stack([ox, of, oz], 1) - np.array([0, -58., -22])
    r = r - (r @ axis)[:, None] * axis
    throat = np.degrees(np.arctan2(ox, r @ np.array([0, .755, -.656])))
    white = np.maximum(ss(1, -1, oz - edge) * ss(-76, -72, of),
                       ss(1.5, -1.5, throat - 66) * ss(30, 0, oz) * ss(20, -10, of))
    mix("white", white)
    mix("brown", .8 * ss(10, 0, line([(27, 98, -30), (24, 112, -40)], [2, 5])))        # smudge behind the whisker pad
    mix("black", ss(1.5, -1.5, line([corner, corner + [17, -26, 0], corner + [22, -48, -5]], [4.8, 3.2, .3])) * ss(0, 1, 40 - q @ head.GAZE))
    lids = head.lid_opening(p)
    rim = np.where(q @ up > -4, 5.0, 2.6)                                             # thick upper lid, fine lower rim
    mix("black", ss(rim, rim - 1.6, lids) * ss(head.BALL_R + 12, head.BALL_R + 8, ball))
    # Mouth and the parting under the nose
    mix("black", ss(2.6, 1.3, np.abs(z - head.mouth_line(f))) * ss(51, 56, f) * (x < 52))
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
    inside = np.maximum(on * ss(-34, -30, v), cup) * ss(-.25, .15, nm @ face)
    mix("black", on * (1 - inside) * ss(.30, .62, u + tint * .05))
    mix("cream", inside)
    deep = inside * ss(4, -8, v)
    mix("brown", deep * .9)
    mix("black", deep * ss(0, -14, v) * .85)
    # Strokes: lighter towards their points, darker where they part; deep hollows get a soft shade
    pale = ss(.35, .75, c.min(1))[:, None]                              # white fur has cool, light shadows
    bare = ss(.16, .28, c.max(1))[:, None]                              # nothing on black
    part = np.array([.70, .58, .54]) * (1 - pale) + np.array([.84, .84, .87]) * pale
    c = c * (1 - bare * (1 - part) * (.75 * ss(.62, .22, H))[:, None])
    c = c + (np.array([255, 226, 180]) / 255 - c) * (bare * (1 - pale) * (.20 * ss(.62, .95, H))[:, None])
    c = c * (1 + bare * (1 - .6 * pale) * .055 * tint[:, None])
    dark = np.array([.74, .66, .62]) * (1 - pale) + np.array([.84, .83, .86]) * pale
    c = c * (1 - (1 - dark) * np.clip(hollow(p, n) * 1.1, 0, 1)[:, None])
    return np.clip(c, 0, 1)
