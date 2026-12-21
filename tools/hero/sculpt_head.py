"""Fine sculpt of her head as a signed distance field: skull, eyelids, nose, lips and ears.

Every position is measured on the sheet (side view: forward and height, front view: sideways and height).
Only her left half is computed and mirrored. usage: sculpt_head.py VOXEL OUT.npz
"""
import sys
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline
from scipy.ndimage import gaussian_filter, distance_transform_edt
from skimage.measure import marching_cubes

EYE, R = np.array([.0420, .0742, 1.4672]), .0245


def tab(rows):
    a = np.array(sorted(rows), float)
    return PchipInterpolator(a[:, 0], a[:, 1:], axis=0)


# z -> halfwidth (front view), front profile without nose and lips (side view), back
SKULL = tab([(1.3555, .010, .0880, .060), (1.3568, .0190, .0965, .048), (1.3592, .0265, .1010, .040), (1.364, .0345, .1030, .030), (1.3715, .0420, .1035, .018), (1.385, .0560, .1035, -.002),
             (1.40, .0675, .1060, -.018), (1.415, .0728, .1080, -.030), (1.43, .0755, .1085, -.042), (1.455, .0780, .1080, -.062), (1.47, .0780, .1085, -.075),
             (1.485, .0785, .1135, -.085), (1.50, .0790, .1155, -.092), (1.52, .0790, .1140, -.098), (1.545, .0780, .1060, -.095), (1.565, .0715, .0930, -.090),
             (1.585, .0580, .0720, -.080), (1.597, .0400, .0500, -.062), (1.603, .020, .030, -.040), (1.606, .004, .0, -.01)])
NECK = tab([(1.27, .056, .040, -.062), (1.31, .049, .036, -.056), (1.34, .0455, .038, -.052), (1.37, .0455, .036, -.050), (1.42, .046, .030, -.050)])


class Field:
    def __init__(s, h):
        s.h, s.lo, hi = h, np.array([-3 * h, -.112, 1.285]), np.array([.142, .142, 1.612])
        s.n = np.ceil((hi - s.lo) / h).astype(int)
        s.ax = [(s.lo[i] + np.arange(s.n[i]) * h).astype(np.float32) for i in range(3)]
        s.D = np.full(s.n, .05, np.float32)

    def box(s, lo, hi):
        i = [np.clip(((np.array([lo[k], hi[k]]) - s.lo[k]) / s.h + [0, 1]).astype(int), 0, s.n[k]) for k in range(3)]
        sl = tuple(slice(*q) for q in i)
        return sl, (s.ax[0][sl[0]][:, None, None], s.ax[1][sl[1]][None, :, None], s.ax[2][sl[2]][None, None, :])

    def add(s, lo, hi, f, k):
        sl, P = s.box(lo, hi)
        d, e = s.D[sl], f(*P).astype(np.float32)
        t = np.clip(.5 + .5 * (d - e) / k, 0, 1)
        s.D[sl] = d * (1 - t) + e * t - k * t * (1 - t)

    def cut(s, lo, hi, f, k):
        sl, P = s.box(lo, hi)
        d, e = s.D[sl], -f(*P).astype(np.float32)
        t = np.clip(.5 - .5 * (d - e) / k, 0, 1)
        s.D[sl] = d * (1 - t) + e * t + k * t * (1 - t)

    def push(s, lo, hi, f):
        """Raise (positive) or carve the surface by a smooth amount."""
        sl, P = s.box(lo, hi)
        s.D[sl] -= f(*P).astype(np.float32)


def rot(ax, ay, az):
    c, s = np.cos, np.sin
    X = np.array([[1, 0, 0], [0, c(ax), -s(ax)], [0, s(ax), c(ax)]])
    Y = np.array([[c(ay), 0, s(ay)], [0, 1, 0], [-s(ay), 0, c(ay)]])
    Z = np.array([[c(az), -s(az), 0], [s(az), c(az), 0], [0, 0, 1]])
    return Z @ Y @ X


def ell(c, r, a=(0, 0, 0)):
    M, r = rot(*a).T, np.array(r)

    def f(x, y, z):
        d = (x - c[0], y - c[1], z - c[2])
        q = [M[i, 0] * d[0] + M[i, 1] * d[1] + M[i, 2] * d[2] for i in range(3)]
        k0 = np.sqrt(sum((q[i] / r[i]) ** 2 for i in range(3)))
        k1 = np.sqrt(sum((q[i] / r[i] ** 2) ** 2 for i in range(3)))
        return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
    m = max(r) + .035
    return np.array(c) - m, np.array(c) + m, f


def tube(P, r, flat=1.0):
    """Round cone chain through points; flat < 1 squeezes it in z."""
    P, r = np.array(P, float), np.array(r, float)

    def f(x, y, z):
        best = None
        for a, b, ra, rb in zip(P[:-1], P[1:], r[:-1], r[1:]):
            ab = (b - a) * [1, 1, 1 / flat]
            px, py, pz = x - a[0], y - a[1], (z - a[2]) / flat
            t = np.clip((px * ab[0] + py * ab[1] + pz * ab[2]) / (ab @ ab), 0, 1)
            d = np.sqrt((px - t * ab[0]) ** 2 + (py - t * ab[1]) ** 2 + (pz - t * ab[2]) ** 2) - (ra + (rb - ra) * t)
            best = d if best is None else np.minimum(best, d)
        return best * min(1, flat ** .5)
    m = r.max() + .030
    return P.min(0) - m, P.max(0) + m, f


def g(d, s):
    return np.exp(-(d / s) ** 2)


# eyelid opening, front view: x -> z of upper and lower edge
UP = PchipInterpolator([.0210, .0240, .030, .037, .045, .053, .060, .0650], [1.4612, 1.4660, 1.4731, 1.4768, 1.4776, 1.4757, 1.4722, 1.4680])
LO = PchipInterpolator([.0210, .0250, .032, .040, .048, .056, .0650], [1.4612, 1.4592, 1.4578, 1.4572, 1.4578, 1.4607, 1.4680])


def body(T, p):
    def f(x, y, z, p=p):
        p = p if np.isscalar(p) else np.interp(z, *p).astype(np.float32)
        w, F, B = np.moveaxis(T(np.clip(z.ravel(), T.x[0], T.x[-1])), 1, 0).astype(np.float32)
        w, F, B = w[None, None], F[None, None], B[None, None]
        m = np.minimum(F - .035, B + .42 * (F - B))
        d = np.where(y > m, F - m, m - B)
        q = (np.abs(x / w) ** p + np.abs((y - m) / d) ** p) ** (1 / p)
        # turn the ratio into a rough distance with the local gradient
        gx = np.abs(x / w) ** (p - 1) / w
        gy = np.abs((y - m) / d) ** (p - 1) / d
        gr = np.sqrt(gx ** 2 + gy ** 2) / np.maximum(q, 1e-4) ** (p - 1)
        return np.maximum((q - 1) / np.maximum(gr, 5), np.maximum(T.x[0] - z, z - T.x[-1]))
    return f


def sculpt(h):
    s = Field(h)
    all_ = (np.full(3, -9.), np.full(3, 9.))
    s.add(*all_, body(SKULL, ([1.36, 1.40, 1.45], [1.95, 2.05, 2.22])), .0004)
    s.D = gaussian_filter(s.D, .0022 / h)
    s.add(*all_, body(NECK, 2.0), .005)
    # planes of the face
    s.add(*ell((.0520, .0780, 1.4440), (.0220, .0160, .0145), (0, 0, -.55)), .026)       # cheekbone, high and set outwards
    s.push((.0, .0, 1.36), (.10, .14, 1.46), lambda x, y, z: -.0009 * g(x - .0560, .0180) * g(z - 1.4080 - .35 * (x - .056), .0140) * np.clip((y - .01) / .03, 0, 1))  # the face draws in below it
    s.add(*ell((.0, .0855, 1.3700), (.0135, .0165, .0118)), .012)                        # chin
    s.push((-.01, .05, 1.40), (.09, .14, 1.52), lambda x, y, z: .0024 * g(x - .040 - .1 * (z - 1.49), .021) * g(z - 1.4905 + 1.2 * np.maximum(x - .045, 0) ** 1.3, .0085))  # brow
    s.cut(*ell((.0425, .1080, 1.4665), (.0225, .0185, .0128), (0, 0, -.42)), .013)       # eye socket
    # eyelids: a shell round the ball, fused into the socket, then slit open
    s.add(*ell(EYE, (R + .0028,) * 3), .0075)
    def slit(x, y, z):
        q = np.clip(x, .0210, .0650)
        u, l = UP(q[:, 0, 0])[:, None, None], LO(q[:, 0, 0])[:, None, None]
        e = np.maximum(np.maximum(z - u, l - z), np.maximum(.0212 - x, x - .0648)) * .85
        return np.maximum(e, .078 - y).astype(np.float32)
    s.push((.015, .06, 1.44), (.075, .12, 1.50), lambda x, y, z: -.0013 * g(z - (UP(np.clip(x[:, 0, 0], .021, .065))[:, None, None] + .0050), .0012)
           * np.clip((x - .024) / .008, 0, 1) * np.clip((.069 - x) / .008, 0, 1))        # fold above the upper lid
    s.push((.015, .06, 1.43), (.075, .12, 1.46), lambda x, y, z: -.0007 * g(z - (LO(np.clip(x[:, 0, 0], .021, .065))[:, None, None] - .0058), .0016)
           * np.clip((x - .026) / .010, 0, 1) * np.clip((.062 - x) / .010, 0, 1))        # below the lower lid
    lo, hi = np.array([.018, .076, 1.452]), np.array([.069, .12, 1.482])
    s.cut(lo, hi, slit, .0012)
    s.cut(*ell(EYE, (R + .0003,) * 3), .0002)                                           # room for the eyeball
    s.add(*ell((.0225, .0905, 1.4618), (.0021, .0022, .0016)), .0022)                    # tear corner
    # nose
    s.add(*tube([(0, .1010, 1.4830), (0, .1040, 1.4680), (0, .1078, 1.4500), (0, .1152, 1.4370)], [.0070, .0062, .0070, .0078]), .012)
    s.add(*ell((0, .1206, 1.4305), (.0102, .0104, .0084)), .008)
    s.add(*ell((.0035, .1240, 1.4295), (.0062, .0064, .0060)), .005)
    s.add(*tube([(0, .1200, 1.4232), (0, .1080, 1.4190)], [.0046, .0040]), .0050)       # between the nostrils
    s.add(*ell((.0128, .1100, 1.4256), (.0062, .0098, .0062), (.25, 0, .22)), .0060)     # wing
    s.push((.0, .09, 1.41), (.03, .14, 1.45), lambda x, y, z: -.0007 * g(np.sqrt(((x - .0115) / .0092) ** 2 + ((z - 1.4245) / .0082) ** 2) - 1, .20) * np.clip((x - .008) / .006, 0, 1) * np.clip((z - 1.4225) / .006, 0, 1))
    s.cut(*ell((.0070, .1155, 1.4186), (.0030, .0062, .0046), (-.35, .25, -.28)), .0024)  # nostril
    # mouth: the lips are soft rolls laid along the bend of the face
    s.add(*ell((0, .0950, 1.3965), (.0255, .0162, .0140)), .012)
    s.push((-.01, .09, 1.40), (.03, .14, 1.425), lambda x, y, z: (.0005 * g(x - .0050, .0024) - .0009 * g(x, .0026)) * g(z - 1.4100, .0052))  # groove under the nose
    f = lambda x: .1118 - 14 * x ** 2 - 5000 * x ** 4
    line = lambda x: 1.3956 - .0008 * g(x, .004) + .0004 * g(x - .009, .005) + .45 * np.maximum(x - .020, 0) ** 1.6
    X = np.linspace(-.004, .0274, 16)
    q = np.abs(X)
    s.add(*tube(np.stack([X, f(q) - .0010, line(q) + .0038 - .0006 * g(q, .003) - .0026 * (q / .026) ** 2], 1), np.interp(q, [0, .005, .014, .0215, .0274], [.0056, .0062, .0049, .0028, .0008]), .80), .0018)
    s.add(*tube(np.stack([X, f(q * 1.04) - .0032, line(q) - .0060 + .0050 * (q / .0274) ** 2], 1), np.interp(q, [0, .006, .015, .0215, .0274], [.0064, .0062, .0047, .0027, .0008]), .86), .0020)
    s.push((-.01, .085, 1.38), (.035, .14, 1.41), lambda x, y, z: -.0024 * g(z - line(np.abs(x)), .0009) * np.clip((.0300 - x) / .005, 0, 1))  # parting
    s.push((.015, .06, 1.38), (.045, .12, 1.41), lambda x, y, z: -.0013 * g(x - .0302, .0036) * g(z - 1.3972, .0040))           # corners tucked in
    s.push((-.01, .08, 1.365), (.03, .13, 1.392), lambda x, y, z: -.0015 * g(z - 1.3815, .0040) * g(x, .015))                  # under the lower lip
    ear(s)
    return s


def ear(s):
    """Long pointed ear standing off the head: outline and folds drawn in its own plane, given thickness."""
    root, tip = np.array([.0780, .0010, 1.4560]), np.array([.1290, -.0540, 1.4965])
    ex = tip - root; L = np.linalg.norm(ex); ex /= L                                     # towards the tip
    n = np.array([.74, .50, -.12]); n -= ex * (n @ ex); n /= np.linalg.norm(n)           # the open side faces out and forward
    ey = np.cross(n, ex)
    if ey[2] < 0:
        ey = -ey
    # outline in plane coordinates, from the lobe over the rear edge to the tip and back along the front
    top = [(-.010, .017), (.004, .0225), (.020, .0190), (.040, .0095), (.058, .0030), (L, .0)]
    bot = [(L, .0), (.058, -.0055), (.040, -.0140), (.020, -.0225), (.004, -.0275), (-.008, -.0290), (-.016, -.0230)]
    c = np.array(top + bot[1:] + [top[0]])
    t = np.arange(len(c)); cor = len(top) - 1
    A = np.concatenate([CubicSpline(t[:cor + 1], c[:cor + 1])(np.linspace(0, cor, 60)), CubicSpline(t[cor:], c[cor:])(np.linspace(cor, len(c) - 1, 90))])
    from skimage.draw import polygon2mask
    px = .0002
    u0, v0 = -.03, -.045
    N = (int((L + .06) / px), int(.09 / px))
    ins = polygon2mask(N, (A - [u0, v0]) / px)
    sd = (distance_transform_edt(~ins) - distance_transform_edt(ins)) * px
    U, V = np.meshgrid(u0 + np.arange(N[0]) * px, v0 + np.arange(N[1]) * px, indexing='ij')
    e = np.maximum(-sd, 0)
    rimh = .0030 * g(e - .0022, .0018)                                                   # rolled edge
    groove = -.0022 * g(e - .0062, .0022) * np.clip((.055 - U) / .02, 0, 1)
    bowl = -.0105 * np.exp(-(((U - .006) / .0125) ** 2 + ((V + .0045) / .0115) ** 2) ** 1.3)
    fold = .0026 * g(V - (.0050 + .10 * (U - .01)) - .0, .0028) * np.clip((U - .002) / .01, 0, 1) * np.clip((.040 - U) / .014, 0, 1)
    fold += .0030 * g(np.hypot(U + .0060, V + .006) - .0, .0040)                          # small flap in front of the canal
    H = gaussian_filter(rimh + groove + bowl + fold, 3) - .0065 * np.clip(U / L, 0, 1) * (1 - np.clip(U / L, 0, 1)) * 2
    from scipy.ndimage import map_coordinates

    def f(x, y, z):
        d = (x - root[0], y - root[1], z - root[2])
        u, v, w = [a[0] * d[0] + a[1] * d[1] + a[2] * d[2] for a in (ex, ey, n)]
        ij = np.stack([((u - u0) / px).ravel(), ((v - v0) / px).ravel()])
        a = map_coordinates(sd, ij, order=1, mode='nearest').reshape(u.shape)
        hh = map_coordinates(H, ij, order=1, mode='nearest').reshape(u.shape)
        th = .0025 + .0012 * np.clip(1 - u / L, 0, 1)
        q = np.stack([np.maximum(a + .0012, 0), np.maximum(np.abs(w - hh + .0006) - th + .0012, 0)])
        return np.maximum(np.hypot(*q) - .0012, np.minimum(np.maximum(a, np.abs(w - hh) - th), 1)) * .8
    s.add(np.array([.060, -.062, 1.418]), np.array([.142, .030, 1.507]), f, .0045)


def mesh(s):
    V, F, _, _ = marching_cubes(gaussian_filter(s.D, .6), 0, spacing=(s.h,) * 3)
    V = V + s.lo
    # cut at the midline and mirror
    lab = V[F].mean(1)[:, 0] > 0
    F = F[lab]
    u, inv = np.unique(F, return_inverse=True)
    V, F = V[u], inv.reshape(-1, 3)
    V[V[:, 0] < s.h, 0] *= V[V[:, 0] < s.h, 0] > s.h * .5
    W = V * [-1, 1, 1]
    return np.concatenate([V, W]), np.concatenate([F, F[:, ::-1] + len(V)])


if __name__ == '__main__':
    s = sculpt(float(sys.argv[1]))
    V, F = mesh(s)
    np.savez(sys.argv[2], V=V.astype(np.float32), F=F.astype(np.int32))
    print(len(F), 'triangles')
