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
    up = PchipInterpolator([.0205, .0235, .030, .038, .046, .054, .060, .0645], [1.4600, 1.4660, 1.4745, 1.4785, 1.4788, 1.4760, 1.4715, 1.4668])
    lo = PchipInterpolator([.0205, .0250, .032, .040, .048, .056, .0645], [1.4600, 1.4580, 1.4558, 1.4550, 1.4555, 1.4590, 1.4668])
    x = np.clip(np.abs(x), .0205, .0645)
    return up(x), lo(x)


def g(d, s):
    return np.exp(-(d / s) ** 2)


def face():
    zs = np.unique(np.concatenate([[1.3545, 1.356, 1.358, 1.361], np.linspace(1.365, 1.385, 6), np.linspace(1.388, 1.408, 11), np.linspace(1.411, 1.434, 11), np.linspace(1.438, 1.452, 5),
                                   np.linspace(1.4535, 1.482, 20), np.linspace(1.485, 1.52, 9), [1.533, 1.545, 1.555, 1.568, 1.585, 1.597, 1.602]]))
    # columns by x on the front, denser over nose and eyes
    q = np.unique(np.concatenate([np.linspace(0, .022, 10), np.linspace(.022, .066, 21), [.069, .072, .075, .0775, .0795, .0808]])) / .0815
    q = np.clip(q, 0, 1)
    p = 2.35
    t_front = np.arcsin(q ** (p / 2))
    t = np.concatenate([t_front, [pi / 2, pi / 2 + .12, pi / 2 + .28, pi / 2 + .5]])
    t = np.concatenate([-t[::-1][:-1], t])
    G = []
    for z in zs:
        w, F0, bk = HEAD(z)
        m = max(min(.0, F0 - .02), bk + .3 * (F0 - bk))
        s, c = np.sin(t), np.cos(t)
        x = w * sgnpow(s, 2 / p)
        f = m + np.where(c > 0, F0 - m, m - bk) * sgnpow(c, 2 / p)
        G.append(np.stack([x, f, np.full_like(x, z)], 1))
    G = np.array(G)
    X, Fw, Z = G[..., 0].copy(), G[..., 1].copy(), G[..., 2].copy()
    ax = np.abs(X)
    front = np.clip((Fw - .015) / .04, 0, 1)

    d = np.zeros_like(X)
    # nose: ridge height above the base profile by z (side view), width by z (front view)
    ridge = PchipInterpolator([1.409, 1.4145, 1.4175, 1.4205, 1.4255, 1.432, 1.440, 1.450, 1.460, 1.470, 1.482, 1.495], [0, .0005, .0035, .0125, .0205, .0195, .0130, .0070, .0030, .0010, .0, 0])
    width = PchipInterpolator([1.409, 1.418, 1.426, 1.433, 1.442, 1.455, 1.47, 1.495], [.0125, .0125, .0118, .0102, .0088, .0082, .0085, .010])
    rz, wz = ridge(np.clip(Z, 1.409, 1.495)), width(np.clip(Z, 1.409, 1.495))
    d += rz * np.exp(-(ax / wz) ** 2.0)
    d += .0070 * g(ax - .0138, .0058) * g(Z - 1.4240, .0058)          # nostril wings
    d -= .0030 * g(ax - .0068, .0040) * g(Z - 1.4165, .0030)          # nostrils
    # lips
    mw = np.clip(1 - (ax / .0275) ** 2, 0, 1)
    curve = 1.3960 + .0018 * (ax / .027) ** 2
    d += .0078 * g(Z - (curve + .0048), .0052) * mw ** .8 * (1 - .18 * g(ax, .004))
    d += .0062 * g(Z - (curve - .0062), .0056) * np.clip(1 - (ax / .024) ** 2, 0, 1)
    d -= .0052 * g(Z - curve, .0016) * np.clip(1 - (ax / .0290) ** 4, 0, 1)
    d -= .0045 * g(Z - 1.3800, .0060) * g(ax, .018)                   # under the lower lip
    d += .0030 * g(Z - 1.3670, .0080) * g(ax, .016)                   # chin
    d -= .0014 * g(ax, .0035) * g(Z - 1.4085, .006)                   # philtrum
    d += .0045 * g(ax - .047, .020) * g(Z - 1.434, .016)              # cheeks
    d += .0040 * g(ax - .040, .022) * g(Z - 1.4935, .008)             # brow ridge
    d -= .0060 * g(ax - .021, .008) * g(Z - 1.472, .012)              # inner eye socket
    d = gaussian_filter(d, (.8, .8))
    Y = Fw + d * front

    # eyes: lids wrap the eyeball, the opening shows the ball itself
    ex, ez = ax - EYE_C[0], Z - EYE_C[2]
    r2 = ex ** 2 + ez ** 2
    ball = EYE_C[1] + np.sqrt(np.clip(EYE_R ** 2 - r2, 0, None))
    lidr = EYE_R + .0030
    lids = EYE_C[1] + np.sqrt(np.clip(lidr ** 2 - r2, 1e-8, None))
    up, lo = lid(ax)
    ux = (ax - .0425) / .030
    uz = np.where(Z > 1.4665, (Z - 1.4665) / .0205, (Z - 1.4665) / .0185)
    k = np.clip(1.35 - np.sqrt(ux ** 2 + uz ** 2), 0, .6) / .6
    k = k * k * (3 - 2 * k) * front
    Y = Y * (1 - k) + np.maximum(lids, Y - .006) * k
    # crease above the upper lid
    Y -= .0016 * g(Z - (up + .0062), .0022) * np.clip(1 - ((ax - .042) / .024) ** 2, 0, 1)
    inside = (ax > .0207) & (ax < .0643) & (Z < up) & (Z > lo)
    Y = np.where(inside, np.minimum(ball, Y - .0008), Y)
    G = np.stack([X, Y, Z], 2)
    p = grid_part('head', G, flip=True, bone='head', cls='face')
    p.eye = inside.ravel()
    # shade a softer face than the geometry: the painting already carries its own soft shadows
    soft = G.copy()
    soft[..., 1] = Fw + (Y - Fw) * np.where(inside | (k > .5), .65, .38)
    soft[..., 1] = gaussian_filter(soft[..., 1], (1.2, 1.2))
    a, b = np.gradient(soft, axis=1), np.gradient(soft, axis=0)
    n = np.cross(a, b)
    n *= np.sign(np.sum(n * (G - [0, 0, 1.47]), 2, keepdims=True).mean())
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
        f = EYE_C[1] + np.sqrt(np.clip((EYE_R + .0032) ** 2 - r2, 1e-8, None))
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
    n, m = 15, 9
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
            x = .0800 + .049 * np.clip(u, 0, 1) ** 1.05 + .004 * v
            w = min(1, 4 * kk * (1 - kk)) * np.sin(min(1, v * 1.15 + .12) * pi) ** .5 if v < 1 else 0
            row_o.append((x - .0090 * w - .0010, f - .003 * w, z))  # back of the ear is behind the bowl
            bowl = .0050 * w * (1 if v > .1 else v * 10)
            edge = .0022 * (g(kk - .10, .10) + g(kk - .92, .10))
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
