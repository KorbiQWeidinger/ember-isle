"""Fur carved into the sculpt: overlapping tapered strokes that follow the lie of the coat.

`groom(v, n)` takes the bare head (millimetres, see head.py) and returns, for every point,
the height of the fur 0..1, how far it stands out in millimetres, the root of the stroke that covers
it (coat.py takes its colour from there, so colour borders end in points of fur) and a number that
differs from stroke to stroke.
"""
import numpy as np
from scipy.spatial import cKDTree
import head


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def flow(p, n):
    """The lie of the fur: back over the head, down the cheeks and the neck, up the ears."""
    x, f, z = p.T
    cheek = ss(12, -30, z)
    e = np.stack([(.35 + .25 * cheek) * np.clip(x / 30, 0, 1), -np.ones(len(p)), .12 - .55 * cheek], 1)
    neck = (ss(-60, -100, f) * ss(70, 20, z))[:, None]
    e = e * (1 - neck) + neck * np.array([0, -.65, -.75])
    chin = (ss(-70, -100, z) * ss(-80, -30, f))[:, None]
    e = e * (1 - chin) + chin * np.array([.1, -.35, -.95])
    ear = (ss(84, 104, z) * ss(36, 46, x))[:, None]
    e = e * (1 - ear) + ear * np.array([.45, -.1, 1.])
    e = e - n * (e * n).sum(1, keepdims=True)
    return e / np.maximum(np.linalg.norm(e, axis=1, keepdims=True), 1e-6)


def scale(p):
    """Size of a stroke in millimetres: fine on the muzzle, broad on the neck."""
    x, f, z = p.T
    h = np.interp(f, [-150, -90, -40, 20, 70, 120, 160], [15, 14, 11.5, 8.5, 6, 4.2, 3.2])
    on = ss(70, 110, z) * ss(26, 50, x)
    h = h * (1 - on) + 8 * on
    eye = np.linalg.norm(p - head.BALL, axis=1)
    return np.minimum(h, np.interp(eye, [30, 60, 90], [3.6, 7, 20]))


def groove(num, far, lat):
    """0 in a groove, 1 on the ridges between them; about three run along each large lock."""
    return .5 + .5 * np.cos(2 * np.pi * (1.45 * lat + .30 * np.sin(num * 7.) + .16 * np.sin(5 * far + num)))


def groom(v, n, seed=3):
    s = np.where(v[:, :1] < 0, -1., 1.)
    p, n = v * np.hstack([s, s * 0 + 1, s * 0 + 1]), n * np.hstack([s, s * 0 + 1, s * 0 + 1])
    rng = np.random.default_rng(seed)
    h = scale(p)
    order = rng.permutation(len(v))
    roots = []
    for lo in (0, 4, 5.5, 7.5, 10, 13):                  # one root per cell, cells as large as the strokes
        hi = {0: 4, 4: 5.5, 5.5: 7.5, 7.5: 10, 10: 13, 13: 99}[lo]
        i = order[(h[order] >= lo) & (h[order] < hi)]
        if len(i):
            cell = np.floor(v[i] / np.clip((lo + min(hi, 16)) / 2, 3.2, 14.5)).astype(int)
            roots.append(i[np.unique(cell, axis=0, return_index=True)[1]])
    roots = np.concatenate(roots)
    m = len(roots)
    rp, rn, rh, rs = v[roots], n[roots] * np.hstack([s, s * 0 + 1, s * 0 + 1])[roots], h[roots], s[roots]
    e = flow(p[roots], n[roots]) * np.hstack([rs, rs * 0 + 1, rs * 0 + 1])
    side = np.cross(rn, e)
    e = e + side * rng.normal(0, .13, m)[:, None]
    e /= np.linalg.norm(e, axis=1, keepdims=True)
    side = np.cross(rn, e)
    length, wide = rh * rng.uniform(3.6, 6.0, m), rh * rng.uniform(.55, .85, m)
    bend, lift, tint = rng.uniform(-.22, .22, m), rng.uniform(-.12, .12, m), rng.uniform(-1, 1, m)
    vn = n * np.hstack([s, s * 0 + 1, s * 0 + 1])
    dist, near = cKDTree(rp + e * length[:, None] * .5).query(v, k=64, workers=4)
    H, top = np.full(len(v), -1.), near[:, 0].copy()
    for k in range(near.shape[1]):
        j = near[:, k]
        q = v - rp[j]
        u = (q * e[j]).sum(1) / length[j]
        a = (q * side[j]).sum(1) - bend[j] * length[j] * .5 * np.sin(np.pi * np.clip(u, 0, 1) * 1.2)
        uu = np.clip(u, 0, 1)
        w = wide[j] * 1.55 * uu ** .35 * (1 - uu) ** .65 + 1e-3
        t = 1 - (a / w) ** 2
        g = np.where((u > 0) & (u < 1) & (t > 0) & ((vn * rn[j]).sum(1) > .25),
                     np.maximum(t, 0) ** .6 * (.42 + .5 * uu) + lift[j], -1)
        better = g > H
        H, top = np.where(better, g, H), np.where(better, j, top)
    H = np.where(H < 0, .45, np.clip(H, .36, 1))                      # no pits where strokes leave a gap
    # How deep it is carved. Not on the lids, lips, nose or inside the ears
    x, f, z = p.T
    eye = head.lid_opening(p)
    ball = np.linalg.norm(p - head.BALL, axis=1)
    amp = np.interp(f, [-70, 0, 40], [.06, .10, .15]) * h * ss(3, 15, np.where(ball < 50, eye, 99))
    amp *= ss(3, 9, np.where(f > 48, np.abs(z - head.mouth_line(f)), 99)) * ss(158, 135, f)
    amp *= 1 - .9 * ss(94, 106, z) * (x > 36) * (n[:, 1] > .1)
    # Broad grooves along the large locks
    near, num, far, lat = head.big_locks(p)
    wide_ = np.array([r[3] for r, _ in head.ALL])[num]
    out = amp * (H - .55) * (1 - .6 * ss(3, 1, near))
    out += .075 * wide_ * (groove(num, far, lat) - .6) * ss(2.5, .5, near) * ss(.08, .35, far) * ss(1, .9, far)
    return H, out, rp[top], tint[top]
