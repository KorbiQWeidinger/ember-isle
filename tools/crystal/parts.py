"""The crystal, its glowing runes, and the rings with their engraving, built from numbers.
Everything is centred on the crystal's middle (CENTRE metres above the ground), Z up, front -Y."""
import numpy as np
from scipy.spatial import HalfspaceIntersection, ConvexHull

CENTRE = .93
D2R = np.pi / 180


def facets():
    """Cut planes (normal, distance): azimuth 0 = front, positive = to the right; tilt up is positive."""
    P = []
    add = lambda az, tilt, d: P.append(([np.sin(az * D2R) * np.cos(tilt * D2R), -np.cos(az * D2R) * np.cos(tilt * D2R), np.sin(tilt * D2R)], d))
    for az, tilt, d in [(0, 6, .156), (58, 7, .157), (118, 6, .153), (182, 7, .158), (240, 6, .153), (301, 7, .157)]: add(az, tilt, d)      # sides
    for az, tilt, d in [(31, 31, .243), (92, 28, .240), (148, 31, .246), (212, 29, .242), (268, 29, .243), (331, 32, .250)]: add(az, tilt, d)  # upper diamonds
    for az, tilt, d in [(-22, 39, .274), (52, 41, .286), (104, 38, .270), (160, 41, .285), (222, 39, .276), (283, 42, .290)]: add(az, tilt, d)  # point
    for az, tilt, d in [(2, -17, .200), (60, -19, .203), (121, -17, .199), (180, -20, .203), (241, -17, .200), (299, -18, .202)]: add(az, tilt, d)  # belt below the widest part
    for az, tilt, d in [(32, -47, .320), (95, -46, .315), (152, -48, .324), (214, -47, .319), (272, -46, .316), (330, -48, .325)]: add(az, tilt, d)  # lower point
    return P


def crystal(bevel=.0055, glow=.012):
    """Convex gem; every facet = a flat middle plus a bright rim. Returns verts, faces (polygons), edge glow per vertex."""
    P = facets(); A = np.array([[*n, -d] for n, d in P])
    pts = HalfspaceIntersection(A, np.zeros(3)).intersections
    V, F, E, planes = [], [], [], []
    for n, d in P:
        n = np.array(n); on = pts[np.abs(pts @ n - d) < 1e-6]
        on = on[np.unique(np.round(on, 5), axis=0, return_index=True)[1]]
        if len(on) < 3: continue
        t = np.cross(n, [0, 0, 1]); t /= np.linalg.norm(t); b = np.cross(n, t); c = on.mean(0)
        on = on[np.argsort(np.arctan2((on - c) @ b, (on - c) @ t))]
        if np.dot(np.cross(on[1] - on[0], on[2] - on[1]), n) < 0: on = on[::-1]
        planes.append((n, d)); q = np.c_[(on - c) @ t, (on - c) @ b]

        def inset(w):                         # polygon with every side moved inwards by w
            hs = []
            for a, e in zip(q, np.roll(q, -1, 0)):
                g = np.array([e[1] - a[1], a[0] - e[0]]); g /= np.linalg.norm(g) or 1
                if g @ (q.mean(0) - a) > 0: g = -g
                hs.append((g, g @ a - w))
            out = []
            for k in range(len(hs)):
                (g0, d0), (g1, d1) = hs[k - 1], hs[k]
                out.append(np.linalg.solve(np.array([g0, g1]), [d0, d1]))
            out = np.array(out)
            return out
        w = glow
        inrad = min(abs((e - a) @ [-a[1], a[0]]) / np.linalg.norm(e - a) for a, e in zip(q, np.roll(q, -1, 0)))
        w = min(glow, .45 * inrad)
        i0 = len(V); m = len(on)
        for ring, e in ((q, 1.0), (inset(w * .28), .55), (inset(w), 0.0)):
            for x, y in ring: V.append(c + t * x + b * y); E.append(e)
        for r in (0, 1):
            for k in range(m): F.append([i0 + r * m + k, i0 + r * m + (k + 1) % m, i0 + (r + 1) * m + (k + 1) % m, i0 + (r + 1) * m + k])
        F.append([i0 + 2 * m + k for k in range(m)])
    return np.array(V), F, np.array(E), planes


# Runes traced from the concept, metres on the facet: list of (points, half widths)
RUNES = {
    0: [([(.004, .092), (-.004, .060), (-.024, .036), (-.040, .006), (-.030, -.012), (-.008, -.034)], [.0005, .0042, .0050, .0062, .0056, .0044]),
        ([(.012, .036), (.022, .020), (.044, .005), (.034, -.016), (.004, -.054), (.002, -.074), (.006, -.100)], [.0005, .0052, .0064, .0060, .0064, .0052, .0005])],
    1: [([(-.020, .056), (-.010, .076), (.026, .034), (.018, .012), (.014, -.052)], [.003, .005, .006, .005, .0005]),
        ([(-.012, .008), (.004, .040), (-.001, .012), (-.010, -.006)], [.003, .005, .005, .001])],
    5: [([(.010, .078), (-.006, .034), (-.030, .010), (-.014, -.046), (.026, -.008), (.018, .022), (.002, .010)], [.0005, .0045, .0055, .005, .005, .0045, .001])],
}
RUNES[3], RUNES[2], RUNES[4] = RUNES[0], RUNES[5], RUNES[1]


def soften(p, w):
    """Cut every bend of a stroke once, so it looks carved and not ruled."""
    a = np.c_[p, w]; out = [a[0]]
    for i in range(1, len(a) - 1): out += [a[i] + (a[i - 1] - a[i]) * .24, a[i] * .75 + (a[i - 1] + a[i + 1]) * .125, a[i] + (a[i + 1] - a[i]) * .24]
    out = np.array(out + [a[-1]]); return out[:, :2], out[:, 2]


def runes(planes, lift=.0012):
    V, F = [], []
    for k, strokes in RUNES.items():
        n, d = planes[k]; right = np.cross([0, 0, 1], n); right /= np.linalg.norm(right); up = np.cross(n, right)
        o = n * (d + lift) + up * .012
        put = lambda x, y: V.append(o + right * x + up * y)
        for p, w in strokes:
            p = np.array(p, float) * 1.38; w = np.array(w) * 1.38; p, w = soften(p, w); i0 = len(V); dirs = np.diff(p, axis=0); dirs /= np.linalg.norm(dirs, axis=1)[:, None]
            nor = np.c_[-dirs[:, 1], dirs[:, 0]]
            for i, c in enumerate(p):
                a, b = nor[max(i - 1, 0)], nor[min(i, len(nor) - 1)]
                m = a + b; m /= np.linalg.norm(m); m *= min(w[i] / max(m @ b, .4), 2 * w[i])
                put(*(c + m)); put(*(c - m))
            for i in range(len(p) - 1): F.append([i0 + 2 * i, i0 + 2 * i + 1, i0 + 2 * i + 3, i0 + 2 * i + 2])
        if k in (0, 3):                      # the little diamond in the middle
            i0 = len(V)
            for x, y in ((.001, .017), (-.009, .003), (.001, -.010), (.011, .003)): put(x * 1.38, y * 1.38)
            F.append([i0, i0 + 1, i0 + 2, i0 + 3])
    V = np.array(V); out = []
    for f in F:
        c = V[f]; nn = np.cross(c[1] - c[0], c[2] - c[0]) + np.cross(c[2] - c[0], c[-1] - c[0])
        out.append(f if nn @ c.mean(0) > 0 else f[::-1])
    return V, out


RING_R, RING_H, RING_T, TILES = .335, .0345, .0085, 14   # radius, half height, thickness, repeats of the engraving


def ring(R, seg=80):
    """Flat band with softly rounded rims. UV: u runs round the ring, v 0..1 = the engraved outside; v 1..1.6 the plain rest."""
    h, t = RING_H, RING_T
    sec = [(R - .0016, -h + .0005, .0), (R, -h + .003, .03), (R, h - .003, .97), (R - .0016, h - .0005, 1.0),
           (R - t + .0016, h - .0005, 1.10), (R - t, h - .003, 1.14), (R - t, -h + .003, 1.90), (R - t + .0016, -h + .0005, 1.94), (R - .0016, -h + .0005, 2.0)]
    V, UV, F = [], [], []; m = len(sec)
    for i in range(seg + 1):
        a = i / seg * 2 * np.pi
        for r, z, v in sec: V.append((r * np.sin(a), -r * np.cos(a), z)); UV.append((i / seg * TILES, v / 2))
    for i in range(seg):
        for k in range(m - 1): p = i * m + k; F.append([p, p + m, p + m + 1, p + 1])
    return np.array(V), np.array(UV), F


def engraving(w=512, h=512):
    """One repeat of the scrollwork: lower half of the texture = engraved outside, upper half = plain metal.
    Returns colour, normal and occlusion/roughness/metal maps, row 0 = bottom."""
    from scipy.ndimage import gaussian_filter
    rng = np.random.default_rng(3); hh = h // 2
    asp = 2 * np.pi * RING_R / TILES / (2 * RING_H)          # width of a tile measured in band heights
    x = (np.arange(w) + .5) / w * asp; y = (np.arange(hh) + .5) / hh
    X, Y = np.meshgrid(x, y); best = np.full(X.shape, -9.)
    t = np.linspace(0, 1, 260); strokes = []
    for s, x0 in ((1, .25 * asp), (-1, .75 * asp)):          # an S wave that ends in a curl, up and down in turn
        a = t * 2 * np.pi * 1.3; r = .215 * (1 - t) + .045
        cx, cy = x0, .5 - s * .045
        strokes.append((cx - np.sin(a) * r * 1.25, cy + s * np.cos(a) * r * 1.05, .058 * (1 - .3 * t)))
        px, py = cx, cy + s * .273                          # start of the curl: hand over from the wave
        q = t; bx = px + q * asp * .5; by = py - s * (q * q * (3 - 2 * q)) * .456
        strokes.append((bx, by, .060 * (1 - .15 * np.sin(q * np.pi))))
    for sx, sy, sw in strokes:
        for a, b, c in zip(sx[::2], sy[::2], sw[::2]):
            for o in (-asp, 0, asp): best = np.maximum(best, c - np.hypot(X - a - o, Y - b))
    rel = np.clip(best / .022 + .5, 0, 1)
    rim = np.clip((np.abs(Y - .5) - .385) / .022 + .5, 0, 1); lip = np.clip(1 - np.abs(np.abs(Y - .5) - .425) / .018, 0, 1)
    rel = np.maximum(rel, rim) - .45 * lip
    noise = lambda s: (lambda n: n / n.std())(gaussian_filter(rng.normal(size=(h, w)), s, mode="wrap"))
    n1, n2, n3 = noise(24), noise(7), noise(1.6)
    H = np.zeros((h, w)); H[:hh] = gaussian_filter(rel, 1.3, mode=("nearest", "wrap"))
    ao = np.ones((h, w)); ao[:hh] = np.clip(1 - 1.5 * (gaussian_filter(H[:hh], 9, mode=("nearest", "wrap")) - H[:hh]), .25, 1)
    hm = H * 5.0 + n3 * .10 + n2 * .22
    gx = (np.roll(hm, -1, 1) - np.roll(hm, 1, 1)) / 2 * (h / 2) / (w / asp) ; gy = np.gradient(hm, axis=0)
    gx[hh - 1:hh + 1] = gy[hh - 1:hh + 1] = 0
    n = np.dstack([-gx, -gy, np.ones_like(gx)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    c = lambda s: np.array([int(s[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    mix = lambda a, b, f: a + (b - a) * np.clip(f, 0, 1)[..., None]
    col = mix(c("55443a"), c("74604f"), .5 + .16 * n1 + .14 * n2)
    raised = mix(c("8a7159"), c("b3977a"), .5 + .35 * n2); col = mix(col, raised, H * .85)
    dark = np.zeros((h, w)); dark[:hh] = 1 - H[:hh]
    col = mix(col, c("33251b"), dark * (.72 + .12 * n1)); col = mix(col, c("4d5a48"), np.clip(n1 - 1.1, 0, 1) * .5 * (.4 + dark))   # tarnish
    rough = np.clip(.44 + .03 * n2 + .03 * n1 + .28 * dark, .3, .95)
    return np.clip(col, 0, 1), n * .5 + .5, np.dstack([ao, rough, np.clip(1 - .35 * dark, 0, 1)])
