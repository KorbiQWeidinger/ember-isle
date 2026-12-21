"""Colours of the head: a few clear areas, sampled from the concept art and painted by position.
The oranges are greyer here than in the art because the light in the game makes them stronger.

`paint(p, n)` takes points in millimetres (see head.py) and normals, any side, and returns sRGB 0..1.
"""
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
import head

C = {k: np.array(v) / 255. for k, v in dict(
    orange=(210, 122, 70), light=(226, 160, 106), deep=(178, 88, 50), white=(240, 233, 222), shade=(196, 180, 166),
    black=(40, 29, 27), brown=(104, 56, 34), cream=(230, 204, 172)).items()}
_n = gaussian_filter(np.random.default_rng(5).standard_normal((64,) * 3), 1.1, mode="wrap")
_n /= _n.std()


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(p, size):
    return map_coordinates(_n, (p / size).T, order=1, mode="grid-wrap")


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


def flow(p, n):
    """The lie of the fur."""
    e = np.stack([.35 * np.ones(len(p)), -np.ones(len(p)), np.where(p[:, 2] > 20, .15, -.4)], 1)
    neck = ss(-60, -100, p[:, 1])[:, None] * ss(60, 20, p[:, 2])[:, None]
    e = e * (1 - neck) + neck * np.array([0, -.65, -.75])
    e -= n * (e * n).sum(1, keepdims=True)
    return e / np.maximum(np.linalg.norm(e, axis=1, keepdims=True), 1e-6)


def paint(p, n, crease=None):
    p = p * np.where(p[:, :1] < 0, [-1, 1, 1], [1, 1, 1])
    n = n * 1.0
    x, f, z = p.T
    e = flow(p, n)
    lock = sum(noise(p + e * s, 3.0) for s in np.linspace(-13, 13, 13)) / 13 * 2.4      # brush strokes along the fur
    c = np.broadcast_to(C["orange"], p.shape).copy()

    def mix(col, m):
        nonlocal c
        c = c + (C[col] - c) * np.clip(m, 0, 1)[:, None]

    mix("light", .75 * ss(20, 70, z) * ss(-60, 20, f))
    mix("light", .75 * ss(24, 8, x) * ss(50, 90, f))                                   # bridge of the nose
    mix("deep", .55 * ss(-50, -120, f) * ss(-60, 40, z))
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
    edge = np.interp(f, [-66, -40, -10, 25, 58, 80, 102, 125, 150, 172], [-34, 0, 9, -2, -15, -30, -42, -36, -30, -30])
    axis = np.array([0, -92., -106]) / 140.4
    r = p - np.array([0, -58., -22])
    r = r - (r @ axis)[:, None] * axis
    throat = np.degrees(np.arctan2(x, r @ np.array([0, .755, -.656])))
    white = np.maximum(ss(3.5, -3.5, z - edge + lock * 1.3) * ss(-74, -62, f + lock),
                       ss(5, -5, throat - 58 + lock * 2) * ss(30, 0, z) * ss(20, -10, f))
    mix("white", white)
    mix("brown", .8 * ss(10, 0, line([(27, 98, -30), (24, 112, -40)], [2, 5])))        # smudge behind the whisker pad
    mix("black", ss(1.5, -1.5, line([corner, corner + [17, -26, 0], corner + [22, -48, -5]], [4.6, 3.0, .3])) * ss(0, 1, 40 - q @ head.GAZE))
    lids = head.lid_opening(p)
    mix("black", ss(4.6, 2.8, lids) * ss(36, 32, ball))
    # Mouth and the parting under the nose
    mix("black", ss(3.0, 1.5, np.abs(z - head.mouth_line(f))) * ss(54, 62, f) * (x < 52))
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
    mix("black", on * (1 - inside) * ss(.30, .62, u + lock * .025))
    mix("cream", inside)
    deep = inside * ss(4, -8, v)
    mix("brown", deep * .9)
    mix("black", deep * ss(0, -14, v) * .85)
    # Locks: lighter towards their tips, darker in the creases
    if crease is None:
        crease = hollow(p, n)
    c = c * (1 + .02 * lock)[:, None]
    dark = np.array([.74, .66, .62])
    c = c * (1 - (1 - dark) * np.clip(crease * 1.15, 0, 1)[:, None])
    return np.clip(c, 0, 1)
