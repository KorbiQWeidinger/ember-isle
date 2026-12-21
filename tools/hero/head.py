"""Head, ears and neck. The midline profile comes from the side view, the outline from the front view."""
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline
from scipy.ndimage import gaussian_filter
from geo import *

pi = np.pi
# z -> halfwidth, front (midline, without nose and lips), back limit
HEAD = table([
    (1.602, .020, .030, -.040), (1.597, .040, .050, -.060), (1.585, .058, .068, -.078), (1.565, .072, .0880, -.088), (1.545, .079, .1020, -.092),
    (1.52, .0815, .1115, -.098), (1.50, .0815, .1150, -.092), (1.485, .0815, .1135, -.085), (1.47, .0815, .1095, -.075), (1.455, .0810, .1085, -.060),
    (1.44, .0795, .1090, -.045), (1.42, .0750, .1095, -.028), (1.40, .0665, .1095, -.012), (1.385, .0570, .1065, .002), (1.375, .0480, .1040, .014),
    (1.366, .0380, .1010, .026), (1.359, .0260, .0950, .038), (1.3545, .0130, .0840, .050)])
EYE_X, EYE_Z, EYE_C, EYE_R = .0420, 1.4675, np.array([.0405, .0715, 1.4672]), .0245


def lid(x):
    """Upper and lower eyelid height at |x|, measured on the front view."""
    up = PchipInterpolator([.0205, .0235, .030, .038, .046, .054, .060, .0645], [1.4600, 1.4648, 1.4728, 1.4764, 1.4768, 1.4745, 1.4708, 1.4664])
    lo = PchipInterpolator([.0205, .0250, .032, .040, .048, .056, .0645], [1.4600, 1.4587, 1.4572, 1.4565, 1.4568, 1.4596, 1.4664])
    x = np.clip(np.abs(x), .0205, .0645)
    return up(x), lo(x)


def g(d, s):
    return np.exp(-(d / s) ** 2)


LO, UP, EPS = 1.4580, 1.4745, .0004  # rows that become the lid edges


def face():
    zs = np.unique(np.concatenate([[1.3545, 1.356, 1.358, 1.361], np.linspace(1.365, 1.385, 7), np.linspace(1.3875, 1.408, 14), np.linspace(1.4105, 1.434, 14), np.linspace(1.4375, 1.452, 6),
                                   [1.4545, 1.4565, LO, LO + EPS], np.linspace(LO + .002, UP - .002, 8), [UP - EPS, UP, UP + .0012, UP + .003, UP + .0055, UP + .0085], np.linspace(1.487, 1.52, 8), [1.533, 1.545, 1.555, 1.568, 1.585, 1.597, 1.602]]))
    # columns by x on the front, denser over nose and eyes
    q = np.unique(np.concatenate([np.linspace(0, .0195, 11), np.linspace(.0205, .0645, 19), [.067, .070, .073, .076, .0785, .0800, .0810]])) / .0815
    q = np.clip(q, 0, 1)
    p = 2.35
    t_front = np.arcsin(q ** (p / 2))
    t = np.concatenate([t_front, [pi / 2, pi / 2 + .12, pi / 2 + .28, pi / 2 + .5]])
    t = np.concatenate([-t[::-1][:-1], t])
    cx = np.concatenate([q, np.ones(4)]) * .0815
    cx = np.concatenate([cx[::-1][:-1], cx])
    # bend the rows next to the eyes so that they run along the lids
    Z = np.repeat(zs[:, None], len(t), 1)
    up, lo = lid(cx)
    out = np.clip(np.maximum(.0205 - cx, cx - .0645) / .014, 0, 1)
    out = out * out * (3 - 2 * out)
    for j in range(len(t)):
        w = np.interp(zs, [1, 1.436, LO, UP, 1.500, 2], [1, 1.436, lo[j], up[j], 1.500, 2])
        Z[:, j] = w * (1 - out[j]) + zs * out[j]
    v = HEAD(Z)
    w, F0, bk = v[..., 0], v[..., 1], v[..., 2]
    m = np.maximum(np.minimum(0, F0 - .02), bk + .3 * (F0 - bk))
    s, c = np.sin(t)[None], np.cos(t)[None]
    X = w * sgnpow(s, 2 / p)
    Fw = m + np.where(c > 0, F0 - m, m - bk) * sgnpow(c, 2 / p)
    ax = np.abs(X)
    front = np.clip((Fw - .015) / .04, 0, 1)

    d = np.zeros_like(X)
    # nose: ridge height above the base profile by z (side view), width by z (front view).
    # Sampling higher up towards the sides rounds the underside and lifts the wings.
    ridge = PchipInterpolator([1.4105, 1.4150, 1.4185, 1.4225, 1.4270, 1.4325, 1.440, 1.450, 1.460, 1.470, 1.482, 1.495], [0, .0012, .0085, .0166, .0178, .0166, .0116, .0066, .0032, .0012, .0, 0])
    width = PchipInterpolator([1.4105, 1.418, 1.426, 1.433, 1.442, 1.455, 1.47, 1.495], [.0088, .0094, .0102, .0104, .0100, .0098, .0110, .013])
    zz = np.clip(Z - 9.0 * ax ** 2, 1.4105, 1.495)
    d += ridge(zz) * np.exp(-(ax / width(np.clip(Z, 1.4105, 1.495))) ** 2)
    d += .0020 * g(ax, .0085) * g(Z - 1.4265, .0070)                  # soft ball of the tip
    d += .0052 * g(ax - .0128, .0046) * g(Z - 1.4232, .0050)          # wings
    d -= .0010 * g(ax - .0125, .0026) * g(Z - 1.4300, .0050)          # crease above the wing
    d -= .0028 * g(ax - .0060, .0030) * g(Z - 1.4175, .0024)          # nostrils
    # lips: cupid's bow, fuller lower lip, corners tucked in
    mw = np.clip(1 - (ax / .0262) ** 2, 0, 1)
    curve = 1.3958 + .0006 * np.cos(ax / .0262 * pi) + .0012 * (ax / .026) ** 2
    bow = .0054 + .0011 * g(ax - .0060, .0045) - .0010 * g(ax, .0032)
    d += .0072 * np.exp(-np.abs((Z - (curve + bow * .55)) / (bow * .80)) ** 2.4) * mw ** .7 * (1 - .22 * g(ax, .0030))
    d += .0078 * np.exp(-np.abs((Z - (curve - .0050)) / .0050) ** 2.4) * np.clip(1 - (ax / .0225) ** 2, 0, 1) ** .8
    d -= .0050 * g(Z - curve, .0011) * np.clip(1 - (ax / .0275) ** 4, 0, 1)
    d -= .0026 * g(ax - .0275, .0040) * g(Z - 1.3965, .0050)          # mouth corners
    d -= .0045 * g(Z - 1.3800, .0060) * g(ax, .018)                   # under the lower lip
    d += .0030 * g(Z - 1.3670, .0080) * g(ax, .016)                   # chin
    d -= .0014 * g(ax, .0035) * g(Z - 1.4085, .006)                   # philtrum
    d += .0045 * g(ax - .047, .020) * g(Z - 1.434, .016)              # cheeks
    d += .0040 * g(ax - .040, .022) * g(Z - 1.4935, .008)             # brow ridge
    d -= .0042 * g(ax - .022, .009) * g(Z - 1.470, .012)              # inner eye socket
    d = gaussian_filter(d, (.6, .6))
    Y = Fw + d * front

    # eyes: lids wrap the eyeball, the opening shows the ball itself
    ex, ez = ax - EYE_C[0], Z - EYE_C[2]
    r2 = ex ** 2 + ez ** 2
    ball = EYE_C[1] + np.sqrt(np.clip(EYE_R ** 2 - r2, 0, None))
    lidr = EYE_R + .0024
    lids = EYE_C[1] + np.sqrt(np.clip(lidr ** 2 - r2, 1e-8, None))
    ux = (ax - .0425) / .030
    uz = np.where(Z > 1.4665, (Z - 1.4665) / .0205, (Z - 1.4665) / .0185)
    k = np.clip(1.35 - np.sqrt(ux ** 2 + uz ** 2), 0, .6) / .6
    k = k * k * (3 - 2 * k) * front
    Y = Y * (1 - k) + np.maximum(lids, Y - .006) * k
    # crease above the upper lid
    Y -= .0016 * g(Z - (up + .0050), .0018) * np.clip(1 - ((ax - .042) / .024) ** 2, 0, 1)
    inside = (cx > .0206) & (cx < .0644) & (zs[:, None] < UP - EPS / 2) & (zs[:, None] > LO + EPS / 2)
    Y = np.where(inside, np.minimum(ball, Y - .0008), Y)
    G = np.stack([X, Y, Z], 2)
    p = grid_part('head', G, flip=True, bone='head', cls='face')
    p.eye = inside.ravel()
    # unwrap as a front view that rolls on round the sides, so that the painted face lands undistorted
    r = np.abs(zs - 1.46).argmin()
    roll = np.concatenate([[0], np.cumsum(np.hypot(np.diff(X[r]), np.diff(Fw[r])))])
    p.UV = np.stack([np.repeat(roll[None], len(zs), 0), Z], 2).reshape(-1, 2)
    # shade a softer face than the geometry: the painting already carries its own soft shadows
    soft = G.copy()
    soft[..., 1] = Fw + (Y - Fw) * np.where(inside | (k > .5), .70, .40)
    soft[..., 1] = gaussian_filter(soft[..., 1], (.7, .7))
    a, b = np.gradient(soft, axis=1), np.gradient(soft, axis=0)
    n = np.cross(a, b)
    n *= np.sign(np.sum(n * (G - [0, 0, 1.47]), 2, keepdims=True).mean())
    n = gaussian_filter(n, (1.3, .6, 0))  # area weighted, so rows squeezed together at the eye corners do not count
    n = -n if n[len(n) // 2, n.shape[1] // 2, 1] < 0 else n
    p.N = (n / (np.linalg.norm(n, axis=2, keepdims=True) + 1e-12)).reshape(-1, 3)
    return p


def lashes():
    parts = []
    for sx in (1, -1):
        x = np.linspace(.0225, .0660, 13)
        up, _ = lid(x)
        up = up + np.interp(x, [.058, .066], [0, .0004])
        r2 = (x - EYE_C[0]) ** 2 + (up - EYE_C[2]) ** 2
        f = EYE_C[1] + np.sqrt(np.clip((EYE_R + .0025) ** 2 - r2, 1e-8, None))
        L = np.interp(x, [.022, .035, .055, .066], [.0008, .0022, .0034, .0028])
        a = np.stack([x * sx, f - .0015, up - .0008], 1)
        out = np.stack([np.interp(x, [.022, .066], [-.1, .75]) * sx, np.full(13, .85), np.full(13, .42)], 1)
        b = a + out * L[:, None]
        c = np.stack([x * sx, f - .0010, up + .0016], 1)
        G = np.stack([a, b, c], 0)
        q = grid_part('l', G, flip=sx > 0)
        q2 = grid_part('l', G, flip=sx < 0)
        parts += [q, q2]
    join('lashes', parts, bone='head', cls='lash')


def ear():
    """Long pointed ear, outline from the side view, spread from the front view."""
    # outline (f, z): from the lobe round the back to the tip and down the front
    lobe, tip = np.array([-.004, 1.428]), np.array([-.054, 1.500])
    back = CubicSpline([0, .3, .65, 1], [[-.003, 1.4275], [-.021, 1.441], [-.040, 1.468], [-.0545, 1.5005]])
    frnt = CubicSpline([0, .3, .65, 1], [[.001, 1.4290], [.004, 1.458], [-.010, 1.4855], [-.0545, 1.5005]])
    n, m = 17, 13
    V = np.linspace(0, 1, n)
    A, B = back(V), frnt(V)
    k = np.linspace(0, 1, m)
    out, inn = [], []
    for i, v in enumerate(V):
        row_o, row_i = [], []
        for kk in k:
            f, z = A[i] * (1 - kk) + B[i] * kk
            # distance out of the head grows towards the back rim and the tip
            u = (.004 - f) / .058
            x = .0870 + .044 * np.clip(u, 0, 1) ** 1.05 + .004 * v
            w = min(1, 4 * kk * (1 - kk)) * np.sin(min(1, v * 1.15 + .12) * pi) ** .5 if v < 1 else 0
            row_o.append((x - .0125 * w - .0010, f - .003 * w, z))  # back of the ear is behind the bowl
            bowl = .0120 * w * (1 if v > .1 else v * 10)
            edge = .0032 * (g(kk - .08, .08) + g(kk - .94, .08)) + .0045 * g(kk - .55, .09) * g(v - .42, .22)  # rolled rim, inner fold
            row_i.append((x - bowl * .9 + edge + .0012, f - bowl * .2 + .001, z))
        out.append(row_o); inn.append(row_i)
    O, I = np.array(out), np.array(inn)
    a, b = grid_part('e', I), grid_part('e', O, flip=True)
    p = join('ear.L', [a, b], bone='head', cls='ear')
    rim(p, n, m)
    p.mirrored('ear.R')


def neck():
    N = table([(1.28, .055, .040, -.062), (1.31, .049, .036, -.056), (1.34, .046, .040, -.052), (1.37, .046, .046, -.050), (1.41, .050, .045, -.050)])
    loft('neck', N, np.linspace(1.28, 1.41, 8), n=24, p=2.0, bone='neck', cls='skin')


def build():
    face(); lashes(); ear(); neck()
